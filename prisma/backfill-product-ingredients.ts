// prisma/backfill-product-ingredients.ts
// Script idempotent untuk memetakan komposisiAsli produk eksisting ke tabel ProductIngredient.
//
// Cara pakai:
//   npx tsx prisma/backfill-product-ingredients.ts --dry-run
//   npx tsx prisma/backfill-product-ingredients.ts
//   npx tsx prisma/backfill-product-ingredients.ts --report-unknowns

import { PrismaClient } from "@prisma/client";
import {
  buildIngredientMatchIndex,
  resolveIngredientsFromText,
  syncProductIngredientsTx,
} from "../src/lib/ingredientMatcher";

const BATCH_SIZE = 25;

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has("--dry-run");
  const reportUnknowns = args.has("--report-unknowns");

  const modeLabel = isDryRun
    ? "DRY-RUN (tidak menulis ke database)"
    : reportUnknowns
      ? "APPLY + REPORT UNKNOWNS (mengisi ProductIngredient & UnknownIngredient)"
      : "APPLY (mengisi ProductIngredient saja, tanpa menulis UnknownIngredient)";

  console.log("=========================================================");
  console.log("Backfill Relasi ProductCatalog <-> IngredientDictionary");
  console.log(`Mode: ${modeLabel}`);
  console.log("=========================================================\n");

  const prisma = new PrismaClient();

  try {
    const dictEntries = await prisma.ingredientDictionary.findMany({
      select: {
        id: true,
        name: true,
        aliases: true,
        type: true,
        isKeyActive: true,
        isVerified: true,
        targetFocus: true,
      },
    });
    const index = buildIngredientMatchIndex(dictEntries);
    const totalProducts = await prisma.productCatalog.count();

    console.log(`Kamus bahan dimuat : ${dictEntries.length} bahan`);
    console.log(`Total produk       : ${totalProducts} produk\n`);

    if (totalProducts === 0) {
      console.log("Tidak ada produk untuk diproses.");
      return;
    }

    let cursorId: string | undefined;
    let processedProducts = 0;
    let fullMatchProducts = 0;
    let totalTokens = 0;
    let totalMatchedRelations = 0;
    let totalExact = 0;
    let totalAlias = 0;
    let totalFuzzy = 0;
    const unknownFrequency = new Map<string, number>();

    while (true) {
      const batch = await prisma.productCatalog.findMany({
        take: BATCH_SIZE,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: "asc" },
        select: {
          id: true,
          namaProduk: true,
          komposisiAsli: true,
        },
      });

      if (batch.length === 0) break;

      for (const product of batch) {
        const resolved = resolveIngredientsFromText(product.komposisiAsli, index);
        processedProducts++;
        totalTokens += resolved.totalTokens;
        totalMatchedRelations += resolved.matched.length;

        for (const m of resolved.matched) {
          if (m.matchType === "EXACT") totalExact++;
          else if (m.matchType === "ALIAS") totalAlias++;
          else totalFuzzy++;
        }

        if (resolved.unknown.length === 0 && resolved.totalTokens > 0) {
          fullMatchProducts++;
        }

        for (const u of resolved.unknown) {
          if (u.rawName.length >= 2 && u.rawName.length <= 45) {
            unknownFrequency.set(u.rawName, (unknownFrequency.get(u.rawName) ?? 0) + 1);
          }
        }

        if (!isDryRun) {
          await prisma.$transaction(async (tx) => {
            await syncProductIngredientsTx(tx, product.id, product.komposisiAsli, index, {
              replaceExisting: true,
              reportUnknowns,
            });
          });
        }
      }

      cursorId = batch[batch.length - 1].id;
      console.log(`Progres: ${processedProducts}/${totalProducts} produk diproses...`);
      if (batch.length < BATCH_SIZE) break;
    }

    const sortedUnknowns = Array.from(unknownFrequency.entries()).sort((a, b) => b[1] - a[1]);
    const coveragePct =
      totalTokens > 0 ? ((totalMatchedRelations / totalTokens) * 100).toFixed(1) : "0.0";

    console.log("\n=========================================================");
    console.log("RINGKASAN HASIL");
    console.log("=========================================================");
    console.log(`Produk diproses            : ${processedProducts}`);
    console.log(`Produk 100% bahan cocok    : ${fullMatchProducts}/${processedProducts}`);
    console.log(`Total token komposisi      : ${totalTokens}`);
    console.log(`Total relasi terpetakan    : ${totalMatchedRelations} (${coveragePct}% dari token)`);
    console.log(`  - Exact INCI             : ${totalExact}`);
    console.log(`  - Alias                  : ${totalAlias}`);
    console.log(`  - Fuzzy                  : ${totalFuzzy}`);
    console.log(`Bahan asing unik ditemukan : ${sortedUnknowns.length}`);

    if (sortedUnknowns.length > 0) {
      const previewLimit = 30;
      console.log(`\nTop ${Math.min(previewLimit, sortedUnknowns.length)} bahan asing (nama : jumlah produk):`);
      for (const [name, count] of sortedUnknowns.slice(0, previewLimit)) {
        console.log(`  - ${name} (${count}x)`);
      }
      if (sortedUnknowns.length > previewLimit) {
        console.log(`  ... dan ${sortedUnknowns.length - previewLimit} bahan asing lainnya.`);
      }
    }

    if (isDryRun) {
      console.log("\n[DRY-RUN] Tidak ada perubahan yang ditulis ke database.");
      console.log("Jalankan tanpa --dry-run untuk menyimpan relasi ProductIngredient.");
    } else {
      const dbRelationCount = await prisma.productIngredient.count();
      console.log(`\n[SELESAI] Total baris ProductIngredient di database: ${dbRelationCount}`);
      if (!reportUnknowns && sortedUnknowns.length > 0) {
        console.log(
          "Catatan: Bahan asing di atas BELUM dimasukkan ke UnknownIngredient. Tambahkan flag --report-unknowns jika ingin mengirimnya ke Pusat Tinjauan."
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Backfill gagal:", err);
  process.exit(1);
});
