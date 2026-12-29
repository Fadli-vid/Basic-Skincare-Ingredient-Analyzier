// src/app/api/analyze/perhitunganlogic/scoringEngine.ts
// Mesin Skor Deterministik v6.0 — Sinergi IngredientDictionary (Lapis 1) + 61 Master Resolved Rules (Lapis 2) + MasterRuleset (Lapis 3)

import { splitAliases } from "@/lib/splitAliases";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";
import {
  buildInciSearchTerms,
  canonicalizeInci,
  isGenericAliasDescriptor,
  stripParentheticals,
  toCompactInciKey,
  toStrippedCompactKey,
} from "@/lib/inciNormalizer";
import { MasterRuleset } from "@/lib/clinicalRules";
import type { ClinicalEvidenceBundle } from "@/lib/clinicalEvidence/evidenceLoader";
import { normalizeInciToken } from "@/lib/clinicalEvidence/ruleTokenMap";
import {
  analyzeUvFilters,
  type TokenCandidate,
  type UvFilterSummary,
} from "@/lib/clinicalEvidence/uvFilterCatalog";
import {
  analyzeAllergens,
  expandUserAllergyTokens,
  type AllergenSummary,
} from "@/lib/clinicalEvidence/allergenGroups";
import {
  evaluateClinicalRules,
  resolveAgeZone,
  type AgeZone,
  type CitationEntry,
  type NormalizedEvaluatorProfile,
  type PregnancyStatus,
  type RedFlagReferral,
  type RegulatoryAlert,
} from "@/lib/clinicalEvidence/ruleEvaluator";
import {
  classifyDetectedIngredientsForProfile,
  type IngredientProfileHighlight,
} from "@/lib/clinicalEvidence/ingredientClassifier";
import {
  computeInciPositionProfile,
  INCI_ZONE_LABELS,
  type InciPositionInputItem,
  type InciPositionSummary,
  type InciZone,
} from "@/lib/clinicalEvidence/inciPositionModel";
import { computeOverallScore } from "@/lib/clinicalEvidence/overallScore";

export type {
  CitationEntry,
  RegulatoryAlert,
  RedFlagReferral,
  UvFilterSummary,
  AllergenSummary,
  PregnancyStatus,
  AgeZone,
  InciPositionSummary,
  InciZone,
  IngredientProfileHighlight,
};

export type UserProfile = {
  skinType: string;
  age: number;
  isPregnantOrNursing: boolean;
  pregnancyStatus?: PregnancyStatus | string;
  hasBarrierCondition?: boolean;
  usingPrescriptionAcneMed?: boolean;
  severity: "BIASA" | "SEDANG" | "PARAH";
  primaryFocus: string;
  allergies: string;
};

export type ProductInput = {
  productName: string;
  productType: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  ingredientsRaw: string;
};

export type IngredientDb = {
  name: string;
  canonicalName?: string;
  positionIndex?: number;
  inciZone?: InciZone;
  positionWeight?: number;
  isLowDosePotent?: boolean;
  isOnePercentMarker?: boolean;
  aliases: string | null;
  type: string;
  functionalCategory: string;
  benefits: string;
  comedogenicRating: number;
  safeForPregnancy: boolean;
  safeForSensitive: boolean;
  goodForSkinTypes: string | null;
  targetFocus: string | null;
  isKeyActive: boolean;
  strengthLevel: number;
  blacklistedSkinTypes: string | null;
  blacklistReason: string | null;
  blacklistPenalty: number | null;
  profileHighlight?: IngredientProfileHighlight;
};

export type FlagDetail = {
  type: "CRITICAL" | "WARNING" | "SUCCESS" | "INFO";
  message: string;
  pointsDeducted: number;
  culprits?: string[];
  neutralizers?: string[];
  ruleIds?: string[];
  referenceCodes?: string[];
  enforcementTier?: "HARD_GATE" | "SAFETY_WARNING" | "CLINICAL_GUIDANCE";
};

export type ActiveProfileSummary = {
  skinType: string;
  baseSkinType: string;
  isSensitive: boolean;
  age: number;
  ageZone: AgeZone;
  pregnancyStatus: PregnancyStatus;
  severity: "BIASA" | "SEDANG" | "PARAH";
  hasBarrierCondition: boolean;
  usingPrescriptionAcneMed: boolean;
  allergiesCount: number;
  primaryFocuses: string[];
};

export type EngineResult = {
  engineVersion?: string;
  overallScore?: number;
  overallLabel?: string;
  matchScore: number;
  matchLabel: string;
  matchFlags: FlagDetail[];
  safetyScore: number;
  safetyLabel: string;
  safetyFlags: FlagDetail[];
  detectedIngredients: IngredientDb[];
  unknownIngredients: string[];
  primaryProductFocus?: string | null;
  secondaryProductFocuses?: string[];
  focusIngredientsMap?: Record<string, string[]>;
  matchedRuleIds?: string[];
  citations?: CitationEntry[];
  regulatoryAlerts?: RegulatoryAlert[];
  uvFilterSummary?: UvFilterSummary;
  allergenSummary?: AllergenSummary;
  redFlagReferral?: RedFlagReferral;
  activeProfileSummary?: ActiveProfileSummary;
  inciPositionSummary?: InciPositionSummary;
};

// Normalisasi nama fokus lama -> nama baru V3 Unified (diterapkan ke bahan DAN profil user)
const FOCUS_NAME_MAP: Record<string, string> = {
  "Merawat Jerawat & Sebum": "Mengatasi Jerawat & Mengontrol Sebum",
  "Anti-Aging & Garis Halus": "Mengencangkan & Menyamarkan Garis Halus",
  "Eksfoliasi & Tekstur Pori-pori": "Eksfoliasi & Mengurangi Tampilan Pori-pori",
  "Eksfoliasi & Mengurangi Penampakan Pori-pori":
    "Eksfoliasi & Mengurangi Tampilan Pori-pori",
  "Skin Barrier & Hidrasi": "Memperbaiki Skin Barrier & Hidrasi",
  "Menenangkan Kemerahan": "Menenangkan Kemerahan (Soothing)",
  "Mencerahkan & Noda Hitam": "Mencerahkan & Bekas Jerawat",
};

export function normalizeFocusName(name: string): string {
  const trimmed = name.trim();
  return FOCUS_NAME_MAP[trimmed] || trimmed;
}

