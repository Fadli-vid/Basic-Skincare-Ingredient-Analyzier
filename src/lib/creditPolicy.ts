// src/lib/creditPolicy.ts
// Konstanta & helper murni kebijakan kredit sementara (aman diimpor dari Client maupun Server Component).

// Saklar sementara: ubah ke false setelah payment gateway resmi terintegrasi.
export const TOPUP_TEMPORARILY_CLOSED = true;

// Kebijakan kredit sementara untuk masa awal peluncuran & menjaga kuota API model.
export const DEFAULT_INITIAL_POINTS = 20;
export const DEFAULT_DAILY_REFRESH = 5;
export const DAILY_REFRESH_MAX_POINTS = 20;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function getWibDayIndex(date: Date): number {
  return Math.floor((date.getTime() + WIB_OFFSET_MS) / DAY_MS);
}

/**
 * Menghitung pembaruan poin harian (reset pukul 00:00 WIB).
 * - User baru / null points diinisialisasi ke `initialPoints` (20).
 * - Setiap pergantian hari WIB menambah `dailyRefresh` (+5/hari) HANYA jika saldo < `maxPoints` (20),
 *   dengan batas atas maksimal `maxPoints` (20).
 * - Saldo existing >= 20 (mis. saldo admin / sisa kredit lama) TIDAK dipotong dan TIDAK ditambah bonus harian.
 */
export function computeDailyPointRefresh(params: {
  currentPoints: number | null | undefined;
  lastPointRefresh: Date | null | undefined;
  now?: Date;
  dailyRefresh?: number;
  initialPoints?: number;
  maxPoints?: number;
}): {
  points: number;
  lastPointRefresh: Date;
  shouldUpdate: boolean;
  addedPoints: number;
} {
  const now = params.now ?? new Date();
  const initialPoints = params.initialPoints ?? DEFAULT_INITIAL_POINTS;
  const dailyRefresh = params.dailyRefresh ?? DEFAULT_DAILY_REFRESH;
  const maxPoints = params.maxPoints ?? DAILY_REFRESH_MAX_POINTS;

  const isPointsMissing = params.currentPoints === null || params.currentPoints === undefined;
  const isRefreshMissing = !params.lastPointRefresh;
  const basePoints = isPointsMissing ? initialPoints : (params.currentPoints as number);
  const lastRefresh = params.lastPointRefresh ?? now;

  const diffDays = Math.max(0, getWibDayIndex(now) - getWibDayIndex(lastRefresh));

  let nextPoints = basePoints;
  let nextRefresh = lastRefresh;
  let addedPoints = 0;
  let shouldUpdate = isPointsMissing || isRefreshMissing;

  if (diffDays > 0) {
    if (basePoints < maxPoints && dailyRefresh > 0) {
      nextPoints = Math.min(maxPoints, basePoints + diffDays * dailyRefresh);
      addedPoints = nextPoints - basePoints;
    }
    nextRefresh = now;
    shouldUpdate = true;
  }

  return {
    points: nextPoints,
    lastPointRefresh: nextRefresh,
    shouldUpdate,
    addedPoints,
  };
}
