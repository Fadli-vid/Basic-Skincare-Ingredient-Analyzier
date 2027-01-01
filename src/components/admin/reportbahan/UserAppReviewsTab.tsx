// src/components/admin/reportbahan/UserAppReviewsTab.tsx
"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  Circle,
  Gift,
  Trash2,
  User as UserIcon,
  Calendar,
  X,
  Loader2,
  Lock,
  Sparkles,
} from "lucide-react";
import ReviewFaceIcon, {
  REVIEW_RATING_META,
  getRatingMeta,
} from "@/components/feedback/ReviewFaceIcon";
import PaginationBar from "./PaginationBar";
import type { AppReviewItem, AppReviewStats, PaginationMeta } from "./types";

interface UserAppReviewsTabProps {
  items: AppReviewItem[];
  stats: AppReviewStats;
  pagination: PaginationMeta;
  ratingFilter: string;
  statusFilter: string;
  isFetching: boolean;
  isViewer: boolean;
  canReward: boolean;
  adminName: string;
  onRatingFilterChange: (rating: string) => void;
  onStatusFilterChange: (status: string) => void;
  onPageChange: (page: number) => void;
  onToggleReviewed: (item: AppReviewItem) => Promise<void>;
  onDelete: (item: AppReviewItem) => Promise<void>;
  onRewardSubmitted: () => void;
}

const RATING_LEVELS: (1 | 2 | 3 | 4 | 5)[] = [5, 4, 3, 2, 1];

function formatContextBadge(
  pageContext: string | null,
  analysisMode: string | null
): string | null {
  if (analysisMode === "HYBRID") return "Pasca AI-Hybrid";
  if (analysisMode === "FAST") return "Pasca Sistem Cepat";
  if (pageContext === "SINGLE_ANALYZER") return "Halaman Analisis";
  if (pageContext === "MANUAL_MENU") return "Menu Ulasan";
  if (pageContext === "DASHBOARD") return "Dashboard";
  return null;
}

