// src/lib/clinicalEvidence/ingredientClassifier.ts
// Single Source of Truth klasifikasi Sorotan Bahan (⚠️ Perlu Perhatian vs 🌱 Unggulan & Penenang)
// Berbasis 10 parameter profil kulit, 61 Master Rules (30 jurnal/regulasi), & Posisi INCI V6.1.
// Menjamin 0% duplikasi antar kolom dan alasan klinis yang ringkas & tersitasi.

import { splitAliases } from "@/lib/splitAliases";
import { normalizeInciToken, RULE_MATCH_TOKEN_MAP } from "./ruleTokenMap";
import type { AllergenSummary } from "./allergenGroups";
import type { UvFilterSummary } from "./uvFilterCatalog";
import type {
  NormalizedEvaluatorProfile,
  RuleEvaluationOutput,
} from "./ruleEvaluator";
import type { InciZone } from "./inciPositionModel";

export interface IngredientProfileHighlight {
  role: "ATTENTION" | "BENEFICIAL" | "NEUTRAL";
  severity?: "CRITICAL" | "WARNING" | "CAUTION";
  matchesUserFocus: boolean;
  matchedFocusLabels: string[];
  /** Alasan klinis ringkas spesifik profil (diurutkan dari terpenting) */
  reasons: string[];
  /** Kode sitasi ilmiah terpasang yang mendukung klasifikasi */
  referenceCodes: string[];
  /** Override indikator status Bumil di kartu bahan (mis. Salicylic Acid <=2% wajah -> LIMITED) */
  pregnancyBadge?: "SAFE" | "LIMITED" | "AVOID";
  /** Catatan netralisasi jika AI-Hybrid menetralkan penalti bahan ini */
  neutralizedByAi?: string;
  /** Skor prioritas klinis untuk pengurutan kartu */
  priorityScore: number;
}

export interface ClassifiableIngredient {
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
  targetFocus: string | null;
  isKeyActive: boolean;
  strengthLevel: number;
  blacklistedSkinTypes: string | null;
  blacklistReason: string | null;
}

export interface ClassifyIngredientsInput {
  detectedIngredients: ClassifiableIngredient[];
  profile: NormalizedEvaluatorProfile;
  productType: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  isWashOff: boolean;
  ruleEval: RuleEvaluationOutput;
  uvFilterSummary: UvFilterSummary;
  allergenSummary: AllergenSummary;
  allergyCulprits: string[];
  normalizeFocusName: (raw: string) => string;
}

// Token set resmi berbasis RULE_MATCH_TOKEN_MAP (Single Source of Truth)
const MILD_SYNDET_SET = new Set(
  [
    ...(RULE_MATCH_TOKEN_MAP["MR-P1-001"] || []),
    "peg-6 caprylic/capric glycerides",
    "sodium methyl cocoyl taurate",
    "sodium lauroyl methyl isethionate",
    "sodium cocoamphoacetate",
    "lauramidopropyl betaine",
    "potassium myristoyl glutamate",
  ].map(normalizeInciToken)
);

const HARSH_SLS_ALS_SET = new Set([
  "sodium lauryl sulfate",
  "ammonium lauryl sulfate",
]);

const ETHOXYLATED_SLES_SET = new Set([
  "sodium laureth sulfate",
  "ammonium laureth sulfate",
]);

const BARRIER_SYNERGY_SET = new Set(
  [
    ...(RULE_MATCH_TOKEN_MAP["MR-SYN-001"] || []),
    "ceramide ns",
    "ceramide eos",
    "ceramide as",
    "ceramides",
    "madecassoside",
    "asiaticoside",
    "centella asiatica extract",
    "allantoin",
    "bisabolol",
    "ectoin",
    "oat beta-glucan",
    "beta-glucan",
    "glycerophosphoinositol choline",
  ].map(normalizeInciToken)
);

const OLIVE_OIL_SET = new Set(["olea europaea fruit oil", "olive oil"]);