function resolvePregnancyStatus(profile: UserProfile): PregnancyStatus {
  const raw =
    typeof profile.pregnancyStatus === "string"
      ? profile.pregnancyStatus.trim().toUpperCase()
      : "";
  if (raw === "NONE" || raw === "PREGNANT" || raw === "NURSING" || raw === "BOTH") {
    return raw;
  }
  return profile.isPregnantOrNursing ? "PREGNANT" : "NONE";
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function isFuzzyMatch(input: string, target: string): boolean {
  const cleanInput = input.trim().toLowerCase();
  const cleanTarget = target.trim().toLowerCase();
  if (!cleanInput || !cleanTarget) return false;
  if (cleanInput === cleanTarget) return true;

  // 1. Validasi Angka Besi (Strict Number Matching) - Anti Halusinasi
  const inputNumbers = cleanInput.match(/\d+/g)?.join("");
  const targetNumbers = cleanTarget.match(/\d+/g)?.join("");

  if (inputNumbers || targetNumbers) {
    if (inputNumbers !== targetNumbers) {
      return false;
    }
  }

  // 2. Cek Levenshtein Distance (Toleransi Typo)
  if (cleanInput.length >= 4 && cleanTarget.length >= 4) {
    const lengthDiff = Math.abs(cleanInput.length - cleanTarget.length);
    if (lengthDiff <= 3 && levenshtein(cleanInput, cleanTarget) <= 2) {
      return true;
    }
  }

  // 3. Cek Substring dengan Word Boundary
  if (cleanInput.length >= 6) {
    const escapedInput = cleanInput.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escapedInput}\\b`, "i");
    if (regex.test(cleanTarget) && cleanInput.length >= cleanTarget.length * 0.6) {
      return true;
    }
  }

  return false;
}

function getMatchLabel(score: number): string {
  if (score === 100) return "Sempurna";
  if (score >= 90) return "Sangat Cocok";
  if (score >= 75) return "Cocok";
  if (score >= 50) return "Kurang Optimal";
  return "Tidak Cocok";
}

function getSafetyLabel(score: number): string {
  if (score === 100) return "Sangat Aman";
  if (score >= 80) return "Aman";
  if (score >= 60) return "Butuh Adaptasi / Hati-hati";
  if (score >= 40) return "Berisiko / batasi penggunaan";
  return "Hindari Mutlak";
}

function buildSearchTerms(rawItem: string): string[] {
  return buildInciSearchTerms(rawItem);
}

interface DictionaryLookupIndex {
  exactNameMap: Map<string, IngredientDb>;
  strippedNameMap: Map<string, IngredientDb>;
  compactNameMap: Map<string, IngredientDb>;
  exactAliasMap: Map<string, IngredientDb>;
  compactAliasMap: Map<string, IngredientDb>;
  entries: Array<{ item: IngredientDb; nameNorm: string; aliasNorms: string[] }>;
}

function buildDictionaryLookupIndex(dictionary: IngredientDb[]): DictionaryLookupIndex {
  const exactNameMap = new Map<string, IngredientDb>();
  const strippedNameMap = new Map<string, IngredientDb>();
  const compactNameMap = new Map<string, IngredientDb>();
  const exactAliasMap = new Map<string, IngredientDb>();
  const compactAliasMap = new Map<string, IngredientDb>();
  const entries: Array<{ item: IngredientDb; nameNorm: string; aliasNorms: string[] }> = [];

  for (const dbItem of dictionary) {
    const nameNorm = canonicalizeInci(dbItem.name);
    if (nameNorm && !exactNameMap.has(nameNorm)) {
      exactNameMap.set(nameNorm, dbItem);
    }

    const nameStripped = stripParentheticals(nameNorm);
    if (nameStripped && !strippedNameMap.has(nameStripped)) {
      strippedNameMap.set(nameStripped, dbItem);
    }

    const nameCompact = toCompactInciKey(nameNorm);
    if (nameCompact && !compactNameMap.has(nameCompact)) {
      compactNameMap.set(nameCompact, dbItem);
    }
    const nameStrippedCompact = toStrippedCompactKey(nameNorm);
    if (nameStrippedCompact && !compactNameMap.has(nameStrippedCompact)) {
      compactNameMap.set(nameStrippedCompact, dbItem);
    }

    const aliasNorms = dbItem.aliases
      ? splitAliases(dbItem.aliases).map(canonicalizeInci).filter(Boolean)
      : [];
    for (const alias of aliasNorms) {
      if (!exactAliasMap.has(alias)) {
        exactAliasMap.set(alias, dbItem);
      }
      if (!isGenericAliasDescriptor(alias)) {
        const aliasCompact = toCompactInciKey(alias);
        if (aliasCompact && !compactAliasMap.has(aliasCompact)) {
          compactAliasMap.set(aliasCompact, dbItem);
        }
        const aliasStrippedCompact = toStrippedCompactKey(alias);
        if (aliasStrippedCompact && !compactAliasMap.has(aliasStrippedCompact)) {
          compactAliasMap.set(aliasStrippedCompact, dbItem);
        }
      }
    }

    entries.push({ item: dbItem, nameNorm, aliasNorms });
  }

  return {
    exactNameMap,
    strippedNameMap,
    compactNameMap,
    exactAliasMap,
    compactAliasMap,
    entries,
  };
}

export function runScoringEngine(
  profile: UserProfile,
  product: ProductInput,
  dictionary: IngredientDb[],
  evidenceBundle?: ClinicalEvidenceBundle
): EngineResult {
  // =========================================================================
  // A. IDENTIFIKASI BAHAN (LAPIS 1) — SIMPAN canonicalName & positionIndex (#1..#N)
  // =========================================================================
  const inputList = ekstrakDaftarBahan(product.ingredientsRaw);
  const dictIndex = buildDictionaryLookupIndex(dictionary);
  const detected: IngredientDb[] = [];
  const unknown: string[] = [];
  const detectedInciNames = new Set<string>();
  const tokenCandidates: TokenCandidate[] = [];
  const positionInputs: InciPositionInputItem[] = [];

  inputList.forEach((inputItem, idx) => {
    const positionIndex = idx + 1;
    const searchTerms = buildSearchTerms(inputItem);

    let matched: IngredientDb | undefined;

    // 1. Pencarian Tepat / Kanonik / Variasi Kurung / Compact / Sinonim Slash Aman (O(1))
    for (const term of searchTerms) {
      matched =
        dictIndex.exactNameMap.get(term) ??
        dictIndex.strippedNameMap.get(term);
      if (matched) break;

      const compactTerm = toCompactInciKey(term);
      if (compactTerm) {
        matched = dictIndex.compactNameMap.get(compactTerm);
        if (matched) break;
      }

      matched = dictIndex.exactAliasMap.get(term);
      if (matched) break;

      if (compactTerm && !isGenericAliasDescriptor(term)) {
        matched = dictIndex.compactAliasMap.get(compactTerm);
        if (matched) break;
      }
    }

    // 2. Pencarian Samar (Fuzzy Match) jika exact match gagal
    if (!matched) {
      for (const term of searchTerms) {
        const hit = dictIndex.entries.find(({ nameNorm, aliasNorms }) => {
          if (isFuzzyMatch(term, nameNorm)) return true;
          return aliasNorms.some((alias) => isFuzzyMatch(term, alias));
        });
        if (hit) {
          matched = hit.item;
          break;
        }
      }
    }

    if (matched) {
      const canonical = matched.name;
      if (!detectedInciNames.has(canonical)) {
        detectedInciNames.add(canonical);

        const clonedMatch: IngredientDb = {
          ...matched,
          canonicalName: canonical,
          positionIndex,
        };

        let cleanOriginal = inputItem
          .replace(/\([^)]+\)/g, "")
          .replace(/\s+/g, " ")
          .trim();
        if (!cleanOriginal) cleanOriginal = inputItem.replace(/[()]/g, "").trim();

        const isSignificantlyDifferent =
          !canonical.toLowerCase().includes(cleanOriginal.toLowerCase()) &&
          !cleanOriginal.toLowerCase().includes(canonical.toLowerCase());

        if (cleanOriginal && isSignificantlyDifferent) {
          clonedMatch.name = `${canonical} (${cleanOriginal})`;
        }

        detected.push(clonedMatch);

        // Kumpulkan semua variasi token untuk evaluator 61 aturan & model posisi INCI
        const candidateTokens = new Set<string>([
          normalizeInciToken(canonical),
          ...searchTerms,
        ]);
        if (matched.aliases) {
          for (const alias of splitAliases(matched.aliases)) {
            const normAlias = normalizeInciToken(alias);
            if (normAlias) candidateTokens.add(normAlias);
          }
        }
        const tokenList = Array.from(candidateTokens);
        tokenCandidates.push({
          displayName: clonedMatch.name,
          normalizedTokens: tokenList,
        });
        positionInputs.push({
          positionIndex,
          displayName: clonedMatch.name,
          canonicalName: canonical,
          normalizedTokens: tokenList,
          dbIsLowDosePotent: matched.isLowDosePotent,
          dbIsOnePercentMarker: matched.isOnePercentMarker,
        });
      }
    } else if (!unknown.includes(inputItem)) {
      unknown.push(inputItem);
      // Bahan unknown TETAP dikirim ke evaluator aturan, alergi, & model posisi INCI!
      tokenCandidates.push({
        displayName: inputItem,
        normalizedTokens: searchTerms,
      });
      positionInputs.push({
        positionIndex,
        displayName: inputItem,
        canonicalName: inputItem,
        normalizedTokens: searchTerms,
      });
    }
  });

  // Hitung profil posisi INCI & Garis Batas 1% (Single Source of Truth)
  const { byPosition: positionProfileMap, summary: inciPositionSummary } =
    computeInciPositionProfile(positionInputs);

  for (const ing of detected) {
    const posInfo = ing.positionIndex
      ? positionProfileMap.get(ing.positionIndex)
      : undefined;
    if (posInfo) {
      ing.inciZone = posInfo.inciZone;
      ing.positionWeight = posInfo.positionWeight;
      ing.isLowDosePotent = posInfo.isLowDosePotent;
      ing.isOnePercentMarker = posInfo.isOnePercentMarker;
    }
  }

  // =========================================================================
  // B. SETUP PROFIL 10 PARAMETER & RUMUS FISIKA (BILAS VS MENEMPEL)
  // =========================================================================
  let matchScore = 100;
  let safetyScore = 100;
  const matchFlags: FlagDetail[] = [];
  const safetyFlags: FlagDetail[] = [];

  const baseSkinTypes = ["normal", "kering", "berminyak", "kombinasi"];
  const userBaseSkinType =
    baseSkinTypes.find((type) =>
      (profile.skinType || "").toLowerCase().includes(type)
    ) || "normal";
  const isSensitive = (profile.skinType || "").toLowerCase().includes("sensitif");
  const hasBarrierCondition = Boolean(profile.hasBarrierCondition);
  const usingPrescriptionAcneMed = Boolean(profile.usingPrescriptionAcneMed);
  const pregnancyStatus = resolvePregnancyStatus(profile);
  const isPregnant = pregnancyStatus === "PREGNANT" || pregnancyStatus === "BOTH";
  const isNursing = pregnancyStatus === "NURSING" || pregnancyStatus === "BOTH";
  const safeAge = Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 20;
  const ageZone = resolveAgeZone(safeAge);

  // Normalisasi fokus profil pengguna (memperbaiki bug string fokus lama!)
  const userFocusList = (profile.primaryFocus || "")
    .split(",")
    .map((f) => normalizeFocusName(f))
    .filter(Boolean);

  // Ekspansi alergi user + perbaikan bug koma kosong & lowercase
  const expandedAllergies = expandUserAllergyTokens(profile.allergies);

  const isWashOff = product.productType === "FACEWASH";
  const harshMultiplier = isWashOff ? 0.5 : 1;
  const comedoMultiplier = isWashOff ? 0.1 : 1;

  const normalizedSeverity = (
    profile.severity || "BIASA"
  ).toUpperCase() as "BIASA" | "SEDANG" | "PARAH";
  const ruleKey = `${userBaseSkinType.toUpperCase()}_${
    isSensitive || hasBarrierCondition ? "TRUE" : "FALSE"
  }_${normalizedSeverity}`;
  const productRules = MasterRuleset[product.productType];
  const activeRule = productRules ? productRules[ruleKey] : null;

  // =========================================================================
  // B2. LAPIS 2: ANALISIS UV FILTER, ALERGEN EU, & EVALUATOR 61 MASTER RULES
  // =========================================================================
  const uvFilterSummary = analyzeUvFilters(tokenCandidates);
  const allergenSummary = analyzeAllergens(tokenCandidates);

  const normalizedEvaluatorProfile: NormalizedEvaluatorProfile = {
    skinType: profile.skinType,
    baseSkinType: userBaseSkinType,
    isSensitive,
    age: safeAge,
    ageZone,
    pregnancyStatus,
    isPregnant,
    isNursing,
    severity: normalizedSeverity,
    primaryFocuses: userFocusList,
    hasBarrierCondition,
    usingPrescriptionAcneMed,
  };

  const ruleEval = evaluateClinicalRules({
    profile: normalizedEvaluatorProfile,
    productName: product.productName,
    productType: product.productType,
    isWashOff,
    candidates: tokenCandidates,
    uvSummary: uvFilterSummary,
    allergenSummary,
    evidenceBundle,
  });

  // Lacak culprits yang sudah ditangani secara spesifik oleh Lapis 2 agar tidak double-penalty
  const bpomBannedCulprits = new Set<string>();
  const bpomDrugCulprits = new Set<string>();
  const pregLactHandledCulprits = new Set<string>();
  const ruleHandledSensitiveCulprits = new Set<string>();
  const sulfateCulpritSet = new Set(
    ruleEval.sulfateCulprits.map((c) => c.toLowerCase())
  );

  for (const alert of ruleEval.regulatoryAlerts) {
    if (alert.category === "BPOM_BANNED") {
      alert.culprits.forEach((c) => bpomBannedCulprits.add(c));
    } else if (alert.category === "BPOM_DRUG_STATUS") {
      alert.culprits.forEach((c) => bpomDrugCulprits.add(c));
    } else if (alert.category === "PREGNANCY_LACTATION") {
      alert.culprits.forEach((c) => pregLactHandledCulprits.add(c));
    }
  }
  for (const flag of ruleEval.safetyFlags) {
    if (flag.pointsDeducted > 0 && flag.culprits) {
      flag.culprits.forEach((c) => ruleHandledSensitiveCulprits.add(c));
    }
  }

  // Terapkan hasil evaluator 61 aturan
  if (ruleEval.forceSafetyZero) {
    safetyScore = 0;
  } else {
    safetyScore += ruleEval.safetyDelta;
  }
  matchScore += ruleEval.matchDelta;

  for (const sf of ruleEval.safetyFlags) {
    safetyFlags.push({
      type: sf.type,
      message: sf.message,
      pointsDeducted: sf.pointsDeducted,
      culprits: sf.culprits,
      ruleIds: sf.ruleIds,
      referenceCodes: sf.referenceCodes,
      enforcementTier: sf.enforcementTier,
    });
  }
  for (const mf of ruleEval.matchFlags) {
    matchFlags.push({
      type: mf.type,
      message: mf.message,
      pointsDeducted: mf.pointsDeducted,
      culprits: mf.culprits,
      ruleIds: mf.ruleIds,
      referenceCodes: mf.referenceCodes,
      enforcementTier: mf.enforcementTier,
    });
  }

  // =========================================================================
  // C. HITUNG BEBAN PRODUK & CULPRIT TRACKING (LAPIS 1 + PERBAIKAN AUDIT)
  // =========================================================================
  let rawHarshLoad = 0;
  let rawBufferLoad = 0;
  let rawComedoLoad = 0;
  let maxSingleComedoFound = 0;

  let countSurfactant = 0;
  let countUvFilter = 0;
  let countMoistLight = 0;
  let countMoistMedium = 0;
  let countMoistHeavy = 0;

  const harshCulprits: string[] = [];
  const comedoHighCulprits: string[] = [];
  const comedoModCulprits: string[] = [];
  const mediumMoistCulprits: string[] = [];
  const heavyMoistCulprits: string[] = [];
  const uvCulprits: string[] = [];
  const sensitiveRiskCulprits: string[] = [];
  let sensitiveRiskWeightSum = 0;
  let skinBlacklistHitsCount = 0;
  const allergyCulprits: string[] = [];

  // Lacak bobot posisi tertinggi ("Worst Culprit Wins") per kategori risiko tekstur
  let maxComedoHighWeight = 0;
  let maxComedoModWeight = 0;
  let maxHeavyMoistWeight = 0;
  let maxMediumMoistWeight = 0;

  const focusTally: Record<string, number> = {};
  const focusIngredientsMap: Record<string, string[]> = {};

  const matchesUserAllergy = (candidateTokens: string[]): boolean => {
    if (expandedAllergies.rawTerms.length === 0) return false;
    for (const tok of candidateTokens) {
      if (expandedAllergies.expandedTerms.has(tok)) return true;
      for (const rawAllergy of expandedAllergies.rawTerms) {
        if (rawAllergy.length >= 4 && isFuzzyMatch(rawAllergy, tok)) {
          return true;
        }
      }
    }
    return false;
  };

  detected.forEach((ing) => {
    const canonical = ing.canonicalName || ing.name;
    const isAlreadyBpomBanned = bpomBannedCulprits.has(ing.name);
    const isAlreadyBpomDrug = bpomDrugCulprits.has(ing.name);
    const isAlreadyPregLactHandled = pregLactHandledCulprits.has(ing.name);
    const posInfo = ing.positionIndex
      ? positionProfileMap.get(ing.positionIndex)
      : undefined;
    const zone: InciZone = posInfo?.inciZone || "DOMINANT";
    const posWeight = posInfo?.positionWeight ?? 1.0;
    const isLowDosePotent = Boolean(posInfo?.isLowDosePotent);
    const isPositionExempt = Boolean(posInfo?.isPositionExempt);

    // 1. Toxic dari DB (KEBAL POSISI — HARD_GATE mutlak!)
    if (ing.type === "TOXIC" && !isAlreadyBpomBanned && !isAlreadyBpomDrug) {
      safetyScore = 0;
      const reason = ing.blacklistReason
        ? ` (Catatan: ${ing.blacklistReason})`
        : "";
      safetyFlags.push({
        type: "CRITICAL",
        message: `Berbahaya: Mengandung bahan terlarang/toxic!${reason} Periksa mandiri bahan tersebut atau laporkan jika ada kesalahan analisis.`,
        pointsDeducted: 100,
        culprits: [ing.name],
        enforcementTier: "HARD_GATE",
      });
    } else if (
      !ing.safeForPregnancy &&
      !isAlreadyBpomBanned &&
      !isAlreadyBpomDrug &&
      !isAlreadyPregLactHandled
    ) {
      // Pemisahan Hamil vs Menyusui untuk bahan lain di DB (KEBAL POSISI!)
      if (isPregnant) {
        safetyScore -= 100;
        safetyFlags.push({
          type: "CRITICAL",
          message:
            "Risiko Kehamilan: Tidak direkomendasikan untuk ibu hamil berdasarkan database keamanan bahan.",
          pointsDeducted: 100,
          culprits: [ing.name],
          enforcementTier: "HARD_GATE",
        });
      } else if (isNursing) {
        safetyScore -= 10;
        safetyFlags.push({
          type: "WARNING",
          message:
            "Kehati-hatian Menyusui: Bahan ini ditandai perlu kewaspadaan pada ibu hamil/menyusui; hindari area dada/payudara dan konsultasikan bila ragu.",
          pointsDeducted: 10,
          culprits: [ing.name],
          enforcementTier: "SAFETY_WARNING",
        });
      }
    }

    // 2. Cek Alergi User pada bahan detected (KEBAL POSISI — aktif sejak 0,001%!)
    const ingTokens = [
      normalizeInciToken(canonical),
      normalizeInciToken(ing.name),
      ...(ing.aliases ? splitAliases(ing.aliases).map(normalizeInciToken) : []),
    ];
    if (matchesUserAllergy(ingTokens) && !allergyCulprits.includes(ing.name)) {
      allergyCulprits.push(ing.name);
    }

    // 3. Blacklist Klinis per Tipe Kulit (V6.2: anti double-penalty sulfat + atenuasi wash-off non-alergen)
    let hitSkinBlacklist = false;
    if (
      ing.type !== "TOXIC" &&
      !isAlreadyBpomBanned &&
      !isAlreadyBpomDrug &&
      !sulfateCulpritSet.has(ing.name.toLowerCase()) &&
      ing.blacklistedSkinTypes &&
      ing.blacklistedSkinTypes.toLowerCase().includes(userBaseSkinType)
    ) {
      hitSkinBlacklist = true;
      skinBlacklistHitsCount++;
      const basePenalty = ing.blacklistPenalty ?? 50;
      const blacklistPosMult = isPositionExempt
        ? 1.0
        : zone === "DOMINANT"
          ? 1.0
          : zone === "MID"
            ? 0.8
            : zone === "LOW"
              ? 0.5
              : 0.35;
      const washOffAttenuation = isWashOff && !isPositionExempt ? 0.45 : 1.0;
      const penalty = Math.max(
        5,
        Math.round(basePenalty * blacklistPosMult * washOffAttenuation)
      );
      safetyScore -= penalty;
      const sensitiveText =
        (isSensitive || hasBarrierCondition) && !ing.safeForSensitive
          ? " dan sensitif"
          : "";
      const zoneNote =
        !isPositionExempt && (zone === "LOW" || zone === "BELOW_1_PERCENT") && ing.positionIndex
          ? ` [Posisi #${ing.positionIndex}: ${INCI_ZONE_LABELS[zone]} — risiko diperingan namun tetap perlu waspada]`
          : isWashOff && !isPositionExempt
            ? " [Produk bilas — waktu kontak singkat sehingga risiko jauh lebih ringan daripada leave-on]"
            : "";
      const flagType = penalty <= 25 ? "WARNING" : "CRITICAL";
      safetyFlags.push({
        type: flagType,
        message: `Batasan Penggunaan: Sangat disarankan menghindari bahan ini pada kulit ${userBaseSkinType}${sensitiveText}. (Catatan Lab: ${
          ing.blacklistReason || "Berisiko untuk kulitmu"
        }).${zoneNote}`,
        pointsDeducted: penalty,
        culprits: [ing.name],
        enforcementTier: "SAFETY_WARNING",
      });
    }

    // 4. AKTIVASI safeForSensitive === false (alergen & potent tetap bobot 1.0, non-alergen mengikuti zona posisi)
    if (
      (isSensitive || hasBarrierCondition) &&
      !ing.safeForSensitive &&
      ing.type !== "TOXIC" &&
      !isAlreadyBpomBanned &&
      !isAlreadyBpomDrug &&
      !hitSkinBlacklist &&
      !ruleHandledSensitiveCulprits.has(ing.name)
    ) {
      sensitiveRiskCulprits.push(ing.name);
      sensitiveRiskWeightSum += isPositionExempt ? 1.0 : posWeight;
    }

    // 5. Kalkulasi Beban Harsh, Buffer, & Komedo (mempertimbangkan posisi INCI + pengecualian isLowDosePotent)
    const harshBufWeight = isLowDosePotent
      ? 1.0
      : zone === "DOMINANT"
        ? 1.0
        : zone === "MID"
          ? 0.8
          : zone === "LOW"
            ? 0.5
            : 0.3;

    if (ing.type === "HARSH") {
      // V6.2 Anti-Double-Penalty Sulfat: surfaktan sulfat sudah dinilai kontekstual di MR-P1-002
      // (leave-on -20, wash-off sensitif/eksim -10..-15, kulit kering -5..-8, berminyak/normal SLES 0 / SLS -5)
      if (!sulfateCulpritSet.has(ing.name.toLowerCase())) {
        const baseStrength =
          ing.strengthLevel === 3 ? 6 : ing.strengthLevel === 2 ? 3 : 1;
        rawHarshLoad += baseStrength * harshBufWeight;
        harshCulprits.push(ing.name);
      }
    }
    if (ing.type === "BUFFER") {
      const baseStrength =
        ing.strengthLevel === 3 ? 6 : ing.strengthLevel === 2 ? 3 : 1;
      rawBufferLoad += baseStrength * harshBufWeight;
    }
    if (ing.comedogenicRating >= 2) {
      rawComedoLoad += ing.comedogenicRating * posWeight;
      if (ing.comedogenicRating > maxSingleComedoFound) {
        maxSingleComedoFound = ing.comedogenicRating;
      }
      if (ing.comedogenicRating >= 3) {
        comedoHighCulprits.push(ing.name);
        if (posWeight > maxComedoHighWeight) maxComedoHighWeight = posWeight;
      } else {
        comedoModCulprits.push(ing.name);
        if (posWeight > maxComedoModWeight) maxComedoModWeight = posWeight;
      }
    }

    // 6. Kalkulasi Fungsi (dengan tracking posisi tertinggi utk oklusif/emolien)
    if (ing.functionalCategory === "SURFAKTAN") countSurfactant++;
    if (ing.functionalCategory === "UV_FILTER") {
      countUvFilter++;
      uvCulprits.push(ing.name);
    }
    if (ing.functionalCategory === "PELEMBAP_HUMEKTAN") countMoistLight++;
    if (ing.functionalCategory === "PELEMBAP_EMOLIEN") {
      countMoistMedium++;
      mediumMoistCulprits.push(ing.name);
      if (posWeight > maxMediumMoistWeight) maxMediumMoistWeight = posWeight;
    }
    if (ing.functionalCategory === "PELEMBAP_OKLUSIF") {
      countMoistHeavy++;
      heavyMoistCulprits.push(ing.name);
      if (posWeight > maxHeavyMoistWeight) maxHeavyMoistWeight = posWeight;
    }

    // 7. Kalkulasi focusTally berbobot posisi INCI (isLowDosePotent tetap 1.0!)
    if (ing.targetFocus) {
      const focusPosWeight = isLowDosePotent
        ? 1.0
        : zone === "DOMINANT"
          ? 1.0
          : zone === "MID"
            ? 0.85
            : zone === "LOW"
              ? 0.4
              : 0.2;

      ing.targetFocus.split(",").forEach((f) => {
        const cleanFocus = normalizeFocusName(f);
        if (!cleanFocus) return;
        focusTally[cleanFocus] =
          (focusTally[cleanFocus] || 0) +
          (ing.isKeyActive ? 3 : 1) * focusPosWeight;

        if (!focusIngredientsMap[cleanFocus]) {
          focusIngredientsMap[cleanFocus] = [];
        }
        if (!focusIngredientsMap[cleanFocus].includes(ing.name)) {
          focusIngredientsMap[cleanFocus].push(ing.name);
        }
      });
    }
  });

  // Cek alergi user juga pada unknownIngredients (Bug Audit #5!)
  for (const unk of unknown) {
    const unkTerms = buildSearchTerms(unk);
    if (matchesUserAllergy(unkTerms) && !allergyCulprits.includes(unk)) {
      allergyCulprits.push(unk);
    }
  }

  if (allergyCulprits.length > 0) {
    safetyScore -= 100;
    const expandedNote =
      expandedAllergies.matchedChipLabels.length > 0
        ? ` (Termasuk pemindaian grup alergen: ${expandedAllergies.matchedChipLabels.join(", ")})`
        : "";
    safetyFlags.push({
      type: "CRITICAL",
      message: `Alergi Mutlak: Produk mengandung bahan pemicu alergi yang tercatat di profil Anda.${expandedNote}`,
      pointsDeducted: 100,
      culprits: allergyCulprits,
      ruleIds: ["MR-ALG-001"],
      referenceCodes: ["EU-2023-1545", "UTER-ESSCA-2026"],
      enforcementTier: "HARD_GATE",
    });
  }

  // Terapkan penalti terkalibrasi untuk bahan non-sensitive (safeForSensitive === false, berbobot posisi INCI)
  if (sensitiveRiskCulprits.length > 0) {
    const perItem = isWashOff ? 3 : 5;
    const cap = isWashOff ? 10 : 20;
    const penalty = Math.min(
      cap,
      Math.max(isWashOff ? 2 : 3, Math.round(sensitiveRiskWeightSum * perItem))
    );
    safetyScore -= penalty;
    safetyFlags.push({
      type: "WARNING",
      message: `Kurang Ramah Kulit Sensitif: Terdeteksi ${sensitiveRiskCulprits.length} bahan yang berpotensi memicu perih/kemerahan pada kulit sensitif${
        hasBarrierCondition ? " atau barrier rentan (eksim/rosacea)" : ""
      }. Lakukan patch test terlebih dahulu.`,
      pointsDeducted: penalty,
      culprits: sensitiveRiskCulprits,
      referenceCodes: ["IFSI-2017"],
      enforcementTier: "SAFETY_WARNING",
    });
  }

  // Gunakan jumlah UV filter gabungan (DB + katalog 35 UV filter resmi BPOM)
  const effectiveUvCount = Math.max(countUvFilter, uvFilterSummary.totalDetected);
  const effectiveUvCulprits =
    uvCulprits.length > 0
      ? uvCulprits
      : [
          ...uvFilterSummary.mineralFilters,
          ...uvFilterSummary.modernChemicalFilters,
          ...uvFilterSummary.legacyChemicalFilters,
        ].map((f) => f.matchedName);

  // Terapkan Multiplier Realitas Fisika
  const loadHarsh = Math.round(rawHarshLoad * harshMultiplier);
  const loadComedoMulti = Math.round(rawComedoLoad * comedoMultiplier);

  // =========================================================================
  // D. LAPIS 3: RULESET VALIDATION (THE JUDGE — 72 KOMBINASI + PERBAIKAN AUDIT)
  // =========================================================================
  if (activeRule) {
    // 1. Validasi Keamanan (Harsh & Buffer — Kalibrasi Proporsional Wash-Off vs Leave-On V6.2)
    if (activeRule.harsh.status === "DILARANG" && loadHarsh > 0) {
      let harshPenalty: number;
      let harshFlagType: FlagDetail["type"];
      let harshMessage: string;

      if (isWashOff) {
        if (loadHarsh <= 2) {
          harshPenalty = 15;
          harshFlagType = "WARNING";
          harshMessage =
            "Aktif Eksfoliasi di Pembersih Bilas (Risiko Ringan–Sedang): Meski waktu kontak singkat karena dibilas, profil kulit sensitif/rentan tetap perlu memantau rasa perih atau kering. Mulai 2–3x seminggu.";
        } else {
          harshPenalty = 25;
          harshFlagType = "CRITICAL";
          harshMessage =
            "Aktif Eksfoliasi Kuat di Pembersih Bilas: Beban bahan aktif tergolong tinggi untuk profil kulit sensitif/rentan meski dibilas. Batasi frekuensi atau pilih pembersih syndet lembut tanpa asam kuat.";
        }
      } else {
        harshPenalty = loadHarsh <= 2 ? 30 : 40;
        harshFlagType = "CRITICAL";
        const strengthText =
          loadHarsh >= 6 ? "Kuat" : loadHarsh >= 3 ? "Sedang" : "Ringan";
        harshMessage = `Eksfoliasi ${strengthText} pada Produk Leave-On — Atur Frekuensi: Produk ini mengandung bahan aktif kuat yang menempel lama dan berisiko memicu iritasi pada profil kulit sensitif/rentan. Hindari atau batasi ketat 1–2x seminggu dengan pelembap barrier.`;
      }

      safetyScore -= harshPenalty;
      safetyFlags.push({
        type: harshFlagType,
        message: harshMessage,
        pointsDeducted: harshPenalty,
        culprits: harshCulprits,
        referenceCodes: isWashOff
          ? ["ANANTHAPADMANABHAN-2019", "AAD-2024", "IFSI-2017"]
          : ["AAD-2024", "IFSI-2017"],
        enforcementTier: "SAFETY_WARNING",
      });
    } else if (
      activeRule.harsh.status !== "DILARANG" &&
      loadHarsh > activeRule.harsh.maxLoad
    ) {
      const excess = loadHarsh - activeRule.harsh.maxLoad;
      const penalty = Math.min(40, excess * 5);
      safetyScore -= penalty;
      safetyFlags.push({
        type: "WARNING",
        message:
          "Potensi Iritasi: Tumpukan bahan aktifnya cukup tinggi untuk toleransi kulit Anda saat ini. Sangat disarankan patch test!",
        pointsDeducted: penalty,
        culprits: harshCulprits,
      });
    } else if (
      activeRule.harsh.status !== "DILARANG" &&
      rawHarshLoad > 0 &&
      loadHarsh <= activeRule.harsh.maxLoad
    ) {
      safetyFlags.push({
        type: "SUCCESS",
        message:
          "Eksfoliasi Terukur: Takaran bahan aktif di formulasi ini tergolong lembut dan aman untuk profil Anda.",
        pointsDeducted: 0,
        culprits: harshCulprits,
      });
    }

    if (activeRule.buffer.status === "WAJIB" && rawBufferLoad < activeRule.buffer.minLoad) {
      const defisit = activeRule.buffer.minLoad - rawBufferLoad;
      const penalty = Math.min(20, Math.round(defisit * 5));
      if (penalty > 0) {
        safetyScore -= penalty;
        safetyFlags.push({
          type: "WARNING",
          message:
            "Formulasi Kurang Lembut: Produk ini kurang mengandung bahan penenang (seperti Centella, Panthenol, atau Ceramide) untuk menyeimbangkan bahan aktif. Disarankan pairing dengan pelembap soothing.",
          pointsDeducted: penalty,
          ruleIds: ["MR-SYN-001"],
          referenceCodes: ["SCHACHNER-2020", "PURNAMAWATI-2017"],
        });
      }
    } else if ((isSensitive || hasBarrierCondition) && rawBufferLoad >= 6) {
      // Guard Klinis: Klaim "Ramah Sensitif" (+10) HANYA sah bila produk benar-benar bebas alergi mutlak,
      // bebas alergen sensitif (EU 2023/1545), bebas bahan blacklisted, bebas sulfat/harsh, dan aman secara menyeluruh.
      const isTrulySensitiveFriendly =
        !ruleEval.forceSafetyZero &&
        allergyCulprits.length === 0 &&
        skinBlacklistHitsCount === 0 &&
        sensitiveRiskCulprits.length === 0 &&
        !allergenSummary.hasHighSensitizer &&
        ruleEval.sulfateCulprits.length === 0 &&
        loadHarsh === 0 &&
        safetyScore >= 75;

      if (isTrulySensitiveFriendly) {
        safetyScore += 10;
        safetyFlags.push({
          type: "SUCCESS",
          message:
            "Ramah Sensitif: Memiliki lapisan penenang yang sangat baik untuk meredam kemerahan.",
          pointsDeducted: 0,
        });
      }
    }

    // 2. Validasi UV Filter (SUNSCREEN WAJIB & FACEWASH DILARANG!)
    if (product.productType === "SUNSCREEN") {
      if (effectiveUvCount === 0) {
        safetyScore = 0;
        safetyFlags.push({
          type: "CRITICAL",
          message:
            "Tanpa Filter UV: Tidak ditemukan agen pelindung matahari utama pada komposisinya.",
          pointsDeducted: 100,
          enforcementTier: "HARD_GATE",
        });
      } else if (effectiveUvCount < activeRule.uvFilter.minCount) {
        safetyScore -= 20;
        safetyFlags.push({
          type: "WARNING",
          message:
            "Proteksi Ringan: Jumlah agen filter UV-nya minim sehingga perlindungan spektrum luas mungkin kurang maksimal untuk aktivitas luar ruangan.",
          pointsDeducted: 20,
          culprits: effectiveUvCulprits,
        });
      }
    } else if (activeRule.uvFilter.status === "DILARANG" && effectiveUvCount > 0) {
      // Bug Audit #7: Eksekusi uvFilter: DILARANG pada FACEWASH
      matchScore -= 15;
      matchFlags.push({
        type: "WARNING",
        message:
          "Filter UV di Pembersih Wajah: Agen tabir surya tidak diperlukan pada produk bilas dan berpotensi meninggalkan residu di kulit.",
        pointsDeducted: 15,
        culprits: effectiveUvCulprits,
      });
    }

    // 3. Validasi Tekstur (Komedo terkalibrasi CR-12 + Pembobotan Posisi INCI Konservatif!)
    const allComedoCulprits = [...comedoHighCulprits, ...comedoModCulprits];
    if (maxSingleComedoFound > activeRule.maxSingleComedo) {
      if (maxSingleComedoFound >= 3) {
        const isBelowOnePct = maxComedoHighWeight <= 0.25;
        const isLowZone = maxComedoHighWeight > 0.25 && maxComedoHighWeight <= 0.45;
        const isMidZone = maxComedoHighWeight > 0.45 && maxComedoHighWeight < 1.0;

        let comedoPenalty: number;
        let comedoFlagType: FlagDetail["type"];
        let posNote = "";

        if (isBelowOnePct) {
          comedoPenalty = isWashOff ? 0 : 5;
          comedoFlagType = isWashOff ? "INFO" : "WARNING";
          posNote =
            " Seluruh bahan komedogenik berada di bawah Garis Batas 1% (≤1%), sehingga risiko penyumbatan pori turun drastis (CR-12 dose-response).";
        } else if (isLowZone) {
          comedoPenalty = isWashOff ? 2 : 8;
          comedoFlagType = "WARNING";
          posNote =
            " Bahan komedogenik berada di Zona Rendah daftar INCI sehingga risikonya jauh lebih ringan dibanding posisi dominan.";
        } else if (isMidZone) {
          comedoPenalty = isWashOff ? 4 : 15;
          comedoFlagType = isWashOff ? "WARNING" : "CRITICAL";
        } else {
          comedoPenalty = isWashOff ? 5 : 20;
          comedoFlagType = isWashOff ? "WARNING" : "CRITICAL";
        }

        matchScore -= comedoPenalty;
        matchFlags.push({
          type: comedoFlagType,
          message: `Potensi Komedo Tinggi: Mengandung bahan berperingkat komedogenik tinggi (≥3/5) yang berisiko menyumbat pori-pori pada profil kulit Anda.${posNote}`,
          pointsDeducted: comedoPenalty,
          culprits: comedoHighCulprits,
          ruleIds: ["MR-CLIN-001", "MR-MIN-001"],
          referenceCodes: ["AAD-2024", "EU-1223-2009"],
        });
      } else {
        // maxSingleComedoFound === 2 & activeRule.maxSingleComedo === 1 (Kalibrasi CR-12 + Posisi INCI!)
        const isBelowOnePct = maxComedoModWeight <= 0.25;
        const isLowZone = maxComedoModWeight > 0.25 && maxComedoModWeight <= 0.45;
        const isMidZone = maxComedoModWeight > 0.45 && maxComedoModWeight < 1.0;

        const comedoPenalty = isBelowOnePct
          ? isWashOff
            ? 0
            : 2
          : isLowZone
            ? isWashOff
              ? 1
              : 4
            : isMidZone
              ? isWashOff
                ? 2
                : 7
              : isWashOff
                ? 3
                : 10;
        const comedoFlagType: FlagDetail["type"] =
          comedoPenalty === 0 ? "INFO" : "WARNING";
        const posNote = isBelowOnePct
          ? " Berada di bawah Garis Batas 1% (≤1%) sehingga potensi komedogeniknya sangat minim."
          : isLowZone
            ? " Berada di Zona Rendah daftar INCI sehingga risikonya cenderung ringan."
            : "";

        matchScore -= comedoPenalty;
        matchFlags.push({
          type: comedoFlagType,
          message: `Potensi Komedo Sedang (Skala 2/5): Kulit berminyak/rentan jerawat perlu mewaspadai bahan komedogenik sedang ini, tergantung kadar & tekstur produk jadi.${posNote}`,
          pointsDeducted: comedoPenalty,
          culprits: comedoModCulprits,
          ruleIds: ["MR-CLIN-001"],
        });
      }
    } else if (loadComedoMulti > activeRule.maxMultiComedoLoad) {
      const excess = loadComedoMulti - activeRule.maxMultiComedoLoad;
      const penalty = Math.min(30, excess * 7);
      matchScore -= penalty;
      matchFlags.push({
        type: "WARNING",
        message:
          "Rawan Beruntusan: Gabungan beberapa bahan komedogenik ringan-sedang cukup banyak, berisiko menyumbat pori jika tidak dibersihkan dengan baik.",
        pointsDeducted: penalty,
        culprits: allComedoCulprits,
        ruleIds: ["MR-CLIN-001"],
      });
    }

    // 4. Validasi Surfaktan (FACEWASH)
    if (
      activeRule.surfactant.status === "WAJIB" &&
      countSurfactant < activeRule.surfactant.minCount
    ) {
      matchScore -= 30;
      matchFlags.push({
        type: "CRITICAL",
        message:
          "Daya Bersih Lemah: Tidak ditemukan agen pembersih (surfaktan) yang memadai.",
        pointsDeducted: 30,
      });
    }

    // 5. Pelembap Berat (Oklusif) — DILARANG atau WAJIB (Konservatif berbasis Posisi INCI!)
    if (activeRule.moistHeavy.status === "DILARANG" && countMoistHeavy > 0) {
      const isBelowOnePct = maxHeavyMoistWeight <= 0.25;
      const isLowZone = maxHeavyMoistWeight > 0.25 && maxHeavyMoistWeight <= 0.45;
      const isMidZone = maxHeavyMoistWeight > 0.45 && maxHeavyMoistWeight < 1.0;

      const moistHeavyPenalty = isBelowOnePct
        ? isWashOff
          ? 0
          : 5
        : isLowZone
          ? isWashOff
            ? 4
            : 10
          : isMidZone
            ? isWashOff
              ? 7
              : 18
            : isWashOff
              ? 10
              : 25;

      const moistHeavyFlagType: FlagDetail["type"] =
        moistHeavyPenalty === 0
          ? "INFO"
          : isWashOff || isBelowOnePct || isLowZone
            ? "WARNING"
            : "CRITICAL";

      const posNote = isBelowOnePct
        ? " Seluruh agen oklusif berada di bawah Garis Batas 1% (≤1%) sehingga efek penguncian minyak jauh lebih ringan."
        : isLowZone
          ? " Agen oklusif berada di Zona Rendah daftar INCI sehingga rasa beratnya berkurang."
          : "";

      const moistHeavyMessage = isWashOff
        ? `Minyak Pelembap di Produk Bilas: Produk ini mengandung minyak pelembap/oklusif. Bagi kulit berjerawat aktif, pastikan membilas wajah hingga benar-benar bersih.${posNote}`
        : `Terdeteksi Oklusif Berat (Heavy Cream): Kandungan pengunci minyak berat ini umumnya kurang cocok untuk kulit berminyak/berjerawat aktif. Gunakan tipis-tipis dan hindari area jerawat meradang.${posNote}`;

      matchScore -= moistHeavyPenalty;
      matchFlags.push({
        type: moistHeavyFlagType,
        message: moistHeavyMessage,
        pointsDeducted: moistHeavyPenalty,
        culprits: heavyMoistCulprits,
        ruleIds: ["MR-INT-004", "MR-MIN-001"],
        referenceCodes: ["EU-1223-2009"],
      });
    } else if (
      !isWashOff &&
      activeRule.moistHeavy.status === "WAJIB" &&
      countMoistHeavy < activeRule.moistHeavy.minCount
    ) {
      matchScore -= 10;
      matchFlags.push({
        type: "WARNING",
        message:
          "Kurang Agen Oklusif Pengunci Hidrasi: Kulit kering membutuhkan pelembap oklusif ringan-sedang (seperti Dimethicone, Squalane, atau Petrolatum) agar air tidak cepat menguap (TEWL).",
        pointsDeducted: 10,
        ruleIds: ["MR-SYN-001"],
        referenceCodes: ["PURNAMAWATI-2017"],
      });
    }

    // 6. Pelembap Emolien Sedang (moistMedium: DILARANG pada berminyak+jerawat parah — Berbobot Posisi INCI!)
    if (activeRule.moistMedium.status === "DILARANG" && countMoistMedium > 0) {
      const isBelowOnePct = maxMediumMoistWeight <= 0.25;
      const isLowZone = maxMediumMoistWeight > 0.25 && maxMediumMoistWeight <= 0.45;
      const isMidZone = maxMediumMoistWeight > 0.45 && maxMediumMoistWeight < 1.0;

      const moistMedPenalty = isBelowOnePct
        ? isWashOff
          ? 0
          : 3
        : isLowZone
          ? isWashOff
            ? 2
            : 5
          : isMidZone
            ? isWashOff
              ? 4
              : 10
            : isWashOff
              ? 5
              : 15;

      const posNote = isBelowOnePct
        ? " Berada di bawah Garis Batas 1% (≤1%) sehingga beban emoliennya sangat ringan."
        : isLowZone
          ? " Berada di Zona Rendah daftar INCI sehingga rasa berminyaknya lebih minimal."
          : "";

      matchScore -= moistMedPenalty;
      matchFlags.push({
        type: moistMedPenalty === 0 ? "INFO" : "WARNING",
        message: `Emolien Kurang Ideal untuk Jerawat Meradang: Pada kulit berminyak dengan jerawat aktif, tekstur gel/water-based bebas minyak berat lebih dianjurkan.${posNote}`,
        pointsDeducted: moistMedPenalty,
        culprits: mediumMoistCulprits,
        ruleIds: ["MR-CLIN-001"],
      });
    }

    // 7. Moisturizer & Sunscreen Hydration Logic
    const totalMoist = countMoistLight + countMoistMedium + countMoistHeavy;
    if (product.productType === "MOISTURIZER") {
      if (totalMoist === 0) {
        matchScore -= 30;
        matchFlags.push({
          type: "CRITICAL",
          message:
            "Minim Penghidrasi: Sebagai pelembap, formulasi ini kekurangan agen pengikat air utama.",
          pointsDeducted: 30,
        });
      } else {
        const isMoistLightKurang =
          activeRule.moistLight.status === "WAJIB" &&
          countMoistLight < activeRule.moistLight.minCount;
        const isMoistMediumKurang =
          activeRule.moistMedium.status === "WAJIB" &&
          countMoistMedium < activeRule.moistMedium.minCount;
        if (isMoistLightKurang || isMoistMediumKurang) {
          matchScore -= 10;
          matchFlags.push({
            type: "WARNING",
            message:
              "Daya Lembap Ringan: Teksturnya mungkin terasa kurang mengunci hidrasi untuk kebutuhan tipe kulit Anda.",
            pointsDeducted: 10,
          });
        }
      }
    } else if (product.productType === "SUNSCREEN") {
      if (totalMoist === 0) {
        const penalty = userBaseSkinType === "kering" ? 10 : 0;
        matchScore -= penalty;
        matchFlags.push({
          type: penalty > 0 ? "WARNING" : "INFO",
          message:
            "Hasil Akhir Matte/Kering: Tabir surya ini minim agen pelembap. Sangat direkomendasikan memakai pelembap terlebih dahulu sebelumnya.",
          pointsDeducted: penalty,
        });
      }
    }
  } else {
    matchFlags.push({
      type: "INFO",
      message:
        "Menggunakan parameter evaluasi standar. Aturan klinis spesifik belum dipetakan.",
      pointsDeducted: 0,
    });
  }

  // =========================================================================
  // E. EVALUASI FOKUS (EXPECTATION MATCHING — KALIBRASI FUNGSI PRODUK V6.2)
  // =========================================================================
  const sortedFocuses = Object.entries(focusTally).sort((a, b) => b[1] - a[1]);
  const primaryProductFocus =
    sortedFocuses.length > 0 ? sortedFocuses[0][0] : null;

  const secondaryProductFocuses = sortedFocuses
    .slice(1)
    .filter((entry) => entry[1] >= 3)
    .map((entry) => entry[0]);

  if (primaryProductFocus && userFocusList.length > 0) {
    const isSecondaryMatched = userFocusList.some((f) =>
      secondaryProductFocuses.includes(f)
    );

    if (userFocusList.includes(primaryProductFocus)) {
      matchFlags.push({
        type: "SUCCESS",
        message: `Target Sempurna: Fokus utama produk ini selaras dengan tujuan perawatan Anda (${primaryProductFocus}).`,
        pointsDeducted: 0,
      });
    } else if (product.productType === "SUNSCREEN" && effectiveUvCount > 0) {
      // Tabir surya dengan UV filter valid adalah fondasi proteksi wajib bagi seluruh fokus perawatan (BPOM 25/2025, SCCS NoG 12th)
      matchFlags.push({
        type: "INFO",
        message: isSecondaryMatched
          ? `Proteksi UV + Manfaat Pendukung: Fungsi utama tabir surya ini adalah melindungi dari sinar UV (fondasi wajib bagi semua fokus kulit) dengan manfaat tambahan sesuai tujuan Anda.`
          : `Fungsi Utama Tabir Surya (Proteksi UV): Fokus formulasi tambahannya adalah (${primaryProductFocus}), namun proteksi sinar UV tetap menjadi fondasi wajib untuk mendukung semua tujuan perawatan Anda.`,
        pointsDeducted: 0,
        referenceCodes: ["BPOM-25-2025", "SCCS-NOG-12-2023"],
        enforcementTier: "CLINICAL_GUIDANCE",
      });
    } else if (product.productType === "FACEWASH") {
      // Pembersih bilas memiliki waktu kontak singkat; pembersih lembut/barrier adalah fondasi netral yang kompatibel (Ananthapadmanabhan 2019)
      const isNeutralBarrierCleanser =
        primaryProductFocus === "Memperbaiki Skin Barrier & Hidrasi" ||
        primaryProductFocus === "Menenangkan Kemerahan (Soothing)" ||
        ruleEval.mildSyndetCulprits.length > 0;

      if (isSecondaryMatched) {
        matchFlags.push({
          type: "INFO",
          message:
            "Fokus Pelengkap pada Pembersih Bilas: Tujuan perawatan Anda hadir sebagai manfaat pendukung. Karena kontak bilas singkat, lanjutkan dengan serum/pelembap leave-on untuk hasil utama.",
          pointsDeducted: 0,
          referenceCodes: ["ANANTHAPADMANABHAN-2019"],
          enforcementTier: "CLINICAL_GUIDANCE",
        });
      } else if (isNeutralBarrierCleanser) {
        matchFlags.push({
          type: "INFO",
          message:
            "Pembersih Netral Ramah Barrier: Fokus pembersih ini adalah menjaga keutuhan skin barrier & membersihkan lembut — fondasi ideal yang kompatibel dengan semua fokus perawatan Anda.",
          pointsDeducted: 0,
          referenceCodes: ["ANANTHAPADMANABHAN-2019"],
          enforcementTier: "CLINICAL_GUIDANCE",
        });
      } else {
        matchScore -= 5;
        matchFlags.push({
          type: "WARNING",
          message: `Fokus Pembersih Berbeda (Ringan): Pembersih ini diarahkan untuk (${primaryProductFocus}), bukan fokus utama Anda. Karena bersifat bilas singkat, dampaknya ringan namun tetap pertimbangkan kebutuhan kulit Anda.`,
          pointsDeducted: 5,
          referenceCodes: ["ANANTHAPADMANABHAN-2019"],
          enforcementTier: "CLINICAL_GUIDANCE",
        });
      }
    } else if (isSecondaryMatched) {
      matchScore -= 10;
      matchFlags.push({
        type: "WARNING",
        message:
          "Kecocokan Sebagian: Fokus kulit Anda hanya menjadi manfaat pelengkap di produk ini, bukan prioritas utama.",
        pointsDeducted: 10,
      });
    } else {
      matchScore -= 20;
      matchFlags.push({
        type: "CRITICAL",
        message: `Meleset: Formulasi produk ini didesain untuk (${primaryProductFocus}), yang tidak sejalan dengan tujuan Anda.`,
        pointsDeducted: 20,
      });
    }
  }

  // Bonus pelembap kulit kering/kombinasi KHUSUS produk leave-on (Bug Audit #7!)
  if (!isWashOff) {
    if (
      userBaseSkinType === "kering" &&
      (countMoistLight > 0 || countMoistMedium > 0)
    ) {
      matchScore += 10;
    } else if (userBaseSkinType === "kombinasi" && countMoistLight > 0) {
      matchScore += 5;
    }
  }

  // =========================================================================
  // F. CEK BAHAN ASING
  // =========================================================================
  if (unknown.length > 3) {
    safetyFlags.push({
      type: "WARNING",
      message: `Deteksi Buta: Terdapat ${unknown.length} bahan yang belum dikenali sistem. Pastikan kamu tidak alergi terhadap bahan-bahan tersebut.`,
      pointsDeducted: 0,
    });
  }

  // =========================================================================
  // F2. KLASIFIKASI SOROTAN BAHAN BERBASIS PROFIL & 30 JURNAL (ZERO DUPLIKASI)
  // =========================================================================
  const highlightMap = classifyDetectedIngredientsForProfile({
    detectedIngredients: detected,
    profile: normalizedEvaluatorProfile,
    productType: product.productType,
    isWashOff,
    ruleEval,
    uvFilterSummary,
    allergenSummary,
    allergyCulprits,
    normalizeFocusName,
  });

  for (const ing of detected) {
    ing.profileHighlight = highlightMap.get(ing.name.toLowerCase());
  }

  // Lengkapi array citations agar seluruh kode referensi di flags & kartu bahan dapat diklik di CitationDetailModal
  const finalCitations: CitationEntry[] = [...ruleEval.citations];
  const existingCitationCodes = new Set(finalCitations.map((c) => c.code));
  const appendCitationIfKnown = (code: string) => {
    if (existingCitationCodes.has(code)) return;
    const ref = evidenceBundle?.referenceMap[code];
    if (!ref) return;
    existingCitationCodes.add(code);
    finalCitations.push({
      code: ref.code,
      title: ref.title,
      authors: ref.authors,
      year: ref.year,
      journalName: ref.journalName,
      documentType: ref.documentType,
      jurisdiction: ref.jurisdiction,
      evidenceTier: ref.evidenceTier,
      doiOrUrl: ref.doiOrUrl,
      clinicalTakeaway: ref.clinicalTakeaway,
      limitationNote: ref.limitationNote,
    });
  };

  for (const f of safetyFlags) {
    f.referenceCodes?.forEach(appendCitationIfKnown);
  }
  for (const f of matchFlags) {
    f.referenceCodes?.forEach(appendCitationIfKnown);
  }
  for (const ing of detected) {
    ing.profileHighlight?.referenceCodes.forEach(appendCitationIfKnown);
  }

  // =========================================================================
  // G. KUNCI SKOR DENGAN CAPPING DINAMIS
  // =========================================================================
  let matchCap = 100;
  if (matchFlags.some((f) => f.pointsDeducted > 0 && f.type === "CRITICAL")) {
    matchCap = 90;
  } else if (
    matchFlags.some((f) => f.pointsDeducted > 0 && f.type === "WARNING")
  ) {
    matchCap = 95;
  }
  matchScore = Math.max(0, Math.min(matchCap, Math.round(matchScore)));

  let safetyCap = 100;
  if (safetyFlags.some((f) => f.pointsDeducted > 0 && f.type === "CRITICAL")) {
    safetyCap = 90;
  } else if (
    safetyFlags.some((f) => f.pointsDeducted > 0 && f.type === "WARNING")
  ) {
    safetyCap = 95;
  }
  if (ruleEval.forceSafetyZero) {
    safetyScore = 0;
  } else {
    safetyScore = Math.max(0, Math.min(safetyCap, Math.round(safetyScore)));
  }

  const overall = computeOverallScore({
    safetyScore,
    matchScore,
    hasBlockingHardGate: ruleEval.forceSafetyZero,
  });

  return {
    engineVersion: "v6.2-profile-calibrated",
    overallScore: overall.overallScore,
    overallLabel: overall.overallLabel,
    matchScore,
    matchLabel: getMatchLabel(matchScore),
    matchFlags,
    safetyScore,
    safetyLabel: getSafetyLabel(safetyScore),
    safetyFlags,
    detectedIngredients: detected,
    unknownIngredients: unknown,
    primaryProductFocus,
    secondaryProductFocuses,
    focusIngredientsMap,
    matchedRuleIds: ruleEval.matchedRuleIds,
    citations: finalCitations,
    regulatoryAlerts: ruleEval.regulatoryAlerts,
    uvFilterSummary,
    allergenSummary,
    redFlagReferral: ruleEval.redFlagReferral,
    inciPositionSummary,
    activeProfileSummary: {
      skinType: profile.skinType,
      baseSkinType: userBaseSkinType,
      isSensitive,
      age: safeAge,
      ageZone,
      pregnancyStatus,
      severity: normalizedSeverity,
      hasBarrierCondition,
      usingPrescriptionAcneMed,
      allergiesCount: expandedAllergies.rawTerms.length,
      primaryFocuses: userFocusList,
    },
  };
}
