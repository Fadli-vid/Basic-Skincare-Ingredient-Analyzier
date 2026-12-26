// src/lib/clinicalEvidence/ruleEvaluator.ts
// Evaluator deterministik 61 Master Resolved Rules (HARD_GATE -> SAFETY_WARNING -> CLINICAL_GUIDANCE)

import type {
  ClinicalEvidenceBundle,
  LoadedClinicalReference,
  LoadedClinicalRule,
} from "./evidenceLoader";
import { normalizeInciToken, RULE_MATCH_TOKEN_MAP } from "./ruleTokenMap";
import type { TokenCandidate, UvFilterSummary } from "./uvFilterCatalog";
import type { AllergenSummary } from "./allergenGroups";

export type PregnancyStatus = "NONE" | "PREGNANT" | "NURSING" | "BOTH";
export type AgeZone = "UNDER_3" | "AGE_3_TO_5" | "AGE_6_TO_11" | "TEEN_12_TO_17" | "ADULT_18_PLUS";

export interface EvaluatorFlag {
  targetAxis: "SAFETY" | "MATCH";
  type: "CRITICAL" | "WARNING" | "SUCCESS" | "INFO";
  message: string;
  pointsDeducted: number;
  culprits?: string[];
  ruleIds: string[];
  referenceCodes: string[];
  enforcementTier: "HARD_GATE" | "SAFETY_WARNING" | "CLINICAL_GUIDANCE";
}

export interface RegulatoryAlert {
  ruleId: string;
  category:
    | "BPOM_BANNED"
    | "BPOM_DRUG_STATUS"
    | "BPOM_RINSE_OFF_VIOLATION"
    | "BPOM_LABEL_REQUIRED"
    | "BPOM_LIMIT_INFO"
    | "AGE_RESTRICTION"
    | "PREGNANCY_LACTATION";
  enforcementTier: "HARD_GATE" | "SAFETY_WARNING" | "CLINICAL_GUIDANCE";
  title: string;
  message: string;
  culprits: string[];
  referenceCodes: string[];
}

export interface RedFlagReferral {
  triggered: boolean;
  level: "NONE" | "RECOMMENDED" | "URGENT";
  reasons: string[];
  ruleIds: string[];
  referenceCodes: string[];
}

export interface CitationEntry {
  code: string;
  title: string;
  authors: string;
  year: number | null;
  journalName: string;
  documentType: string;
  jurisdiction: string;
  evidenceTier: string;
  doiOrUrl: string | null;
  clinicalTakeaway: string;
  limitationNote: string;
}

export interface NormalizedEvaluatorProfile {
  skinType: string;
  baseSkinType: string;
  isSensitive: boolean;
  age: number;
  ageZone: AgeZone;
  pregnancyStatus: PregnancyStatus;
  isPregnant: boolean;
  isNursing: boolean;
  severity: "BIASA" | "SEDANG" | "PARAH";
  primaryFocuses: string[];
  hasBarrierCondition: boolean;
  usingPrescriptionAcneMed: boolean;
}

export interface RuleEvaluationInput {
  profile: NormalizedEvaluatorProfile;
  productName: string;
  productType: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  isWashOff: boolean;
  candidates: TokenCandidate[];
  uvSummary: UvFilterSummary;
  allergenSummary: AllergenSummary;
  evidenceBundle?: ClinicalEvidenceBundle;
}

export interface RuleEvaluationOutput {
  safetyDelta: number;
  matchDelta: number;
  forceSafetyZero: boolean;
  safetyFlags: EvaluatorFlag[];
  matchFlags: EvaluatorFlag[];
  regulatoryAlerts: RegulatoryAlert[];
  redFlagReferral: RedFlagReferral;
  matchedRuleIds: string[];
  citations: CitationEntry[];
  /** Daftar nama bahan sulfat (MR-P1-002) yang terdeteksi untuk mencegah double-penalty di scoringEngine */
  sulfateCulprits: string[];
  /** Daftar nama bahan surfaktan syndet lembut (MR-P1-001) yang terdeteksi */
  mildSyndetCulprits: string[];
}

export function resolveAgeZone(age: number): AgeZone {
  if (age < 3) return "UNDER_3";
  if (age < 6) return "AGE_3_TO_5";
  if (age < 12) return "AGE_6_TO_11";
  if (age < 18) return "TEEN_12_TO_17";
  return "ADULT_18_PLUS";
}

function isSprayOrPowderProduct(productName: string): boolean {
  const lower = productName.toLowerCase();
  return /\b(spray|mist|aerosol|powder|bedak|spritz)\b/i.test(lower);
}

function getTokensForRule(
  ruleId: string,
  bundle?: ClinicalEvidenceBundle
): string[] {
  const dbRule = bundle?.ruleMap[ruleId];
  if (dbRule && dbRule.matchTokens.length > 0) {
    return dbRule.matchTokens.map(normalizeInciToken);
  }
  return (RULE_MATCH_TOKEN_MAP[ruleId] || []).map(normalizeInciToken);
}

function getRuleSources(
  ruleId: string,
  bundle?: ClinicalEvidenceBundle,
  fallbackSources: string[] = []
): string[] {
  const dbRule: LoadedClinicalRule | undefined = bundle?.ruleMap[ruleId];
  if (!dbRule) return fallbackSources;
  const combined = [...dbRule.authoritativeSources, ...dbRule.supportingSources];
  return Array.from(new Set(combined.length > 0 ? combined : fallbackSources));
}

function isRuleActive(ruleId: string, bundle?: ClinicalEvidenceBundle): boolean {
  if (!bundle) return true;
  // Jika bundle dari DB dimuat, pastikan rule tidak dinonaktifkan admin
  const rule = bundle.ruleMap[ruleId];
  if (!rule) return false;
  return rule.isActive;
}

function findMatchingCandidates(
  candidates: TokenCandidate[],
  targetTokens: string[]
): string[] {
  if (targetTokens.length === 0) return [];
  const tokenSet = new Set(targetTokens.map(normalizeInciToken));
  const matched: string[] = [];

  for (const candidate of candidates) {
    const hit = candidate.normalizedTokens.some((tok) => tokenSet.has(tok));
    if (hit && !matched.includes(candidate.displayName)) {
      matched.push(candidate.displayName);
    }
  }
  return matched;
}

function hasAnyToken(candidates: TokenCandidate[], tokens: string[]): string[] {
  return findMatchingCandidates(candidates, tokens);
}

