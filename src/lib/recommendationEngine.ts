// src/lib/recommendationEngine.ts
// Mesin Rekomendasi Produk V2 — Berbasis Mesin Klinis V6.2 + 30 Jurnal + Sertifikasi Otomatis SkinTech Approved
// 100% Deterministik In-Memory (0 token LLM, 0 query DB tambahan per produk)

import {
  runScoringEngine,
  type EngineResult,
  type IngredientDb,
  type UserProfile,
} from "@/app/api/analyze/perhitunganlogic/scoringEngine";
import type { ClinicalEvidenceBundle } from "@/lib/clinicalEvidence/evidenceLoader";
import {
  resolveIngredientsFromText,
  type IngredientMatchIndex,
} from "@/lib/ingredientMatcher";
import { normalizeInciToken } from "@/lib/clinicalEvidence/ruleTokenMap";

export type ProductTypeLiteral = "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";

export interface AnalyzedProductContext {
  productId?: string | null;
  productName?: string | null;
  productType: ProductTypeLiteral;
  matchScore: number;
  safetyScore: number;
  attentionCulprits: string[];
  hasHardGate?: boolean;
  hasPhotoRisk?: boolean;
  needsSoothingBuffer?: boolean;
}

export interface SkinTechApprovalCheck {
  key: "safety" | "match" | "regulatory" | "attention" | "coverage";
  label: string;
  passed: boolean;
  detail: string;
}

export interface SkinTechApprovalStatus {
  approved: boolean;
  passedCount: number;
  totalChecks: number;
  checks: SkinTechApprovalCheck[];
}

export interface ChemicalBadges {
  fragranceFree: boolean;
  alcoholDenatFree: boolean;
  sulfateFree: boolean;
  pregnancySafe: boolean;
  nonComedogenic: boolean;
  barrierRich: boolean;
}

export interface ProductComparisonSummary {
  safetyDelta: number;
  matchDelta: number;
  avoidedCulprits: string[];
  sharedActives: string[];
  gainedBenefits: string[];
}

export interface CatalogProductSource {
  id: string;
  namaProduk: string;
  tipeProduk: ProductTypeLiteral;
  gambarUrl: string;
  tautanAfiliasi: string;
  komposisiAsli: string;
  fokusProduk: string;
  isPinKreator: boolean;
  masalahKulitPin: string | null;
  catatanKreator: string | null;
  targetSkinTypes: string | null;
  tagKhusus: string | null;
  linkedIngredientNames: string[];
  avgRating: number;
  reviewCount: number;
  reviews: unknown[];
}

export interface EnrichedRecommendationItem {
  id: string;
  namaProduk: string;
  tipeProduk: ProductTypeLiteral;
  gambarUrl: string;
  tautanAfiliasi: string;
  komposisiAsli: string;
  fokusProduk: string;
  isPinKreator: boolean;
  masalahKulitPin: string | null;
  catatanKreator: string | null;
  targetSkinTypes: string | null;
  tagKhusus: string | null;
  reviews: unknown[];
  rating: number;
  reviewCount: number;
  bayesianRating: number;
  similarity: number;
  matchScore: number;
  safetyScore: number;
  matchLabel: string;
  safetyLabel: string;
  finalRankScore: number;
  isSameAsAnalyzed: boolean;
  skinTechApproval: SkinTechApprovalStatus;
  chemicalBadges: ChemicalBadges;
  /** 1-2 alasan klinis ringkas untuk kartu minimalis & modal */
  reasons: string[];
  /** Sorotan bahan unggulan teratas (nama singkat, max 3) */
  topBeneficialNames: string[];
  /** Ringkasan perbandingan Head-to-Head terhadap produk yang baru dianalisis */
  comparison: ProductComparisonSummary | null;
}

export interface ComplementaryRoutineBlock {
  title: string;
  triggerReason: string;
  targetType: ProductTypeLiteral;
  citationCode?: string;
  items: EnrichedRecommendationItem[];
}

