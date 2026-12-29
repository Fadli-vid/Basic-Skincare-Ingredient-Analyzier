// src/components/admin/reportbahan/ReportModals.tsx
// Kumpulan modal terpisah untuk Pusat Tinjauan: Merge Alias, Tinjau Keluhan, & Preview Produk Baru
"use client";

import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Link2, Plus, Search, Trash2, X } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import {
  PRODUCT_TYPE_META,
  type AutocompleteIngredientOption,
  type MismatchReport,
  type PendingProductReport,
  type UnknownReport,
} from "./types";

interface MergeAliasModalProps {
  report: UnknownReport | null;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  searchResults: AutocompleteIngredientOption[];
  isSearching: boolean;
  selectedTarget: { id: string; name: string } | null;
  onSelectTarget: (target: { id: string; name: string }) => void;
  isMerging: boolean;
  feedback: { type: "success" | "error"; text: string } | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function MergeAliasModal({
  report,
  searchQuery,
  onSearchQueryChange,
  searchResults,
  isSearching,
  selectedTarget,
  onSelectTarget,
  isMerging,
  feedback,
  onClose,
  onConfirm,
}: MergeAliasModalProps) {
  return (
    <AnimatePresence>
      {report && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-7 max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5 relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 mb-2">
                  <Link2 className="w-3 h-3" />
                  Anti-Duplikasi Kamus
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                  Jadikan Alias Bahan Eksisting
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                  Tambahkan{" "}
                  <span className="font-bold text-amber-700 dark:text-amber-400">
                    &quot;{report.name}&quot;
                  </span>{" "}
                  sebagai alias dari bahan INCI yang sudah terdaftar.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal"
                className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {report.suggestedMatch && (
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    <AppIcon name="bulb" size={12} />
                    Saran Sistem ({report.suggestedMatch.reason})
                  </p>
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100 capitalize mt-0.5 truncate">
                    {report.suggestedMatch.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSelectTarget({
                      id: report.suggestedMatch!.id,
                      name: report.suggestedMatch!.name,
                    })
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                    selectedTarget?.id === report.suggestedMatch.id
                      ? "bg-indigo-600 text-white"
                      : "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                  }`}
                >
                  {selectedTarget?.id === report.suggestedMatch.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" strokeWidth={3} />
                      Dipilih
                    </>
                  ) : (
                    "Pilih Saran"
                  )}
                </button>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Cari Bahan INCI Induk di Kamus
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Ketik minimal 2 huruf nama INCI atau alias..."
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10"
                />
              </div>

              {isSearching && (
                <p className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 animate-pulse">
                  Mencari di kamus...
                </p>
              )}

              {searchResults.length > 0 && (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {searchResults.map((opt) => {
                    const isPicked = selectedTarget?.id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onSelectTarget({ id: opt.id, name: opt.name })
                        }
                        className={`w-full text-left px-3.5 py-2.5 text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isPicked
                            ? "bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100 font-bold"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-bold capitalize truncate">
                            {opt.name}
                          </p>
                          {opt.aliases && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              Alias: {opt.aliases}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 inline-flex items-center gap-1">
                          {isPicked ? (
                            <>
                              <Check className="w-3 h-3" strokeWidth={3} />
                              Dipilih
                            </>
                          ) : (
                            opt.type
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedTarget && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                Target dipilih:{" "}
                <span className="font-black capitalize">
                  {selectedTarget.name}
                </span>
                <span className="block text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
                  Antrean ini akan dibersihkan &amp; produk katalog yang
                  mencantumkan &quot;{report.name}&quot; akan otomatis tertaut.
                </span>
              </div>
            )}

            {feedback && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                {feedback.text}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isMerging}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={!selectedTarget || isMerging}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>
                  {isMerging ? "Menggabungkan..." : "Simpan sebagai Alias"}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface MismatchReviewModalProps {
  ingredientName: string | null;
  reports: MismatchReport[];
  isViewer: boolean;
  canManageKamus: boolean;
  isResearching: boolean;
  onClose: () => void;
  onDeleteAll: (ingredientName: string) => void;
  onForceResearch: (ingredientName: string) => void;
  onQuickEdit: (ingredientName: string) => void;
}

export function MismatchReviewModal({
  ingredientName,
  reports,
  isViewer,
  canManageKamus,
  isResearching,
  onClose,
  onDeleteAll,
  onForceResearch,
  onQuickEdit,
}: MismatchReviewModalProps) {
  return (
    <AnimatePresence>
      {ingredientName && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-7 max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[82vh] flex flex-col relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-400 via-amber-400 to-teal-400" />

            <div className="flex justify-between items-start gap-4 mb-5 shrink-0">
              <div className="min-w-0">
                <h4 className="font-black text-lg sm:text-xl text-slate-900 dark:text-slate-100 capitalize tracking-tight break-words">
                  {ingredientName}
                </h4>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 block">
                  {reports.length} Laporan Pengguna
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal"
                className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto pr-1 space-y-2.5 mb-5 flex-1">
              {reports.map((report, idx) => (
                <div
                  key={report.id}
                  className="bg-rose-50/50 dark:bg-rose-950/25 p-3.5 rounded-2xl border border-rose-200/70 dark:border-rose-900/50 relative"
                >
                  <span className="absolute top-3 right-3 text-[10px] font-bold text-rose-400">
                    #{idx + 1}
                  </span>
                  <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed pr-6">
                    &quot;{report.reason}&quot;
                  </p>
                  <span className="text-[10px] font-semibold text-slate-400 mt-2 block">
                    Dilaporkan:{" "}
                    {new Date(report.createdAt).toLocaleDateString("id-ID")}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 shrink-0 pt-4 border-t border-slate-100 dark:border-slate-800 mt-auto">
              {!isViewer && (
                <button
                  type="button"
                  onClick={() => onDeleteAll(ingredientName)}
                  className="flex-1 py-2.5 px-3 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Abaikan</span>
                </button>
              )}

              {canManageKamus && (
                <>
                  <button
                    type="button"
                    onClick={() => onForceResearch(ingredientName)}
                    disabled={isResearching}
                    className="flex-1 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <AppIcon name="microscope" size={14} />
                    <span>Riset Ulang</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onQuickEdit(ingredientName)}
                    className="flex-1 py-2.5 px-3 bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <AppIcon name="pencil" size={14} />
                    <span>Cari &amp; Edit</span>
                  </button>
                </>
              )}

              {isViewer && !canManageKamus && (
                <div className="flex-1 py-2.5 text-center text-xs font-bold text-slate-400 italic bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
                  Mode Pemantau: Aksi dinonaktifkan
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface PendingProductPreviewModalProps {
  product: PendingProductReport | null;
  isViewer: boolean;
  canManageKatalog: boolean;
  onClose: () => void;
  onDelete: (id: string, name: string) => void;
}

export function PendingProductPreviewModal({
  product,
  isViewer,
  canManageKatalog,
  onClose,
  onDelete,
}: PendingProductPreviewModalProps) {
  return (
    <AnimatePresence>
      {product && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-7 max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[85vh] flex flex-col relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

            <div className="flex justify-between items-start gap-4 mb-5 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                      PRODUCT_TYPE_META[product.tipeProduk].badgeClass
                    }`}
                  >
                    <AppIcon
                      name={PRODUCT_TYPE_META[product.tipeProduk].icon}
                      size={12}
                    />
                    {PRODUCT_TYPE_META[product.tipeProduk].label}
                  </span>
                  <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                    {product.reportCount}x Dianalisis
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    {product.ingredientCount} bahan terdeteksi
                  </span>
                </div>
                <h4 className="font-black text-lg sm:text-xl text-slate-900 dark:text-slate-100 tracking-tight break-words">
                  {product.namaProduk}
                </h4>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 block">
                  Pertama dilaporkan:{" "}
                  {new Date(product.createdAt).toLocaleDateString("id-ID")}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal"
                className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto pr-1 mb-5 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                Daftar Komposisi Asli dari Analisis Pengguna
              </p>
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                {product.komposisiAsli}
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0 pt-4 border-t border-slate-100 dark:border-slate-800 mt-auto">
              {!isViewer && (
                <button
                  type="button"
                  onClick={() => onDelete(product.id, product.namaProduk)}
                  className="flex-1 py-2.5 px-4 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Abaikan Produk</span>
                </button>
              )}

              {canManageKatalog && (
                <Link
                  href={`/admin/products/create?pendingProductId=${encodeURIComponent(product.id)}`}
                  className="flex-1 py-2.5 px-4 bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold rounded-xl text-center transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>Tambah ke Katalog</span>
                </Link>
              )}

              {isViewer && !canManageKatalog && (
                <div className="flex-1 py-2.5 text-center text-xs font-bold text-slate-400 italic bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
                  Mode Pemantau: Aksi dinonaktifkan
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
