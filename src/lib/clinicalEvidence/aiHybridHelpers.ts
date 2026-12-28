// src/lib/clinicalEvidence/aiHybridHelpers.ts
// Helper deterministik untuk AI Hybrid V6:
// 1. Tiered Ingredient Context (hemat 4.000-10.000 token per request)
// 2. Selective Evidence Injection (hanya 4-8 directive & 3-5 snippet terpicu)
// 3. Anti-bypass validateAdjustments() (HARD_GATE & IMMUTABLE_PENALTY_KEYWORDS)
// 4. Sinkronisasi override formulationFocus dengan matchFlags & matchScore

import type { ClinicalEvidenceBundle } from "./evidenceLoader";
import {
  normalizeFocusName,
  type EngineResult,
  type FlagDetail,
  type IngredientDb,
  type UserProfile,
} from "@/app/api/analyze/perhitunganlogic/scoringEngine";

export const AI_HYBRID_PROMPT_VERSION = "v6.2-smart-consultation";

export type UsageTiming = "PAGI" | "MALAM" | "PAGI_MALAM" | "HINDARI";

export interface AiCompactInsights {
  pros: string[];
  cons: string[];
  usagePlan: {
    timing: UsageTiming;
    frequency: string;
    shortTip: string;
  };
  formulationNotes: string[];
  alternativeSearchCue: string | null;
}

export const FOCUS_CATEGORIES = [
  "Mencerahkan & Bekas Jerawat",
  "Mengatasi Jerawat & Mengontrol Sebum",
  "Mengencangkan & Menyamarkan Garis Halus",
  "Memperbaiki Skin Barrier & Hidrasi",
  "Menenangkan Kemerahan (Soothing)",
  "Eksfoliasi & Mengurangi Tampilan Pori-pori",
] as const;

// Diperluas untuk menutup celah "toksik" vs "toxic" serta seluruh larangan BPOM/usia/kehamilan
export const IMMUTABLE_PENALTY_KEYWORDS = [
  "terlarang/toxic",
  "terlarang/toksik",
  "toxic",
  "toksik",
  "dilarang",
  "bpom",
  "status obat",
  "kategori obat resep",
  "larangan leave-on",
  "ibu hamil/menyusui",
  "risiko janin",
  "risiko kehamilan",
  "keamanan kehamilan",
  "alergi mutlak",
  "alergi",
  "tanpa filter uv",
  "larangan usia",
  "usia <3",
  "usia <6",
  "anak di bawah",
] as const;

export const INVALID_NEUTRALIZERS = [
  "aqua",
  "water",
  "air",
  "polyacrylamide",
  "carbomer",
  "xanthan gum",
  "phenoxyethanol",
  "glycerin",
  "butylene glycol",
];

export interface PenaltyAdjustment {
  targetScore: "MATCH" | "SAFETY";
  originalPenalty: number;
  adjustedPenalty: number;
  pointsRestored: number;
  triggerIngredient: string;
  neutralizerIngredients: string[];
  reasoning: string;
  scientificBasis: string;
  adjustmentType: string;
}

export interface DictionaryWithContext extends IngredientDb {
  aiContext?: string | null;
}

