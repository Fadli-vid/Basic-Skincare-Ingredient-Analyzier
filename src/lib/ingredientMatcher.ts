// src/lib/ingredientMatcher.ts
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ekstrakDaftarBahan } from "./pemisahBahan";
import { splitAliases } from "./splitAliases";
import {
  UNKNOWN_MIN_LENGTH,
  UNKNOWN_MAX_LENGTH,
  buildInciSearchTerms,
  canonicalizeInci,
  isGenericAliasDescriptor,
  stripParentheticals,
  toCompactInciKey,
  toStrippedCompactKey,
} from "./inciNormalizer";

export const FOCUS_CATEGORIES = [
  "Mencerahkan & Bekas Jerawat",
  "Mengatasi Jerawat & Mengontrol Sebum",
  "Mengencangkan & Menyamarkan Garis Halus",
  "Memperbaiki Skin Barrier & Hidrasi",
  "Menenangkan Kemerahan (Soothing)",
  "Eksfoliasi & Mengurangi Tampilan Pori-pori",
] as const;

export type FocusCategory = (typeof FOCUS_CATEGORIES)[number];

export interface IngredientDictEntry {
  id: string;
  name: string;
  aliases: string | null;
  type: string;
  isKeyActive: boolean;
  isVerified: boolean;
  targetFocus?: string | null;
}

interface NormalizedDictEntry {
  entry: IngredientDictEntry;
  nameLower: string;
  aliasesLower: string[];
}

export interface IngredientMatchIndex {
  exactNameMap: Map<string, IngredientDictEntry>;
  strippedNameMap: Map<string, IngredientDictEntry>;
  compactNameMap: Map<string, IngredientDictEntry>;
  exactAliasMap: Map<string, IngredientDictEntry>;
  compactAliasMap: Map<string, IngredientDictEntry>;
  normalizedEntries: NormalizedDictEntry[];
}

export type MatchType = "EXACT" | "ALIAS" | "FUZZY";

export interface MatchedIngredientItem {
  ingredientId: string;
  inciName: string;
  rawName: string;
  orderIndex: number;
  matchType: MatchType;
  type: string;
  isKeyActive: boolean;
  isVerified: boolean;
}

export interface UnknownIngredientItem {
  rawName: string;
  orderIndex: number;
}

export interface SuggestedFocusItem {
  focus: FocusCategory;
  score: number;
  supportingIngredients: string[];
}

export interface ResolvedIngredientResult {
  totalTokens: number;
  matched: MatchedIngredientItem[];
  unknown: UnknownIngredientItem[];
  suggestedFocuses: SuggestedFocusItem[];
}

export interface ProductIngredientSyncSummary {
  totalTokens: number;
  uniqueTokenCount: number;
  duplicateTokenCount: number;
  matchedCount: number;
  unknownCount: number;
  unknownNames: string[];
  ignoredGenericNames: string[];
  suggestedFocuses: SuggestedFocusItem[];
}

export interface UnknownTokenClassification {
  reportable: string[];
  ignoredGeneric: string[];
  ignoredInvalid: string[];
}

export interface CatalogSyncResult {
  syncedProductsCount: number;
  updatedLinksProductsCount: number;
  totalLinksCreated: number;
  totalLinksRemoved: number;
  reportedUnknownCount: number;
  reportedUnknownNames: string[];
  ignoredGenericCount: number;
  ignoredGenericNames: string[];
}

/**
 * Mengklasifikasikan daftar token bahan asing secara seragam (Admin & User):
 * - Normalisasi kanonik (lowercase, kurung/slash rapi)
 * - Saring panjang di luar batas wajar (UNKNOWN_MIN_LENGTH..UNKNOWN_MAX_LENGTH)
 * - Saring kata deskriptor generik ("esters", "copolymer", "oil", dll.) agar tidak mengotori Pusat Tinjauan
 */
