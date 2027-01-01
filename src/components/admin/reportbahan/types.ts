// src/components/admin/reportbahan/types.ts
// Shared types & UI metadata untuk Pusat Tinjauan Admin

import type { AppIconName } from "@/components/ui/AppIcon";

export interface SuggestedMatch {
  id: string;
  name: string;
  score: number;
  reason: string;
}

export interface UnknownReport {
  id: string;
  name: string;
  reportCount: number;
  createdAt: string;
  analyzedBy?: string | null;
  suggestedMatch?: SuggestedMatch | null;
}

export interface AutocompleteIngredientOption {
  id: string;
  name: string;
  aliases: string | null;
  type: string;
}

export interface MismatchReport {
  id: string;
  ingredientName: string;
  reason: string;
  createdAt: string;
  analyzedBy?: string | null;
}

export interface PendingProductReport {
  id: string;
  namaProduk: string;
  tipeProduk: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  komposisiAsli: string;
  reportCount: number;
  analyzedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  ingredientCount: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ReportStats {
  unknownCount: number;
  mismatchGroupCount: number;
}

export interface AppReviewItem {
  id: string;
  userId: string;
  rating: number;
  comment: string | null;
  pageContext: string | null;
  analysisMode: string | null;
  isReviewed: boolean;
  reward: number;
  rewardedAt: string | null;
  rewardedBy: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    points: number;
  };
}

export interface AppReviewStats {
  totalCount: number;
  unreadCount: number;
  rewardedCount: number;
  avgRating: number;
  distribution: Record<number, number>;
}

export const PRODUCT_TYPE_META: Record<
  PendingProductReport["tipeProduk"],
  { label: string; icon: AppIconName; badgeClass: string }
> = {
  FACEWASH: {
    label: "Facewash",
    icon: "bubbles",
    badgeClass:
      "bg-sky-50 text-sky-700 border-sky-200/90 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70",
  },
  MOISTURIZER: {
    label: "Moisturizer",
    icon: "droplet",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200/90 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
  },
  SUNSCREEN: {
    label: "Sunscreen",
    icon: "sun",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200/90 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
  },
};

export function getPaginationRange(
  currentPage: number,
  totalPages: number
): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: (number | "ellipsis")[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);

  return pages;
}
