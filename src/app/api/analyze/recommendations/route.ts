import { NextResponse } from "next/server";
import { ProductType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { runScoringEngine } from "../perhitunganlogic/scoringEngine";
import {
  buildIngredientMatchIndex,
  resolveIngredientsFromText,
} from "@/lib/ingredientMatcher";

export const dynamic = "force-dynamic";

const VALID_PRODUCT_TYPES = new Set<string>(Object.values(ProductType));

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { ingredientsRaw, productType, userProfile } = body;

    if (!ingredientsRaw || typeof ingredientsRaw !== "string") {
      return NextResponse.json([], { status: 200 });
    }

    const normalizedType = String(productType || "").toUpperCase();
    if (!VALID_PRODUCT_TYPES.has(normalizedType)) {
      return NextResponse.json([], { status: 200 });
    }

    const [dictionary, catalogProducts] = await Promise.all([
      prisma.ingredientDictionary.findMany(),
      prisma.productCatalog.findMany({
        where: {
          tipeProduk: normalizedType as ProductType,
        },
        include: {
          reviews: {
            where: { isDeleted: false },
            include: { user: true },
          },
          ingredients: {
            select: {
              ingredient: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      }),
    ]);

    if (catalogProducts.length === 0) {
      return NextResponse.json([], { status: 200 });
    }

    // Bangun indeks kamus satu kali untuk resolusi bahan input pengguna
    const matchIndex = buildIngredientMatchIndex(dictionary);
    const userResolved = resolveIngredientsFromText(ingredientsRaw, matchIndex);
    const userListArray = userResolved.matched.map((item) => item.inciName);
    const userBahanCount = userListArray.length;

    if (userBahanCount === 0) return NextResponse.json([], { status: 200 });

    const recommendations = catalogProducts.map((product) => {
      const { ingredients: linkedIngredients, ...productBase } = product;

      // Gunakan relasi ProductIngredient (O(1)) dengan fallback ke komposisiAsli jika belum terhubung
      const productStandardizedNames =
        linkedIngredients.length > 0
          ? new Set(linkedIngredients.map((item) => item.ingredient.name))
          : new Set(
              resolveIngredientsFromText(product.komposisiAsli, matchIndex).matched.map(
                (item) => item.inciName
              )
            );

      const productBahanCount = productStandardizedNames.size;

      // === SIMILARITY V2: dengan penalti bahan berlebih ===
      let matchCount = 0;
      for (const uName of userListArray) {
        if (productStandardizedNames.has(uName)) matchCount++;
      }

      // Base similarity: berapa % bahan user yang tercakup di produk katalog
      const baseSimilarity = (matchCount / userBahanCount) * 100;

      // Penalti kelebihan bahan: setiap bahan ekstra di katalog yang TIDAK ada di user, -3%
      const extraIngredients = Math.max(0, productBahanCount - matchCount);
      const excessPenalty = extraIngredients * 3;

      // Bonus jika jumlah bahan sangat mirip (±3 bahan)
      const sizeDiff = Math.abs(productBahanCount - userBahanCount);
      const sizeBonus = sizeDiff <= 3 ? 5 : 0;

      // Final similarity score (clamped 0-100)
      const similarity = Math.max(
        0,
        Math.min(100, Math.round(baseSimilarity - excessPenalty + sizeBonus))
      );

      // Scoring engine untuk matchScore & safetyScore
      const analysis = runScoringEngine(
        userProfile,
        {
          productName: productBase.namaProduk,
          productType: productBase.tipeProduk,
          ingredientsRaw: productBase.komposisiAsli,
        },
        dictionary
      );

      const avgRating =
        productBase.reviews.length > 0
          ? productBase.reviews.reduce((acc, r) => acc + r.rating, 0) /
            productBase.reviews.length
          : 0;

      return {
        ...productBase,
        similarity,
        matchScore: analysis.matchScore,
        safetyScore: analysis.safetyScore,
        komposisiAsli: productBase.komposisiAsli,
        reviews: productBase.reviews,
        rating: avgRating,
      };
    });

    // Kembalikan semua produk dalam kategori terpilih untuk diproses di tab UI (misal: Rating Tertinggi)
    const finalResult = recommendations.sort((a, b) => {
      if (a.isPinKreator !== b.isPinKreator) return a.isPinKreator ? -1 : 1;
      return b.similarity - a.similarity;
    });

    return NextResponse.json(finalResult, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal memuat rekomendasi";
    return NextResponse.json({ message }, { status: 500 });
  }
}