export function cleanString(str: string): string {
  if (!str) return "";
  return str
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Mengecek apakah sebuah flag merupakan penalti MUTLAK (HARD_GATE atau keyword kritis)
 * yang 0% boleh dipulihkan poinnya oleh AI.
 */
export function isImmutableFlag(flag: FlagDetail): boolean {
  if (flag.enforcementTier === "HARD_GATE") return true;
  const msgLower = (flag.message || "").toLowerCase();
  return IMMUTABLE_PENALTY_KEYWORDS.some((kw) => msgLower.includes(kw));
}

export function hasImmutableZeroLock(engineResult: EngineResult): boolean {
  if (engineResult.safetyScore !== 0) return false;
  return engineResult.safetyFlags.some(
    (f) => f.pointsDeducted >= 100 && isImmutableFlag(f)
  );
}

/**
 * Validasi 8-lapis terhadap penaltyAdjustments dari LLM.
 * Memastikan HARD_GATE & IMMUTABLE_PENALTY_KEYWORDS 0% bisa di-bypass!
 */
export function validateAdjustments(
  adjustments: PenaltyAdjustment[],
  engineResult: EngineResult,
  detectedNamesLower: string[]
): PenaltyAdjustment[] {
  const seen = new Set<string>();
  const validResults: PenaltyAdjustment[] = [];

  for (const rawAdj of adjustments) {
    const adj: PenaltyAdjustment = {
      ...rawAdj,
      neutralizerIngredients: [...(rawAdj.neutralizerIngredients || [])],
    };
    const triggerClean = cleanString(adj.triggerIngredient);
    if (!triggerClean) continue;

    // 1. Trigger harus ada di formulasi terdeteksi
    if (
      !detectedNamesLower.some(
        (n) => cleanString(n).includes(triggerClean) || triggerClean.includes(cleanString(n))
      )
    ) {
      continue;
    }

    // 2. Buang neutralizer yang termasuk bahan dasar/pelarut tidak valid
    adj.neutralizerIngredients = adj.neutralizerIngredients.filter(
      (n) => !INVALID_NEUTRALIZERS.includes(cleanString(n))
    );

    // 3. Neutralizer harus benar-benar ada di formulasi
    adj.neutralizerIngredients = adj.neutralizerIngredients.filter((neutralizer) => {
      const nClean = cleanString(neutralizer);
      if (!nClean) return false;
      return detectedNamesLower.some(
        (n) => cleanString(n).includes(nClean) || nClean.includes(cleanString(n))
      );
    });

    // 4. Harus ada minimal 1 neutralizer valid
    if (adj.neutralizerIngredients.length === 0) {
      continue;
    }

    // 5. Cari ground-truth penalty flag di engineResult
    const targetFlags =
      adj.targetScore === "MATCH"
        ? engineResult.matchFlags
        : engineResult.safetyFlags;

    const matchingFlag = targetFlags.find((flag) => {
      if (flag.pointsDeducted <= 0) return false;
      if (flag.culprits && flag.culprits.length > 0) {
        return flag.culprits.some((c) => {
          const cClean = cleanString(c);
          return cClean.includes(triggerClean) || triggerClean.includes(cClean);
        });
      }
      return false;
    });

    if (!matchingFlag) {
      continue;
    }

    // 6. [SECURITY FIX] Tolak mutlak jika flag adalah HARD_GATE / IMMUTABLE!
    if (isImmutableFlag(matchingFlag)) {
      continue;
    }

    // 7. Koreksi angka penalti berdasarkan ground-truth flag
    adj.originalPenalty = -matchingFlag.pointsDeducted;
    if (adj.adjustedPenalty > 0) adj.adjustedPenalty = 0;
    if (Math.abs(adj.adjustedPenalty) > matchingFlag.pointsDeducted) {
      adj.adjustedPenalty = -matchingFlag.pointsDeducted;
    }
    adj.pointsRestored =
      matchingFlag.pointsDeducted - Math.abs(adj.adjustedPenalty);
    adj.pointsRestored = Math.min(50, Math.max(0, adj.pointsRestored));

    if (adj.pointsRestored <= 0) continue;

    // 8. Deduplikasi per trigger + targetScore
    const key = `${triggerClean}_${adj.targetScore}`;
    if (seen.has(key)) continue;
    seen.add(key);

    validResults.push(adj);
  }

  return validResults;
}

export function sanitizeReasoning(text: string): string {
  if (!text) return "";
  return text
    .replace(/-\d{1,3}\s*(?:%|poin|point|skor|score)?\b/gi, "")
    .replace(
      /\b(?:minus|pengurangan|penalti|skor|score)\s*\d{1,3}\s*(?:%|poin|point|skor|score)?\b/gi,
      ""
    )
    .replace(/\b\d{1,3}\s*(?:poin|point|skor|score)\b/gi, "")
    .replace(/\b(?:deduct\w*|penal\w*|pengurangan|penalti|skor|score)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function replaceNeutralizedFlags(
  originalFlags: FlagDetail[],
  adjustments: PenaltyAdjustment[],
  targetScore: "MATCH" | "SAFETY"
): FlagDetail[] {
  return originalFlags.map((flag) => {
    if (isImmutableFlag(flag)) return flag;

    const adj = adjustments.find((a) => {
      if (a.targetScore !== targetScore) return false;
      if (flag.culprits && flag.culprits.length > 0) {
        return flag.culprits.some((c) => {
          const cClean = cleanString(c);
          const aClean = cleanString(a.triggerIngredient);
          return cClean.includes(aClean) || aClean.includes(cClean);
        });
      }
      return false;
    });

    if (adj && adj.pointsRestored > 0) {
      const newType: FlagDetail["type"] =
        adj.adjustedPenalty === 0 ? "SUCCESS" : "WARNING";
      const colonIndex = flag.message.indexOf(":");
      const originalPrefix =
        colonIndex > 0 ? flag.message.substring(0, colonIndex + 1) : "";

      return {
        ...flag,
        type: newType,
        message: `${originalPrefix} ${sanitizeReasoning(adj.reasoning)}`.trim(),
        pointsDeducted: Math.abs(adj.adjustedPenalty),
        culprits: flag.culprits || [],
        neutralizers: adj.neutralizerIngredients || [],
      };
    }

    return flag;
  });
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ") + "...";
}

/**
 * 3-TIER INGREDIENT CONTEXT BUILDER (Hemat 85-93% token dibanding kirim 2000 kata/bahan!)
 * - Menggunakan `canonicalName` untuk lookup DB agar bahan beralias ("Aqua (Water)") tidak kehilangan metadata!
 * - Tier 1 (Culprit / TOXIC / HARSH / Blacklist / !safeForPregnancy / UV_FILTER): metadata + aiContext maks 150 kata.
 * - Tier 2 (KeyActive / BUFFER / Comedo >=2 / !safeForSensitive non-culprit): metadata + aiContext maks 60 kata.
 * - Tier 3 (BASIC inert non-pemicu): 1 baris padat tanpa aiContext (~15 kata).
 */
export function buildTieredIngredientContext(
  engineResult: EngineResult,
  dictionary: DictionaryWithContext[],
  maxTier1ContextWords = 150
): {
  contextText: string;
  priorityCount: number;
  compactBasicCount: number;
} {
  const dbByCanonical = new Map<string, DictionaryWithContext>();
  for (const d of dictionary) {
    dbByCanonical.set(d.name.toLowerCase(), d);
  }

  // Kumpulkan semua nama bahan yang memicu flag penalti / regulasi
  const culpritCleanSet = new Set<string>();
  const addCulprits = (arr?: string[]) => {
    if (!arr) return;
    for (const c of arr) culpritCleanSet.add(cleanString(c));
  };
  for (const f of engineResult.matchFlags) {
    if (f.pointsDeducted > 0) addCulprits(f.culprits);
  }
  for (const f of engineResult.safetyFlags) {
    if (f.pointsDeducted > 0) addCulprits(f.culprits);
  }
  for (const a of engineResult.regulatoryAlerts || []) {
    addCulprits(a.culprits);
  }

  let priorityCount = 0;
  let compactBasicCount = 0;

  const lines = engineResult.detectedIngredients.map((ing, idx) => {
    const canonicalKey = (ing.canonicalName || ing.name).toLowerCase();
    const dbEntry = dbByCanonical.get(canonicalKey) || dbByCanonical.get(ing.name.toLowerCase());
    const pos = ing.positionIndex ?? idx + 1;
    const aiCtx = dbEntry?.aiContext || "";

    const isCulprit =
      culpritCleanSet.has(cleanString(ing.name)) ||
      culpritCleanSet.has(cleanString(canonicalKey));

    const isTier1 =
      isCulprit ||
      ing.type === "HARSH" ||
      ing.type === "TOXIC" ||
      !ing.safeForPregnancy ||
      Boolean(dbEntry?.blacklistedSkinTypes) ||
      ing.functionalCategory === "UV_FILTER" ||
      ing.functionalCategory === "EKSFOLIAN";

    const isTier2 =
      !isTier1 &&
      (ing.isKeyActive ||
        ing.type === "BUFFER" ||
        ing.comedogenicRating >= 2 ||
        !ing.safeForSensitive);

    const zoneTag = ing.inciZone ? `|${ing.inciZone}` : "";
    const potentTag = ing.isLowDosePotent ? "|Potent<1%" : "";

    if (!isTier1 && !isTier2) {
      compactBasicCount++;
      const shortBenefit = truncateWords(ing.benefits || "Eksipien dasar", 12);
      return `- [#${pos}${zoneTag}] ${ing.name} [BASIC | ${ing.functionalCategory} | Comedo ${ing.comedogenicRating}/5 | Aman] — ${shortBenefit}`;
    }

    priorityCount++;
    const safePreg = dbEntry ? dbEntry.safeForPregnancy : ing.safeForPregnancy;
    const safeSens = dbEntry ? dbEntry.safeForSensitive : ing.safeForSensitive;
    const blacklistStr = dbEntry?.blacklistedSkinTypes
      ? `${dbEntry.blacklistedSkinTypes}${dbEntry.blacklistReason ? ` (${dbEntry.blacklistReason})` : ""}`
      : "Tidak ada";
    const wordBudget = isTier1 ? maxTier1ContextWords : 60;

    let block = `- [#${pos}${zoneTag}${potentTag}] ${ing.name} [${ing.type} | ${ing.functionalCategory} | Comedo ${ing.comedogenicRating}/5 | KeyActive:${ing.isKeyActive ? "Ya" : "Tidak"} | AmanHamil:${safePreg ? "Ya" : "Tidak"} | AmanSensitif:${safeSens ? "Ya" : "Tidak"} | Blacklist:${blacklistStr}]\n`;
    block += `  Manfaat: ${truncateWords(ing.benefits || "-", 28)}`;
    if (aiCtx) {
      block += `\n  Catatan Lab: ${truncateWords(aiCtx, wordBudget)}`;
    }
    return block;
  });

  return {
    contextText: lines.join("\n"),
    priorityCount,
    compactBasicCount,
  };
}

/**
 * SELECTIVE EVIDENCE INJECTION (Hemat >98% dibanding menyuntik 30 jurnal utuh!)
 * Hanya menyuntikkan maks 6 aiPromptDirective dari ruleId yang terpicu + maks 4 aiPromptSnippet sumber terverifikasi.
 */
export function buildSelectiveEvidencePromptSection(
  engineResult: EngineResult,
  evidenceBundle?: ClinicalEvidenceBundle
): {
  promptSection: string;
  injectedRuleIds: string[];
  allowedReferenceCodes: string[];
} {
  if (!evidenceBundle) {
    return {
      promptSection: "Tidak ada aturan bukti tambahan yang dimuat.",
      injectedRuleIds: [],
      allowedReferenceCodes: [],
    };
  }

  const tierPriority: Record<string, number> = {
    HARD_GATE: 1,
    SAFETY_WARNING: 2,
    CLINICAL_GUIDANCE: 3,
  };

  const matchedIds = engineResult.matchedRuleIds || [];
  const sortedRules = matchedIds
    .map((id) => evidenceBundle.ruleMap[id])
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .sort(
      (a, b) =>
        (tierPriority[a.enforcementTier] ?? 9) -
        (tierPriority[b.enforcementTier] ?? 9)
    );

  // Selalu sertakan semua HARD_GATE terpicu, lalu isi hingga maks 6 aturan total
  const hardGateRules = sortedRules.filter((r) => r.enforcementTier === "HARD_GATE");
  const otherRules = sortedRules.filter((r) => r.enforcementTier !== "HARD_GATE");
  const matchedRules = [...hardGateRules, ...otherRules].slice(
    0,
    Math.max(6, hardGateRules.length)
  );

  const directiveLines = matchedRules.map((rule) => {
    const src = rule.authoritativeSources.join(", ");
    return `- [${rule.ruleId}|${rule.enforcementTier}|${src}] ${rule.aiPromptDirective}`;
  });

  // Pilih maks 4 referensi paling otoritatif dari sitasi yang terpicu
  const citedCodes = Array.from(
    new Set((engineResult.citations || []).map((c) => c.code))
  );
  const selectedRefs = citedCodes
    .map((code) => evidenceBundle.referenceMap[code])
    .filter((ref): ref is NonNullable<typeof ref> => Boolean(ref))
    .sort((a, b) => {
      const rank = (r: typeof a) =>
        r.documentType === "REGULATION" ? 1 : r.evidenceTier === "PRIMARY" ? 2 : 3;
      return rank(a) - rank(b);
    })
    .slice(0, 4);

  const snippetLines = selectedRefs.map(
    (ref) => `- [${ref.code}] ${ref.aiPromptSnippet}`
  );

  const allowedReferenceCodes = selectedRefs.map((r) => r.code);

  const promptSection = [
    directiveLines.length > 0
      ? `DIREKTIF KLINIS TERPICU (${directiveLines.length}):\n${directiveLines.join("\n")}`
      : "Tidak ada aturan khusus yang terpicu selain evaluasi dasar.",
    snippetLines.length > 0
      ? `\nRUJUKAN TERVERIFIKASI (${snippetLines.length}):\n${snippetLines.join("\n")}`
      : "",
    allowedReferenceCodes.length > 0
      ? `\nANTI-HALUSINASI SITASI: HANYA sebut kode dari [${allowedReferenceCodes.join(", ")}]. Dilarang mengarang DOI/jurnal/pasal baru.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    promptSection,
    injectedRuleIds: matchedRules.map((r) => r.ruleId),
    allowedReferenceCodes,
  };
}

/**
 * Membangun ringkasan 10 parameter profil kulit + status regulasi/UV/alergen/red-flag untuk prompt AI.
 */
export function buildProfileAndFindingsPromptSection(
  profile: UserProfile,
  engineResult: EngineResult
): string {
  const summary = engineResult.activeProfileSummary;
  const pregLabelMap: Record<string, string> = {
    NONE: "Tidak Hamil & Tidak Menyusui",
    PREGNANT: "Sedang Hamil",
    NURSING: "Sedang Menyusui (Laktasi)",
    BOTH: "Sedang Hamil & Menyusui",
  };
  const pregStatus = summary?.pregnancyStatus || (profile.isPregnantOrNursing ? "PREGNANT" : "NONE");

  const lines: string[] = [
    `- Tipe Kulit: ${profile.skinType}`,
    `- Umur & Zona Usia: ${summary?.age ?? profile.age} tahun (${summary?.ageZone || "ADULT_18_PLUS"})`,
    `- Status Kehamilan/Menyusui: ${pregLabelMap[pregStatus] || pregStatus}`,
    `- Riwayat Eksim / Dermatitis Atopik / Rosacea: ${summary?.hasBarrierCondition ? "YA (barrier rentan)" : "Tidak"}`,
    `- Sedang Memakai Obat Jerawat Resep Dokter: ${summary?.usingPrescriptionAcneMed ? "YA (waspada over-exfoliation & interaksi BPO/Tretinoin)" : "Tidak"}`,
    `- Tingkat Keparahan Jerawat: ${profile.severity}`,
    `- Fokus Perawatan: ${(summary?.primaryFocuses?.length ? summary.primaryFocuses.join(", ") : profile.primaryFocus) || "Tidak ditentukan"}`,
    `- Alergi Tercatat: ${profile.allergies || "Tidak ada"}`,
  ];

  if (engineResult.inciPositionSummary) {
    const posSum = engineResult.inciPositionSummary;
    const lineInfo = posSum.onePercentLineIndex
      ? `Garis Batas 1% terdeteksi di #${posSum.onePercentLineIndex} (${posSum.onePercentMarkerName})`
      : "Tidak terdeteksi penanda mutlak 1% (pakai estimasi zona sepertiga)";
    lines.push(
      `- Peta Konsentrasi INCI (${posSum.totalIngredients} bahan): ${lineInfo} | Dominan: ${posSum.zoneCounts.dominant}, Menengah: ${posSum.zoneCounts.mid}, Rendah: ${posSum.zoneCounts.low}, <=1%: ${posSum.zoneCounts.belowOnePercent}. (Bahan berlabel Potent<1%, Alergen EU, & HARD_GATE tetap berefek penuh meski di <=1%).`
    );
  }

  if (engineResult.regulatoryAlerts && engineResult.regulatoryAlerts.length > 0) {
    lines.push(
      `- Alert Regulasi BPOM/Klinis (${engineResult.regulatoryAlerts.length}): ` +
        engineResult.regulatoryAlerts
          .map((a) => `[${a.ruleId}:${a.category}] ${a.title}`)
          .join("; ")
    );
  }

  if (engineResult.uvFilterSummary && engineResult.uvFilterSummary.totalDetected > 0) {
    const uv = engineResult.uvFilterSummary;
    lines.push(
      `- Profil Filter UV: ${uv.profileType} (Total ${uv.totalDetected} filter, Broad-Spectrum: ${uv.isBroadSpectrum ? "Ya" : "Tidak"}, Oxybenzone: ${uv.hasOxybenzone ? "Ya" : "Tidak"})`
    );
  }

  if (engineResult.allergenSummary?.parabenFactNote) {
    lines.push(`- Fakta Pengawet Paraben: Terdeteksi paraben (alergi rendah 0,81% ESSCA 2026 — JANGAN fear-mongering).`);
  }

  if (engineResult.redFlagReferral?.triggered) {
    lines.push(
      `- RED-FLAG RUJUKAN SpKK (${engineResult.redFlagReferral.level}): ${engineResult.redFlagReferral.reasons.join(" | ")}`
    );
  }

  return lines.join("\n");
}

const FOCUS_FLAG_PREFIXES = [
  "Target Sempurna:",
  "Kecocokan Sebagian:",
  "Meleset:",
];

function isFocusEvaluationFlag(flag: FlagDetail): boolean {
  return FOCUS_FLAG_PREFIXES.some((prefix) => flag.message.startsWith(prefix));
}

/**
 * Menyelaraskan override formulationFocus dari AI dengan matchFlags & matchScore
 * agar tidak terjadi kontradiksi antara fokus yang ditampilkan dan penalti "Meleset".
 */
export function syncFormulationFocusOverride(params: {
  aiPrimary: string;
  aiSecondary: string[];
  userPrimaryFocusRaw: string;
  currentMatchFlags: FlagDetail[];
  currentMatchScore: number;
}): {
  primaryFocus: string;
  secondaryFocuses: string[];
  matchFlags: FlagDetail[];
  matchScore: number;
  wasSynced: boolean;
} {
  const normalizedPrimary = normalizeFocusName(params.aiPrimary || "");
  if (
    !(FOCUS_CATEGORIES as readonly string[]).includes(normalizedPrimary)
  ) {
    return {
      primaryFocus: params.aiPrimary,
      secondaryFocuses: params.aiSecondary || [],
      matchFlags: params.currentMatchFlags,
      matchScore: params.currentMatchScore,
      wasSynced: false,
    };
  }

  const normalizedSecondary = (params.aiSecondary || [])
    .map((f) => normalizeFocusName(f))
    .filter(
      (f) =>
        f !== normalizedPrimary &&
        (FOCUS_CATEGORIES as readonly string[]).includes(f)
    );

  const userFocusList = (params.userPrimaryFocusRaw || "")
    .split(",")
    .map((f) => normalizeFocusName(f))
    .filter(Boolean);

  if (userFocusList.length === 0) {
    return {
      primaryFocus: normalizedPrimary,
      secondaryFocuses: normalizedSecondary,
      matchFlags: params.currentMatchFlags,
      matchScore: params.currentMatchScore,
      wasSynced: false,
    };
  }

  // Hitung penalti fokus lama untuk dikembalikan dulu sebelum menerapkan evaluasi fokus baru
  let restoredOldFocusPenalty = 0;
  const flagsWithoutOldFocus = params.currentMatchFlags.filter((flag) => {
    if (isFocusEvaluationFlag(flag)) {
      restoredOldFocusPenalty += flag.pointsDeducted;
      return false;
    }
    return true;
  });

  let nextScore = params.currentMatchScore + restoredOldFocusPenalty;
  let newFocusFlag: FlagDetail;

  if (userFocusList.includes(normalizedPrimary)) {
    newFocusFlag = {
      type: "SUCCESS",
      message: `Target Sempurna: Fokus utama produk ini selaras dengan tujuan perawatan Anda (${normalizedPrimary}).`,
      pointsDeducted: 0,
    };
  } else if (userFocusList.some((f) => normalizedSecondary.includes(f))) {
    nextScore -= 10;
    newFocusFlag = {
      type: "WARNING",
      message:
        "Kecocokan Sebagian: Fokus kulit Anda hanya menjadi manfaat pelengkap di produk ini, bukan prioritas utama.",
      pointsDeducted: 10,
    };
  } else {
    nextScore -= 20;
    newFocusFlag = {
      type: "CRITICAL",
      message: `Meleset: Formulasi produk ini didesain untuk (${normalizedPrimary}), yang tidak sejalan dengan tujuan Anda.`,
      pointsDeducted: 20,
    };
  }

  const nextFlags = [...flagsWithoutOldFocus, newFocusFlag];

  // Re-apply dynamic match capping
  let matchCap = 100;
  if (nextFlags.some((f) => f.pointsDeducted > 0 && f.type === "CRITICAL")) {
    matchCap = 90;
  } else if (
    nextFlags.some((f) => f.pointsDeducted > 0 && f.type === "WARNING")
  ) {
    matchCap = 95;
  }
  nextScore = Math.max(0, Math.min(matchCap, Math.round(nextScore)));

  return {
    primaryFocus: normalizedPrimary,
    secondaryFocuses: normalizedSecondary,
    matchFlags: nextFlags,
    matchScore: nextScore,
    wasSynced: true,
  };
}

const BLOCKING_REGULATORY_CATEGORIES = new Set([
  "BPOM_BANNED",
  "BPOM_DRUG_STATUS",
  "BPOM_RINSE_OFF_VIOLATION",
  "PREGNANCY_LACTATION",
  "AGE_RESTRICTION",
]);

const FALSE_SAFETY_CLAIM_REGEX =
  /\b(ramah\s*sensitif|sangat\s*aman|aman\s*(digunakan|dipakai|harian|untuk\s*(kulit|semua|harian|ibu\s*hamil))|minim\s*risiko\s*iritasi|bebas\s*(iritasi|alergi|risiko)|tidak\s*(menimbulkan\s*iritasi|berisiko)|cocok\s*untuk\s*(kulit\s*sensitif|rutinitas\s*harian))\b/i;

function trimCompactLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).replace(/\s+\S*$/, "") + "…";
}

function getPrimaryHardGateReason(engineResult: EngineResult): string | null {
  const allergyFlag = (engineResult.safetyFlags || []).find(
    (f) =>
      f.enforcementTier === "HARD_GATE" &&
      f.message.toLowerCase().includes("alergi mutlak")
  );
  if (allergyFlag) {
    const culprits = (allergyFlag.culprits || []).slice(0, 2).join(" & ");
    return culprits
      ? `Mengandung pemicu alergi tercatat di profilmu (${culprits}).`
      : "Mengandung bahan pemicu alergi yang tercatat di profil kulitmu.";
  }

  const blockingAlert = (engineResult.regulatoryAlerts || []).find(
    (a) =>
      a.enforcementTier === "HARD_GATE" &&
      BLOCKING_REGULATORY_CATEGORIES.has(a.category)
  );
  if (blockingAlert) {
    const culprits = (blockingAlert.culprits || []).slice(0, 2).join(" & ");
    return culprits
      ? `${blockingAlert.title} (${culprits}).`
      : `${blockingAlert.title}.`;
  }

  const hardFlag = (engineResult.safetyFlags || []).find(
    (f) => f.enforcementTier === "HARD_GATE" && f.pointsDeducted >= 50
  );
  if (hardFlag) {
    return trimCompactLine(hardFlag.message, 135);
  }
  return null;
}

/**
 * Guard Konsistensi & Anti-Halusinasi Server-Side untuk `compactInsights` dari AI-Hybrid:
 * - Memastikan jadwal terkunci "HINDARI" bila safetyScore < 40 atau ada HARD_GATE pemblokir.
 * - Menyaring klaim "aman / ramah sensitif" dari `pros` saat produk berisiko tinggi.
 * - Memastikan penyebab HARD_GATE / Alergi Mutlak selalu tampil di urutan #1 `cons`.
 */
export function sanitizeAiCompactInsights(
  raw: unknown,
  params: {
    finalSafetyScore: number;
    finalMatchScore: number;
    productType: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
    engineResult: EngineResult;
  }
): AiCompactInsights | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const { finalSafetyScore, finalMatchScore, productType, engineResult } = params;

  const hasBlockingAlert = (engineResult.regulatoryAlerts || []).some(
    (a) =>
      a.enforcementTier === "HARD_GATE" &&
      BLOCKING_REGULATORY_CATEGORIES.has(a.category)
  );
  const isUnsafeLock =
    finalSafetyScore < 40 ||
    hasImmutableZeroLock(engineResult) ||
    (hasBlockingAlert && finalSafetyScore < 70);

  // 1. Pros (maks 3 item, bebas klaim aman palsu saat isUnsafeLock)
  const rawPros = Array.isArray(obj.pros) ? obj.pros : [];
  const pros: string[] = [];
  for (const item of rawPros) {
    if (pros.length >= 3) break;
    const line = trimCompactLine(item, 135);
    if (!line) continue;
    if (isUnsafeLock && FALSE_SAFETY_CLAIM_REGEX.test(line)) continue;
    if (!pros.some((p) => p.toLowerCase() === line.toLowerCase())) {
      pros.push(line);
    }
  }

  // 2. Cons (maks 3 item; wajib dahulukan HARD_GATE / Alergi Mutlak bila isUnsafeLock)
  const rawCons = Array.isArray(obj.cons) ? obj.cons : [];
  const cons: string[] = [];
  for (const item of rawCons) {
    const line = trimCompactLine(item, 145);
    if (!line) continue;
    if (!cons.some((c) => c.toLowerCase() === line.toLowerCase())) {
      cons.push(line);
    }
  }

  if (isUnsafeLock) {
    const hardGateLine = getPrimaryHardGateReason(engineResult);
    if (hardGateLine) {
      const keyWord = hardGateLine.toLowerCase().slice(0, 18);
      const alreadyFirst =
        cons.length > 0 &&
        (cons[0].toLowerCase().includes("alergi") ||
          cons[0].toLowerCase().includes("dilarang") ||
          cons[0].toLowerCase().includes("hamil") ||
          cons[0].toLowerCase().includes("terlarang") ||
          cons[0].toLowerCase().includes(keyWord));
      if (!alreadyFirst) {
        const filtered = cons.filter(
          (c) => c.toLowerCase() !== hardGateLine.toLowerCase()
        );
        cons.length = 0;
        cons.push(hardGateLine, ...filtered);
      }
    }
  }
  const finalCons = cons.slice(0, 3);

  // 3. Usage Plan (terkunci HINDARI saat isUnsafeLock)
  const rawPlan =
    obj.usagePlan && typeof obj.usagePlan === "object"
      ? (obj.usagePlan as Record<string, unknown>)
      : {};
  const rawTiming =
    typeof rawPlan.timing === "string"
      ? rawPlan.timing.trim().toUpperCase().replace(/[\s-]+/g, "_")
      : "";
  const validTimings = new Set<UsageTiming>([
    "PAGI",
    "MALAM",
    "PAGI_MALAM",
    "HINDARI",
  ]);

  let timing: UsageTiming = validTimings.has(rawTiming as UsageTiming)
    ? (rawTiming as UsageTiming)
    : productType === "SUNSCREEN"
      ? "PAGI"
      : "PAGI_MALAM";

  let frequency =
    trimCompactLine(rawPlan.frequency, 36) ||
    (finalSafetyScore >= 80 ? "Harian" : "2–3x/minggu");
  let shortTip =
    trimCompactLine(rawPlan.shortTip, 165) ||
    "Lakukan patch test 2–3 hari di area rahang sebelum pemakaian penuh.";

  if (isUnsafeLock) {
    timing = "HINDARI";
    frequency = "Tidak disarankan";
    shortTip =
      "Hindari pemakaian produk ini karena risiko keamanan tinggi bagi profilmu; pertimbangkan alternatif SkinTech Approved di bawah.";
  }

  // 4. Catatan Fisikokimia Formula (opsional, 0-2 poin ringkas)
  const rawNotes = Array.isArray(obj.formulationNotes) ? obj.formulationNotes : [];
  const formulationNotes: string[] = [];
  for (const n of rawNotes) {
    if (formulationNotes.length >= 2) break;
    const line = trimCompactLine(n, 145);
    if (line && !formulationNotes.some((x) => x.toLowerCase() === line.toLowerCase())) {
      formulationNotes.push(line);
    }
  }

  // 5. Kriteria Pencarian Alternatif AI (hanya bila skor belum optimal)
  const alternativeSearchCue =
    finalSafetyScore < 80 || finalMatchScore < 80
      ? trimCompactLine(obj.alternativeSearchCue, 140) || null
      : null;

  return {
    pros,
    cons: finalCons,
    usagePlan: {
      timing,
      frequency,
      shortTip,
    },
    formulationNotes,
    alternativeSearchCue,
  };
}
