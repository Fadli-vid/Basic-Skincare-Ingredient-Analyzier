// scripts/audit-ingredient-duplicates.ts
// Script Audit Dry-Run untuk Kamus Bahan & Pusat Tinjauan.
// Default: READ-ONLY (tidak mengubah data DB apa pun).
// Jalankan: npx tsx scripts/audit-ingredient-duplicates.ts

import { PrismaClient } from "@prisma/client";
import { splitAliases, splitAliasesRaw } from "../src/lib/splitAliases";
import {
  buildInciSearchTerms,
  canonicalizeInci,
  findBestExistingCandidate,
  isGenericAliasDescriptor,
  stripParentheticals,
  toCompactInciKey,
  toStrippedCompactKey,
} from "../src/lib/inciNormalizer";
import {
  buildIngredientMatchIndex,
  matchSingleToken,
} from "../src/lib/ingredientMatcher";

const prisma = new PrismaClient();

async function main() {
  const ingredients = await prisma.ingredientDictionary.findMany({
    select: {
      id: true,
      name: true,
      aliases: true,
      type: true,
      isVerified: true,
      isKeyActive: true,
      _count: { select: { products: true } },
    },
    orderBy: { name: "asc" },
  });

  const unknowns = await prisma.unknownIngredient.findMany({
    where: { isReviewed: false },
    select: { id: true, name: true, reportCount: true },
    orderBy: { reportCount: "desc" },
  });

  console.log("==============================================================");
  console.log("  AUDIT KAMUS BAHAN & PUSAT TINJAUAN (DRY-RUN / READ-ONLY)");
  console.log("==============================================================");
  console.log(`Total IngredientDictionary : ${ingredients.length}`);
  console.log(`Total UnknownIngredient    : ${unknowns.length}`);

  // 1. Cek baris kembar berdasarkan canonical / stripped-parenthesis / compact key pada NAMA UTAMA
  const byStrippedCompact = new Map<string, typeof ingredients>();
  for (const row of ingredients) {
    const key = toStrippedCompactKey(row.name);
    if (!key) continue;
    if (!byStrippedCompact.has(key)) byStrippedCompact.set(key, []);
    byStrippedCompact.get(key)!.push(row);
  }

  const nameDuplicates = Array.from(byStrippedCompact.entries()).filter(
    ([, rows]) => rows.length > 1
  );

  console.log(`\n[1] PASANGAN BAHAN KEMBAR (Nama sama jika kurung/spasi/tanda baca disamakan): ${nameDuplicates.length}`);
  for (const [key, rows] of nameDuplicates) {
    console.log(`  • Key "${key}":`);
    for (const r of rows) {
      console.log(
        `      - "${r.name}" [${r.type}, verified=${r.isVerified}, dipakai=${r._count.products} produk, id=${r.id}]`
      );
    }
  }

  // 2. Cek nama utama yang juga menjadi alias bahan lain
  const nameCompactToRow = new Map<string, (typeof ingredients)[number]>();
  for (const row of ingredients) {
    const k = toCompactInciKey(row.name);
    if (k && !nameCompactToRow.has(k)) nameCompactToRow.set(k, row);
  }

  const crossNameAlias: Array<{ owner: string; alias: string; collidesWith: string }> = [];
  for (const row of ingredients) {
    if (!row.aliases) continue;
    for (const al of splitAliases(row.aliases)) {
      if (isGenericAliasDescriptor(al)) continue;
      const ak = toCompactInciKey(al);
      const hit = nameCompactToRow.get(ak);
      if (hit && hit.id !== row.id) {
        crossNameAlias.push({
          owner: row.name,
          alias: al,
          collidesWith: hit.name,
        });
      }
    }
  }

  console.log(`\n[2] ALIAS YANG BENTROK DENGAN NAMA UTAMA BAHAN LAIN: ${crossNameAlias.length}`);
  for (const c of crossNameAlias.slice(0, 30)) {
    console.log(`  • "${c.owner}" punya alias "${c.alias}" == NAMA UTAMA "${c.collidesWith}"`);
  }

  // 3. Cek alias yang mengandung koma angka kimia atau deskriptor generik
  const genericAliasRows: Array<{ name: string; generics: string[] }> = [];
  for (const row of ingredients) {
    if (!row.aliases) continue;
    const rawAliases = splitAliasesRaw(row.aliases);
    const generics = rawAliases.filter((a) => isGenericAliasDescriptor(a));
    if (generics.length > 0) {
      genericAliasRows.push({ name: row.name, generics });
    }
  }
  console.log(`\n[3] BAHAN DENGAN ALIAS DESKRIPTOR GENERIK (kandidat pembersihan): ${genericAliasRows.length}`);
  for (const g of genericAliasRows.slice(0, 15)) {
    console.log(`  • "${g.name}" -> [${g.generics.join(", ")}]`);
  }

  // 4. Cek UnknownIngredient yang SEKARANG otomatis dikenali oleh matcher baru vs butuh Jadikan Alias
  const matchIndex = buildIngredientMatchIndex(ingredients);
  const autoRecognized: Array<{ unknown: string; count: number; matched: string; via: string }> = [];
  const suggestedForAlias: Array<{ unknown: string; count: number; suggestion: string; reason: string }> = [];
  const trulyNew: Array<{ unknown: string; count: number }> = [];

  for (const u of unknowns) {
    const clean = canonicalizeInci(u.name);
    const hit = matchSingleToken(clean, matchIndex);
    if (hit && (hit.matchType === "EXACT" || hit.matchType === "ALIAS")) {
      autoRecognized.push({
        unknown: u.name,
        count: u.reportCount,
        matched: hit.entry.name,
        via: `${hit.matchType} (${buildInciSearchTerms(clean).join(" | ")})`,
      });
    } else {
      const suggestion = findBestExistingCandidate(clean, ingredients);
      if (suggestion) {
        suggestedForAlias.push({
          unknown: u.name,
          count: u.reportCount,
          suggestion: suggestion.name,
          reason: suggestion.reason,
        });
      } else {
        trulyNew.push({ unknown: u.name, count: u.reportCount });
      }
    }
  }

  console.log(`\n[4] UNKNOWN INGREDIENT YANG KINI OTOMATIS DIKENALI MATCHER BARU: ${autoRecognized.length}`);
  for (const item of autoRecognized) {
    console.log(`  • "${item.unknown}" (${item.count}x) -> "${item.matched}"`);
  }

  console.log(`\n[5] UNKNOWN INGREDIENT DENGAN SARAN "JADIKAN ALIAS": ${suggestedForAlias.length}`);
  for (const item of suggestedForAlias) {
    console.log(`  • "${item.unknown}" (${item.count}x) -> saran: "${item.suggestion}" (${item.reason})`);
  }

  console.log(`\n[6] UNKNOWN INGREDIENT BENAR-BENAR BARU: ${trulyNew.length}`);
  for (const item of trulyNew.slice(0, 20)) {
    console.log(`  • "${item.unknown}" (${item.count}x)`);
  }

  // Bonus: cek normalisasi slash spasi pada DB eksisting
  const uncanonicalNames = ingredients.filter((i) => i.name !== canonicalizeInci(i.name));
  console.log(`\n[7] NAMA BAHAN DB YANG BELUM KANONIK (spasi/kapital/slash): ${uncanonicalNames.length}`);
  for (const u of uncanonicalNames.slice(0, 15)) {
    console.log(`  • "${u.name}" -> "${canonicalizeInci(u.name)}" (stripped: "${stripParentheticals(u.name)}")`);
  }
}

main()
  .catch((e) => console.error(e))
  .finally(() => prisma.$disconnect());
