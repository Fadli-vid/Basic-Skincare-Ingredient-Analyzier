// src/app/api/admin/products/route.ts
import { NextResponse } from "next/server";
import { Prisma, ProductType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getIngredientDictionaryLite } from "@/lib/ingredientDictionaryCache";
import {
  buildIngredientMatchIndex,
  classifyUnknownTokens,
  loadIngredientMatchIndex,
  resolveIngredientsFromText,
  syncProductIngredientsTx,
} from "@/lib/ingredientMatcher";

// Mencegah Next.js melakukan cache agar tabel admin selalu menampilkan data terbaru
export const dynamic = "force-dynamic";

const VALID_PRODUCT_TYPES = new Set<string>(Object.values(ProductType));

// ========================================================
// 1. POST: Menyimpan data produk baru ke Katalog + Sinkronisasi Relasi Bahan
// ========================================================
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      namaProduk,
      tipeProduk,
      gambarUrl,
      tautanAfiliasi,
      komposisiAsli,
      fokusProduk,
      isPinKreator,
      masalahKulitPin,
      catatanKreator,
      targetSkinTypes,
      tagKhusus,
      pendingProductId,
    } = body;

    if (!namaProduk || !tipeProduk || !komposisiAsli) {
      return NextResponse.json(
        { message: "Data produk tidak lengkap (Nama, Tipe, dan Komposisi wajib diisi)" },
        { status: 400 }
      );
    }

    const dictIndex = await loadIngredientMatchIndex();

    const { newProduct, ingredientSync } = await prisma.$transaction(async (tx) => {
      const created = await tx.productCatalog.create({
        data: {
          namaProduk: String(namaProduk).trim(),
          tipeProduk,
          gambarUrl: gambarUrl || "",
          tautanAfiliasi: tautanAfiliasi || "",
          komposisiAsli,
          fokusProduk: fokusProduk || "",
          isPinKreator: Boolean(isPinKreator),
          masalahKulitPin: masalahKulitPin || null,
          catatanKreator: catatanKreator || null,
          targetSkinTypes: targetSkinTypes || null,
          tagKhusus: tagKhusus || null,
        },
      });

      const syncSummary = await syncProductIngredientsTx(
        tx,
        created.id,
        komposisiAsli,
        dictIndex,
        {
          replaceExisting: false,
          reportUnknowns: true,
        }
      );

      // Jika berasal dari antrean Pusat Tinjauan Produk, tandai sudah ditinjau
      if (typeof pendingProductId === "string" && pendingProductId.trim()) {
        await tx.unknownProduct.updateMany({
          where: { id: pendingProductId.trim() },
          data: { isReviewed: true },
        });
      }

      return { newProduct: created, ingredientSync: syncSummary };
    });

    return NextResponse.json(
      {
        message: "Produk berhasil ditambahkan ke katalog",
        data: newProduct,
        ingredientSync,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("POST Product Error:", message);
    return NextResponse.json({ message: "Gagal menyimpan produk ke sistem" }, { status: 500 });
  }
}

