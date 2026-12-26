// src/app/api/analyze/single/route.ts
// SISTEM CEPAT (FAST MODE ONLY) — Tanpa AI, murni Engine V6 (61 Master Rules + 30 Sumber Klinis)
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { runScoringEngine, UserProfile, ProductInput } from "../perhitunganlogic/scoringEngine";
import { getSubscriptionConfig } from "@/lib/config";
import { recordUnknownProductIfNeeded } from "@/lib/unknownProductRecorder";
import { reportUnknownIngredientsBatch } from "@/lib/ingredientMatcher";
import { getClinicalEvidenceBundle } from "@/lib/clinicalEvidence/evidenceLoader";
import { getIngredientDictionaryLite } from "@/lib/ingredientDictionaryCache";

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

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      return NextResponse.json({ message: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    // Ambil konfigurasi langganan dari DB
    const config = await getSubscriptionConfig();
    const costFast = config.costFast;
    const initialPoints = config.initialPoints;

    if ((user.points ?? initialPoints) < costFast) {
      return NextResponse.json({ message: `Kredit poin Anda tidak cukup untuk Analisis Sistem Cepat (butuh ${costFast} poin).` }, { status: 403 });
    }

    const profile = user.profile;

    if (!profile) {
      return NextResponse.json({ message: "Harap isi profil kulit Anda terlebih dahulu di menu Profil." }, { status: 400 });
    }

    // Kurangi poin secara dinamis
    await prisma.user.update({
      where: { id: userId },
      data: { points: (user.points ?? initialPoints) - costFast }
    });

    const [dictionary, evidenceBundle, aiConfig] = await Promise.all([
      getIngredientDictionaryLite(),
      getClinicalEvidenceBundle(),
      prisma.aIPromptConfig.findUnique({
        where: { id: "singleton_ai_config" },
        select: { autoReportUnknowns: true },
      }),
    ]);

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
      productType: productType,
      ingredientsRaw: ingredients,
    };

    const engineResult = runScoringEngine(
      userProfileInput,
      productInput,
      dictionary,
      evidenceBundle
    );

    const staticRecommendations = [
      "Mode Sistem Cepat V6 aktif: 100% deterministik berbasis 61 aturan klinis & regulasi (PerBPOM 25/2025, EU 2023/1545, SCCS, AAD 2024, ESSCA 2026).",
      "Lakukan patch test (uji tempel) di area rahang/belakang telinga 24–48 jam jika ini adalah produk baru bagi Anda.",
      ...(engineResult.redFlagReferral?.triggered
        ? [
            "Terdapat indikator rujukan medis (Red-Flag): sangat disarankan berkonsultasi langsung dengan dokter spesialis kulit (SpKK).",
          ]
        : [
            "Catatan label INCI: daftar komposisi tidak mencantumkan persentase kadar maupun pH akhir produk jadi.",
          ]),
    ];

    // Fallback statis (tanpa AI)
    const analysisData = {
      matchExplanation: engineResult.matchFlags.length > 0
        ? engineResult.matchFlags.map(f => `${f.type === "CRITICAL" ? "🚨" : f.type === "WARNING" ? "⚠️" : f.type === "SUCCESS" ? "✅" : "ℹ️"} ${f.message}`).join('\n')
        : "✅ Produk ini terpantau ideal dan tidak memiliki kandungan yang bertentangan dengan kebutuhan kecocokan profil Anda.",

      safetyExplanation: engineResult.safetyFlags.length > 0
        ? engineResult.safetyFlags.map(f => `${f.type === "CRITICAL" ? "🚨" : f.type === "WARNING" ? "⚠️" : f.type === "SUCCESS" ? "✅" : "ℹ️"} ${f.message}`).join('\n')
        : "✅ Berdasarkan kalkulasi sistem pusat, tidak ditemukan bahan keras atau toksik yang berisiko mengiritasi profil kulit Anda.",

      aiUnknownAnalysis: engineResult.unknownIngredients.length > 0
        ? "⚠️ Sistem mendeteksi bahan asing yang belum diverifikasi oleh database kami. Pada Mode Sistem Cepat, AI dinonaktifkan sehingga evaluasi mendalam untuk bahan asing dilewati. Harap waspada jika Anda memiliki riwayat alergi."
        : "✅ Seluruh bahan dalam formulasi ini telah terdaftar resmi dan terverifikasi di database medis kami.",

      recommendations: staticRecommendations,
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
        userId: userId,
        productId: resolvedProductId,
        productName: productName || "Produk Analisis",
        productType: productType,
        ingredientsInput: ingredients,
        matchScore: engineResult.matchScore,
        safetyScore: engineResult.safetyScore,
        aiResponse: analysisData,
      }
    });

    // Auto-report bahan asing dari analisis Sistem Cepat (non-blocking, kanonik & anti-generik)
    if ((aiConfig?.autoReportUnknowns ?? true) && engineResult.unknownIngredients.length > 0) {
      try {
        await reportUnknownIngredientsBatch(engineResult.unknownIngredients);
      } catch (reportErr) {
        console.warn("[Fast-Analyze] Gagal mencatat unknownIngredients:", reportErr);
      }
    }

    return NextResponse.json({
      engineResult: engineResult,
      analysis: analysisData,
      historyId: savedHistory.id
    }, { status: 200 });

  } catch (error: unknown) {
    console.error("Endpoint Error:", error);
    return NextResponse.json(
      { message: "Terjadi kesalahan sistem fatal saat memproses data." },
      { status: 500 }
    );
  }
}