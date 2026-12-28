// src/app/api/analyze/ai-hybrid/route.ts
// AI HYBRID ANALYZER — Konsultan Dermatologi Formulasi
import { NextResponse } from "next/server";
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { GoogleGenerativeAI } from "@google/generative-ai";
import OpenAI from "openai";
import { runScoringEngine, UserProfile, ProductInput } from "../perhitunganlogic/scoringEngine";
import { getSubscriptionConfig } from "@/lib/config";
import { recordUnknownProductIfNeeded } from "@/lib/unknownProductRecorder";
import { reportUnknownIngredientsBatch } from "@/lib/ingredientMatcher";
import { getClinicalEvidenceBundle } from "@/lib/clinicalEvidence/evidenceLoader";
import { getIngredientDictionaryFull } from "@/lib/ingredientDictionaryCache";
import {
  AI_HYBRID_PROMPT_VERSION,
  buildProfileAndFindingsPromptSection,
  buildSelectiveEvidencePromptSection,
  buildTieredIngredientContext,
  estimateTokenCount,
  hasImmutableZeroLock,
  replaceNeutralizedFlags,
  sanitizeAiCompactInsights,
  syncFormulationFocusOverride,
  validateAdjustments,
  type AiCompactInsights,
  type PenaltyAdjustment,
} from "@/lib/clinicalEvidence/aiHybridHelpers";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

// OpenRouter Multi-Key Rotation (dari shared utility)
import { openRouterWithKeyRotation } from "@/lib/openRouterKeyManager";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// ========================================================
// NORMALISASI TIMEOUT & CASCADE BUDGET (BERLAKU SERAGAM SEMUA PROVIDER)
// Memastikan setiap model gagal cepat (fail-fast) sebelum proxy/gateway (504/502)
// memutus koneksi HTTP, sehingga fallback ke model berikutnya selalu sempat berjalan.
// ========================================================
const PER_MODEL_TIMEOUT_MS = Math.max(
  8_000,
  Number(process.env.AI_HYBRID_MODEL_TIMEOUT_MS) || 22_000
);
const TOTAL_CASCADE_BUDGET_MS = Math.max(
  PER_MODEL_TIMEOUT_MS + 10_000,
  Number(process.env.AI_HYBRID_TOTAL_BUDGET_MS) || 50_000
);
const MIN_REMAINING_BUDGET_MS = 6_000;

async function withTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timeout setelah ${Math.round(timeoutMs / 1000)} detik pada model ${label}.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Helper terstandar untuk seluruh provider OpenAI-compatible (Grok, BytePlus, dll.)
 * - Menggunakan timeout ketat & maxRetries: 0 agar tidak menghambat fallback cascade.
 * - Meminta JSON object mode secara default; jika model tertentu tidak mendukung
 *   response_format (HTTP 400), otomatis mengulang sekali tanpa response_format.
 */
async function callOpenAICompatibleProvider(params: {
  apiKey: string;
  baseURL: string;
  model: string;
  prompt: string;
  timeoutMs: number;
  providerLabel: string;
}): Promise<string> {
  const { apiKey, baseURL, model, prompt, timeoutMs, providerLabel } = params;
  if (!apiKey) {
    throw new Error(`API key untuk provider "${providerLabel}" belum dikonfigurasi di environment (.env).`);
  }

  const startedAt = Date.now();
  const client = new OpenAI({
    apiKey,
    baseURL,
    timeout: timeoutMs,
    maxRetries: 0,
  });

  const baseMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "user", content: prompt },
  ];

  try {
    const response = await withTimeout(
      (signal) =>
        client.chat.completions.create(
          {
            model,
            messages: baseMessages,
            temperature: 0.2,
            response_format: { type: "json_object" },
          },
          { signal }
        ),
      timeoutMs,
      `${providerLabel}:${model}`
    );
    return response.choices[0]?.message?.content || "{}";
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    const msgLower = (errObj?.message || "").toLowerCase();
    const isUnsupportedResponseFormat =
      errObj?.status === 400 &&
      (msgLower.includes("response_format") || msgLower.includes("json_object"));

    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (isUnsupportedResponseFormat && remainingMs >= MIN_REMAINING_BUDGET_MS) {
      console.warn(
        `[AI-Hybrid] ℹ️ Model ${model} (${providerLabel}) tidak mendukung response_format=json_object, mencoba tanpa parameter tersebut...`
      );
      const retryResponse = await withTimeout(
        (signal) =>
          client.chat.completions.create(
            {
              model,
              messages: baseMessages,
              temperature: 0.2,
            },
            { signal }
          ),
        remainingMs,
        `${providerLabel}:${model}`
      );
      return retryResponse.choices[0]?.message?.content || "{}";
    }
    throw err;
  }
}


// ========================
// TYPES
// ========================
export type ModelProvider = "gemini" | "byteplus" | "openrouter" | "grok";

export interface ModelConfig {
  provider: ModelProvider;
  model: string;
  label?: string;
  useReasoning?: boolean;
}

interface AiHybridResult {
  rekomendasiAkhir?: string;
  formulationFocus: {
    primary: string;
    secondary: string[];
    agreesWithEngine: boolean;
    reasoning: string;
  };
  overallSummary?: {
    recommendationStatus: "SANGAT_DIREKOMENDASIKAN" | "DIREKOMENDASIKAN" | "BOLEH_DICOBA" | "KURANG_DISARANKAN" | "TIDAK_DIREKOMENDASIKAN";
    suitabilitySummary: string;
    matchScoreSummary: string;
    safetyScoreSummary: string;
    alternativeSkinType: string;
  };
  penaltyAdjustments: PenaltyAdjustment[];
  synergyAnalysis: {
    pair: string;
    effect: string;
    verdict: "POSITIVE" | "NEUTRAL";
  }[];
  warningsAndAdvice: {
    clashes: {
      pair: string;
      risk: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      contextualAdvice: string;
    }[];
    generalAdvice: string[];
  };
  aiUnknownAnalysis: string;
  toxicClarifications?: {
    ingredient: string;
    clarification: string;
    isTypoSuspected: boolean;
  }[];
  compactInsights?: AiCompactInsights;
}