function getIngredientTokenSet(ing: ClassifiableIngredient): Set<string> {
  const tokens = new Set<string>();
  const add = (val?: string | null) => {
    if (!val) return;
    const norm = normalizeInciToken(val);
    if (norm) tokens.add(norm);
  };
  add(ing.canonicalName);
  add(ing.name);
  if (ing.aliases) {
    for (const al of splitAliases(ing.aliases)) {
      add(al);
    }
  }
  return tokens;
}

function hasSetOverlap(tokens: Set<string>, targetSet: Set<string>): boolean {
  for (const tok of tokens) {
    if (targetSet.has(tok)) return true;
  }
  return false;
}

export function classifyDetectedIngredientsForProfile(
  input: ClassifyIngredientsInput
): Map<string, IngredientProfileHighlight> {
  const {
    detectedIngredients,
    profile,
    productType,
    isWashOff,
    ruleEval,
    uvFilterSummary,
    allergenSummary,
    allergyCulprits,
    normalizeFocusName,
  } = input;

  const isSensitiveOrBarrier = profile.isSensitive || profile.hasBarrierCondition;
  const isOilyOrAcneProne =
    profile.baseSkinType === "berminyak" ||
    profile.baseSkinType === "kombinasi" ||
    profile.severity !== "BIASA";

  // Indeks cepat nama culprit dari ruleEval & summaries (case-insensitive)
  const allergySet = new Set(allergyCulprits.map((c) => c.toLowerCase()));

  const alertsByCulprit = new Map<
    string,
    Array<(typeof ruleEval.regulatoryAlerts)[number]>
  >();
  for (const alert of ruleEval.regulatoryAlerts) {
    for (const culprit of alert.culprits) {
      const key = culprit.toLowerCase();
      const list = alertsByCulprit.get(key) || [];
      list.push(alert);
      alertsByCulprit.set(key, list);
    }
  }

  const safetyFlagsByCulprit = new Map<
    string,
    Array<(typeof ruleEval.safetyFlags)[number]>
  >();
  for (const flag of ruleEval.safetyFlags) {
    if (!flag.culprits) continue;
    for (const culprit of flag.culprits) {
      const key = culprit.toLowerCase();
      const list = safetyFlagsByCulprit.get(key) || [];
      list.push(flag);
      safetyFlagsByCulprit.set(key, list);
    }
  }

  const mineralUvSet = new Set(
    uvFilterSummary.mineralFilters.map((f) => f.matchedName.toLowerCase())
  );
  const modernUvSet = new Set(
    uvFilterSummary.modernChemicalFilters.map((f) => f.matchedName.toLowerCase())
  );
  const legacyUvSet = new Set(
    uvFilterSummary.legacyChemicalFilters.map((f) => f.matchedName.toLowerCase())
  );

  const highRiskAllergenDisplaySet = new Set(
    [
      ...allergenSummary.fragranceAllergens,
      ...allergenSummary.essentialOilAllergens,
      ...allergenSummary.highRiskPreservatives,
      ...allergenSummary.botanicalAllergens,
    ].map((c) => c.toLowerCase())
  );

  const hasTxaAndNiacinamide =
    ruleEval.matchedRuleIds.includes("MR-CLIN-007");

  const resultMap = new Map<string, IngredientProfileHighlight>();

  for (const ing of detectedIngredients) {
    const keyLower = ing.name.toLowerCase();
    const ingTokens = getIngredientTokenSet(ing);
    const zone: InciZone = ing.inciZone || "DOMINANT";
    const isDomOrMid = zone === "DOMINANT" || zone === "MID";
    const isLowDosePotent = Boolean(ing.isLowDosePotent);

    // 1. Evaluasi keselarasan fokus user
    const matchedFocusLabels: string[] = [];
    if (ing.targetFocus && profile.primaryFocuses.length > 0) {
      for (const rawFocus of ing.targetFocus.split(",")) {
        const normalized = normalizeFocusName(rawFocus);
        if (
          normalized &&
          profile.primaryFocuses.includes(normalized) &&
          !matchedFocusLabels.includes(normalized)
        ) {
          matchedFocusLabels.push(normalized);
        }
      }
    }
    const matchesUserFocus = matchedFocusLabels.length > 0;

    // 2. Evaluasi status badge kehamilan yang selaras 30 jurnal (MR-PREG-001..003)
    const ingAlerts = alertsByCulprit.get(keyLower) || [];
    const ingSafetyFlags = safetyFlagsByCulprit.get(keyLower) || [];
    const isSalicylicAcid = ingTokens.has("salicylic acid");

    let pregnancyBadge: "SAFE" | "LIMITED" | "AVOID" = ing.safeForPregnancy
      ? "SAFE"
      : "AVOID";
    if (
      ingAlerts.some(
        (a) => a.ruleId === "MR-PREG-001" || a.ruleId === "MR-PREG-002"
      )
    ) {
      pregnancyBadge = "AVOID";
    } else if (isSalicylicAcid) {
      // BOZZO-2011, AAD-2024, BPOM-25-2025: BHA <=2% area wajah terbatas dinilai risiko rendah, hindari area luas/oklusi
      pregnancyBadge = "LIMITED";
    }

    // 3. Evaluasi pemicu ATTENTION (Prioritas Klinis Kiri — diurutkan otomatis berdasar priority!)
    const attentionEntries: Array<{ priority: number; reason: string }> = [];
    const attentionRefOrder: Array<{ priority: number; code: string }> = [];
    let severityRank = 0; // 3 = CRITICAL, 2 = WARNING, 1 = CAUTION
    let attentionPriority = 0;

    const addAttention = (
      sev: "CRITICAL" | "WARNING" | "CAUTION",
      priority: number,
      reason: string,
      refs: string[] = []
    ) => {
      const rank = sev === "CRITICAL" ? 3 : sev === "WARNING" ? 2 : 1;
      if (rank > severityRank) severityRank = rank;
      if (priority > attentionPriority) attentionPriority = priority;
      if (!attentionEntries.some((e) => e.reason === reason)) {
        attentionEntries.push({ priority, reason });
      }
      for (const code of refs) {
        if (!attentionRefOrder.some((r) => r.code === code)) {
          attentionRefOrder.push({ priority, code });
        }
      }
    };

    // 3A. HARD_GATE: BPOM Banned / TOXIC
    const bpomBannedAlert = ingAlerts.find((a) => a.category === "BPOM_BANNED");
    if (bpomBannedAlert || ing.type === "TOXIC") {
      addAttention(
        "CRITICAL",
        1000,
        "Terlarang kosmetik BPOM RI (Lampiran V)",
        bpomBannedAlert?.referenceCodes || ["BPOM-25-2025"]
      );
    }

    // 3B. HARD_GATE: Alergi Mutlak User
    if (allergySet.has(keyLower)) {
      addAttention("CRITICAL", 960, "Pemicu alergi tercatat di profilmu", [
        "EU-2023-1545",
        "UTER-ESSCA-2026",
      ]);
    }

    // 3C. HARD_GATE: Status Obat Non-Kosmetik RI (Azelaic, BPO, Adapalene)
    const drugAlert = ingAlerts.find((a) => a.category === "BPOM_DRUG_STATUS");
    if (drugAlert) {
      addAttention(
        "CRITICAL",
        910,
        "Status obat BPOM RI — perlu pengawasan dokter",
        drugAlert.referenceCodes
      );
    }

    // 3D. HARD_GATE: Pelanggaran Khusus Bilas (MCI/MI, Zinc Pyrithione di Leave-On)
    const rinseAlert = ingAlerts.find(
      (a) => a.category === "BPOM_RINSE_OFF_VIOLATION"
    );
    if (rinseAlert) {
      addAttention(
        "CRITICAL",
        890,
        "Dilarang pada leave-on (khusus produk bilas)",
        rinseAlert.referenceCodes
      );
    }

    // 3E. Kehamilan & Menyusui (HANYA jika profil Hamil / Menyusui)
    const pregAvoidAlert = ingAlerts.find(
      (a) => a.ruleId === "MR-PREG-001" || a.ruleId === "MR-PREG-002"
    );
    const pregSaAlert = ingAlerts.find((a) => a.ruleId === "MR-PREG-003");
    const lactAlert = ingAlerts.find((a) => a.ruleId === "MR-LACT-001");

    if (profile.isPregnant) {
      if (pregAvoidAlert || !ing.safeForPregnancy) {
        addAttention(
          "CRITICAL",
          870,
          "Hindari selama kehamilan",
          pregAvoidAlert?.referenceCodes || ["REFSUM-2026", "AAD-2024"]
        );
      } else if (pregSaAlert) {
        addAttention(
          "WARNING",
          650,
          isWashOff
            ? "Hamil: BHA bilas ≤2% wajah relatif rendah risiko"
            : "Hamil: batasi BHA ≤2% wajah, hindari area luas",
          pregSaAlert.referenceCodes
        );
      }
    } else if (profile.isNursing) {
      if (lactAlert || !ing.safeForPregnancy) {
        const isAvoidLact = /dapsone|minocycline|clascoterone/i.test(ing.name);
        addAttention(
          isAvoidLact ? "CRITICAL" : "WARNING",
          isAvoidLact ? 840 : 620,
          isAvoidLact
            ? "Hindari selama menyusui (konsultasi dokter)"
            : "Menyusui: hindari area dada/payudara",
          lactAlert?.referenceCodes || ["AAD-2024", "BOZZO-2011"]
        );
      }
    }

    // 3F. Stratifikasi Usia (<3, <6, <18 tahun)
    const ageAlert = ingAlerts.find((a) => a.category === "AGE_RESTRICTION");
    if (ageAlert) {
      addAttention(
        ageAlert.enforcementTier === "HARD_GATE" ? "CRITICAL" : "WARNING",
        ageAlert.enforcementTier === "HARD_GATE" ? 850 : 610,
        profile.age < 3
          ? "Dilarang untuk usia <3 tahun"
          : profile.age < 6
            ? "Tidak dianjurkan usia <6 tahun"
            : "Aktif kuat untuk usia <18 tahun",
        ageAlert.referenceCodes
      );
    }

    const isSlsOrAls = hasSetOverlap(ingTokens, HARSH_SLS_ALS_SET);
    const isSlesOrAles = hasSetOverlap(ingTokens, ETHOXYLATED_SLES_SET);
    const isSulfate = isSlsOrAls || isSlesOrAles;

    // 3G. Blacklist Tipe Kulit User (mempertimbangkan zona INCI; sulfat ditangani spesifik di 3I)
    if (
      ing.type !== "TOXIC" &&
      !isSulfate &&
      ing.blacklistedSkinTypes &&
      ing.blacklistedSkinTypes.toLowerCase().includes(profile.baseSkinType)
    ) {
      const isStrongZone = isDomOrMid || isLowDosePotent;
      addAttention(
        isStrongZone && !isWashOff ? "CRITICAL" : "WARNING",
        isStrongZone ? (isWashOff ? 580 : 740) : 510,
        `Kurang sesuai untuk kulit ${profile.baseSkinType}${isWashOff ? " (produk bilas)" : ""}`,
        ["IFSI-2017"]
      );
    }

    // 3H. Interaksi Obat Jerawat Resep (MR-INT-001 / MR-INT-002)
    const rxStackFlag = ingSafetyFlags.find(
      (f) =>
        f.ruleIds.includes("MR-INT-001") ||
        (profile.usingPrescriptionAcneMed && f.ruleIds.includes("MR-INT-002"))
    );
    if (rxStackFlag) {
      addAttention(
        "WARNING",
        710,
        rxStackFlag.ruleIds.includes("MR-INT-001")
          ? "Interaksi dengan obat jerawat resep — pisahkan jadwal"
          : "Risiko over-exfoliation bersama obat jerawat resep",
        rxStackFlag.referenceCodes
      );
    }

    // 3I. Surfaktan Sulfat (MR-P1-002 — dibedakan tegas: Leave-On vs Wash-Off & Profil Kulit!)
    if (isSulfate) {
      if (!isWashOff) {
        addAttention(
          "WARNING",
          690,
          "Surfaktan sulfat pada leave-on — risiko kikis barrier",
          ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
        );
      } else if (isSensitiveOrBarrier || profile.baseSkinType === "kering") {
        addAttention(
          "WARNING",
          640,
          isSlsOrAls
            ? `Surfaktan SLS/ALS kuat — berisiko mengeringkan kulit ${
                isSensitiveOrBarrier ? "sensitif/barrier" : "kering"
              }`
            : `Surfaktan SLES/ALES — bisa mengeringkan kulit ${
                isSensitiveOrBarrier ? "sensitif/barrier" : "kering"
              }`,
          isSlsOrAls
            ? ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
            : ["CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      } else if (isSlsOrAls) {
        addAttention(
          "WARNING",
          480,
          "Pembersih sebum kuat (SLS/ALS) — bilas bersih & lembapkan",
          ["CIR-SLS-ALERT-1983", "ANANTHAPADMANABHAN-2019"]
        );
      } else {
        // SLES/ALES di produk bilas untuk kulit berminyak/kombinasi/normal non-sensitif:
        // Efektif membersihkan sebum (CIR-SLES-2010), cukup catatan adaptasi ringan
        addAttention(
          "CAUTION",
          310,
          "Pembersih sebum efektif (bilas) — imbangi pelembap",
          ["CIR-SLES-2010", "ANANTHAPADMANABHAN-2019"]
        );
      }
    }

    // 3J. Alergen Kontak EU 2023/1545 & ESSCA 2026 (khusus Sensitif / Eksim — kebal posisi 1%!)
    if (isSensitiveOrBarrier && ing.type !== "TOXIC") {
      if (highRiskAllergenDisplaySet.has(keyLower)) {
        addAttention(
          "WARNING",
          660,
          "Alergen kontak — waspada reaksi kulit sensitif/eksim",
          ["EU-2023-1545", "UTER-ESSCA-2026"]
        );
      } else if (!ing.safeForSensitive && (isDomOrMid || !isWashOff || isLowDosePotent)) {
        addAttention(
          "WARNING",
          520,
          "Berpotensi memicu perih pada kulit sensitif",
          ["IFSI-2017"]
        );
      }
    }

    // 3K. Olive Oil pada Barrier Rentan / Anak <3 (MR-INT-004 — PURNAMAWATI-2017)
    if (
      !isWashOff &&
      (profile.hasBarrierCondition || profile.age < 3) &&
      hasSetOverlap(ingTokens, OLIVE_OIL_SET)
    ) {
      addAttention(
        "WARNING",
        570,
        "Minyak zaitun kurang ideal untuk barrier eksim/bayi",
        ["PURNAMAWATI-2017"]
      );
    }

    // 3L. Legacy Chemical UV Filters pada Sunscreen untuk kelompok rentan (MATTA-2020, SCCS)
    if (
      productType === "SUNSCREEN" &&
      legacyUvSet.has(keyLower) &&
      (isSensitiveOrBarrier || profile.isPregnant || profile.isNursing || profile.age < 12)
    ) {
      addAttention(
        "WARNING",
        560,
        "Filter UV kimia lama — pertimbangkan mineral/modern",
        ["MATTA-2020", "SCCS-NOG-12-2023"]
      );
    }

    // 3M. Komedogenik Tinggi (>=3/5) & Oklusif Berat pada Leave-On di Zona Dominan/Menengah (CR-12 + AAD-2024)
    if (!isWashOff && isDomOrMid) {
      if (isOilyOrAcneProne && ing.comedogenicRating >= 3) {
        addAttention(
          "WARNING",
          530 + ing.comedogenicRating * 5,
          `Komedogenik ${ing.comedogenicRating}/5 di zona ${
            zone === "DOMINANT" ? "dominan" : "menengah"
          } — waspada pori`,
          ["AAD-2024", "EU-1223-2009"]
        );
      }
      if (
        (profile.baseSkinType === "berminyak" || profile.severity === "PARAH") &&
        ing.functionalCategory === "PELEMBAP_OKLUSIF"
      ) {
        addAttention(
          "WARNING",
          515,
          "Oklusif pekat — berisiko berat bagi kulit berminyak/jerawat",
          ["AAD-2024"]
        );
      }
    }

    // 3N. Bahan Aktif Keras (type === "HARSH", non-sulfat yang sudah ditangani di 3I)
    if (ing.type === "HARSH" && !isSulfate) {
      const lvl = ing.strengthLevel || 1;
      if (isSensitiveOrBarrier || profile.usingPrescriptionAcneMed) {
        addAttention(
          "WARNING",
          610 + lvl * 15,
          isWashOff
            ? matchesUserFocus
              ? `Aktif Lvl ${lvl} (bilas) sesuai fokusmu — batasi frekuensi di kulit sensitif`
              : `Aktif Lvl ${lvl} (bilas) — batasi frekuensi di kulit sensitif`
            : matchesUserFocus
              ? `Aktif kuat Lvl ${lvl} sesuai fokusmu — mulai bertahap di kulit sensitif`
              : `Aktif kuat Lvl ${lvl} — risiko iritasi pada kulit sensitif`,
          ["IFSI-2017", "AAD-2024"]
        );
      } else if (isWashOff) {
        addAttention(
          "CAUTION",
          (matchesUserFocus ? 360 : 330) + lvl * 10,
          matchesUserFocus
            ? `Aktif bilas efektif untuk fokusmu · atur frekuensi`
            : `Aktif Lvl ${lvl} (bilas ~60 dtk) — pantau kekeringan`,
          matchesUserFocus
            ? ["AAD-2024", "BPOM-25-2025"]
            : ["ANANTHAPADMANABHAN-2019"]
        );
      } else if (matchesUserFocus) {
        addAttention(
          "CAUTION",
          430 + lvl * 15,
          `Aktif Lvl ${lvl} sesuai fokusmu — mulai bertahap + SPF`,
          ["AAD-2024", "BPOM-25-2025"]
        );
      } else {
        addAttention(
          "WARNING",
          470 + lvl * 15,
          `Aktif kuat Lvl ${lvl} — perlu adaptasi & patch test`,
          ["AAD-2024"]
        );
      }
    }

    if (attentionEntries.length > 0) {
      const finalSeverity: "CRITICAL" | "WARNING" | "CAUTION" =
        severityRank >= 3 ? "CRITICAL" : severityRank === 2 ? "WARNING" : "CAUTION";
      const sortedReasons = [...attentionEntries]
        .sort((a, b) => b.priority - a.priority)
        .map((e) => e.reason);
      const sortedRefs = [...attentionRefOrder]
        .sort((a, b) => b.priority - a.priority)
        .map((r) => r.code);
      resultMap.set(keyLower, {
        role: "ATTENTION",
        severity: finalSeverity,
        matchesUserFocus,
        matchedFocusLabels,
        reasons: sortedReasons.slice(0, 3),
        referenceCodes: sortedRefs.slice(0, 3),
        pregnancyBadge,
        priorityScore: attentionPriority,
      });
      continue; // EKSKLUSIF: bahan ATTENTION tidak pernah masuk BENEFICIAL!
    }

    // 4. Evaluasi BENEFICIAL (Kolom Kanan — 100% Bebas Risiko Aktif Profil)
    const benefitReasons: string[] = [];
    const benefitRefs = new Set<string>();
    let benefitPriority = 0;

    const addBenefit = (priority: number, reason: string, refs: string[] = []) => {
      if (priority > benefitPriority) benefitPriority = priority;
      if (!benefitReasons.includes(reason)) {
        benefitReasons.push(reason);
      }
      for (const r of refs) benefitRefs.add(r);
    };

    // 4A. Filter UV Mineral / Modern pada SUNSCREEN (BPOM-25-2025, SCCS-NOG-12-2023)
    if (productType === "SUNSCREEN") {
      if (mineralUvSet.has(keyLower)) {
        addBenefit(
          isSensitiveOrBarrier || profile.isPregnant || profile.age < 12 ? 360 : 300,
          "Filter UV mineral ramah sensitif & fotoproteksi stabil",
          ["BPOM-25-2025", "SCCS-NOG-12-2023"]
        );
      } else if (modernUvSet.has(keyLower)) {
        addBenefit(275, "Filter UV generasi modern fotostabil", [
          "BPOM-25-2025",
          "SCCS-NOG-12-2023",
        ]);
      }
    }

    // 4B. Sinergi Penyangga Barrier (MR-SYN-001) & BUFFER Penenang
    const isBarrierSynergy = hasSetOverlap(ingTokens, BARRIER_SYNERGY_SET);
    if (isBarrierSynergy && (ing.type === "BUFFER" || ing.isKeyActive)) {
      const prio =
        isSensitiveOrBarrier || profile.usingPrescriptionAcneMed ? 340 : 260;
      const reason = profile.usingPrescriptionAcneMed
        ? "Penyangga barrier pendamping obat resep"
        : isSensitiveOrBarrier
          ? "Penyangga barrier & penenang kulit sensitif"
          : matchesUserFocus
            ? `Penyangga barrier selaras fokusmu`
            : "Memperkuat skin barrier & menenangkan kulit";
      addBenefit(prio, reason, [
        "SCHACHNER-2020",
        "PURNAMAWATI-2017",
        ...(profile.usingPrescriptionAcneMed ? ["AAD-2024"] : []),
      ]);
    } else if (ing.type === "BUFFER") {
      addBenefit(
        210 + (ing.strengthLevel || 1) * 20,
        `Penenang (Buffer Lvl ${ing.strengthLevel || 1}) bantu redam iritasi`,
        ["PURNAMAWATI-2017"]
      );
    }

    // 4C. Surfaktan Syndet Lembut pada FACEWASH (MR-P1-001 — ANANTHAPADMANABHAN-2019)
    if (productType === "FACEWASH" && hasSetOverlap(ingTokens, MILD_SYNDET_SET)) {
      const prio =
        isSensitiveOrBarrier || profile.baseSkinType === "kering" ? 310 : 230;
      addBenefit(prio, "Surfaktan syndet lembut ramah lipid barrier", [
        "ANANTHAPADMANABHAN-2019",
      ]);
    }

    // 4D. Key Active Lembut (Non-HARSH, Non-TOXIC)
    if (ing.isKeyActive) {
      const posBoost = isDomOrMid || isLowDosePotent ? 45 : 0;
      const isTxaSynergy =
        hasTxaAndNiacinamide &&
        (ingTokens.has("tranexamic acid") || ingTokens.has("niacinamide"));

      if (isTxaSynergy) {
        addBenefit(
          325 + posBoost,
          "Sinergi pencerah lembut non-HQ teruji klinis",
          ["BATUBARA-2026", "BPOM-25-2025"]
        );
      } else if (matchesUserFocus) {
        addBenefit(
          285 + posBoost,
          `Aktif unggulan selaras fokus: ${matchedFocusLabels[0]}`,
          []
        );
      } else {
        addBenefit(185 + posBoost, "Bahan aktif pendukung yang aman untuk profilmu", []);
      }
    }

    // 4E. Pengunci Kelembapan Kulit Kering pada Moisturizer (PURNAMAWATI-2017)
    if (
      productType === "MOISTURIZER" &&
      benefitReasons.length === 0 &&
      isDomOrMid &&
      profile.baseSkinType === "kering" &&
      ing.functionalCategory === "PELEMBAP_OKLUSIF"
    ) {
      addBenefit(170, "Pengunci hidrasi (tekan TEWL kulit kering)", [
        "PURNAMAWATI-2017",
      ]);
    }

    if (benefitReasons.length > 0) {
      resultMap.set(keyLower, {
        role: "BENEFICIAL",
        matchesUserFocus,
        matchedFocusLabels,
        reasons: benefitReasons.slice(0, 2),
        referenceCodes: Array.from(benefitRefs).slice(0, 3),
        pregnancyBadge,
        priorityScore: benefitPriority,
      });
    } else {
      resultMap.set(keyLower, {
        role: "NEUTRAL",
        matchesUserFocus,
        matchedFocusLabels,
        reasons: [],
        referenceCodes: [],
        pregnancyBadge,
        priorityScore: 0,
      });
    }
  }

  return resultMap;
}
