// scripts/test-scoring-v6.ts
// Automated verification suite for Scoring Engine V6 + 61 Master Resolved Rules + 8 Audit Bug Fixes

import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { getClinicalEvidenceBundle } from "../src/lib/clinicalEvidence/evidenceLoader";
import {
  runScoringEngine,
  type IngredientDb,
  type UserProfile,
} from "../src/app/api/analyze/perhitunganlogic/scoringEngine";

const MOCK_DICTIONARY: IngredientDb[] = [
  {
    name: "Aqua",
    aliases: "Water, Eau",
    type: "BASIC",
    functionalCategory: "PELARUT",
    benefits: "Pelarut utama",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Glycerin",
    aliases: "Glycerol",
    type: "BUFFER",
    functionalCategory: "PELEMBAP_HUMEKTAN",
    benefits: "Humektan",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: "Memperbaiki Skin Barrier & Hidrasi",
    isKeyActive: false,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Niacinamide",
    aliases: "Vitamin B3",
    type: "BUFFER",
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Mencerahkan & barrier",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: "Mencerahkan & Bekas Jerawat,Mengatasi Jerawat & Mengontrol Sebum",
    isKeyActive: true,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Salicylic Acid",
    aliases: "BHA",
    type: "HARSH",
    functionalCategory: "EKSFOLIAN",
    benefits: "Mengatasi jerawat",
    comedogenicRating: 0,
    safeForPregnancy: false,
    safeForSensitive: false,
    goodForSkinTypes: "Berminyak,Kombinasi",
    targetFocus: "Mengatasi Jerawat & Mengontrol Sebum",
    isKeyActive: true,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Retinol",
    aliases: "Vitamin A",
    type: "HARSH",
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Anti-aging",
    comedogenicRating: 0,
    safeForPregnancy: false,
    safeForSensitive: false,
    goodForSkinTypes: "Normal,Berminyak,Kombinasi",
    targetFocus: "Mengencangkan & Menyamarkan Garis Halus",
    isKeyActive: true,
    strengthLevel: 3,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Glycolic Acid",
    aliases: "AHA",
    type: "HARSH",
    functionalCategory: "EKSFOLIAN",
    benefits: "Eksfoliasi",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: "Normal,Berminyak",
    targetFocus: "Eksfoliasi & Mengurangi Tampilan Pori-pori",
    isKeyActive: true,
    strengthLevel: 3,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Hydroquinone",
    aliases: "1,4-Dihydroxybenzene",
    type: "TOXIC",
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Terlarang",
    comedogenicRating: 0,
    safeForPregnancy: false,
    safeForSensitive: false,
    goodForSkinTypes: null,
    targetFocus: "Mencerahkan & Bekas Jerawat",
    isKeyActive: true,
    strengthLevel: 3,
    blacklistedSkinTypes: null,
    blacklistReason: "Dilarang BPOM",
    blacklistPenalty: 100,
  },
  {
    name: "Azelaic Acid",
    aliases: null,
    type: "TOXIC", // Sengaja diuji bila DB lama pernah menandai TOXIC
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Obat jerawat & PIH",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Berminyak,Kombinasi",
    targetFocus: "Mengatasi Jerawat & Mengontrol Sebum",
    isKeyActive: true,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Benzoyl Peroxide",
    aliases: "Dibenzoyl Peroxide",
    type: "HARSH",
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Obat jerawat",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: "Berminyak",
    targetFocus: "Mengatasi Jerawat & Mengontrol Sebum",
    isKeyActive: true,
    strengthLevel: 3,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Mild Non-Sensitive Test",
    aliases: null,
    type: "BASIC",
    functionalCategory: "LAINNYA",
    benefits: "Penguji safeForSensitive=false",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: "Normal",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Caprylic/Capric Triglyceride",
    aliases: null,
    type: "BASIC",
    functionalCategory: "PELEMBAP_EMOLIEN",
    benefits: "Emolien",
    comedogenicRating: 2,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Sodium Cocoyl Isethionate",
    aliases: null,
    type: "BASIC",
    functionalCategory: "SURFAKTAN",
    benefits: "Surfaktan lembut",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Zinc Oxide",
    aliases: null,
    type: "BUFFER",
    functionalCategory: "UV_FILTER",
    benefits: "Filter UV mineral",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: true,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Titanium Dioxide",
    aliases: null,
    type: "BASIC",
    functionalCategory: "UV_FILTER",
    benefits: "Filter UV mineral",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: true,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Benzophenone-3",
    aliases: "Oxybenzone",
    type: "BASIC",
    functionalCategory: "UV_FILTER",
    benefits: "Filter UV kimia lama",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: "Normal",
    targetFocus: null,
    isKeyActive: true,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Methylisothiazolinone",
    aliases: "MI",
    type: "BASIC",
    functionalCategory: "PENGAWET",
    benefits: "Pengawet khusus bilas",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: null,
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Methylparaben",
    aliases: null,
    type: "BASIC",
    functionalCategory: "PENGAWET",
    benefits: "Pengawet rendah alergi",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Tranexamic Acid",
    aliases: null,
    type: "BASIC",
    functionalCategory: "BAHAN_AKTIF",
    benefits: "Pencerah non-HQ",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: "Mencerahkan & Bekas Jerawat",
    isKeyActive: true,
    strengthLevel: 2,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Coconut Oil",
    aliases: "Cocos Nucifera Oil",
    type: "BASIC",
    functionalCategory: "PELEMBAP_OKLUSIF",
    benefits: "Minyak oklusif berat",
    comedogenicRating: 4,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Kering",
    targetFocus: "Memperbaiki Skin Barrier & Hidrasi",
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Phenoxyethanol",
    aliases: null,
    type: "BASIC",
    functionalCategory: "UMUM",
    benefits: "Pengawet ≤1%",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    isOnePercentMarker: true,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Butylene Glycol",
    aliases: null,
    type: "BASIC",
    functionalCategory: "PELEMBAP_HUMEKTAN",
    benefits: "Pelarut & humektan ringan",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Propanediol",
    aliases: null,
    type: "BASIC",
    functionalCategory: "PELEMBAP_HUMEKTAN",
    benefits: "Pelarut ringan",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Pentylene Glycol",
    aliases: null,
    type: "BASIC",
    functionalCategory: "PELEMBAP_HUMEKTAN",
    benefits: "Humektan",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: null,
    isKeyActive: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Fragrance",
    aliases: "Parfum",
    type: "BASIC",
    functionalCategory: "UMUM",
    benefits: "Pewangi",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: false,
    goodForSkinTypes: "Normal",
    targetFocus: null,
    isKeyActive: false,
    isOnePercentMarker: true,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
  {
    name: "Cucumber Extract",
    aliases: null,
    type: "BASIC",
    functionalCategory: "UMUM",
    benefits: "Ekstrak penyegar non-potent",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    goodForSkinTypes: "Normal,Kering,Berminyak,Kombinasi",
    targetFocus: "Menenangkan Kemerahan (Soothing)",
    isKeyActive: false,
    isLowDosePotent: false,
    strengthLevel: 1,
    blacklistedSkinTypes: null,
    blacklistReason: null,
    blacklistPenalty: null,
  },
];

const BASE_ADULT: UserProfile = {
  skinType: "Normal",
  age: 24,
  isPregnantOrNursing: false,
  pregnancyStatus: "NONE",
  hasBarrierCondition: false,
  usingPrescriptionAcneMed: false,
  severity: "BIASA",
  primaryFocus: "Memperbaiki Skin Barrier & Hidrasi",
  allergies: "",
};

async function runTests() {
  const bundle = await getClinicalEvidenceBundle(true);
  assert.equal(bundle.references.length, 30, "Harus memuat 30 ClinicalReference dari PostgreSQL");
  assert.equal(bundle.rules.length, 61, "Harus memuat 61 ClinicalRuleRecord dari PostgreSQL");
  assert.equal(bundle.conflicts.length, 15, "Harus memuat 15 ClinicalConflictLog dari PostgreSQL");

  let passed = 0;
  const test = (name: string, fn: () => void) => {
    fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  };

  // 1. BPOM Hard Ban (Hydroquinone) -> safetyScore === 0 + URGENT SpKK red flag
  test("1. BPOM Hard Ban (Hydroquinone) -> safetyScore = 0 & Red-Flag URGENT", () => {
    const res = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Krim Pemutih Misterius",
        productType: "MOISTURIZER",
        ingredientsRaw: "Water, Glycerin, Hydroquinone",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(res.safetyScore, 0);
    assert.ok(res.regulatoryAlerts?.some((a) => a.category === "BPOM_BANNED" && a.ruleId === "MR-BAN-003"));
    assert.equal(res.redFlagReferral?.level, "URGENT");
    assert.ok((res.citations?.length || 0) > 0, "Sitasi harus terlampir dari PostgreSQL");
  });

  // 2. BPOM Drug Status (Azelaic Acid & BPO) terpisah dari racun (safetyScore > 0)
  test("2. Status Obat BPOM (Azelaic Acid & BPO) -> HARD_GATE Drug Alert, safetyScore > 0", () => {
    const aza = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Azelaic Gel",
        productType: "MOISTURIZER",
        ingredientsRaw: "Water, Glycerin, Azelaic Acid",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(aza.safetyScore > 0, `Azelaic Acid tidak boleh safetyScore=0 (got ${aza.safetyScore})`);
    assert.ok(aza.regulatoryAlerts?.some((a) => a.category === "BPOM_DRUG_STATUS" && a.ruleId === "MR-BAN-001"));

    const bpo = runScoringEngine(
      BASE_ADULT,
      {
        productName: "BPO Wash",
        productType: "FACEWASH",
        ingredientsRaw: "Water, Sodium Cocoyl Isethionate, Benzoyl Peroxide",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(bpo.safetyScore > 0, `BPO tidak boleh safetyScore=0 (got ${bpo.safetyScore})`);
    assert.ok(bpo.regulatoryAlerts?.some((a) => a.category === "BPOM_DRUG_STATUS" && a.ruleId === "MR-RX-001"));
  });

  // 3. MCI/MI Rinse-Off Only
  test("3. MCI/MI dilarang di leave-on (MOISTURIZER), diizinkan bersyarat di FACEWASH", () => {
    const leaveOn = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Day Cream",
        productType: "MOISTURIZER",
        ingredientsRaw: "Water, Glycerin, Methylisothiazolinone",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(leaveOn.regulatoryAlerts?.some((a) => a.category === "BPOM_RINSE_OFF_VIOLATION"));
    assert.ok(leaveOn.safetyScore <= 40);

    const washOff = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Gentle Wash",
        productType: "FACEWASH",
        ingredientsRaw: "Water, Sodium Cocoyl Isethionate, Methylisothiazolinone",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(!washOff.regulatoryAlerts?.some((a) => a.category === "BPOM_RINSE_OFF_VIOLATION"));
    assert.ok(washOff.safetyScore >= 90);
  });

  // 4. Stratifikasi 4 Zona Usia
  test("4. 4 Zona Usia (<3, <6, <12, 12-17)", () => {
    const toddler = runScoringEngine(
      { ...BASE_ADULT, age: 2 },
      { productName: "Wash", productType: "FACEWASH", ingredientsRaw: "Water, Salicylic Acid" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(toddler.safetyScore, 0);
    assert.ok(toddler.matchedRuleIds?.includes("MR-AGE-001"));

    const child5 = runScoringEngine(
      { ...BASE_ADULT, age: 5 },
      { productName: "Balm", productType: "MOISTURIZER", ingredientsRaw: "Water, Methyl Salicylate" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(child5.safetyScore, 0);
    assert.ok(child5.matchedRuleIds?.includes("MR-AGE-002"));

    const teen15 = runScoringEngine(
      { ...BASE_ADULT, age: 15 },
      { productName: "Sunscreen", productType: "SUNSCREEN", ingredientsRaw: "Water, Benzophenone-3, Zinc Oxide, Retinol" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(teen15.matchedRuleIds?.includes("MR-AGE-003"));
    assert.ok(teen15.matchedRuleIds?.includes("MR-AGE-004"));
  });

  // 5. Pemisahan Hamil vs Menyusui
  test("5. Pemisahan Hamil vs Menyusui (Retinol & Salicylic Acid)", () => {
    const pregnantRet = runScoringEngine(
      { ...BASE_ADULT, isPregnantOrNursing: true, pregnancyStatus: "PREGNANT" },
      { productName: "Night Cream", productType: "MOISTURIZER", ingredientsRaw: "Water, Glycerin, Retinol" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(pregnantRet.safetyScore, 0);
    assert.ok(pregnantRet.matchedRuleIds?.includes("MR-PREG-001"));

    const nursingRet = runScoringEngine(
      { ...BASE_ADULT, isPregnantOrNursing: true, pregnancyStatus: "NURSING" },
      { productName: "Night Cream", productType: "MOISTURIZER", ingredientsRaw: "Water, Glycerin, Retinol" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(nursingRet.safetyScore > 0, `Laktasi saja tidak boleh memblokir Retinol jadi 0 (got ${nursingRet.safetyScore})`);
    assert.ok(nursingRet.matchedRuleIds?.includes("MR-LACT-001"));

    const pregnantSaWash = runScoringEngine(
      { ...BASE_ADULT, isPregnantOrNursing: true, pregnancyStatus: "PREGNANT" },
      { productName: "BHA Wash", productType: "FACEWASH", ingredientsRaw: "Water, Sodium Cocoyl Isethionate, Salicylic Acid" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(pregnantSaWash.safetyScore >= 80, `SA Wash hamil harus peringatan ringan, bukan -100 (got ${pregnantSaWash.safetyScore})`);
    assert.ok(pregnantSaWash.matchedRuleIds?.includes("MR-PREG-003"));
  });

  // 6. Bug Alergi: Trailing comma, ekspansi EU Fragrance -> Linalool (unknown), & non-match aman
  test("6. Alergi EU Expansion + Trailing Comma Bug + Unknown Ingredient Check", () => {
    const withLinalool = runScoringEngine(
      { ...BASE_ADULT, allergies: "Fragrance, " },
      { productName: "Lotion", productType: "MOISTURIZER", ingredientsRaw: "Water, Glycerin, Linalool" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(withLinalool.safetyScore, 0, "Fragrance chip harus menangkap Linalool meski unknown di DB");

    const safeOnlyWater = runScoringEngine(
      { ...BASE_ADULT, allergies: "Fragrance, " },
      { productName: "Basic Gel", productType: "MOISTURIZER", ingredientsRaw: "Water, Glycerin" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(safeOnlyWater.safetyScore, 100, "Koma kosong di allergies tidak boleh false-positive ke Aqua/Glycerin");
  });

  // 7. UV Filter Catalog + Spray Warning + BP-3 Label
  test("7. Katalog 35 UV Filter (Mineral, Spray Inhalation, Benzophenone-3)", () => {
    const mineral = runScoringEngine(
      { ...BASE_ADULT, skinType: "Normal & Sensitif" },
      { productName: "Mineral Sun Cream", productType: "SUNSCREEN", ingredientsRaw: "Water, Glycerin, Zinc Oxide, Titanium Dioxide" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(mineral.uvFilterSummary?.profileType, "MINERAL_ONLY");
    assert.equal(mineral.uvFilterSummary?.isBroadSpectrum, true);
    assert.ok(mineral.safetyFlags.some((f) => f.type === "SUCCESS" && f.ruleIds?.includes("MR-UV-001")));

    const spray = runScoringEngine(
      BASE_ADULT,
      { productName: "Sunscreen Mist Spray", productType: "SUNSCREEN", ingredientsRaw: "Water, Zinc Oxide, Benzophenone-3" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(spray.matchedRuleIds?.includes("MR-UV-005"));
    assert.ok(spray.uvFilterSummary?.hasOxybenzone);
    assert.ok(spray.regulatoryAlerts?.some((a) => a.ruleId === "MR-LAB-003"));
  });

  // 8. Fakta Paraben (ESSCA 0.81% — tanpa fear-mongering) & Sinergi TXA + Niacinamide
  test("8. Fakta Paraben (0.81% ESSCA) & Sinergi TXA + Niacinamide", () => {
    const res = runScoringEngine(
      { ...BASE_ADULT, primaryFocus: "Mencerahkan & Bekas Jerawat" },
      { productName: "Brightening Cream", productType: "MOISTURIZER", ingredientsRaw: "Water, Glycerin, Tranexamic Acid, Niacinamide, Methylparaben" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(res.allergenSummary?.parabenFactNote?.includes("0,81%"));
    assert.equal(res.safetyScore, 100);
    assert.ok(res.matchedRuleIds?.includes("MR-CLIN-007"));
    assert.ok(res.regulatoryAlerts?.some((a) => a.ruleId === "MR-LIM-003"));
  });

  // 9. Perbaikan Audit: canonicalName, positionIndex, primaryFocus lama, safeForSensitive, comedo=2, MasterRuleset
  test("9. Perbaikan Audit (canonicalName, positionIndex, fokus lama, safeForSensitive, comedo=2, MasterRuleset)", () => {
    const res = runScoringEngine(
      {
        ...BASE_ADULT,
        skinType: "Berminyak & Sensitif",
        severity: "PARAH",
        primaryFocus: "Merawat Jerawat & Sebum", // Fokus lama!
        usingPrescriptionAcneMed: true,
      },
      {
        productName: "Acne Cream",
        productType: "MOISTURIZER",
        ingredientsRaw: "Water, Glycerin, Caprylic/Capric Triglyceride, Mild Non-Sensitive Test, Niacinamide, Glycolic Acid",
      },
      MOCK_DICTIONARY,
      bundle
    );

    // canonicalName & positionIndex
    const first = res.detectedIngredients[0];
    assert.equal(first.canonicalName, "Aqua");
    assert.equal(first.positionIndex, 1);

    // Fokus lama ternormalisasi cocok dengan target produk
    assert.ok(
      res.activeProfileSummary?.primaryFocuses.includes("Mengatasi Jerawat & Mengontrol Sebum")
    );

    // safeForSensitive=false dipenalti
    assert.ok(
      res.safetyFlags.some((f) => f.culprits?.includes("Mild Non-Sensitive Test")),
      "safeForSensitive=false harus dipenalti pada kulit sensitif"
    );

    // comedo=2 terkalibrasi (bukan diabaikan) & moistMedium DILARANG dieksekusi
    assert.ok(
      res.matchFlags.some((f) => f.message.includes("Skala 2/5")),
      "comedogenicRating=2 harus terkalibrasi pada kulit berminyak/berjerawat"
    );
    assert.ok(
      res.matchFlags.some((f) => f.message.includes("Emolien Kurang Ideal")),
      "moistMedium DILARANG harus dieksekusi"
    );

    // Obat resep + Glycolic Acid -> MR-INT-002 + Red-Flag SpKK MR-RED-002
    assert.ok(res.matchedRuleIds?.includes("MR-INT-002"));
    assert.ok(res.redFlagReferral?.triggered && res.redFlagReferral.ruleIds.includes("MR-RED-002"));

    // uvFilter DILARANG pada FACEWASH
    const fwUv = runScoringEngine(
      BASE_ADULT,
      { productName: "UV Wash", productType: "FACEWASH", ingredientsRaw: "Water, Sodium Cocoyl Isethionate, Zinc Oxide" },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(fwUv.matchFlags.some((f) => f.message.includes("Filter UV di Pembersih Wajah")));
  });

  // 10. Pembobotan Posisi INCI & Garis Batas 1% (Komedo & Oklusif Berat: Dominan vs <1%)
  test("10. Pembobotan Posisi INCI (Coconut Oil di #2 Dominan vs #8 Bawah Garis 1%)", () => {
    const oilyAcneProfile: UserProfile = {
      ...BASE_ADULT,
      skinType: "Berminyak",
      severity: "PARAH",
      primaryFocus: "Memperbaiki Skin Barrier & Hidrasi",
    };

    const dominantRes = runScoringEngine(
      oilyAcneProfile,
      {
        productName: "Heavy Coconut Cream",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Coconut Oil, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Phenoxyethanol, Niacinamide",
      },
      MOCK_DICTIONARY,
      bundle
    );

    const belowOnePctRes = runScoringEngine(
      oilyAcneProfile,
      {
        productName: "Light Gel with Trace Coconut Oil",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Niacinamide, Phenoxyethanol, Coconut Oil",
      },
      MOCK_DICTIONARY,
      bundle
    );

    assert.equal(belowOnePctRes.inciPositionSummary?.onePercentLineIndex, 7);
    const cocoDom = dominantRes.detectedIngredients.find((i) => i.canonicalName === "Coconut Oil");
    const cocoLow = belowOnePctRes.detectedIngredients.find((i) => i.canonicalName === "Coconut Oil");
    assert.equal(cocoDom?.inciZone, "DOMINANT");
    assert.equal(cocoLow?.inciZone, "BELOW_1_PERCENT");
    assert.ok(
      belowOnePctRes.matchScore > dominantRes.matchScore,
      `Coconut Oil di bawah 1% (${belowOnePctRes.matchScore}) harus berskor lebih tinggi dari posisi #2 (${dominantRes.matchScore})`
    );
    assert.ok(
      belowOnePctRes.matchFlags.some((f) => f.message.includes("Garis Batas 1%")),
      "Flag harus mencantumkan catatan Garis Batas 1% secara transparan"
    );
  });

  // 11. Kebal Posisi: HARD_GATE & Alergen EU tetap mutlak meski di bawah Garis 1%!
  test("11. Kebal Posisi: Hydroquinone, MCI/MI leave-on, & Alergen EU di bawah 1% tetap diblokir penuh", () => {
    const hqBelow = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Trace HQ Cream",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Phenoxyethanol, Hydroquinone",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(hqBelow.safetyScore, 0, "Hydroquinone di bawah 1% WAJIB tetap safetyScore = 0");

    const mciBelow = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Trace MI Cream",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Phenoxyethanol, Methylisothiazolinone",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(
      mciBelow.regulatoryAlerts?.some((a) => a.category === "BPOM_RINSE_OFF_VIOLATION"),
      "MCI/MI leave-on di bawah 1% WAJIB tetap melanggar HARD_GATE"
    );
    assert.ok(mciBelow.safetyScore <= 40);

    const fragAllergyBelow = runScoringEngine(
      { ...BASE_ADULT, allergies: "Fragrance" },
      {
        productName: "Trace Frag Gel",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Phenoxyethanol, Fragrance",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.equal(fragAllergyBelow.safetyScore, 0, "Alergi Fragrance di bawah 1% WAJIB tetap -100");
  });

  // 12. Pengecualian isLowDosePotent (Retinol <1% tetap aktif penuh, sedangkan ekstrak biasa <1% diturunkan bobot fokusnya)
  test("12. isLowDosePotent (Retinol <1% tetap penuh) vs Non-Potent <1% (tidak mendominasi fokus)", () => {
    const retPregnantBelow = runScoringEngine(
      { ...BASE_ADULT, isPregnantOrNursing: true, pregnancyStatus: "PREGNANT" },
      {
        productName: "Retinol Serum",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Butylene Glycol, Propanediol, Pentylene Glycol, Phenoxyethanol, Retinol",
      },
      MOCK_DICTIONARY,
      bundle
    );
    const retItem = retPregnantBelow.detectedIngredients.find((i) => i.canonicalName === "Retinol");
    assert.equal(retItem?.inciZone, "BELOW_1_PERCENT");
    assert.equal(retItem?.isLowDosePotent, true);
    assert.equal(retPregnantBelow.safetyScore, 0, "Retinol <1% saat hamil WAJIB tetap safetyScore = 0");

    // Fokus: Niacinamide di dominan vs Cucumber Extract (non-potent) di bawah 1% -> fokus utama tetap Niacinamide, Cucumber tidak jadi fokus sekunder!
    const focusRes = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Brightening Gel",
        productType: "MOISTURIZER",
        ingredientsRaw:
          "Water, Glycerin, Niacinamide, Butylene Glycol, Propanediol, Phenoxyethanol, Cucumber Extract, Retinol",
      },
      MOCK_DICTIONARY,
      bundle
    );
    assert.ok(
      !focusRes.secondaryProductFocuses?.includes("Menenangkan Kemerahan (Soothing)"),
      "Ekstrak non-potent di bawah 1% tidak boleh menjadi fokus sekunder"
    );
    assert.ok(
      focusRes.secondaryProductFocuses?.includes("Mengencangkan & Menyamarkan Garis Halus") ||
        focusRes.primaryProductFocus === "Mengencangkan & Menyamarkan Garis Halus",
      "Retinol (isLowDosePotent) di bawah 1% harus tetap dihitung penuh dalam fokus produk"
    );
  });

  // 13. Short Formula Guard (<=5 bahan tanpa marker 1% tidak turun ke LOW)
  test("13. Short Formula Guard (4 bahan tanpa marker 1% tetap DOMINANT/MID)", () => {
    const shortRes = runScoringEngine(
      BASE_ADULT,
      {
        productName: "Minimalist Oil",
        productType: "MOISTURIZER",
        ingredientsRaw: "Water, Glycerin, Niacinamide, Coconut Oil",
      },
      MOCK_DICTIONARY,
      bundle
    );
    const coco = shortRes.detectedIngredients.find((i) => i.canonicalName === "Coconut Oil");
    assert.equal(coco?.inciZone, "MID", "Formula 4 bahan tanpa marker 1% tidak boleh diturunkan ke LOW");
  });

  console.log(`\n🎉 Semua ${passed} kelompok uji klinis V6.1 LULUS 100%!`);
  await prisma.$disconnect();
}

runTests().catch(async (err) => {
  console.error("❌ Uji Scoring Engine V6 GAGAL:", err);
  await prisma.$disconnect();
  process.exit(1);
});