export function evaluateClinicalRules(
  input: RuleEvaluationInput
): RuleEvaluationOutput {
  const {
    profile,
    productName,
    productType,
    isWashOff,
    candidates,
    uvSummary,
    allergenSummary,
    evidenceBundle,
  } = input;

  let safetyDelta = 0;
  let matchDelta = 0;
  let forceSafetyZero = false;

  const safetyFlags: EvaluatorFlag[] = [];
  const matchFlags: EvaluatorFlag[] = [];
  const regulatoryAlerts: RegulatoryAlert[] = [];
  const matchedRuleSet = new Set<string>();
  const citedRefCodes = new Set<string>();

  const redFlagReasons: string[] = [];
  const redFlagRuleIds: string[] = [];
  const redFlagRefCodes = new Set<string>();
  let redFlagLevel: RedFlagReferral["level"] = "NONE";

  const isSprayOrPowder = isSprayOrPowderProduct(productName);
  const isSensitiveOrBarrier = profile.isSensitive || profile.hasBarrierCondition;

  const trackRule = (ruleId: string, fallbackRefs: string[] = []): string[] => {
    matchedRuleSet.add(ruleId);
    const refs = getRuleSources(ruleId, evidenceBundle, fallbackRefs);
    for (const code of refs) citedRefCodes.add(code);
    return refs;
  };

  const addSafetyFlag = (
    flag: Omit<EvaluatorFlag, "targetAxis" | "referenceCodes">,
    fallbackRefs: string[] = []
  ) => {
    const refs = Array.from(
      new Set(flag.ruleIds.flatMap((rid) => trackRule(rid, fallbackRefs)))
    );
    safetyDelta -= flag.pointsDeducted;
    safetyFlags.push({ ...flag, targetAxis: "SAFETY", referenceCodes: refs });
  };

  const addMatchFlag = (
    flag: Omit<EvaluatorFlag, "targetAxis" | "referenceCodes">,
    fallbackRefs: string[] = []
  ) => {
    const refs = Array.from(
      new Set(flag.ruleIds.flatMap((rid) => trackRule(rid, fallbackRefs)))
    );
    matchDelta -= flag.pointsDeducted;
    matchFlags.push({ ...flag, targetAxis: "MATCH", referenceCodes: refs });
  };

  const addRegulatoryAlert = (
    alert: Omit<RegulatoryAlert, "referenceCodes">,
    fallbackRefs: string[] = []
  ) => {
    const refs = trackRule(alert.ruleId, fallbackRefs);
    regulatoryAlerts.push({ ...alert, referenceCodes: refs });
  };

  const addRedFlag = (
    ruleId: string,
    level: "RECOMMENDED" | "URGENT",
    reason: string,
    fallbackRefs: string[]
  ) => {
    if (!isRuleActive(ruleId, evidenceBundle)) return;
    const refs = trackRule(ruleId, fallbackRefs);
    redFlagReasons.push(reason);
    if (!redFlagRuleIds.includes(ruleId)) redFlagRuleIds.push(ruleId);
    for (const r of refs) redFlagRefCodes.add(r);
    if (level === "URGENT" || redFlagLevel === "NONE") {
      redFlagLevel = level;
    }
  };

  // =========================================================================
  // 1. HARD_GATE: LARANGAN MUTLAK KOSMETIK BPOM RI (MR-BAN-002 s.d. MR-BAN-006)
  // =========================================================================
  const hardBanRules: {
    ruleId: string;
    title: string;
    message: string;
    fallbackRefs: string[];
  }[] = [
    {
      ruleId: "MR-BAN-002",
      title: "Bahan Obat Keras / Hormon Terlarang BPOM",
      message:
        "Mengandung bahan obat keras resep atau hormon yang dilarang mutlak dalam kosmetik OTC (Lampiran V PerBPOM 25/2025). Hanya boleh dipakai sebagai obat resmi di bawah pengawasan dokter.",
      fallbackRefs: ["BPOM-25-2025", "EU-1223-2009"],
    },
    {
      ruleId: "MR-BAN-003",
      title: "Pencerah Terlarang / Logam Berat (BPOM)",
      message:
        "Mengandung pencerah terlarang (seperti Hydroquinone/Deoxyarbutin) atau logam berat (Merkuri/Timbal/Arsenik/Kadmium) yang dilarang mutlak pada skincare OTC Indonesia & Eropa.",
      fallbackRefs: ["BPOM-25-2025", "EU-1223-2009", "BATUBARA-2026"],
    },
    {
      ruleId: "MR-BAN-004",
      title: "Bahan Karsinogenik / CMR / Terlarang BPOM",
      message:
        "Mengandung bahan terlarang (seperti Formaldehida bebas, Quaternium-15, Ftalat terlarang, D4, atau CMR) sesuai Lampiran V PerBPOM 25/2025.",
      fallbackRefs: ["BPOM-25-2025", "EU-1223-2009"],
    },
    {
      ruleId: "MR-BAN-005",
      title: "Pewangi Alergenik Berat / Fototoksik Terlarang BPOM",
      message:
        "Mengandung pewangi alergenik keras atau bahan fototoksik yang dilarang total (seperti Lilial/Butylphenyl Methylpropional, Lyral/HICC, Atranol, Benzophenone murni, 3-Benzylidene Camphor).",
      fallbackRefs: ["BPOM-25-2025", "EU-1223-2009", "EU-2023-1545"],
    },
    {
      ruleId: "MR-BAN-006",
      title: "2-Chloroacetamide (Prinsip Kehati-hatian BPOM)",
      message:
        "2-Chloroacetamide ditandai terlarang berdasarkan prinsip kehati-hatian atas konflik Lampiran III vs Lampiran V PerBPOM 25/2025.",
      fallbackRefs: ["BPOM-25-2025"],
    },
  ];

  let hydroquinoneDetected = false;
  for (const ban of hardBanRules) {
    if (!isRuleActive(ban.ruleId, evidenceBundle)) continue;
    const hits = findMatchingCandidates(
      candidates,
      getTokensForRule(ban.ruleId, evidenceBundle)
    );
    if (hits.length > 0) {
      forceSafetyZero = true;
      if (
        ban.ruleId === "MR-BAN-003" &&
        hits.some((h) => h.toLowerCase().includes("hydroquinone"))
      ) {
        hydroquinoneDetected = true;
      }
      addRegulatoryAlert(
        {
          ruleId: ban.ruleId,
          category: "BPOM_BANNED",
          enforcementTier: "HARD_GATE",
          title: ban.title,
          message: ban.message,
          culprits: hits,
        },
        ban.fallbackRefs
      );
      addSafetyFlag(
        {
          type: "CRITICAL",
          message: `Regulasi BPOM RI — ${ban.title}: ${ban.message}`,
          pointsDeducted: 100,
          culprits: hits,
          ruleIds: [ban.ruleId],
          enforcementTier: "HARD_GATE",
        },
        ban.fallbackRefs
      );
    }
  }

  // =========================================================================
  // 2. HARD_GATE: STATUS OBAT / NON-KOSMETIK BPOM RI (DIPISAHKAN DARI RACUN!)
  //    MR-BAN-001 (Azelaic Acid), MR-RX-001 (Benzoyl Peroxide), MR-RX-002 (Adapalene/Rx)
  // =========================================================================
  if (isRuleActive("MR-BAN-001", evidenceBundle)) {
    const azaHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-BAN-001", evidenceBundle)
    );
    if (azaHits.length > 0) {
      const clinRefs = isRuleActive("MR-CLIN-002", evidenceBundle)
        ? ["MR-BAN-001", "MR-CLIN-002"]
        : ["MR-BAN-001"];
      addRegulatoryAlert(
        {
          ruleId: "MR-BAN-001",
          category: "BPOM_DRUG_STATUS",
          enforcementTier: "HARD_GATE",
          title: "Status Obat / Non-Kosmetik BPOM RI (Azelaic Acid)",
          message:
            "Azelaic Acid murni bukan bahan kosmetik OTC (NA) menurut PerBPOM 25/2025, melainkan kategori obat terdaftar. Bahan ini BUKAN racun seperti Merkuri/Hidrokuinon—secara klinis bermanfaat untuk jerawat/PIH dan dinilai aman saat hamil/laktasi bila dipakai sebagai obat di bawah pengawasan dokter.",
          culprits: azaHits,
        },
        ["BPOM-25-2025", "AAD-2024", "REFSUM-2026"]
      );
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Status Obat BPOM RI (Bukan Kosmetik NA): Azelaic Acid dilarang pada sediaan kosmetik OTC di Indonesia dan hanya legal sebagai obat terdaftar. Pastikan produk memiliki izin edar obat BPOM atau berada di bawah pengawasan dokter.",
          pointsDeducted: 25,
          culprits: azaHits,
          ruleIds: clinRefs,
          enforcementTier: "HARD_GATE",
        },
        ["BPOM-25-2025", "AAD-2024"]
      );
    }
  }

  let bpoDetected = false;
  if (isRuleActive("MR-RX-001", evidenceBundle)) {
    const bpoHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-RX-001", evidenceBundle)
    );
    if (bpoHits.length > 0) {
      bpoDetected = true;
      const clinRefs = isRuleActive("MR-CLIN-003", evidenceBundle)
        ? ["MR-RX-001", "MR-CLIN-003"]
        : ["MR-RX-001"];
      addRegulatoryAlert(
        {
          ruleId: "MR-RX-001",
          category: "BPOM_DRUG_STATUS",
          enforcementTier: "HARD_GATE",
          title: "Status Obat Jerawat / Non-Kosmetik BPOM RI (Benzoyl Peroxide)",
          message:
            "Benzoyl Peroxide tidak diizinkan sebagai kosmetik skincare wajah di Indonesia/UE dan hanya legal sebagai produk obat terdaftar. Secara klinis efektif untuk jerawat inflamasi dan dinilai berisiko rendah saat hamil/laktasi bila sesuai petunjuk dokter.",
          culprits: bpoHits,
        },
        ["BPOM-25-2025", "AAD-2024", "BOZZO-2011"]
      );
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Status Obat BPOM RI (Bukan Kosmetik NA): Benzoyl Peroxide hanya legal sebagai sediaan obat jerawat di Indonesia/UE. Gunakan sesuai petunjuk dokter atau kemasan obat resmi dan simpan di suhu ruang.",
          pointsDeducted: 25,
          culprits: bpoHits,
          ruleIds: clinRefs,
          enforcementTier: "HARD_GATE",
        },
        ["BPOM-25-2025", "AAD-2024"]
      );
    }
  }

  let rxAcneDrugDetected = false;
  if (isRuleActive("MR-RX-002", evidenceBundle)) {
    const rxHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-RX-002", evidenceBundle)
    );
    if (rxHits.length > 0) {
      rxAcneDrugDetected = true;
      addRegulatoryAlert(
        {
          ruleId: "MR-RX-002",
          category: "BPOM_DRUG_STATUS",
          enforcementTier: "HARD_GATE",
          title: "Bahan Obat Jerawat Resep Dokter",
          message:
            "Bahan ini termasuk kategori obat jerawat resep (di luar cakupan kosmetik OTC BPOM). Wajib digunakan berdasarkan resep dan pemantauan dokter.",
          culprits: rxHits,
        },
        ["AAD-2024", "BPOM-25-2025"]
      );
      addSafetyFlag(
        {
          type: "CRITICAL",
          message:
            "Kategori Obat Resep (Non-Kosmetik): Mengandung agen terapi jerawat resep dokter yang berada di luar kategori kosmetik OTC harian. Gunakan hanya atas rekomendasi dokter.",
          pointsDeducted: 35,
          culprits: rxHits,
          ruleIds: ["MR-RX-002"],
          enforcementTier: "HARD_GATE",
        },
        ["AAD-2024", "BPOM-25-2025"]
      );
    }
  }

  // =========================================================================
  // 3. HARD_GATE: KHUSUS SEDIAAN BILAS (RINSE-OFF ONLY: MR-RINSE-001, MR-RINSE-002)
  // =========================================================================
  if (isRuleActive("MR-RINSE-001", evidenceBundle)) {
    const mciHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-RINSE-001", evidenceBundle)
    );
    if (mciHits.length > 0) {
      if (!isWashOff) {
        addRegulatoryAlert(
          {
            ruleId: "MR-RINSE-001",
            category: "BPOM_RINSE_OFF_VIOLATION",
            enforcementTier: "HARD_GATE",
            title: "Pelanggaran Sediaan Leave-On: MCI/MI Dilarang di Produk Tanpa Bilas",
            message:
              "Methylchloroisothiazolinone/Methylisothiazolinone (MCI/MI) dilarang mutlak pada pelembap/sunscreen (leave-on) menurut PerBPOM 25/2025 dan hanya boleh pada produk bilas ≤15 ppm.",
            culprits: mciHits,
          },
          ["BPOM-25-2025", "UTER-ESSCA-2026"]
        );
        addSafetyFlag(
          {
            type: "CRITICAL",
            message:
              "Larangan Leave-On (BPOM RI): Pengawet MCI/MI dilarang mutlak pada produk tanpa bilas (Moisturizer/Sunscreen) karena memicu alergi kontak tinggi (5,52%, ESSCA 2026).",
            pointsDeducted: 60,
            culprits: mciHits,
            ruleIds: ["MR-RINSE-001", "MR-ALG-004"],
            enforcementTier: "HARD_GATE",
          },
          ["BPOM-25-2025", "UTER-ESSCA-2026"]
        );
      } else {
        addSafetyFlag(
          {
            type: isSensitiveOrBarrier ? "WARNING" : "INFO",
            message:
              "Pengawet Khusus Bilas (MCI/MI): Legal hanya pada Facewash ≤15 ppm (BPOM 25/2025), namun memiliki prevalensi alergi kontak tinggi (5,52%, ESSCA 2026). Bilas hingga benar-benar bersih.",
            pointsDeducted: isSensitiveOrBarrier ? 10 : 0,
            culprits: mciHits,
            ruleIds: ["MR-RINSE-001", "MR-ALG-004"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["BPOM-25-2025", "UTER-ESSCA-2026"]
        );
      }
    }
  }

  if (isRuleActive("MR-RINSE-002", evidenceBundle)) {
    const rinseOtherHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-RINSE-002", evidenceBundle)
    );
    if (rinseOtherHits.length > 0 && !isWashOff) {
      addRegulatoryAlert(
        {
          ruleId: "MR-RINSE-002",
          category: "BPOM_RINSE_OFF_VIOLATION",
          enforcementTier: "HARD_GATE",
          title: "Bahan Khusus Sediaan Bilas Terdeteksi pada Leave-On",
          message:
            "Bahan ini hanya diizinkan pada sediaan bilas (Facewash) dan dilarang pada produk tanpa bilas (Moisturizer/Sunscreen) menurut PerBPOM 25/2025.",
          culprits: rinseOtherHits,
        },
        ["BPOM-25-2025"]
      );
      addSafetyFlag(
        {
          type: "CRITICAL",
          message:
            "Larangan Leave-On (BPOM RI): Bahan khusus sediaan bilas tidak boleh dipakai pada produk tanpa bilas.",
          pointsDeducted: 50,
          culprits: rinseOtherHits,
          ruleIds: ["MR-RINSE-002"],
          enforcementTier: "HARD_GATE",
        },
        ["BPOM-25-2025"]
      );
    }
  }

  // =========================================================================
  // 4. HARD_GATE & SAFETY_WARNING: STRATIFIKASI 4 ZONA USIA (MR-AGE-001..004)
  // =========================================================================
  if (profile.age < 3 && isRuleActive("MR-AGE-001", evidenceBundle)) {
    const age3Hits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-AGE-001", evidenceBundle)
    );
    if (age3Hits.length > 0) {
      forceSafetyZero = true;
      addRegulatoryAlert(
        {
          ruleId: "MR-AGE-001",
          category: "AGE_RESTRICTION",
          enforcementTier: "HARD_GATE",
          title: "Dilarang untuk Usia < 3 Tahun (BPOM RI)",
          message:
            "Bahan ini dilarang mutlak pada sediaan anak di bawah 3 tahun menurut PerBPOM 25/2025.",
          culprits: age3Hits,
        },
        ["BPOM-25-2025", "SCCS-NOG-12-2023"]
      );
      addSafetyFlag(
        {
          type: "CRITICAL",
          message:
            "Larangan Usia <3 Tahun (BPOM RI): Tidak boleh digunakan pada anak di bawah 3 tahun.",
          pointsDeducted: 100,
          culprits: age3Hits,
          ruleIds: ["MR-AGE-001"],
          enforcementTier: "HARD_GATE",
        },
        ["BPOM-25-2025"]
      );
    }
  }

  if (profile.age < 6 && isRuleActive("MR-AGE-002", evidenceBundle)) {
    const age6Hits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-AGE-002", evidenceBundle)
    );
    if (age6Hits.length > 0) {
      forceSafetyZero = true;
      addRegulatoryAlert(
        {
          ruleId: "MR-AGE-002",
          category: "AGE_RESTRICTION",
          enforcementTier: "HARD_GATE",
          title: "Methyl Salicylate Dilarang untuk Usia < 6 Tahun",
          message:
            "Methyl Salicylate dilarang pada kosmetik untuk anak di bawah 6 tahun (EU 2023/1545).",
          culprits: age6Hits,
        },
        ["EU-2023-1545", "BPOM-25-2025"]
      );
      addSafetyFlag(
        {
          type: "CRITICAL",
          message:
            "Larangan Usia <6 Tahun: Methyl Salicylate tidak boleh digunakan pada anak di bawah 6 tahun.",
          pointsDeducted: 100,
          culprits: age6Hits,
          ruleIds: ["MR-AGE-002"],
          enforcementTier: "HARD_GATE",
        },
        ["EU-2023-1545"]
      );
    }
  }

  if (profile.age < 18 && isRuleActive("MR-AGE-003", evidenceBundle)) {
    const easHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-AGE-003", evidenceBundle)
    );
    if (easHits.length > 0) {
      const penalty = profile.age < 12 ? 25 : 10;
      addRegulatoryAlert(
        {
          ruleId: "MR-AGE-003",
          category: "AGE_RESTRICTION",
          enforcementTier: "SAFETY_WARNING",
          title: "Daftar Prioritas Endokrin SCCS (List A EAS) pada Usia <18 Tahun",
          message:
            "Mengandung bahan dalam SCCS List A (Endocrine Active Substances) yang memerlukan kehati-hatian lebih tinggi pada anak dan remaja. Pertimbangkan alternatif tanpa bahan List A.",
          culprits: easHits,
        },
        ["SCCS-NOG-12-2023"]
      );
      addSafetyFlag(
        {
          type: "WARNING",
          message: `Kehati-hatian Usia ${profile.age} Tahun (SCCS List A EAS): Bahan ini masuk daftar pemantauan aktivitas endokrin SCCS. Untuk usia muda, pertimbangkan alternatif yang lebih netral (mis. filter UV mineral).`,
          pointsDeducted: penalty,
          culprits: easHits,
          ruleIds: ["MR-AGE-003"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["SCCS-NOG-12-2023"]
      );
    }
  }

  if (profile.age < 18 && isRuleActive("MR-AGE-004", evidenceBundle)) {
    const teenActiveHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-AGE-004", evidenceBundle)
    );
    if (teenActiveHits.length > 0) {
      if (profile.age < 12) {
        addSafetyFlag(
          {
            type: "CRITICAL",
            message:
              "Batas Usia Praremaja (<12 Tahun): Eksfolian kuat atau bahan aktif anti-aging (AHA/BHA/Retinoid/Vitamin C dosis tinggi) tidak dianjurkan untuk kulit anak. Cukup pembersih lembut pH 4,5–6, pelembap ceramide, dan sunscreen.",
            pointsDeducted: 30,
            culprits: teenActiveHits,
            ruleIds: ["MR-AGE-004"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["AAD-2024", "GOFF-2025-PED-COSM-P1", "HALES-2025"]
        );
      } else {
        // 12-17 tahun: izinkan BHA/mild acne active jika memang berjerawat, tapi peringatkan retinoid/anti-aging/stacking
        const hasRetinoidOrAntiAging = teenActiveHits.some((name) =>
          /retinol|retinal|retinyl|glycolic|ascorbic/i.test(name)
        );
        if (hasRetinoidOrAntiAging || teenActiveHits.length >= 2) {
          addSafetyFlag(
            {
              type: "WARNING",
              message:
                "Panduan Kulit Remaja (12–17 Tahun): Hindari tumpukan aktif anti-aging atau eksfolian kuat yang tidak perlu karena berisiko merusak skin barrier remaja (Pediatrics 2025 / AAD 2024). Fokuskan pada basic skincare + 1 aktif tertarget bila berjerawat.",
              pointsDeducted: 15,
              culprits: teenActiveHits,
              ruleIds: ["MR-AGE-004"],
              enforcementTier: "SAFETY_WARNING",
            },
            ["HALES-2025", "AAD-2024"]
          );
        }
      }
    }
  }

  // =========================================================================
  // 5. HARD_GATE & SAFETY_WARNING: PEMISAHAN HAMIL VS MENYUSUI (MR-PREG-001..003, MR-LACT-001)
  // =========================================================================
  if (profile.isPregnant) {
    if (isRuleActive("MR-PREG-001", evidenceBundle)) {
      const pregRetinoidHits = findMatchingCandidates(
        candidates,
        getTokensForRule("MR-PREG-001", evidenceBundle)
      );
      if (pregRetinoidHits.length > 0) {
        addRegulatoryAlert(
          {
            ruleId: "MR-PREG-001",
            category: "PREGNANCY_LACTATION",
            enforcementTier: "HARD_GATE",
            title: "Hindari Retinoid Topikal Saat Hamil",
            message:
              "Seluruh turunan retinoid topikal dihindari selama kehamilan sebagai prinsip kehati-hatian klinis (AAD 2024). Catatan menenangkan: bila paparan tidak sengaja sudah terjadi, studi epidemiologi besar (Refsum 2026) tidak menemukan lonjakan risiko malformasi mayor—hentikan pemakaian dan konsultasikan ke dokter kandungan.",
            culprits: pregRetinoidHits,
          },
          ["AAD-2024", "BOZZO-2011", "REFSUM-2026"]
        );
        addSafetyFlag(
          {
            type: "CRITICAL",
            message:
              "Keamanan Kehamilan (Retinoid Topikal): Hindari seluruh turunan retinoid selama kehamilan sesuai prinsip kehati-hatian klinis (AAD 2024).",
            pointsDeducted: 100,
            culprits: pregRetinoidHits,
            ruleIds: ["MR-PREG-001"],
            enforcementTier: "HARD_GATE",
          },
          ["AAD-2024", "REFSUM-2026"]
        );
      }
    }

    if (isRuleActive("MR-PREG-002", evidenceBundle)) {
      const pregAvoidHits = findMatchingCandidates(
        candidates,
        getTokensForRule("MR-PREG-002", evidenceBundle)
      );
      if (pregAvoidHits.length > 0) {
        const hasSevere = pregAvoidHits.some((name) =>
          /hydroquinone|dapsone|clascoterone|phthalate/i.test(name)
        );
        const penalty = hasSevere ? 100 : 45;
        addRegulatoryAlert(
          {
            ruleId: "MR-PREG-002",
            category: "PREGNANCY_LACTATION",
            enforcementTier: "HARD_GATE",
            title: "Bahan Dihindari Selama Kehamilan",
            message:
              "Mengandung bahan dengan absorpsi sistemik tinggi atau data keamanan janin belum memadai (seperti Hydroquinone, Kojic Acid, Arnica, Camphor/Menthol dosis tinggi, Dapsone, Clascoterone).",
            culprits: pregAvoidHits,
          },
          ["BOZZO-2011", "AAD-2024", "SCCS-NOG-12-2023"]
        );
        addSafetyFlag(
          {
            type: "CRITICAL",
            message:
              "Keamanan Kehamilan: Sebaiknya hindari bahan ini selama kehamilan karena profil absorpsi sistemik/endokrin atau keterbatasan data keamanan janin.",
            pointsDeducted: penalty,
            culprits: pregAvoidHits,
            ruleIds: ["MR-PREG-002"],
            enforcementTier: "HARD_GATE",
          },
          ["BOZZO-2011", "AAD-2024"]
        );
      }
    }

    if (isRuleActive("MR-PREG-003", evidenceBundle)) {
      const pregSaHits = findMatchingCandidates(
        candidates,
        getTokensForRule("MR-PREG-003", evidenceBundle)
      );
      if (pregSaHits.length > 0) {
        const penalty = isWashOff ? 5 : 15;
        addRegulatoryAlert(
          {
            ruleId: "MR-PREG-003",
            category: "PREGNANCY_LACTATION",
            enforcementTier: "SAFETY_WARNING",
            title: "Kehati-hatian Salicylic Acid Saat Hamil",
            message:
              "Hindari pemakaian Salicylic Acid pada area tubuh luas, kadar >2%, atau teknik oklusi saat hamil. Pemakaian lokal wajah ≤2% jangka pendek (atau produk bilas) umumnya dinilai berisiko rendah.",
            culprits: pregSaHits,
          },
          ["BOZZO-2011", "AAD-2024", "BPOM-25-2025"]
        );
        addSafetyFlag(
          {
            type: "WARNING",
            message:
              "Kehati-hatian Kehamilan (Salicylic Acid): Hindari pemakaian pada area luas, kadar >2%, atau teknik oklusi. Pemakaian lokal wajah ≤2% jangka pendek dinilai berisiko rendah.",
            pointsDeducted: penalty,
            culprits: pregSaHits,
            ruleIds: ["MR-PREG-003"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["BOZZO-2011", "AAD-2024"]
        );
      }
    }
  }

  if (profile.isNursing && isRuleActive("MR-LACT-001", evidenceBundle)) {
    const lactHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-LACT-001", evidenceBundle)
    );
    if (lactHits.length > 0) {
      const hasAvoidLact = lactHits.some((name) =>
        /dapsone|minocycline|clascoterone/i.test(name)
      );
      // Jika sedang Hamil & Menyusui (BOTH), retinoid sudah kena MR-PREG-001 (-100), jangan double-penalize berat
      const penalty = hasAvoidLact
        ? 50
        : profile.isPregnant
          ? 0
          : isWashOff
            ? 5
            : 15;
      addRegulatoryAlert(
        {
          ruleId: "MR-LACT-001",
          category: "PREGNANCY_LACTATION",
          enforcementTier: "SAFETY_WARNING",
          title: "Panduan Keamanan Menyusui (Laktasi)",
          message:
            hasAvoidLact
              ? "Dapsone, Minocycline topikal, dan Clascoterone sebaiknya dihindari selama menyusui. Jangan aplikasikan bahan aktif di area dada/payudara."
              : "Retinoid topikal/AHA/BHA pada area wajah terbatas umumnya berisiko sistemik rendah saat laktasi (Hale L3/LactMed), namun WAJIB hindari aplikasi di area payudara/dada agar tidak kontak atau tertelan bayi.",
          culprits: lactHits,
        },
        ["AAD-2024", "BOZZO-2011"]
      );
      if (penalty > 0 || !profile.isPregnant) {
        addSafetyFlag(
          {
            type: hasAvoidLact ? "CRITICAL" : "WARNING",
            message: hasAvoidLact
              ? "Keamanan Menyusui: Hindari Dapsone/Minocycline/Clascoterone saat menyusui dan konsultasikan ke dokter."
              : "Panduan Menyusui (Laktasi): Boleh dipertimbangkan hati-hati pada area wajah terbatas, namun hindari aplikasi di area dada/payudara serta cuci tangan setelah pemakaian agar tidak mengenai bayi.",
            pointsDeducted: penalty,
            culprits: lactHits,
            ruleIds: ["MR-LACT-001"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["AAD-2024", "BOZZO-2011"]
        );
      }
    }
  }

  // =========================================================================
  // 6. HARD_GATE: BATAS KADAR & LABEL WAJIB BPOM (MR-LIM-001..006, MR-LAB-001..003, MR-WARN-001)
  // =========================================================================
  const ahaHits = findMatchingCandidates(
    candidates,
    getTokensForRule("MR-LIM-001", evidenceBundle)
  );
  if (ahaHits.length > 0) {
    if (isRuleActive("MR-LIM-001", evidenceBundle)) {
      addRegulatoryAlert(
        {
          ruleId: "MR-LIM-001",
          category: "BPOM_LIMIT_INFO",
          enforcementTier: "HARD_GATE",
          title: "Batas Legal AHA Kosmetik OTC RI (≤10%, pH ≥3,5)",
          message:
            "PerBPOM 25/2025 membatasi Glycolic/Lactic Acid untuk aplikasi mandiri OTC maksimal 10% dengan pH sediaan jadi ≥3,5 (kadar >10% wajib diaplikasikan dokter/SpKK).",
          culprits: ahaHits,
        },
        ["BPOM-25-2025"]
      );
      if (isRuleActive("MR-RX-003", evidenceBundle)) {
        trackRule("MR-RX-003", ["BPOM-25-2025"]);
      }
    }

    if (
      isRuleActive("MR-LAB-001", evidenceBundle) &&
      uvSummary.totalDetected === 0
    ) {
      addRegulatoryAlert(
        {
          ruleId: "MR-LAB-001",
          category: "BPOM_LABEL_REQUIRED",
          enforcementTier: "HARD_GATE",
          title: "Wajib Peringatan Sunburn Alert (AHA)",
          message:
            "Produk mengandung AHA tanpa tabir surya dapat meningkatkan sensitivitas kulit terhadap sinar matahari. Wajib gunakan sunscreen SPF ≥30 selama pemakaian dan hingga 1 minggu sesudahnya.",
          culprits: ahaHits,
        },
        ["BPOM-25-2025"]
      );
      addSafetyFlag(
        {
          type: "INFO",
          message:
            "Peringatan Fotosensitivitas AHA (BPOM 25/2025): Wajib pakai sunscreen setiap pagi selama penggunaan AHA dan 1 minggu sesudahnya untuk mencegah sunburn dan hiperpigmentasi.",
          pointsDeducted: 0,
          culprits: ahaHits,
          ruleIds: ["MR-LAB-001"],
          enforcementTier: "HARD_GATE",
        },
        ["BPOM-25-2025"]
      );
    }

    if (isSensitiveOrBarrier && isRuleActive("MR-WARN-001", evidenceBundle)) {
      const penalty = isWashOff ? 5 : 15;
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Ambang Sensitif AHA (Konservatif UE): Meskipun legal hingga 10% di RI, kadar Glycolic Acid >4% (pH <3,8) atau Lactic Acid >2,5% berisiko memicu iritasi & PIH pada kulit sensitif/eksim/rosacea. Mulai perlahan atau pilih PHA/Mandelic Acid.",
          pointsDeducted: penalty,
          culprits: ahaHits,
          ruleIds: ["MR-WARN-001", "MR-CLIN-004"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["SCCS-NOG-12-2023", "BPOM-25-2025"]
      );
    }
  }

  const bhaHits = findMatchingCandidates(
    candidates,
    getTokensForRule("MR-LIM-002", evidenceBundle)
  );
  if (bhaHits.length > 0 && isRuleActive("MR-LIM-002", evidenceBundle)) {
    addRegulatoryAlert(
      {
        ruleId: "MR-LIM-002",
        category: "BPOM_LIMIT_INFO",
        enforcementTier: "HARD_GATE",
        title: "Batas Legal Salicylic Acid BPOM RI (≤2,0% Wajah)",
        message:
          "PerBPOM 25/2025 membatasi Salicylic Acid maksimal 2,0% untuk sediaan wajah (≤0,5% untuk area badan luas/mata/pengawet) dan melarang penggunaannya pada sediaan yang berpotensi terhirup paru.",
        culprits: bhaHits,
      },
      ["BPOM-25-2025"]
    );
  }

  const txaHits = findMatchingCandidates(
    candidates,
    getTokensForRule("MR-LIM-003", evidenceBundle)
  );
  if (txaHits.length > 0 && isRuleActive("MR-LIM-003", evidenceBundle)) {
    addRegulatoryAlert(
      {
        ruleId: "MR-LIM-003",
        category: "BPOM_LIMIT_INFO",
        enforcementTier: "HARD_GATE",
        title: "Batas Legal Tranexamic Acid BPOM RI (≤3,0%)",
        message:
          "Kadar Tranexamic Acid dalam kosmetik Indonesia dibatasi maksimal 3,0% sesuai PerBPOM 25/2025.",
        culprits: txaHits,
      },
      ["BPOM-25-2025"]
    );
  }

  const formRelHits = findMatchingCandidates(
    candidates,
    getTokensForRule("MR-LAB-002", evidenceBundle)
  );
  if (formRelHits.length > 0 && isRuleActive("MR-LAB-002", evidenceBundle)) {
    addRegulatoryAlert(
      {
        ruleId: "MR-LAB-002",
        category: "BPOM_LABEL_REQUIRED",
        enforcementTier: "HARD_GATE",
        title: "Pengawet Pelepas Formaldehida (Formaldehyde Releaser)",
        message:
          "Wajib mencantumkan label 'Mengandung Formaldehyde' bila kadar formaldehida bebas >0,05% (BPOM 25/2025). Prevalensi alergi kontak formaldehida mencapai 2,05% (ESSCA 2026).",
        culprits: formRelHits,
      },
      ["BPOM-25-2025", "UTER-ESSCA-2026"]
    );
    if (isSensitiveOrBarrier) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Pengawet Pelepas Formaldehida: Berisiko memicu dermatitis kontak alergi pada kulit sensitif/eksim (ESSCA 2026).",
          pointsDeducted: isWashOff ? 5 : 15,
          culprits: formRelHits,
          ruleIds: ["MR-LAB-002", "MR-ALG-004"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["BPOM-25-2025", "UTER-ESSCA-2026"]
      );
    }
  }

  // =========================================================================
  // 7. UV FILTER RULES (MR-LAB-003, MR-UV-001..005, MR-CLIN-005)
  // =========================================================================
  if (productType === "SUNSCREEN" && isRuleActive("MR-LAB-003", evidenceBundle)) {
    addRegulatoryAlert(
      {
        ruleId: "MR-LAB-003",
        category: "BPOM_LABEL_REQUIRED",
        enforcementTier: "HARD_GATE",
        title: uvSummary.hasOxybenzone
          ? "Peringatan Wajib Sunscreen + Label 'Mengandung Benzophenone-3'"
          : "Peringatan Wajib Sediaan Tabir Surya (BPOM RI)",
        message: uvSummary.hasOxybenzone
          ? "Wajib mencantumkan peringatan 'Jangan terlalu lama terpapar sinar matahari, meskipun menggunakan Kosmetik tabir surya' serta label khusus 'Mengandung Benzophenone-3' bila kadar >0,5%."
          : "Jangan terlalu lama terpapar sinar matahari meskipun menggunakan tabir surya; re-aplikasi tiap 2–3 jam untuk perlindungan optimal.",
        culprits: uvSummary.hasOxybenzone ? ["Benzophenone-3"] : [],
      },
      ["BPOM-25-2025"]
    );
  }

  if (uvSummary.totalDetected > 0) {
    if (
      uvSummary.mineralFilters.length > 0 &&
      isRuleActive("MR-UV-001", evidenceBundle)
    ) {
      trackRule("MR-UV-001", ["BPOM-25-2025", "SCCS-NOG-12-2023"]);
      if (
        (isSensitiveOrBarrier || profile.isPregnant || profile.age < 12) &&
        uvSummary.profileType === "MINERAL_ONLY"
      ) {
        addSafetyFlag(
          {
            type: "SUCCESS",
            message:
              "Filter UV Mineral (Anorganik): Kombinasi Zinc Oxide/Titanium Dioxide merupakan pilihan paling ramah untuk kulit sensitif, eksim/rosacea, ibu hamil, dan anak.",
            pointsDeducted: 0,
            culprits: uvSummary.mineralFilters.map((f) => f.matchedName),
            ruleIds: ["MR-UV-001"],
            enforcementTier: "CLINICAL_GUIDANCE",
          },
          ["BPOM-25-2025", "SCCS-NOG-12-2023"]
        );
      }
    }

    if (uvSummary.hasOxybenzone && isRuleActive("MR-UV-002", evidenceBundle)) {
      const highRiskProfile =
        isSensitiveOrBarrier || profile.isPregnant || profile.age < 18;
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Filter UV Kimia Lama (Benzophenone-3 / Oxybenzone): Terdaftar resmi BPOM (≤6% wajah non-spray), namun memiliki tingkat absorpsi plasma tertinggi (Matta JAMA 2020) dan masuk List A EAS SCCS.",
          pointsDeducted: highRiskProfile ? 15 : 5,
          culprits: ["Benzophenone-3"],
          ruleIds: ["MR-UV-002"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["BPOM-25-2025", "MATTA-2020", "SCCS-NOG-12-2023"]
      );
    }

    if (
      uvSummary.legacyChemicalFilters.length > 0 &&
      isRuleActive("MR-UV-003", evidenceBundle)
    ) {
      trackRule("MR-UV-003", ["BPOM-25-2025", "MATTA-2020"]);
      if (
        (isSensitiveOrBarrier || profile.isPregnant) &&
        !uvSummary.hasOxybenzone
      ) {
        addSafetyFlag(
          {
            type: "INFO",
            message:
              "Filter UV Kimia Generasi Lama: Legal BPOM, namun filter kimia lama (seperti Octinoxate/Homosalate/Octocrylene/Avobenzone) lebih berisiko menimbulkan rasa perih di mata/kulit sensitif dibanding filter mineral atau kimia modern.",
            pointsDeducted: 0,
            culprits: uvSummary.legacyChemicalFilters.map((f) => f.matchedName),
            ruleIds: ["MR-UV-003"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["BPOM-25-2025", "MATTA-2020"]
        );
      }
    }

    if (
      uvSummary.modernChemicalFilters.length > 0 &&
      isRuleActive("MR-UV-004", evidenceBundle)
    ) {
      trackRule("MR-UV-004", ["BPOM-25-2025"]);
    }

    if (
      isSprayOrPowder &&
      uvSummary.inhalationRiskFilters.length > 0 &&
      isRuleActive("MR-UV-005", evidenceBundle)
    ) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Risiko Inhalasi Sediaan Semprot/Bedak (SCCS/BPOM): Produk mengandung filter UV yang dilarang terhirup paru dalam format spray/powder. Jangan semprot langsung ke wajah—semprotkan ke telapak tangan dulu lalu ratakan.",
          pointsDeducted: 20,
          culprits: uvSummary.inhalationRiskFilters,
          ruleIds: ["MR-UV-005", "MR-UV-001"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["SCCS-NOG-12-2023", "BPOM-25-2025"]
      );
    }

    if (
      productType === "SUNSCREEN" &&
      !uvSummary.isBroadSpectrum &&
      isRuleActive("MR-CLIN-005", evidenceBundle)
    ) {
      addMatchFlag(
        {
          type: "WARNING",
          message:
            "Spektrum UV Belum Lengkap: Hanya terdeteksi filter " +
            (uvSummary.hasUvaCoverage ? "UVA" : "UVB") +
            " tanpa pasangan lengkap UVA+UVB (Broad-Spectrum). Untuk mencegah flek/PIH dan penuaan dini, pilih sunscreen spektrum luas.",
          pointsDeducted: 10,
          ruleIds: ["MR-CLIN-005"],
          enforcementTier: "CLINICAL_GUIDANCE",
        },
        ["BPOM-25-2025"]
      );
    } else if (
      productType === "SUNSCREEN" &&
      isRuleActive("MR-CLIN-005", evidenceBundle)
    ) {
      trackRule("MR-CLIN-005", ["BPOM-25-2025"]);
    }
  }

  // =========================================================================
  // 8. SAFETY_WARNING: ALERGEN KONTAK & FOTOTOKSIK (MR-ALG-001..007)
  // =========================================================================
  if (
    allergenSummary.fragranceAllergens.length > 0 &&
    isRuleActive("MR-ALG-001", evidenceBundle)
  ) {
    if (isSensitiveOrBarrier) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Grup Alergen Pewangi (EU 2023/1545 / ESSCA 2026): Pewangi memiliki prevalensi alergi kontak tertinggi (~13,8%). Sebaiknya hindari pada kulit sensitif atau riwayat eksim/rosacea.",
          pointsDeducted: isWashOff ? 5 : 15,
          culprits: allergenSummary.fragranceAllergens,
          ruleIds: ["MR-ALG-001"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["EU-2023-1545", "UTER-ESSCA-2026"]
      );
    } else {
      addSafetyFlag(
        {
          type: "INFO",
          message:
            "Mengandung Pewangi / Alergen Pewangi Terdeklarasi (EU 2023/1545): Umumnya dapat ditoleransi kulit non-sensitif, namun lakukan patch test jika pernah mengalami iritasi parfum.",
          pointsDeducted: 0,
          culprits: allergenSummary.fragranceAllergens,
          ruleIds: ["MR-ALG-001"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["EU-2023-1545", "UTER-ESSCA-2026"]
      );
    }
  }

  if (
    allergenSummary.essentialOilAllergens.length > 0 &&
    isRuleActive("MR-ALG-002", evidenceBundle)
  ) {
    if (isSensitiveOrBarrier) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Minyak Esensial Alergenik (EU 2023/1545): Minyak atsiri alami setara risikonya dengan pewangi sintetis sebagai pemicu alergi kontak pada kulit sensitif/eksim/rosacea.",
          pointsDeducted: isWashOff ? 5 : 15,
          culprits: allergenSummary.essentialOilAllergens,
          ruleIds: ["MR-ALG-002"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["EU-2023-1545", "UTER-ESSCA-2026"]
      );
    } else {
      trackRule("MR-ALG-002", ["EU-2023-1545"]);
    }
  }

  if (
    allergenSummary.botanicalAllergens.length > 0 &&
    isRuleActive("MR-ALG-003", evidenceBundle)
  ) {
    if (isSensitiveOrBarrier) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Alergen Botani / Propolis (ESSCA 2026): Propolis (5,47%) dan ekstrak botani tertentu berisiko memicu reaksi kontak pada kulit sensitif atau alergi pewangi.",
          pointsDeducted: isWashOff ? 3 : 10,
          culprits: allergenSummary.botanicalAllergens,
          ruleIds: ["MR-ALG-003"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["UTER-ESSCA-2026"]
      );
    } else {
      trackRule("MR-ALG-003", ["UTER-ESSCA-2026"]);
    }
  }

  if (
    allergenSummary.parabensDetected.length > 0 &&
    isRuleActive("MR-ALG-004", evidenceBundle)
  ) {
    trackRule("MR-ALG-004", ["UTER-ESSCA-2026", "BPOM-25-2025"]);
  }

  if (
    allergenSummary.secondaryAllergens.length > 0 &&
    isRuleActive("MR-ALG-006", evidenceBundle)
  ) {
    if (profile.hasBarrierCondition) {
      addSafetyFlag(
        {
          type: "INFO",
          message:
            "Alergen Kontak Sekunder Terdeteksi: Bahan seperti Lanolin, Propylene Glycol, Decyl Glucoside, atau Snail Mucin umumnya aman tetapi perlu patch test pada riwayat eksim/alergi spesifik.",
          pointsDeducted: 0,
          culprits: allergenSummary.secondaryAllergens,
          ruleIds: ["MR-ALG-006", "MR-ALG-005"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["UTER-ESSCA-2026", "CIR-APG-2011"]
      );
    } else {
      trackRule("MR-ALG-006", ["UTER-ESSCA-2026"]);
    }
  }

  if (isRuleActive("MR-ALG-007", evidenceBundle)) {
    const photoHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-ALG-007", evidenceBundle)
    );
    if (photoHits.length > 0 && !isWashOff) {
      const penalty = productType === "SUNSCREEN" ? 25 : 10;
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Risiko Fototoksik (BPOM 25/2025): Mengandung esens botani fototoksik (seperti Tagetes/Citrus bergamot non-bebas furokumarin) yang berisiko memicu iritasi saat terpapar sinar UV.",
          pointsDeducted: penalty,
          culprits: photoHits,
          ruleIds: ["MR-ALG-007"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["BPOM-25-2025"]
      );
    }
  }

  // =========================================================================
  // 9. SURFAKTAN & INTERAKSI BAHAN (MR-P1-001..003, MR-INT-001..004)
  // =========================================================================
  const sulfateCulprits: string[] = [];
  const mildSyndetCulprits: string[] = [];

  if (isRuleActive("MR-P1-002", evidenceBundle)) {
    const harshSulfateHits = findMatchingCandidates(
      candidates,
      getTokensForRule("MR-P1-002", evidenceBundle)
    );
    if (harshSulfateHits.length > 0) {
      sulfateCulprits.push(...harshSulfateHits);

      const slsAlsHits = findMatchingCandidates(candidates, [
        "sodium lauryl sulfate",
        "ammonium lauryl sulfate",
      ]);
      const hasStrictSls = slsAlsHits.length > 0;

      if (!isWashOff) {
        addSafetyFlag(
          {
            type: "WARNING",
            message:
              "Surfaktan Anionik Sulfat pada Produk Leave-On: SLS/ALS/SLES berisiko tinggi merusak lipid skin barrier jika menempel tanpa dibilas (batas iritasi CIR ≤1%).",
            pointsDeducted: 20,
            culprits: harshSulfateHits,
            ruleIds: ["MR-P1-002"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["CIR-SLS-ALERT-1983", "CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      } else if (isSensitiveOrBarrier) {
        const penalty = hasStrictSls ? 15 : 10;
        addSafetyFlag(
          {
            type: "WARNING",
            message: hasStrictSls
              ? "Surfaktan Sulfat Kuat (SLS/ALS) di Pembersih: SLS/ALS berpotensi tinggi mengganggu lipid stratum korneum dan memicu kemerahan pada kulit sensitif/eksim. Pilih pembersih syndet lembut (Isethionate/APG/Betaine) ber-pH 4,5–6."
              : "Surfaktan Sulfat (SLES/ALES) di Pembersih: Meski lebih lembut dari SLS, sulfat tetap dapat terasa mengeringkan pada kulit sensitif/eksim. Pertimbangkan pembersih syndet lembut bebas sulfat.",
            pointsDeducted: penalty,
            culprits: harshSulfateHits,
            ruleIds: ["MR-P1-002", "MR-P1-001"],
            enforcementTier: "SAFETY_WARNING",
          },
          hasStrictSls
            ? ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
            : ["CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      } else if (profile.baseSkinType === "kering") {
        const penalty = hasStrictSls ? 8 : 5;
        addSafetyFlag(
          {
            type: "WARNING",
            message: hasStrictSls
              ? "Surfaktan SLS/ALS pada Kulit Kering: Daya bersih sangat kuat yang dapat mengikis lipid alami dan memicu rasa ketarik. Pilih pembersih syndet lembut dan segera aplikasikan pelembap setelah bilas."
              : "Surfaktan SLES/ALES pada Kulit Kering: Efektif membersihkan, namun dapat terasa sedikit mengeringkan bagi kulit kering. Pastikan segera melapisi pelembap setelah mencuci wajah.",
            pointsDeducted: penalty,
            culprits: harshSulfateHits,
            ruleIds: ["MR-P1-002", "MR-P1-001"],
            enforcementTier: "SAFETY_WARNING",
          },
          hasStrictSls
            ? ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
            : ["CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      } else if (hasStrictSls) {
        // Berminyak / Kombinasi / Normal (non-sensitif) + SLS/ALS wash-off: efektif untuk sebum berat, tetap diberi catatan ringan
        addSafetyFlag(
          {
            type: "WARNING",
            message:
              "Surfaktan SLS/ALS (Daya Bersih Kuat): Efektif mengangkat sebum berat pada kulit tidak sensitif, namun tetap berpotensi mengeringkan bila dipakai terlalu sering. Pantau rasa ketarik setelah bilas.",
            pointsDeducted: 5,
            culprits: slsAlsHits,
            ruleIds: ["MR-P1-002"],
            enforcementTier: "SAFETY_WARNING",
          },
          ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
        );
      } else {
        // Berminyak / Kombinasi / Normal (non-sensitif) + SLES/ALES wash-off: pembersih sebum efektif & terkalibrasi CIR 2010
        addSafetyFlag(
          {
            type: "INFO",
            message:
              "Surfaktan SLES/ALES di Pembersih Bilas: Efektif membersihkan minyak dan kotoran pada kulit tidak sensitif saat dibilas cepat tanpa meninggalkan residu (CIR 2010).",
            pointsDeducted: 0,
            culprits: harshSulfateHits,
            ruleIds: ["MR-P1-002"],
            enforcementTier: "CLINICAL_GUIDANCE",
          },
          ["CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      }
    }
  }

  // MR-P1-001: Apresiasi positif pembersih Syndet lembut bebas sulfat & non-sabun basa (Ananthapadmanabhan 2019)
  if (isWashOff && isRuleActive("MR-P1-001", evidenceBundle)) {
    const syndetTokens = Array.from(
      new Set([
        ...getTokensForRule("MR-P1-001", evidenceBundle),
        "peg-6 caprylic/capric glycerides",
        "sodium methyl cocoyl taurate",
        "sodium lauroyl methyl isethionate",
        "sodium cocoamphoacetate",
        "lauramidopropyl betaine",
        "potassium myristoyl glutamate",
      ])
    );
    const syndetHits = findMatchingCandidates(candidates, syndetTokens);
    if (syndetHits.length > 0) {
      mildSyndetCulprits.push(...syndetHits);
    }

    // Cek apakah basis pembersih adalah sabun basa tersaponifikasi (KOH/NaOH + asam lemak rantai pendek/panjang)
    const hasAlkaliBase =
      hasAnyToken(candidates, ["potassium hydroxide", "sodium hydroxide"])
        .length > 0;
    const hasSoapFattyAcid =
      hasAnyToken(candidates, [
        "lauric acid",
        "myristic acid",
        "palmitic acid",
        "stearic acid",
      ]).length > 0;
    const isAlkalineSoapBase = hasAlkaliBase && hasSoapFattyAcid;

    if (
      syndetHits.length > 0 &&
      sulfateCulprits.length === 0 &&
      !isAlkalineSoapBase
    ) {
      const priorityForUser =
        isSensitiveOrBarrier || profile.baseSkinType === "kering";
      addSafetyFlag(
        {
          type: "SUCCESS",
          message: priorityForUser
            ? "Pembersih Syndet Lembut Bebas Sulfat (Ananthapadmanabhan 2019): Menggunakan surfaktan lembut ramah pH kulit yang membantu menjaga keutuhan lipid skin barrier — sangat ideal untuk profil kulit kering/sensitif/rentan."
            : "Pembersih Syndet Lembut Bebas Sulfat: Membersihkan kotoran dan sebum secara terukur tanpa mengikis lipid alami stratum korneum.",
          pointsDeducted: 0,
          culprits: syndetHits.slice(0, 5),
          ruleIds: ["MR-P1-001"],
          enforcementTier: "CLINICAL_GUIDANCE",
        },
        ["ANANTHAPADMANABHAN-2019", "PURNAMAWATI-2017"]
      );
    }
  }

  // Interaksi obat jerawat resep (MR-INT-001 & MR-INT-002)
  const retinoidHits = hasAnyToken(candidates, [
    "retinol",
    "retinal",
    "retinaldehyde",
    "retinyl palmitate",
    "retinyl propionate",
    "retinyl acetate",
    "hydroxypinacolone retinoate",
    "adapalene",
    "tretinoin",
    "tazarotene",
  ]);
  const alcoholDenatHits = hasAnyToken(candidates, [
    "alcohol denat",
    "alcohol denat.",
    "sd alcohol 40",
    "sd alcohol 40-b",
    "ethanol",
    "isopropyl alcohol",
  ]);

  if (
    profile.usingPrescriptionAcneMed &&
    (bpoDetected || rxAcneDrugDetected) &&
    isRuleActive("MR-INT-001", evidenceBundle)
  ) {
    addSafetyFlag(
      {
        type: "WARNING",
        message:
          "Interaksi Obat Jerawat Resep (AAD 2024): Benzoyl Peroxide dapat mengoksidasi/menonaktifkan Tretinoin konvensional atau bereaksi warna dengan Dapsone. Pisahkan jadwal pemakaian (pagi vs malam) sesuai arahan dokter.",
        pointsDeducted: 20,
        culprits: [...(bpoDetected ? ["Benzoyl Peroxide"] : [])],
        ruleIds: ["MR-INT-001"],
        enforcementTier: "SAFETY_WARNING",
      },
      ["AAD-2024"]
    );
  }

  if (isRuleActive("MR-INT-002", evidenceBundle)) {
    const irritatingClassesCount =
      (ahaHits.length > 0 ? 1 : 0) +
      (bhaHits.length > 0 ? 1 : 0) +
      (retinoidHits.length > 0 ? 1 : 0) +
      (bpoDetected ? 1 : 0) +
      (alcoholDenatHits.length > 0 ? 1 : 0);

    const stackingCulprits = Array.from(
      new Set([...ahaHits, ...bhaHits, ...retinoidHits, ...alcoholDenatHits])
    );

    if (profile.usingPrescriptionAcneMed && irritatingClassesCount >= 1) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Risiko Over-Exfoliation dengan Obat Resep (AAD 2024): Anda sedang memakai obat jerawat resep dokter. Menggabungkannya dengan eksfolian/retinoid/alkohol pengering dalam produk ini meningkatkan risiko iritasi parah dan kerusakan barrier.",
          pointsDeducted: isWashOff ? 10 : 20,
          culprits: stackingCulprits,
          ruleIds: ["MR-INT-002"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["AAD-2024", "IFSI-2017"]
      );
    } else if (isSensitiveOrBarrier && irritatingClassesCount >= 2) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Tumpukan Aktif Iritatif (Active Stacking): Formulasi menggabungkan beberapa kelas bahan aktif/pelarut kuat sekaligus, berisiko memicu eritema, barrier rusak, dan PIH pada kulit sensitif/eksim.",
          pointsDeducted: isWashOff ? 5 : 15,
          culprits: stackingCulprits,
          ruleIds: ["MR-INT-002"],
          enforcementTier: "SAFETY_WARNING",
        },
        ["AAD-2024", "IFSI-2017"]
      );
    }
  }

  if (
    isSensitiveOrBarrier &&
    !isWashOff &&
    isRuleActive("MR-INT-003", evidenceBundle)
  ) {
    const vitCHits = hasAnyToken(candidates, ["ascorbic acid", "l-ascorbic acid"]);
    if (vitCHits.length > 0) {
      addSafetyFlag(
        {
          type: "INFO",
          message:
            "Catatan Vitamin C Murni (L-Ascorbic Acid): Pada kadar tinggi (≥10%, pH rendah), L-Ascorbic Acid dapat terasa menyengat pada kulit sensitif/eksim. Gunakan bertahap atau pilih turunan Vitamin C lebih lembut.",
          pointsDeducted: profile.hasBarrierCondition ? 5 : 0,
          culprits: vitCHits,
          ruleIds: ["MR-INT-003"],
          enforcementTier: "CLINICAL_GUIDANCE",
        },
        ["IFSI-2017"]
      );
    }
  }

  if (!isWashOff && isRuleActive("MR-INT-004", evidenceBundle)) {
    const oliveHits = hasAnyToken(candidates, [
      "olea europaea fruit oil",
      "olive oil",
    ]);
    if (oliveHits.length > 0 && (profile.hasBarrierCondition || profile.age < 3)) {
      addSafetyFlag(
        {
          type: "WARNING",
          message:
            "Olive Oil pada Barrier Rentan: Bukti klinis menunjukkan minyak zaitun dapat mengganggu integritas stratum korneum pada kulit eksim/barrier rusak dibanding minyak kaya linoleat (seperti Sunflower Seed Oil).",
          pointsDeducted: 10,
          culprits: oliveHits,
          ruleIds: ["MR-INT-004"],
          enforcementTier: "CLINICAL_GUIDANCE",
        },
        ["PURNAMAWATI-2017"]
      );
    }
  }

  // =========================================================================
  // 10. CLINICAL_GUIDANCE & SINERGI POSITIF (MR-SYN-001, MR-CLIN-004, MR-CLIN-007, MR-MIN-001)
  // =========================================================================
  if (!isWashOff && isRuleActive("MR-SYN-001", evidenceBundle)) {
    const barrierHelpers = hasAnyToken(candidates, [
      "ceramide np",
      "ceramide ap",
      "ceramide eop",
      "ceramide ns",
      "ceramides",
      "cholesterol",
      "panthenol",
      "niacinamide",
      "squalane",
      "madecassoside",
      "centella asiatica extract",
    ]);
    if (
      barrierHelpers.length >= 2 &&
      (isSensitiveOrBarrier || profile.usingPrescriptionAcneMed)
    ) {
      addSafetyFlag(
        {
          type: "SUCCESS",
          message:
            "Sinergi Penyangga Barrier Terverifikasi: Mengandung kombinasi lipid/penenang barrier (seperti Ceramide, Panthenol, Niacinamide, atau Squalane) yang membantu menekan iritasi dan menjaga kelembapan.",
          pointsDeducted: 0,
          culprits: barrierHelpers.slice(0, 5),
          ruleIds: ["MR-SYN-001"],
          enforcementTier: "CLINICAL_GUIDANCE",
        },
        ["SCHACHNER-2020", "PURNAMAWATI-2017", "AAD-2024"]
      );
    }
  }

  if (
    !isWashOff &&
    isRuleActive("MR-CLIN-007", evidenceBundle) &&
    txaHits.length > 0 &&
    hasAnyToken(candidates, ["niacinamide"]).length > 0
  ) {
    addMatchFlag(
      {
        type: "SUCCESS",
        message:
          "Sinergi Pencerah Lembut Non-HQ: Kombinasi Tranexamic Acid (≤3%) + Niacinamide terbukti efektif untuk noda hitam/PIH dengan tolerabilitas jauh lebih lembut daripada Hydroquinone (studi klinis 2026).",
        pointsDeducted: 0,
        culprits: [...txaHits, "Niacinamide"],
        ruleIds: ["MR-CLIN-007"],
        enforcementTier: "CLINICAL_GUIDANCE",
      },
      ["BATUBARA-2026", "BPOM-25-2025"]
    );
  }

  if (isRuleActive("MR-MIN-001", evidenceBundle)) {
    trackRule("MR-MIN-001", ["EU-1223-2009", "SCCS-NOG-12-2023"]);
  }

  // =========================================================================
  // 11. RED-FLAG RUJUKAN MEDIS SpKK (NON-PENALIZING: MR-RED-001..003)
  // =========================================================================
  if (profile.hasBarrierCondition) {
    addRedFlag(
      "MR-RED-001",
      "RECOMMENDED",
      "Riwayat Eksim / Dermatitis Atopik / Rosacea: Evaluasi keamanan kosmetik OTC hanya berlaku untuk kulit utuh (intact skin, SCCS NoG 12th Rev). Jika kulit sedang flare akut, basah, perih hebat, atau luka terbuka, hentikan kosmetik dan periksakan ke dokter SpKK.",
      ["SCCS-NOG-12-2023"]
    );
  }

  if (
    profile.severity === "PARAH" ||
    (profile.isPregnant && profile.severity !== "BIASA")
  ) {
    addRedFlag(
      "MR-RED-002",
      profile.severity === "PARAH" ? "URGENT" : "RECOMMENDED",
      profile.severity === "PARAH"
        ? "Jerawat Parah / Meradang (AAD 2024): Kosmetik OTC saja biasanya tidak cukup untuk mencegah jaringan parut (bopeng) pada jerawat meradang berat/nodulokistik. Sangat disarankan berkonsultasi ke dokter spesialis kulit (SpKK)."
        : "Jerawat Aktif Saat Kehamilan (AAD 2024): Pemilihan terapi jerawat yang aman bagi janin sebaiknya dipandu langsung oleh dokter SpKK atau dokter kandungan.",
      ["AAD-2024"]
    );
  }

  if (hydroquinoneDetected || (profile.hasBarrierCondition && ahaHits.length > 0)) {
    addRedFlag(
      "MR-RED-003",
      hydroquinoneDetected ? "URGENT" : "RECOMMENDED",
      hydroquinoneDetected
        ? "Paparan Hydroquinone Tanpa Pengawasan Medis: Berisiko tinggi memicu iritasi berat (ADR 18,18%) dan okronosis eksogen; wajib hentikan dan evaluasi ke dokter SpKK."
        : "AHA pada Riwayat Rosacea / Eksim: Eksfoliasi asam berisiko memperburuk eritema atau dilatasi kapiler; konsultasikan ke dokter SpKK sebelum pemakaian rutin.",
      ["BATUBARA-2026", "BPOM-25-2025"]
    );
  }

  // Kumpulkan objek sitasi unik dari ClinicalEvidenceBundle
  const citations: CitationEntry[] = [];
  if (evidenceBundle) {
    for (const code of citedRefCodes) {
      const ref: LoadedClinicalReference | undefined =
        evidenceBundle.referenceMap[code];
      if (!ref) continue;
      citations.push({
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
    }
  }

  return {
    safetyDelta,
    matchDelta,
    forceSafetyZero,
    safetyFlags,
    matchFlags,
    regulatoryAlerts,
    redFlagReferral: {
      triggered: redFlagReasons.length > 0,
      level: redFlagLevel,
      reasons: redFlagReasons,
      ruleIds: redFlagRuleIds,
      referenceCodes: Array.from(redFlagRefCodes),
    },
    matchedRuleIds: Array.from(matchedRuleSet),
    citations,
    sulfateCulprits: Array.from(new Set(sulfateCulprits)),
    mildSyndetCulprits: Array.from(new Set(mildSyndetCulprits)),
  };
}