// Default fallback model list
const DEFAULT_MODELS: ModelConfig[] = [
  { provider: "gemini", model: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  { provider: "gemini", model: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { provider: "gemini", model: "gemini-1.5-flash-latest", label: "Gemini 1.5 Flash" }
];

const DEFAULT_REFERENCE_SOURCES = "CIR (Cosmetic Ingredient Review), PubChem, JCAD (Journal of Cosmetic & Aesthetic Dermatology), Paula's Choice Ingredient Dictionary, SkinSort, SCCS (Scientific Committee on Consumer Safety)";

// Helper untuk mengekstrak JSON secara aman (tahan terhadap tag <think> model reasoning)
const extractJson = (text: string): AiHybridResult => {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (match) {
    try {
      return JSON.parse(match[1]) as AiHybridResult;
    } catch {
      // fallback ke pencarian kurung kurawal
    }
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");

  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    const jsonStr = text.substring(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(jsonStr) as AiHybridResult;
    } catch {
      // fallback ke parse langsung
    }
  }

  return JSON.parse(text) as AiHybridResult;
};

// ========================
// MAIN HANDLER
// ========================
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Harap login terlebih dahulu." }, { status: 401 });
    }

    const userId = (session.user as { id: string }).id;
    const { productName, productType, ingredients, productId } = await req.json();

    if (!ingredients) {
      return NextResponse.json({ message: "Komposisi (ingredients) tidak boleh kosong." }, { status: 400 });
    }

    // 1. Ambil user & profil kulit
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      return NextResponse.json({ message: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    // Ambil konfigurasi langganan dari DB
    const config = await getSubscriptionConfig();
    const costHybrid = config.costHybrid;
    const initialPoints = config.initialPoints;

    if ((user.points ?? initialPoints) < costHybrid) {
      return NextResponse.json({ message: `Kredit poin Anda tidak cukup untuk Analisis AI Hybrid (butuh ${costHybrid} poin).` }, { status: 403 });
    }

    const profile = user.profile;
    if (!profile) {
      return NextResponse.json({ message: "Harap isi profil kulit Anda terlebih dahulu." }, { status: 400 });
    }

    // Catatan: Pemotongan poin ditunda hingga analisis siap dikembalikan agar user
    // tidak kehilangan kredit saat terjadi error/timeout jaringan.

    // 2. Ambil dictionary (cache 5 mnt), bukti klinis (cache 5 mnt), dan konfigurasi AI secara paralel
    const [dictionary, evidenceBundle, aiConfig] = await Promise.all([
      getIngredientDictionaryFull(),
      getClinicalEvidenceBundle(),
      prisma.aIPromptConfig.findUnique({
        where: { id: "singleton_ai_config" },
      }),
    ]);

    // 3. Jalankan Engine V6 (SUMBER KEBENARAN AWAL — 10 PARAMETER + 61 MASTER RULES)
    const userProfileInput: UserProfile = {
      skinType: profile.skinType,
      age: profile.age,
      isPregnantOrNursing: profile.isPregnantOrNursing,
      pregnancyStatus: profile.pregnancyStatus,
      hasBarrierCondition: profile.hasBarrierCondition,
      usingPrescriptionAcneMed: profile.usingPrescriptionAcneMed,
      severity: profile.severity,
      primaryFocus: profile.primaryFocus,
      allergies: profile.allergies || "",
    };

    const productInput: ProductInput = {
      productName: productName || "Produk Tanpa Nama",
      productType,
      ingredientsRaw: ingredients,
    };

    const engineResult = runScoringEngine(
      userProfileInput,
      productInput,
      dictionary,
      evidenceBundle
    );

    const customPrompt = aiConfig?.aihybridPromptingredient || "";
    const useExternal = aiConfig?.aihybridUseExternalSources ?? false;
    const referenceSources = aiConfig?.aihybridReferenceSources || DEFAULT_REFERENCE_SOURCES;

    let modelList: ModelConfig[] = DEFAULT_MODELS;
    if (aiConfig?.aihybridModelPriority) {
      try {
        const parsed = JSON.parse(aiConfig.aihybridModelPriority);
        // Dukung backward compatibility jika array of string
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (typeof parsed[0] === "string") {
            modelList = parsed.map((m: string) => ({ provider: "gemini", model: m }));
          } else {
            modelList = parsed;
          }
        }
      } catch { /* use default */ }
    }

    // 5. Build Context Grounding (Tiered Context + Selective Evidence Injection)
    const detectedNamesLower = Array.from(
      new Set(
        engineResult.detectedIngredients.flatMap((i) => [
          i.name.toLowerCase(),
          (i.canonicalName || i.name).toLowerCase(),
        ])
      )
    );

    const {
      contextText: ingredientContextLines,
      priorityCount,
      compactBasicCount,
    } = buildTieredIngredientContext(engineResult, dictionary, 150);

    const {
      promptSection: selectiveEvidenceSection,
      injectedRuleIds,
      allowedReferenceCodes,
    } = buildSelectiveEvidencePromptSection(engineResult, evidenceBundle);

    const profileAndFindingsSection = buildProfileAndFindingsPromptSection(
      userProfileInput,
      engineResult
    );

    // Build penalty context
    const matchPenaltyCtx = engineResult.matchFlags
      .filter(f => f.pointsDeducted > 0)
      .map(f => `[${f.type}${f.enforcementTier ? `|${f.enforcementTier}` : ""}] ${f.message} (Penalti: -${f.pointsDeducted}) Bahan: ${f.culprits?.join(', ') || 'N/A'}`)
      .join("\n") || "Tidak ada penalti.";

    const safetyPenaltyCtx = engineResult.safetyFlags
      .filter(f => f.pointsDeducted > 0)
      .map(f => `[${f.type}${f.enforcementTier ? `|${f.enforcementTier}` : ""}] ${f.message} (Penalti: -${f.pointsDeducted}) Bahan: ${f.culprits?.join(', ') || 'N/A'}`)
      .join("\n") || "Tidak ada penalti.";

    const focusTallyCtx = engineResult.primaryProductFocus
      ? `Engine mendeteksi fokus utama: "${engineResult.primaryProductFocus}". Fokus sekunder: ${engineResult.secondaryProductFocuses?.join(', ') || 'Tidak ada'}.`
      : "Engine tidak mendeteksi fokus spesifik (mungkin banyak bahan asing).";

    // ========================
    // 6. BUILD SYSTEM PROMPT
    // ========================
    // Hitung zona posisi INCI secara dinamis berdasarkan total bahan
    const totalIngredientsCount = engineResult.detectedIngredients.length + engineResult.unknownIngredients.length;
    const topThird = Math.max(1, Math.round(totalIngredientsCount / 3));
    const midThird = Math.max(topThird + 1, Math.round(totalIngredientsCount * 2 / 3));
    const systemPrompt = `
${customPrompt || "Anda adalah seorang Konsultan Dermatologi Kosmetik kelas dunia dan Ahli Formulasi (Cosmetic Chemist)."}

=== ATURAN PERILAKU SISTEM (DIKUNCI — TIDAK BISA DIUBAH) ===

ATURAN 1 — SUMBER KEBENARAN:
Semua data parameter bahan berikut adalah FAKTA dari database terverifikasi. DILARANG mengarang parameter yang tidak ada.
${!useExternal ? "MODE DATABASE SAJA: Anda HANYA boleh menganalisis berdasarkan data di bawah ini. DILARANG menambahkan klaim dari sumber luar." : `MODE SUMBER DIPERLUAS: Anda boleh merujuk sumber terpercaya berikut untuk memperkuat analisis: ${referenceSources}`}

ATURAN 2 — BATASAN PENYESUAIAN PENALTI & KONTEKS KOSONG:
- Anda HANYA bisa MENGURANGI/MENETRALISIR penalti (maks 50 poin per item).
- Anda TIDAK BISA menambah skor melebihi batas atau memberikan bonus positif.
- adjustedPenalty HARUS ≤ 0 (negatif atau nol). Nol artinya penalti dinetralisir sepenuhnya.
- PENALTI MUTLAK (HARD_GATE) yang 0% BOLEH disentuh/dipulihkan: Bahan Toksik/Terlarang BPOM, Status Obat Non-Kosmetik BPOM, Larangan Leave-On (MCI/MI), Larangan Usia (<3/<6 tahun), Risiko Kehamilan (Retinoid/HQ saat Hamil), Alergi Mutlak, dan Tanpa Filter UV.
- Untuk bahan dengan aiContext KOSONG: Anda boleh menganalisis berdasarkan pengetahuan umum Anda (khususnya untuk mencari neutralizer/buffering), tetapi Anda WAJIB menyebutkan bahwa bahan ini 'belum dianalisis mendalam secara internal' dalam reasoning.

ATURAN 3 — PERTIMBANGAN URUTAN BAHAN (BERDASARKAN REGULASI):
Menurut EU Regulation 1223/2009 Annex VI dan FDA, bahan wajib diurutkan dari konsentrasi tertinggi ke terendah, KECUALI bahan <1% yang boleh diacak di akhir.
TOTAL BAHAN DALAM PRODUK INI: ${totalIngredientsCount} bahan.
PANDUAN POSISI ADAPTIF (berdasarkan total ${totalIngredientsCount} bahan):
- ZONA DOMINAN (Posisi #1 – #${topThird}): Konsentrasi tinggi (>5%). Bahan-bahan dasar/utama. Efek komedogenik, iritan, dan terapeutik PENUH.
- ZONA MENENGAH (Posisi #${topThird + 1} – #${midThird}): Konsentrasi menengah (1-5%). Efek bahan signifikan tapi tidak dominan.
- ZONA RENDAH (Posisi #${midThird + 1} – #${totalIngredientsCount}): Kemungkinan konsentrasi <1%. Efek negatif bahan (komedogenik, iritan) SANGAT BERKURANG di zona ini.
GARIS BATAS 1% MUTLAK (THE 1% LINE — SINKRON ENGINE V6.1):
${
  engineResult.inciPositionSummary?.onePercentLineIndex
    ? `Engine mendeteksi Garis Batas 1% dimulai pada posisi #${engineResult.inciPositionSummary.onePercentLineIndex} (${engineResult.inciPositionSummary.onePercentMarkerName}). Semua bahan berlabel [BELOW_1_PERCENT] berada di estimasi ≤1%.`
    : `Pewarna sintetik (CI...), Pengawet ≤1% (Phenoxyethanol, Parabens), Pengental (Carbomer, Xanthan Gum), Chelator (EDTA), dan Pewangi (Fragrance/Parfum) hampir pasti berada di konsentrasi ≤1%.`
}
PENGECUALIAN ILMIAH WAJIB: Bahan berlabel [Potent<1%] (Retinol/Retinoid, Peptides, Ceramide, Madecassoside, Allantoin, Bisabolol, Adenosine, Hyaluronic Acid), Alergen Kontak EU 2023/1545 (aktif sejak 0,001%), dan seluruh aturan HARD_GATE TETAP aktif/berisiko penuh meskipun berada di bawah Garis Batas 1%!

ATURAN 3B — EVALUASI PENALTI BERBASIS DOSE-RESPONSE (WAJIB):
Jika bahan memiliki section [AMBANG KONSENTRASI & DOSE-RESPONSE] di Analisis Mendalam-nya, GUNAKAN data tersebut untuk mengevaluasi apakah penalti engine masih relevan berdasarkan estimasi konsentrasi dari posisi INCI.
Contoh penerapan: "Coconut Oil (komedogenik 4/5) berada di posisi #${totalIngredientsCount > 15 ? '22' : '8'} dari ${totalIngredientsCount} bahan → estimasi konsentrasi rendah. Data dose-response menunjukkan risiko komedogenik tidak signifikan di bawah 1%. Penalti bisa dikurangi."
Jika TIDAK ADA data dose-response untuk bahan tersebut, gunakan estimasi umum: bahan di Zona Rendah dengan komedogenik ≥3 TETAP mendapat peringatan namun dengan catatan bahwa "risiko berkurang signifikan karena konsentrasi rendah".
KAMU DILARANG menyebutkan angka persentase spesifik ke pengguna (seperti ">5%", "3%"). Gunakan narasi deskriptif seperti "berada di posisi atas/dominan" atau "sebagai pelengkap di akhir daftar".

ATURAN 4 — BAHASA OUTPUT & NADA KONSULTASI (TONE):
Gunakan bahasa Indonesia baku yang edukatif, berempati, dan objektif. DILARANG menakut-nakuti (fear-mongering) atau menjanjikan kesembuhan instan.
- Peringatan CRITICAL (Merah): Jangan sekadar melarang. Jelaskan risiko spesifiknya lalu beri solusi. (Contoh: "Bahan ini berisiko merusak skin barrier kulit kering Anda. Sebaiknya hindari, atau pastikan Anda melapisi wajah dengan pelembap yang sangat tebal sebelumnya.")
- Peringatan WARNING (Kuning): Gunakan nada membimbing. (Contoh: "Produk ini cukup aktif. Mulailah dengan penggunaan 2x seminggu di malam hari agar kulit dapat beradaptasi.")
- SUCCESS (Hijau): Beri apresiasi rasional. (Contoh: "Formulasi ini sangat bersahabat untuk menjaga skin barrier Anda. Aman untuk rutinitas harian.")

ATURAN 5 — FOKUS FORMULASI:
Pilih fokus utama dari HANYA 6 kategori ini:

1. "Mencerahkan & Bekas Jerawat":
   Bahan yang TERBUKTI menghambat tirosinase, mempercepat turnover sel, atau memudarkan hiperpigmentasi pasca-inflamasi (PIH).
   Contoh bahan: Arbutin, Tranexamic Acid, Vitamin C (L-Ascorbic Acid), Kojic Acid, Licorice Root Extract (Glabridin).

2. "Mengatasi Jerawat & Mengontrol Sebum":
   Bahan yang TERBUKTI antibakteri terhadap C.acnes, mengurangi produksi sebum, atau membersihkan pori tersumbat.
   Contoh bahan: Salicylic Acid, Benzoyl Peroxide, Niacinamide, Zinc PCA, Tea Tree Oil, Sulfur.

3. "Mengencangkan & Menyamarkan Garis Halus":
   Bahan yang TERBUKTI merangsang sintesis kolagen, mengurangi kerutan, atau melindungi dari kerusakan oksidatif/photoaging.
   Contoh bahan: Retinol, Peptides (Matrixyl, Argireline), Adenosine, Bakuchiol, Resveratrol, Vitamin E (Tocopherol).

4. "Memperbaiki Skin Barrier & Hidrasi":
   Bahan yang memperkuat lapisan lipid kulit, mengisi celah antar korneosit, atau mengikat air secara efektif.
   Contoh bahan: Ceramide NP/AP/EOP, Cholesterol, Hyaluronic Acid, Squalane, Fatty Acids (Linoleic Acid), Urea.

5. "Menenangkan Kemerahan (Soothing)":
   Bahan yang TERBUKTI anti-inflamasi, meredam eritema, atau mengurangi TEWL (Trans-Epidermal Water Loss).
   Contoh bahan: Centella Asiatica (Madecassoside, Asiaticoside), Panthenol, Bisabolol, Allantoin, Colloidal Oatmeal.

6. "Eksfoliasi & Mengurangi Tampilan Pori-pori":
   Bahan yang melarutkan ikatan antar sel mati (desmosomes) secara kimia atau secara fisik mengangkat sel tanduk.
   Contoh bahan: Glycolic Acid, Lactic Acid, PHA (Gluconolactone), Enzim Papain, BHA (Salicylic Acid), Azelaic Acid.

PENGETATAN FOKUS BERDASARKAN DOSIS-RESPONS & INCI (WAJIB):
Kamu WAJIB mengevaluasi posisi bahan pada daftar komposisi sebelum menetapkan fokus sekunder.
- Jika bahan aktif pendukung suatu fokus (misal Vitamin E / Tocopherol) berada di ZONA RENDAH (konsentrasi kecil / pelengkap di akhir daftar) dan BUKAN merupakan bahan potent yang sangat aktif pada kadar rendah (seperti Retinol atau Peptides), kamu DILARANG memasukkan kategori fokus tersebut ke dalam manfaat sekunder (secondary).
- Manfaat sekunder (secondary) harus didukung oleh minimal satu bahan Key Active (Bintang Utama) yang aktif, atau minimal 3 bahan di Zona Dominan/Menengah yang memberikan efek terapeutik riil.

ATURAN 6 — SARAN KONTEKSTUAL BERDASARKAN TIPE PRODUK (SANGAT PENTING):
Tipe produk saat ini: ${productType}

PANDUAN SEVERITY PER TIPE PRODUK:

${productType === "FACEWASH" ? `FACEWASH (Produk bilas — waktu kontak ~60 detik):
- EKSFOLIASI: Efek berkurang karena kontak singkat. Sarankan "gunakan 1x sehari di malam hari" atau "jadikan sabun pembersih kedua setelah micellar water". Untuk kulit sensitif: "batasi 2-3x seminggu".
- IRITASI: Efek berkurang karena kontak singkat. Sarankan "lakukan patch test, gunakan 1x sehari". Jika ada bahan penenang di formulasi, sebutkan bahwa hal itu membantu.
- KOMEDO: Efek SANGAT berkurang karena langsung dibilas. Jelaskan bahwa durasi kontak singkat membuat risiko penyumbatan pori jauh lebih kecil dibanding produk yang menempel. Namun tetap perhatikan posisi urutan bahan — jika bahan komedogenik di posisi awal (konsentrasi tinggi), tetap beri peringatan.
- BATASAN PENGGUNAAN (Blacklist Kulit): Durasi singkat bisa meringankan efek. Jelaskan alasannya kenapa berbahaya TAPI sampaikan juga bahwa kontak singkat mengurangi risiko. Beri saran konkret seperti "batasi 1x sehari" atau "gunakan hanya jika tidak ada alternatif lain".` : ""}

${productType === "MOISTURIZER" ? `MOISTURIZER (Produk leave-on — menempel di kulit berjam-jam):
- EKSFOLIASI: Efek PENUH karena menempel lama. Sarankan "HANYA gunakan di malam hari, 2-3x seminggu. WAJIB pakai sunscreen di pagi hari karena kulit jadi lebih sensitif terhadap UV."
- IRITASI: Efek PENUH. Sarankan "lakukan patch test selama 3 hari di belakang telinga atau rahang. Jika muncul kemerahan, STOP penggunaan." Beri saran oleskan tipis-tipis.
- KOMEDO: Efek PENUH karena bahan meresap penuh. Sarankan "patch test 3 hari, hindari area T-zone jika berminyak, oleskan tipis-tipis." Posisi urutan bahan sangat penting di sini.
- BATASAN PENGGUNAAN (Blacklist Kulit): TIDAK ADA keringanan dari durasi kontak. Sampaikan dengan tegas bahwa bahan ini berbahaya untuk tipe kulit tersebut. Sarankan "HINDARI produk ini" atau "ganti ke produk yang lebih aman".` : ""}

${productType === "SUNSCREEN" ? `SUNSCREEN (Produk leave-on + terpapar sinar UV):
- EKSFOLIASI: Sangat jarang terjadi di sunscreen. Jika ada: "JANGAN gunakan tanpa lapisan pelindung tambahan."
- IRITASI: Efek PENUH + risiko bertambah saat reapply. Sarankan "lakukan patch test sebelum pemakaian seharian. Perhatikan apakah iritasi bertambah saat reapply."
- KOMEDO: Efek PENUH. Sarankan "pilih formula non-comedogenic jika kulit berminyak. Bersihkan dengan double cleansing di malam hari."
- BATASAN PENGGUNAAN (Blacklist Kulit): TIDAK ADA keringanan. Jika bahan berbahaya untuk kulit tertentu, sarankan "GANTI produk sunscreen". Ingatkan pentingnya perlindungan UV tapi bukan dengan produk yang merusak kulit.` : ""}

ATURAN 7 — HUKUM SINERGI ANTAGONIS (SYARAT MUTLAK NETRALISASI):
Kamu HANYA boleh menetralkan penalti (mengisi neutralizerIngredients) jika ada BUKTI FISIK sinergi antagonis di dalam formulasi. Gunakan panduan presisi ini:
A. PENAWAR KOMEDOGENIK (Penyumbat Pori):
   - HANYA bisa dinetralkan oleh agen keratolitik (memecah keratin) seperti Salicylic Acid (BHA), Glycolic Acid (AHA), LHA, atau PHA.
   - HANYA bisa dinetralkan oleh agen sebum-regulator terbukti seperti Niacinamide (>2%), Zinc PCA, atau Retinoid.
   - DILARANG menetralkan komedo menggunakan bahan pelembap (Ceramide/Hyaluronic Acid) karena pelembap TIDAK melarutkan sumbatan pori.

B. PENAWAR IRITASI ASAM/HARSH (Kerusakan Barrier):
   - HANYA bisa dinetralkan oleh agen penyokong lipid barrier (Ceramide NP/AP/EOP, Cholesterol, Fatty Acids).
   - HANYA bisa dinetralkan oleh agen anti-inflamasi seluler tingkat tinggi (Madecassoside, Asiaticoside, Panthenol, Bisabolol, Allantoin).
   - DILARANG menetralkan iritasi eksfoliator kuat (seperti Glycolic Acid 10%) hanya dengan pelarut dasar atau humektan biasa (Glycerin).

C. BAHAN TERLARANG SEBAGAI PENETRAL:
   - Pelarut (Aqua/Water/Air), pH Adjuster (Citric Acid/Sodium Hydroxide), Pengental (Carbomer/Xanthan Gum), dan Pengawet (Phenoxyethanol/Parabens) ADALAH BAHAN DASAR. Mereka TIDAK PERNAH bisa menjadi neutralizer.

ATURAN 8 — REASONING EDUKATIF & TO THE POINT (SANGAT PENTING):
Setiap penjelasan reasoning dalam penaltyAdjustments HARUS padat, edukatif, berbasis ilmiah, dan langsung ke intinya tanpa basa-basi (DILARANG menggunakan kata penenang yang tidak perlu seperti "jangan khawatir", "tidak perlu cemas", "maka dari itu", dll.):
1. DIAGNOSIS PENALTI: Jelaskan secara singkat mengapa bahan tersebut memicu risiko bagi kondisi kulit pengguna (contoh: "Dimethicone/Vinyl Dimethicone Crosspolymer bersifat oklusif yang berpotensi memerangkap sebum pada kulit berjerawat aktif.").
2. MEKANISME NETRALISASI (EDUKATIF): Jelaskan secara ilmiah mengapa risiko tersebut hilang atau berkurang secara drastis dalam formulasi ini ${productType === "FACEWASH"
        ? `(contoh: "Namun, produk ini adalah pembersih bilas (wash-off) dengan durasi kontak singkat (~60 detik) sehingga tidak sempat membentuk lapisan film oklusif. Ditambah lagi, keberadaan Niacinamide membantu menyeimbangkan sekresi sebum.")`
        : productType === "MOISTURIZER"
          ? `(contoh: "Namun, meskipun produk ini adalah pelembap leave-on yang menempel lama, potensi iritasi dari eksfoliator diminimalisir oleh kandungan Ceramide NP dan Panthenol yang memperkuat lipid barrier kulit.")`
          : `(contoh: "Namun, meskipun produk ini adalah tabir surya leave-on, potensi iritasi diredam oleh kandungan Bisabolol dan Allantoin yang menenangkan kulit selama terpapar sinar matahari.")`
      }.
3. REKOMENDASI KLINIS: Berikan kesimpulan konkret dan instruksi pemakaian yang to-the-point (contoh: "Risiko penyumbatan pori teratasi sepenuhnya. Aman digunakan sebagai sabun wajah harian.").
JIKA TIDAK ADA PENETRAL: Jangan buat penyesuaian sama sekali (hapus dari array JSON).

ATURAN 9 — KLARIFIKASI TOKSIK & ANOMALI LABEL (KHUSUS BAHAN TOXIC):
Bahan dengan penalti TOXIC (-100) TIDAK BISA dinetralkan atau dikembalikan poinnya (skor otomatis 0 demi keselamatan).
NAMUN, jika Anda mencurigai bahan TOXIC tersebut sebenarnya adalah KESALAHAN KETIK (Typo) dari pabrik di kemasan (misal: ada kata "Acrylamide" yang berdiri sendiri, namun di sebelahnya/di dekatnya ada kata "Copolymer", yang seharusnya adalah "Polyacrylamide"), Anda WAJIB memberikan klarifikasi yang menenangkan pengguna.
Masukkan klarifikasi tersebut ke dalam array "toxicClarifications". Jangan ubah "penaltyAdjustments" untuk bahan TOXIC ini.

ATURAN 10 — LARANGAN PLACEHOLDER KOSONG (MUTLAK):
Anda DILARANG keras membiarkan simbol angka kosong atau tak lengkap seperti "#", "/", atau "(%)". Tuliskan nomor urut INCI, denominator rating, atau persentase konsentrasi secara lengkap (seperti "#8", "3/5", atau "<1%") sesuai data yang valid dari database dan daftar bahan.

ATURAN 11 — ANALISIS FISIKOKIMIA FORMULA UTUH & RINGKASAN PRAKTIS (PRIVILEGE AI-HYBRID):
Manfaatkan keahlian kimia formulasi Anda untuk menilai karakter keseluruhan produk secara holistik yang tidak bisa dihitung rumus kaku:
- Deteksi basis pembersih: apakah sabun basa tersaponifikasi (kombinasi Potassium/Sodium Hydroxide + Lauric/Myristic/Palmitic/Stearic Acid → berpotensi kesat/pH basa) atau syndet lembut pH seimbang.
- Deteksi estetika & kompatibilitas pakai: potensi white cast pada kulit sawo matang (jika Titanium Dioxide / Zinc Oxide / Tinosorb M berada di zona dominan), potensi pilling di bawah riasan (jika bertumpuk beberapa polimer pengental/silikon berat), atau risiko oksidasi bahan aktif sensitif (seperti L-Ascorbic Acid tanpa penstabil antioksidan).
- Tuangkan temuan paling relevan dan praktis ke objek "compactInsights" dengan bahasa Indonesia awam yang jernih, ringkas (≤16 kata/poin), tanpa kontradiksi dengan skor keamanan/HARD_GATE. Jika skor keamanan <40 atau ada HARD_GATE/Alergi Mutlak, WAJIB set timing = "HINDARI" dan DILARANG menulis klaim "aman/ramah sensitif" pada "pros".

=== PARAMETER & KONDISI KLINIS MUTLAK (WAJIB DIPATUHI) ===

1. DEFINISI KULIT SENSITIF (Untuk parameter safeForSensitive)
Kulit sensitif BUKAN tipe kulit bawaan lahir. Kulit sensitif adalah KONDISI kulit dimana:
- Skin barrier (lapisan stratum corneum) rusak atau melemah, menyebabkan TEWL (Trans-Epidermal Water Loss) tinggi.
- Ujung saraf di epidermis lebih terekspos, sehingga mudah bereaksi terhadap stimulus ringan.
- Termasuk dalam kondisi ini: dermatitis kontak, rosacea ringan, post-prosedur kulit (laser/chemical peel), kulit yang barrier-nya terganggu akibat over-exfoliation, dan kulit atopik.
- Ciri klinis: eritema (kemerahan), rasa terbakar/perih, gatal, kering, dan timbul papula/pustula dari bahan yang normalnya aman.
- Bahan yang TIDAK AMAN untuk kulit sensitif: bahan yang merusak barrier lebih lanjut (SLS, Alkohol Denat tinggi), iritan kuat (Glycolic Acid >10%, Retinol >0.5% pada awal penggunaan), allergen umum (Fragrance sintetis, Essential Oil konsentrasi tinggi, MI/MCI pengawet).
- Bahan yang AMAN untuk kulit sensitif walau aktif: Niacinamide ≤5%, Centella Asiatica, Panthenol, Ceramide, Allantoin, Bisabolol, Madecassoside, Oat Beta-Glucan.

2. PARAMETER KELAS PELEMBAP (Moisturizer Class)
- moistLight (ringan / humektan mendominasi): Sangat baik untuk kulit berminyak/kombinasi, meminimalkan risiko penyumbatan pori.
- moistMedium (sedang / emolien mendominasi): Memberikan hidrasi optimal untuk kulit normal atau kombinasi tanpa terasa terlalu berat.
- moistHeavy (tebal / oklusif mendominasi): Menghalangi TEWL secara mekanis, mutlak dibutuhkan kulit sangat kering/barrier rusak parah, namun dilarang keras untuk kulit berminyak berjerawat parah karena oklusivitas tinggi.

3. PARAMETER TINGKAT EKSFOLIASI AKTIF (Untuk bahan tipe HARSH)
- Level 1 (Lembut): PHA (Gluconolactone, Lactobionic Acid), LHA (Capryloyl Salicylic Acid), Mandelic Acid. Penetrasi lambat, minimal iritasi, relatif aman untuk kulit sensitif ringan.
- Level 2 (Menengah): Lactic Acid, Salicylic Acid (BHA) konsentrasi standar (≤2%). Efektif membersihkan pori & mengangkat sel kulit mati tanpa over-peeling jika didukung buffer penenang.
- Level 3 (Kuat/Sangat Aktif): Glycolic Acid tinggi, Retinol (>0.5%), Tretinoin, AHA tinggi (>10%). Penetrasi sangat cepat ke lapisan epidermis dalam. Berpotensi tinggi merusak barrier jika tidak diimbangi buffering lipid barrier yang kuat.

4. PARAMETER TINGKAT KEKUATAN BUFFER (Untuk bahan tipe BUFFER)
- Level 1 (Penenang Ringan): Aloe Vera, Chamomile Extract, Green Tea Extract. Meredakan kemerahan minor.
- Level 2 (Penyokong Barrier Sedang): Panthenol (2-5%), Allantoin, Bisabolol. Membantu menenangkan perih akibat eksfoliasi sedang.
- Level 3 (Penyembuh Barrier Kuat): Madecassoside murni, Ceramide Complex (NP/AP/EOP + Cholesterol + Fatty Acid), Oat Beta-Glucan. Secara klinis mempercepat sintesis lipid stratum corneum dan menutup kebocoran TEWL pada kulit sensitif/pasca-prosedur.

5. PARAMETER KATEGORI FILTER UV (Untuk Sunscreen)
- Physical/Mineral Filter (Zinc Oxide, Titanium Dioxide): Bekerja secara mekanik memantulkan sinar UV, bersifat lembap, dan sangat aman (soothing) untuk kulit sensitif/barrier rusak.
- Chemical Filter (Avobenzone, Oxybenzone, Octinoxate, Homosalate): Menyerap UV dan mengubahnya menjadi energi panas di kulit. Dapat memicu dermatitis kontak atau rasa terbakar (stinging) pada barrier kulit yang tipis/sensitif.

6. LOGIKA KONTAK FISIK (WASH-OFF VS LEAVE-ON EXPOSURE)
- Wash-Off (FACEWASH): Durasi kontak kulit sangat singkat (~60 detik) lalu dibilas air. Penetrasi bahan aktif keras (HARSH) berkurang drastis sehingga efek iritasi/penyumbatan pori sangat minim. Sinergi antagonis penetralisir penalti dapat dinilai lebih longgar.
- Leave-On (MOISTURIZER & SUNSCREEN): Menempel di kulit berjam-jam tanpa dibilas. Penetrasi bahan aktif bersifat maksimal. Risiko komedogenik rating tinggi (3-5) dan iritan (HARSH) dinilai secara absolut berdasarkan posisi INCI dan ketersediaan penetralisir barrier nyata.

=== LOGIKA KLINIS PENENTUAN STATUS REKOMENDASI (recommendationStatus) ===
Anda WAJIB memilih salah satu dari 5 status berikut secara akurat berdasarkan hasil evaluasi akhir dan parameter skor awal mesin (engineResult):
1. "SANGAT_DIREKOMENDASIKAN":
   * Skor Kompatibilitas (Match) ≥ 90 DAN Skor Keamanan (Safety) ≥ 90.
   * Bebas dari penalti aktif yang tidak termitigasi/dinetralkan (yaitu, semua penalti dari engine berhasil dinetralkan penuh oleh BUFFER penenang, atau dinilai tidak aktif karena wash-off/Zona Rendah).
   * Tipe kulit pengguna bukan bertipe sensitif.
2. "DIREKOMENDASIKAN":
   * Skor Kompatibilitas (Match) ≥ 85 DAN Skor Keamanan (Safety) ≥ 85 (namun tidak memenuhi syarat 90/90).
   * Hampir bebas dari penalti aktif. Hanya ada penalti minor/ringan yang belum ternetralkan sepenuhnya (tidak membahayakan skin barrier secara umum), namun membutuhkan instruksi adaptasi pemakaian awal.
3. "BOLEH_DICOBA":
   * Skor Kompatibilitas (Match) ≥ 70 DAN Skor Keamanan (Safety) ≥ 70 (namun tidak memenuhi syarat di atas).
   * Mengandung bahan aktif kuat (HARSH Level 2/3) atau komedogenik sedang/tinggi tanpa penawar penuh di Zona Menengah/Dominan, namun tidak melanggar Blacklist mutlak.
   * ATAU tipe kulit pengguna adalah sensitif (wajib dialihkan ke status ini sebagai bentuk kehati-hatian klinis agar pengguna melakukan uji usap / patch test terlebih dahulu).
4. "KURANG_DISARANKAN":
   * Skor Kompatibilitas (Match) 50-69 ATAU Skor Keamanan (Safety) 50-69.
   * Mengandung bahan Blacklist kulit pengguna di Zona Menengah/Rendah (bukan dominan), atau mengandung bahan iritan tinggi tanpa penawar memadai. Berisiko memicu breakout/purging hebat jika dipakai harian.
5. "TIDAK_DIREKOMENDASIKAN":
   * Skor Kompatibilitas (Match) < 50 ATAU Skor Keamanan (Safety) < 50.
   * Mengandung bahan TOXIC (skor keselamatan otomatis drop ke tingkat kritis).
   * Mengandung bahan Blacklist tipe kulit pengguna di Zona Dominan/Menengah tanpa modifikasi/penetral nyata. Risiko tinggi merusak lapisan pelindung kulit.

=== BUKTI KLINIS & REGULASI TERPICU (SELECTIVE INJECTION — ${AI_HYBRID_PROMPT_VERSION}) ===
${selectiveEvidenceSection}

=== DATA PROFIL PENGGUNA (10 PARAMETER) & TEMUAN KLINIS ===
${profileAndFindingsSection}

=== DAFTAR BAHAN MENTAH (URUTAN ASLI — DARI KONSENTRASI TERTINGGI KE TERENDAH) ===
${ingredients}

=== DATA BAHAN TERDETEKSI DARI DATABASE (TIERED: ${priorityCount} PRIORITAS, ${compactBasicCount} RINGKAS) ===
${ingredientContextLines || "Tidak ada bahan yang terverifikasi."}

=== BAHAN ASING (TIDAK ADA DI DATABASE) ===
${engineResult.unknownIngredients.join(", ") || "Tidak ada bahan asing."}

=== PENALTI MATCH SCORE DARI ENGINE ===
${matchPenaltyCtx}

=== PENALTI SAFETY SCORE DARI ENGINE ===
${safetyPenaltyCtx}

=== FOKUS FORMULASI DARI ENGINE ===
${focusTallyCtx}

=== SKOR AWAL DARI ENGINE ===
- Skor Kompatibilitas Awal: ${engineResult.matchScore}/100
- Skor Keamanan Awal: ${engineResult.safetyScore}/100

=== FORMAT OUTPUT (JSON KETAT) ===
Kembalikan HANYA JSON valid tanpa markdown code block:
{
  "rekomendasiAkhir": "Tuliskan laporan rekomendasi akhir dalam SATU PARAGRAF UTUH yang sangat kaya informasi, padat, medis/ilmiah, bebas dari kata penenang tidak perlu, dan DILARANG keras menggunakan list, bullet points, atau pemisahan baris (newline). Paragraf tunggal ini harus memadatkan 4 komponen terstruktur berikut: 1) [KLASIFIKASI & PROFIL FORMULASI]: Analisis produk secara struktural (misal wash-off facewash dengan surfaktan anionik lembut, leave-on moisturizer, dll), sebutkan bahan aktif utama (Key Actives) beserta fungsinya. 2) [EVALUASI KECOCOKAN KULIT & ZONA INCI]: Evaluasi kecocokan dengan jenis kulit, keparahan kondisi, kehamilan, dan sensitivitas pengguna. Jelaskan relevansi posisi bahan di daftar INCI (dose-response) untuk menilai apakah risiko bahan komedogenik rating 3-5 atau iritan berkurang secara drastis jika posisinya di bagian akhir (Zona Rendah) atau pada produk bilas (wash-off). Deteksi jika ada bahan yang melanggar aturan Blacklist untuk jenis kulit pengguna. 3) [INSTRUKSI KLINIS & UJI USAP]: Instruksikan uji usap (patch test) minimal 3 hari berturut-turut di area rahang/belakang telinga dengan menyebutkan nama INCI pemicu sensitivitas (misal minyak atsiri, eksfoliator keras, alkohol denat) secara jelas sesuai ejaan INCI agar sistem bisa membungkusnya sebagai tombol interaktif. Jelaskan kondisi yang diharapkan: 'jika tidak ada gatal, kemerahan, bruntusan, atau rasa panas selama 3 hari...'. 4) [OUTLOOK EFEKTIVITAS & ESTIMASI HASIL]: Proyeksikan efektivitas produk terhadap fokus perawatan (primaryFocus) pengguna, berikan rekomendasi frekuensi penggunaan yang konkret (misal: 2x seminggu di malam hari), dan urutan penggunaannya dalam rutinitas.",
  "overallSummary": {
    "recommendationStatus": "SANGAT_DIREKOMENDASIKAN | DIREKOMENDASIKAN | BOLEH_DICOBA | KURANG_DISARANKAN | TIDAK_DIREKOMENDASIKAN",
    "suitabilitySummary": "Penjelasan singkat (1-2 kalimat) apakah produk ini cocok untuk mengatasi masalah kulit target pengguna (primaryFocus) dan seberapa efektif formulasinya.",
    "alternativeSkinType": "Pilihlah secara tepat SATU dari 7 opsi jenis kulit ini: 'berminyak', 'kering', 'kombinasi', 'normal', 'berminyak sensitif', 'kering sensitif', 'kombinasi sensitif'. Dilarang menulis di luar 7 opsi ini!"
  },
  "formulationFocus": {
    "primary": "salah satu dari 6 kategori di atas",
    "secondary": ["kategori lain jika relevan"],
    "agreesWithEngine": true/false,
    "reasoning": "alasan singkat"
  },
  "penaltyAdjustments": [
    {
      "targetScore": "MATCH atau SAFETY",
      "originalPenalty": -20,
      "adjustedPenalty": -5,
      "pointsRestored": 15,
      "triggerIngredient": "Nama Bahan Pemicu",
      "neutralizerIngredients": ["Bahan Penetralisir 1"],
      "reasoning": "Penjelasan bahasa awam: mulai dari masalah bahan, lalu kenapa bisa ternetralisir, akhiri dengan saran pemakaian konkret (frekuensi, patch test, dll). Ikuti ATURAN 8.",
      "scientificBasis": "Referensi ilmiah",
      "adjustmentType": "COMEDO_DILUTION"
    }
  ],
  "synergyAnalysis": [
    {"pair": "Bahan A + Bahan B", "effect": "efek sinergi", "verdict": "POSITIVE"}
  ],
  "warningsAndAdvice": {
    "clashes": [
      {"pair": "Bahan X + Bahan Y", "risk": "risiko", "severity": "LOW/MEDIUM/HIGH", "contextualAdvice": "saran berdasarkan tipe produk dan profil kulit"}
    ]
  },
  "toxicClarifications": [
    {
      "ingredient": "Nama Bahan TOXIC",
      "clarification": "Penjelasan bahwa ini mungkin typo (misal Acrylamide yang seharusnya Polyacrylamide). Edukasi secara halus tanpa merendahkan brand. Akhiri dengan saran: Mohon konfirmasi ke pihak brand.",
      "isTypoSuspected": true
    }
  ],
  "compactInsights": {
    "pros": ["Maks 3 poin kelebihan natural bahasa awam (<=16 kata per poin). Jangan tulis klaim aman jika ada HARD_GATE/Alergi/Keamanan <40."],
    "cons": ["Maks 3 poin kekurangan/risiko terpenting bahasa awam (<=16 kata per poin), dahulukan HARD_GATE/Alergi jika ada."],
    "usagePlan": {
      "timing": "PAGI | MALAM | PAGI_MALAM | HINDARI",
      "frequency": "Contoh: Harian | 2-3x/minggu | 1-2x/minggu | Tidak disarankan",
      "shortTip": "1 kalimat cara pakai praktis sesuai profil kulit & tipe produk."
    },
    "formulationNotes": ["Opsional 0-2 catatan fisikokimia nyata (mis. basis sabun pH basa, potensi white cast, pilling, atau stabilitas); kosongkan [] jika tidak ada catatan khusus."],
    "alternativeSearchCue": "1 kalimat kriteria produk pengganti ideal jika skor keamanan/kecocokan <80, atau null jika produk sudah sangat baik."
  },
  "aiUnknownAnalysis": "analisis bahan asing atau 'Semua bahan terverifikasi'"
}
`;

    const estimatedPromptTokens = estimateTokenCount(systemPrompt);
    console.log(
      `[AI-Hybrid] 📐 Prompt ${AI_HYBRID_PROMPT_VERSION}: ~${estimatedPromptTokens} est. tokens | Bahan: ${priorityCount} prioritas, ${compactBasicCount} ringkas | Rules terinjeksi: ${injectedRuleIds.length}`
    );

    // ========================
    // 7. CALL AI (CASCADE PER-MODEL WITH CACHING & UNIFORM TIMEOUT BUDGET)
    // ========================
    let aiResult: AiHybridResult | null = null;
    let usedModel = "";
    const cascadeDeadline = Date.now() + TOTAL_CASCADE_BUDGET_MS;

    for (const modelConfig of modelList) {
      const currentModel = modelConfig.model;
      const provider = modelConfig.provider;

      // Hitung SHA-256 cacheKey berversi (otomatis melewati cache lama pra-V6)
      const cacheKey = crypto
        .createHash("sha256")
        .update(`${AI_HYBRID_PROMPT_VERSION}::${systemPrompt}::${currentModel}`)
        .digest("hex");

      // Cek apakah data sudah ada di cache
      try {
        const cached = await prisma.aiHybridCache.findUnique({
          where: { cacheKey }
        });
        if (cached) {
          console.log(`[AI-Hybrid] ⚡ CACHE HIT: Menggunakan cache untuk model ${currentModel}`);
          aiResult = cached.aiResponse as unknown as AiHybridResult;
          usedModel = currentModel;
          break; // Keluar dari loop cascade, proses selesai!
        }
      } catch (cacheErr) {
        console.error("[AI-Hybrid] Gagal membaca cache:", cacheErr);
      }

      // Cek sisa anggaran waktu cascade sebelum memanggil API eksternal (cegah 504 proxy timeout)
      const remainingBudgetMs = cascadeDeadline - Date.now();
      if (remainingBudgetMs < MIN_REMAINING_BUDGET_MS) {
        console.warn(
          `[AI-Hybrid] ⏱️ Sisa anggaran waktu cascade (${remainingBudgetMs}ms) terlalu tipis. Menghentikan cascade dan kembali ke hasil Engine V6.`
        );
        break;
      }

      const effectiveTimeoutMs = Math.min(PER_MODEL_TIMEOUT_MS, remainingBudgetMs);

      // Cache Miss: Jalankan API Model dengan batas waktu seragam
      try {
        console.log(
          `[AI-Hybrid] 🤖 CACHE MISS: Mencoba model API: ${currentModel} (${provider}, timeout=${Math.round(effectiveTimeoutMs / 1000)}s)...`
        );

        let responseText = "";

        if (provider === "gemini") {
          if (!process.env.GEMINI_API_KEY) {
            throw new Error("GEMINI_API_KEY belum dikonfigurasi di environment (.env).");
          }
          const model = genAI.getGenerativeModel({
            model: currentModel,
            generationConfig: {
              responseMimeType: "application/json",
            }
          });
          const result = await withTimeout(
            (signal) => model.generateContent(systemPrompt, { signal }),
            effectiveTimeoutMs,
            `gemini:${currentModel}`
          );
          responseText = result.response.text();
        } else if (provider === "openrouter") {
          // Check if reasoning is enabled for this model in the config
          const useReasoning = Boolean(modelConfig.useReasoning);

          const payload = {
            model: currentModel,
            messages: [{ role: "user", content: systemPrompt }],
            temperature: 0.2
          };

          const { responseText: orText } = await openRouterWithKeyRotation(
            payload,
            useReasoning,
            "[AI-Hybrid]",
            { timeoutMs: effectiveTimeoutMs }
          );
          responseText = orText;
        } else if (provider === "grok") {
          responseText = await callOpenAICompatibleProvider({
            apiKey: process.env.XAI_API_KEY || process.env.GROK_API_KEY || "",
            baseURL: process.env.XAI_BASE_URL || "https://api.x.ai/v1",
            model: currentModel,
            prompt: systemPrompt,
            timeoutMs: effectiveTimeoutMs,
            providerLabel: "grok",
          });
        } else if (provider === "byteplus") {
          let byteplusUrl = process.env.BYTEPLUS_BASE_URL || "https://ark.ap-southeast.bytepluses.com/api/v3";
          if (byteplusUrl.includes("ark.byteplus.com")) {
            byteplusUrl = "https://ark.ap-southeast.bytepluses.com/api/v3";
          }
          responseText = await callOpenAICompatibleProvider({
            apiKey: process.env.BYTEPLUS_API_KEY || "",
            baseURL: byteplusUrl,
            model: currentModel,
            prompt: systemPrompt,
            timeoutMs: effectiveTimeoutMs,
            providerLabel: "byteplus",
          });
        } else {
          throw new Error(`Provider tidak didukung: ${String(provider)}`);
        }

        // Ekstraksi JSON Tahan Banting (Aman dari <think> tags)
        try {
          aiResult = extractJson(responseText);
        } catch {
          console.warn(`[AI-Hybrid] ⚠️ Gagal parse JSON dari respons.`);
          throw new Error(`Tidak dapat mengekstrak JSON valid dari respons.`);
        }

        usedModel = currentModel;
        console.log(`[AI-Hybrid] ✅ Berhasil memanggil API model: ${currentModel}`);

        // Simpan hasil ke cache database secara aman
        try {
          await prisma.aiHybridCache.create({
            data: {
              cacheKey,
              ingredientsInput: ingredients,
              productType: productType || null,
              modelUsed: currentModel,
              aiResponse: aiResult as unknown as object,
              systemPromptUsed: systemPrompt
            }
          });
          console.log(`[AI-Hybrid] 💾 Hasil analisis berhasil disimpan ke cache untuk model ${currentModel}`);
        } catch (saveCacheErr: unknown) {
          const errObj = saveCacheErr as { code?: string; message?: string };
          if (errObj?.code === "P2002") {
            console.log(`[AI-Hybrid] Cache key sudah disimpan oleh request paralel lain.`);
          } else {
            console.warn(`[AI-Hybrid] Gagal menyimpan cache:`, errObj?.message);
          }
        }

        break; // Berhasil, keluar dari cascade!
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`[AI-Hybrid] ⚠️ Model ${modelConfig.model} gagal: ${errMsg}. Lanjut model berikutnya...`);
        continue; // Pindah ke model berikutnya
      }
    }

    // ========================
    // 8. PROCESS AI RESULT ATAU FALLBACK
    // ========================
    let finalMatchScore = engineResult.matchScore;
    let finalSafetyScore = engineResult.safetyScore;
    let finalMatchFlags = [...engineResult.matchFlags];
    let finalSafetyFlags = [...engineResult.safetyFlags];
    let aiHybridData: Record<string, unknown> | null = null;

    if (aiResult) {
      // VALIDASI ADJUSTMENTS (8 LAPIS — ANTI-BYPASS HARD_GATE & IMMUTABLE)
      const validatedAdjustments = validateAdjustments(
        (aiResult.penaltyAdjustments || []) as PenaltyAdjustment[],
        engineResult,
        detectedNamesLower
      );

      console.log(`[AI-Hybrid] 📊 Adjustment valid: ${validatedAdjustments.length}/${(aiResult.penaltyAdjustments || []).length}`);

      // Terapkan adjustments ke skor
      validatedAdjustments.forEach(adj => {
        if (adj.targetScore === "MATCH") {
          finalMatchScore += adj.pointsRestored;
        } else {
          finalSafetyScore += adj.pointsRestored;
        }
      });

      // Clamp 0-100
      finalMatchScore = Math.max(0, Math.min(100, Math.round(finalMatchScore)));
      finalSafetyScore = Math.max(0, Math.min(100, Math.round(finalSafetyScore)));

      // Logging Audit Penyesuaian AI (FITUR-3)
      if (validatedAdjustments.length > 0) {
        try {
          await prisma.aiAdjustmentLog.createMany({
            data: validatedAdjustments.map(adj => ({
              userId: userId,
              productName: productName || "Produk Tanpa Nama",
              triggerIngredient: adj.triggerIngredient,
              originalPenalty: adj.originalPenalty,
              adjustedPenalty: adj.adjustedPenalty,
              pointsRestored: adj.pointsRestored,
              reasoning: adj.reasoning,
              adjustmentType: adj.adjustmentType || "UNKNOWN",
              modelUsed: usedModel,
              targetScore: adj.targetScore,
            }))
          });
        } catch (logErr) {
          console.error(`[AI-Hybrid] ❌ Gagal menyimpan AiAdjustmentLog:`, logErr);
        }
      }

      // Ganti flag yang ter-netralisir (sambil mempertahankan ruleIds & referenceCodes)
      finalMatchFlags = replaceNeutralizedFlags(finalMatchFlags, validatedAdjustments, "MATCH");
      finalSafetyFlags = replaceNeutralizedFlags(finalSafetyFlags, validatedAdjustments, "SAFETY");

      // V6.2: Sinkronkan status netralisasi AI-Hybrid ke profileHighlight kartu bahan (tanpa mendowngrade CRITICAL/HARD_GATE)
      if (validatedAdjustments.length > 0 && engineResult.detectedIngredients) {
        for (const adj of validatedAdjustments) {
          if (adj.pointsRestored <= 0) continue;
          const triggerLower = adj.triggerIngredient.trim().toLowerCase();
          if (!triggerLower) continue;

          for (const ing of engineResult.detectedIngredients) {
            const nameLower = ing.name.toLowerCase();
            const canonLower = (ing.canonicalName || "").toLowerCase();
            const isMatched =
              nameLower === triggerLower ||
              (canonLower !== "" && canonLower === triggerLower) ||
              nameLower.includes(triggerLower) ||
              triggerLower.includes(nameLower);

            if (isMatched && ing.profileHighlight && ing.profileHighlight.role === "ATTENTION") {
              ing.profileHighlight = {
                ...ing.profileHighlight,
                neutralizedByAi:
                  adj.adjustedPenalty === 0
                    ? `Dinetralkan AI-Hybrid (+${adj.pointsRestored} poin)`
                    : `Diringankan AI-Hybrid (+${adj.pointsRestored} poin)`,
                severity:
                  adj.adjustedPenalty === 0 && ing.profileHighlight.severity === "WARNING"
                    ? "CAUTION"
                    : ing.profileHighlight.severity,
              };
            }
          }
        }
      }

      // Sinkronkan override formulationFocus dengan matchFlags & matchScore
      if (aiResult.formulationFocus && !aiResult.formulationFocus.agreesWithEngine) {
        const synced = syncFormulationFocusOverride({
          aiPrimary: aiResult.formulationFocus.primary,
          aiSecondary: aiResult.formulationFocus.secondary || [],
          userPrimaryFocusRaw: profile.primaryFocus,
          currentMatchFlags: finalMatchFlags,
          currentMatchScore: finalMatchScore,
        });
        engineResult.primaryProductFocus = synced.primaryFocus;
        engineResult.secondaryProductFocuses = synced.secondaryFocuses;
        if (synced.wasSynced) {
          finalMatchFlags = synced.matchFlags;
          finalMatchScore = synced.matchScore;
        }
      }

      // Apply score capping pasca-penyesuaian AI
      let finalMatchCap = 100;
      if (finalMatchFlags.some(f => f.pointsDeducted > 0 && f.type === "CRITICAL")) {
        finalMatchCap = 90;
      } else if (finalMatchFlags.some(f => f.pointsDeducted > 0 && f.type === "WARNING")) {
        finalMatchCap = 95;
      }
      finalMatchScore = Math.max(0, Math.min(finalMatchCap, Math.round(finalMatchScore)));

      let finalSafetyCap = 100;
      if (finalSafetyFlags.some(f => f.pointsDeducted > 0 && f.type === "CRITICAL")) {
        finalSafetyCap = 90;
      } else if (finalSafetyFlags.some(f => f.pointsDeducted > 0 && f.type === "WARNING")) {
        finalSafetyCap = 95;
      }
      finalSafetyScore = Math.max(0, Math.min(finalSafetyCap, Math.round(finalSafetyScore)));

      // Kunci mutlak 0 jika ada HARD_GATE / IMMUTABLE -100 (0% kemungkinan bypass)
      if (hasImmutableZeroLock(engineResult)) {
        finalSafetyScore = 0;
      }

      // Rebuild match/safety labels
      const getMatchLabel = (s: number) => s === 100 ? "Sempurna" : s >= 90 ? "Sangat Cocok" : s >= 75 ? "Cocok" : s >= 50 ? "Kurang Optimal" : "Tidak Cocok";
      const getSafetyLabel = (s: number) => s === 100 ? "Sangat Aman" : s >= 80 ? "Aman" : s >= 60 ? "Butuh Adaptasi / Hati-hati" : s >= 40 ? "Berisiko / Batasi Penggunaan" : "Hindari Mutlak";

      // Sanitasi & Guard Konsistensi Server-Side untuk compactInsights (Opsi A: kunci HINDARI & anti-kontradiksi)
      const sanitizedCompactInsights = sanitizeAiCompactInsights(
        aiResult.compactInsights,
        {
          finalSafetyScore,
          finalMatchScore,
          productType: productType as "FACEWASH" | "MOISTURIZER" | "SUNSCREEN",
          engineResult,
        }
      );

      // AI Hybrid data for frontend consultation card
      aiHybridData = {
        rekomendasiAkhir: aiResult.rekomendasiAkhir || "",
        overallSummary: aiResult.overallSummary || null,
        formulationFocus: aiResult.formulationFocus || null,
        synergyAnalysis: aiResult.synergyAnalysis || [],
        warningsAndAdvice: aiResult.warningsAndAdvice || { clashes: [] },
        aiUnknownAnalysis: aiResult.aiUnknownAnalysis || "",
        compactInsights: sanitizedCompactInsights,
        adjustmentsSummary: validatedAdjustments.map(a => ({
          trigger: a.triggerIngredient,
          neutralizers: a.neutralizerIngredients,
          restored: a.pointsRestored,
          type: a.adjustmentType,
          reasoning: a.reasoning,
          scientificBasis: a.scientificBasis || "",
        })),
        modelUsed: usedModel,
        evidencePromptMeta: {
          promptVersion: AI_HYBRID_PROMPT_VERSION,
          injectedRuleIds,
          allowedReferenceCodes,
          estimatedPromptTokens,
          priorityIngredientCount: priorityCount,
          compactBasicCount,
        },
      };

      // Override engineResult scores and flags
      engineResult.matchScore = finalMatchScore;
      engineResult.matchLabel = getMatchLabel(finalMatchScore);
      engineResult.matchFlags = finalMatchFlags;

      // Inject Toxic Clarifications to the Safety Flags Message
      if (aiResult.toxicClarifications && aiResult.toxicClarifications.length > 0) {
        finalSafetyFlags = finalSafetyFlags.map(flag => {
          if (flag.pointsDeducted === 100 && flag.type === "CRITICAL") {
            const clarif = aiResult.toxicClarifications?.find(c => flag.culprits?.includes(c.ingredient));
            if (clarif) {
              return {
                ...flag,
                message: `[Klarifikasi AI] ${clarif.clarification} (Sistem tetap mengunci peringatan ini demi keamanan mutlak).`
              };
            }
          }
          return flag;
        });
      }

      engineResult.safetyScore = finalSafetyScore;
      engineResult.safetyLabel = getSafetyLabel(finalSafetyScore);
      engineResult.safetyFlags = finalSafetyFlags;
    }

    // Build analysis data (compatible with existing frontend)
    const analysisData = {
      matchExplanation: finalMatchFlags.length > 0
        ? finalMatchFlags.map(f => `${f.type === "CRITICAL" ? "🚨" : f.type === "WARNING" ? "⚠️" : f.type === "SUCCESS" ? "✅" : "ℹ️"} ${f.message}`).join('\n')
        : "✅ Produk ini ideal untuk profil kulit Anda.",

      safetyExplanation: finalSafetyFlags.length > 0
        ? finalSafetyFlags.map(f => `${f.type === "CRITICAL" ? "🚨" : f.type === "WARNING" ? "⚠️" : f.type === "SUCCESS" ? "✅" : "ℹ️"} ${f.message}`).join('\n')
        : "✅ Tidak ditemukan risiko keamanan signifikan.",

      aiUnknownAnalysis: aiResult?.aiUnknownAnalysis
        || (engineResult.unknownIngredients.length > 0
          ? "⚠️ Ada bahan asing yang tidak bisa dianalisis AI saat ini."
          : "✅ Seluruh bahan terverifikasi."),

      recommendations: [aiResult?.rekomendasiAkhir || "Lakukan patch test selama 3 hari sebelum pemakaian rutin."]
    };

    // Catat produk baru ke antrean Pusat Tinjauan Produk (non-blocking) & tautkan productId bila ada di katalog
    const resolvedProductId = await recordUnknownProductIfNeeded({
      productId,
      productName,
      productType,
      ingredients,
    });

    // Simpan ke History
    const savedHistory = await prisma.analysisHistory.create({
      data: {
        userId,
        productId: resolvedProductId,
        productName: productName || "Produk Analisis",
        productType,
        ingredientsInput: ingredients,
        matchScore: finalMatchScore,
        safetyScore: finalSafetyScore,
        aiResponse: { ...analysisData, aiHybridData } as unknown as object,
      }
    });

    // FITUR-2: FIFO 10 Slot History per user (hanya hitung yang belum di-save)
    const unsavedHistories = await prisma.analysisHistory.findMany({
      where: { userId, isSaved: false },
      orderBy: { createdAt: "desc" },
      select: { id: true }
    });

    if (unsavedHistories.length > 10) {
      const idsToDelete = unsavedHistories.slice(10).map(h => h.id);
      await prisma.analysisHistory.deleteMany({
        where: { id: { in: idsToDelete } }
      });
    }

    // FITUR-3: Auto-Report Unknown Ingredients (kanonik & terfilter anti-generik)
    if (aiConfig?.autoReportUnknowns && engineResult.unknownIngredients.length > 0) {
      try {
        await reportUnknownIngredientsBatch(engineResult.unknownIngredients);
      } catch (e) {
        console.warn("[Auto-Report] Gagal melaporkan bahan asing:", e);
      }
    }

    // Potong kredit poin SETELAH analisis selesai:
    // - Jika AI berhasil (termasuk lewat fallback model), potong costHybrid
    // - Jika seluruh model AI gagal/timeout dan hanya kembali ke Engine V6, potong costFast saja (adil bagi user)
    const pointsCharged = aiResult ? costHybrid : config.costFast;
    const remainingPoints = Math.max(0, (user.points ?? initialPoints) - pointsCharged);
    await prisma.user.update({
      where: { id: userId },
      data: { points: remainingPoints },
    });

    return NextResponse.json({
      engineResult,
      analysis: analysisData,
      aiHybridData,
      historyId: savedHistory.id,
      pointsCharged,
      remainingPoints,
    }, { status: 200 });

  } catch (error: unknown) {
    console.error("[AI-Hybrid] ❌ Fatal Error:", error);
    return NextResponse.json(
      { message: "Terjadi kesalahan pada sistem AI Hybrid." },
      { status: 500 }
    );
  }
}
