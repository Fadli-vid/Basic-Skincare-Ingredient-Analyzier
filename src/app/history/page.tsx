"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Bookmark, RotateCcw, Trash2 } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import { computeOverallScore } from "@/lib/clinicalEvidence/overallScore";
import { ProductType } from "@prisma/client";

interface AnalysisHistory {
  id: string;
  productName: string | null;
  productType: ProductType;
  ingredientsInput: string;
  matchScore: number;
  safetyScore: number;
  isSaved: boolean;
  createdAt: string;
}

const TYPE_INFO: Record<string, { label: string; icon: AppIconName; gradient: string }> = {
  FACEWASH: { label: "Face Wash", icon: "bubbles", gradient: "from-teal-400 to-cyan-400" },
  MOISTURIZER: { label: "Moisturizer", icon: "droplet", gradient: "from-indigo-400 to-violet-400" },
  SUNSCREEN: { label: "Sunscreen", icon: "sun", gradient: "from-amber-400 to-orange-400" },
};

// --- KOMPONEN KARTU ---
function HistoryCard({ history, onToggleSave, onDelete, onAnalyze }: {
  history: AnalysisHistory;
  onToggleSave: () => void;
  onDelete: () => void;
  onAnalyze: () => void;
}) {
  const date = new Date(history.createdAt).toLocaleDateString("id-ID", { day: 'numeric', month: 'short', year: 'numeric' });
  const time = new Date(history.createdAt).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' });
  const typeInfo = TYPE_INFO[history.productType] || { label: history.productType, icon: "lotion" as AppIconName, gradient: "from-slate-400 to-slate-500" };

  const overall = computeOverallScore({
    safetyScore: history.safetyScore,
    matchScore: history.matchScore,
  });

  const scoreColor = (s: number) =>
    s >= 80
      ? "text-emerald-600 dark:text-emerald-400"
      : s >= 60
        ? "text-amber-600 dark:text-amber-400"
        : s >= 40
          ? "text-orange-600 dark:text-orange-400"
          : "text-rose-600 dark:text-rose-400";

  const overallSurface =
    overall.overallScore >= 80
      ? "bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/60"
      : overall.overallScore >= 60
        ? "bg-amber-50/75 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60"
        : overall.overallScore >= 40
          ? "bg-orange-50/75 dark:bg-orange-950/25 border-orange-200/80 dark:border-orange-800/60"
          : "bg-rose-50/75 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-800/60";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: -4 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="glass-card glass-card-hover rounded-2xl relative overflow-hidden border border-slate-200/80 group"
    >
      {/* Gradient accent bar atas — warna sesuai tipe produk */}
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${typeInfo.gradient} opacity-50 group-hover:opacity-100 transition-opacity`} />

      <div className="p-3 sm:p-4 md:p-5">
        {/* Row 1: Info + Bookmark */}
        <div className="flex justify-between items-start mb-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-sm text-gray-900 truncate leading-tight">
              {history.productName || "Produk Tanpa Nama"}
            </h3>
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                <AppIcon name={typeInfo.icon} size={12} /> {typeInfo.label}
              </span>
              <span className="text-[10px] text-slate-400">{date}, {time}</span>
            </div>
          </div>

          {/* Tombol Simpan — jelas sebagai bookmark */}
          <button
            onClick={onToggleSave}
            className={`shrink-0 ml-2 flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold transition-all active:scale-95 border ${
              history.isSaved
                ? "bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100"
                : "bg-white border-slate-200 text-slate-400 hover:border-teal-200 hover:text-teal-500 hover:bg-teal-50"
            }`}
            title={history.isSaved ? "Hapus dari Disimpan" : "Simpan Riwayat"}
          >
            {history.isSaved ? (
              <>
                <Bookmark className="h-3 w-3 fill-current" />
                Tersimpan
              </>
            ) : (
              <>
                <Bookmark className="h-3 w-3" />
                Simpan
              </>
            )}
          </button>
        </div>

        {/* Row 2: Skor Utama (Dominan) + Sub-Angka Mini Aman & Cocok */}
        <div
          className={`rounded-xl border p-2.5 sm:p-3 mb-3 flex items-center justify-between gap-2.5 ${overallSurface}`}
        >
          <div className="min-w-0">
            <p className="text-[9px] uppercase font-extrabold text-slate-500 dark:text-slate-400 tracking-wider">
              Skor Utama
            </p>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span
                className={`font-black text-2xl sm:text-[26px] leading-none tabular-nums ${scoreColor(
                  overall.overallScore
                )}`}
              >
                {overall.overallScore}
              </span>
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 tabular-nums">
                /100
              </span>
            </div>
            <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 truncate mt-0.5">
              {overall.overallLabel}
            </p>
          </div>

          <div className="flex flex-col gap-1 shrink-0 text-right border-l border-slate-200/70 dark:border-slate-700/70 pl-2.5 sm:pl-3">
            <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Aman{" "}
              <span className={`font-extrabold ${scoreColor(history.safetyScore)}`}>
                {history.safetyScore}%
              </span>
            </div>
            <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Cocok{" "}
              <span
                className={`font-extrabold ${
                  history.safetyScore < 40
                    ? "text-slate-500 dark:text-slate-400"
                    : scoreColor(history.matchScore)
                }`}
              >
                {history.matchScore}%
              </span>
            </div>
          </div>
        </div>

        {/* Row 3: Actions */}
        <div className="flex gap-2">
          <button
            onClick={onAnalyze}
            className="flex-1 py-2.5 gradient-btn rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 btn-press"
          >
            <RotateCcw className="h-3.5 w-3.5 relative z-10" strokeWidth={2.5} />
            <span className="relative z-10">Analisis Ulang</span>
          </button>
          <button
            onClick={onDelete}
            className="px-3 py-2.5 bg-white border border-slate-200 text-slate-400 hover:border-rose-200 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all active:scale-95 btn-press"
            title="Hapus Permanen"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// --- HALAMAN UTAMA ---
export default function HistoryPage() {
  const router = useRouter();
  const [histories, setHistories] = useState<AnalysisHistory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"recent" | "saved">("recent");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/analyze/history", {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setHistories(data);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil history:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const toggleSave = async (id: string, isSaved: boolean) => {
    try {
      const res = await fetch("/api/analyze/history", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ historyId: id, isSaved: !isSaved })
      });
      if (res.ok) {
        setHistories(prev => prev.map(h => h.id === id ? { ...h, isSaved: !isSaved } : h));
      } else {
        const err = await res.json();
        alert(err.message || "Gagal menyimpan riwayat");
      }
    } catch {
      alert("Terjadi kesalahan.");
    }
  };

  const deleteHistory = async (id: string) => {
    if (!confirm("Hapus riwayat ini?")) return;
    try {
      const res = await fetch(`/api/analyze/history?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        setHistories(prev => prev.filter(h => h.id !== id));
      } else {
        alert("Gagal menghapus riwayat");
      }
    } catch {
      alert("Terjadi kesalahan.");
    }
  };

  const analyzeAgain = (history: AnalysisHistory) => {
    sessionStorage.setItem("lastAnalysisProduct", history.productName || "");
    sessionStorage.setItem("lastAnalysisIngredients", history.ingredientsInput);
    sessionStorage.setItem("lastAnalysisType", history.productType);
    sessionStorage.setItem("autoOpenAnalyzer", "true");
    router.push("/dashboard");
  };

  const savedHistories = histories.filter(h => h.isSaved);
  const recentHistories = histories.filter(h => !h.isSaved);
  const displayedHistories = activeTab === "saved" ? savedHistories : recentHistories;

  if (isLoading) {
    return (
      <div className="min-h-screen p-4 flex items-center justify-center relative">
        <div className="fixed inset-0 dot-pattern pointer-events-none z-0" />
        <div className="ambient-blob ambient-blob-1" />
        <div className="ambient-blob ambient-blob-2" />
        <div className="flex flex-col items-center gap-3 relative z-10">
          <div className="w-10 h-10 border-[3px] border-slate-200 border-t-teal-500 rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-400">Memuat riwayat...</p>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen p-3 sm:p-4 lg:p-6 font-sans relative">
      {/* Background — sama persis seperti Dashboard */}
      <div className="fixed inset-0 dot-pattern pointer-events-none z-0" />
      <div className="ambient-blob ambient-blob-1" />
      <div className="ambient-blob ambient-blob-2" />
      <div className="ambient-blob ambient-blob-3" />

      <div className="max-w-7xl mx-auto space-y-6 relative z-10">

        {/* Header — glass card seperti Dashboard */}
        <motion.header
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="glass-card rounded-3xl p-5 relative overflow-hidden border border-slate-200/50"
        >
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="w-10 h-10 rounded-xl flex items-center justify-center transition-all border bg-white border-slate-200 hover:bg-slate-50 hover:border-teal-200 text-teal-600 btn-press shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-gray-900">Riwayat <span className="gradient-text">Analisis</span></h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">{histories.length} total riwayat tersimpan</p>
            </div>
          </div>
        </motion.header>

        {/* Tab Switcher — glass card */}
        <div className="glass-card rounded-2xl p-1.5 flex border border-slate-200/50">
          <button
            onClick={() => setActiveTab("recent")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === "recent"
                ? "gradient-btn shadow-sm"
                : "text-slate-400 hover:text-slate-600"
            }`}
          >
            <span className={activeTab === "recent" ? "relative z-10 inline-flex" : "inline-flex"}>
              <AppIcon name="clock" size={15} />
            </span>
            <span className={activeTab === "recent" ? "relative z-10" : ""}>Terbaru ({recentHistories.length})</span>
          </button>
          <button
            onClick={() => setActiveTab("saved")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === "saved"
                ? "gradient-btn shadow-sm"
                : "text-slate-400 hover:text-slate-600"
            }`}
          >
            <span className={activeTab === "saved" ? "relative z-10 inline-flex" : "inline-flex"}>
              <AppIcon name="pin" size={15} />
            </span>
            <span className={activeTab === "saved" ? "relative z-10" : ""}>Disimpan ({savedHistories.length}/5)</span>
          </button>
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {displayedHistories.length > 0 ? (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {displayedHistories.map((h) => (
                <HistoryCard
                  key={h.id}
                  history={h}
                  onToggleSave={() => toggleSave(h.id, h.isSaved)}
                  onDelete={() => deleteHistory(h.id)}
                  onAnalyze={() => analyzeAgain(h)}
                />
              ))}
            </motion.div>
          ) : (
            <motion.div
              key={`empty-${activeTab}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="glass-card rounded-3xl border border-slate-200/50 py-16 text-center"
            >
              <div className="mb-4 flex justify-center">
                <AppIcon name={activeTab === "saved" ? "pin" : "microscope"} size={42} />
              </div>
              <p className="text-sm font-semibold text-slate-500">
                {activeTab === "saved" ? "Belum ada riwayat yang disimpan" : "Belum ada riwayat analisis"}
              </p>
              <p className="text-xs text-slate-400 mt-1.5 max-w-xs mx-auto">
                {activeTab === "saved"
                  ? "Tekan tombol \"Simpan\" pada kartu riwayat untuk menyimpannya di sini."
                  : "Mulai analisis produk pertamamu di Dashboard."}
              </p>
              {activeTab === "recent" && (
                <Link href="/dashboard" className="inline-flex items-center gap-1.5 mt-6 gradient-btn px-6 py-2.5 rounded-xl text-xs font-bold btn-press">
                  <span className="relative z-10">Mulai Analisis</span>
                  <ArrowRight className="w-3.5 h-3.5 relative z-10" />
                </Link>
              )}
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </main>
  );
}
