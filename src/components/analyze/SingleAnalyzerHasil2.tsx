// src/components/analyze/SingleAnalyzerHasil2.tsx
"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion"; // Pastikan framer-motion diimpor untuk animasi pop-up
import {
  CitationBadgeList,
  CitationDetailModal,
  type ActiveProfileSummary,
  type CitationEntry,
} from "./ClinicalEvidencePanels";

// --- TIPE DATA EXPORT ---
export interface IngredientDb {
  name: string;
  canonicalName?: string;
  positionIndex?: number;
  inciZone?: "DOMINANT" | "MID" | "LOW" | "BELOW_1_PERCENT";
  positionWeight?: number;
  isLowDosePotent?: boolean;
  isOnePercentMarker?: boolean;
  aliases?: string | null;
  type: string;
  functionalCategory: string;
  benefits: string;
  comedogenicRating: number;
  safeForPregnancy: boolean;
  safeForSensitive: boolean;
  isKeyActive?: boolean;
  strengthLevel?: number;
}

export interface FlagDetail {
  type: "CRITICAL" | "WARNING" | "SUCCESS" | "INFO";
  message: string;
  pointsDeducted: number;
  culprits?: string[];
  neutralizers?: string[];
}

export interface EngineResult {
  matchScore: number;
  matchLabel: string;
  matchFlags: FlagDetail[];
  safetyScore: number;
  safetyLabel: string;
  safetyFlags: FlagDetail[];
  detectedIngredients: IngredientDb[];
  unknownIngredients: string[];
  primaryProductFocus?: string | null;
  secondaryProductFocuses?: string[];
  focusIngredientsMap?: Record<string, string[]>;
  citations?: CitationEntry[];
  activeProfileSummary?: ActiveProfileSummary;
  inciPositionSummary?: {
    totalIngredients: number;
    onePercentLineIndex: number | null;
    onePercentMarkerName: string | null;
    zoneCounts: {
      dominant: number;
      mid: number;
      low: number;
      belowOnePercent: number;
    };
  };
}

export interface AiAnalysis {
  aiUnknownAnalysis: string;
  recommendations: string[];
}

export interface FullAnalysisResponse {
  engineResult: EngineResult;
  analysis: AiAnalysis;
  historyId: string;
  aiHybridData?: {
    rekomendasiAkhir?: string;
    overallSummary?: {
      recommendationStatus: "SANGAT_DIREKOMENDASIKAN" | "DIREKOMENDASIKAN" | "BOLEH_DICOBA" | "KURANG_DISARANKAN" | "TIDAK_DIREKOMENDASIKAN";
      suitabilitySummary: string;
      alternativeSkinType: string;
    };
    formulationFocus?: {
      primary: string;
      secondary: string[];
      agreesWithEngine: boolean;
      reasoning: string;
    };
    synergyAnalysis?: { pair: string; effect: string; verdict: "POSITIVE" | "NEUTRAL" }[];
    warningsAndAdvice?: {
      clashes: { pair: string; risk: string; severity: "LOW" | "MEDIUM" | "HIGH"; contextualAdvice: string }[];
    };
    aiUnknownAnalysis?: string;
    adjustmentsSummary?: { trigger: string; neutralizers: string[]; restored: number; type: string; reasoning?: string; scientificBasis?: string }[];
    modelUsed?: string;
  } | null;
}