// ========================================================
// 2. GET: Mengambil data produk untuk Dasbor Admin
// Mendukung:
//   - ?id=<productId> (1 detail produk untuk halaman edit)
//   - ?checkDuplicate=<nama>&excludeId=<id> (cek duplikasi nama ringan)
//   - ?page=&limit=&search=&category=&skinType=&sort= (paginasi server-side)
//   - tanpa query (array penuh untuk kompatibilitas mundur)
// ========================================================
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);

    // Mode 1: Ambil 1 produk berdasarkan ID (untuk halaman Edit)
    const idParam = searchParams.get("id");
    if (idParam) {
      const product = await prisma.productCatalog.findUnique({
        where: { id: idParam },
        include: {
          ingredients: {
            orderBy: { orderIndex: "asc" },
            select: {
              orderIndex: true,
              rawName: true,
              ingredient: {
                select: {
                  id: true,
                  name: true,
                  type: true,
                  isKeyActive: true,
                  isVerified: true,
                },
              },
            },
          },
        },
      });

      if (!product) {
        return NextResponse.json({ message: "Produk tidak ditemukan" }, { status: 404 });
      }

      return NextResponse.json(product, { status: 200 });
    }

    // Mode 2: Cek duplikasi nama produk (ringan, maksimal 5 hasil)
    const checkDuplicate = searchParams.get("checkDuplicate");
    if (checkDuplicate !== null) {
      const q = checkDuplicate.trim();
      const excludeId = searchParams.get("excludeId") || undefined;

      if (q.length < 3) {
        return NextResponse.json({ items: [] }, { status: 200 });
      }

      const items = await prisma.productCatalog.findMany({
        where: {
          namaProduk: { contains: q, mode: "insensitive" },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        take: 5,
        orderBy: { namaProduk: "asc" },
        select: {
          id: true,
          namaProduk: true,
          tipeProduk: true,
        },
      });

      return NextResponse.json({ items }, { status: 200 });
    }

    const isPaginated = searchParams.has("page") || searchParams.has("limit");

    // Mode 3: Pertahankan respons array penuh untuk pemanggil lama
    if (!isPaginated) {
      const products = await prisma.productCatalog.findMany({
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(products, { status: 200 });
    }

    // Mode 4: Paginasi server-side (mendukung filter coverage=ALL|INCOMPLETE|COMPLETE)
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10)
    );
    const search = (searchParams.get("search") || "").trim();
    const category = searchParams.get("category") || "ALL";
    const skinType = (searchParams.get("skinType") || "ALL").trim();
    const coverage = (searchParams.get("coverage") || "ALL").toUpperCase();
    const sort = searchParams.get("sort") || "NEWEST";

    const where: Prisma.ProductCatalogWhereInput = {};

    if (search) {
      where.OR = [
        { namaProduk: { contains: search, mode: "insensitive" } },
        { fokusProduk: { contains: search, mode: "insensitive" } },
        { tagKhusus: { contains: search, mode: "insensitive" } },
      ];
    }

    if (category !== "ALL" && VALID_PRODUCT_TYPES.has(category)) {
      where.tipeProduk = category as ProductType;
    }

    if (skinType && skinType !== "ALL") {
      where.targetSkinTypes = { contains: skinType, mode: "insensitive" };
    }

    let orderBy: Prisma.ProductCatalogOrderByWithRelationInput[] = [{ createdAt: "desc" }];
    if (sort === "OLDEST") orderBy = [{ createdAt: "asc" }];
    else if (sort === "A_Z") orderBy = [{ namaProduk: "asc" }];
    else if (sort === "Z_A") orderBy = [{ namaProduk: "desc" }];
    else if (sort === "PINNED") orderBy = [{ isPinKreator: "desc" }, { createdAt: "desc" }];

    // Muat kamus ringan dari cache memori (5 menit) untuk analisis cakupan akurat tanpa N+1
    const dictLite = await getIngredientDictionaryLite();
    const matchIndex = buildIngredientMatchIndex(dictLite);

    const hasBaseFilter = Object.keys(where).length > 0;
    const isCoverageFiltered = coverage === "INCOMPLETE" || coverage === "COMPLETE";

    let totalCount = 0;
    let filteredCount = 0;
    let totalPages = 1;
    let safePage = page;

    type ProductRow = {
      id: string;
      namaProduk: string;
      tipeProduk: ProductType;
      gambarUrl: string;
      tautanAfiliasi: string;
      fokusProduk: string;
      isPinKreator: boolean;
      targetSkinTypes: string | null;
      tagKhusus: string | null;
      komposisiAsli: string;
      _count: { ingredients: number };
    };

    let rows: ProductRow[] = [];

    if (isCoverageFiltered) {
      const [allCount, candidateRows] = await Promise.all([
        prisma.productCatalog.count(),
        prisma.productCatalog.findMany({
          where,
          orderBy,
          select: {
            id: true,
            komposisiAsli: true,
            _count: { select: { ingredients: true } },
          },
        }),
      ]);
      totalCount = allCount;

      const matchedIds: string[] = [];
      for (const candidate of candidateRows) {
        const resolved = resolveIngredientsFromText(candidate.komposisiAsli || "", matchIndex);
        const classified = classifyUnknownTokens(resolved.unknown.map((u) => u.rawName));
        const hasMissing =
          classified.reportable.length > 0 ||
          classified.ignoredGeneric.length > 0 ||
          candidate._count.ingredients !== resolved.matched.length;

        if (coverage === "INCOMPLETE" && hasMissing) {
          matchedIds.push(candidate.id);
        } else if (coverage === "COMPLETE" && !hasMissing && resolved.totalTokens > 0) {
          matchedIds.push(candidate.id);
        }
      }

      filteredCount = matchedIds.length;
      totalPages = Math.max(1, Math.ceil(filteredCount / limit));
      safePage = Math.min(page, totalPages);
      const pageIds = matchedIds.slice((safePage - 1) * limit, safePage * limit);

      if (pageIds.length > 0) {
        const fetchedRows = await prisma.productCatalog.findMany({
          where: { id: { in: pageIds } },
          select: {
            id: true,
            namaProduk: true,
            tipeProduk: true,
            gambarUrl: true,
            tautanAfiliasi: true,
            fokusProduk: true,
            isPinKreator: true,
            targetSkinTypes: true,
            tagKhusus: true,
            komposisiAsli: true,
            _count: { select: { ingredients: true } },
          },
        });
        const rowMap = new Map(fetchedRows.map((r) => [r.id, r]));
        rows = pageIds.map((id) => rowMap.get(id)).filter((r): r is ProductRow => Boolean(r));
      }
    } else {
      const [allCount, maybeFilteredCount] = await Promise.all([
        prisma.productCatalog.count(),
        hasBaseFilter ? prisma.productCatalog.count({ where }) : Promise.resolve(null),
      ]);
      totalCount = allCount;
      filteredCount = maybeFilteredCount ?? allCount;
      totalPages = Math.max(1, Math.ceil(filteredCount / limit));
      safePage = Math.min(page, totalPages);

      rows =
        filteredCount === 0
          ? []
          : await prisma.productCatalog.findMany({
              where,
              orderBy,
              skip: (safePage - 1) * limit,
              take: limit,
              select: {
                id: true,
                namaProduk: true,
                tipeProduk: true,
                gambarUrl: true,
                tautanAfiliasi: true,
                fokusProduk: true,
                isPinKreator: true,
                targetSkinTypes: true,
                tagKhusus: true,
                komposisiAsli: true,
                _count: {
                  select: {
                    ingredients: true,
                  },
                },
              },
            });
    }

    // Resolve hanya untuk maks 10 baris halaman aktif + 1 query batched cek status di UnknownIngredient
    const resolvedPerRow = rows.map((row) => {
      const resolved = resolveIngredientsFromText(row.komposisiAsli || "", matchIndex);
      const classified = classifyUnknownTokens(resolved.unknown.map((u) => u.rawName));
      return { row, resolved, classified };
    });

    const pageUnknownNames = Array.from(
      new Set(resolvedPerRow.flatMap((entry) => entry.classified.reportable))
    );

    const existingReviewRows =
      pageUnknownNames.length > 0
        ? await prisma.unknownIngredient.findMany({
            where: {
              isReviewed: false,
              name: { in: pageUnknownNames },
            },
            select: { name: true },
          })
        : [];
    const inReviewSet = new Set(existingReviewRows.map((r) => r.name.toLowerCase()));

    const data = resolvedPerRow.map(({ row, resolved, classified }) => {
      const { komposisiAsli: _omitKomposisi, _count, ...rest } = row;
      void _omitKomposisi;

      const linkedIngredientCount = _count.ingredients;
      const resolvedMatchedCount = resolved.matched.length;
      const unknownIngredientCount = classified.reportable.length;
      const genericTokenCount = classified.ignoredGeneric.length;
      const totalUniqueValidCount = resolvedMatchedCount + unknownIngredientCount;
      const uniqueRawTokenCount = resolvedMatchedCount + resolved.unknown.length;
      const duplicateTokenCount = Math.max(0, resolved.totalTokens - uniqueRawTokenCount);
      const needsResync = linkedIngredientCount !== resolvedMatchedCount;

      const unknownIngredients = [
        ...classified.reportable.map((name) => ({
          name,
          inReviewQueue: inReviewSet.has(name.toLowerCase()),
          isGenericNoise: false,
        })),
        ...classified.ignoredGeneric.map((name) => ({
          name,
          inReviewQueue: false,
          isGenericNoise: true,
        })),
      ];

      return {
        ...rest,
        linkedIngredientCount,
        resolvedMatchedCount,
        totalIngredientCount: totalUniqueValidCount,
        unknownIngredientCount,
        genericTokenCount,
        duplicateTokenCount,
        needsResync,
        unknownIngredients,
      };
    });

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
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("GET Products Error:", message);
    return NextResponse.json({ message: "Gagal mengambil data produk" }, { status: 500 });
  }
}

