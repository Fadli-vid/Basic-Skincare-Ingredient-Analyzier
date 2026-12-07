// src/app/api/admin/reportproduk/route.ts
import { NextResponse } from "next/server";
import { Prisma, ProductType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";
import { normalizeProductName } from "@/lib/ingredientMatcher";

export const dynamic = "force-dynamic";

const VALID_PRODUCT_TYPES = new Set<string>(Object.values(ProductType));

function getPendingOrderBy(sort: string): Prisma.UnknownProductOrderByWithRelationInput[] {
  if (sort === "NEWEST") return [{ createdAt: "desc" }, { id: "asc" }];
  if (sort === "OLDEST") return [{ createdAt: "asc" }, { id: "asc" }];
  if (sort === "A_Z") return [{ namaProduk: "asc" }];
  return [{ reportCount: "desc" }, { createdAt: "desc" }];
}

// ========================================================
// 1. GET: Daftar antrean produk baru (paginated) atau 1 detail (?id=)
// ========================================================
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);

    // Mode 1: Ambil 1 produk pending berdasarkan ID (untuk auto-prefill /admin/products/create)
    const idParam = searchParams.get("id");
    if (idParam) {
      const pending = await prisma.unknownProduct.findUnique({
        where: { id: idParam },
        select: {
          id: true,
          namaProduk: true,
          tipeProduk: true,
          komposisiAsli: true,
          reportCount: true,
          isReviewed: true,
          createdAt: true,
        },
      });

      if (!pending) {
        return NextResponse.json({ message: "Produk tinjauan tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json(pending, { status: 200 });
    }

    // Mode 2: Paginasi server-side untuk tab Produk Baru di Pusat Tinjauan
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10)
    );
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const typeFilter = (searchParams.get("type") || "ALL").toUpperCase();
    const sort = searchParams.get("sort") || "MOST_REPORTED";
    const orderBy = getPendingOrderBy(sort);

    // Muat nama produk katalog (ringan) agar produk yang sudah masuk katalog tidak tampil lagi
    const [catalogNames, rawPending] = await Promise.all([
      prisma.productCatalog.findMany({
        select: { namaProduk: true },
      }),
      prisma.unknownProduct.findMany({
        where: { isReviewed: false },
        orderBy,
        select: {
          id: true,
          normalizedName: true,
          namaProduk: true,
          tipeProduk: true,
        },
      }),
    ]);

    const existingCatalogSet = new Set(
      catalogNames.map((p) => normalizeProductName(p.namaProduk))
    );

    const activePending = rawPending.filter(
      (item) => !existingCatalogSet.has(item.normalizedName)
    );

    const matchingPending = activePending.filter((item) => {
      if (typeFilter !== "ALL" && VALID_PRODUCT_TYPES.has(typeFilter)) {
        if (item.tipeProduk !== typeFilter) return false;
      }
      if (search && !item.namaProduk.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });

    const totalItems = matchingPending.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const pageIds = matchingPending
      .slice((safePage - 1) * limit, safePage * limit)
      .map((item) => item.id);

    const pageRows =
      pageIds.length === 0
        ? []
        : await prisma.unknownProduct.findMany({
            where: { id: { in: pageIds } },
            orderBy,
            select: {
              id: true,
              namaProduk: true,
              tipeProduk: true,
              komposisiAsli: true,
              reportCount: true,
              analyzedBy: true,
              createdAt: true,
              updatedAt: true,
            },
          });

    const items = pageRows.map((row) => ({
      ...row,
      ingredientCount: ekstrakDaftarBahan(row.komposisiAsli).length,
    }));

    return NextResponse.json(
      {
        items,
        pagination: {
          page: safePage,
          limit,
          totalItems,
          totalPages,
        },
        stats: {
          totalPending: activePending.length,
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("GET Report Produk Error:", message);
    return NextResponse.json(
      { message: "Gagal mengambil data tinjauan produk baru" },
      { status: 500 }
    );
  }
}

// ========================================================
// 2. PATCH: Klaim, lepas klaim, atau tandai sudah ditinjau
// ========================================================
export async function PATCH(req: Request) {
  try {
    const { id, action, adminName } = await req.json();

    if (!id || !action) {
      return NextResponse.json({ message: "Data tidak lengkap" }, { status: 400 });
    }

    let data: Prisma.UnknownProductUpdateInput;
    if (action === "claim") {
      data = { analyzedBy: adminName || "Admin", analyzedAt: new Date() };
    } else if (action === "unclaim") {
      data = { analyzedBy: null, analyzedAt: null };
    } else if (action === "review") {
      data = { isReviewed: true, analyzedBy: null, analyzedAt: null };
    } else {
      return NextResponse.json({ message: "Aksi tidak valid" }, { status: 400 });
    }

    await prisma.unknownProduct.update({
      where: { id },
      data,
    });

    return NextResponse.json({ message: "Status tinjauan produk diperbarui" }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("PATCH Report Produk Error:", message);
    return NextResponse.json(
      { message: "Gagal memperbarui status tinjauan produk" },
      { status: 500 }
    );
  }
}

// ========================================================
// 3. DELETE: Abaikan / hapus produk dari antrean tinjauan
// ========================================================
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ message: "ID produk tinjauan tidak ditemukan" }, { status: 400 });
    }

    await prisma.unknownProduct.delete({
      where: { id },
    });

    return NextResponse.json({ message: "Antrean produk berhasil dihapus" }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("DELETE Report Produk Error:", message);
    return NextResponse.json({ message: "Gagal menghapus antrean produk" }, { status: 500 });
  }
}
