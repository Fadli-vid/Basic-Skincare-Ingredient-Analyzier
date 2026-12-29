// src/components/admin/products/ProductInspectModal.tsx
"use client";

import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  RefreshCw,
  Pencil,
  ExternalLink,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Copy,
} from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import type { Product } from "./types";

interface ProductInspectModalProps {
  product: Product | null;
  isViewer: boolean;
  isSyncingSingle: boolean;
  onClose: () => void;
  onSyncSingle: (product: Product) => void;
}

export default function ProductInspectModal({
  product,
  isViewer,
  isSyncingSingle,
  onClose,
  onSyncSingle,
}: ProductInspectModalProps) {
  return (
    <AnimatePresence>
      {product && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800"
          >
            {/* Accent Bar */}
            <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500 shrink-0" />

            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center shrink-0">
                  <AppIcon name="link" size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                    {product.namaProduk}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Audit relasi kamus &amp; status sinkronisasi bahan asing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Terhubung DB
                  </span>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-xl font-black text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {product.linkedIngredientCount ?? 0}
                    </span>
                    <span className="text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80 tabular-nums">
                      / {product.totalUniqueValidTokens ?? product.totalParsedIngredients ?? 0}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    Belum di Kamus
                  </span>
                  <span className="mt-1 block text-xl font-black text-amber-800 dark:text-amber-300 tabular-nums">
                    {product.unlinkedIngredientCount ?? 0}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Teks / Duplikat
                  </span>
                  <span className="mt-1 block text-xl font-black text-slate-800 dark:text-slate-200 tabular-nums">
                    {(product.genericNoiseCount ?? 0) + (product.duplicateTokenCount ?? 0)}
                  </span>
                </div>
              </div>

              {/* Notice if DB relation is behind current dictionary */}
              {(product.matchedResolvedCount ?? 0) > (product.linkedIngredientCount ?? 0) && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-300 font-medium">
                  <AppIcon name="info" size={16} className="mt-0.5 shrink-0" />
                  <span>
                    Kamus bahan kini mengenali{" "}
                    <strong className="font-extrabold">
                      {product.matchedResolvedCount} bahan
                    </strong>{" "}
                    (relasi DB tersimpan baru {product.linkedIngredientCount}). Klik{" "}
                    <strong className="font-extrabold">Sinkronkan Produk Ini</strong> di bawah
                    untuk memperbarui relasi DB.
                  </span>
                </div>
              )}

              {/* Daftar Bahan Asing Valid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <AppIcon name="question" size={14} />
                    Bahan Belum Ada di Kamus ({product.unknownIngredients?.length ?? 0})
                  </h3>
                  {(product.unknownIngredients?.length ?? 0) > 0 && (
                    <Link
                      href="/admin/reportbahan"
                      className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                    >
                      Buka Pusat Tinjauan
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                {product.unknownIngredients && product.unknownIngredients.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 overflow-hidden bg-slate-50/50 dark:bg-slate-800/30">
                    {product.unknownIngredients.map((u) => (
                      <div
                        key={`${u.orderIndex}-${u.normalizedName}`}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900/70"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                            {u.rawName}
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            Urutan label #{u.orderIndex} · INCI: {u.normalizedName}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {u.inReviewQueue ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Di Pusat Tinjauan ({u.reportCount}x)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70">
                              <Clock className="w-3.5 h-3.5" />
                              Belum Terkirim
                            </span>
                          )}
                          <Link
                            href={`/admin/reportbahan?search=${encodeURIComponent(u.rawName)}`}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 transition-colors"
                          >
                            Tinjau
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <AppIcon name="check" size={16} />
                    Seluruh bahan INCI valid pada produk ini sudah terdaftar di Kamus Bahan.
                  </div>
                )}
              </div>

              {/* Potongan Teks Tidak Valid */}
              {product.genericNoiseTokens && product.genericNoiseTokens.length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-800/60 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Potongan Teks Tidak Valid — Rapikan di Edit Produk
                    </h4>
                    <Link
                      href={`/admin/products/edit/${product.id}`}
                      className="text-[11px] font-bold text-rose-700 dark:text-rose-300 underline shrink-0"
                    >
                      Rapikan
                    </Link>
                  </div>
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-relaxed">
                    Kata deskriptor generik berikut tidak dikirim ke Pusat Tinjauan agar antrean
                    tetap bersih. Biasanya muncul karena koma yang terputus di label komposisi:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {product.genericNoiseTokens.map((tok, idx) => (
                      <span
                        key={`${tok}-${idx}`}
                        className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 border-dashed"
                      >
                        {tok}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Duplikat Token */}
              {product.duplicateTokens && product.duplicateTokens.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    Catatan Duplikat di Label ({product.duplicateTokens.length})
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tertulis lebih dari sekali pada teks komposisi (otomatis disatukan pada relasi
                    DB):{" "}
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {product.duplicateTokens.join(", ")}
                    </span>
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              {!isViewer ? (
                <button
                  type="button"
                  disabled={isSyncingSingle}
                  onClick={() => onSyncSingle(product)}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingSingle ? "animate-spin" : ""}`} />
                  {isSyncingSingle ? "Menyinkronkan..." : "Sinkronkan Produk Ini"}
                </button>
              ) : (
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  Mode Baca (Viewer)
                </span>
              )}

              <div className="flex items-center gap-2">
                <Link
                  href={`/admin/products/edit/${product.id}`}
                  className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Produk
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-900 dark:bg-slate-700 hover:bg-black dark:hover:bg-slate-600 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
