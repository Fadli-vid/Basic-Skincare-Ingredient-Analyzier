// src/components/admin/products/types.ts
import type { AppIconName } from "@/components/ui/AppIcon";
import type { FocusCategory } from "@/lib/ingredientMatcher";

export interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

export interface UnknownIngredientStatus {
  rawName: string;
  normalizedName: string;
  orderIndex: number;
  inReviewQueue: boolean;
  reportCount: number;
}

export interface Product {
  id: string;
  namaProduk: string;
  tipeProduk: string;
  fokusProduk: string;
  targetSkinTypes?: string | null;
  tagKhusus?: string | null;
  gambarUrl: string | null;
  tautanAfiliasi: string | null;
  isPinKreator: boolean;
  catatanKreator: string | null;
  komposisiAsli: string;
  createdAt: string;
  linkedIngredientCount?: number;
  totalParsedIngredients?: number;
  totalUniqueValidTokens?: number;
  matchedResolvedCount?: number;
  unlinkedIngredientCount?: number;
  genericNoiseCount?: number;
  duplicateTokenCount?: number;
  unknownIngredients?: UnknownIngredientStatus[];
  genericNoiseTokens?: string[];
  duplicateTokens?: string[];
}

export interface CatalogSyncFeedback {
  scopeLabel: string;
  syncedProducts: number;
  totalLinkedRelations: number;
  createdUnknowns: number;
  updatedUnknowns: number;
  skippedGenericNoise: number;
  uniqueUnknownValidCount: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export const PRODUCT_TYPE_OPTIONS = [
  { value: "FACEWASH", label: "Sabun Cuci Muka (Facewash)" },
  { value: "MOISTURIZER", label: "Pelembap (Moisturizer)" },
  { value: "SUNSCREEN", label: "Tabir Surya (Sunscreen)" },
] as const;

export const FOCUS_CATEGORIES: FocusCategory[] = [
  "Mencerahkan & Bekas Jerawat",
  "Mengatasi Jerawat & Mengontrol Sebum",
  "Mengencangkan & Menyamarkan Garis Halus",
  "Memperbaiki Skin Barrier & Hidrasi",
  "Menenangkan Kemerahan (Soothing)",
  "Eksfoliasi & Mengurangi Tampilan Pori-pori",
];

export const SKIN_TYPES = [
  "Normal",
  "Kering",
  "Berminyak",
  "Kombinasi",
  "Sensitif",
] as const;

export type SkinTypeKey = (typeof SKIN_TYPES)[number];

export function getProductTypeMeta(type: string): {
  label: string;
  shortLabel: string;
  icon: AppIconName;
  badgeClass: string;
} {
  switch (type.toUpperCase()) {
    case "FACEWASH":
      return {
        label: "Sabun Cuci Muka",
        shortLabel: "Facewash",
        icon: "bubbles",
        badgeClass:
          "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-800/70",
      };
    case "MOISTURIZER":
      return {
        label: "Pelembap",
        shortLabel: "Moisturizer",
        icon: "droplet",
        badgeClass:
          "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/70",
      };
    case "SUNSCREEN":
      return {
        label: "Tabir Surya",
        shortLabel: "Sunscreen",
        icon: "sun",
        badgeClass:
          "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70",
      };
    default:
      return {
        label: type || "Produk",
        shortLabel: type || "Produk",
        icon: "package",
        badgeClass:
          "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
      };
  }
}

export function getPrimaryProductImage(gambarUrl: string | null): string | null {
  if (!gambarUrl) return null;
  const trimmed = gambarUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown;
      if (Array.isArray(arr) && typeof arr[0] === "string" && arr[0].trim()) {
        return arr[0].trim();
      }
      return null;
    } catch {
      return null;
    }
  }
  const first = trimmed
    .split(",")
    .map((u) => u.trim())
    .find(Boolean);
  return first || null;
}

export function parseProductImages(gambarUrl: string | null): string[] {
  if (!gambarUrl) return [];
  const trimmed = gambarUrl.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((u): u is string => typeof u === "string" && u.trim().length > 0);
      }
      return [];
    } catch {
      return [];
    }
  }
  return trimmed
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
}