export function classifyUnknownTokens(rawNames: string[]): UnknownTokenClassification {
  const reportableSet = new Set<string>();
  const ignoredGenericSet = new Set<string>();
  const ignoredInvalidSet = new Set<string>();

  for (const raw of rawNames) {
    const clean = canonicalizeInci(raw);
    if (!clean) continue;

    if (clean.length < UNKNOWN_MIN_LENGTH || clean.length > UNKNOWN_MAX_LENGTH) {
      ignoredInvalidSet.add(clean);
      continue;
    }

    if (isGenericAliasDescriptor(clean)) {
      ignoredGenericSet.add(clean);
      continue;
    }

    reportableSet.add(clean);
  }

  return {
    reportable: Array.from(reportableSet),
    ignoredGeneric: Array.from(ignoredGenericSet),
    ignoredInvalid: Array.from(ignoredInvalidSet),
  };
}

/**
 * Mencatat daftar bahan asing valid ke tabel UnknownIngredient secara aman & seragam.
 * Menerima opsional countMap untuk sinkronisasi batch lintas banyak produk.
 */
export async function reportUnknownIngredientsBatch(
  rawNames: string[],
  db: Prisma.TransactionClient | typeof prisma = prisma,
  options: { countByName?: Map<string, number>; setMinimumCount?: boolean } = {}
): Promise<UnknownTokenClassification> {
  const classified = classifyUnknownTokens(rawNames);
  if (classified.reportable.length === 0) return classified;

  const { countByName, setMinimumCount = false } = options;

  for (const cleanName of classified.reportable) {
    const incCount = Math.max(1, countByName?.get(cleanName) ?? 1);
    if (setMinimumCount) {
      const existing = await db.unknownIngredient.findUnique({
        where: { name: cleanName },
        select: { id: true, reportCount: true },
      });
      if (existing) {
        await db.unknownIngredient.update({
          where: { id: existing.id },
          data: {
            reportCount: Math.max(existing.reportCount, incCount),
            isReviewed: false,
          },
        });
      } else {
        await db.unknownIngredient.create({
          data: {
            name: cleanName,
            reportCount: incCount,
            isReviewed: false,
          },
        });
      }
    } else {
      await db.unknownIngredient.upsert({
        where: { name: cleanName },
        update: {
          reportCount: { increment: incCount },
          isReviewed: false,
        },
        create: {
          name: cleanName,
          reportCount: incCount,
        },
      });
    }
  }

  return classified;
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

/**
 * Pencocokan samar (fuzzy) yang konsisten dengan scoringEngine.ts:
 * - Validasi angka ketat (mencegah PEG-8 cocok dengan PEG-32)
 * - Levenshtein distance <= 2 untuk kata >= 4 karakter dengan selisih panjang <= 3
 * - Word-boundary substring untuk kata >= 6 karakter dan >= 60% panjang target
 */
export function isFuzzyIngredientMatch(input: string, target: string): boolean {
  if (input === target) return true;

  const inputNumbers = input.match(/\d+/g)?.join("");
  const targetNumbers = target.match(/\d+/g)?.join("");

  if (inputNumbers || targetNumbers) {
    if (inputNumbers !== targetNumbers) return false;
  }

  if (input.length >= 4 && target.length >= 4) {
    const lengthDiff = Math.abs(input.length - target.length);
    if (lengthDiff <= 3 && levenshtein(input, target) <= 2) {
      return true;
    }
  }

  if (input.length >= 6) {
    const escapedInput = input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escapedInput}\\b`, "i");
    if (regex.test(target) && input.length >= target.length * 0.6) {
      return true;
    }
  }

  return false;
}

/**
 * Normalisasi nama produk untuk deduplikasi antrean UnknownProduct.
 */
export function normalizeProductName(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Bangun indeks pencarian cepat O(1) untuk exact/canonical/stripped/compact match
 * nama INCI & alias, plus array ter-normalisasi untuk fallback fuzzy match.
 */
export function buildIngredientMatchIndex(entries: IngredientDictEntry[]): IngredientMatchIndex {
  const exactNameMap = new Map<string, IngredientDictEntry>();
  const strippedNameMap = new Map<string, IngredientDictEntry>();
  const compactNameMap = new Map<string, IngredientDictEntry>();
  const exactAliasMap = new Map<string, IngredientDictEntry>();
  const compactAliasMap = new Map<string, IngredientDictEntry>();
  const normalizedEntries: NormalizedDictEntry[] = [];

  for (const entry of entries) {
    const nameLower = canonicalizeInci(entry.name);
    if (nameLower && !exactNameMap.has(nameLower)) {
      exactNameMap.set(nameLower, entry);
    }

    const nameStripped = stripParentheticals(nameLower);
    if (nameStripped && !strippedNameMap.has(nameStripped)) {
      strippedNameMap.set(nameStripped, entry);
    }

    const nameCompact = toCompactInciKey(nameLower);
    if (nameCompact && !compactNameMap.has(nameCompact)) {
      compactNameMap.set(nameCompact, entry);
    }
    const nameStrippedCompact = toStrippedCompactKey(nameLower);
    if (nameStrippedCompact && !compactNameMap.has(nameStrippedCompact)) {
      compactNameMap.set(nameStrippedCompact, entry);
    }

    const aliasesLower = entry.aliases
      ? splitAliases(entry.aliases).map(canonicalizeInci).filter(Boolean)
      : [];
    for (const alias of aliasesLower) {
      if (!exactAliasMap.has(alias)) {
        exactAliasMap.set(alias, entry);
      }
      if (!isGenericAliasDescriptor(alias)) {
        const aliasCompact = toCompactInciKey(alias);
        if (aliasCompact && !compactAliasMap.has(aliasCompact)) {
          compactAliasMap.set(aliasCompact, entry);
        }
        const aliasStrippedCompact = toStrippedCompactKey(alias);
        if (aliasStrippedCompact && !compactAliasMap.has(aliasStrippedCompact)) {
          compactAliasMap.set(aliasStrippedCompact, entry);
        }
      }
    }

    normalizedEntries.push({ entry, nameLower, aliasesLower });
  }

  return {
    exactNameMap,
    strippedNameMap,
    compactNameMap,
    exactAliasMap,
    compactAliasMap,
    normalizedEntries,
  };
}

export function matchSingleToken(
  cleanInput: string,
  index: IngredientMatchIndex
): { entry: IngredientDictEntry; matchType: MatchType } | null {
  const searchTerms = buildInciSearchTerms(cleanInput);

  // 1. Exact / Canonical / Parenthetical-stripped / Compact match nama INCI & alias (O(1))
  for (const term of searchTerms) {
    const byName = index.exactNameMap.get(term);
    if (byName) return { entry: byName, matchType: "EXACT" };

    const byStripped = index.strippedNameMap.get(term);
    if (byStripped) return { entry: byStripped, matchType: "EXACT" };

    const compactTerm = toCompactInciKey(term);
    if (compactTerm) {
      const byCompactName = index.compactNameMap.get(compactTerm);
      if (byCompactName) return { entry: byCompactName, matchType: "EXACT" };
    }

    const byAlias = index.exactAliasMap.get(term);
    if (byAlias) return { entry: byAlias, matchType: "ALIAS" };

    if (compactTerm && !isGenericAliasDescriptor(term)) {
      const byCompactAlias = index.compactAliasMap.get(compactTerm);
      if (byCompactAlias) return { entry: byCompactAlias, matchType: "ALIAS" };
    }
  }

  // 2. Fallback fuzzy match (konsisten dengan scoringEngine.ts)
  for (const term of searchTerms) {
    for (const candidate of index.normalizedEntries) {
      if (isFuzzyIngredientMatch(term, candidate.nameLower)) {
        return { entry: candidate.entry, matchType: "FUZZY" };
      }
      if (candidate.aliasesLower.some((alias) => isFuzzyIngredientMatch(term, alias))) {
        return { entry: candidate.entry, matchType: "FUZZY" };
      }
    }
  }

  return null;
}

/**
 * Memisahkan teks komposisi dan mencocokkan setiap bahan terhadap indeks kamus.
 * Sekaligus menghitung saran Fokus Perawatan berdasarkan targetFocus bahan yang cocok.
 */
export function resolveIngredientsFromText(
  rawText: string,
  index: IngredientMatchIndex
): ResolvedIngredientResult {
  const tokens = ekstrakDaftarBahan(rawText);
  const matched: MatchedIngredientItem[] = [];
  const unknown: UnknownIngredientItem[] = [];
  const seenIngredientIds = new Set<string>();
  const seenUnknown = new Set<string>();

  const focusScores = new Map<FocusCategory, { score: number; ingredients: string[] }>();

  tokens.forEach((rawToken, tokenIdx) => {
    const cleanInput = rawToken.trim().toLowerCase();
    if (!cleanInput) return;

    const hit = matchSingleToken(cleanInput, index);
    if (hit) {
      const { entry, matchType } = hit;
      if (seenIngredientIds.has(entry.id)) return;
      seenIngredientIds.add(entry.id);

      matched.push({
        ingredientId: entry.id,
        inciName: entry.name,
        rawName: cleanInput,
        orderIndex: tokenIdx,
        matchType,
        type: entry.type,
        isKeyActive: entry.isKeyActive,
        isVerified: entry.isVerified,
      });

      if (entry.targetFocus) {
        const entryFocusLower = entry.targetFocus.toLowerCase();
        const weight = entry.isKeyActive ? 3 : 1;
        for (const cat of FOCUS_CATEGORIES) {
          if (entryFocusLower.includes(cat.toLowerCase())) {
            const current = focusScores.get(cat) ?? { score: 0, ingredients: [] };
            current.score += weight;
            current.ingredients.push(entry.name);
            focusScores.set(cat, current);
          }
        }
      }
    } else if (!seenUnknown.has(cleanInput)) {
      seenUnknown.add(cleanInput);
      unknown.push({
        rawName: cleanInput,
        orderIndex: tokenIdx,
      });
    }
  });

  const suggestedFocuses: SuggestedFocusItem[] = Array.from(focusScores.entries())
    .map(([focus, info]) => ({
      focus,
      score: info.score,
      supportingIngredients: info.ingredients,
    }))
    .sort((a, b) => b.score - a.score);

  return {
    totalTokens: tokens.length,
    matched,
    unknown,
    suggestedFocuses,
  };
}

/**
 * Muat indeks kamus bahan secara ringan dari database (tanpa kolom teks berat).
 */
export async function loadIngredientMatchIndex(
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<IngredientMatchIndex> {
  const entries = await db.ingredientDictionary.findMany({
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
  return buildIngredientMatchIndex(entries);
}

/**
 * Sinkronkan tabel ProductIngredient untuk 1 produk di dalam transaksi Prisma,
 * dan opsional melaporkan bahan yang belum ada di kamus ke UnknownIngredient.
 */
export async function syncProductIngredientsTx(
  tx: Prisma.TransactionClient,
  productId: string,
  komposisiAsli: string,
  index: IngredientMatchIndex,
  options: { replaceExisting?: boolean; reportUnknowns?: boolean } = {}
): Promise<ProductIngredientSyncSummary> {
  const { replaceExisting = true, reportUnknowns = true } = options;
  const resolved = resolveIngredientsFromText(komposisiAsli, index);

  if (replaceExisting) {
    await tx.productIngredient.deleteMany({
      where: { productId },
    });
  }

  if (resolved.matched.length > 0) {
    await tx.productIngredient.createMany({
      data: resolved.matched.map((item) => ({
        productId,
        ingredientId: item.ingredientId,
        orderIndex: item.orderIndex,
        rawName: item.rawName !== item.inciName.toLowerCase() ? item.rawName : null,
      })),
      skipDuplicates: true,
    });
  }

  const rawUnknowns = resolved.unknown.map((u) => u.rawName);
  const classified = reportUnknowns
    ? await reportUnknownIngredientsBatch(rawUnknowns, tx)
    : classifyUnknownTokens(rawUnknowns);

  const uniqueTokenCount = resolved.matched.length + resolved.unknown.length;
  const duplicateTokenCount = Math.max(0, resolved.totalTokens - uniqueTokenCount);

  return {
    totalTokens: resolved.totalTokens,
    uniqueTokenCount,
    duplicateTokenCount,
    matchedCount: resolved.matched.length,
    unknownCount: classified.reportable.length,
    unknownNames: classified.reportable,
    ignoredGenericNames: classified.ignoredGeneric,
    suggestedFocuses: resolved.suggestedFocuses,
  };
}

/**
 * Sinkronisasi ulang relasi ProductIngredient (1 produk atau seluruh katalog)
 * terhadap kamus terbaru (Smart INCI Matching) + dorong bahan asing valid ke UnknownIngredient.
 * Menggunakan cursor batch 25 produk agar hemat memori & stabil pada Neon PostgreSQL.
 */
export async function syncProductsToUnknownQueue(options: {
  productId?: string;
  reportUnknowns?: boolean;
} = {}): Promise<CatalogSyncResult> {
  const { productId, reportUnknowns = true } = options;
  const dictIndex = await loadIngredientMatchIndex();

  const BATCH_SIZE = 25;
  let cursorId: string | undefined;

  let syncedProductsCount = 0;
  let updatedLinksProductsCount = 0;
  let totalLinksCreated = 0;
  let totalLinksRemoved = 0;

  const unknownProductCounts = new Map<string, number>();
  const ignoredGenericSet = new Set<string>();

  while (true) {
    const products = productId
      ? await prisma.productCatalog.findMany({
          where: { id: productId },
          select: {
            id: true,
            komposisiAsli: true,
            ingredients: {
              select: { id: true, ingredientId: true, orderIndex: true, rawName: true },
            },
          },
        })
      : await prisma.productCatalog.findMany({
          take: BATCH_SIZE,
          ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
          orderBy: { id: "asc" },
          select: {
            id: true,
            komposisiAsli: true,
            ingredients: {
              select: { id: true, ingredientId: true, orderIndex: true, rawName: true },
            },
          },
        });

    if (products.length === 0) break;

    for (const product of products) {
      syncedProductsCount++;
      const resolved = resolveIngredientsFromText(product.komposisiAsli || "", dictIndex);

      // Hitung diff terhadap relasi ProductIngredient eksisting (hindari rewrite sia-sia)
      const existingByIngId = new Map(product.ingredients.map((r) => [r.ingredientId, r]));
      const desiredIds = new Set(resolved.matched.map((m) => m.ingredientId));

      const toRemoveIds = product.ingredients
        .filter((r) => !desiredIds.has(r.ingredientId))
        .map((r) => r.id);

      const toCreate = resolved.matched
        .filter((m) => !existingByIngId.has(m.ingredientId))
        .map((m) => ({
          productId: product.id,
          ingredientId: m.ingredientId,
          orderIndex: m.orderIndex,
          rawName: m.rawName !== m.inciName.toLowerCase() ? m.rawName : null,
        }));

      if (toRemoveIds.length > 0 || toCreate.length > 0) {
        updatedLinksProductsCount++;
        await prisma.$transaction(async (tx) => {
          if (toRemoveIds.length > 0) {
            const delRes = await tx.productIngredient.deleteMany({
              where: { id: { in: toRemoveIds } },
            });
            totalLinksRemoved += delRes.count;
          }
          if (toCreate.length > 0) {
            const addRes = await tx.productIngredient.createMany({
              data: toCreate,
              skipDuplicates: true,
            });
            totalLinksCreated += addRes.count;
          }
        });
      }

      // Kumpulkan bahan asing valid (terfilter kanonik & anti-generik)
      const classified = classifyUnknownTokens(resolved.unknown.map((u) => u.rawName));
      for (const name of classified.reportable) {
        unknownProductCounts.set(name, (unknownProductCounts.get(name) ?? 0) + 1);
      }
      for (const generic of classified.ignoredGeneric) {
        ignoredGenericSet.add(generic);
      }
    }

    if (productId) break;
    cursorId = products[products.length - 1].id;
    if (products.length < BATCH_SIZE) break;
  }

  const allReportableNames = Array.from(unknownProductCounts.keys()).sort();
  if (reportUnknowns && allReportableNames.length > 0) {
    await reportUnknownIngredientsBatch(allReportableNames, prisma, {
      countByName: unknownProductCounts,
      // Pada sinkronisasi penuh katalog, pastikan reportCount minimal sama dengan jumlah produk pemakai
      // (mencegah inflasi reportCount jika admin menekan tombol sinkron berulang kali)
      setMinimumCount: !productId,
    });
  }

  return {
    syncedProductsCount,
    updatedLinksProductsCount,
    totalLinksCreated,
    totalLinksRemoved,
    reportedUnknownCount: reportUnknowns ? allReportableNames.length : 0,
    reportedUnknownNames: allReportableNames,
    ignoredGenericCount: ignoredGenericSet.size,
    ignoredGenericNames: Array.from(ignoredGenericSet).sort(),
  };
}

/**
 * Auto-link: saat bahan baru ditambahkan atau aliasnya diperbarui,
 * cari produk eksisting yang komposisiAsli-nya cocok dan belum terhubung,
 * lalu tambahkan baris ProductIngredient secara otomatis sesuai orderIndex label.
 */
export async function linkIngredientToExistingProducts(ingredientId: string): Promise<number> {
  // Muat seluruh kamus agar pencocokan menggunakan pemenang terbaik global (EXACT/ALIAS selalu menang atas FUZZY),
  // mencegah bahan baru membajak token bahan lain via fuzzy substring (mis. "disodium edta" vs "disodium edta-copper").
  const allEntries = await prisma.ingredientDictionary.findMany({
    select: {
      id: true,
      name: true,
      aliases: true,
      type: true,
      isKeyActive: true,
      isVerified: true,
    },
  });

  const ingredient = allEntries.find((e) => e.id === ingredientId);
  if (!ingredient) return 0;

  const fullIndex = buildIngredientMatchIndex(allEntries);
  const inciLower = ingredient.name.trim().toLowerCase();
  const BATCH_SIZE = 50;
  let cursorId: string | undefined;
  let linkedCount = 0;

  while (true) {
    const batch = await prisma.productCatalog.findMany({
      take: BATCH_SIZE,
      ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
      orderBy: { id: "asc" },
      select: {
        id: true,
        komposisiAsli: true,
        ingredients: {
          where: { ingredientId },
          select: { id: true },
        },
      },
    });

    if (batch.length === 0) break;

    const toCreate: Prisma.ProductIngredientCreateManyInput[] = [];

    for (const product of batch) {
      if (product.ingredients.length > 0 || !product.komposisiAsli) continue;

      const tokens = ekstrakDaftarBahan(product.komposisiAsli);
      for (let tokenIdx = 0; tokenIdx < tokens.length; tokenIdx++) {
        const cleanToken = tokens[tokenIdx].trim().toLowerCase();
        if (!cleanToken) continue;

        const hit = matchSingleToken(cleanToken, fullIndex);
        if (hit && hit.entry.id === ingredient.id) {
          toCreate.push({
            productId: product.id,
            ingredientId: ingredient.id,
            orderIndex: tokenIdx,
            rawName: cleanToken !== inciLower ? cleanToken : null,
          });
          break;
        }
      }
    }

    if (toCreate.length > 0) {
      const created = await prisma.productIngredient.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
      linkedCount += created.count;
    }

    cursorId = batch[batch.length - 1].id;
    if (batch.length < BATCH_SIZE) break;
  }

  return linkedCount;
}
