// src/app/api/analyze/recommendations/route.ts
// API Rekomendasi Produk V2 — Hybrid Clinical-Personalized Engine + SkinTech Approved + Cross-Category Pairing
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ProductType } from "@prisma/client";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import type { UserProfile } from "../perhitunganlogic/scoringEngine";
import { buildIngredientMatchIndex } from "@/lib/ingredientMatcher";
import { getClinicalEvidenceBundle } from "@/lib/clinicalEvidence/evidenceLoader";
import { getIngredientDictionaryLite } from "@/lib/ingredientDictionaryCache";
import {
  buildRecommendationsV2,
  type AnalyzedProductContext,
  type CatalogProductSource,
  type ProductTypeLiteral,
} from "@/lib/recommendationEngine";

export const dynamic = "force-dynamic";

const VALID_PRODUCT_TYPES = new Set<string>(Object.values(ProductType));

function resolvePairingTargetType(
  productType: ProductTypeLiteral,
  analyzedContext: AnalyzedProductContext | null
): ProductTypeLiteral {
  if (productType !== "SUNSCREEN" && analyzedContext?.hasPhotoRisk) {
    return "SUNSCREEN";
  }
  if (
    productType !== "MOISTURIZER" &&
    (analyzedContext?.needsSoothingBuffer ||
      (analyzedContext && analyzedContext.safetyScore < 80))
  ) {
    return "MOISTURIZER";
  }
  if (productType === "FACEWASH") return "MOISTURIZER";
  if (productType === "MOISTURIZER") return "SUNSCREEN";
  return "FACEWASH";
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { ingredientsRaw, productType, userProfile, analyzedContext } = body;

    if (!ingredientsRaw || typeof ingredientsRaw !== "string") {
      return NextResponse.json(
        { contextMode: "BEST_FIT", contextBanner: null, items: [], complementaryRoutine: null },
        { status: 200 }
      );
    }

    const normalizedType = String(productType || "").toUpperCase();
    if (!VALID_PRODUCT_TYPES.has(normalizedType)) {
      return NextResponse.json(
        { contextMode: "BEST_FIT", contextBanner: null, items: [], complementaryRoutine: null },
        { status: 200 }
      );
    }

    const typedProductType = normalizedType as ProductTypeLiteral;

    // Normalisasi analyzedContext dari frontend secara aman
    const sanitizedContext: AnalyzedProductContext | null =
      analyzedContext && typeof analyzedContext === "object"
        ? {
            productId:
              typeof analyzedContext.productId === "string"
                ? analyzedContext.productId
                : null,
            productName:
              typeof analyzedContext.productName === "string"
                ? analyzedContext.productName
                : null,
            productType: typedProductType,
            matchScore: Number(analyzedContext.matchScore ?? 0),
            safetyScore: Number(analyzedContext.safetyScore ?? 0),
            attentionCulprits: Array.isArray(analyzedContext.attentionCulprits)
              ? analyzedContext.attentionCulprits.filter(
                  (c: unknown): c is string => typeof c === "string" && c.trim().length > 0
                )
              : [],
            hasHardGate: Boolean(analyzedContext.hasHardGate),
            hasPhotoRisk: Boolean(analyzedContext.hasPhotoRisk),
            needsSoothingBuffer: Boolean(analyzedContext.needsSoothingBuffer),
          }
        : null;

    const pairingTargetType = resolvePairingTargetType(typedProductType, sanitizedContext);

    // Prioritaskan profil kulit dari sesi server (anti-spoofing & selalu sinkron dengan 10 parameter terbaru)
    const session = await getServerSession(authOptions);
    const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

    // Query ramping: hanya tarik 2 kategori (kategori utama + kategori pairing klinis) & select kolom terbatas
    const [dictionary, catalogProducts, evidenceBundle, serverUser] = await Promise.all([
      getIngredientDictionaryLite(),
      prisma.productCatalog.findMany({
        where: {
          tipeProduk: {
            in: [typedProductType as ProductType, pairingTargetType as ProductType],
          },
        },
        select: {
          id: true,
          namaProduk: true,
          tipeProduk: true,
          gambarUrl: true,
          tautanAfiliasi: true,
          komposisiAsli: true,
          fokusProduk: true,
          isPinKreator: true,
          masalahKulitPin: true,
          catatanKreator: true,
          targetSkinTypes: true,
          tagKhusus: true,
          reviews: {
            where: { isDeleted: false },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              rating: true,
              komentar: true,
              createdAt: true,
              editCount: true,
              user: {
                select: {
                  name: true,
                  image: true,
                },
              },
            },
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
      getClinicalEvidenceBundle(),
      sessionUserId
        ? prisma.user.findUnique({
            where: { id: sessionUserId },
            select: {
              profile: {
                select: {
                  skinType: true,
                  age: true,
                  isPregnantOrNursing: true,
                  pregnancyStatus: true,
                  hasBarrierCondition: true,
                  usingPrescriptionAcneMed: true,
                  severity: true,
                  primaryFocus: true,
                  allergies: true,
                },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    const resolvedProfile: UserProfile = serverUser?.profile
      ? {
          skinType: serverUser.profile.skinType,
          age: serverUser.profile.age,
          isPregnantOrNursing: serverUser.profile.isPregnantOrNursing,
          pregnancyStatus: serverUser.profile.pregnancyStatus,
          hasBarrierCondition: serverUser.profile.hasBarrierCondition,
          usingPrescriptionAcneMed: serverUser.profile.usingPrescriptionAcneMed,
          severity: serverUser.profile.severity,
          primaryFocus: serverUser.profile.primaryFocus,
          allergies: serverUser.profile.allergies || "",
        }
      : {
          skinType: userProfile?.skinType || "Normal",
          age: Number(userProfile?.age) || 20,
          isPregnantOrNursing: Boolean(userProfile?.isPregnantOrNursing),
          pregnancyStatus: userProfile?.pregnancyStatus,
          hasBarrierCondition: Boolean(userProfile?.hasBarrierCondition),
          usingPrescriptionAcneMed: Boolean(userProfile?.usingPrescriptionAcneMed),
          severity: userProfile?.severity || "BIASA",
          primaryFocus: userProfile?.primaryFocus || "",
          allergies: userProfile?.allergies || "",
        };

    if (catalogProducts.length === 0) {
      return NextResponse.json(
        { contextMode: "BEST_FIT", contextBanner: null, items: [], complementaryRoutine: null },
        { status: 200 }
      );
    }

    const matchIndex = buildIngredientMatchIndex(dictionary);

    const toSource = (p: (typeof catalogProducts)[number]): CatalogProductSource => {
      const reviewCount = p.reviews.length;
      const avgRating =
        reviewCount > 0
          ? p.reviews.reduce((acc, r) => acc + r.rating, 0) / reviewCount
          : 0;
      return {
        id: p.id,
        namaProduk: p.namaProduk,
        tipeProduk: p.tipeProduk as ProductTypeLiteral,
        gambarUrl: p.gambarUrl,
        tautanAfiliasi: p.tautanAfiliasi,
        komposisiAsli: p.komposisiAsli,
        fokusProduk: p.fokusProduk,
        isPinKreator: p.isPinKreator,
        masalahKulitPin: p.masalahKulitPin,
        catatanKreator: p.catatanKreator,
        targetSkinTypes: p.targetSkinTypes,
        tagKhusus: p.tagKhusus,
        linkedIngredientNames: p.ingredients.map((i) => i.ingredient.name),
        avgRating,
        reviewCount,
        reviews: p.reviews,
      };
    };

    const sameTypeProducts: CatalogProductSource[] = [];
    const crossCategoryProducts: CatalogProductSource[] = [];

    for (const p of catalogProducts) {
      const src = toSource(p);
      if (src.tipeProduk === typedProductType) {
        sameTypeProducts.push(src);
      } else {
        crossCategoryProducts.push(src);
      }
    }

    const output = buildRecommendationsV2({
      sameTypeProducts,
      crossCategoryProducts,
      ingredientsRaw,
      productType: typedProductType,
      profile: resolvedProfile,
      dictionary,
      matchIndex,
      evidenceBundle,
      analyzedContext: sanitizedContext,
    });

    return NextResponse.json(output, { status: 200 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat rekomendasi";
    return NextResponse.json({ message }, { status: 500 });
  }
}
