// src/components/analyze/SingleAnalyzerHasil.tsx
"use client";

import { useState, useEffect, useMemo } from "react";
import { ArrowDown, ChevronDown, ChevronUp, Info } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import {
  CitationBadgeList,
  CitationDetailModal,
  CriticalClinicalBanner,
  type CitationEntry,
} from "./ClinicalEvidencePanels";
import type {
  AiAnalysis,
  EngineResult,
  FlagDetail,
  FullAnalysisResponse,
  InciPositionSummary,
  IngredientDb,
  UserProfileSummary,
} from "./types";

export type {
  AiAnalysis,
  EngineResult,
  FlagDetail,
  FullAnalysisResponse,
  InciPositionSummary,
  IngredientDb,
  UserProfileSummary,
};

// --- KOMPONEN FLAG ITEM (DENGAN TRUNCATE 30 KATA + SITASI INTERAKTIF) ---
const FlagItem = ({ 
  flag, 
  parentScore, 
  detectedIngredients = [],
  citationMap,
  onSelectCitation,
}: { 
  flag: FlagDetail; 
  parentScore: number; 
  detectedIngredients?: IngredientDb[];
  citationMap: Record<string, CitationEntry>;
  onSelectCitation: (citation: CitationEntry) => void;
}) => {
  const [expanded, setExpanded] = useState(false);

  let style = "border-slate-300 bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600";
  let icon: AppIconName = "info";

  if (flag.type === "CRITICAL") {
    style = "border-rose-400/60 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-700/50";
    icon = "alert";
  } else if (flag.type === "WARNING") {
    style = "border-amber-400/60 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700/50";
    icon = "warning";
  } else if (flag.type === "SUCCESS") {
    style = "border-emerald-400/60 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-700/50";
    icon = "check";
  }

  let penaltyBadgeStyle = "text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-800/50";
  if (flag.type === "WARNING") {
    penaltyBadgeStyle = "text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/50";
  }

  const words = flag.message.split(/\s+/);
  const isLong = words.length > 30;
  const displayText = isLong && !expanded ? words.slice(0, 30).join(" ") + "..." : flag.message;

  const isDeteksiButa = flag.message.includes("Deteksi Buta");
  const animationClass = isDeteksiButa ? "animate-[pulse_3s_ease-in-out_infinite] shadow-[0_0_15px_rgba(245,158,11,0.3)] ring-1 ring-amber-400" : "";

  return (
    <div className={`p-3 sm:p-4 rounded-xl border-l-4 text-xs font-semibold leading-relaxed shadow-sm flex flex-col sm:flex-row items-start gap-2 sm:gap-3 border ${style} ${animationClass}`}>
      <AppIcon name={icon} size={18} className="mt-0.5" />
      <div className="flex-1 w-full">
        <p>
          {displayText}
          {isLong && (
            <button onClick={() => setExpanded(!expanded)} className="ml-1 text-[10px] font-bold text-blue-500 dark:text-blue-400 hover:underline">
              {expanded ? "Sembunyikan" : "Baca selengkapnya"}
            </button>
          )}
        </p>
        {/* LENCANA BAHAN PEMICU (CULPRITS) & PENETRAL (NEUTRALIZERS) */}
        {((flag.culprits && flag.culprits.length > 0) || (flag.neutralizers && flag.neutralizers.length > 0)) && (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {/* Pemicu (Triggers) */}
            {flag.culprits && flag.culprits.map((culprit, cIdx) => {
              const isNeutralized = flag.type === "SUCCESS";
              let triggerStyle = "";
              if (isNeutralized) {
                triggerStyle = "bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-800/40 dark:text-slate-500 dark:border-slate-700/50 line-through opacity-70";
              } else if (flag.type === "CRITICAL") {
                triggerStyle = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/50";
              } else {
                triggerStyle = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50";
              }
              return (
                <span
                  key={`culprit-${cIdx}`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold capitalize border shadow-sm transition-all ${triggerStyle}`}
                >
                  <AppIcon name="warning" size={12} /> Pemicu: {culprit}
                </span>
              );
            })}

            {/* Penetral (Neutralizers) */}
            {flag.neutralizers && flag.neutralizers.map((neutralizer, nIdx) => {
              const isBuffer = detectedIngredients.some(
                ing => ing.name.toLowerCase() === neutralizer.toLowerCase() && ing.type === "BUFFER"
              );
              return (
                <span
                  key={`neutralizer-${nIdx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold capitalize bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/50 shadow-sm transition-all duration-300"
                >
                  <AppIcon name="check" size={12} /> {isBuffer ? "Buffer Penetral: " : "Penetral: "}{neutralizer}
                </span>
              );
            })}
          </div>
        )}
        {/* BADGE PENALTI SKOR */}
        {flag.pointsDeducted > 0 && parentScore < 100 && flag.type !== "SUCCESS" && flag.type !== "INFO" && (
          <span className={`inline-block mt-2.5 px-2.5 py-0.5 rounded-md bg-white/60 dark:bg-slate-700/60 text-[9px] font-black uppercase tracking-wider shadow-sm border ${penaltyBadgeStyle}`}>
            Penalti Skor: -{flag.pointsDeducted} Poin
          </span>
        )}
        {/* BADGE SITASI ILMIAH INTERAKTIF */}
        <CitationBadgeList
          codes={flag.referenceCodes}
          citationMap={citationMap}
          onSelectCitation={onSelectCitation}
          size="xs"
        />
      </div>
    </div>
  );
};

const FLAG_PRIORITY_RANK: Record<FlagDetail["type"], number> = {
  CRITICAL: 1,
  WARNING: 2,
  SUCCESS: 3,
  INFO: 4,
};

const MAX_VISIBLE_FLAGS = 2;

// --- FUNGSI RENDER FLAGS (TOP-2 PRIORITAS + EXPAND SISANYA AGAR SEIMBANG) ---
const RenderFlags = ({ 
  flags, 
  score, 
  detectedIngredients = [],
  citationMap,
  onSelectCitation,
}: { 
  flags: FlagDetail[]; 
  score: number; 
  detectedIngredients?: IngredientDb[];
  citationMap: Record<string, CitationEntry>;
  onSelectCitation: (citation: CitationEntry) => void;
}) => {
  const [showAll, setShowAll] = useState(false);

  const sortedFlags = useMemo(() => {
    if (!flags || flags.length === 0) return [];
    return [...flags].sort((a, b) => {
      const rankDiff = (FLAG_PRIORITY_RANK[a.type] || 9) - (FLAG_PRIORITY_RANK[b.type] || 9);
      if (rankDiff !== 0) return rankDiff;
      return (b.pointsDeducted || 0) - (a.pointsDeducted || 0);
    });
  }, [flags]);

  if (sortedFlags.length === 0) return (
    <div className="p-3.5 mt-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium text-center w-full">
      Tidak ada catatan khusus. Produk ini lulus evaluasi klinis.
    </div>
  );

  const hiddenCount = Math.max(0, sortedFlags.length - MAX_VISIBLE_FLAGS);
  const visibleFlags = showAll ? sortedFlags : sortedFlags.slice(0, MAX_VISIBLE_FLAGS);

  return (
    <div className="space-y-2.5 mt-5 w-full animate-in fade-in-50 slide-in-from-top-2 duration-300">
      {visibleFlags.map((flag, idx) => (
        <FlagItem
          key={idx}
          flag={flag}
          parentScore={score}
          detectedIngredients={detectedIngredients}
          citationMap={citationMap}
          onSelectCitation={onSelectCitation}
        />
      ))}

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5"
        >
          <span>{showAll ? "Sembunyikan catatan tambahan" : `Lihat +${hiddenCount} catatan lainnya`}</span>
          {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};

// --- KOMPONEN GRAFIK SETENGAH DONAT (ANIMASI MULUS) ---
const HalfDonutChart = ({ score, colorClass, label }: { score: number, colorClass: string, label: string }) => {
  const [animatedScore, setAnimatedScore] = useState(0);
  
  const radius = 50;
  const strokeWidth = 12;
  const normalizedRadius = radius - strokeWidth / 2;
  const circumference = normalizedRadius * Math.PI; 
  
  const [dashOffset, setDashOffset] = useState(circumference);

  useEffect(() => {
    let start = 0;
    const duration = 1500; 
    const increment = score / (duration / 16); 
    
    const timer = setInterval(() => {
      start += increment;
      if (start >= score) {
        setAnimatedScore(score);
        clearInterval(timer);
      } else {
        setAnimatedScore(Math.floor(start));
      }
    }, 16);

    const targetOffset = circumference - (score / 100) * circumference;
    const delayStroke = setTimeout(() => {
      setDashOffset(targetOffset);
    }, 50);

    return () => {
      clearInterval(timer);
      clearTimeout(delayStroke);
    };
  }, [score, circumference]);

  let glowColor = "rgba(16, 185, 129, 0.4)"; // Hijau (>= 70)
  let pulseClass = "";
  if (score < 70) {
    glowColor = "rgba(245, 158, 11, 0.4)"; // Kuning (40-69)
  }
  if (score < 40) {
    glowColor = "rgba(244, 63, 94, 0.6)"; // Merah (< 40)
    pulseClass = "animate-pulse"; 
  }

  return (
    <div className="flex flex-col items-center w-full">
      <div className={`relative w-32 h-16 sm:w-48 sm:h-24 flex justify-center ${pulseClass}`}>
        <svg className="w-full h-full absolute top-0" viewBox="0 0 100 50" style={{ overflow: 'visible' }}>
          <path d={`M ${strokeWidth/2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth/2} 50`} fill="transparent" stroke="#F1F5F9" strokeWidth={strokeWidth} strokeLinecap="round" className="dark:stroke-slate-700" />
          
          <path 
            d={`M ${strokeWidth/2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth/2} 50`} 
            fill="transparent" stroke={glowColor} strokeWidth={strokeWidth + 8} strokeLinecap="round" 
            strokeDasharray={circumference} 
            strokeDashoffset={dashOffset} 
            style={{ transition: 'stroke-dashoffset 1.5s ease-out' }}
            className="blur-md" 
          />
          
          <path 
            d={`M ${strokeWidth/2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth/2} 50`} 
            fill="transparent" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" 
            strokeDasharray={circumference} 
            strokeDashoffset={dashOffset} 
            style={{ transition: 'stroke-dashoffset 1.5s ease-out' }}
            className={`${colorClass} relative z-10`} 
          />
        </svg>
        <div className="absolute bottom-0 flex flex-col items-center">
          <span className={`text-2xl sm:text-4xl font-black ${colorClass} drop-shadow-sm`}>{animatedScore}%</span>
        </div>
      </div>
      <span className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mt-2 sm:mt-3 bg-slate-100 dark:bg-slate-800 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full">
        {label}
      </span>
    </div>
  );
};

// --- KOMPONEN UTAMA ANAK (BAGIAN ATAS) ---
export default function SingleAnalyzerHasil({ 
  result, 
  userProfile,
  onGoToAiSummary
}: { 
  result: FullAnalysisResponse; 
  userProfile: UserProfileSummary | null;
  onGoToAiSummary?: () => void;
}) {
  const [activeCitation, setActiveCitation] = useState<CitationEntry | null>(null);
  const hasWarning = result.engineResult.safetyScore < 70 || result.engineResult.matchScore < 40;

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of result.engineResult.citations || []) {
      map[c.code] = c;
    }
    return map;
  }, [result.engineResult.citations]);

  const activeProf = result.engineResult.activeProfileSummary;
  const effectivePregnancyStatus =
    activeProf?.pregnancyStatus ||
    userProfile?.pregnancyStatus ||
    (userProfile?.isPregnantOrNursing ? "PREGNANT" : "NONE");
  const effectiveBarrier = Boolean(
    activeProf?.hasBarrierCondition ?? userProfile?.hasBarrierCondition
  );
  const effectiveRxAcne = Boolean(
    activeProf?.usingPrescriptionAcneMed ?? userProfile?.usingPrescriptionAcneMed
  );
  const effectiveAge = activeProf?.age ?? userProfile?.age;
  const effectiveAllergiesCount =
    activeProf?.allergiesCount ??
    (userProfile?.allergies
      ? userProfile.allergies.split(",").map((s) => s.trim()).filter(Boolean).length
      : 0);

  const verdictBadge = useMemo(() => {
    const STATUS_ORDER = [
      "TIDAK_DIREKOMENDASIKAN",
      "KURANG_DISARANKAN",
      "BOLEH_DICOBA",
      "DIREKOMENDASIKAN",
      "SANGAT_DIREKOMENDASIKAN",
    ];
    const isSensitiveOrBarrier = Boolean(
      activeProf?.isSensitive || activeProf?.hasBarrierCondition || effectiveBarrier
    );
    const ms = result.engineResult.matchScore;
    const ss = result.engineResult.safetyScore;
    let engineMax = "TIDAK_DIREKOMENDASIKAN";
    if (ms >= 90 && ss >= 90) {
      engineMax = isSensitiveOrBarrier ? "BOLEH_DICOBA" : "SANGAT_DIREKOMENDASIKAN";
    } else if (ms >= 85 && ss >= 85) {
      engineMax = isSensitiveOrBarrier ? "BOLEH_DICOBA" : "DIREKOMENDASIKAN";
    } else if (ms >= 70 && ss >= 70) {
      engineMax = "BOLEH_DICOBA";
    } else if (ms >= 50 && ss >= 50) {
      engineMax = "KURANG_DISARANKAN";
    }

    const rawAi = result.aiHybridData?.overallSummary?.recommendationStatus
      ?.trim()
      .toUpperCase()
      .replace(/[-\s]/g, "_");
    let finalStatus = engineMax;
    if (rawAi) {
      const aiIdx = STATUS_ORDER.indexOf(rawAi);
      const maxIdx = STATUS_ORDER.indexOf(engineMax);
      if (aiIdx !== -1) finalStatus = aiIdx > maxIdx ? engineMax : rawAi;
    }

    const map: Record<string, { label: string; icon: AppIconName; cls: string }> = {
      SANGAT_DIREKOMENDASIKAN: {
        label: "Sangat Direkomendasikan",
        icon: "sparkles",
        cls: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      },
      DIREKOMENDASIKAN: {
        label: "Cocok Digunakan",
        icon: "check",
        cls: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
      },
      BOLEH_DICOBA: {
        label: "Boleh Dicoba / Patch Test",
        icon: "warning",
        cls: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      },
      KURANG_DISARANKAN: {
        label: "Kurang Disarankan",
        icon: "crossMark",
        cls: "bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800",
      },
      TIDAK_DIREKOMENDASIKAN: {
        label: "Sangat Tidak Disarankan",
        icon: "prohibited",
        cls: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      },
    };
    return map[finalStatus] || map.BOLEH_DICOBA;
  }, [
    activeProf?.hasBarrierCondition,
    activeProf?.isSensitive,
    effectiveBarrier,
    result.aiHybridData?.overallSummary?.recommendationStatus,
    result.engineResult.matchScore,
    result.engineResult.safetyScore,
  ]);

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* MODAL DETAIL SITASI DOI/PASAL */}
      <CitationDetailModal
        citation={activeCitation}
        onClose={() => setActiveCitation(null)}
      />

      {/* P0: BANNER KRITIS MEDIS (SpKK RED-FLAG & LARANGAN/STATUS OBAT BPOM HARD_GATE) */}
      <CriticalClinicalBanner
        citations={result.engineResult.citations}
        regulatoryAlerts={result.engineResult.regulatoryAlerts}
        redFlagReferral={result.engineResult.redFlagReferral}
        onSelectCitation={setActiveCitation}
      />

      {/* P1: HERO SCORECARD DENGAN VERDICT RINGKAS & FOOTER PROFIL */}
      <div
        id="section-scorecard"
        className="scroll-mt-48 bg-white dark:bg-slate-900 p-3 sm:p-6 lg:p-7 rounded-2xl sm:rounded-[1.75rem] shadow-sm border border-slate-200 dark:border-slate-700 relative"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 sm:pb-4 mb-4 sm:mb-6">
          <h2 className="text-xs sm:text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
            Laporan Evaluasi Produk
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black border w-fit shadow-xs ${verdictBadge.cls}`}
          >
            <AppIcon name={verdictBadge.icon} size={14} />
            <span>{verdictBadge.label}</span>
          </span>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 lg:gap-8 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 relative">
          
          {/* IKON PULSE TENGAH */}
          {hasWarning && (
            <div className="hidden md:flex absolute top-16 left-1/2 -translate-x-1/2 z-20 items-center justify-center">
              <span className="flex h-10 w-10 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-10 w-10 bg-rose-500 text-white items-center justify-center shadow-[0_0_15px_rgba(244,63,94,0.5)] border-2 border-white dark:border-slate-900">
                  <AppIcon name="warning" size={18} />
                </span>
              </span>
            </div>
          )}

          <div className="flex flex-col items-center">
            <div className="relative group flex items-center justify-center gap-1.5 mb-5 cursor-help" tabIndex={0}>
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Skor Kompatibilitas Kulit</h3>
              <Info className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <div className="absolute bottom-full mb-2 w-56 p-3 bg-slate-800 text-white text-[10px] leading-relaxed font-medium rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible focus:opacity-100 focus:visible transition-all z-30 text-center shadow-xl border border-slate-700 pointer-events-none">
                Mengukur seberapa cocok formulasi produk dengan jenis kulit Anda, tingkat keparahan masalah kulit (seperti jerawat), dan target hasil yang ingin dicapai (seperti mencerahkan atau anti-aging). Skor tinggi berarti produk ini sangat relevan untuk mengatasi masalah kulit Anda secara optimal.
                <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
              </div>
            </div>
            <HalfDonutChart score={result.engineResult.matchScore} label={result.engineResult.matchLabel} colorClass={result.engineResult.matchScore >= 75 ? 'text-emerald-500' : result.engineResult.matchScore >= 50 ? 'text-amber-500' : 'text-rose-500'} />
            <RenderFlags
              flags={result.engineResult.matchFlags}
              score={result.engineResult.matchScore}
              detectedIngredients={result.engineResult.detectedIngredients}
              citationMap={citationMap}
              onSelectCitation={setActiveCitation}
            />
          </div>
          <div className="flex flex-col items-center pt-6 md:pt-0 md:pl-8">
            <div className="relative group flex items-center justify-center gap-1.5 mb-5 cursor-help" tabIndex={0}>
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Skor Keamanan Formulasi</h3>
              <Info className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <div className="absolute bottom-full mb-2 w-56 p-3 bg-slate-800 text-white text-[10px] leading-relaxed font-medium rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible focus:opacity-100 focus:visible transition-all z-30 text-center shadow-xl border border-slate-700 pointer-events-none">
                Mengukur potensi risiko iritasi, alergi, kerusakan barrier kulit, atau efek samping medis lainnya. Skor tinggi berarti produk sangat aman dan minim risiko efek samping negatif bagi kondisi kulit Anda.
                <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
              </div>
            </div>
            <HalfDonutChart score={result.engineResult.safetyScore} label={result.engineResult.safetyLabel} colorClass={result.engineResult.safetyScore >= 80 ? 'text-emerald-500' : result.engineResult.safetyScore >= 60 ? 'text-amber-500' : 'text-rose-500'} />
            <RenderFlags
              flags={result.engineResult.safetyFlags}
              score={result.engineResult.safetyScore}
              detectedIngredients={result.engineResult.detectedIngredients}
              citationMap={citationMap}
              onSelectCitation={setActiveCitation}
            />
          </div>
        </div>

        {/* FOOTER PROFIL PENGGUNA TERINTEGRASI (10 PARAMETER AKTIF) */}
        {userProfile ? (
          <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs animate-in slide-in-from-bottom-4 duration-500">
            <span className="text-slate-500 dark:text-slate-400 font-bold text-[11px] uppercase tracking-widest mr-1">Profil Uji:</span>
            <span className="bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2.5 py-1 rounded-xl font-bold capitalize shadow-xs">
              {userProfile.skinType}
            </span>
            {effectiveAge && (
              <span className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="cake" size={13} /> {effectiveAge} thn
              </span>
            )}
            <span className="bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-2.5 py-1 rounded-xl font-bold capitalize shadow-xs">
              Jerawat {userProfile.severity.toLowerCase()}
            </span>
            {effectivePregnancyStatus === "PREGNANT" && (
              <span className="inline-flex items-center gap-1 bg-pink-50 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="pregnant" size={13} /> Sedang Hamil
              </span>
            )}
            {effectivePregnancyStatus === "NURSING" && (
              <span className="inline-flex items-center gap-1 bg-pink-50 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="nursing" size={13} /> Sedang Menyusui
              </span>
            )}
            {effectivePregnancyStatus === "BOTH" && (
              <span className="inline-flex items-center gap-1 bg-pink-50 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="heartPurple" size={13} /> Hamil &amp; Menyusui
              </span>
            )}
            {effectiveBarrier && (
              <span className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="bandage" size={13} /> Riwayat Eksim/Atopik/Rosacea
              </span>
            )}
            {effectiveRxAcne && (
              <span className="inline-flex items-center gap-1 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="pill" size={13} /> Obat Jerawat Resep
              </span>
            )}
            {effectiveAllergiesCount > 0 && (
              <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-xl font-bold shadow-xs">
                <AppIcon name="warning" size={13} /> {effectiveAllergiesCount} Alergi Aktif
              </span>
            )}
          </div>
        ) : (
          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500 font-medium">
            Memuat detail profil uji...
          </div>
        )}

        {result.aiHybridData && onGoToAiSummary && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-center">
            <button
              type="button"
              onClick={onGoToAiSummary}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-indigo-500/5 hover:from-indigo-500/20 hover:via-purple-500/20 text-indigo-700 dark:text-indigo-300 rounded-xl border border-indigo-200/50 dark:border-indigo-800/50 hover:border-indigo-300 dark:hover:border-indigo-600 transition-all font-bold text-xs shadow-xs active:scale-95"
              title="Klik untuk langsung menggulir ke bawah dan melihat Rangkuman Analisis AI Hybrid selengkapnya"
            >
              <AppIcon name="microscope" size={16} /> Baca Rangkuman Analisis AI Selengkapnya <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}