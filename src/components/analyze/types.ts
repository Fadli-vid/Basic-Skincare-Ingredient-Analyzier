// src/components/analyze/types.ts
// Single Source of Truth untuk tipe data hasil analisis Single Analyzer V6.1

import type {
  ActiveProfileSummary,
  AllergenSummary,
  CitationEntry,
  RedFlagReferral,
  RegulatoryAlert,
  UvFilterSummary,
} from "./ClinicalEvidencePanels";

export interface InciPositionSummary {
  totalIngredients: number;
  onePercentLineIndex: number | null;
  onePercentMarkerName: string | null;
  zoneCounts: {
    dominant: number;
    mid: number;
    low: number;
    belowOnePercent: number;
  };
}

export interface IngredientProfileHighlight {
  role: "ATTENTION" | "BENEFICIAL" | "NEUTRAL";
  severity?: "CRITICAL" | "WARNING" | "CAUTION";
  matchesUserFocus: boolean;
  matchedFocusLabels: string[];
  reasons: string[];
  referenceCodes: string[];
  pregnancyBadge?: "SAFE" | "LIMITED" | "AVOID";
  neutralizedByAi?: string;
  priorityScore: number;
}

export interface IngredientDb {
  name: string;
  canonicalName?: string;
  positionIndex?: number;
  inciZone?: "DOMINANT" | "MID" | "LOW" | "BELOW_1_PERCENT";
  positionWeight?: number;
  isLowDosePotent?: boolean;
  isOnePercentMarker?: boolean;
  aliases?: string | null;
  type: string;
  functionalCategory: string;
  benefits: string;
  comedogenicRating: number;
  safeForPregnancy: boolean;
  safeForSensitive: boolean;
  isKeyActive?: boolean;
  strengthLevel?: number;
  profileHighlight?: IngredientProfileHighlight;
}

export interface FlagDetail {
  type: "CRITICAL" | "WARNING" | "SUCCESS" | "INFO";
  message: string;
  pointsDeducted: number;
  culprits?: string[];
  neutralizers?: string[];
  ruleIds?: string[];
  referenceCodes?: string[];
  enforcementTier?: "HARD_GATE" | "SAFETY_WARNING" | "CLINICAL_GUIDANCE";
}

export interface EngineResult {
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
}

export interface AiAnalysis {
  aiUnknownAnalysis: string;
  recommendations: string[];
}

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

export interface AiHybridData {
  overallVerdict?: string;
  rekomendasiAkhir?: string;
  overallSummary?: {
    recommendationStatus:
      | "SANGAT_DIREKOMENDASIKAN"
      | "DIREKOMENDASIKAN"
      | "BOLEH_DICOBA"
      | "KURANG_DISARANKAN"
      | "TIDAK_DIREKOMENDASIKAN";
    suitabilitySummary: string;
    alternativeSkinType: string;
  };
  formulationFocus?: {
    primary: string;
    secondary: string[];
    agreesWithEngine: boolean;
    reasoning: string;
  };
  synergyAnalysis?: {
    pair: string;
    effect: string;
    verdict: "POSITIVE" | "NEUTRAL";
  }[];
  warningsAndAdvice?: {
    clashes: {
      pair: string;
      risk: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      contextualAdvice: string;
    }[];
    generalAdvice?: string[];
  };
  aiUnknownAnalysis?: string;
  adjustmentsSummary?: {
    trigger: string;
    neutralizers: string[];
    restored: number;
    type: string;
    reasoning?: string;
    scientificBasis?: string;
  }[];
  compactInsights?: AiCompactInsights | null;
  modelUsed?: string;
}

export interface FullAnalysisResponse {
  engineResult: EngineResult;
  analysis: AiAnalysis;
  historyId: string;
  aiHybridData?: AiHybridData | null;
}

export interface UserProfileSummary {
  skinType: string;
  age?: number;
  severity: string;
  isPregnantOrNursing: boolean;
  pregnancyStatus?: string;
  hasBarrierCondition?: boolean;
  usingPrescriptionAcneMed?: boolean;
  allergies?: string | null;
  primaryFocus?: string;
}

export interface AnalyzeAgainPayload {
  namaProduk?: string;
  tipeProduk?: string;
  komposisiAsli: string;
}

export type AnalysisSectionKey =
  | "formulation"
  | "clinicalInsights"
  | "highlights"
  | "aiHybrid"
  | "detectedIngredients"
  | "citations"
  | "recommendations";

export type ExpandedSectionsMap = Record<AnalysisSectionKey, boolean>;

export interface ProductReviewItem {
  id?: string;
  rating: number;
  komentar?: string;
  createdAt?: string;
  editCount?: number;
  isDeleted?: boolean;
  user?: {
    name?: string | null;
    image?: string | null;
  };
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

export interface EnrichedRecommendationProduct {
  id: string;
  namaProduk: string;
  tipeProduk: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  gambarUrl: string;
  tautanAfiliasi: string;
  fokusProduk: string;
  isPinKreator: boolean;
  masalahKulitPin: string | null;
  catatanKreator: string | null;
  similarity: number;
  matchScore: number;
  safetyScore: number;
  matchLabel?: string;
  safetyLabel?: string;
  rating: number;
  reviewCount?: number;
  bayesianRating?: number;
  finalRankScore?: number;
  isSameAsAnalyzed?: boolean;
  skinTechApproval?: SkinTechApprovalStatus;
  chemicalBadges?: ChemicalBadges;
  reasons?: string[];
  topBeneficialNames?: string[];
  comparison?: ProductComparisonSummary | null;
  komposisiAsli: string;
  reviews: ProductReviewItem[];
  targetSkinTypes?: string | null;
  tagKhusus?: string | null;
}

export interface ComplementaryRoutineBlock {
  title: string;
  triggerReason: string;
  targetType: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  citationCode?: string;
  items: EnrichedRecommendationProduct[];
}

export interface RecommendationResponse {
  contextMode: "UPGRADE_SAFER" | "BEST_FIT";
  contextBanner: {
    title: string;
    subtitle: string;
    avoidedCulprits: string[];
  } | null;
  items: EnrichedRecommendationProduct[];
  complementaryRoutine: ComplementaryRoutineBlock | null;
}

export interface AnalyzedSummaryForComparison {
  productName: string;
  productType: string;
  matchScore: number;
  safetyScore: number;
}