// --- KOMPONEN KARTU BAHAN DETAIL ---
const IngredientCard = ({ ing }: { ing: IngredientDb }) => {
  const getStyle = () => {
    if (ing.type === "TOXIC") return "bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800 shadow-[0_0_15px_rgba(244,63,94,0.3)]";
    if (ing.type === "HARSH") return "bg-orange-50 dark:bg-orange-950/40 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-800";
    if (ing.isKeyActive) return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 shadow-[0_0_15px_rgba(16,185,129,0.3)]";
    if (ing.type === "BUFFER") return "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200";
    return "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-200";
  };

  const isPulsing = ing.type === "TOXIC" || ing.type === "HARSH" || ing.isKeyActive;
  const getPulseColor = () => {
    if (ing.type === "TOXIC") return "bg-rose-500";
    if (ing.type === "HARSH") return "bg-orange-500";
    return "bg-emerald-500";
  };

  let strengthBadge = null;
  if (ing.type === "HARSH" && ing.strengthLevel) {
    strengthBadge = <span className="text-[9px] font-black uppercase tracking-wider px-2 py-1 bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-300 rounded-md border border-orange-200 dark:border-orange-700 ml-2">🔥 Lvl {ing.strengthLevel}</span>;
  } else if (ing.type === "BUFFER" && ing.strengthLevel) {
    strengthBadge = <span className="text-[9px] font-black uppercase tracking-wider px-2 py-1 bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 rounded-md border border-blue-200 dark:border-blue-700 ml-2">💧 Lvl {ing.strengthLevel}</span>;
  }

  return (
    <div className={`p-5 rounded-2xl border ${getStyle()} transition-all hover:-translate-y-1 relative`}>
      <div className="flex justify-between items-start mb-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {isPulsing && (
            <span className="relative flex h-3 w-3 shrink-0">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${getPulseColor()}`}></span>
              <span className={`relative inline-flex rounded-full h-3 w-3 ${getPulseColor()}`}></span>
            </span>
          )}
          <h4 className="font-bold capitalize text-base leading-tight">{ing.name}</h4>
        </div>
        <div className="flex items-center shrink-0">
          <span className="text-[9px] font-black uppercase tracking-wider px-2 py-1 bg-white dark:bg-slate-700 rounded-md border border-inherit opacity-80 shadow-sm dark:text-slate-200">
            {ing.isKeyActive ? "BINTANG UTAMA" : ing.type}
          </span>
          {strengthBadge}
        </div>
      </div>
      <p className="text-xs font-medium opacity-80 mb-5 leading-relaxed">{ing.benefits}</p>

      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white/60 dark:bg-slate-700/60 p-2 rounded-lg text-center border border-white dark:border-slate-600">
          <span className="block text-[9px] font-bold uppercase opacity-60">Komedogenik</span>
          <span className="text-sm font-black">{ing.comedogenicRating}/5</span>
        </div>
        <div className={`p-2 rounded-lg text-center border ${ing.safeForPregnancy ? "bg-emerald-100/50 dark:bg-emerald-900/30 border-emerald-100/50 dark:border-emerald-800" : "bg-rose-200/50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800"}`}>
          <span className="block text-[9px] font-bold uppercase opacity-60">Bumil</span>
          <span className="text-sm font-black">{ing.safeForPregnancy ? "✔" : "❌"}</span>
        </div>
        <div className={`p-2 rounded-lg text-center border ${ing.safeForSensitive ? "bg-emerald-100/50 dark:bg-emerald-900/30 border-emerald-100/50 dark:border-emerald-800" : "bg-rose-200/50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800"}`}>
          <span className="block text-[9px] font-bold uppercase opacity-60">Sensitif</span>
          <span className="text-sm font-black">{ing.safeForSensitive ? "✔" : "❌"}</span>
        </div>
      </div>
    </div>
  );
};

// --- KOMPONEN UTAMA (BAGIAN BAWAH) ---
export default function SingleAnalyzerHasil2({ 
  result,
  isDashboardOpen: propIsDashboardOpen,
  setIsDashboardOpen: propSetIsDashboardOpen
}: { 
  result: FullAnalysisResponse;
  isDashboardOpen?: boolean;
  setIsDashboardOpen?: (open: boolean) => void;
}) {
  const [showAllGoodIngredients, setShowAllGoodIngredients] = useState(false);
  const [showUnknownIngredients, setShowUnknownIngredients] = useState(false);
  const [showComedogenicIngredients, setShowComedogenicIngredients] = useState(false);
  const [showAiUnknownAnalysis, setShowAiUnknownAnalysis] = useState(false);
  const [showAiConsultation, setShowAiConsultation] = useState(false);

  const [localOpen, setLocalOpen] = useState(false);
  const isDashboardOpen = propIsDashboardOpen !== undefined ? propIsDashboardOpen : localOpen;
  const setIsDashboardOpen = propSetIsDashboardOpen || setLocalOpen;

  // Tokenizer Client-Side untuk merekomendasikan bahan klikable di paragraf Rekomendasi Akhir
  const parseRecommendationText = (text: string) => {
    if (!text) return null;

    // 1. Kumpulkan semua bahan yang terdeteksi & tidak terdeteksi
    const allIngredients = [
      ...(result.engineResult.detectedIngredients || []),
      ...(result.engineResult.unknownIngredients || []).map(name => ({
        name,
        aliases: null,
        type: "UNKNOWN",
        functionalCategory: "",
        benefits: "",
        comedogenicRating: 0,
        safeForPregnancy: true,
        safeForSensitive: true
      }))
    ];

    // 2. Kumpulkan istilah pencocokan dan petakan ke bahan asli
    const termMap = new Map<string, any>();
    allIngredients.forEach(ing => {
      // Masukkan nama aslinya
      const nameLower = ing.name.toLowerCase().trim();
      termMap.set(nameLower, ing);

      // Ekstrak variasi nama (misal: "mentha piperita (peppermint) oil" -> "peppermint oil", "peppermint", "mentha piperita")
      // a. Bersihkan kurung
      const withoutParens = nameLower.replace(/\([^)]+\)/g, '').replace(/\s+/g, ' ').trim();
      if (withoutParens && withoutParens.length > 2) {
        termMap.set(withoutParens, ing);
      }
      
      // b. Ambil isi kurung
      const inParensMatch = nameLower.match(/\(([^)]+)\)/);
      if (inParensMatch && inParensMatch[1]) {
        const insideParens = inParensMatch[1].trim();
        if (insideParens && insideParens.length > 2) {
          termMap.set(insideParens, ing);
        }
      }

      // c. Tambahkan alias jika ada
      if ((ing as any).aliases) {
        const aliasList = (ing as any).aliases.split(/[,;]/).map((a: string) => a.trim().toLowerCase());
        aliasList.forEach((alias: string) => {
          if (alias && alias.length > 2) {
            termMap.set(alias, ing);
          }
        });
      }
    });

    // 3. Urutkan semua kunci pencocokan berdasarkan panjang karakter (descending)
    // agar nama yang lebih spesifik ("Tea Tree Oil") dicocokkan sebelum nama pendek ("Tea")
    const sortedTerms = Array.from(termMap.keys()).sort((a, b) => b.length - a.length);

    if (sortedTerms.length === 0) return text;

    // 4. Buat Regex dengan boundary pencocokan kata
    // Escape karakter regex
    const escapedTerms = sortedTerms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escapedTerms.join('|')})\\b`, 'gi');

    // 5. Potong teks berdasarkan regex
    const parts = text.split(regex);
    if (parts.length <= 1) return text;

    // 6. Map bagian-bagian teks
    return parts.map((part, idx) => {
      const matchedIng = termMap.get(part.toLowerCase());
      if (matchedIng) {
        // Tentukan style box badge persis seperti Bahan Terdeteksi Sistem (perhatikan urutan prioritas)
        let style = "bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700";
        if (matchedIng.type === "TOXIC") {
          style = "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 dark:hover:bg-rose-900/40";
        } else if (matchedIng.type === "HARSH") {
          style = "bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800 dark:hover:bg-orange-900/40";
        } else if (matchedIng.type === "BUFFER") {
          style = "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/40";
        } else if (matchedIng.isKeyActive) {
          style = "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/40";
        } else if (matchedIng.type === "UNKNOWN") {
          style = "bg-slate-100 text-slate-500 border-slate-300 border-dashed dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 cursor-not-allowed";
        }

        return (
          <button
            key={idx}
            onClick={() => {
              if (matchedIng.type !== "UNKNOWN") {
                setActiveIngredient(matchedIng);
              }
            }}
            disabled={matchedIng.type === "UNKNOWN"}
            className={`inline-block align-baseline mx-0.5 px-2 py-0.5 border rounded text-[11px] md:text-xs font-bold capitalize shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer leading-none ${style}`}
          >
            {part}
          </button>
        );
      }
      return part;
    });
  };

  // State untuk Pop-up Detail Bahan & Laporan (Klik)
  const [activeIngredient, setActiveIngredient] = useState<IngredientDb | null>(null);
  const [activeCitation, setActiveCitation] = useState<CitationEntry | null>(null);
  const [reportReason, setReportReason] = useState(""); // <-- TAMBAHAN BARU: State untuk input teks keluhan
  const [isReporting, setIsReporting] = useState(false);

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of result.engineResult.citations || []) {
      map[c.code] = c;
    }
    return map;
  }, [result.engineResult.citations]);

  // State untuk Detail Penjelasan Ilmiah Mitigasi Bahan (Penyelamatan & Netralisasi)
  const [activeMitigationDetail, setActiveMitigationDetail] = useState<{
    trigger: string;
    neutralizers: string[];
    restored: number;
    type: string;
    reasoning?: string;
    scientificBasis?: string;
  } | null>(null);

  // Mencegah auto-report menembak berkali-kali
  const hasAutoReported = useRef(false);

  // 1. LOGIKA AUTO-REPORT BAHAN ASING (Sistem Otomatis)
  useEffect(() => {
    if (!hasAutoReported.current && result.engineResult.unknownIngredients.length > 0) {
      hasAutoReported.current = true;

      // Kirim laporan ke API secara diam-diam di background, filter bahan aneh
      result.engineResult.unknownIngredients.forEach((ingName) => {
        if (!ingName || ingName.trim() === "" || ingName.length > 45) return; // Mencegah spam gabungan kata panjang
        fetch('/api/admin/reportbahan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: ingName }) // Tidak pakai type="mismatch"
        }).catch(err => console.error("Gagal auto-report:", err));
      });
    }
  }, [result]);

  // Fungsi untuk menutup modal dan membersihkan form laporan
  const closeModal = () => {
    setActiveIngredient(null);
    setReportReason("");
  };

  // 2. LOGIKA LAPORKAN KETIDAKSESUAIAN (Pengguna Manual)
  const handleReportMismatch = async (ingName: string) => {
    if (!reportReason.trim()) return; // Keamanan tambahan agar tidak mengirim string kosong

    setIsReporting(true);
    try {
      await fetch('/api/admin/reportbahan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: "mismatch", // <-- TAMBAHAN BARU: Agar masuk ke tabel IngredientReport
          ingredientName: ingName,
          reason: reportReason
        })
      });
      alert(`Terima kasih! Ketidaksesuaian pada bahan "${ingName}" telah diteruskan ke tim ahli kami.`);
      closeModal();
    } catch (error) {
      alert("Maaf, terjadi kesalahan saat mengirim laporan.");
    } finally {
      setIsReporting(false);
    }
  };

  // Logika Penyortiran Bahan
  const orderMap: Record<string, number> = { TOXIC: 1, HARSH: 2, BUFFER: 3, BASIC: 4 };
  const sortedDetectedIngredients = result.engineResult.detectedIngredients.sort((a, b) => {
    if (a.isKeyActive && !b.isKeyActive) return -1;
    if (!a.isKeyActive && b.isKeyActive) return 1;
    return (orderMap[a.type] || 99) - (orderMap[b.type] || 99);
  });

  const riskIngredients = sortedDetectedIngredients.filter(i => i.type === "HARSH" || i.type === "TOXIC");
  const goodIngredients = sortedDetectedIngredients.filter(i => i.isKeyActive || i.type === "BUFFER");
  const visibleGoodIngredients = showAllGoodIngredients ? goodIngredients : goodIngredients.slice(0, 4);

  return (
    <div className="space-y-6">
      <CitationDetailModal
        citation={activeCitation}
        onClose={() => setActiveCitation(null)}
      />

      {/* POP-UP MODAL UNTUK DETAIL BAHAN TERDETEKSI */}
      {activeIngredient && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm" onClick={closeModal}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-white dark:bg-slate-900 rounded-[2rem] sm:rounded-[2rem] p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 modal-bottom-sheet"
            onClick={(e) => e.stopPropagation()} // Mencegah klik di dalam modal menutup modal
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h4 className="font-black text-lg text-slate-900 dark:text-slate-100 capitalize">{activeIngredient.name}</h4>
                {activeIngredient.aliases && (
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1 leading-tight max-w-[200px] break-words">
                    Sinonim: {activeIngredient.aliases.split(/[,;]/).map(a => a.trim()).join(', ')}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-md border border-slate-200 dark:border-slate-700 inline-block">
                    {activeIngredient.functionalCategory.replace(/_/g, ' ')}
                  </span>
                  {activeIngredient.positionIndex && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800 inline-block">
                      #{activeIngredient.positionIndex}
                      {result.engineResult.inciPositionSummary?.totalIngredients
                        ? `/${result.engineResult.inciPositionSummary.totalIngredients}`
                        : ""}{" "}
                      ·{" "}
                      {activeIngredient.inciZone === "DOMINANT"
                        ? "Dominan (>5%)"
                        : activeIngredient.inciZone === "MID"
                          ? "Menengah (1–5%)"
                          : activeIngredient.inciZone === "BELOW_1_PERCENT"
                            ? "Bawah Garis 1%"
                            : "Zona Rendah"}
                    </span>
                  )}
                  {activeIngredient.isLowDosePotent && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 inline-block">
                      ⚡ Aktif Dosis Rendah (&lt;1%)
                    </span>
                  )}
                  {activeIngredient.isOnePercentMarker && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 inline-block">
                      📏 Penanda ≤1%
                    </span>
                  )}
                </div>
              </div>
              <button onClick={closeModal} className="w-8 h-8 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors font-bold">
                ✕
              </button>
            </div>

            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              {activeIngredient.benefits || "Penjelasan belum tersedia untuk bahan ini."}
            </p>

            {/* TAMBAHAN BARU: TEXTAREA KELUHAN */}
            <div className="mb-6 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-700">
              <label htmlFor="reportReason" className="block text-[10px] font-bold text-slate-900 dark:text-slate-200 uppercase tracking-widest mb-2">
                Detail Ketidaksesuaian <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="reportReason"
                rows={3}
                placeholder="Contoh: Bahan ini seharusnya tidak aman untuk ibu hamil..."
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 outline-none text-sm font-medium focus:ring-2 focus:ring-rose-400 bg-white dark:bg-slate-900 resize-none transition-all text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
              />
            </div>

            <button
              onClick={() => handleReportMismatch(activeIngredient.name)}
              disabled={isReporting || !reportReason.trim()}
              className="w-full py-3 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 text-xs font-bold rounded-xl border border-rose-200 dark:border-rose-800 transition-colors flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isReporting ? "Mengirim Laporan..." : "Laporkan Ketidaksesuaian Data 🚩"}
            </button>
          </motion.div>
        </div>
      )}

      {/* MODAL PENJELASAN ILMIAH MITIGASI */}
      <AnimatePresence>
        {activeMitigationDetail && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setActiveMitigationDetail(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-slate-900 max-w-md w-full rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 modal-bottom-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
                <h4 className="font-black text-sm text-indigo-700 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-2">
                  <span>🛡️</span> Detail Netralisasi Risiko
                </h4>
                <button
                  onClick={() => setActiveMitigationDetail(null)}
                  className="w-8 h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-full transition-colors font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Potensi Risiko</span>
                  <p className="text-xs font-black text-rose-600 dark:text-rose-400 mt-1 uppercase tracking-wide">
                    Bahan: {activeMitigationDetail.trigger} ({activeMitigationDetail.type.replace('_', ' ')})
                  </p>
                </div>

                {activeMitigationDetail.neutralizers && activeMitigationDetail.neutralizers.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Bahan Penetral / Buffer</span>
                    <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1 uppercase tracking-wide">
                      {activeMitigationDetail.neutralizers.join(', ')}
                    </p>
                  </div>
                )}

                <div>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Penjelasan Mekanisme Kerja</span>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed mt-1.5 bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    {activeMitigationDetail.reasoning || "Tidak ada penjelasan terperinci tersedia."}
                  </p>
                </div>

                {activeMitigationDetail.scientificBasis && (
                  <div className="bg-indigo-50/40 dark:bg-indigo-950/30 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/40">
                    <span className="text-[9px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block mb-1">Referensi & Dasar Ilmiah</span>
                    <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 leading-relaxed italic">
                      {activeMitigationDetail.scientificBasis}
                    </p>
                  </div>
                )}
              </div>

              <button
                onClick={() => setActiveMitigationDetail(null)}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-2xl transition-colors"
              >
                Tutup
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>


      {/* 1. KESIMPULAN FOKUS PRODUK V3 */}
      {(result.engineResult.primaryProductFocus || (result.engineResult.secondaryProductFocuses && result.engineResult.secondaryProductFocuses.length > 0)) && (
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 md:p-8 rounded-[1.5rem] sm:rounded-[2rem] shadow-sm border border-slate-200 dark:border-slate-700">
          <h3 className="text-sm font-black text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800 pb-4 mb-6 text-center uppercase tracking-widest">
            Profil Formulasi Produk
          </h3>
          <div className="flex flex-col md:flex-row gap-6 items-stretch">
            <div className="flex-1 bg-slate-50 dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center relative overflow-hidden">
              <div className="absolute top-0 left-0 w-32 h-32 bg-emerald-200 dark:bg-emerald-800 rounded-full blur-3xl -ml-10 -mt-10 opacity-50"></div>
              <span className="text-3xl mb-3 relative z-10">🎯</span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-1 relative z-10">Target Utama Formulasi</span>
              <span className="text-lg font-black text-slate-800 dark:text-slate-100 relative z-10 mb-4">
                {result.engineResult.primaryProductFocus || "Tidak Spesifik (Basic Care)"}
              </span>
              
              {result.engineResult.primaryProductFocus && (
                <div className="w-full relative z-10 border-t border-slate-200/50 dark:border-slate-700/50 pt-4">
                  <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block mb-2">Bahan Pendukung Aktif</span>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {(result.engineResult.focusIngredientsMap?.[result.engineResult.primaryProductFocus] || []).map((name, iIdx) => {
                      const details = result.engineResult.detectedIngredients.find(
                        i => i.name.toLowerCase() === name.toLowerCase()
                      );
                      const isKey = details?.isKeyActive;
                      return (
                        <span
                          key={iIdx}
                          className={`text-[9px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1 transition-all ${
                            isKey
                              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shadow-sm"
                              : "bg-white dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600"
                          }`}
                        >
                          {isKey && <span className="text-amber-500">✨</span>}
                          <span className="capitalize">{name}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {result.engineResult.secondaryProductFocuses && result.engineResult.secondaryProductFocuses.length > 0 && (
              <div className="flex-1 bg-slate-50 dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 relative overflow-hidden flex flex-col">
                <div className="absolute bottom-0 right-0 w-32 h-32 bg-blue-200 dark:bg-blue-800 rounded-full blur-3xl -mr-10 -mb-10 opacity-50"></div>
                <div className="flex items-center gap-2 mb-4 relative z-10">
                  <span className="text-xl">🎁</span>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Manfaat Tambahan (Sekunder)</span>
                </div>
                
                <div className="space-y-3 relative z-10 w-full flex-1">
                  {result.engineResult.secondaryProductFocuses.map((focus, idx) => (
                    <div key={idx} className="bg-white dark:bg-slate-900/80 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col items-start">
                      <span className="bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-black px-2 py-0.5 rounded-md border border-blue-100 dark:border-blue-900/50">
                        {focus}
                      </span>
                      <div className="mt-2 flex flex-wrap gap-1 w-full">
                        {(result.engineResult.focusIngredientsMap?.[focus] || []).map((name, iIdx) => {
                          const details = result.engineResult.detectedIngredients.find(
                            i => i.name.toLowerCase() === name.toLowerCase()
                          );
                          const isKey = details?.isKeyActive;
                          return (
                            <span
                              key={iIdx}
                              className={`text-[9px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-0.5 transition-all ${
                                isKey
                                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shadow-sm animate-pulse"
                                  : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-300 border-slate-100 dark:border-slate-700"
                              }`}
                            >
                              {isKey && <span className="text-amber-500">✨</span>}
                              <span className="capitalize">{name}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* KECOCOKAN FOKUS AI */}
          {result.aiHybridData?.formulationFocus?.reasoning && (
            <div className="mt-6 p-5 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-2xl border border-indigo-100 dark:border-indigo-800/50">
              <h4 className="text-sm font-black text-indigo-800 dark:text-indigo-300 mb-3 flex items-center gap-2">
                <span>🎯</span>Kecocokan Fokus
              </h4>
              <p className="text-xs font-medium text-indigo-900 dark:text-indigo-200 leading-relaxed">
                {result.aiHybridData.formulationFocus.reasoning}
              </p>
            </div>
          )}
        </div>
      )}

      {/* 2. BAHAN TERDETEKSI & BAHAN ASING */}
      {(sortedDetectedIngredients.length > 0 || result.engineResult.unknownIngredients.length > 0) && (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="bg-slate-50 dark:bg-slate-900 p-4 sm:p-6 md:p-8 rounded-[1.5rem] sm:rounded-[2rem] border border-slate-200 dark:border-slate-700"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <h3 className="text-base font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
              Bahan Terdeteksi Sistem <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-800 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hidden sm:inline-block">Klik bahan untuk detail &amp; posisi INCI</span>
            </h3>
            <span className="bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm">
              Total: {sortedDetectedIngredients.length + result.engineResult.unknownIngredients.length} Bahan
            </span>
          </div>

          {/* Ringkasan Posisi INCI & Garis Batas 1% (V6.1) */}
          {result.engineResult.inciPositionSummary && (
            <div className="mb-5 p-3 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center gap-2 text-[11px]">
              {result.engineResult.inciPositionSummary.onePercentLineIndex ? (
                <span className="font-bold text-teal-700 dark:text-teal-300 flex items-center gap-1">
                  <span>📏</span>
                  <span>
                    Garis Batas 1% terdeteksi mulai #{result.engineResult.inciPositionSummary.onePercentLineIndex} ({result.engineResult.inciPositionSummary.onePercentMarkerName})
                  </span>
                </span>
              ) : (
                <span className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                  <span>📊</span>
                  <span>Distribusi Urutan Konsentrasi INCI:</span>
                </span>
              )}
              <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto text-[10px] font-bold">
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                  Dominan: {result.engineResult.inciPositionSummary.zoneCounts.dominant}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
                  Menengah: {result.engineResult.inciPositionSummary.zoneCounts.mid}
                </span>
                {result.engineResult.inciPositionSummary.zoneCounts.low > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    Rendah: {result.engineResult.inciPositionSummary.zoneCounts.low}
                  </span>
                )}
                {result.engineResult.inciPositionSummary.zoneCounts.belowOnePercent > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                    ≤1%: {result.engineResult.inciPositionSummary.zoneCounts.belowOnePercent}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            {sortedDetectedIngredients.map((ing, idx) => {
              let style = "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 dark:hover:border-slate-600";
              if (ing.isKeyActive) style = "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/50";
              if (ing.type === "TOXIC") style = "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 dark:hover:bg-rose-900/50";
              if (ing.type === "HARSH") style = "bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800 dark:hover:bg-orange-900/50";
              if (ing.type === "BUFFER") style = "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/50";

              return (
                <button
                  key={idx}
                  onClick={() => setActiveIngredient(ing)}
                  className={`px-3 py-1.5 border rounded-lg text-xs font-bold capitalize shadow-sm transition-all hover:-translate-y-0.5 active:scale-95 ${style}`}
                >
                  {ing.name}
                </button>
              );
            })}
          </div>

          {/* Legenda Keterangan Warna — tepat di bawah badge bahan */}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-4 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-400"></span> Bintang Utama</div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-400"></span> Berbahaya</div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-orange-400"></span> Keras / Aktif</div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-blue-400"></span> Penenang</div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-500"></span> Standar</div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 border-dashed"></span> Tidak Dikenali</div>
          </div>

          {/* DROPDOWN BAHAN KOMEDOGENIK — di atas bahan asing */}
          {(() => {
            const comedoIngredients = result.engineResult.detectedIngredients.filter(i => i.comedogenicRating >= 1);
            const comedoLabels: Record<number, string> = {
              1: "Sangat Rendah — Hampir tidak menyumbat",
              2: "Rendah — Masih aman untuk sebagian orang",
              3: "Sedang — Bisa menyumbat pori",
              4: "Cukup Tinggi — Berpotensi besar menyumbat",
              5: "Sangat Tinggi — Hampir pasti menyumbat pori",
            };
            const getComedoColor = (r: number) => {
              if (r >= 4) return "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
              if (r === 3) return "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800";
              return "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800";
            };
            if (comedoIngredients.length === 0) return null;
            return (
              <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-5">
                <button
                  onClick={() => setShowComedogenicIngredients(!showComedogenicIngredients)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-violet-300 dark:border-violet-700/70 rounded-xl shadow-sm text-violet-800 dark:text-violet-300 text-sm font-bold hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors w-full sm:w-auto"
                >
                  <span className="text-base">🧴</span>
                  <span>Potensi Komedogenik ({comedoIngredients.length})</span>
                  <span className="ml-auto sm:ml-2 text-violet-500 dark:text-violet-400">{showComedogenicIngredients ? '▲' : '▼'}</span>
                </button>

                {showComedogenicIngredients && (
                  <div className="mt-4 p-5 bg-white dark:bg-slate-800/80 rounded-2xl border border-violet-200 dark:border-violet-800/60 shadow-sm animate-in slide-in-from-top-2">
                    <div className="bg-violet-50/50 dark:bg-violet-950/30 p-4 rounded-xl text-sm text-violet-900 dark:text-violet-200 font-medium leading-relaxed mb-5 border border-violet-100 dark:border-violet-800/50 flex gap-4 items-start">
                      <span className="text-2xl">🧴</span>
                      <div>
                        <p className="font-bold mb-1 text-violet-800 dark:text-violet-300">Rating Komedogenik</p>
                        <p>Menunjukkan potensi bahan menyumbat pori-pori pada skala 1-5. Hover ikon ℹ️ untuk detail keterangan.</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {comedoIngredients
                        .sort((a, b) => b.comedogenicRating - a.comedogenicRating)
                        .map((ing, idx) => (
                          <div key={idx} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border shadow-sm ${getComedoColor(ing.comedogenicRating)}`}>
                            <span className="text-xs font-bold capitalize">{ing.name}</span>
                            <span className="text-[10px] font-black">{ing.comedogenicRating}/5</span>
                            <div className="group relative">
                              <span className="cursor-help text-[10px] opacity-60">ℹ️</span>
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2.5 bg-slate-800 dark:bg-slate-950 text-white text-[10px] font-medium rounded-lg shadow-xl border border-slate-700 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-30 leading-relaxed pointer-events-none">
                                {comedoLabels[ing.comedogenicRating] || "Data tidak tersedia"}
                                <div className="absolute top-full left-1/2 -translate-x-1/2 border-[4px] border-transparent border-t-slate-800 dark:border-t-slate-950"></div>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* INTEGRASI BAHAN ASING SEBAGAI DROPDOWN NOTIFIKASI — di bawah komedogenik */}
          {result.engineResult.unknownIngredients.length > 0 && (
            <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-5">
              <button
                onClick={() => setShowUnknownIngredients(!showUnknownIngredients)}
                className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700/70 rounded-xl shadow-sm text-amber-800 dark:text-amber-300 text-sm font-bold hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors w-full sm:w-auto"
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                </span>
                <span>Bahan Asing Ditemukan ({result.engineResult.unknownIngredients.length})</span>
                <span className="ml-auto sm:ml-2 text-amber-500 dark:text-amber-400">{showUnknownIngredients ? '▲' : '▼'}</span>
              </button>

              {showUnknownIngredients && (
                <div className="mt-4 p-5 bg-white dark:bg-slate-800/80 rounded-2xl border border-amber-200 dark:border-amber-800/60 shadow-sm animate-in slide-in-from-top-2">
                  <div className="bg-amber-50/50 dark:bg-amber-950/30 p-4 rounded-xl text-sm text-amber-900 dark:text-amber-200 font-medium leading-relaxed mb-5 border border-amber-100 dark:border-amber-800/50 flex gap-4 items-start">
                    <span className="text-2xl">⚠️</span>
                    <div>
                      <p className="font-bold mb-1 text-amber-800 dark:text-amber-300">Telah Dilaporkan Secara Otomatis</p>
                      <p>Sistem menemukan bahan asing pada formulasi ini. Jangan khawatir, sistem kami telah merekam dan mengirimkannya secara otomatis ke tim ahli untuk ditinjau dan dimasukkan ke dalam Kamus Induk.</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-widest mr-2 w-full sm:w-auto mb-2 sm:mb-0">Daftar Bahan Asing:</span>
                    {result.engineResult.unknownIngredients.map((ing, idx) => (
                      <div key={idx} className="bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-inner">
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-300 lowercase">{ing}</span>
                      </div>
                    ))}
                  </div>

                  {/* Tombol Analisis AI — hanya tampil jika AI Hybrid aktif */}
                  {result.aiHybridData?.aiUnknownAnalysis && (
                    <div className="mt-4 pt-4 border-t border-amber-100 dark:border-amber-800/40">
                      <button
                        onClick={() => setShowAiUnknownAnalysis(!showAiUnknownAnalysis)}
                        className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 rounded-xl text-indigo-700 dark:text-indigo-300 text-sm font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors w-full sm:w-auto"
                      >
                        <span>🤖</span>
                        <span>Analisis Bahan Asing (Oleh AI)</span>
                        <span className="ml-auto sm:ml-2">{showAiUnknownAnalysis ? '▲' : '▼'}</span>
                      </button>

                      {showAiUnknownAnalysis && (
                        <div className="mt-3 p-4 bg-indigo-50/50 dark:bg-indigo-950/30 rounded-xl border border-indigo-100 dark:border-indigo-800/50 text-xs text-indigo-900 dark:text-indigo-200 font-medium leading-relaxed">
                          {result.aiHybridData.aiUnknownAnalysis}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}

      {/* 3. KLASTER BAHAN: PERHATIAN KHUSUS */}
      {riskIngredients.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }}
          transition={{ duration: 0.5, ease: "easeOut", delay: 0.1 }}
          className="bg-rose-50/50 dark:bg-rose-950/20 p-4 sm:p-6 md:p-8 rounded-[1.5rem] sm:rounded-[2rem] shadow-sm border border-rose-200 dark:border-rose-800/50"
        >
          <h3 className="text-lg font-black text-rose-800 dark:text-rose-300 mb-2 flex items-center gap-2"><span>⚠️</span> Bahan Perlu Perhatian</h3>
          <p className="text-sm text-rose-600/70 dark:text-rose-400/70 mb-6 font-medium">Sistem mendeteksi bahan aktif kuat atau berisiko dalam formulasi ini.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {riskIngredients.map((ing, idx) => <IngredientCard key={idx} ing={ing} />)}
          </div>
        </motion.div>
      )}

      {/* 4. KLASTER BAHAN: UNGGULAN & PENENANG */}
      {goodIngredients.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }}
          transition={{ duration: 0.5, ease: "easeOut", delay: 0.2 }}
          className="bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-6 md:p-8 rounded-[1.5rem] sm:rounded-[2rem] shadow-sm border border-emerald-200 dark:border-emerald-800/50"
        >
          <h3 className="text-lg font-black text-emerald-800 dark:text-emerald-300 mb-2 flex items-center gap-2"><span>🌱</span> Bahan Unggulan & Penenang</h3>
          <p className="text-sm text-emerald-600/70 dark:text-emerald-400/70 mb-6 font-medium">Bahan-bahan ini memberikan nilai tambah berupa perawatan ekstra untuk kulit.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {visibleGoodIngredients.map((ing, idx) => <IngredientCard key={idx} ing={ing} />)}
          </div>

          {goodIngredients.length > 4 && (
            <button
              onClick={() => setShowAllGoodIngredients(!showAllGoodIngredients)}
              className="w-full mt-6 py-3.5 bg-white/60 dark:bg-emerald-900/30 hover:bg-white dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-sm font-bold rounded-xl border border-emerald-200 dark:border-emerald-700 transition-colors shadow-sm"
            >
              {showAllGoodIngredients ? "Sembunyikan Bahan ▲" : `Tampilkan ${goodIngredients.length - 4} Bahan Lainnya 🔽`}
            </button>
          )}
        </motion.div>
      )}

      {/* RANGKUMAN ANALISIS AI-HYBRID PREMIUM (DASHBOARD) - Pindahan */}
      {result.aiHybridData && (
        <motion.div
          id="ai-hybrid-dashboard"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="scroll-mt-24 bg-gradient-to-br from-indigo-50/80 via-purple-50/30 to-white dark:from-indigo-950/20 dark:via-purple-950/10 dark:to-slate-900/80 rounded-[2.5rem] shadow-[0_12px_40px_rgba(99,102,241,0.06)] border border-indigo-100/80 dark:border-indigo-900/30 overflow-hidden"
        >
          {/* Header Dashboard Premium */}
          <div 
            onClick={() => setIsDashboardOpen(!isDashboardOpen)}
            className="p-6 md:p-8 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent border-b border-indigo-50/80 dark:border-indigo-900/30 cursor-pointer hover:bg-indigo-500/5 transition-colors select-none flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center text-white text-xl shadow-lg shadow-indigo-500/30">
                🔬
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-800 dark:text-slate-100">Rangkuman Analisis AI-Hybrid</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider mt-0.5">Laporan Rekomendasi & Evaluasi Medis</p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              {/* Badge Model */}
              {result.aiHybridData.modelUsed && (
                <span className="hidden sm:inline-block text-[10px] font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-3 py-1.5 rounded-xl">
                  🤖 AI: {result.aiHybridData.modelUsed.replace('openrouter/', '')}
                </span>
              )}
              <motion.span 
                animate={{ rotate: isDashboardOpen ? 180 : 0 }}
                transition={{ duration: 0.3 }}
                className="text-slate-500 dark:text-slate-400 text-lg font-bold"
              >
                ▼
              </motion.span>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isDashboardOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="p-6 md:p-8 space-y-8 border-t border-indigo-50/50 dark:border-indigo-900/20 bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm">
                  {/* STATUS REKOMENDASI UTAMA */}
                  {(() => {
                    const STATUS_ORDER = [
                      "TIDAK_DIREKOMENDASIKAN",
                      "KURANG_DISARANKAN",
                      "BOLEH_DICOBA",
                      "DIREKOMENDASIKAN",
                      "SANGAT_DIREKOMENDASIKAN"
                    ];

                    const normalizeStatus = (statusStr?: string): string => {
                      if (!statusStr) return "";
                      return statusStr.trim().toUpperCase().replace(/[-\s]/g, "_");
                    };

                    const isSensitiveOrBarrierProfile = Boolean(
                      result.engineResult.activeProfileSummary?.isSensitive ||
                        result.engineResult.activeProfileSummary?.hasBarrierCondition
                    );

                    const getMaximumAllowedStatus = (matchScore: number, safetyScore: number): string => {
                      if (matchScore >= 90 && safetyScore >= 90) {
                        return isSensitiveOrBarrierProfile
                          ? "BOLEH_DICOBA"
                          : "SANGAT_DIREKOMENDASIKAN";
                      }
                      if (matchScore >= 85 && safetyScore >= 85) {
                        return isSensitiveOrBarrierProfile
                          ? "BOLEH_DICOBA"
                          : "DIREKOMENDASIKAN";
                      }
                      if (matchScore >= 70 && safetyScore >= 70) {
                        return "BOLEH_DICOBA";
                      }
                      if (matchScore >= 50 && safetyScore >= 50) {
                        return "KURANG_DISARANKAN";
                      }
                      return "TIDAK_DIREKOMENDASIKAN";
                    };

                    const clampStatus = (rawAiStatus: string, maxAllowedStatus: string): string => {
                      const aiIndex = STATUS_ORDER.indexOf(rawAiStatus);
                      const maxIndex = STATUS_ORDER.indexOf(maxAllowedStatus);
                      if (aiIndex === -1) return maxAllowedStatus;
                      if (aiIndex > maxIndex) {
                        return maxAllowedStatus;
                      }
                      return rawAiStatus;
                    };

                    const engineMax = getMaximumAllowedStatus(result.engineResult.matchScore, result.engineResult.safetyScore);
                    const rawAi = normalizeStatus(result.aiHybridData?.overallSummary?.recommendationStatus);
                    
                    // Fallback jika data AI hybrid kosong, hitung langsung menggunakan engineMax
                    const status = rawAi ? clampStatus(rawAi, engineMax) : engineMax;
                    
                    let title = "";
                    let desc = "";
                    let style = "";
                    let emoji = "";

                    if (status === "SANGAT_DIREKOMENDASIKAN") {
                      title = "Sangat Direkomendasikan";
                      desc = "Formulasi ideal untuk kulit Anda. Bebas dari penalti aktif yang tidak termitigasi.";
                      style = "from-emerald-500/10 to-teal-600/5 border-emerald-200 dark:border-teal-900/40 text-emerald-800 dark:text-emerald-300";
                      emoji = "✨";
                    } else if (status === "DIREKOMENDASIKAN") {
                      title = "Cocok";
                      desc = "Formulasi kompatibel dengan jenis kulit Anda secara umum. Hanya ada penalti minor yang tidak membahayakan.";
                      style = "from-blue-500/10 to-indigo-600/5 border-blue-200 dark:border-indigo-900/30 text-blue-800 dark:text-blue-300";
                      emoji = "✅";
                    } else if (status === "BOLEH_DICOBA") {
                      title = "Perlu Patch Test / Boleh Dicoba";
                      desc = "Formulasi memiliki bahan aktif kuat atau kulit Anda sensitif. Dianjurkan melakukan tes usap terlebih dahulu.";
                      style = "from-amber-500/10 to-orange-600/5 border-amber-200 dark:border-orange-950/30 text-amber-800 dark:text-amber-300";
                      emoji = "⚠️";
                    } else if (status === "KURANG_DISARANKAN") {
                      title = "Kurang Disarankan";
                      desc = "Mengandung bahan blacklist tipe kulit di konsentrasi rendah, atau iritan tinggi yang berisiko memicu breakout.";
                      style = "from-orange-500/10 to-red-600/5 border-orange-200 dark:border-red-950/30 text-orange-800 dark:text-orange-300";
                      emoji = "❌";
                    } else {
                      title = "Sangat Tidak Disarankan";
                      desc = "Mengandung bahan berbahaya (TOXIC) atau pelanggaran keras blacklist tipe kulit. Berisiko merusak skin barrier.";
                      style = "from-rose-500/10 to-red-600/5 border-rose-200 dark:border-red-900/30 text-rose-800 dark:text-rose-300";
                      emoji = "🚫";
                    }

                    const suitabilityDesc = result.aiHybridData?.overallSummary?.suitabilitySummary || desc;

                    return (
                      <div className={`w-full bg-gradient-to-br ${style} border p-6 rounded-2xl relative overflow-hidden flex flex-col justify-between min-h-[140px] shadow-sm`}>
                        <div className="absolute right-0 bottom-0 text-[120px] opacity-[0.04] font-bold select-none pointer-events-none translate-y-1/4 translate-x-1/8">
                          {emoji}
                        </div>
                        <div className="relative z-10">
                          <span className="text-[10px] font-black uppercase tracking-wider bg-black/5 dark:bg-white/10 px-3 py-1.5 rounded-lg opacity-80 font-sans">Kesimpulan Kecocokan dengan Profil Kulit Anda</span>
                          <h4 className="text-xl md:text-2xl font-black mt-3.5 flex items-center gap-2">
                            <span className="text-2xl">{emoji}</span> {title}
                          </h4>
                        </div>
                        <p className="text-xs md:text-sm font-semibold opacity-95 leading-relaxed mt-4 relative z-10 max-w-[95%]">
                          {suitabilityDesc}
                        </p>
                      </div>
                    );
                  })()}

                  {/* REKOMENDASI AKHIR CARD (INTERAKTIF DENGAN BAHAN DILINK) */}
                  {result.aiHybridData.rekomendasiAkhir && (
                    <div className="bg-white/80 dark:bg-slate-900/80 border border-indigo-100/50 dark:border-indigo-900/30 p-6 md:p-8 rounded-2xl shadow-sm">
                      <h5 className="text-sm md:text-base font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-wide mb-4 flex items-center gap-2">
                        <span>📝</span> Laporan Rekomendasi Akhir
                      </h5>
                      <div className="text-xs md:text-sm font-semibold text-slate-700 dark:text-slate-300 leading-relaxed">
                        {parseRecommendationText(result.aiHybridData.rekomendasiAkhir)}
                      </div>
                      {result.engineResult.citations && result.engineResult.citations.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-indigo-100/70 dark:border-indigo-900/40">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600/80 dark:text-indigo-400 block">
                            Rujukan Ilmiah Terverifikasi pada Ringkasan Ini:
                          </span>
                          <CitationBadgeList
                            codes={result.engineResult.citations.map((c) => c.code)}
                            citationMap={citationMap}
                            onSelectCitation={setActiveCitation}
                            size="xs"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* PENYELAMATAN & NETRALISASI RISIKO BAHAN */}
                  {result.aiHybridData.adjustmentsSummary && result.aiHybridData.adjustmentsSummary.length > 0 && (
                    <div className="bg-white/60 dark:bg-slate-900/60 p-6 rounded-2xl border border-indigo-100/40 dark:border-indigo-900/20 shadow-sm">
                      <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <span>🛡️</span> Penyelamatan & Netralisasi Risiko Bahan
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium leading-relaxed">
                        Sistem mendeteksi potensi efek negatif bahan berikut yang berhasil dimitigasi atau dinetralkan oleh keberadaan bahan penyeimbang (buffer/soothing) atau karena karakteristik jenis produk:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {result.aiHybridData.adjustmentsSummary.map((adj, idx) => (
                          <div key={idx} className="bg-white/85 dark:bg-slate-800/80 p-4 rounded-xl border border-slate-100 dark:border-slate-700 shadow-sm flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 rounded-md">
                                  +{adj.restored} Poin Pulih
                                </span>
                                <span className="text-[9px] font-black text-indigo-500/80 dark:text-indigo-400/85 uppercase tracking-wider">
                                  {adj.type.replace('_', ' ')}
                                </span>
                              </div>
                              <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                Risiko Pemicu: <span className="text-rose-600 dark:text-rose-400 font-extrabold">{adj.trigger}</span>
                              </h5>
                              {adj.neutralizers && adj.neutralizers.length > 0 && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1.5 leading-relaxed">
                                  Dinetralkan oleh: <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">{adj.neutralizers.join(', ')}</span>
                                </p>
                              )}
                              
                              <button
                                onClick={() => setActiveMitigationDetail(adj)}
                                className="mt-3.5 w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 text-[10px] font-black uppercase tracking-wider rounded-xl transition-colors border border-indigo-200/60 dark:border-indigo-800/50 flex items-center justify-center gap-1 active:scale-[0.98]"
                              >
                                🔍 Lihat Penjelasan Ilmiah
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SINERGI & PERINGATAN BAHAN */}
                  <div className="bg-white/60 dark:bg-slate-900/60 p-6 rounded-2xl border border-indigo-100/40 dark:border-indigo-900/20 shadow-sm">
                    <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest mb-4">🔗⚡ Sinergi & Peringatan Bahan</h4>

                    <div className="space-y-4">
                      {/* Sinergi */}
                      {result.aiHybridData.synergyAnalysis && result.aiHybridData.synergyAnalysis.length > 0 && (
                        <div className="space-y-3">
                          <h5 className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">Sinergi Positif</h5>
                          {result.aiHybridData.synergyAnalysis.map((syn, idx) => (
                            <div key={idx} className="flex items-start gap-2.5 text-xs bg-white/85 dark:bg-slate-800/80 p-3.5 rounded-xl border border-slate-100 dark:border-slate-700 shadow-sm">
                              <span className="text-emerald-500 shrink-0 mt-0.5">✅</span>
                              <div>
                                <span className="font-bold text-slate-800 dark:text-slate-200">{syn.pair}</span>
                                <p className="text-slate-600 dark:text-slate-400 text-[11px] font-medium mt-0.5 leading-relaxed">{syn.effect}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Peringatan (Clashes) */}
                      {result.aiHybridData.warningsAndAdvice?.clashes && result.aiHybridData.warningsAndAdvice.clashes.length > 0 && (
                        <div className="space-y-3 mt-4 pt-4 border-t border-indigo-50 dark:border-indigo-900/20">
                          <h5 className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-widest">Interaksi Perlu Perhatian</h5>
                          {result.aiHybridData.warningsAndAdvice.clashes.map((clash, idx) => (
                            <div key={idx} className="bg-white/85 dark:bg-slate-800/80 p-3.5 rounded-xl border border-slate-100 dark:border-slate-700 shadow-sm">
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${clash.severity === 'HIGH' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' :
                                  clash.severity === 'MEDIUM' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' :
                                    'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                  }`}>
                                  {clash.severity === 'HIGH' ? '🔴 Tinggi' : clash.severity === 'MEDIUM' ? '🟡 Sedang' : '🔵 Rendah'}
                                </span>
                                <span className="font-bold text-xs text-slate-800 dark:text-slate-200">{clash.pair}</span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium mb-1.5 leading-relaxed">{clash.risk}</p>
                              <p className="text-[11px] text-indigo-700 dark:text-indigo-400 font-semibold bg-indigo-50/50 dark:bg-indigo-950/20 p-2.5 rounded-lg leading-relaxed">
                                💡 Saran Penggunaan: {clash.contextualAdvice}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {(!result.aiHybridData.synergyAnalysis?.length && !result.aiHybridData.warningsAndAdvice?.clashes?.length) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic">Tidak ada sinergi spesifik atau peringatan interaksi bahan yang perlu dikhawatirkan.</p>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

    </div>
  );
}