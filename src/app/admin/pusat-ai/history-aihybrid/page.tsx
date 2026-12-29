// src/app/admin/pusat-ai/history-aihybrid/page.tsx
"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Search,
  X,
  Download,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  Loader2,
  Database,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import PaginationBar from "@/components/admin/reportbahan/PaginationBar";
import { getProductTypeMeta } from "@/components/admin/products/types";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";

interface AiAdjustmentItem {
  trigger: string;
  neutralizers?: string[];
  reasoning?: string;
  restored: number;
}

interface AiHybridDataShape {
  overallSummary?: {
    recommendationStatus?: string;
    suitabilitySummary?: string;
  };
  adjustmentsSummary?: AiAdjustmentItem[];
}

interface CacheHistoryItem {
  id: string;
  cacheKey: string;
  ingredientsInput: string;
  productType?: string | null;
  modelUsed: string;
  aiResponse: {
    aiHybridData?: AiHybridDataShape;
    [key: string]: unknown;
  } | null;
  createdAt: string;
}

const ITEMS_PER_PAGE = 10;

function isGrokDirect(modelUsed: string): boolean {
  return modelUsed.toLowerCase().startsWith("grok-");
}

function getModelBadgeClass(modelUsed: string): string {
  if (modelUsed.includes("gemini")) {
    return "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
  }
  if (modelUsed.startsWith("ep-")) {
    return "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800";
  }
  if (isGrokDirect(modelUsed)) {
    return "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100";
  }
  return "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800";
}

