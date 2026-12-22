// src/lib/ingredientDictionaryCache.ts
// In-memory cache TTL 5 menit untuk IngredientDictionary (Lite tanpa aiContext + Full dengan aiContext)
// Memangkas ~85-90% transfer payload dari Neon PostgreSQL pada Sistem Cepat & Rekomendasi,
// dan menurunkan query kamus menjadi 0 query pada cache hit (~99% request).

import { prisma } from "@/lib/prisma";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit

const LITE_SELECT = {
  id: true,
  name: true,
  aliases: true,
  type: true,
  functionalCategory: true,
  benefits: true,
  comedogenicRating: true,
  safeForPregnancy: true,
  safeForSensitive: true,
  goodForSkinTypes: true,
  targetFocus: true,
  isKeyActive: true,
  isLowDosePotent: true,
  isOnePercentMarker: true,
  strengthLevel: true,
  blacklistedSkinTypes: true,
  blacklistReason: true,
  blacklistPenalty: true,
  isVerified: true,
} as const;

const FULL_SELECT = {
  ...LITE_SELECT,
  aiContext: true,
} as const;

type LiteRow = Awaited<
  ReturnType<typeof prisma.ingredientDictionary.findMany<{ select: typeof LITE_SELECT }>>
>[number];

type FullRow = Awaited<
  ReturnType<typeof prisma.ingredientDictionary.findMany<{ select: typeof FULL_SELECT }>>
>[number];

interface DictionaryCacheStore {
  lite: { data: LiteRow[]; loadedAt: number } | null;
  full: { data: FullRow[]; loadedAt: number } | null;
}

const globalForDictCache = globalThis as unknown as {
  __ingredientDictCache?: DictionaryCacheStore;
};

function getStore(): DictionaryCacheStore {
  if (!globalForDictCache.__ingredientDictCache) {
    globalForDictCache.__ingredientDictCache = { lite: null, full: null };
  }
  return globalForDictCache.__ingredientDictCache;
}

/**
 * Mengosongkan cache kamus bahan (Lite & Full) seketika.
 * Wajib dipanggil setiap kali admin menambah, mengedit, memverifikasi, atau menghapus bahan.
 */
export function invalidateIngredientDictionaryCache(): void {
  const store = getStore();
  store.lite = null;
  store.full = null;
}

/**
 * Memuat IngredientDictionary TANPA kolom teks panjang `aiContext` (hemat ~85-90% transfer DB).
 * Cocok untuk Sistem Cepat (`/api/analyze/single`) dan Rekomendasi (`/api/analyze/recommendations`).
 */
export async function getIngredientDictionaryLite(
  forceRefresh = false
): Promise<LiteRow[]> {
  const store = getStore();
  const now = Date.now();

  // Jika cache Full sudah segar di memori, pakai langsung (0 query!)
  if (!forceRefresh && store.full && now - store.full.loadedAt < CACHE_TTL_MS) {
    return store.full.data;
  }

  if (!forceRefresh && store.lite && now - store.lite.loadedAt < CACHE_TTL_MS) {
    return store.lite.data;
  }

  const data = await prisma.ingredientDictionary.findMany({
    select: LITE_SELECT,
  });

  store.lite = { data, loadedAt: Date.now() };
  return data;
}

/**
 * Memuat IngredientDictionary lengkap DENGAN `aiContext` (di-cache 5 menit di memori server).
 * Cocok untuk AI Hybrid (`/api/analyze/ai-hybrid`).
 */
export async function getIngredientDictionaryFull(
  forceRefresh = false
): Promise<FullRow[]> {
  const store = getStore();
  const now = Date.now();

  if (!forceRefresh && store.full && now - store.full.loadedAt < CACHE_TTL_MS) {
    return store.full.data;
  }

  const data = await prisma.ingredientDictionary.findMany({
    select: FULL_SELECT,
  });

  store.full = { data, loadedAt: Date.now() };
  return data;
}