// ========================================================
// 3. DELETE: Menghapus produk dari Katalog
// ========================================================
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ message: "ID produk tidak ditemukan" }, { status: 400 });
    }

    await prisma.productCatalog.delete({
      where: { id },
    });

    return NextResponse.json({ message: "Produk berhasil dihapus dari katalog" }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("DELETE Product Error:", message);
    return NextResponse.json({ message: "Gagal menghapus produk" }, { status: 500 });
  }
}

// ========================================================
// 4. PUT: Memperbarui data produk + Sinkronisasi Ulang Relasi Bahan
// ========================================================
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const {
      id,
      namaProduk,
      tipeProduk,
      gambarUrl,
      tautanAfiliasi,
      komposisiAsli,
      fokusProduk,
      isPinKreator,
      masalahKulitPin,
      catatanKreator,
      targetSkinTypes,
      tagKhusus,
    } = body;

    if (!id) {
      return NextResponse.json(
        { message: "Identitas (ID) produk tidak ditemukan." },
        { status: 400 }
      );
    }

    const dictIndex = await loadIngredientMatchIndex();

    const { updatedProduct, ingredientSync } = await prisma.$transaction(async (tx) => {
      const updated = await tx.productCatalog.update({
        where: { id },
        data: {
          namaProduk: String(namaProduk).trim(),
          tipeProduk,
          gambarUrl: gambarUrl || "",
          tautanAfiliasi: tautanAfiliasi || "",
          komposisiAsli,
          fokusProduk: fokusProduk || "",
          isPinKreator: Boolean(isPinKreator),
          masalahKulitPin: masalahKulitPin || null,
          catatanKreator: catatanKreator || null,
          targetSkinTypes: targetSkinTypes || null,
          tagKhusus: tagKhusus || null,
        },
      });

      const syncSummary = await syncProductIngredientsTx(tx, id, komposisiAsli, dictIndex, {
        replaceExisting: true,
        reportUnknowns: true,
      });

      return { updatedProduct: updated, ingredientSync: syncSummary };
    });

    return NextResponse.json(
      {
        message: "Perubahan data produk berhasil disimpan.",
        data: updatedProduct,
        ingredientSync,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("PUT Product Error:", message);
    return NextResponse.json(
      { message: "Gagal memperbarui data produk di sistem." },
      { status: 500 }
    );
  }
}
