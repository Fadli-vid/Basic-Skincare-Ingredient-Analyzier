// src/app/api/admin/products/route.ts
import { NextResponse } from "next/server";
import { Prisma, ProductType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";
import {
  loadIngredientMatchIndex,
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

    // Mode 4: Paginasi server-side
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10)
    );
    const search = (searchParams.get("search") || "").trim();
    const category = searchParams.get("category") || "ALL";
    const skinType = (searchParams.get("skinType") || "ALL").trim();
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

    const hasFilter = Object.keys(where).length > 0;
    const [totalCount, maybeFilteredCount] = await Promise.all([
      prisma.productCatalog.count(),
      hasFilter ? prisma.productCatalog.count({ where }) : Promise.resolve(null),
    ]);

    const filteredCount = maybeFilteredCount ?? totalCount;
    const totalPages = Math.max(1, Math.ceil(filteredCount / limit));
    const safePage = Math.min(page, totalPages);

    const rows =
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

    const data = rows.map(({ komposisiAsli, _count, ...rest }) => {
      const totalIngredientCount = komposisiAsli ? ekstrakDaftarBahan(komposisiAsli).length : 0;
      return {
        ...rest,
        linkedIngredientCount: _count.ingredients,
        totalIngredientCount,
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
