// src/lib/ingredientMatcher.ts
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ekstrakDaftarBahan } from "./pemisahBahan";
import { splitAliases } from "./splitAliases";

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
  exactAliasMap: Map<string, IngredientDictEntry>;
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
  matchedCount: number;
  unknownCount: number;
  unknownNames: string[];
  suggestedFocuses: SuggestedFocusItem[];
}

const UNKNOWN_MIN_LENGTH = 2;
const UNKNOWN_MAX_LENGTH = 45;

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
 * Hasilkan variasi pencarian untuk menangani nama dengan tanda kurung.
 * Contoh: "mentha piperita (peppermint) oil" -> ["mentha piperita (peppermint) oil", "mentha piperita oil", "peppermint"]
 */
function buildSearchTerms(cleanInput: string): string[] {
  const terms = [cleanInput];

  if (cleanInput.includes("(") && cleanInput.includes(")")) {
    const withoutParens = cleanInput.replace(/\([^)]+\)/g, "").replace(/\s+/g, " ").trim();
    if (withoutParens && !terms.includes(withoutParens)) terms.push(withoutParens);

    const inParensMatch = cleanInput.match(/\(([^)]+)\)/);
    if (inParensMatch?.[1]) {
      const insideParens = inParensMatch[1].trim();
      if (insideParens && !terms.includes(insideParens)) terms.push(insideParens);
    }
  }

  return terms;
}

/**
 * Bangun indeks pencarian cepat O(1) untuk exact match nama INCI & alias
 * plus array ter-normalisasi untuk fallback fuzzy match.
 */
export function buildIngredientMatchIndex(entries: IngredientDictEntry[]): IngredientMatchIndex {
  const exactNameMap = new Map<string, IngredientDictEntry>();
  const exactAliasMap = new Map<string, IngredientDictEntry>();
  const normalizedEntries: NormalizedDictEntry[] = [];

  for (const entry of entries) {
    const nameLower = entry.name.trim().toLowerCase();
    if (!exactNameMap.has(nameLower)) {
      exactNameMap.set(nameLower, entry);
    }

    const aliasesLower = entry.aliases ? splitAliases(entry.aliases) : [];
    for (const alias of aliasesLower) {
      if (!exactAliasMap.has(alias)) {
        exactAliasMap.set(alias, entry);
      }
    }

    normalizedEntries.push({ entry, nameLower, aliasesLower });
  }

  return { exactNameMap, exactAliasMap, normalizedEntries };
}

function matchSingleToken(
  cleanInput: string,
  index: IngredientMatchIndex
): { entry: IngredientDictEntry; matchType: MatchType } | null {
  const searchTerms = buildSearchTerms(cleanInput);

  // 1. Exact match nama INCI / alias (O(1))
  for (const term of searchTerms) {
    const byName = index.exactNameMap.get(term);
    if (byName) return { entry: byName, matchType: "EXACT" };

    const byAlias = index.exactAliasMap.get(term);
    if (byAlias) return { entry: byAlias, matchType: "ALIAS" };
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

  const reportableUnknowns = resolved.unknown
    .map((u) => u.rawName)
    .filter((name) => name.length >= UNKNOWN_MIN_LENGTH && name.length <= UNKNOWN_MAX_LENGTH);

  if (reportUnknowns && reportableUnknowns.length > 0) {
    for (const cleanName of reportableUnknowns) {
      await tx.unknownIngredient.upsert({
        where: { name: cleanName },
        update: {
          reportCount: { increment: 1 },
          isReviewed: false,
        },
        create: {
          name: cleanName,
          reportCount: 1,
        },
      });
    }
  }

  return {
    totalTokens: resolved.totalTokens,
    matchedCount: resolved.matched.length,
    unknownCount: resolved.unknown.length,
    unknownNames: reportableUnknowns,
    suggestedFocuses: resolved.suggestedFocuses,
  };
}

/**
 * Auto-link: saat bahan baru ditambahkan atau aliasnya diperbarui,
 * cari produk eksisting yang komposisiAsli-nya cocok dan belum terhubung,
 * lalu tambahkan baris ProductIngredient secara otomatis sesuai orderIndex label.
 */
export async function linkIngredientToExistingProducts(ingredientId: string): Promise<number> {
  const ingredient = await prisma.ingredientDictionary.findUnique({
    where: { id: ingredientId },
    select: {
      id: true,
      name: true,
      aliases: true,
      type: true,
      isKeyActive: true,
      isVerified: true,
    },
  });

  if (!ingredient) return 0;

  const singleIndex = buildIngredientMatchIndex([ingredient]);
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

        const hit = matchSingleToken(cleanToken, singleIndex);
        if (hit) {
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
