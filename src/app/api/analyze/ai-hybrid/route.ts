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
import { computeOverallScore } from "@/lib/clinicalEvidence/overallScore";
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
const MIN_MODEL_TIMEOUT_MS = 8_000;
const MAX_MODEL_TIMEOUT_MS = 110_000;
const MAX_CASCADE_BUDGET_MS = 115_000;

const PER_MODEL_TIMEOUT_MS = Math.max(
  MIN_MODEL_TIMEOUT_MS,
  Math.min(MAX_MODEL_TIMEOUT_MS, Number(process.env.AI_HYBRID_MODEL_TIMEOUT_MS) || 30_000)
);
const TOTAL_CASCADE_BUDGET_MS = Math.max(
  PER_MODEL_TIMEOUT_MS + 10_000,
  Math.min(MAX_CASCADE_BUDGET_MS, Number(process.env.AI_HYBRID_TOTAL_BUDGET_MS) || 55_000)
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
 * - Memisahkan role "system" (aturan statis) & "user" (data produk) agar Prefix Prompt Caching aktif.
 * - Mendukung reasoning_effort yang dapat diatur dari Admin (default "low" agar model reasoning cepat).
 * - Otomatis downgrade (retry tanpa response_format / reasoning_effort) jika model tertentu menolak parameter tsb (HTTP 400).
 */
async function callOpenAICompatibleProvider(params: {
  apiKey: string;
  baseURL: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
  providerLabel: string;
  reasoningEffort?: ReasoningEffortLevel;
}): Promise<string> {
  const {
    apiKey,
    baseURL,
    model,
    systemPrompt,
    userPrompt,
    timeoutMs,
    providerLabel,
    reasoningEffort,
  } = params;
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
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  let useJsonFormat = true;
  let activeEffort: Exclude<ReasoningEffortLevel, "auto"> | undefined =
    reasoningEffort && reasoningEffort !== "auto" ? reasoningEffort : undefined;

  for (let attempt = 0; attempt < 3; attempt++) {
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (attempt > 0 && remainingMs < MIN_REMAINING_BUDGET_MS) {
      break;
    }

    const body: Record<string, unknown> = {
      model,
      messages: baseMessages,
      temperature: 0.2,
    };
    if (useJsonFormat) {
      body.response_format = { type: "json_object" };
    }
    if (activeEffort) {
      body.reasoning_effort = activeEffort;
    }

    try {
      const response = await withTimeout(
        (signal) =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          client.chat.completions.create(body as any, { signal }),
        Math.max(MIN_REMAINING_BUDGET_MS, remainingMs),
        `${providerLabel}:${model}`
      );
      return response.choices[0]?.message?.content || "{}";
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      const msgLower = (errObj?.message || "").toLowerCase();
      const isBadRequest = errObj?.status === 400;

      if (isBadRequest && useJsonFormat && (msgLower.includes("response_format") || msgLower.includes("json_object"))) {
        console.warn(
          `[AI-Hybrid] ℹ️ Model ${model} (${providerLabel}) tidak mendukung response_format=json_object, mencoba tanpa parameter tersebut...`
        );
        useJsonFormat = false;
        continue;
      }

      if (
        isBadRequest &&
        activeEffort &&
        (msgLower.includes("reasoning") || msgLower.includes("effort") || msgLower.includes("unsupported") || msgLower.includes("invalid"))
      ) {
        if (activeEffort === "none") {
          console.warn(
            `[AI-Hybrid] ℹ️ Model ${model} (${providerLabel}) tidak mendukung reasoning_effort='none', mencoba dengan 'low'...`
          );
          activeEffort = "low";
        } else {
          console.warn(
            `[AI-Hybrid] ℹ️ Model ${model} (${providerLabel}) tidak mendukung reasoning_effort='${activeEffort}', mencoba tanpa parameter tersebut...`
          );
          activeEffort = undefined;
        }
        continue;
      }

      throw err;
    }
  }

  throw new Error(`Model ${model} (${providerLabel}) gagal setelah penyesuaian parameter.`);
}


// ========================
// TYPES
// ========================
export type ModelProvider = "gemini" | "byteplus" | "openrouter" | "grok";
export type ReasoningEffortLevel = "auto" | "none" | "low" | "medium" | "high";

export interface ModelConfig {
  provider: ModelProvider;
  model: string;
  label?: string;
  useReasoning?: boolean;
  reasoningEffort?: ReasoningEffortLevel;
  timeoutSeconds?: number;
}

const VALID_REASONING_EFFORTS = new Set<ReasoningEffortLevel>([
  "auto",
  "none",
  "low",
  "medium",
  "high",
]);

function resolveEffectiveReasoningEffort(config: ModelConfig): ReasoningEffortLevel {
  if (config.reasoningEffort && VALID_REASONING_EFFORTS.has(config.reasoningEffort)) {
    return config.reasoningEffort;
  }
  if (config.useReasoning) {
    return "high";
  }
  // Default aman & cepat untuk provider OpenAI-compatible (termasuk model native reasoning seperti Grok 4.7)
  if (config.provider === "grok" || config.provider === "byteplus") {
    return "low";
  }
  return "auto";
}

function resolveModelTimeoutMs(config: ModelConfig): number {
  if (
    typeof config.timeoutSeconds === "number" &&
    Number.isFinite(config.timeoutSeconds) &&
    config.timeoutSeconds > 0
  ) {
    return Math.max(
      MIN_MODEL_TIMEOUT_MS,
      Math.min(MAX_MODEL_TIMEOUT_MS, Math.round(config.timeoutSeconds * 1000))
    );
  }
  return PER_MODEL_TIMEOUT_MS;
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
    } = buildTieredIngredientContext(engineResult, dictionary, 90);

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
    // 6. BUILD SPLIT PROMPT (STATIC SYSTEM INSTRUCTION + DYNAMIC USER DATA)
    // Memisahkan instruksi statis agar Automatic Prefix Prompt Caching aktif di semua provider!
    // ========================
    const totalIngredientsCount = engineResult.detectedIngredients.length + engineResult.unknownIngredients.length;
    const topThird = Math.max(1, Math.round(totalIngredientsCount / 3));
    const midThird = Math.max(topThird + 1, Math.round(totalIngredientsCount * 2 / 3));

    const staticSystemPrompt = `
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
Gunakan pembagian zona adaptif (Dominan / Menengah / Rendah) serta Garis Batas 1% yang diberikan di data produk pengguna.
PENGECUALIAN ILMIAH WAJIB: Bahan berlabel [Potent<1%] (Retinol/Retinoid, Peptides, Ceramide, Madecassoside, Allantoin, Bisabolol, Adenosine, Hyaluronic Acid), Alergen Kontak EU 2023/1545 (aktif sejak 0,001%), dan seluruh aturan HARD_GATE TETAP aktif/berisiko penuh meskipun berada di bawah Garis Batas 1%!

ATURAN 3B — EVALUASI PENALTI BERBASIS DOSE-RESPONSE (WAJIB):
Jika bahan memiliki section [AMBANG KONSENTRASI & DOSE-RESPONSE] di Analisis Mendalam-nya, GUNAKAN data tersebut untuk mengevaluasi apakah penalti engine masih relevan berdasarkan estimasi konsentrasi dari posisi INCI.
Jika TIDAK ADA data dose-response untuk bahan tersebut, gunakan estimasi umum: bahan di Zona Rendah dengan komedogenik ≥3 TETAP mendapat peringatan namun dengan catatan bahwa "risiko berkurang signifikan karena konsentrasi rendah".
KAMU DILARANG menyebutkan angka persentase spesifik ke pengguna (seperti ">5%", "3%"). Gunakan narasi deskriptif seperti "berada di posisi atas/dominan" atau "sebagai pelengkap di akhir daftar".

ATURAN 4 — BAHASA OUTPUT & NADA KONSULTASI (TONE):
Gunakan bahasa Indonesia baku yang edukatif, berempati, dan objektif. DILARANG menakut-nakuti (fear-mongering) atau menjanjikan kesembuhan instan.
- Peringatan CRITICAL (Merah): Jangan sekadar melarang. Jelaskan risiko spesifiknya lalu beri solusi.
- Peringatan WARNING (Kuning): Gunakan nada membimbing (mis. mulai 2x seminggu di malam hari).
- SUCCESS (Hijau): Beri apresiasi rasional.

ATURAN 5 — FOKUS FORMULASI:
Pilih fokus utama dari HANYA 6 kategori ini:
1. "Mencerahkan & Bekas Jerawat" (Arbutin, Tranexamic Acid, Vitamin C, Kojic Acid, Licorice Root Extract).
2. "Mengatasi Jerawat & Mengontrol Sebum" (Salicylic Acid, Benzoyl Peroxide, Niacinamide, Zinc PCA, Tea Tree Oil, Sulfur).
3. "Mengencangkan & Menyamarkan Garis Halus" (Retinol, Peptides, Adenosine, Bakuchiol, Resveratrol, Vitamin E).
4. "Memperbaiki Skin Barrier & Hidrasi" (Ceramide NP/AP/EOP, Cholesterol, Hyaluronic Acid, Squalane, Fatty Acids, Urea).
5. "Menenangkan Kemerahan (Soothing)" (Centella Asiatica/Madecassoside, Panthenol, Bisabolol, Allantoin, Colloidal Oatmeal).
6. "Eksfoliasi & Mengurangi Tampilan Pori-pori" (Glycolic Acid, Lactic Acid, PHA, Enzim Papain, BHA, Azelaic Acid).

PENGETATAN FOKUS BERDASARKAN DOSIS-RESPONS & INCI (WAJIB):
- Jika bahan aktif pendukung suatu fokus berada di ZONA RENDAH dan BUKAN bahan potent <1% (Retinol/Peptides), DILARANG memasukkannya ke manfaat sekunder (secondary).
- Manfaat sekunder harus didukung minimal satu Key Active aktif atau minimal 3 bahan di Zona Dominan/Menengah.

ATURAN 6 — SARAN KONTEKSTUAL BERDASARKAN TIPE PRODUK (SANGAT PENTING):
Tipe produk saat ini: ${productType}
${productType === "FACEWASH" ? `FACEWASH (Produk bilas — waktu kontak ~60 detik):
- EKSFOLIASI/IRITASI: Efek berkurang karena kontak singkat. Sarankan frekuensi adaptif (mis. 1x sehari malam atau 2-3x/minggu untuk kulit sensitif).
- KOMEDO: Efek SANGAT berkurang karena langsung dibilas, namun tetap waspada jika berada di posisi dominan.
- BATASAN PENGGUNAAN (Blacklist Kulit): Kontak singkat meringankan sebagian efek, tetapi tetap jelaskan risikonya secara jujur.` : ""}
${productType === "MOISTURIZER" ? `MOISTURIZER (Produk leave-on — menempel di kulit berjam-jam):
- EKSFOLIASI/IRITASI/KOMEDO: Efek PENUH. Wajib sarankan patch test 3 hari; untuk eksfolian kuat wajib malam hari & sunscreen pagi.
- BATASAN PENGGUNAAN (Blacklist Kulit): TIDAK ADA keringanan dari durasi kontak. Sampaikan tegas untuk menghindari atau mengganti produk.` : ""}
${productType === "SUNSCREEN" ? `SUNSCREEN (Produk leave-on + terpapar sinar UV):
- IRITASI/KOMEDO: Efek PENUH + risiko bertambah saat reapply. Sarankan patch test & double cleansing malam.
- BATASAN PENGGUNAAN (Blacklist Kulit): TIDAK ADA keringanan. Sarankan ganti sunscreen yang lebih aman.` : ""}

ATURAN 7 — HUKUM SINERGI ANTAGONIS (SYARAT MUTLAK NETRALISASI):
HANYA boleh menetralkan penalti jika ada BUKTI FISIK sinergi antagonis di dalam formulasi:
A. PENAWAR KOMEDOGENIK: HANYA agen keratolitik (Salicylic Acid/AHA/LHA/PHA) atau sebum-regulator (Niacinamide >2%, Zinc PCA, Retinoid). Pelembap (Ceramide/HA) TIDAK melarutkan komedo.
B. PENAWAR IRITASI ASAM/HARSH: HANYA penyokong lipid barrier (Ceramide Complex, Cholesterol, Fatty Acids) atau anti-inflamasi seluler kuat (Madecassoside, Asiaticoside, Panthenol, Bisabolol, Allantoin).
C. BAHAN TERLARANG SEBAGAI PENETRAL: Aqua/Water, pH Adjuster, Pengental (Carbomer/Xanthan Gum), Pengawet (Phenoxyethanol/Parabens), Glycerin/Butylene Glycol TIDAK PERNAH menjadi neutralizer.

ATURAN 8 — REASONING EDUKATIF & TO THE POINT:
Setiap reasoning dalam penaltyAdjustments HARUS padat, ilmiah, bebas basa-basi (tanpa "jangan khawatir"): 1) Diagnosis penalti, 2) Mekanisme netralisasi sesuai tipe produk (${productType}), 3) Rekomendasi klinis konkret. Jika tidak ada penetral valid, hapus dari array JSON.

ATURAN 9 — KLARIFIKASI TOKSIK & ANOMALI LABEL:
Bahan TOXIC (-100) TIDAK BISA dipulihkan poinnya. Jika dicurigai typo label kemasan (mis. "Acrylamide" di sebelah "Copolymer"), masukkan klarifikasi ke "toxicClarifications" tanpa menyentuh "penaltyAdjustments".

ATURAN 10 — LARANGAN PLACEHOLDER KOSONG:
DILARANG menulis simbol kosong seperti "#", "/", atau "(%)". Lengkapi angka sesuai data.

ATURAN 11 — ANALISIS FISIKOKIMIA FORMULA UTUH & RINGKASAN PRAKTIS (PRIVILEGE AI-HYBRID):
- Deteksi basis pembersih: sabun basa tersaponifikasi (Potassium/Sodium Hydroxide + Lauric/Myristic/Palmitic/Stearic Acid → berpotensi kesat/pH basa) vs syndet pH seimbang.
- Deteksi estetika & stabilitas: potensi white cast (ZnO/TiO2/Tinosorb M dominan), potensi pilling (polimer/silikon bertumpuk), atau oksidasi (L-Ascorbic Acid tanpa penstabil).
- Tuangkan ke "compactInsights" dengan bahasa Indonesia awam jernih (<=16 kata/poin), 100% konsisten dengan skor keamanan/HARD_GATE. Jika skor keamanan <40 atau ada HARD_GATE/Alergi Mutlak, WAJIB timing = "HINDARI" dan DILARANG klaim "aman/ramah sensitif" di "pros".

=== PARAMETER & KONDISI KLINIS MUTLAK ===
1. Kulit Sensitif: Kondisi barrier rusak/TEWL tinggi; waspadai SLS, Alkohol Denat tinggi, iritan kuat, fragrance/EO; aman: Niacinamide <=5%, Centella, Panthenol, Ceramide, Allantoin, Bisabolol, Madecassoside, Oat Beta-Glucan.
2. Kelas Pelembap: moistLight (humektan → berminyak/kombinasi), moistMedium (emolien → normal/kombinasi), moistHeavy (oklusif → sangat kering/barrier rusak, hindari untuk berminyak berjerawat parah).
3. Level HARSH: Lvl 1 (PHA/LHA/Mandelic), Lvl 2 (Lactic/BHA <=2%), Lvl 3 (Glycolic tinggi/Retinol >0.5%/Tretinoin/AHA >10%).
4. Level BUFFER: Lvl 1 (Aloe/Chamomile/Green Tea), Lvl 2 (Panthenol/Allantoin/Bisabolol), Lvl 3 (Madecassoside/Ceramide Complex/Oat Beta-Glucan).
5. Filter UV: Mineral/Physical (Zinc Oxide/TiO2 → soothing untuk sensitif) vs Chemical (Avobenzone/Oxybenzone/Octinoxate/Homosalate → potensi stinging di barrier tipis).
6. Kontak Fisik: FACEWASH (wash-off ~60 dtk) vs MOISTURIZER/SUNSCREEN (leave-on penuh).

=== LOGIKA PENENTUAN STATUS REKOMENDASI (recommendationStatus) ===
1. "SANGAT_DIREKOMENDASIKAN": Match >=90 & Safety >=90, bebas penalti aktif tak termitigasi, dan bukan kulit sensitif.
2. "DIREKOMENDASIKAN": Match >=85 & Safety >=85, hanya penalti minor.
3. "BOLEH_DICOBA": Match >=70 & Safety >=70, ATAU kulit pengguna sensitif (wajib patch test).
4. "KURANG_DISARANKAN": Match 50-69 ATAU Safety 50-69.
5. "TIDAK_DIREKOMENDASIKAN": Match <50 ATAU Safety <50, atau ada TOXIC / HARD_GATE / Blacklist dominan.

=== FORMAT OUTPUT (JSON KETAT) ===
Kembalikan HANYA JSON valid tanpa markdown code block:
{
  "rekomendasiAkhir": "SATU PARAGRAF UTUH padat, medis/ilmiah, tanpa bullet/newline, mencakup: 1) Klasifikasi & profil formulasi + Key Actives, 2) Evaluasi kecocokan profil & zona INCI, 3) Instruksi uji usap 3 hari menyebutkan nama INCI pemicu sensitivitas secara presisi, 4) Outlook efektivitas, frekuensi konkret, & urutan pakai.",
  "overallSummary": {
    "recommendationStatus": "SANGAT_DIREKOMENDASIKAN | DIREKOMENDASIKAN | BOLEH_DICOBA | KURANG_DISARANKAN | TIDAK_DIREKOMENDASIKAN",
    "suitabilitySummary": "1-2 kalimat singkat apakah produk cocok dengan fokus target pengguna.",
    "alternativeSkinType": "Pilih SATU dari 7 opsi: 'berminyak', 'kering', 'kombinasi', 'normal', 'berminyak sensitif', 'kering sensitif', 'kombinasi sensitif'."
  },
  "formulationFocus": {
    "primary": "salah satu dari 6 kategori di atas",
    "secondary": ["kategori lain jika relevan"],
    "agreesWithEngine": true,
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
      "reasoning": "Ikuti ATURAN 8: masalah bahan -> mekanisme netralisasi -> saran pemakaian konkret.",
      "scientificBasis": "Referensi ilmiah",
      "adjustmentType": "COMEDO_DILUTION"
    }
  ],
  "synergyAnalysis": [
    {"pair": "Bahan A + Bahan B", "effect": "efek sinergi", "verdict": "POSITIVE"}
  ],
  "warningsAndAdvice": {
    "clashes": [
      {"pair": "Bahan X + Bahan Y", "risk": "risiko", "severity": "LOW/MEDIUM/HIGH", "contextualAdvice": "saran sesuai tipe produk & profil"}
    ]
  },
  "toxicClarifications": [
    {
      "ingredient": "Nama Bahan TOXIC",
      "clarification": "Klarifikasi typo halus & sarankan konfirmasi ke brand.",
      "isTypoSuspected": true
    }
  ],
  "compactInsights": {
    "pros": ["Maks 3 poin kelebihan natural bahasa awam (<=16 kata/poin). Dilarang klaim aman jika ada HARD_GATE/Alergi/Keamanan <40."],
    "cons": ["Maks 3 poin kekurangan/risiko terpenting bahasa awam (<=16 kata/poin), dahulukan HARD_GATE/Alergi jika ada."],
    "usagePlan": {
      "timing": "PAGI | MALAM | PAGI_MALAM | HINDARI",
      "frequency": "Contoh: Harian | 2-3x/minggu | 1-2x/minggu | Tidak disarankan",
      "shortTip": "1 kalimat cara pakai praktis sesuai profil kulit & tipe produk."
    },
    "formulationNotes": ["Opsional 0-2 catatan fisikokimia nyata (sabun pH basa, white cast, pilling, oksidasi); kosongkan [] jika tidak ada."],
    "alternativeSearchCue": "1 kalimat kriteria produk pengganti ideal jika skor keamanan/kecocokan <80, atau null jika produk sudah sangat baik."
  },
  "aiUnknownAnalysis": "analisis bahan asing atau 'Semua bahan terverifikasi'"
}
`.trim();

    const dynamicUserPrompt = `
=== KONTEKS POSISI INCI PRODUK INI (${AI_HYBRID_PROMPT_VERSION}) ===
TOTAL BAHAN: ${totalIngredientsCount} bahan
- ZONA DOMINAN: Posisi #1 – #${topThird}
- ZONA MENENGAH: Posisi #${topThird + 1} – #${midThird}
- ZONA RENDAH: Posisi #${midThird + 1} – #${totalIngredientsCount}
- GARIS BATAS 1%: ${
  engineResult.inciPositionSummary?.onePercentLineIndex
    ? `Dimulai pada posisi #${engineResult.inciPositionSummary.onePercentLineIndex} (${engineResult.inciPositionSummary.onePercentMarkerName}). Semua bahan [BELOW_1_PERCENT] berada di estimasi <=1%.`
    : "Pewarna CI, pengawet <=1% (Phenoxyethanol/Parabens), pengental (Carbomer/Xanthan Gum), EDTA, & Fragrance berada di estimasi <=1%."
}

