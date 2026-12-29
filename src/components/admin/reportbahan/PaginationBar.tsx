// src/components/admin/reportbahan/PaginationBar.tsx
"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { getPaginationRange, type PaginationMeta } from "./types";

interface PaginationBarProps {
  pagination: PaginationMeta;
  itemLabel: string;
  isFetching: boolean;
  onPageChange: (page: number) => void;
}

export default function PaginationBar({
  pagination,
  itemLabel,
  isFetching,
  onPageChange,
}: PaginationBarProps) {
  const startItem =
    pagination.totalItems === 0
      ? 0
      : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(
    pagination.page * pagination.limit,
    pagination.totalItems
  );
  const pageNumbers = getPaginationRange(
    pagination.page,
    pagination.totalPages
  );

  return (
    <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
        Menampilkan{" "}
        <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
          {startItem}–{endItem}
        </span>{" "}
        dari{" "}
        <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
          {pagination.totalItems}
        </span>{" "}
        {itemLabel}
      </p>

      {pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            disabled={pagination.page <= 1 || isFetching}
            onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sebelumnya</span>
          </button>

          {pageNumbers.map((entry, idx) =>
            entry === "ellipsis" ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 py-1.5 text-xs font-bold text-slate-400 dark:text-slate-500 select-none"
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                disabled={isFetching}
                onClick={() => onPageChange(entry)}
                aria-current={entry === pagination.page ? "page" : undefined}
                className={`min-w-[32px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors tabular-nums cursor-pointer ${
                  entry === pagination.page
                    ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-xs"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                } disabled:cursor-not-allowed`}
              >
                {entry}
              </button>
            )
          )}

          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages || isFetching}
            onClick={() =>
              onPageChange(Math.min(pagination.totalPages, pagination.page + 1))
            }
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <span className="hidden sm:inline">Berikutnya</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