export default function UserAppReviewsTab({
  items,
  stats,
  pagination,
  ratingFilter,
  statusFilter,
  isFetching,
  isViewer,
  canReward,
  adminName,
  onRatingFilterChange,
  onStatusFilterChange,
  onPageChange,
  onToggleReviewed,
  onDelete,
  onRewardSubmitted,
}: UserAppReviewsTabProps) {
  const [rewardTarget, setRewardTarget] = useState<AppReviewItem | null>(null);
  const [rewardPoints, setRewardPoints] = useState("5");
  const [adminPassword, setAdminPassword] = useState("");
  const [rewardError, setRewardError] = useState("");
  const [isSendingReward, setIsSendingReward] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const openRewardModal = (item: AppReviewItem) => {
    setRewardTarget(item);
    setRewardPoints("5");
    setAdminPassword("");
    setRewardError("");
  };

  const handleSendReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardTarget) return;

    const pts = Number.parseInt(rewardPoints, 10);
    if (!Number.isFinite(pts) || pts < 1 || pts > 500) {
      setRewardError("Jumlah kredit harus antara 1 hingga 500 poin.");
      return;
    }
    if (!adminPassword.trim()) {
      setRewardError("Masukkan sandi admin Anda untuk konfirmasi.");
      return;
    }

    setIsSendingReward(true);
    setRewardError("");

    try {
      const res = await fetch("/api/admin/reportbahan/app-reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REWARD",
          id: rewardTarget.id,
          rewardPoints: pts,
          adminUsername: adminName,
          adminPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setRewardError(data.message || "Gagal mengirim reward kredit.");
        return;
      }

      setRewardTarget(null);
      setAdminPassword("");
      onRewardSubmitted();
    } catch {
      setRewardError("Terjadi kesalahan jaringan saat mengirim reward.");
    } finally {
      setIsSendingReward(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* RINGKASAN CSAT + FILTER DISTRIBUSI 5 EKSPRESI */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Rata-rata Kepuasan
            </p>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-2xl font-black text-teal-600 dark:text-teal-400 tabular-nums leading-none">
                {stats.totalCount > 0 ? stats.avgRating.toFixed(1) : "—"}
              </span>
              <span className="text-xs font-bold text-slate-400">/ 5.0</span>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRatingFilterChange("ALL")}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer tabular-nums ${
                ratingFilter === "ALL"
                  ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-300"
              }`}
            >
              Semua ({stats.totalCount})
            </button>

            {RATING_LEVELS.map((lvl) => {
              const active = ratingFilter === String(lvl);
              const count = stats.distribution[lvl] ?? 0;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() =>
                    onRatingFilterChange(active ? "ALL" : String(lvl))
                  }
                  title={`Filter ${REVIEW_RATING_META[lvl].label}`}
                  className={`px-2 py-1 rounded-xl text-[11px] font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    active
                      ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-2xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                  }`}
                >
                  <ReviewFaceIcon rating={lvl} selected={active} size={18} />
                  <span>{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Status */}
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter status tinjauan review"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold outline-none focus:ring-2 focus:ring-teal-500/40 cursor-pointer"
          >
            <option value="ALL">Semua Status</option>
            <option value="UNREAD">Belum Dibaca ({stats.unreadCount})</option>
            <option value="REVIEWED">Sudah Ditinjau</option>
            <option value="REWARDED">Sudah Diberi Reward ({stats.rewardedCount})</option>
          </select>
        </div>
      </div>

      {/* DAFTAR REVIEW PENGGUNA */}
      {items.length === 0 && !isFetching ? (
        <div className="py-16 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2 px-4">
          <div className="flex justify-center">
            <ReviewFaceIcon rating={5} size={40} />
          </div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Belum ada review pengguna pada filter ini
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Penilaian dan masukan kepuasan aplikasi dari pengguna akan masuk otomatis ke sini.
          </p>
        </div>
      ) : (
        <div
          className={`space-y-2.5 transition-opacity ${
            isFetching ? "opacity-60 pointer-events-none" : ""
          }`}
        >
          {items.map((item) => {
            const meta = getRatingMeta(item.rating);
            const userName = item.user.name || item.user.email || "Pengguna";
            const contextLabel = formatContextBadge(
              item.pageContext,
              item.analysisMode
            );
            const dateLabel = new Date(item.createdAt).toLocaleString("id-ID", {
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border transition-all ${
                  !item.isReviewed
                    ? "bg-white dark:bg-slate-900 border-teal-200/90 dark:border-teal-800/70 shadow-2xs"
                    : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5">
                  {/* Kiri: Profil + Rating + Komentar */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="shrink-0 mt-0.5">
                      <ReviewFaceIcon
                        rating={meta.value}
                        selected
                        size={36}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                          <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                          {userName}
                        </span>

                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
                        >
                          {meta.value}/5 · {meta.label}
                        </span>

                        {!item.isReviewed && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                            Baru
                          </span>
                        )}

                        {contextLabel && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                            {contextLabel}
                          </span>
                        )}

                        {item.reward > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <Sparkles className="w-3 h-3" />+{item.reward} Kredit
                            {item.rewardedBy ? ` · ${item.rewardedBy}` : ""}
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {item.comment ? (
                          item.comment
                        ) : (
                          <span className="italic text-slate-400 dark:text-slate-500">
                            Hanya memberikan rating kepuasan tanpa komentar tambahan.
                          </span>
                        )}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {dateLabel}
                        </span>
                        {item.user.email && (
                          <span className="truncate">{item.user.email}</span>
                        )}
                        <span className="tabular-nums">
                          Saldo user: {item.user.points} poin
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Kanan: Aksi Admin */}
                  {!isViewer && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-12 md:pl-0">
                      <button
                        type="button"
                        disabled={togglingId === item.id}
                        onClick={async () => {
                          setTogglingId(item.id);
                          try {
                            await onToggleReviewed(item);
                          } finally {
                            setTogglingId(null);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                          item.isReviewed
                            ? "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-300"
                            : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {item.isReviewed ? (
                          <>
                            <Circle className="w-3.5 h-3.5" />
                            Ditinjau
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Tandai Dibaca
                          </>
                        )}
                      </button>

                      {canReward && item.reward === 0 && (
                        <button
                          type="button"
                          onClick={() => openRewardModal(item)}
                          className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-white border border-amber-200 dark:border-amber-800 transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          Beri Reward
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={async () => {
                          setDeletingId(item.id);
                          try {
                            await onDelete(item);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        title="Hapus review"
                        className="w-8 h-8 rounded-xl bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 inline-flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PAGINASI 10 DATA PER HALAMAN */}
      <PaginationBar
        pagination={pagination}
        itemLabel="review pengguna"
        isFetching={isFetching}
        onPageChange={onPageChange}
      />

      {/* MODAL BERI REWARD KREDIT POIN (DENGAN KONFIRMASI SANDI ADMIN) */}
      <AnimatePresence>
        {rewardTarget && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => {
              if (!isSendingReward) setRewardTarget(null);
            }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSendReward}
              className="bg-white dark:bg-slate-900 w-full max-w-md rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-500" />

              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Gift className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Beri Reward Kredit Poin
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Untuk: {rewardTarget.user.name || rewardTarget.user.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSendingReward}
                  onClick={() => setRewardTarget(null)}
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    Rating: {rewardTarget.rating}/5 (
                    {getRatingMeta(rewardTarget.rating).label})
                  </p>
                  {rewardTarget.comment && (
                    <p className="text-slate-500 dark:text-slate-400 line-clamp-2 italic">
                      &ldquo;{rewardTarget.comment}&rdquo;
                    </p>
                  )}
                </div>

                {/* Pilihan Cepat Kredit */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="reward-points-input"
                    className="block font-bold text-slate-700 dark:text-slate-300"
                  >
                    Jumlah Kredit Reward (Poin)
                  </label>
                  <div className="flex items-center gap-1.5 mb-2">
                    {[2, 5, 10, 20].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRewardPoints(String(preset))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          rewardPoints === String(preset)
                            ? "bg-amber-500 text-white border-amber-500"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        +{preset}
                      </button>
                    ))}
                  </div>
                  <input
                    id="reward-points-input"
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={rewardPoints}
                    onChange={(e) => setRewardPoints(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                {/* Verifikasi Sandi Admin */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="reward-admin-password"
                    className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    Konfirmasi Sandi Admin ({adminName})
                  </label>
                  <input
                    id="reward-admin-password"
                    type="password"
                    required
                    placeholder="Masukkan sandi akun admin Anda"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                {rewardError && (
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 rounded-xl">
                    {rewardError}
                  </p>
                )}
              </div>

              <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSendingReward}
                  onClick={() => setRewardTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSendingReward}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSendingReward ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Mengirim...
                    </>
                  ) : (
                    <>
                      <Gift className="w-3.5 h-3.5" />
                      Kirim +{rewardPoints || 0} Poin
                    </>
                  )}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