=== BUKTI KLINIS & REGULASI TERPICU (SELECTIVE INJECTION) ===
${selectiveEvidenceSection}

=== DATA PROFIL PENGGUNA (10 PARAMETER) & TEMUAN KLINIS ===
${profileAndFindingsSection}

=== DAFTAR BAHAN MENTAH (URUTAN ASLI) ===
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
`.trim();

    const combinedPromptForCache = `${staticSystemPrompt}\n\n${dynamicUserPrompt}`;
    const estimatedPromptTokens = estimateTokenCount(combinedPromptForCache);
    console.log(
      `[AI-Hybrid] 📐 Prompt ${AI_HYBRID_PROMPT_VERSION}: ~${estimatedPromptTokens} est. tokens | Bahan: ${priorityCount} prioritas, ${compactBasicCount} ringkas | Rules terinjeksi: ${injectedRuleIds.length}`
    );

    // ========================
    // 7. CALL AI (CASCADE PER-MODEL WITH CACHING & ADAPTIVE TIMEOUT BUDGET)
    // ========================
    let aiResult: AiHybridResult | null = null;
    let usedModel = "";
    const maxConfiguredTimeoutMs = modelList.reduce(
      (max, cfg) => Math.max(max, resolveModelTimeoutMs(cfg)),
      PER_MODEL_TIMEOUT_MS
    );
    const effectiveCascadeBudgetMs = Math.min(
      MAX_CASCADE_BUDGET_MS,
      Math.max(TOTAL_CASCADE_BUDGET_MS, maxConfiguredTimeoutMs + 15_000)
    );
    const cascadeDeadline = Date.now() + effectiveCascadeBudgetMs;

    for (const modelConfig of modelList) {
      const currentModel = modelConfig.model;
      const provider = modelConfig.provider;
      const effectiveEffort = resolveEffectiveReasoningEffort(modelConfig);
      const configuredModelTimeoutMs = resolveModelTimeoutMs(modelConfig);

      // Hitung SHA-256 cacheKey berversi + effort (agar ganti reasoningEffort di Admin menghasilkan cache baru)
      const cacheKey = crypto
        .createHash("sha256")
        .update(`${AI_HYBRID_PROMPT_VERSION}::${effectiveEffort}::${combinedPromptForCache}::${currentModel}`)
        .digest("hex");

      // Cek apakah data sudah ada di cache
      try {
        const cached = await prisma.aiHybridCache.findUnique({
          where: { cacheKey }
        });
        if (cached) {
          console.log(`[AI-Hybrid] ⚡ CACHE HIT: Menggunakan cache untuk model ${currentModel} (effort=${effectiveEffort})`);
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

      const effectiveTimeoutMs = Math.min(configuredModelTimeoutMs, remainingBudgetMs);

      // Cache Miss: Jalankan API Model dengan batas waktu per-model & split system/user
      const modelStartedAt = Date.now();
      try {
        console.log(
          `[AI-Hybrid] 🤖 CACHE MISS: Mencoba model API: ${currentModel} (${provider}, effort=${effectiveEffort}, timeout=${Math.round(effectiveTimeoutMs / 1000)}s)...`
        );

        let responseText = "";

        if (provider === "gemini") {
          if (!process.env.GEMINI_API_KEY) {
            throw new Error("GEMINI_API_KEY belum dikonfigurasi di environment (.env).");
          }
          const model = genAI.getGenerativeModel({
            model: currentModel,
            systemInstruction: staticSystemPrompt,
            generationConfig: {
              responseMimeType: "application/json",
            }
          });
          const result = await withTimeout(
            (signal) => model.generateContent(dynamicUserPrompt, { signal }),
            effectiveTimeoutMs,
            `gemini:${currentModel}`
          );
          responseText = result.response.text();
        } else if (provider === "openrouter") {
          const isExplicitEffort =
            effectiveEffort === "low" ||
            effectiveEffort === "medium" ||
            effectiveEffort === "high";
          const useReasoning = isExplicitEffort || Boolean(modelConfig.useReasoning);

          const payload: Record<string, unknown> = {
            model: currentModel,
            messages: [
              { role: "system", content: staticSystemPrompt },
              { role: "user", content: dynamicUserPrompt },
            ],
            temperature: 0.2,
          };
          if (isExplicitEffort) {
            payload.reasoning = { effort: effectiveEffort };
          } else if (effectiveEffort === "none") {
            payload.reasoning = { enabled: false };
          }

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
            systemPrompt: staticSystemPrompt,
            userPrompt: dynamicUserPrompt,
            timeoutMs: effectiveTimeoutMs,
            providerLabel: "grok",
            reasoningEffort: effectiveEffort,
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
            systemPrompt: staticSystemPrompt,
            userPrompt: dynamicUserPrompt,
            timeoutMs: effectiveTimeoutMs,
            providerLabel: "byteplus",
            reasoningEffort: effectiveEffort,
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
        const elapsedSec = ((Date.now() - modelStartedAt) / 1000).toFixed(2);
        console.log(`[AI-Hybrid] ✅ Berhasil memanggil API model: ${currentModel} (effort=${effectiveEffort}) dalam ${elapsedSec}s`);

        // Simpan hasil ke cache database secara aman
        try {
          await prisma.aiHybridCache.create({
            data: {
              cacheKey,
              ingredientsInput: ingredients,
              productType: productType || null,
              modelUsed: currentModel,
              aiResponse: aiResult as unknown as object,
              systemPromptUsed: combinedPromptForCache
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

      const finalOverall = computeOverallScore({
        safetyScore: finalSafetyScore,
        matchScore: finalMatchScore,
        hasBlockingHardGate: hasImmutableZeroLock(engineResult),
      });
      engineResult.overallScore = finalOverall.overallScore;
      engineResult.overallLabel = finalOverall.overallLabel;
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
