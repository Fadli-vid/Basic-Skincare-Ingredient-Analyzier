// src/components/admin/reportbahan/SystemUnknownsTab.tsx
// Tab 1 Pusat Tinjauan: Laporan Sistem (Bahan Asing) + Panel Deep Research AI
"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  Check,
  Clock,
  Link2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import type { ResearchEngine } from "@/components/DeepResearchProvider";
import PaginationBar from "./PaginationBar";
import type { PaginationMeta, UnknownReport } from "./types";

interface SystemUnknownsTabProps {
  reports: UnknownReport[];
  totalUnknownCount: number;
  pagination: PaginationMeta;
  trimmedSearch: string;
  sortBy: string;
  isFetching: boolean;
  adminName: string;
  isViewer: boolean;
  canManageKamus: boolean;
  selectedItems: Record<string, string>;
  isSelectingAll: boolean;
  isResearching: boolean;
  selectedEngine: ResearchEngine;
  customEndpoint: string;
  useLiveSearch: boolean;
  onToggleSelectId: (id: string, name: string) => void;
  onToggleSelectAll: () => void;
  onEngineChange: (engine: ResearchEngine) => void;
  onCustomEndpointChange: (val: string) => void;
  onUseLiveSearchChange: (val: boolean) => void;
  onDeepResearch: () => void;
  onToggleClaim: (id: string, currentClaim: string | null | undefined) => void;
  onDelete: (id: string, name: string) => void;
  onOpenMergeAlias: (report: UnknownReport) => void;
  onClearSearch: () => void;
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

export default function SystemUnknownsTab({
  reports,
  totalUnknownCount,
  pagination,
  trimmedSearch,
  sortBy,
  isFetching,
  adminName,
  isViewer,
  canManageKamus,
  selectedItems,
  isSelectingAll,
  isResearching,
  selectedEngine,
  customEndpoint,
  useLiveSearch,
  onToggleSelectId,
  onToggleSelectAll,
  onEngineChange,
  onCustomEndpointChange,
  onUseLiveSearchChange,
  onDeepResearch,
  onToggleClaim,
  onDelete,
  onOpenMergeAlias,
  onClearSearch,
  onPageChange,
}: SystemUnknownsTabProps) {
  const selectedCount = Object.keys(selectedItems).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="space-y-4"
    >
      {/* BAR AKSI DEEP RESEARCH & SELEKSI */}
      {totalUnknownCount > 0 && canManageKamus && (
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 p-3.5 bg-slate-50/90 dark:bg-slate-800/60 rounded-2xl border border-slate-200/85 dark:border-slate-700/80">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onToggleSelectAll}
              disabled={
                isResearching || isSelectingAll || pagination.totalItems === 0
              }
              className="text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-teal-300 dark:hover:border-teal-700 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSelectingAll
                ? "Memilih..."
                : selectedCount > 0
                  ? "Bersihkan Pilihan"
                  : "Pilih Semua (maks 200)"}
            </button>
            {selectedCount > 0 && (
              <span className="text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1 rounded-lg border border-teal-200/80 dark:border-teal-800 tabular-nums">
                {selectedCount}/
                {Math.min(pagination.totalItems || totalUnknownCount, 200)} dipilih
              </span>
            )}
          </div>

          {selectedCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <select
                value={JSON.stringify({
                  provider: selectedEngine.provider,
                  model: selectedEngine.model,
                })}
                onChange={(e) => {
                  const newEngine = JSON.parse(e.target.value);
                  onEngineChange({
                    ...newEngine,
                    useReasoning: selectedEngine.useReasoning,
                  });
                }}
                disabled={isResearching}
                className="px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-teal-500 disabled:opacity-50 cursor-pointer"
              >
                <optgroup label="Google Gemini">
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemini-3.5-flash-lite",
                    })}
                  >
                    Gemini 3.5 Flash-Lite
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemini-3.1-flash-lite-preview",
                    })}
                  >
                    Gemini 3.1 Flash-Lite Preview
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemini-3-flash-preview",
                    })}
                  >
                    Gemini 3 Flash Preview
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemini-2.5-pro",
                    })}
                  >
                    Gemini 2.5 Pro
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemini-2.5-flash",
                    })}
                  >
                    Gemini 2.5 Flash
                  </option>
                </optgroup>
                <optgroup label="Google Gemma">
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemma-4-31b-it",
                    })}
                  >
                    Gemma 4 31B
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "gemini",
                      model: "gemma-4-26b-a4b-it",
                    })}
                  >
                    Gemma 4 26B MoE
                  </option>
                </optgroup>
                <optgroup label="ByteDance Ark">
                  <option
                    value={JSON.stringify({
                      provider: "byteplus",
                      model: "ep-20260505074455-nplpn",
                    })}
                  >
                    DeepSeek-V3.2
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "byteplus",
                      model: "ep-20260505075908-hgqh7",
                    })}
                  >
                    GLM-4.7
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "byteplus",
                      model: "custom",
                    })}
                  >
                    -- Endpoint ID Custom --
                  </option>
                </optgroup>
                <optgroup label="OpenRouter">
                  <option
                    value={JSON.stringify({
                      provider: "openrouter",
                      model: "deepseek/deepseek-v4-flash",
                    })}
                  >
                    DeepSeek V4 Flash
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "openrouter",
                      model: "anthropic/claude-3.5-sonnet",
                    })}
                  >
                    Claude 3.5 Sonnet
                  </option>
                  <option
                    value={JSON.stringify({
                      provider: "openrouter",
                      model: "custom",
                    })}
                  >
                    -- Model ID Custom --
                  </option>
                </optgroup>
              </select>

              {selectedEngine.provider === "gemini" &&
                selectedEngine.model.startsWith("gemini-2") && (
                  <label className="flex items-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useLiveSearch}
                      onChange={(e) => onUseLiveSearchChange(e.target.checked)}
                      disabled={isResearching}
                      className="w-3.5 h-3.5 accent-teal-600"
                    />
                    <AppIcon name="globe" size={13} />
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Live Search
                    </span>
                  </label>
                )}

              {selectedEngine.provider === "openrouter" && (
                <label className="flex items-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedEngine.useReasoning || false}
                    onChange={(e) =>
                      onEngineChange({
                        ...selectedEngine,
                        useReasoning: e.target.checked,
                      })
                    }
                    disabled={isResearching}
                    className="w-3.5 h-3.5 accent-indigo-600"
                  />
                  <AppIcon name="brain" size={13} />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Reasoning
                  </span>
                </label>
              )}

              {(selectedEngine.provider === "byteplus" ||
                selectedEngine.provider === "openrouter") &&
                selectedEngine.model === "custom" && (
                  <input
                    type="text"
                    placeholder={
                      selectedEngine.provider === "byteplus"
                        ? "Endpoint ID (ep-...)"
                        : "Model ID (provider/model)"
                    }
                    value={customEndpoint}
                    onChange={(e) => onCustomEndpointChange(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-teal-300 dark:border-teal-700 rounded-xl outline-none w-44"
                  />
                )}

              {selectedEngine.provider === "openrouter" && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch(
                        "/api/admin/openrouter/reset-cooldown",
                        { method: "POST" }
                      );
                      if (res.ok)
                        alert(
                          "Semua cooldown OpenRouter API key berhasil di-reset!"
                        );
                      else alert("Gagal mereset cooldown.");
                    } catch {
                      alert("Terjadi kesalahan saat mereset cooldown.");
                    }
                  }}
                  disabled={isResearching}
                  className="px-2.5 py-2 text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 rounded-xl transition-colors inline-flex items-center gap-1 cursor-pointer"
                  title="Reset Cooldown Semua Key"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Key</span>
                </button>
              )}

              <button
                type="button"
                onClick={onDeepResearch}
                disabled={isResearching}
                className="px-4 py-2 bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isResearching ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Sedang Riset...</span>
                  </>
                ) : (
                  <>
                    <AppIcon name="microscope" size={14} />
                    <span>Riset AI ({selectedCount})</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* EMPTY STATES ATAU TABEL */}
      {totalUnknownCount === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <AppIcon name="sparkles" size={36} className="mx-auto" />
          <p className="text-sm font-black text-slate-800 dark:text-slate-200">
            Sistem Bersih!
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tidak ada bahan asing yang antre untuk ditinjau.
          </p>
        </div>
      ) : reports.length === 0 ? (
        <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
          <AppIcon name="search" size={34} className="mx-auto opacity-75" />
          <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
            Tidak ada bahan asing cocok dengan &quot;{trimmedSearch}&quot;.
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Pencarian</span>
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
                  {canManageKamus && (
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={selectedCount > 0}
                        onChange={onToggleSelectAll}
                        disabled={isResearching || isSelectingAll}
                        aria-label="Pilih semua bahan asing"
                        className="w-4 h-4 rounded accent-teal-600 cursor-pointer disabled:opacity-50"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 whitespace-nowrap">
                    Nama Bahan (INCI)
                  </th>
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
                key={`${pagination.page}-${trimmedSearch}-${sortBy}`}
                variants={containerVariants}
                initial="hidden"
                animate="visible"
                className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900"
              >
                {reports.map((report) => {
                  const isClaimedByMe = report.analyzedBy === adminName;
                  const isClaimedByOther =
                    Boolean(report.analyzedBy) &&
                    report.analyzedBy !== adminName;
                  const isSelected = report.id in selectedItems;

                  return (
                    <motion.tr
                      variants={itemVariants}
                      key={report.id}
                      className={`transition-colors group ${
                        isSelected
                          ? "bg-teal-50/45 dark:bg-teal-950/25"
                          : isClaimedByMe
                            ? "bg-emerald-50/60 dark:bg-emerald-950/25"
                            : isClaimedByOther
                              ? "bg-slate-50 dark:bg-slate-800/40 opacity-75"
                              : "hover:bg-slate-50/80 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      {canManageKamus && (
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() =>
                              onToggleSelectId(report.id, report.name)
                            }
                            disabled={
                              isResearching ||
                              isClaimedByOther ||
                              (!isSelected && selectedCount >= 200)
                            }
                            aria-label={`Pilih ${report.name}`}
                            className="w-4 h-4 rounded accent-teal-600 cursor-pointer disabled:opacity-50"
                          />
                        </td>
                      )}

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`font-bold text-sm leading-snug break-words ${
                              isClaimedByOther
                                ? "text-slate-400"
                                : "text-slate-900 dark:text-slate-100"
                            }`}
                          >
                            {report.name}
                          </span>
                          {report.suggestedMatch && (
                            <button
                              type="button"
                              disabled={!canManageKamus}
                              onClick={() => onOpenMergeAlias(report)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors disabled:opacity-60 text-left cursor-pointer"
                              title="Klik untuk gabungkan sebagai alias"
                            >
                              <AppIcon name="bulb" size={12} />
                              <span>Mirip:</span>
                              <span className="capitalize underline decoration-dotted font-bold">
                                {report.suggestedMatch.name}
                              </span>
                            </button>
                          )}
                          {report.analyzedBy && (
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
                                : `Dicek: ${report.analyzedBy}`}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-block bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 rounded-full font-black text-[11px] border border-amber-200/80 dark:border-amber-800 tabular-nums">
                          {report.reportCount}x
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-slate-500 dark:text-slate-400 font-medium text-xs whitespace-nowrap">
                        {new Date(report.createdAt).toLocaleDateString("id-ID")}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isViewer && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleClaim(report.id, report.analyzedBy)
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

                          {canManageKamus && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenMergeAlias(report)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title="Gabungkan sebagai alias bahan eksisting"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>Alias</span>
                              </button>
                              <Link
                                href={`/admin/dashboard/create?name=${encodeURIComponent(report.name)}`}
                                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white transition-colors inline-flex items-center gap-1"
                              >
                                <Plus className="w-3 h-3" strokeWidth={2.5} />
                                <span>Buat</span>
                              </Link>
                            </>
                          )}

                          {!isViewer ? (
                            <button
                              type="button"
                              onClick={() => onDelete(report.id, report.name)}
                              title="Abaikan dan hapus dari antrean"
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
            itemLabel="bahan asing"
            isFetching={isFetching}
            onPageChange={onPageChange}
          />
        </>
      )}
    </motion.div>
  );
}
