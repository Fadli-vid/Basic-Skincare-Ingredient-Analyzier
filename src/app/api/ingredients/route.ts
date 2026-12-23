// src/app/api/ingredients/route.ts
import { NextResponse } from "next/server";
import { IngredientType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { linkIngredientToExistingProducts } from "@/lib/ingredientMatcher";
import { invalidateIngredientDictionaryCache } from "@/lib/ingredientDictionaryCache";
import {
  canonicalizeInci,
  evaluateIngredientDuplicates,
  isGenericAliasDescriptor,
  stripParentheticals,
  toCompactInciKey,
  toStrippedCompactKey,
} from "@/lib/inciNormalizer";
import { splitAliases } from "@/lib/splitAliases";
import {
  isPotentAtLowDose,
  isStrictOnePercentMarker,
} from "@/lib/clinicalEvidence/inciPositionModel";

// BARIS AJAIB: Memaksa Next.js selalu mengambil data terbaru dari database (Anti-Cache)
export const dynamic = "force-dynamic"; 

const VALID_INGREDIENT_TYPES = new Set<string>(Object.values(IngredientType));

// 1. Mengambil data bahan (GET) — mendukung:
//    - ?autocomplete=true&q=...&limit=8 (saran cepat untuk editor komposisi)
//    - ?page=&limit= (paginasi server-side untuk dashboard admin)
//    - tanpa query (array penuh untuk kompatibilitas mundur)
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);

    // Mode autocomplete cepat untuk editor komposisi produk
    if (searchParams.get("autocomplete") === "true") {
      const qRaw = (searchParams.get("q") || "").trim();
      const q = canonicalizeInci(qRaw);
      const qStripped = stripParentheticals(q);
      const limit = Math.min(15, Math.max(1, Number.parseInt(searchParams.get("limit") || "8", 10) || 8));

      if (q.length < 2) {
        return NextResponse.json({ items: [] }, { status: 200 });
      }

      const searchVariants = Array.from(new Set([qRaw, q, qStripped].filter((v) => v.length >= 2)));

      const items = await prisma.ingredientDictionary.findMany({
        where: {
          OR: searchVariants.flatMap((variant) => [
            { name: { contains: variant, mode: "insensitive" } },
            { aliases: { contains: variant, mode: "insensitive" } },
          ]),
        },
        orderBy: [{ isKeyActive: "desc" }, { name: "asc" }],
        take: limit * 2,
        select: {
          id: true,
          name: true,
          aliases: true,
          type: true,
          isKeyActive: true,
          isVerified: true,
        },
      });

      // Prioritaskan nama yang diawali dengan query agar saran lebih relevan
      const qLower = q.toLowerCase();
      items.sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(qLower) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(qLower) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name);
      });

      return NextResponse.json({ items: items.slice(0, limit) }, { status: 200 });
    }

    const isPaginated = searchParams.has("page") || searchParams.has("limit");

    // Pertahankan respons array penuh untuk pemanggil lama (create, edit, reportbahan)
    if (!isPaginated) {
      const ingredients = await prisma.ingredientDictionary.findMany({
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(ingredients, { status: 200 });
    }

    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10));
    const search = (searchParams.get("search") || "").trim();
    const verified = searchParams.get("verified") || "ALL";
    const category = searchParams.get("category") || "ALL";
    const sort = searchParams.get("sort") || "NEWEST";

    const where: Prisma.IngredientDictionaryWhereInput = {};

    if (search) {
      const searchCanon = canonicalizeInci(search);
      const searchStripped = stripParentheticals(searchCanon);
      const searchVariants = Array.from(
        new Set([search, searchCanon, searchStripped].filter((v) => v.length > 0))
      );
      where.OR = searchVariants.flatMap((variant) => [
        { name: { contains: variant, mode: "insensitive" } },
        { aliases: { contains: variant, mode: "insensitive" } },
      ]);
    }

    if (verified === "VERIFIED") {
      where.isVerified = true;
    } else if (verified === "UNVERIFIED") {
      where.isVerified = false;
    }

    if (category === "HERO") {
      where.isKeyActive = true;
    } else if (category !== "ALL" && VALID_INGREDIENT_TYPES.has(category)) {
      where.isKeyActive = false;
      where.type = category as IngredientType;
    }

    let orderBy: Prisma.IngredientDictionaryOrderByWithRelationInput = { createdAt: "desc" };
    if (sort === "OLDEST") orderBy = { createdAt: "asc" };
    else if (sort === "A_Z") orderBy = { name: "asc" };
    else if (sort === "Z_A") orderBy = { name: "desc" };

    const hasFilter = Object.keys(where).length > 0;
    const [totalCount, verifiedCount, maybeFilteredCount] = await Promise.all([
      prisma.ingredientDictionary.count(),
      prisma.ingredientDictionary.count({ where: { isVerified: true } }),
      hasFilter ? prisma.ingredientDictionary.count({ where }) : Promise.resolve(null),
    ]);

    const filteredCount = maybeFilteredCount ?? totalCount;
    const totalPages = Math.max(1, Math.ceil(filteredCount / limit));
    const safePage = Math.min(page, totalPages);

    const items =
      filteredCount === 0
        ? []
        : await prisma.ingredientDictionary.findMany({
            where,
            orderBy,
            skip: (safePage - 1) * limit,
            take: limit,
            select: {
              id: true,
              name: true,
              aliases: true,
              type: true,
              functionalCategory: true,
              isKeyActive: true,
              isVerified: true,
              aiContext: true,
              _count: {
                select: {
                  products: true,
                },
              },
            },
          });

    const data = items.map(({ aiContext, _count, ...rest }) => ({
      ...rest,
      hasAiContext: Boolean(aiContext),
      productCount: _count.products,
    }));

    return NextResponse.json(
      {
        data,
        pagination: {
          page: safePage,
          limit,
          totalItems: filteredCount,
          totalPages,
        },
        stats: {
          total: totalCount,
          verified: verifiedCount,
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("GET Ingredients Error:", message);
    return NextResponse.json({ message: "Gagal mengambil data bahan" }, { status: 500 });
  }
}

// 2. Menambah bahan baru (POST)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    
    // Menangkap variabel baru dari form Admin (TERMASUK aiContext & flag posisi INCI)
    const { 
      name, aliases, type, functionalCategory, benefits, warnings, comedogenicRating, 
      safeForPregnancy, safeForSensitive, 
      isKeyActive, isLowDosePotent, isOnePercentMarker,
      strengthLevel, blacklistedSkinTypes, blacklistReason, targetFocus, blacklistPenalty,
      aiContext // <-- VARIABEL BARU
    } = body;

    // Cek jika nama kosong
    if (!name || name.trim() === "") {
      return NextResponse.json({ message: "Nama bahan tidak boleh kosong." }, { status: 400 });
    }

    const cleanName = canonicalizeInci(name);
    const cleanAliasesRaw = typeof aliases === "string" ? aliases.toLowerCase().trim() : null;

    // Guard Anti-Duplikasi Server-Side (Exact, Canonical, Variasi Kurung, Compact, & Konflik Alias)
    const existingRows = await prisma.ingredientDictionary.findMany({
      select: { id: true, name: true, aliases: true },
    });
    const dupCheck = evaluateIngredientDuplicates(
      { name: cleanName, aliases: cleanAliasesRaw },
      existingRows
    );
    if (dupCheck.hardConflicts.length > 0) {
      return NextResponse.json(
        {
          message: dupCheck.hardConflicts[0].message,
          conflicts: dupCheck.hardConflicts,
        },
        { status: 409 }
      );
    }

    const resolvedLowDosePotent =
      typeof isLowDosePotent === "boolean"
        ? isLowDosePotent
        : isPotentAtLowDose(cleanName, false);
    const resolvedOnePercentMarker =
      typeof isOnePercentMarker === "boolean"
        ? isOnePercentMarker
        : isStrictOnePercentMarker(cleanName, false);

    // Proses pembuatan data di Prisma dengan kolom baru
    const newIngredient = await prisma.ingredientDictionary.create({
      data: {
        name: cleanName,
        aliases: cleanAliasesRaw || null,
        type: type || "BASIC",
        functionalCategory: functionalCategory || "UMUM",
        benefits: benefits || "",
        warnings: warnings || null,
        comedogenicRating: Number(comedogenicRating) || 0,
        safeForPregnancy: Boolean(safeForPregnancy),
        safeForSensitive: Boolean(safeForSensitive),
        
        // --- DATA ARSITEKTUR V3 & V6.1 (POSISI INCI) ---
        isKeyActive: Boolean(isKeyActive),
        isLowDosePotent: resolvedLowDosePotent,
        isOnePercentMarker: resolvedOnePercentMarker,
        strengthLevel: Number(strengthLevel) || 1,
        blacklistedSkinTypes: blacklistedSkinTypes || null,
        blacklistReason: blacklistReason || null,
        blacklistPenalty: blacklistPenalty !== undefined ? blacklistPenalty : null,
        targetFocus: targetFocus || null,
        aiContext: aiContext || null, // <-- SIMPAN KE DATABASE
      },
    });

    // Auto-link bahan baru ke produk katalog yang sudah mencantumkan bahan ini
    let linkedProductsCount = 0;
    try {
      linkedProductsCount = await linkIngredientToExistingProducts(newIngredient.id);
    } catch (linkError) {
      console.error("[Auto-Link Bahan Baru] Gagal menautkan ke produk eksisting:", linkError);
    }

    // Auto-cleanup antrean UnknownIngredient yang cocok dengan bahan baru / aliasnya
    try {
      const keysToClean = new Set<string>(
        [toCompactInciKey(cleanName), toStrippedCompactKey(cleanName)].filter(Boolean)
      );
      if (cleanAliasesRaw) {
        for (const al of splitAliases(cleanAliasesRaw)) {
          if (isGenericAliasDescriptor(al)) continue;
          const k1 = toCompactInciKey(al);
          const k2 = toStrippedCompactKey(al);
          if (k1) keysToClean.add(k1);
          if (k2) keysToClean.add(k2);
        }
      }
      const pendingUnknowns = await prisma.unknownIngredient.findMany({
        where: { isReviewed: false },
        select: { id: true, name: true },
      });
      const idsToDelete = pendingUnknowns
        .filter(
          (u) =>
            keysToClean.has(toCompactInciKey(u.name)) ||
            keysToClean.has(toStrippedCompactKey(u.name))
        )
        .map((u) => u.id);
      if (idsToDelete.length > 0) {
        await prisma.unknownIngredient.deleteMany({
          where: { id: { in: idsToDelete } },
        });
      }
    } catch (cleanErr) {
      console.error("[Auto-Cleanup UnknownIngredient] Gagal membersihkan antrean:", cleanErr);
    }

    // Bersihkan cache kamus bahan (memori) & cache AI-Hybrid karena kamus bahan berubah
    invalidateIngredientDictionaryCache();
    await prisma.aiHybridCache.deleteMany({});
    console.log("[Invalidasi Cache] Seluruh cache AI-Hybrid dikosongkan karena penambahan bahan baru.");

    return NextResponse.json({ ...newIngredient, linkedProductsCount }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST Ingredient Error Detail:", error);

    // Mencegah duplikasi nama bahan
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ message: "Bahan dengan nama ini sudah ada di kamus." }, { status: 400 });
    }

    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ message: `Gagal menyimpan: ${message}` }, { status: 500 });
  }
}