export interface RecommendationEngineOutput {
  contextMode: "UPGRADE_SAFER" | "BEST_FIT";
  contextBanner: {
    title: string;
    subtitle: string;
    avoidedCulprits: string[];
  } | null;
  items: EnrichedRecommendationItem[];
  complementaryRoutine: ComplementaryRoutineBlock | null;
}

// Pelarut / eksipien umum berberat rendah pada perhitungan Active-Weighted Similarity
const LOW_WEIGHT_SOLVENTS = new Set([
  "aqua",
  "water",
  "butylene glycol",
  "propylene glycol",
  "propanediol",
  "glycerin",
  "dipropylene glycol",
  "pentylene glycol",
  "1,2-hexanediol",
  "caprylyl glycol",
  "phenoxyethanol",
  "ethylhexylglycerin",
  "chlorphenesin",
  "sodium benzoate",
  "potassium sorbate",
  "disodium edta",
  "tetrasodium edta",
  "trisodium edta",
  "xanthan gum",
  "carbomer",
  "citric acid",
  "sodium citrate",
  "sodium hydroxide",
  "potassium hydroxide",
  "sodium chloride",
  "tocopherol",
  "tocopheryl acetate",
]);

const ALCOHOL_DENAT_SET = new Set([
  "alcohol denat",
  "alcohol denat.",
  "sd alcohol 40",
  "sd alcohol 40-b",
  "ethanol",
  "isopropyl alcohol",
]);

const SULFATE_SET = new Set([
  "sodium lauryl sulfate",
  "ammonium lauryl sulfate",
  "sodium laureth sulfate",
  "ammonium laureth sulfate",
]);

const BARRIER_RICH_TOKENS = new Set([
  "ceramide np",
  "ceramide ap",
  "ceramide eop",
  "ceramide ns",
  "ceramide eos",
  "ceramides",
  "caprooyl sphingosine",
  "caprooyl phytosphingosine",
  "phytosphingosine",
  "cholesterol",
  "panthenol",
  "niacinamide",
  "squalane",
  "madecassoside",
  "asiaticoside",
  "centella asiatica extract",
  "allantoin",
  "bisabolol",
  "ectoin",
  "beta-glucan",
  "yeast polysaccharides",
  "sodium hyaluronate",
  "hyaluronic acid",
]);