function getStatusVisual(status?: string): {
  title: string;
  icon: AppIconName;
  boxClass: string;
} {
  switch (status) {
    case "SANGAT_DIREKOMENDASIKAN":
      return {
        title: "Sangat Direkomendasikan",
        icon: "sparkles",
        boxClass:
          "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      };
    case "DIREKOMENDASIKAN":
      return {
        title: "Direkomendasikan / Cocok",
        icon: "check",
        boxClass:
          "bg-sky-50 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800",
      };
    case "BOLEH_DICOBA":
      return {
        title: "Perlu Patch Test / Boleh Dicoba",
        icon: "warning",
        boxClass:
          "bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      };
    case "KURANG_DISARANKAN":
      return {
        title: "Kurang Disarankan",
        icon: "crossMark",
        boxClass:
          "bg-orange-50 dark:bg-orange-950/30 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800",
      };
    case "TIDAK_DIREKOMENDASIKAN":
      return {
        title: "Sangat Tidak Disarankan",
        icon: "prohibited",
        boxClass:
          "bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      };
    default:
      return {
        title: status || "Tidak Diketahui",
        icon: "info",
        boxClass:
          "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700",
      };
  }
}

export default function AIHybridHistoryPage() {
  const { authState, handleLogout, router } = usePusatAiAuth();

  const [historyItems, setHistoryItems] = useState<CacheHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedModelFilter, setSelectedModelFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedItemDetail, setSelectedItemDetail] = useState<CacheHistoryItem | null>(null);
  const [deleteConfirmType, setDeleteConfirmType] = useState<"single" | "model" | "all" | null>(
    null
  );
  const [targetIdToDelete, setTargetIdToDelete] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/pusat-ai", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setHistoryItems(Array.isArray(data) ? data : []);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal menarik data riwayat cache:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [authState.status]);

  const uniqueModels = useMemo(
    () => Array.from(new Set(historyItems.map((item) => item.modelUsed))),
    [historyItems]
  );

  const stats = useMemo(() => {
    const gemini = historyItems.filter((i) => i.modelUsed.includes("gemini")).length;
    const byteplus = historyItems.filter((i) => i.modelUsed.startsWith("ep-")).length;
    const grok = historyItems.filter((i) => isGrokDirect(i.modelUsed)).length;
    const openRouter = historyItems.length - gemini - byteplus - grok;
    return {
      total: historyItems.length,
      gemini,
      byteplus,
      openRouter,
      grok,
    };
  }, [historyItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return historyItems.filter((item) => {
      if (selectedModelFilter !== "all" && item.modelUsed !== selectedModelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.ingredientsInput.toLowerCase().includes(q) ||
        item.modelUsed.toLowerCase().includes(q) ||
        (item.productType || "").toLowerCase().includes(q)
      );
    });
  }, [historyItems, selectedModelFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredItems.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredItems, safePage]);

  const executeDelete = async () => {
    setIsActionLoading(true);
    try {
      let url = "/api/pusat-ai";
      if (deleteConfirmType === "single" && targetIdToDelete) {
        url += `?id=${encodeURIComponent(targetIdToDelete)}`;
      } else if (deleteConfirmType === "model" && selectedModelFilter !== "all") {
        url += `?model=${encodeURIComponent(selectedModelFilter)}`;
      } else if (deleteConfirmType === "all") {
        url += "?all=true";
      } else {
        setDeleteConfirmType(null);
        setIsActionLoading(false);
        return;
      }

      const res = await fetch(url, { method: "DELETE" });
      if (res.ok) {
        if (deleteConfirmType === "single" && targetIdToDelete) {
          setHistoryItems((prev) => prev.filter((item) => item.id !== targetIdToDelete));
        } else if (deleteConfirmType === "model" && selectedModelFilter !== "all") {
          setHistoryItems((prev) =>
            prev.filter((item) => item.modelUsed !== selectedModelFilter)
          );
          setSelectedModelFilter("all");
        } else if (deleteConfirmType === "all") {
          setHistoryItems([]);
          setSelectedModelFilter("all");
        }
        setDeleteConfirmType(null);
        setTargetIdToDelete(null);
      } else {
        alert("Gagal menghapus cache.");
      }
    } catch {
      alert("Terjadi kesalahan sistem saat menghapus.");
    } finally {
      setIsActionLoading(false);
    }
  };

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center p-4">
        <AccessDeniedModal
          isOpen
          message={authState.accessDeniedMessage}
          onClose={() => router.push("/admin/login")}
        />
      </div>
    );
  }

  if (authState.status !== "authorized") return null;

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* Clean Subpage Header (No Nav, No Crowded Title) */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          showNav={false}
        />

        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/pusat-ai"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:border-violet-300 dark:hover:border-violet-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pusat AI
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70 text-xs font-bold">
            <AppIcon name="clipboard" size={14} />
            Riwayat &amp; Cache AI-Hybrid
          </span>
        </div>

        {/* Compact Provider Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            {
              label: "Total Cache",
              value: stats.total,
              tone: "text-violet-600 dark:text-violet-400",
            },
            {
              label: "Gemini",
              value: stats.gemini,
              tone: "text-emerald-600 dark:text-emerald-400",
            },
            {
              label: "BytePlus (Ark)",
              value: stats.byteplus,
              tone: "text-blue-600 dark:text-blue-400",
            },
            {
              label: "OpenRouter",
              value: stats.openRouter,
              tone: "text-orange-600 dark:text-orange-400",
            },
            {
              label: "Grok (xAI)",
              value: stats.grok,
              tone: "text-slate-900 dark:text-slate-100",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs"
            >
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {stat.label}
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className={`text-2xl font-black tabular-nums ${stat.tone}`}>
                  {stat.value}
                </span>
                <span className="text-[11px] font-semibold text-slate-400">entri</span>
              </div>
            </div>
          ))}
        </div>

        {/* MAIN TABLE CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-violet-500 via-indigo-500 to-teal-400" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
                {/* Search */}
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari komposisi, model, atau kategori..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-violet-500/40"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setCurrentPage(1);
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Filter Model */}
                <select
                  aria-label="Filter Model AI"
                  value={selectedModelFilter}
                  onChange={(e) => {
                    setSelectedModelFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-violet-500/40 cursor-pointer"
                >
                  <option value="all">Semua Model ({stats.total})</option>
                  {uniqueModels.map((model) => (
                    <option key={model} value={model}>
                      {model} ({historyItems.filter((item) => item.modelUsed === model).length})
                    </option>
                  ))}
                </select>
              </div>

              {/* Bulk Actions */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedModelFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmType("model")}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-500 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-200 dark:border-amber-800 text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Cache Model Ini
                  </button>
                )}

                {stats.total > 0 && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmType("all")}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200 dark:border-rose-800 text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Bersihkan Semua
                  </button>
                )}
              </div>
            </div>

            {/* Table Content */}
            {isLoading ? (
              <div className="py-16 text-center space-y-2.5">
                <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-400">
                  Memuat riwayat cache AI...
                </p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-16 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2 px-4">
                <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center mx-auto shadow-2xs">
                  <Database className="w-5 h-5 text-slate-400" />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Tidak ada riwayat cache yang ditemukan
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hasil pemindaian AI-Hybrid akan otomatis dicatat di sini untuk menghemat token.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Waktu</th>
                        <th className="py-3 px-3">Model AI</th>
                        <th className="py-3 px-3">Kategori</th>
                        <th className="py-3 px-3 w-[38%]">Komposisi Bahan</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {paginatedItems.map((item) => {
                        const typeMeta = item.productType
                          ? getProductTypeMeta(item.productType)
                          : null;

                        return (
                          <tr
                            key={item.id}
                            onClick={() => setSelectedItemDetail(item)}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group"
                          >
                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                              {new Date(item.createdAt).toLocaleString("id-ID", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${getModelBadgeClass(
                                  item.modelUsed
                                )}`}
                              >
                                {item.modelUsed}
                              </span>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              {typeMeta ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${typeMeta.badgeClass}`}
                                >
                                  <AppIcon name={typeMeta.icon} size={13} />
                                  {typeMeta.shortLabel}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>

                            <td className="py-3.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 max-w-md">
                              <p className="line-clamp-1">{item.ingredientsInput}</p>
                            </td>

                            <td
                              className="py-3.5 px-4 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    window.open(
                                      `/api/pusat-ai?id=${encodeURIComponent(item.id)}&downloadPrompt=true`,
                                      "_blank"
                                    )
                                  }
                                  title="Unduh Prompt AI"
                                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-violet-50 dark:hover:bg-violet-950/50 text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 border border-transparent hover:border-violet-200 dark:hover:border-violet-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTargetIdToDelete(item.id);
                                    setDeleteConfirmType("single");
                                  }}
                                  title="Hapus Cache Ini"
                                  className="w-8 h-8 rounded-lg bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 inline-flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  pagination={{
                    page: safePage,
                    limit: ITEMS_PER_PAGE,
                    totalItems: filteredItems.length,
                    totalPages,
                  }}
                  itemLabel="entri cache"
                  isFetching={false}
                  onPageChange={(nextPage) => setCurrentPage(nextPage)}
                />
              </>
            )}
          </div>
        </motion.div>
      </div>

      {/* DETAIL MODAL */}
      <AnimatePresence>
        {selectedItemDetail && (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setSelectedItemDetail(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 max-w-2xl w-full rounded-3xl shadow-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 flex flex-col max-h-[86vh]"
            >
              <div className="h-1 w-full bg-gradient-to-r from-violet-500 via-indigo-500 to-teal-400 shrink-0" />

              {/* Header */}
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                    Detail Cache AI-Hybrid
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Model:{" "}
                    <span className="font-mono font-bold text-violet-600 dark:text-violet-400">
                      {selectedItemDetail.modelUsed}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItemDetail(null)}
                  aria-label="Tutup modal"
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
                <div className="space-y-1.5">
                  <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">
                    Komposisi Input
                  </h4>
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-2xl text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-800 leading-relaxed">
                    {selectedItemDetail.ingredientsInput}
                  </div>
                </div>

                {selectedItemDetail.aiResponse?.aiHybridData && (() => {
                  const hybrid = selectedItemDetail.aiResponse.aiHybridData;
                  const overall = hybrid.overallSummary;
                  const visual = getStatusVisual(overall?.recommendationStatus);
                  const adjustments = hybrid.adjustmentsSummary || [];

                  return (
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">
                        Rangkuman AI-Hybrid
                      </h4>

                      <div className={`p-4 rounded-2xl border space-y-1.5 ${visual.boxClass}`}>
                        <div className="flex items-center gap-2 font-extrabold text-sm">
                          <AppIcon name={visual.icon} size={18} />
                          <span>{visual.title}</span>
                        </div>
                        {overall?.suitabilitySummary && (
                          <p className="text-xs font-medium leading-relaxed opacity-90">
                            {overall.suitabilitySummary}
                          </p>
                        )}
                      </div>

                      {adjustments.length > 0 && (
                        <div className="space-y-2">
                          <h5 className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                            Netralisasi Risiko Bahan
                          </h5>
                          <div className="space-y-2">
                            {adjustments.map((adj, idx) => (
                              <div
                                key={idx}
                                className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200/70 dark:border-slate-700/70 text-xs flex justify-between items-start gap-3"
                              >
                                <div className="space-y-1">
                                  <div className="font-bold text-slate-800 dark:text-slate-200">
                                    Bahan:{" "}
                                    <span className="text-rose-600 dark:text-rose-400 font-extrabold">
                                      {adj.trigger}
                                    </span>
                                  </div>
                                  {adj.neutralizers && adj.neutralizers.length > 0 && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Dinetralkan oleh:{" "}
                                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                                        {adj.neutralizers.join(", ")}
                                      </span>
                                    </div>
                                  )}
                                  {adj.reasoning && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                                      {adj.reasoning}
                                    </p>
                                  )}
                                </div>
                                <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 tabular-nums">
                                  +{adj.restored} Poin
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="space-y-1.5">
                  <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">
                    Respons JSON Mentah
                  </h4>
                  <pre className="p-4 bg-slate-950 rounded-2xl font-mono text-xs text-emerald-400 border border-slate-800 overflow-x-auto max-h-64">
                    {JSON.stringify(selectedItemDetail.aiResponse, null, 2)}
                  </pre>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 sm:px-6 py-4 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      `/api/pusat-ai?id=${encodeURIComponent(selectedItemDetail.id)}&downloadPrompt=true`,
                      "_blank"
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Prompt AI
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedItemDetail(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-black dark:hover:bg-slate-600 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CONFIRM DELETE MODAL */}
      <AnimatePresence>
        {deleteConfirmType && (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => {
              if (!isActionLoading) {
                setDeleteConfirmType(null);
                setTargetIdToDelete(null);
              }
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 max-w-md w-full rounded-3xl p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800 space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <div className="text-center space-y-1.5">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {deleteConfirmType === "single" && "Hapus Cache Spesifik?"}
                  {deleteConfirmType === "model" && "Hapus Cache Model AI?"}
                  {deleteConfirmType === "all" && "Bersihkan Semua Cache?"}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  {deleteConfirmType === "single" &&
                    "Hasil analisis untuk komposisi ini akan dihapus permanen dari cache database."}
                  {deleteConfirmType === "model" &&
                    `Semua cache yang diproses oleh model "${selectedModelFilter}" akan dihapus.`}
                  {deleteConfirmType === "all" &&
                    "Seluruh riwayat cache pencarian AI-Hybrid akan dikosongkan. Analisis berikutnya akan memanggil LLM baru."}
                </p>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmType(null);
                    setTargetIdToDelete(null);
                  }}
                  disabled={isActionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={executeDelete}
                  disabled={isActionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isActionLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      Ya, Hapus
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
