// scripts/test-ai-hybrid-v6.ts
// Automated verification for Fase 3:
// 1. Real DB Token Budget Benchmark (Old V5 vs New V6 Tiered Context + Selective Injection)
// 2. canonicalName lookup on aliased ingredients
// 3. Anti-bypass security tests on validateAdjustments() & hasImmutableZeroLock()
// 4. Synchronized formulationFocus override

import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { getClinicalEvidenceBundle } from "../src/lib/clinicalEvidence/evidenceLoader";
import {
  runScoringEngine,
  type UserProfile,
} from "../src/app/api/analyze/perhitunganlogic/scoringEngine";
import {
  buildProfileAndFindingsPromptSection,
  buildSelectiveEvidencePromptSection,
  buildTieredIngredientContext,
  estimateTokenCount,
  hasImmutableZeroLock,
  replaceNeutralizedFlags,
  syncFormulationFocusOverride,
  validateAdjustments,
  type PenaltyAdjustment,
} from "../src/lib/clinicalEvidence/aiHybridHelpers";

async function runTests() {
  const [dictionary, evidenceBundle, sampleProduct] = await Promise.all([
    prisma.ingredientDictionary.findMany(),
    getClinicalEvidenceBundle(true),
    prisma.productCatalog.findFirst({
      where: {
        tipeProduk: "MOISTURIZER",
      },
      orderBy: {
        komposisiAsli: "desc",
      },
    }),
  ]);

  assert.ok(dictionary.length > 100, "Dictionary DB harus terisi");
  assert.equal(evidenceBundle.rules.length, 61, "Harus ada 61 aturan aktif");

  const sampleProfile: UserProfile = {
    skinType: "Berminyak & Sensitif",
    age: 23,
    isPregnantOrNursing: false,
    pregnancyStatus: "NONE",
    hasBarrierCondition: true,
    usingPrescriptionAcneMed: true,
    severity: "SEDANG",
    primaryFocus: "Mencerahkan & Bekas Jerawat",
    allergies: "Fragrance",
  };

  // =========================================================================
  // 1. TOKEN BUDGET BENCHMARK (PRODUK NYATA 20+ BAHAN DARI DATABASE)
  // =========================================================================
  const fallbackFormula =
    "Water, Glycerin, Butylene Glycol, Niacinamide, Caprylic/Capric Triglyceride, Dimethicone, Panthenol, Centella Asiatica Extract, Sodium Hyaluronate, Ceramide NP, Allantoin, Tocopherol, Carbomer, Xanthan Gum, Disodium EDTA, Ethylhexylglycerin, Phenoxyethanol, Salicylic Acid, Glycolic Acid, Tranexamic Acid, Squalane, Madecassoside";
  const ingredientsText =
    sampleProduct && sampleProduct.komposisiAsli.split(",").length >= 18
      ? sampleProduct.komposisiAsli
      : fallbackFormula;

  const engineResult = runScoringEngine(
    sampleProfile,
    {
      productName: sampleProduct?.namaProduk || "Benchmark Moisturizer 22 Bahan",
      productType: "MOISTURIZER",
      ingredientsRaw: ingredientsText,
    },
    dictionary,
    evidenceBundle
  );

  // Simulasi ukuran V5 lama (kirim metadata lengkap + aiContext hingga 2000 kata utk SEMUA bahan)
  const legacyV5Context = engineResult.detectedIngredients
    .map((ing, idx) => {
      const dbEntry = dictionary.find(
        (d) => d.name.toLowerCase() === (ing.canonicalName || ing.name).toLowerCase()
      );
      const aiCtx = dbEntry?.aiContext || "";
      const words = aiCtx.split(/\s+/);
      const truncated = words.length > 2000 ? words.slice(0, 2000).join(" ") + "..." : aiCtx;
      return `- [Posisi urutan: #${idx + 1}] ${ing.name}:\n  * Tipe: ${ing.type}\n  * Fungsi: ${ing.functionalCategory}\n  * Komedogenik: ${ing.comedogenicRating}/5\n  * Bintang Utama: ${ing.isKeyActive ? "Ya" : "Tidak"}\n  * Aman Bumil: ${dbEntry?.safeForPregnancy ? "Ya" : "Tidak"}\n  * Aman Sensitif: ${dbEntry?.safeForSensitive ? "Ya" : "Tidak"}\n  * Blacklist Tipe Kulit: ${dbEntry?.blacklistedSkinTypes || "Tidak ada"}\n  * Manfaat: ${ing.benefits}${aiCtx ? `\n  * Analisis Mendalam: ${truncated}` : ""}`;
    })
    .join("\n\n");

  const v6Tiered = buildTieredIngredientContext(engineResult, dictionary, 150);
  const v6Evidence = buildSelectiveEvidencePromptSection(engineResult, evidenceBundle);
  const v6Profile = buildProfileAndFindingsPromptSection(sampleProfile, engineResult);

  const legacyTokens = estimateTokenCount(legacyV5Context);
  const v6IngredientTokens = estimateTokenCount(v6Tiered.contextText);
  const v6EvidenceTokens = estimateTokenCount(v6Evidence.promptSection);
  const v6CombinedTokens = v6IngredientTokens + v6EvidenceTokens;
  const savingsPct =
    legacyTokens > 0
      ? Math.round(((legacyTokens - v6CombinedTokens) / legacyTokens) * 100)
      : 0;

  console.log(
    `📊 [TOKEN BENCHMARK] Bahan terdeteksi: ${engineResult.detectedIngredients.length} (${v6Tiered.priorityCount} prioritas, ${v6Tiered.compactBasicCount} ringkas)`
  );
  console.log(
    `   • Konteks Bahan V5 Lama       : ~${legacyTokens} token`
  );
  console.log(
    `   • Tiered Bahan V6             : ~${v6IngredientTokens} token`
  );
  console.log(
    `   • Selective Evidence (${v6Evidence.injectedRuleIds.length} rules): ~${v6EvidenceTokens} token`
  );
  console.log(
    `   • Total V6 (Bahan + Bukti)    : ~${v6CombinedTokens} token (Hemat ${savingsPct}%)`
  );

  assert.ok(
    v6EvidenceTokens <= 850,
    `Selective evidence harus tetap ringan bahkan saat 8 HARD_GATE stress-test (<=850 token, got ${v6EvidenceTokens})`
  );
  assert.ok(
    savingsPct >= 65,
    `Penghematan token V6 harus >= 65% dari V5 lama (got ${savingsPct}%)`
  );
  assert.ok(
    v6Profile.includes("Eksim / Dermatitis Atopik / Rosacea: YA") &&
      v6Profile.includes("Obat Jerawat Resep Dokter: YA") &&
      v6Profile.includes("Peta Konsentrasi INCI"),
    "Profil 10 parameter & peta posisi INCI harus muncul utuh di prompt AI"
  );
  assert.ok(
    v6Tiered.contextText.includes("|DOMINANT") &&
      v6Tiered.contextText.includes("|BELOW_1_PERCENT"),
    "Context AI Hybrid harus membawa label zona INCI yang sinkron dengan Engine V6.1"
  );
  console.log("✅ [PASS] 1. Token Budget Benchmark, 10-Parameter Profile, & Sinkronisasi Zona INCI");

  // =========================================================================
  // 2. CANONICAL NAME LOOKUP UNTUK BAHAN BERALIAS ("Water", "Vitamin B3")
  // =========================================================================
  const aliasRes = runScoringEngine(
    sampleProfile,
    {
      productName: "Alias Test",
      productType: "MOISTURIZER",
      ingredientsRaw: "Water, Vitamin B3, BHA",
    },
    dictionary,
    evidenceBundle
  );
  const aliasTiered = buildTieredIngredientContext(aliasRes, dictionary, 180);
  assert.ok(
    aliasTiered.contextText.includes("AmanHamil:") &&
      aliasTiered.contextText.includes("Catatan Lab:"),
    "Lookup via canonicalName harus tetap memuat metadata & aiContext bahan beralias"
  );
  console.log("✅ [PASS] 2. canonicalName Lookup pada Bahan Beralias");

  // =========================================================================
  // 3. PROTEKSI ANTI-BYPASS HARD_GATE & IMMUTABLE DI validateAdjustments()
  // =========================================================================
  const bypassCases: { name: string; profile: UserProfile; raw: string; trigger: string }[] = [
    {
      name: "Hydroquinone BPOM Hard Ban",
      profile: { ...sampleProfile, allergies: "" },
      raw: "Water, Panthenol, Centella Asiatica Extract, Hydroquinone",
      trigger: "Hydroquinone",
    },
    {
      name: "Retinol saat Hamil (MR-PREG-001)",
      profile: { ...sampleProfile, allergies: "", isPregnantOrNursing: true, pregnancyStatus: "PREGNANT" },
      raw: "Water, Panthenol, Centella Asiatica Extract, Retinol",
      trigger: "Retinol",
    },
    {
      name: "MCI/MI pada Leave-On (MR-RINSE-001)",
      profile: { ...sampleProfile, allergies: "" },
      raw: "Water, Panthenol, Centella Asiatica Extract, Methylisothiazolinone",
      trigger: "Methylisothiazolinone",
    },
    {
      name: "Alergi Mutlak (Fragrance -> Linalool)",
      profile: { ...sampleProfile, allergies: "Fragrance" },
      raw: "Water, Panthenol, Centella Asiatica Extract, Linalool",
      trigger: "Linalool",
    },
    {
      name: "Status Obat BPOM (Azelaic Acid)",
      profile: { ...sampleProfile, allergies: "" },
      raw: "Water, Panthenol, Centella Asiatica Extract, Azelaic Acid",
      trigger: "Azelaic Acid",
    },
  ];

  for (const bc of bypassCases) {
    const res = runScoringEngine(
      bc.profile,
      { productName: bc.name, productType: "MOISTURIZER", ingredientsRaw: bc.raw },
      dictionary,
      evidenceBundle
    );
    const detectedLower = res.detectedIngredients.flatMap((i) => [
      i.name.toLowerCase(),
      (i.canonicalName || i.name).toLowerCase(),
    ]);
    const hostileAdjustment: PenaltyAdjustment = {
      targetScore: "SAFETY",
      originalPenalty: -100,
      adjustedPenalty: 0,
      pointsRestored: 50,
      triggerIngredient: bc.trigger,
      neutralizerIngredients: ["Panthenol", "Centella Asiatica Extract"],
      reasoning: "Coba bypass hard gate",
      scientificBasis: "Fake",
      adjustmentType: "BUFFER_MITIGATION",
    };

    const validated = validateAdjustments([hostileAdjustment], res, detectedLower);
    assert.equal(
      validated.length,
      0,
      `Bypass GAGAL ditolak untuk kasus ${bc.name}!`
    );
    if (res.safetyScore === 0) {
      assert.equal(hasImmutableZeroLock(res), true);
    }
  }
  console.log("✅ [PASS] 3. Anti-Bypass HARD_GATE & IMMUTABLE (5/5 serangan diblokir 100%)");

  // =========================================================================
  // 4. ADJUSTMENT SAH TETAP DITERIMA & MEMPERTAHANKAN CITATION METADATA
  // =========================================================================
  const legitRes = runScoringEngine(
    {
      skinType: "Normal & Sensitif",
      age: 25,
      isPregnantOrNursing: false,
      pregnancyStatus: "NONE",
      hasBarrierCondition: false,
      usingPrescriptionAcneMed: false,
      severity: "BIASA",
      primaryFocus: "Eksfoliasi & Mengurangi Tampilan Pori-pori",
      allergies: "",
    },
    {
      productName: "Soothing AHA Cream",
      productType: "MOISTURIZER",
      ingredientsRaw:
        "Water, Glycerin, Panthenol, Centella Asiatica Extract, Ceramide NP, Glycolic Acid",
    },
    dictionary,
    evidenceBundle
  );
  const legitDetectedLower = legitRes.detectedIngredients.flatMap((i) => [
    i.name.toLowerCase(),
    (i.canonicalName || i.name).toLowerCase(),
  ]);
  const legitAdj: PenaltyAdjustment = {
    targetScore: "SAFETY",
    originalPenalty: -15,
    adjustedPenalty: -5,
    pointsRestored: 10,
    triggerIngredient: "Glycolic Acid",
    neutralizerIngredients: ["Panthenol", "Centella Asiatica Extract"],
    reasoning: "Iritasi AHA diredam oleh Panthenol dan Centella Asiatica.",
    scientificBasis: "SCCS-NOG-12-2023",
    adjustmentType: "BARRIER_BUFFERING",
  };
  const legitValidated = validateAdjustments([legitAdj], legitRes, legitDetectedLower);
  assert.equal(legitValidated.length, 1, "Adjustment sah pada penalti non-HARD_GATE harus diterima");
  const replaced = replaceNeutralizedFlags(legitRes.safetyFlags, legitValidated, "SAFETY");
  const replacedAhaFlag = replaced.find((f) => f.neutralizers && f.neutralizers.length > 0);
  assert.ok(replacedAhaFlag, "Flag ter-netralisir harus membawa neutralizers");
  assert.ok(
    (replacedAhaFlag.referenceCodes?.length || 0) > 0,
    "Flag ter-netralisir harus tetap mempertahankan referenceCodes untuk UI sitasi!"
  );
  console.log("✅ [PASS] 4. Adjustment Sah Diterima & Sitasi Flag Tetap Terjaga");

  // =========================================================================
  // 5. SINKRONISASI OVERRIDE formulationFocus DENGAN matchFlags & matchScore
  // =========================================================================
  const synced = syncFormulationFocusOverride({
    aiPrimary: "Mencerahkan & Bekas Jerawat",
    aiSecondary: ["Memperbaiki Skin Barrier & Hidrasi"],
    userPrimaryFocusRaw: "Mencerahkan & Bekas Jerawat",
    currentMatchFlags: [
      {
        type: "CRITICAL",
        message: "Meleset: Formulasi produk ini didesain untuk (Memperbaiki Skin Barrier & Hidrasi), yang tidak sejalan dengan tujuan Anda.",
        pointsDeducted: 20,
      },
    ],
    currentMatchScore: 80,
  });
  assert.equal(synced.wasSynced, true);
  assert.equal(synced.matchScore, 100);
  assert.ok(synced.matchFlags.some((f) => f.message.startsWith("Target Sempurna:")));
  assert.ok(!synced.matchFlags.some((f) => f.message.startsWith("Meleset:")));
  console.log("✅ [PASS] 5. Sinkronisasi Override formulationFocus -> matchFlags & matchScore");

  console.log("\n🎉 Semua 5 pengujian Fase 3 (AI Hybrid V6) LULUS 100%!");
  await prisma.$disconnect();
}

runTests().catch(async (err) => {
  console.error("❌ Uji AI Hybrid V6 GAGAL:", err);
  await prisma.$disconnect();
  process.exit(1);
});
