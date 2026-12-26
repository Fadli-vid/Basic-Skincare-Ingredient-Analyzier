// src/app/api/admin/products/sync-unknowns/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncProductsToUnknownQueue } from "@/lib/ingredientMatcher";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const scope = body?.scope === "SINGLE" ? "SINGLE" : "ALL";
    const productId =
      scope === "SINGLE" && typeof body?.productId === "string" && body.productId.trim()
        ? body.productId.trim()
        : undefined;

    if (scope === "SINGLE" && !productId) {
      return NextResponse.json(
        { message: "ID produk wajib diisi untuk sinkronisasi per produk." },
        { status: 400 }
      );
    }

    const result = await syncProductsToUnknownQueue({
      productId,
      reportUnknowns: true,
    });

    // Catat log aktivitas admin (non-blocking)
    try {
      const adminName = typeof body?.adminName === "string" && body.adminName.trim()
        ? body.adminName.trim()
        : "Admin";
      const adminRole = typeof body?.adminRole === "string" && body.adminRole.trim()
        ? body.adminRole.trim()
        : "ADMIN";

      await prisma.adminLog.create({
        data: {
          adminName,
          adminEmail: adminName,
          adminRole,
          action: "UPDATE",
          entity: "PRODUCT",
          details:
            scope === "SINGLE"
              ? `Sinkronisasi relasi bahan 1 produk (${productId}): +${result.totalLinksCreated}/-${result.totalLinksRemoved} relasi, ${result.reportedUnknownCount} bahan asing dikirim ke Pusat Tinjauan.`
              : `Sinkronisasi katalog penuh (${result.syncedProductsCount} produk): ${result.updatedLinksProductsCount} produk diperbarui relasinya (+${result.totalLinksCreated}/-${result.totalLinksRemoved}), ${result.reportedUnknownCount} bahan asing unik dikirim ke Pusat Tinjauan, ${result.ignoredGenericCount} potongan generik disaring.`,
        },
      });
    } catch (logErr) {
      console.warn("[sync-unknowns] Gagal mencatat AdminLog:", logErr);
    }

    return NextResponse.json(
      {
        message:
          scope === "SINGLE"
            ? "Relasi bahan produk disinkronkan dan bahan asing telah dikirim ke Pusat Tinjauan."
            : "Sinkronisasi seluruh katalog berhasil dijalankan.",
        ...result,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("POST /api/admin/products/sync-unknowns Error:", message);
    return NextResponse.json(
      { message: "Gagal menjalankan sinkronisasi bahan katalog." },
      { status: 500 }
    );
  }
}
