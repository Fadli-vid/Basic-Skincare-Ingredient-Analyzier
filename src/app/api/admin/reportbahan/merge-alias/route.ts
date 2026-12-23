// src/app/api/admin/reportbahan/merge-alias/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { splitAliases, splitAliasesRaw } from "@/lib/splitAliases";
import {
  canonicalizeInci,
  toCompactInciKey,
  toStrippedCompactKey,
} from "@/lib/inciNormalizer";
import { linkIngredientToExistingProducts } from "@/lib/ingredientMatcher";
import { invalidateIngredientDictionaryCache } from "@/lib/ingredientDictionaryCache";

export const dynamic = "force-dynamic";

/**
 * Menggabungkan 1 laporan UnknownIngredient sebagai alias baru pada bahan INCI eksisting.
 * - Mencegah duplikasi alias & nama bahan sendiri
 * - Otomatis menghapus laporan bahan asing terkait dari antrean
 * - Otomatis menautkan produk katalog yang mencantumkan variasi nama tersebut
 * - Mengosongkan cache kamus & AI-Hybrid serta mencatat AdminLog
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const unknownId = typeof body.unknownId === "string" ? body.unknownId.trim() : "";
    const targetIngredientId =
      typeof body.targetIngredientId === "string" ? body.targetIngredientId.trim() : "";
    const adminName = typeof body.adminName === "string" ? body.adminName.trim() : "";
    const adminRole = typeof body.adminRole === "string" ? body.adminRole.trim() : "ADMIN";

    if (!unknownId || !targetIngredientId) {
      return NextResponse.json(
        { message: "ID bahan asing dan bahan tujuan wajib diisi." },
        { status: 400 }
      );
    }

    const [unknownRow, targetIngredient] = await Promise.all([
      prisma.unknownIngredient.findUnique({ where: { id: unknownId } }),
      prisma.ingredientDictionary.findUnique({ where: { id: targetIngredientId } }),
    ]);

    if (!unknownRow) {
      return NextResponse.json(
        { message: "Laporan bahan asing tidak ditemukan atau sudah diproses." },
        { status: 404 }
      );
    }

    if (!targetIngredient) {
      return NextResponse.json(
        { message: "Bahan INCI tujuan tidak ditemukan di kamus." },
        { status: 404 }
      );
    }

    const aliasToAdd = canonicalizeInci(unknownRow.name);
    const aliasCompact = toCompactInciKey(aliasToAdd);
    const targetCompact = toCompactInciKey(targetIngredient.name);

    const existingAliasRawList = splitAliasesRaw(targetIngredient.aliases);
    const existingAliasCompactSet = new Set<string>(
      splitAliases(targetIngredient.aliases).map(toCompactInciKey).filter(Boolean)
    );

    let aliasAdded = false;
    let updatedAliasesStr = targetIngredient.aliases;

    if (aliasToAdd && aliasCompact !== targetCompact && !existingAliasCompactSet.has(aliasCompact)) {
      const nextAliases = [...existingAliasRawList, aliasToAdd];
      updatedAliasesStr = nextAliases.join("; ");
      await prisma.ingredientDictionary.update({
        where: { id: targetIngredient.id },
        data: { aliases: updatedAliasesStr },
      });
      aliasAdded = true;
    }

    // Hapus baris UnknownIngredient ini + duplikat lain yang ekuivalen di antrean
    const keysToClean = new Set<string>(
      [aliasCompact, toStrippedCompactKey(aliasToAdd)].filter(Boolean)
    );
    const pendingUnknowns = await prisma.unknownIngredient.findMany({
      where: { isReviewed: false },
      select: { id: true, name: true },
    });
    const idsToDelete = Array.from(
      new Set([
        unknownRow.id,
        ...pendingUnknowns
          .filter(
            (u) =>
              keysToClean.has(toCompactInciKey(u.name)) ||
              keysToClean.has(toStrippedCompactKey(u.name))
          )
          .map((u) => u.id),
      ])
    );

    await prisma.unknownIngredient.deleteMany({
      where: { id: { in: idsToDelete } },
    });

    // Reset cache & auto-link produk katalog yang memakai variasi nama ini
    invalidateIngredientDictionaryCache();
    let linkedProductsCount = 0;
    try {
      linkedProductsCount = await linkIngredientToExistingProducts(targetIngredient.id);
    } catch (linkErr) {
      console.error("[Merge Alias] Gagal auto-link ke produk eksisting:", linkErr);
    }

    await prisma.aiHybridCache.deleteMany({});

    // Catat log aktivitas admin
    if (adminName) {
      try {
        await prisma.adminLog.create({
          data: {
            adminName,
            adminEmail: adminName,
            adminRole: adminRole || "ADMIN",
            action: "UPDATE",
            entity: "INGREDIENT",
            details: aliasAdded
              ? `Menjadikan bahan asing "${aliasToAdd}" sebagai alias dari "${targetIngredient.name}" (${linkedProductsCount} produk tertaut).`
              : `Menyelesaikan bahan asing "${aliasToAdd}" karena sudah tercakup pada "${targetIngredient.name}".`,
          },
        });
      } catch (logErr) {
        console.error("[Merge Alias] Gagal mencatat AdminLog:", logErr);
      }
    }

    return NextResponse.json(
      {
        message: aliasAdded
          ? `"${aliasToAdd}" berhasil ditambahkan sebagai alias "${targetIngredient.name}"${linkedProductsCount > 0 ? ` (${linkedProductsCount} produk katalog otomatis tertaut)` : ""}.`
          : `"${aliasToAdd}" sudah tercakup pada "${targetIngredient.name}" dan antrean telah dibersihkan.`,
        targetId: targetIngredient.id,
        targetName: targetIngredient.name,
        addedAlias: aliasToAdd,
        aliasAdded,
        cleanedUnknownCount: idsToDelete.length,
        linkedProductsCount,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Merge Alias Error:", message);
    return NextResponse.json(
      { message: `Gagal menggabungkan alias: ${message}` },
      { status: 500 }
    );
  }
}
