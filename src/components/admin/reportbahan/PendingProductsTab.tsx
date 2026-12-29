// src/components/admin/reportbahan/PendingProductsTab.tsx
// Tab 3 Pusat Tinjauan: Antrean Produk Baru dari Analisis Pengguna
"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check, Clock, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import PaginationBar from "./PaginationBar";
import {
  PRODUCT_TYPE_META,
  type PaginationMeta,
  type PendingProductReport,
} from "./types";

interface PendingProductsTabProps {
  products: PendingProductReport[];
  totalPendingCount: number;
  pagination: PaginationMeta;
  pendingSearch: string;
  pendingTypeFilter: string;
  pendingSortBy: string;
  isFetching: boolean;
  adminName: string;
  isViewer: boolean;
  canManageKatalog: boolean;
  onPreview: (item: PendingProductReport) => void;
  onToggleClaim: (id: string, currentClaim: string | null | undefined) => void;
  onDelete: (id: string, name: string) => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.025 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0 },
};

export default function PendingProductsTab({
  products,
  totalPendingCount,
  pagination,
  pendingSearch,
  pendingTypeFilter,
  pendingSortBy,
  isFetching,
  adminName,
  isViewer,
  canManageKatalog,
  onPreview,
  onToggleClaim,
  onDelete,
  onResetFilters,
  onPageChange,
}: PendingProductsTabProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      {totalPendingCount === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <AppIcon name="cart" size={36} className="mx-auto opacity-80" />
          <p className="text-sm font-black text-slate-800 dark:text-slate-200">
            Antrean Produk Bersih!
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Belum ada produk baru dari analisis pengguna yang perlu ditinjau.
          </p>
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
          <AppIcon name="search" size={34} className="mx-auto opacity-75" />
          <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
            Tidak ada produk baru yang cocok dengan filter saat ini.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </button>
        </div>
      ) : (
        <>
          <div
            className={`overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200/90 dark:border-slate-800 transition-opacity duration-200 ${
              isFetching ? "opacity-60 pointer-events-none" : "opacity-100"
            }`}
          >
            <table className="w-full text-left text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/90 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Nama Produk</th>
                  <th className="px-4 py-3 whitespace-nowrap">Tipe</th>
                  <th className="px-4 py-3 whitespace-nowrap">Komposisi</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">
                    Frekuensi
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">Masuk</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    Tindakan
                  </th>
                </tr>
              </thead>
              <motion.tbody
                key={`${pagination.page}-${pendingSearch}-${pendingTypeFilter}-${pendingSortBy}`}
                variants={containerVariants}
                initial="hidden"
                animate="visible"
                className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900"
              >
                {products.map((item) => {
                  const isClaimedByMe = item.analyzedBy === adminName;
                  const isClaimedByOther =
                    Boolean(item.analyzedBy) && item.analyzedBy !== adminName;
                  const typeMeta = PRODUCT_TYPE_META[item.tipeProduk];

                  return (
                    <motion.tr
                      variants={itemVariants}
                      key={item.id}
                      className={`transition-colors group ${
                        isClaimedByMe
                          ? "bg-emerald-50/60 dark:bg-emerald-950/25"
                          : isClaimedByOther
                            ? "bg-slate-50 dark:bg-slate-800/40 opacity-75"
                            : "hover:bg-slate-50/80 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`font-bold text-sm leading-snug break-words ${
                              isClaimedByOther
                                ? "text-slate-400"
                                : "text-slate-900 dark:text-slate-100"
                            }`}
                          >
                            {item.namaProduk}
                          </span>
                          {item.analyzedBy && (
                            <span
                              className={`text-[10px] font-bold inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                                isClaimedByMe
                                  ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {isClaimedByMe
                                ? "Sedang Anda Cek"
                                : `Dicek: ${item.analyzedBy}`}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${typeMeta.badgeClass}`}
                        >
                          <AppIcon name={typeMeta.icon} size={12} />
                          {typeMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            {item.ingredientCount} bahan
                          </span>
                          <button
                            type="button"
                            onClick={() => onPreview(item)}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Lihat</span>
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-block bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 px-2.5 py-0.5 rounded-full font-black text-[11px] border border-sky-200/80 dark:border-sky-800 tabular-nums">
                          {item.reportCount}x
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-slate-500 dark:text-slate-400 font-medium text-xs whitespace-nowrap">
                        {new Date(item.createdAt).toLocaleDateString("id-ID")}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isViewer && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleClaim(item.id, item.analyzedBy)
                              }
                              disabled={isClaimedByOther}
                              className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                                isClaimedByMe
                                  ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                              } disabled:opacity-35`}
                            >
                              {isClaimedByMe ? (
                                <>
                                  <Check className="w-3 h-3" strokeWidth={3} />
                                  <span>Selesai</span>
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3 h-3" />
                                  <span>Cek</span>
                                </>
                              )}
                            </button>
                          )}

                          {canManageKatalog && (
                            <Link
                              href={`/admin/products/create?pendingProductId=${encodeURIComponent(item.id)}`}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white transition-colors inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" strokeWidth={2.5} />
                              <span>Katalog</span>
                            </Link>
                          )}

                          {!isViewer ? (
                            <button
                              type="button"
                              onClick={() => onDelete(item.id, item.namaProduk)}
                              title="Abaikan produk"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[10px] font-semibold text-slate-400 italic">
                              Pantau
                            </span>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </motion.tbody>
            </table>
          </div>

          <PaginationBar
            pagination={pagination}
            itemLabel="produk baru"
            isFetching={isFetching}
            onPageChange={onPageChange}
          />
        </>
      )}
    </motion.div>
  );
}