function normalizeProductNameForCompare(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCanonicalLower(ing: IngredientDb): string {
  return normalizeInciToken(ing.canonicalName || ing.name);
}

/**
 * Bayesian Weighted Rating (m = 3, prior C = 4.0)
 * Mencegah bias sampel kecil (mis. 1 review 5.0 mengalahkan 15 review 4.8).
 * Produk tanpa review (v = 0) mendapat baseline netral 3.8 agar produk berulasan baik naik di atasnya.
 */
export function computeBayesianRating(avgRating: number, reviewCount: number): number {
  if (reviewCount <= 0 || avgRating <= 0) return 3.8;
  const m = 3;
  const C = 4.0;
  return Number((((reviewCount * avgRating) + (m * C)) / (reviewCount + m)).toFixed(2));
}

/**
 * Evaluasi Sertifikasi Otomatis "SkinTech Approved" (5 syarat klinis ketat personal per profil).
 */
export function evaluateSkinTechApproved(
  analysis: EngineResult,
  productType: ProductTypeLiteral
): SkinTechApprovalStatus {
  const minMatch = productType === "MOISTURIZER" ? 85 : 80;
  const safetyPassed = analysis.safetyScore >= 90;
  const matchPassed = analysis.matchScore >= minMatch;

  const hasStrictRegAlert = (analysis.regulatoryAlerts || []).some(
    (a) =>
      a.enforcementTier === "HARD_GATE" ||
      a.category === "BPOM_BANNED" ||
      a.category === "BPOM_DRUG_STATUS" ||
      a.category === "BPOM_RINSE_OFF_VIOLATION" ||
      a.category === "PREGNANCY_LACTATION" ||
      a.category === "AGE_RESTRICTION"
  );
  const hasHardGateFlag = (analysis.safetyFlags || []).some(
    (f) => f.enforcementTier === "HARD_GATE" && f.pointsDeducted > 0
  );
  const regulatoryPassed = !hasStrictRegAlert && !hasHardGateFlag;

  const severeAttentionCount = analysis.detectedIngredients.filter(
    (i) =>
      i.profileHighlight?.role === "ATTENTION" &&
      (i.profileHighlight.severity === "CRITICAL" ||
        i.profileHighlight.severity === "WARNING")
  ).length;
  const attentionPassed = severeAttentionCount === 0;

  const totalTokens =
    analysis.detectedIngredients.length + analysis.unknownIngredients.length;
  const coverageRatio =
    totalTokens > 0 ? analysis.detectedIngredients.length / totalTokens : 0;
  const coveragePassed = totalTokens > 0 && coverageRatio >= 0.9;

  const checks: SkinTechApprovalCheck[] = [
    {
      key: "safety",
      label: "Keamanan Klinis ≥ 90",
      passed: safetyPassed,
      detail: `Skor keamanan ${analysis.safetyScore}/100 untuk profil kulitmu`,
    },
    {
      key: "match",
      label: `Kecocokan Profil ≥ ${minMatch}`,
      passed: matchPassed,
      detail: `Skor kecocokan ${analysis.matchScore}/100 (${analysis.matchLabel})`,
    },
    {
      key: "regulatory",
      label: "Bebas Peringatan Regulasi & Alergi",
      passed: regulatoryPassed,
      detail: regulatoryPassed
        ? "Patuh BPOM RI 25/2025, EU 1223/2009, & bebas alergi profilmu"
        : "Terdapat peringatan regulasi/alergi aktif untuk profilmu",
    },
    {
      key: "attention",
      label: "Tanpa Bahan Risiko Kritis/Waspada",
      passed: attentionPassed,
      detail: attentionPassed
        ? "0 bahan kategori Kritis/Waspada bagi profil kulitmu"
        : `${severeAttentionCount} bahan perlu perhatian terdeteksi`,
    },
    {
      key: "coverage",
      label: "≥ 90% Komposisi Terverifikasi",
      passed: coveragePassed,
      detail: `${Math.round(coverageRatio * 100)}% bahan dikenali kamus SkinTech`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    approved: passedCount === checks.length,
    passedCount,
    totalChecks: checks.length,
    checks,
  };
}

/**
 * Ekstraksi atribut kimia aktual dari hasil V6.2 (lebih akurat daripada tag manual admin).
 */
export function extractChemicalBadges(analysis: EngineResult): ChemicalBadges {
  const allergen = analysis.allergenSummary;
  const detectedTokens = new Set(analysis.detectedIngredients.map(getCanonicalLower));

  const hasFragranceToken =
    detectedTokens.has("fragrance") ||
    detectedTokens.has("parfum") ||
    detectedTokens.has("perfume");
  const fragranceFree =
    !hasFragranceToken &&
    (allergen?.fragranceAllergens.length ?? 0) === 0 &&
    (allergen?.essentialOilAllergens.length ?? 0) === 0;

  let alcoholDenatFree = true;
  for (const tok of detectedTokens) {
    if (ALCOHOL_DENAT_SET.has(tok)) {
      alcoholDenatFree = false;
      break;
    }
  }

  let sulfateFree = true;
  for (const tok of detectedTokens) {
    if (SULFATE_SET.has(tok)) {
      sulfateFree = false;
      break;
    }
  }

  const hasPregAlert = (analysis.regulatoryAlerts || []).some(
    (a) => a.category === "PREGNANCY_LACTATION"
  );
  const hasPregRiskIngredient = analysis.detectedIngredients.some((ing) => {
    const badge = ing.profileHighlight?.pregnancyBadge;
    if (badge === "AVOID" || badge === "LIMITED") return true;
    return !ing.safeForPregnancy;
  });
  const pregnancySafe = !hasPregAlert && !hasPregRiskIngredient;

  const hasHighComedoDomOrMid = analysis.detectedIngredients.some(
    (ing) =>
      ing.comedogenicRating >= 3 &&
      (ing.inciZone === "DOMINANT" || ing.inciZone === "MID" || !ing.inciZone)
  );
  const nonComedogenic = !hasHighComedoDomOrMid;

  let barrierCount = 0;
  for (const ing of analysis.detectedIngredients) {
    const canon = getCanonicalLower(ing);
    if (ing.type === "BUFFER" || BARRIER_RICH_TOKENS.has(canon)) {
      barrierCount++;
    }
  }
  const barrierRich = barrierCount >= 2;

  return {
    fragranceFree,
    alcoholDenatFree,
    sulfateFree,
    pregnancySafe,
    nonComedogenic,
    barrierRich,
  };
}

/**
 * Active-Weighted Similarity (0-100):
 * Memprioritaskan kesamaan bahan aktif kunci, buffer, dan UV filter dibanding pelarut generik (Aqua/Glycerin).
 */
export function computeActiveWeightedSimilarity(
  userInciSet: Set<string>,
  productInciSet: Set<string>,
  dictByNameLower: Map<string, IngredientDb>
): { similarity: number; rawOverlapRatio: number } {
  if (userInciSet.size === 0 || productInciSet.size === 0) {
    return { similarity: 0, rawOverlapRatio: 0 };
  }

  const getWeight = (nameLower: string): number => {
    if (LOW_WEIGHT_SOLVENTS.has(nameLower)) return 0.25;
    const dict = dictByNameLower.get(nameLower);
    if (!dict) return 0.75;
    if (
      dict.isKeyActive ||
      dict.functionalCategory === "UV_FILTER" ||
      (dict.type === "BUFFER" && (dict.strengthLevel || 1) >= 2)
    ) {
      return 3.0;
    }
    if (
      dict.type === "HARSH" ||
      dict.type === "BUFFER" ||
      dict.functionalCategory === "SURFAKTAN" ||
      dict.functionalCategory === "PELEMBAP_EMOLIEN" ||
      dict.functionalCategory === "PELEMBAP_OKLUSIF"
    ) {
      return 1.5;
    }
    return 0.75;
  };

  let intersectionWeight = 0;
  let userTotalWeight = 0;
  let unionWeight = 0;
  let rawMatchCount = 0;

  const unionSet = new Set<string>([...userInciSet, ...productInciSet]);
  for (const name of userInciSet) {
    const w = getWeight(name);
    userTotalWeight += w;
    if (productInciSet.has(name)) {
      intersectionWeight += w;
      rawMatchCount++;
    }
  }
  for (const name of unionSet) {
    unionWeight += getWeight(name);
  }

  const rawOverlapRatio =
    unionSet.size > 0 ? rawMatchCount / unionSet.size : 0;

  // Jika himpunan bahan 100% identik
  if (rawOverlapRatio >= 0.98) {
    return { similarity: 100, rawOverlapRatio };
  }

  const weightedRecall = userTotalWeight > 0 ? intersectionWeight / userTotalWeight : 0;
  const weightedJaccard = unionWeight > 0 ? intersectionWeight / unionWeight : 0;
  const combined = 0.55 * weightedRecall + 0.45 * weightedJaccard;

  return {
    similarity: Math.max(0, Math.min(100, Math.round(combined * 100))),
    rawOverlapRatio,
  };
}

function formatShortName(raw: string): string {
  // Rapikan nama INCI singkat (hapus keterangan kurung panjang agar ringkas di kartu)
  const stripped = raw.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const base = stripped || raw.trim();
  return base
    .split(" ")
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function buildPersonalizedReasons(params: {
  contextMode: "UPGRADE_SAFER" | "BEST_FIT";
  skinTechApproved: boolean;
  badges: ChemicalBadges;
  comparison: ProductComparisonSummary | null;
  topBeneficialNames: string[];
  matchScore: number;
  safetyScore: number;
  productType: ProductTypeLiteral;
}): string[] {
  const {
    contextMode,
    skinTechApproved,
    badges,
    comparison,
    topBeneficialNames,
    productType,
  } = params;

  const reasons: string[] = [];

  if (contextMode === "UPGRADE_SAFER" && comparison) {
    if (comparison.safetyDelta >= 10 && comparison.avoidedCulprits.length > 0) {
      const avoidedText = comparison.avoidedCulprits
        .slice(0, 2)
        .map(formatShortName)
        .join(" & ");
      reasons.push(
        `+${comparison.safetyDelta} poin lebih aman · Bebas ${avoidedText}`
      );
    } else if (comparison.safetyDelta >= 10) {
      reasons.push(`+${comparison.safetyDelta} poin lebih aman dari produkmu`);
    } else if (comparison.avoidedCulprits.length > 0) {
      const avoidedText = comparison.avoidedCulprits
        .slice(0, 2)
        .map(formatShortName)
        .join(" & ");
      reasons.push(`Bebas ${avoidedText} yang memicu peringatan`);
    } else if (comparison.matchDelta >= 10) {
      reasons.push(`+${comparison.matchDelta} poin lebih selaras fokusmu`);
    }
  }

  const chemHighlights: string[] = [];
  if (badges.fragranceFree) chemHighlights.push("Bebas pewangi");
  if (productType === "FACEWASH" && badges.sulfateFree) {
    chemHighlights.push("Bebas sulfat");
  }
  if (topBeneficialNames.length > 0) {
    chemHighlights.push(
      `Kaya ${topBeneficialNames.slice(0, 2).map(formatShortName).join(" & ")}`
    );
  } else if (badges.nonComedogenic) {
    chemHighlights.push("Non-komedogenik");
  }

  if (chemHighlights.length > 0) {
    reasons.push(chemHighlights.slice(0, 2).join(" · "));
  } else if (skinTechApproved) {
    reasons.push("Lulus 5 syarat keamanan klinis profilmu");
  }

  return reasons.slice(0, 2);
}

function evaluateSingleCatalogProduct(params: {
  product: CatalogProductSource;
  profile: UserProfile;
  dictionary: IngredientDb[];
  dictByNameLower: Map<string, IngredientDb>;
  matchIndex: IngredientMatchIndex;
  evidenceBundle: ClinicalEvidenceBundle;
  userInciSet: Set<string>;
  analyzedContext: AnalyzedProductContext | null;
  contextMode: "UPGRADE_SAFER" | "BEST_FIT";
  isCrossCategory?: boolean;
}): EnrichedRecommendationItem {
  const {
    product,
    profile,
    dictionary,
    dictByNameLower,
    matchIndex,
    evidenceBundle,
    userInciSet,
    analyzedContext,
    contextMode,
    isCrossCategory = false,
  } = params;

  const analysis = runScoringEngine(
    profile,
    {
      productName: product.namaProduk,
      productType: product.tipeProduk,
      ingredientsRaw: product.komposisiAsli,
    },
    dictionary,
    evidenceBundle
  );

  const productInciSet = new Set<string>(
    product.linkedIngredientNames.length > 0
      ? product.linkedIngredientNames.map((n) => normalizeInciToken(n))
      : resolveIngredientsFromText(product.komposisiAsli, matchIndex).matched.map((m) =>
          normalizeInciToken(m.inciName)
        )
  );

  const { similarity, rawOverlapRatio } = isCrossCategory
    ? { similarity: 0, rawOverlapRatio: 0 }
    : computeActiveWeightedSimilarity(userInciSet, productInciSet, dictByNameLower);

  const skinTechApproval = evaluateSkinTechApproved(analysis, product.tipeProduk);
  const chemicalBadges = extractChemicalBadges(analysis);
  const bayesianRating = computeBayesianRating(product.avgRating, product.reviewCount);

  // Deteksi produk identik dengan yang sedang dianalisis user (Self-Recommendation Guard)
  let isSameAsAnalyzed = false;
  if (!isCrossCategory && analyzedContext) {
    if (analyzedContext.productId && product.id === analyzedContext.productId) {
      isSameAsAnalyzed = true;
    } else if (rawOverlapRatio >= 0.98) {
      isSameAsAnalyzed = true;
    } else if (analyzedContext.productName && analyzedContext.productName.trim().length >= 4) {
      const aNorm = normalizeProductNameForCompare(analyzedContext.productName);
      const pNorm = normalizeProductNameForCompare(product.namaProduk);
      if (
        aNorm &&
        pNorm &&
        (aNorm === pNorm || (similarity >= 85 && (pNorm.includes(aNorm) || aNorm.includes(pNorm))))
      ) {
        isSameAsAnalyzed = true;
      }
    }
  }

  // Sorotan bahan bermanfaat teratas di produk katalog ini
  const beneficialIngredients = analysis.detectedIngredients
    .filter((i) => i.profileHighlight?.role === "BENEFICIAL")
    .sort(
      (a, b) =>
        (b.profileHighlight?.priorityScore ?? 0) -
        (a.profileHighlight?.priorityScore ?? 0)
    );
  const topBeneficialNames = beneficialIngredients
    .slice(0, 3)
    .map((i) => i.canonicalName || i.name);

  // Perbandingan Head-to-Head terhadap produk yang sedang dianalisis
  let comparison: ProductComparisonSummary | null = null;
  if (!isCrossCategory && analyzedContext) {
    const safetyDelta = analysis.safetyScore - analyzedContext.safetyScore;
    const matchDelta = analysis.matchScore - analyzedContext.matchScore;

    const avoidedCulprits = analyzedContext.attentionCulprits.filter((culprit) => {
      const normCulprit = normalizeInciToken(culprit);
      if (!normCulprit) return false;
      return !productInciSet.has(normCulprit);
    });

    const sharedActives = analysis.detectedIngredients
      .filter((ing) => {
        const canon = getCanonicalLower(ing);
        return (
          userInciSet.has(canon) &&
          (ing.isKeyActive ||
            ing.type === "BUFFER" ||
            ing.functionalCategory === "UV_FILTER")
        );
      })
      .slice(0, 3)
      .map((i) => i.canonicalName || i.name);

    const gainedBenefits = beneficialIngredients
      .filter((ing) => !userInciSet.has(getCanonicalLower(ing)))
      .slice(0, 3)
      .map((i) => i.canonicalName || i.name);

    comparison = {
      safetyDelta,
      matchDelta,
      avoidedCulprits: avoidedCulprits.slice(0, 4),
      sharedActives,
      gainedBenefits,
    };
  }

  // Hitung Composite Clinical Ranking Score
  const clinicalFit = 0.55 * analysis.safetyScore + 0.45 * analysis.matchScore;

  let upgradeBonus = 0;
  if (contextMode === "UPGRADE_SAFER" && comparison && analysis.safetyScore > 0) {
    if (comparison.safetyDelta > 0) {
      upgradeBonus += Math.min(12, Math.round(comparison.safetyDelta * 0.25));
    }
    if (comparison.avoidedCulprits.length > 0) {
      upgradeBonus += Math.min(8, comparison.avoidedCulprits.length * 4);
    }
  }

  const approvalBonus = skinTechApproval.approved ? 10 : 0;
  const pinBonus = product.isPinKreator && analysis.safetyScore >= 75 ? 4 : 0;
  const similarityComponent = isCrossCategory ? 0 : 0.1 * similarity;

  // Produk dengan safetyScore === 0 (HARD_GATE / Alergi / Retinol Bumil) diturunkan drastis
  const finalRankScore =
    analysis.safetyScore <= 0
      ? 0
      : Number(
          (
            0.65 * clinicalFit +
            upgradeBonus +
            approvalBonus +
            similarityComponent +
            2 * bayesianRating +
            pinBonus
          ).toFixed(2)
        );

  const reasons = buildPersonalizedReasons({
    contextMode: isCrossCategory ? "BEST_FIT" : contextMode,
    skinTechApproved: skinTechApproval.approved,
    badges: chemicalBadges,
    comparison,
    topBeneficialNames,
    matchScore: analysis.matchScore,
    safetyScore: analysis.safetyScore,
    productType: product.tipeProduk,
  });

  return {
    id: product.id,
    namaProduk: product.namaProduk,
    tipeProduk: product.tipeProduk,
    gambarUrl: product.gambarUrl,
    tautanAfiliasi: product.tautanAfiliasi,
    komposisiAsli: product.komposisiAsli,
    fokusProduk: product.fokusProduk,
    isPinKreator: product.isPinKreator,
    masalahKulitPin: product.masalahKulitPin,
    catatanKreator: product.catatanKreator,
    targetSkinTypes: product.targetSkinTypes,
    tagKhusus: product.tagKhusus,
    reviews: product.reviews,
    rating: product.avgRating,
    reviewCount: product.reviewCount,
    bayesianRating,
    similarity,
    matchScore: analysis.matchScore,
    safetyScore: analysis.safetyScore,
    matchLabel: analysis.matchLabel,
    safetyLabel: analysis.safetyLabel,
    finalRankScore,
    isSameAsAnalyzed,
    skinTechApproval,
    chemicalBadges,
    reasons,
    topBeneficialNames,
    comparison,
  };
}

/**
 * Orkestrator Utama Rekomendasi V2:
 * 1. Menentukan mode konteks (`UPGRADE_SAFER` vs `BEST_FIT`)
 * 2. Mengevaluasi seluruh produk dalam kategori sama dengan Mesin V6.2
 * 3. Menyusun `complementaryRoutine` (maks 3 produk lintas kategori berbasis pemicu klinis)
 */
export function buildRecommendationsV2(params: {
  sameTypeProducts: CatalogProductSource[];
  crossCategoryProducts?: CatalogProductSource[];
  ingredientsRaw: string;
  productType: ProductTypeLiteral;
  profile: UserProfile;
  dictionary: IngredientDb[];
  matchIndex: IngredientMatchIndex;
  evidenceBundle: ClinicalEvidenceBundle;
  analyzedContext?: AnalyzedProductContext | null;
}): RecommendationEngineOutput {
  const {
    sameTypeProducts,
    crossCategoryProducts = [],
    ingredientsRaw,
    productType,
    profile,
    dictionary,
    matchIndex,
    evidenceBundle,
    analyzedContext = null,
  } = params;

  const dictByNameLower = new Map<string, IngredientDb>();
  for (const d of dictionary) {
    dictByNameLower.set(normalizeInciToken(d.name), d);
  }

  const userResolved = resolveIngredientsFromText(ingredientsRaw, matchIndex);
  const userInciSet = new Set<string>(
    userResolved.matched.map((m) => normalizeInciToken(m.inciName))
  );

  // Tentukan mode konteks dari hasil analisis user
  const isUpgradeSafer = Boolean(
    analyzedContext &&
      (analyzedContext.hasHardGate ||
        analyzedContext.safetyScore < 75 ||
        analyzedContext.matchScore < 75)
  );
  const contextMode: "UPGRADE_SAFER" | "BEST_FIT" = isUpgradeSafer
    ? "UPGRADE_SAFER"
    : "BEST_FIT";

  const evaluatedItems = sameTypeProducts
    .map((product) =>
      evaluateSingleCatalogProduct({
        product,
        profile,
        dictionary,
        dictByNameLower,
        matchIndex,
        evidenceBundle,
        userInciSet,
        analyzedContext,
        contextMode,
      })
    )
    .sort((a, b) => b.finalRankScore - a.finalRankScore);

  // Banner konteks ringkas ketika mode UPGRADE_SAFER aktif
  let contextBanner: RecommendationEngineOutput["contextBanner"] = null;
  if (contextMode === "UPGRADE_SAFER" && analyzedContext) {
    const culpritsFormatted = analyzedContext.attentionCulprits
      .slice(0, 3)
      .map(formatShortName);
    contextBanner = {
      title: "Alternatif Lebih Aman untuk Profil Kulitmu",
      subtitle:
        culpritsFormatted.length > 0
          ? `Diurutkan memprioritaskan produk bebas ${culpritsFormatted.join(", ")} dengan skor keamanan lebih tinggi.`
          : "Diurutkan memprioritaskan produk dengan skor keamanan dan kecocokan klinis lebih tinggi dari produk yang baru dianalisis.",
      avoidedCulprits: culpritsFormatted,
    };
  }

  // Susun Lengkapi Rutinitasmu (Cross-Category Clinical Pairing — maks 3 produk)
  let complementaryRoutine: ComplementaryRoutineBlock | null = null;
  if (crossCategoryProducts.length > 0) {
    let targetType: ProductTypeLiteral;
    let title: string;
    let triggerReason: string;
    let citationCode: string | undefined;

    if (productType !== "SUNSCREEN" && analyzedContext?.hasPhotoRisk) {
      targetType = "SUNSCREEN";
      title = "Lengkapi dengan Tabir Surya Harian";
      triggerReason =
        "Produk yang dianalisis mengandung AHA/Retinoid fotosensitif — wajib proteksi UV pagi hari.";
      citationCode = "BPOM-25-2025";
    } else if (
      productType !== "MOISTURIZER" &&
      (analyzedContext?.needsSoothingBuffer ||
        (analyzedContext && analyzedContext.safetyScore < 80))
    ) {
      targetType = "MOISTURIZER";
      title = "Lapisi dengan Pelembap Penyangga Barrier";
      triggerReason =
        "Membantu menyeimbangkan bahan aktif kuat dan meminimalkan risiko iritasi/kekeringan.";
      citationCode = "SCHACHNER-2020";
    } else if (productType === "FACEWASH") {
      targetType = "MOISTURIZER";
      title = "Kunci Hidrasi Setelah Cuci Wajah";
      triggerReason =
        "Segera aplikasikan pelembap setelah bilas untuk menekan penguapan air (TEWL).";
      citationCode = "PURNAMAWATI-2017";
    } else if (productType === "MOISTURIZER") {
      targetType = "SUNSCREEN";
      title = "Lengkapi Rutinitas Pagi dengan Sunscreen";
      triggerReason =
        "Proteksi UV spektrum luas adalah fondasi wajib bagi semua fokus perawatan kulit.";
      citationCode = "BPOM-25-2025";
    } else {
      targetType = "FACEWASH";
      title = "Pembersih Lembut Pengangkat Tabir Surya";
      triggerReason =
        "Membersihkan residu sunscreen di malam hari tanpa mengikis lipid skin barrier.";
      citationCode = "ANANTHAPADMANABHAN-2019";
    }

    const candidates = crossCategoryProducts.filter((p) => p.tipeProduk === targetType);
    if (candidates.length > 0) {
      const rankedPairings = candidates
        .map((product) =>
          evaluateSingleCatalogProduct({
            product,
            profile,
            dictionary,
            dictByNameLower,
            matchIndex,
            evidenceBundle,
            userInciSet,
            analyzedContext: null,
            contextMode: "BEST_FIT",
            isCrossCategory: true,
          })
        )
        .filter((item) => item.safetyScore >= 75)
        .sort((a, b) => {
          if (a.skinTechApproval.approved !== b.skinTechApproval.approved) {
            return a.skinTechApproval.approved ? -1 : 1;
          }
          return b.finalRankScore - a.finalRankScore;
        })
        .slice(0, 3);

      if (rankedPairings.length > 0) {
        complementaryRoutine = {
          title,
          triggerReason,
          targetType,
          citationCode,
          items: rankedPairings,
        };
      }
    }
  }

  return {
    contextMode,
    contextBanner,
    items: evaluatedItems,
    complementaryRoutine,
  };
}
