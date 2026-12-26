// src/components/analyze/SingleAnalyzerHasil2.tsx
"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown, ChevronUp, Info, X } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import CollapsibleSection from "./CollapsibleSection";
import {
  UNKNOWN_MAX_LENGTH,
} from "@/lib/inciNormalizer";
import {
  CitationBadgeList,
  CitationDetailModal,
  ClinicalInsightsGrid,
  CitationTransparencyPanel,
  type CitationEntry,
} from "./ClinicalEvidencePanels";
import type {
  AnalysisSectionKey,
  ExpandedSectionsMap,
  FullAnalysisResponse,
  IngredientDb,
} from "./types";

export type {
  AiAnalysis,
  EngineResult,
  FlagDetail,
  FullAnalysisResponse,
  IngredientDb,
} from "./types";

type IngredientFilterKey =
  | "ALL"
  | "RISK"
  | "KEY_ACTIVE"
  | "BUFFER"
  | "COMEDO"
  | "BELOW_1"
  | "UNKNOWN";

// --- KOMPONEN KARTU BAHAN RINGKAS & MINIMALIS (V6.2) ---
const IngredientCard = ({
  ing,
  onClick,
  citationMap,
  onSelectCitation,
}: {
  ing: IngredientDb;
  onClick?: () => void;
  citationMap?: Record<string, CitationEntry>;
  onSelectCitation?: (citation: CitationEntry) => void;
}) => {
  const hl = ing.profileHighlight;
  const effectivePregnancyBadge =
    hl?.pregnancyBadge ?? (ing.safeForPregnancy ? "SAFE" : "AVOID");

  const getStyle = () => {
    if (hl?.role === "ATTENTION") {
      if (hl.severity === "CRITICAL" || ing.type === "TOXIC") {
        return "bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800 shadow-[0_0_12px_rgba(244,63,94,0.16)]";
      }
      if (hl.severity === "WARNING") {
        return "bg-orange-50 dark:bg-orange-950/40 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-800";
      }
      return "bg-amber-50/85 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 border-amber-200 dark:border-amber-800/80";
    }
    if (hl?.role === "BENEFICIAL") {
      if (ing.isKeyActive) {
        return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 shadow-[0_0_10px_rgba(16,185,129,0.12)]";
      }
      if (ing.type === "BUFFER") {
        return "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200";
      }
      return "bg-teal-50/75 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200";
    }
    // Fallback riwayat lama tanpa profileHighlight
    if (ing.type === "TOXIC")
      return "bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800 shadow-[0_0_12px_rgba(244,63,94,0.18)]";
    if (ing.type === "HARSH")
      return "bg-orange-50 dark:bg-orange-950/40 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-800";
    if (ing.isKeyActive)
      return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 shadow-[0_0_12px_rgba(16,185,129,0.15)]";
    if (ing.type === "BUFFER")
      return "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200";
    return "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-200";
  };

  const isPulsing =
    hl?.role === "ATTENTION"
      ? hl.severity === "CRITICAL" || hl.severity === "WARNING"
      : ing.type === "TOXIC" || ing.type === "HARSH" || ing.isKeyActive;

  const getPulseColor = () => {
    if (hl?.role === "ATTENTION") {
      if (hl.severity === "CRITICAL") return "bg-rose-500";
      if (hl.severity === "WARNING") return "bg-orange-500";
      return "bg-amber-500";
    }
    if (ing.type === "TOXIC") return "bg-rose-500";
    if (ing.type === "HARSH") return "bg-orange-500";
    return "bg-emerald-500";
  };

  const getReasonBorderColor = () => {
    if (hl?.role === "ATTENTION") {
      if (hl.severity === "CRITICAL") return "border-rose-400 dark:border-rose-600";
      if (hl.severity === "WARNING") return "border-orange-400 dark:border-orange-600";
      return "border-amber-400 dark:border-amber-600";
    }
    return "border-emerald-400 dark:border-emerald-600";
  };

  let strengthBadge = null;
  if (ing.type === "HARSH" && ing.strengthLevel) {
    strengthBadge = (
      <span className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-300 rounded-md border border-orange-200 dark:border-orange-700">
        <AppIcon name="fire" size={11} /> Lvl {ing.strengthLevel}
      </span>
    );
  } else if (ing.type === "BUFFER" && ing.strengthLevel) {
    strengthBadge = (
      <span className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 rounded-md border border-blue-200 dark:border-blue-700">
        <AppIcon name="droplet" size={11} /> Lvl {ing.strengthLevel}
      </span>
    );
  }

  const primaryReason = hl?.reasons?.[0] || null;
  const extraReasonsCount = hl?.reasons && hl.reasons.length > 1 ? hl.reasons.length - 1 : 0;
  const cardRefs = (hl?.referenceCodes || []).slice(0, 2);

  return (
    <div
      onClick={onClick}
      className={`p-3 sm:p-3.5 rounded-2xl border ${getStyle()} transition-all hover:-translate-y-0.5 relative ${
        onClick ? "cursor-pointer" : ""
      }`}
    >
      <div className="flex justify-between items-start gap-2 mb-2">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {isPulsing && (
            <span className="relative flex h-2 w-2 shrink-0">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${getPulseColor()}`}
              ></span>
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${getPulseColor()}`}
              ></span>
            </span>
          )}
          <h4 className="font-bold capitalize text-sm leading-tight truncate">
            {ing.name}
          </h4>
          {ing.positionIndex && (
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 opacity-75">
              #{ing.positionIndex}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
          {hl?.matchesUserFocus && (
            <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200 rounded-md border border-teal-200 dark:border-teal-700">
              <AppIcon name="target" size={10} /> Fokusmu
            </span>
          )}
          <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-white dark:bg-slate-700 rounded-md border border-inherit opacity-85 shadow-xs dark:text-slate-200">
            {ing.isKeyActive ? "BINTANG UTAMA" : ing.type}
          </span>
          {strengthBadge}
        </div>
      </div>

      <p className="text-xs font-medium opacity-80 mb-2.5 leading-relaxed line-clamp-2">
        {ing.benefits}
      </p>

      {/* Strip konteks klinis profil + sitasi (ringkas & minimalis: 1 baris utama, detail lengkap di modal klik) */}
      {(primaryReason || hl?.neutralizedByAi) && (
        <div
          className={`mb-2.5 pl-2.5 border-l-2 ${getReasonBorderColor()} space-y-1`}
        >
          {primaryReason && (
            <p className="text-[11px] font-semibold leading-snug line-clamp-2">
              {primaryReason}
              {extraReasonsCount > 0 && (
                <span className="ml-1 text-[10px] font-bold opacity-65">
                  (+{extraReasonsCount})
                </span>
              )}
            </p>
          )}
          {(cardRefs.length > 0 || hl?.neutralizedByAi) && (
            <div className="flex items-center flex-wrap gap-1">
              {hl?.neutralizedByAi && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700">
                  <Check className="w-2.5 h-2.5" strokeWidth={3} /> Dinetralkan AI
                </span>
              )}
              {cardRefs.map((code) => {
                const entry = citationMap?.[code];
                if (entry && onSelectCitation) {
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCitation(entry);
                      }}
                      title={`${entry.title} (${entry.year || "-"})`}
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/75 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-700 border border-current/20 opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      {code}
                    </button>
                  );
                }
                return (
                  <span
                    key={code}
                    className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/55 dark:bg-slate-800/60 border border-current/15 opacity-75"
                  >
                    {code}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        <div className="bg-white/65 dark:bg-slate-700/60 p-1.5 rounded-lg text-center border border-white/80 dark:border-slate-600">
          <span className="block text-[8px] font-bold uppercase opacity-65">Komedo</span>
          <span className="text-xs font-black">{ing.comedogenicRating}/5</span>
        </div>
        <div
          title={
            effectivePregnancyBadge === "LIMITED"
              ? "Aman terbatas ≤2% area wajah (BPOM 25/2025 & ACOG); hindari area luas/oklusi"
              : undefined
          }
          className={`p-1.5 rounded-lg text-center border ${
            effectivePregnancyBadge === "SAFE"
              ? "bg-emerald-100/50 dark:bg-emerald-900/30 border-emerald-100/50 dark:border-emerald-800"
              : effectivePregnancyBadge === "LIMITED"
                ? "bg-amber-100/70 dark:bg-amber-900/35 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800"
                : "bg-rose-200/50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800"
          }`}
        >
          <span className="block text-[8px] font-bold uppercase opacity-65">Bumil</span>
          <span className="flex items-center justify-center mt-0.5">
            {effectivePregnancyBadge === "SAFE" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={3} />
            ) : effectivePregnancyBadge === "LIMITED" ? (
              <span className="text-[11px] font-black leading-none py-0.5">≤2%</span>
            ) : (
              <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" strokeWidth={3} />
            )}
          </span>
        </div>
        <div
          className={`p-1.5 rounded-lg text-center border ${
            ing.safeForSensitive
              ? "bg-emerald-100/50 dark:bg-emerald-900/30 border-emerald-100/50 dark:border-emerald-800"
              : "bg-rose-200/50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800"
          }`}
        >
          <span className="block text-[8px] font-bold uppercase opacity-65">Sensitif</span>
          <span className="flex items-center justify-center mt-0.5">
            {ing.safeForSensitive ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={3} />
            ) : (
              <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" strokeWidth={3} />
            )}
          </span>
        </div>
      </div>
    </div>
  );
};

// --- KOMPONEN UTAMA (BAGIAN P2 - P6) ---
export default function SingleAnalyzerHasil2({
  result,
  expandedSections,
  onToggleSection,
  isDashboardOpen: propIsDashboardOpen,
  setIsDashboardOpen: propSetIsDashboardOpen,
}: {
  result: FullAnalysisResponse;
  expandedSections?: ExpandedSectionsMap;
  onToggleSection?: (key: AnalysisSectionKey) => void;
  isDashboardOpen?: boolean;
  setIsDashboardOpen?: (open: boolean) => void;
}) {
  const [localSections, setLocalSections] = useState<ExpandedSectionsMap>({
    formulation: true,
    clinicalInsights: false,
    highlights: true,
    aiHybrid: propIsDashboardOpen ?? true,
    detectedIngredients: false,
    citations: false,
    recommendations: true,
  });

  const sections = expandedSections ?? localSections;
  const handleToggleSection = (key: AnalysisSectionKey) => {
    if (onToggleSection) {
      onToggleSection(key);
    } else {
      setLocalSections((prev) => ({ ...prev, [key]: !prev[key] }));
      if (key === "aiHybrid" && propSetIsDashboardOpen) {
        propSetIsDashboardOpen(!sections.aiHybrid);
      }
    }
  };

  const [showAllRiskIngredients, setShowAllRiskIngredients] = useState(false);
  const [showAllGoodIngredients, setShowAllGoodIngredients] = useState(false);
  const [showUnknownIngredients, setShowUnknownIngredients] = useState(false);
  const [showComedogenicIngredients, setShowComedogenicIngredients] = useState(false);
  const [showAiUnknownAnalysis, setShowAiUnknownAnalysis] = useState(false);
  const [ingredientFilter, setIngredientFilter] = useState<IngredientFilterKey>("ALL");
  const [showMitigationSub, setShowMitigationSub] = useState(true);
  const [showSynergySub, setShowSynergySub] = useState(true);

  // State untuk Pop-up Detail Bahan & Laporan (Klik)
  const [activeIngredient, setActiveIngredient] = useState<IngredientDb | null>(null);
  const [activeCitation, setActiveCitation] = useState<CitationEntry | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  // State untuk Detail Penjelasan Ilmiah Mitigasi Bahan
  const [activeMitigationDetail, setActiveMitigationDetail] = useState<{
    trigger: string;
    neutralizers: string[];
    restored: number;
    type: string;
    reasoning?: string;
    scientificBasis?: string;
  } | null>(null);

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of result.engineResult.citations || []) {
      map[c.code] = c;
    }
    return map;
  }, [result.engineResult.citations]);

  // Mencegah auto-report menembak berkali-kali
  const hasAutoReported = useRef(false);

  // 1. LOGIKA AUTO-REPORT BAHAN ASING (Sistem Otomatis)
  useEffect(() => {
    if (!hasAutoReported.current && result.engineResult.unknownIngredients.length > 0) {
      hasAutoReported.current = true;
      result.engineResult.unknownIngredients.forEach((ingName) => {
        if (!ingName || ingName.trim() === "" || ingName.length > UNKNOWN_MAX_LENGTH) return;
        fetch("/api/admin/reportbahan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: ingName }),
        }).catch((err) => console.error("Gagal auto-report:", err));
      });
    }
  }, [result]);

  const closeModal = () => {
    setActiveIngredient(null);
    setReportReason("");
  };

  // 2. LOGIKA LAPORKAN KETIDAKSESUAIAN (Pengguna Manual)
  const handleReportMismatch = async (ingName: string) => {
    if (!reportReason.trim()) return;
    setIsReporting(true);
    try {
      await fetch("/api/admin/reportbahan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "mismatch",
          ingredientName: ingName,
          reason: reportReason,
        }),
      });
      alert(`Terima kasih! Ketidaksesuaian pada bahan "${ingName}" telah diteruskan ke tim ahli kami.`);
      closeModal();
    } catch {
      alert("Maaf, terjadi kesalahan saat mengirim laporan.");
    } finally {
      setIsReporting(false);
    }
  };

  // Tokenizer Client-Side untuk bahan klikable di paragraf Rekomendasi Akhir
  const parseRecommendationText = (text: string) => {
    if (!text) return null;

    const allIngredients: IngredientDb[] = [
      ...(result.engineResult.detectedIngredients || []),
      ...(result.engineResult.unknownIngredients || []).map((name) => ({
        name,
        aliases: null,
        type: "UNKNOWN",
        functionalCategory: "",
        benefits: "",
        comedogenicRating: 0,
        safeForPregnancy: true,
        safeForSensitive: true,
      })),
    ];

    const termMap = new Map<string, IngredientDb>();
    allIngredients.forEach((ing) => {
      const nameLower = ing.name.toLowerCase().trim();
      termMap.set(nameLower, ing);

      const withoutParens = nameLower.replace(/\([^)]+\)/g, "").replace(/\s+/g, " ").trim();
      if (withoutParens && withoutParens.length > 2) {
        termMap.set(withoutParens, ing);
      }

      const inParensMatch = nameLower.match(/\(([^)]+)\)/);
      if (inParensMatch && inParensMatch[1]) {
        const insideParens = inParensMatch[1].trim();
        if (insideParens && insideParens.length > 2) {
          termMap.set(insideParens, ing);
        }
      }

      if (ing.aliases) {
        const aliasList = ing.aliases.split(/[,;]/).map((a) => a.trim().toLowerCase());
        aliasList.forEach((alias) => {
          if (alias && alias.length > 2) {
            termMap.set(alias, ing);
          }
        });
      }
    });

    const sortedTerms = Array.from(termMap.keys()).sort((a, b) => b.length - a.length);
    if (sortedTerms.length === 0) return text;

    const escapedTerms = sortedTerms.map((term) =>
      term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    );
    const regex = new RegExp(`\\b(${escapedTerms.join("|")})\\b`, "gi");
    const parts = text.split(regex);
    if (parts.length <= 1) return text;

    return parts.map((part, idx) => {
      const matchedIng = termMap.get(part.toLowerCase());
      if (matchedIng) {
        let style =
          "bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700";
        if (matchedIng.type === "TOXIC") {
          style =
            "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 dark:hover:bg-rose-900/40";
        } else if (matchedIng.type === "HARSH") {
          style =
            "bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800 dark:hover:bg-orange-900/40";
        } else if (matchedIng.type === "BUFFER") {
          style =
            "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/40";
        } else if (matchedIng.isKeyActive) {
          style =
            "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/40";
        } else if (matchedIng.type === "UNKNOWN") {
          style =
            "bg-slate-100 text-slate-500 border-slate-300 border-dashed dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 cursor-not-allowed";
        }

        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              if (matchedIng.type !== "UNKNOWN") {
                setActiveIngredient(matchedIng);
              }
            }}
            disabled={matchedIng.type === "UNKNOWN"}
            className={`inline-block align-baseline mx-0.5 px-2 py-0.5 border rounded text-[11px] md:text-xs font-bold capitalize shadow-xs transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer leading-none ${style}`}
          >
            {part}
          </button>
        );
      }
      return part;
    });
  };

  // Penyortiran Bahan (tanpa memutasi array sumber!)
  const sortedDetectedIngredients = useMemo(() => {
    const orderMap: Record<string, number> = { TOXIC: 1, HARSH: 2, BUFFER: 3, BASIC: 4 };
    return [...result.engineResult.detectedIngredients].sort((a, b) => {
      if (a.type === "TOXIC" && b.type !== "TOXIC") return -1;
      if (a.type !== "TOXIC" && b.type === "TOXIC") return 1;
      if (a.isKeyActive && !b.isKeyActive) return -1;
      if (!a.isKeyActive && b.isKeyActive) return 1;
      return (orderMap[a.type] || 99) - (orderMap[b.type] || 99);
    });
  }, [result.engineResult.detectedIngredients]);

  const hasProfileHighlights = useMemo(
    () => sortedDetectedIngredients.some((i) => Boolean(i.profileHighlight)),
    [sortedDetectedIngredients]
  );

  // V6.2: Eksklusif (0% duplikasi antar kolom) & berbasis profil kulit + 30 jurnal
  const riskIngredients = useMemo(() => {
    if (hasProfileHighlights) {
      return sortedDetectedIngredients
        .filter((i) => i.profileHighlight?.role === "ATTENTION")
        .sort(
          (a, b) =>
            (b.profileHighlight?.priorityScore ?? 0) -
            (a.profileHighlight?.priorityScore ?? 0)
        );
    }
    return sortedDetectedIngredients.filter(
      (i) => i.type === "TOXIC" || i.type === "HARSH"
    );
  }, [hasProfileHighlights, sortedDetectedIngredients]);

  const goodIngredients = useMemo(() => {
    if (hasProfileHighlights) {
      return sortedDetectedIngredients
        .filter((i) => i.profileHighlight?.role === "BENEFICIAL")
        .sort(
          (a, b) =>
            (b.profileHighlight?.priorityScore ?? 0) -
            (a.profileHighlight?.priorityScore ?? 0)
        );
    }
    // Fallback riwayat lama tetap eksklusif agar tidak terjadi duplikasi
    return sortedDetectedIngredients.filter(
      (i) =>
        (i.isKeyActive || i.type === "BUFFER") &&
        i.type !== "TOXIC" &&
        i.type !== "HARSH"
    );
  }, [hasProfileHighlights, sortedDetectedIngredients]);

  const comedoIngredients = useMemo(
    () => result.engineResult.detectedIngredients.filter((i) => i.comedogenicRating >= 1),
    [result.engineResult.detectedIngredients]
  );
  const belowOnePercentIngredients = useMemo(
    () => sortedDetectedIngredients.filter((i) => i.inciZone === "BELOW_1_PERCENT"),
    [sortedDetectedIngredients]
  );

  const visibleRiskIngredients = showAllRiskIngredients
    ? riskIngredients
    : riskIngredients.slice(0, 3);
  const visibleGoodIngredients = showAllGoodIngredients
    ? goodIngredients
    : goodIngredients.slice(0, 3);

  // Filter daftar bahan pada seksi P5
  const filteredDetectedPills = useMemo(() => {
    switch (ingredientFilter) {
      case "RISK":
        return hasProfileHighlights
          ? sortedDetectedIngredients.filter(
              (i) => i.profileHighlight?.role === "ATTENTION"
            )
          : sortedDetectedIngredients.filter(
              (i) => i.type === "TOXIC" || i.type === "HARSH"
            );
      case "KEY_ACTIVE":
        return sortedDetectedIngredients.filter((i) => i.isKeyActive);
      case "BUFFER":
        return sortedDetectedIngredients.filter((i) => i.type === "BUFFER");
      case "COMEDO":
        return sortedDetectedIngredients.filter((i) => i.comedogenicRating >= 1);
      case "BELOW_1":
        return sortedDetectedIngredients.filter((i) => i.inciZone === "BELOW_1_PERCENT");
      case "UNKNOWN":
        return [];
      default:
        return sortedDetectedIngredients;
    }
  }, [hasProfileHighlights, ingredientFilter, sortedDetectedIngredients]);

  const hasFormulationFocus = Boolean(
    result.engineResult.primaryProductFocus ||
      (result.engineResult.secondaryProductFocuses &&
        result.engineResult.secondaryProductFocuses.length > 0)
  );
  const hasHighlights = riskIngredients.length > 0 || goodIngredients.length > 0;
  // Tampilkan 2 kolom berdampingan jika ada bahan risiko (kolom kanan tampilkan kartu info jujur bila kosong)
  const useTwoColumnHighlights = riskIngredients.length > 0;
  const totalIngredientsCount =
    sortedDetectedIngredients.length + result.engineResult.unknownIngredients.length;

  return (
    <div className="space-y-3 sm:space-y-5">
      <CitationDetailModal
        citation={activeCitation}
        onClose={() => setActiveCitation(null)}
      />

      {/* POP-UP MODAL UNTUK DETAIL BAHAN TERDETEKSI */}
      {activeIngredient && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm"
          onClick={closeModal}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-white dark:bg-slate-900 rounded-[2rem] p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 modal-bottom-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h4 className="font-black text-lg text-slate-900 dark:text-slate-100 capitalize">
                  {activeIngredient.name}
                </h4>
                {activeIngredient.aliases && (
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1 leading-tight max-w-[200px] break-words">
                    Sinonim:{" "}
                    {activeIngredient.aliases
                      .split(/[,;]/)
                      .map((a) => a.trim())
                      .join(", ")}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-md border border-slate-200 dark:border-slate-700 inline-block">
                    {activeIngredient.functionalCategory.replace(/_/g, " ")}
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
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800">
                      <AppIcon name="bolt" size={11} /> Aktif Dosis Rendah (&lt;1%)
                    </span>
                  )}
                  {activeIngredient.isOnePercentMarker && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                      <AppIcon name="ruler" size={11} /> Penanda ≤1%
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="w-8 h-8 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              {activeIngredient.benefits || "Penjelasan belum tersedia untuk bahan ini."}
            </p>

            {/* Rincian Evaluasi Profil & Sitasi Jurnal (hanya muncul di modal agar kartu utama tetap minimalis) */}
            {activeIngredient.profileHighlight &&
              (activeIngredient.profileHighlight.reasons.length > 0 ||
                activeIngredient.profileHighlight.neutralizedByAi) && (
                <div
                  className={`mb-4 p-3 rounded-xl border text-xs space-y-1.5 ${
                    activeIngredient.profileHighlight.role === "ATTENTION"
                      ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200"
                      : "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider opacity-80">
                      {activeIngredient.profileHighlight.role === "ATTENTION"
                        ? "Catatan Profil Kulitmu"
                        : "Manfaat untuk Profilmu"}
                    </span>
                    {activeIngredient.profileHighlight.matchesUserFocus && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200">
                        <AppIcon name="target" size={10} /> Fokusmu
                      </span>
                    )}
                  </div>
                  <ul className="space-y-1 list-disc pl-4 font-semibold leading-snug">
                    {activeIngredient.profileHighlight.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                  {activeIngredient.profileHighlight.neutralizedByAi && (
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 pt-0.5">
                      ✓ {activeIngredient.profileHighlight.neutralizedByAi}
                    </p>
                  )}
                  {activeIngredient.profileHighlight.referenceCodes.length > 0 && (
                    <div className="pt-1">
                      <CitationBadgeList
                        codes={activeIngredient.profileHighlight.referenceCodes}
                        citationMap={citationMap}
                        onSelectCitation={(c) => {
                          closeModal();
                          setActiveCitation(c);
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

            <div className="mb-5 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-700">
              <label
                htmlFor="reportReason"
                className="block text-[10px] font-bold text-slate-900 dark:text-slate-200 uppercase tracking-widest mb-2"
              >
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
              type="button"
              onClick={() => handleReportMismatch(activeIngredient.name)}
              disabled={isReporting || !reportReason.trim()}
              className="w-full py-3 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 text-xs font-bold rounded-xl border border-rose-200 dark:border-rose-800 transition-colors flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isReporting ? "Mengirim Laporan..." : (
                <>
                  <span>Laporkan Ketidaksesuaian Data</span>
                  <AppIcon name="flagRed" size={14} />
                </>
              )}
            </button>
          </motion.div>
        </div>
      )}

      {/* MODAL PENJELASAN ILMIAH MITIGASI */}
      <AnimatePresence>
        {activeMitigationDetail && (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setActiveMitigationDetail(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-slate-900 max-w-md w-full rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 modal-bottom-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
                <h4 className="font-black text-sm text-indigo-700 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-2">
                  <AppIcon name="shield" size={16} /> Detail Netralisasi Risiko
                </h4>
                <button
                  type="button"
                  onClick={() => setActiveMitigationDetail(null)}
                  className="w-8 h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-full transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                    Potensi Risiko
                  </span>
                  <p className="text-xs font-black text-rose-600 dark:text-rose-400 mt-1 uppercase tracking-wide">
                    Bahan: {activeMitigationDetail.trigger} (
                    {activeMitigationDetail.type.replace("_", " ")})
                  </p>
                </div>

                {activeMitigationDetail.neutralizers &&
                  activeMitigationDetail.neutralizers.length > 0 && (
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                        Bahan Penetral / Buffer
                      </span>
                      <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1 uppercase tracking-wide">
                        {activeMitigationDetail.neutralizers.join(", ")}
                      </p>
                    </div>
                  )}

                <div>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                    Penjelasan Mekanisme Kerja
                  </span>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed mt-1.5 bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    {activeMitigationDetail.reasoning ||
                      "Tidak ada penjelasan terperinci tersedia."}
                  </p>
                </div>

                {activeMitigationDetail.scientificBasis && (
                  <div className="bg-indigo-50/40 dark:bg-indigo-950/30 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-900/40">
                    <span className="text-[9px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block mb-1">
                      Referensi &amp; Dasar Ilmiah
                    </span>
                    <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 leading-relaxed italic">
                      {activeMitigationDetail.scientificBasis}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveMitigationDetail(null)}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-2xl transition-colors"
              >
                Tutup
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* P2A. PROFIL FORMULASI PRODUK (COLLAPSIBLE)                         */}
      {/* ================================================================= */}
      {hasFormulationFocus && (
        <CollapsibleSection
          id="section-formulation"
          title="Profil Formulasi Produk"
          subtitle="Target utama dan manfaat sekunder berdasarkan bahan aktif yang terdeteksi"
          icon={<AppIcon name="target" size={20} />}
          isOpen={sections.formulation}
          onToggle={() => handleToggleSection("formulation")}
          tone="neutral"
          badges={
            <>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Utama: {result.engineResult.primaryProductFocus || "Basic Care"}
              </span>
              {result.engineResult.secondaryProductFocuses &&
                result.engineResult.secondaryProductFocuses.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    +{result.engineResult.secondaryProductFocuses.length} Manfaat Sekunder
                  </span>
                )}
            </>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-col md:flex-row gap-5 items-stretch">
              <div className="flex-1 bg-slate-50 dark:bg-slate-800/70 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center relative overflow-hidden">
                <div className="absolute top-0 left-0 w-28 h-28 bg-emerald-200 dark:bg-emerald-800 rounded-full blur-3xl -ml-10 -mt-10 opacity-45"></div>
                <AppIcon name="target" size={28} className="mb-2 relative z-10" />
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-1 relative z-10">
                  Target Utama Formulasi
                </span>
                <span className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-100 relative z-10 mb-3">
                  {result.engineResult.primaryProductFocus || "Tidak Spesifik (Basic Care)"}
                </span>

                {result.engineResult.primaryProductFocus && (
                  <div className="w-full relative z-10 border-t border-slate-200/60 dark:border-slate-700/60 pt-3">
                    <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block mb-2">
                      Bahan Pendukung Aktif
                    </span>
                    <div className="flex flex-wrap gap-1.5 justify-center">
                      {(
                        result.engineResult.focusIngredientsMap?.[
                          result.engineResult.primaryProductFocus
                        ] || []
                      ).map((name, iIdx) => {
                        const details = result.engineResult.detectedIngredients.find(
                          (i) => i.name.toLowerCase() === name.toLowerCase()
                        );
                        const isKey = details?.isKeyActive;
                        return (
                          <span
                            key={iIdx}
                            className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1 transition-all ${
                              isKey
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shadow-xs"
                                : "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600"
                            }`}
                          >
                            {isKey && <AppIcon name="sparkles" size={11} />}
                            <span className="capitalize">{name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {result.engineResult.secondaryProductFocuses &&
                result.engineResult.secondaryProductFocuses.length > 0 && (
                  <div className="flex-1 bg-slate-50 dark:bg-slate-800/70 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 relative overflow-hidden flex flex-col">
                    <div className="absolute bottom-0 right-0 w-28 h-28 bg-blue-200 dark:bg-blue-800 rounded-full blur-3xl -mr-10 -mb-10 opacity-45"></div>
                    <div className="flex items-center gap-2 mb-3.5 relative z-10">
                      <AppIcon name="gift" size={18} />
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                        Manfaat Tambahan (Sekunder)
                      </span>
                    </div>

                    <div className="space-y-2.5 relative z-10 w-full flex-1">
                      {result.engineResult.secondaryProductFocuses.map((focus, idx) => (
                        <div
                          key={idx}
                          className="bg-white dark:bg-slate-900/80 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs flex flex-col items-start"
                        >
                          <span className="bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-black px-2 py-0.5 rounded-md border border-blue-100 dark:border-blue-900/50">
                            {focus}
                          </span>
                          <div className="mt-2 flex flex-wrap gap-1 w-full">
                            {(result.engineResult.focusIngredientsMap?.[focus] || []).map(
                              (name, iIdx) => {
                                const details =
                                  result.engineResult.detectedIngredients.find(
                                    (i) => i.name.toLowerCase() === name.toLowerCase()
                                  );
                                const isKey = details?.isKeyActive;
                                return (
                                  <span
                                    key={iIdx}
                                    className={`text-[9px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-0.5 transition-all ${
                                      isKey
                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shadow-xs"
                                        : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-300 border-slate-100 dark:border-slate-700"
                                    }`}
                                  >
                                    {isKey && <AppIcon name="sparkles" size={11} />}
                                    <span className="capitalize">{name}</span>
                                  </span>
                                );
                              }
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {result.aiHybridData?.formulationFocus?.reasoning && (
              <div className="p-4 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-2xl border border-indigo-100 dark:border-indigo-800/50">
                <h4 className="text-xs font-black text-indigo-800 dark:text-indigo-300 mb-1.5 flex items-center gap-1.5 uppercase tracking-wider">
                  <AppIcon name="target" size={14} /> Kecocokan Fokus (Evaluasi AI)
                </h4>
                <p className="text-xs font-medium text-indigo-900 dark:text-indigo-200 leading-relaxed">
                  {result.aiHybridData.formulationFocus.reasoning}
                </p>
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* ================================================================= */}
      {/* P2B. INSIGHT KLINIS & REGULASI PENDUKUNG (UV, ALERGEN, BPOM INFO)  */}
      {/* ================================================================= */}
      <ClinicalInsightsGrid
        citations={result.engineResult.citations}
        regulatoryAlerts={result.engineResult.regulatoryAlerts}
        uvFilterSummary={result.engineResult.uvFilterSummary}
        allergenSummary={result.engineResult.allergenSummary}
        onSelectCitation={setActiveCitation}
        isOpen={sections.clinicalInsights}
        onToggle={() => handleToggleSection("clinicalInsights")}
      />

      {/* ================================================================= */}
      {/* P3. SOROTAN BAHAN 2-KOLOM SEJAJAR (PRIORITAS KLINIS: RISIKO KIRI)  */}
      {/* ================================================================= */}
      {hasHighlights && (
        <CollapsibleSection
          id="section-highlights"
          title="Sorotan Bahan Kunci & Risiko"
          subtitle="Perbandingan berdampingan antara bahan yang perlu diwaspadai (prioritas) dan bahan unggulan/penenang"
          icon={<AppIcon name="scale" size={20} />}
          isOpen={sections.highlights}
          onToggle={() => handleToggleSection("highlights")}
          tone="neutral"
          badges={
            <>
              {riskIngredients.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AppIcon name="warning" size={12} /> {riskIngredients.length} Perlu Perhatian
                </span>
              )}
              {goodIngredients.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <AppIcon name="seedling" size={12} /> {goodIngredients.length} Unggulan &amp; Penenang
                </span>
              )}
            </>
          }
        >
          <div
            className={`grid grid-cols-1 ${
              useTwoColumnHighlights ? "lg:grid-cols-2" : ""
            } gap-5 items-start`}
          >
            {/* KIRI (PRIORITAS KLINIS 1): BAHAN PERLU PERHATIAN */}
            {riskIngredients.length > 0 && (
              <div className="bg-rose-50/55 dark:bg-rose-950/20 p-4 sm:p-5 rounded-2xl border border-rose-200 dark:border-rose-800/60">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <h4 className="text-sm sm:text-base font-black text-rose-800 dark:text-rose-300 flex items-center gap-2">
                    <AppIcon name="warning" size={17} /> Bahan Perlu Perhatian
                  </h4>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-200">
                    {riskIngredients.length} Bahan
                  </span>
                </div>
                <p className="text-xs text-rose-700/75 dark:text-rose-300/75 mb-4 font-medium">
                  Bahan berisiko, alergen, atau aktif kuat yang disesuaikan dengan profil kulitmu. Klik kartu untuk rincian.
                </p>
                <div className="grid grid-cols-1 gap-3">
                  {visibleRiskIngredients.map((ing, idx) => (
                    <IngredientCard
                      key={`risk-${ing.name}-${idx}`}
                      ing={ing}
                      citationMap={citationMap}
                      onSelectCitation={setActiveCitation}
                      onClick={() => setActiveIngredient(ing)}
                    />
                  ))}
                </div>
                {riskIngredients.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRiskIngredients((v) => !v)}
                    className="w-full mt-4 py-2.5 bg-white/80 dark:bg-rose-900/30 hover:bg-white dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-xl border border-rose-200 dark:border-rose-700 transition-colors shadow-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {showAllRiskIngredients
                        ? "Sembunyikan Bahan"
                        : `Tampilkan +${riskIngredients.length - 3} Bahan Lainnya`}
                    </span>
                    {showAllRiskIngredients ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            )}

            {/* KANAN: BAHAN UNGGULAN & PENENANG (ATAU INFO JUJUR BILA KOSONG) */}
            {(goodIngredients.length > 0 || riskIngredients.length > 0) && (
              <div className="bg-emerald-50/45 dark:bg-emerald-950/20 p-4 sm:p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <h4 className="text-sm sm:text-base font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <AppIcon name="seedling" size={17} /> Bahan Unggulan &amp; Penenang
                  </h4>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-200">
                    {goodIngredients.length} Bahan
                  </span>
                </div>
                <p className="text-xs text-emerald-700/75 dark:text-emerald-300/75 mb-4 font-medium">
                  Aktif lembut, penyangga barrier (buffer), filter UV modern/mineral, &amp; surfaktan syndet ramah kulit.
                </p>
                {goodIngredients.length > 0 ? (
                  <>
                    <div
                      className={`grid grid-cols-1 ${
                        !useTwoColumnHighlights ? "md:grid-cols-2" : ""
                      } gap-3`}
                    >
                      {visibleGoodIngredients.map((ing, idx) => (
                        <IngredientCard
                          key={`good-${ing.name}-${idx}`}
                          ing={ing}
                          citationMap={citationMap}
                          onSelectCitation={setActiveCitation}
                          onClick={() => setActiveIngredient(ing)}
                        />
                      ))}
                    </div>
                    {goodIngredients.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllGoodIngredients((v) => !v)}
                        className="w-full mt-4 py-2.5 bg-white/80 dark:bg-emerald-900/30 hover:bg-white dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-700 transition-colors shadow-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <span>
                          {showAllGoodIngredients
                            ? "Sembunyikan Bahan"
                            : `Tampilkan +${goodIngredients.length - 3} Bahan Lainnya`}
                        </span>
                        {showAllGoodIngredients ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="p-4 rounded-xl bg-white/75 dark:bg-slate-900/50 border border-dashed border-emerald-200 dark:border-emerald-800/70 text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <p>
                      Tidak ada bahan penenang (buffer) atau aktif lembut non-iritatif yang terdeteksi di formulasi ini. Pertimbangkan melapisi pelembap <span className="font-bold">soothing / barrier</span> setelah pemakaian.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* ================================================================= */}
      {/* P4. RANGKUMAN ANALISIS AI-HYBRID (DI BAWAH SOROTAN ALA FIGMA)      */}
      {/* ================================================================= */}
      {result.aiHybridData && (
        <CollapsibleSection
          id="ai-hybrid-dashboard"
          title="Rangkuman Analisis AI-Hybrid"
          subtitle="Laporan rekomendasi akhir, mitigasi risiko, & evaluasi interaksi bahan"
          icon={<AppIcon name="microscope" size={20} />}
          isOpen={sections.aiHybrid}
          onToggle={() => handleToggleSection("aiHybrid")}
          tone="indigo"
          rightSlot={
            result.aiHybridData.modelUsed ? (
              <span className="hidden md:inline-flex items-center gap-1.5 text-[10px] font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-2.5 py-1 rounded-lg">
                <AppIcon name="robot" size={13} /> AI: {result.aiHybridData.modelUsed.replace("openrouter/", "")}
              </span>
            ) : null
          }
          contentClassName="p-4 sm:p-6 space-y-5 bg-white/45 dark:bg-slate-900/45 backdrop-blur-sm"
        >
          {/* STATUS REKOMENDASI UTAMA */}
          {(() => {
            const STATUS_ORDER = [
              "TIDAK_DIREKOMENDASIKAN",
              "KURANG_DISARANKAN",
              "BOLEH_DICOBA",
              "DIREKOMENDASIKAN",
              "SANGAT_DIREKOMENDASIKAN",
            ];

            const normalizeStatus = (statusStr?: string): string => {
              if (!statusStr) return "";
              return statusStr.trim().toUpperCase().replace(/[-\s]/g, "_");
            };

            const isSensitiveOrBarrierProfile = Boolean(
              result.engineResult.activeProfileSummary?.isSensitive ||
                result.engineResult.activeProfileSummary?.hasBarrierCondition
            );

            const getMaximumAllowedStatus = (
              matchScore: number,
              safetyScore: number
            ): string => {
              if (matchScore >= 90 && safetyScore >= 90) {
                return isSensitiveOrBarrierProfile
                  ? "BOLEH_DICOBA"
                  : "SANGAT_DIREKOMENDASIKAN";
              }
              if (matchScore >= 85 && safetyScore >= 85) {
                return isSensitiveOrBarrierProfile ? "BOLEH_DICOBA" : "DIREKOMENDASIKAN";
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
              if (aiIndex > maxIndex) return maxAllowedStatus;
              return rawAiStatus;
            };

            const engineMax = getMaximumAllowedStatus(
              result.engineResult.matchScore,
              result.engineResult.safetyScore
            );
            const rawAi = normalizeStatus(
              result.aiHybridData?.overallSummary?.recommendationStatus
            );
            const status = rawAi ? clampStatus(rawAi, engineMax) : engineMax;

            let title = "";
            let desc = "";
            let style = "";
            let statusIcon: AppIconName = "prohibited";

            if (status === "SANGAT_DIREKOMENDASIKAN") {
              title = "Sangat Direkomendasikan";
              desc =
                "Formulasi ideal untuk kulit Anda. Bebas dari penalti aktif yang tidak termitigasi.";
              style =
                "from-emerald-500/10 to-teal-600/5 border-emerald-200 dark:border-teal-900/40 text-emerald-800 dark:text-emerald-300";
              statusIcon = "sparkles";
            } else if (status === "DIREKOMENDASIKAN") {
              title = "Cocok";
              desc =
                "Formulasi kompatibel dengan jenis kulit Anda secara umum. Hanya ada penalti minor yang tidak membahayakan.";
              style =
                "from-blue-500/10 to-indigo-600/5 border-blue-200 dark:border-indigo-900/30 text-blue-800 dark:text-blue-300";
              statusIcon = "check";
            } else if (status === "BOLEH_DICOBA") {
              title = "Perlu Patch Test / Boleh Dicoba";
              desc =
                "Formulasi memiliki bahan aktif kuat atau kulit Anda sensitif. Dianjurkan melakukan tes usap terlebih dahulu.";
              style =
                "from-amber-500/10 to-orange-600/5 border-amber-200 dark:border-orange-950/30 text-amber-800 dark:text-amber-300";
              statusIcon = "warning";
            } else if (status === "KURANG_DISARANKAN") {
              title = "Kurang Disarankan";
              desc =
                "Mengandung bahan blacklist tipe kulit di konsentrasi rendah, atau iritan tinggi yang berisiko memicu breakout.";
              style =
                "from-orange-500/10 to-red-600/5 border-orange-200 dark:border-red-950/30 text-orange-800 dark:text-orange-300";
              statusIcon = "crossMark";
            } else {
              title = "Sangat Tidak Disarankan";
              desc =
                "Mengandung bahan berbahaya (TOXIC) atau pelanggaran keras blacklist tipe kulit. Berisiko merusak skin barrier.";
              style =
                "from-rose-500/10 to-red-600/5 border-rose-200 dark:border-red-900/30 text-rose-800 dark:text-rose-300";
              statusIcon = "prohibited";
            }

            const suitabilityDesc =
              result.aiHybridData?.overallSummary?.suitabilitySummary || desc;

            return (
              <div
                className={`w-full bg-gradient-to-br ${style} border p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between shadow-xs`}
              >
                <div className="absolute right-3 bottom-0 opacity-[0.07] select-none pointer-events-none translate-y-1/4">
                  <AppIcon name={statusIcon} size={96} />
                </div>
                <div className="relative z-10">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black/5 dark:bg-white/10 px-2.5 py-1 rounded-lg opacity-85">
                    Kesimpulan Kecocokan dengan Profil Kulit Anda
                  </span>
                  <h4 className="text-lg sm:text-xl font-black mt-3 flex items-center gap-2">
                    <AppIcon name={statusIcon} size={22} /> {title}
                  </h4>
                </div>
                <p className="text-xs sm:text-sm font-semibold opacity-95 leading-relaxed mt-3 relative z-10 max-w-[95%]">
                  {suitabilityDesc}
                </p>
              </div>
            );
          })()}

          {/* REKOMENDASI AKHIR CARD (INTERAKTIF DENGAN BAHAN DILINK) */}
          {result.aiHybridData.rekomendasiAkhir && (
            <div className="bg-white/85 dark:bg-slate-900/85 border border-indigo-100/60 dark:border-indigo-900/30 p-5 sm:p-6 rounded-2xl shadow-xs">
              <h5 className="text-xs sm:text-sm font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-wide mb-3 flex items-center gap-2">
                <AppIcon name="memo" size={16} /> Laporan Rekomendasi Akhir
              </h5>
              <div className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 leading-relaxed">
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

          {/* SUB-ACCORDION: PENYELAMATAN & NETRALISASI RISIKO BAHAN */}
          {result.aiHybridData.adjustmentsSummary &&
            result.aiHybridData.adjustmentsSummary.length > 0 && (
              <div className="bg-white/70 dark:bg-slate-900/65 rounded-2xl border border-indigo-100/60 dark:border-indigo-900/30 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMitigationSub((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors"
                >
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <AppIcon name="shield" size={15} /> Penyelamatan &amp; Netralisasi Risiko (
                    {result.aiHybridData.adjustmentsSummary.length})
                  </span>
                  <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                    <span>{showMitigationSub ? "Tutup" : "Buka"}</span>
                    {showMitigationSub ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {showMitigationSub && (
                  <div className="px-5 pb-5 pt-2 border-t border-indigo-100/50 dark:border-indigo-900/20">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-3.5 font-medium leading-relaxed">
                      Potensi efek negatif bahan berikut berhasil dimitigasi atau dinetralkan oleh bahan penyeimbang (buffer/soothing) atau karakteristik jenis produk:
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {result.aiHybridData.adjustmentsSummary.map((adj, idx) => (
                        <div
                          key={idx}
                          className="bg-white/90 dark:bg-slate-800/80 p-4 rounded-xl border border-slate-100 dark:border-slate-700 shadow-xs flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-md">
                                +{adj.restored} Poin Pulih
                              </span>
                              <span className="text-[9px] font-black text-indigo-500/80 dark:text-indigo-400/85 uppercase tracking-wider">
                                {adj.type.replace("_", " ")}
                              </span>
                            </div>
                            <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              Risiko Pemicu:{" "}
                              <span className="text-rose-600 dark:text-rose-400 font-extrabold">
                                {adj.trigger}
                              </span>
                            </h5>
                            {adj.neutralizers && adj.neutralizers.length > 0 && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1 leading-relaxed">
                                Dinetralkan oleh:{" "}
                                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">
                                  {adj.neutralizers.join(", ")}
                                </span>
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => setActiveMitigationDetail(adj)}
                              className="mt-3 w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 text-[10px] font-black uppercase tracking-wider rounded-xl transition-colors border border-indigo-200/60 dark:border-indigo-800/50 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                            >
                              <AppIcon name="search" size={13} /> Lihat Penjelasan Ilmiah
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

          {/* SUB-ACCORDION: SINERGI & PERINGATAN BAHAN */}
          <div className="bg-white/70 dark:bg-slate-900/65 rounded-2xl border border-indigo-100/60 dark:border-indigo-900/30 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSynergySub((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors"
            >
              <span className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <span className="inline-flex items-center gap-0.5">
                  <AppIcon name="link" size={14} />
                  <AppIcon name="bolt" size={14} />
                </span>{" "}
                Sinergi &amp; Interaksi Bahan (
                {(result.aiHybridData.synergyAnalysis?.length || 0) +
                  (result.aiHybridData.warningsAndAdvice?.clashes?.length || 0)}
                )
              </span>
              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                <span>{showSynergySub ? "Tutup" : "Buka"}</span>
                {showSynergySub ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {showSynergySub && (
              <div className="px-5 pb-5 pt-3 border-t border-indigo-100/50 dark:border-indigo-900/20 grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Sinergi */}
                {result.aiHybridData.synergyAnalysis &&
                  result.aiHybridData.synergyAnalysis.length > 0 && (
                    <div className="space-y-2.5">
                      <h5 className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                        Sinergi Positif
                      </h5>
                      {result.aiHybridData.synergyAnalysis.map((syn, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 text-xs bg-white/90 dark:bg-slate-800/80 p-3.5 rounded-xl border border-slate-100 dark:border-slate-700 shadow-xs"
                        >
                          <AppIcon name="check" size={14} className="mt-0.5" />
                          <div>
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {syn.pair}
                            </span>
                            <p className="text-slate-600 dark:text-slate-400 text-[11px] font-medium mt-0.5 leading-relaxed">
                              {syn.effect}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Peringatan (Clashes) */}
                {result.aiHybridData.warningsAndAdvice?.clashes &&
                  result.aiHybridData.warningsAndAdvice.clashes.length > 0 && (
                    <div className="space-y-2.5">
                      <h5 className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-widest">
                        Interaksi Perlu Perhatian
                      </h5>
                      {result.aiHybridData.warningsAndAdvice.clashes.map((clash, idx) => (
                        <div
                          key={idx}
                          className="bg-white/90 dark:bg-slate-800/80 p-3.5 rounded-xl border border-slate-100 dark:border-slate-700 shadow-xs"
                        >
                          <div className="flex items-center gap-2 mb-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                                clash.severity === "HIGH"
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                                  : clash.severity === "MEDIUM"
                                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                                    : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  clash.severity === "HIGH"
                                    ? "bg-rose-500"
                                    : clash.severity === "MEDIUM"
                                      ? "bg-amber-500"
                                      : "bg-blue-500"
                                }`}
                              />
                              {clash.severity === "HIGH"
                                ? "Tinggi"
                                : clash.severity === "MEDIUM"
                                  ? "Sedang"
                                  : "Rendah"}
                            </span>
                            <span className="font-bold text-xs text-slate-800 dark:text-slate-200">
                              {clash.pair}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium mb-1.5 leading-relaxed">
                            {clash.risk}
                          </p>
                          <p className="text-[11px] text-indigo-700 dark:text-indigo-400 font-semibold bg-indigo-50/50 dark:bg-indigo-950/20 p-2.5 rounded-lg leading-relaxed flex items-start gap-1.5">
                            <AppIcon name="bulb" size={14} className="mt-0.5" />
                            <span>Saran Penggunaan: {clash.contextualAdvice}</span>
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                {!result.aiHybridData.synergyAnalysis?.length &&
                  !result.aiHybridData.warningsAndAdvice?.clashes?.length && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic lg:col-span-2">
                      Tidak ada sinergi spesifik atau peringatan interaksi bahan yang perlu dikhawatirkan.
                    </p>
                  )}
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* ================================================================= */}
      {/* P5. DAFTAR LENGKAP BAHAN TERDETEKSI & PETA INCI (COLLAPSED DEFAULT)*/}
      {/* ================================================================= */}
      {totalIngredientsCount > 0 && (
        <CollapsibleSection
          id="section-detected-ingredients"
          title="Bahan Terdeteksi Sistem & Peta Zona INCI"
          subtitle="Klik nama bahan untuk melihat manfaat, sinonim, posisi konsentrasi, atau laporkan ketidaksesuaian"
          icon={<AppIcon name="clipboard" size={20} />}
          isOpen={sections.detectedIngredients}
          onToggle={() => handleToggleSection("detectedIngredients")}
          tone="slate"
          badges={
            <>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                Total: {totalIngredientsCount} Bahan
              </span>
              {result.engineResult.inciPositionSummary?.onePercentLineIndex && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  <AppIcon name="ruler" size={12} /> Garis 1% mulai #{result.engineResult.inciPositionSummary.onePercentLineIndex}
                </span>
              )}
              {comedoIngredients.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                  <AppIcon name="lotion" size={12} /> {comedoIngredients.length} Komedogenik
                </span>
              )}
              {result.engineResult.unknownIngredients.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <AppIcon name="question" size={12} /> {result.engineResult.unknownIngredients.length} Bahan Asing
                </span>
              )}
            </>
          }
        >
          {/* Ringkasan Posisi INCI & Garis Batas 1% (V6.1) */}
          {result.engineResult.inciPositionSummary && (
            <div className="mb-4 p-3 rounded-xl bg-white/85 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center gap-2 text-[11px]">
              {result.engineResult.inciPositionSummary.onePercentLineIndex ? (
                <span className="font-bold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                  <AppIcon name="ruler" size={14} />
                  <span>
                    Garis Batas 1% terdeteksi mulai #
                    {result.engineResult.inciPositionSummary.onePercentLineIndex} (
                    {result.engineResult.inciPositionSummary.onePercentMarkerName})
                  </span>
                </span>
              ) : (
                <span className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <AppIcon name="chart" size={14} />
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

          {/* FILTER PILL CEPAT (ADVICE #2) */}
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {(
              [
                {
                  key: "ALL" as IngredientFilterKey,
                  label: "Semua",
                  icon: undefined as AppIconName | undefined,
                  count: sortedDetectedIngredients.length,
                },
                {
                  key: "RISK" as IngredientFilterKey,
                  label: "Risiko",
                  icon: "warning" as AppIconName,
                  count: riskIngredients.length,
                },
                {
                  key: "KEY_ACTIVE" as IngredientFilterKey,
                  label: "Bintang",
                  icon: "sparkles" as AppIconName,
                  count: sortedDetectedIngredients.filter((i) => i.isKeyActive).length,
                },
                {
                  key: "BUFFER" as IngredientFilterKey,
                  label: "Penenang",
                  icon: "droplet" as AppIconName,
                  count: sortedDetectedIngredients.filter((i) => i.type === "BUFFER").length,
                },
                {
                  key: "COMEDO" as IngredientFilterKey,
                  label: "Komedogenik",
                  icon: "lotion" as AppIconName,
                  count: comedoIngredients.length,
                },
                {
                  key: "BELOW_1" as IngredientFilterKey,
                  label: "≤1%",
                  icon: "ruler" as AppIconName,
                  count: belowOnePercentIngredients.length,
                },
                {
                  key: "UNKNOWN" as IngredientFilterKey,
                  label: "Asing",
                  icon: "question" as AppIconName,
                  count: result.engineResult.unknownIngredients.length,
                },
              ]
            )
              .filter((f) => f.key === "ALL" || f.count > 0)
              .map((f) => {
                const active = ingredientFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setIngredientFilter(f.key)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                      active
                        ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-xs"
                        : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                    }`}
                  >
                    {f.icon && <AppIcon name={f.icon} size={13} />}
                    <span>{f.label}</span>
                    <span className="opacity-70 text-[10px]">({f.count})</span>
                  </button>
                );
              })}
          </div>

          {/* DAFTAR PILLS BAHAN */}
          {ingredientFilter === "UNKNOWN" ? (
            <div className="flex flex-wrap gap-2">
              {result.engineResult.unknownIngredients.map((ing, idx) => (
                <span
                  key={idx}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold lowercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-dashed border-slate-300 dark:border-slate-600"
                >
                  {ing}
                </span>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filteredDetectedPills.map((ing, idx) => {
                let style =
                  "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 dark:hover:border-slate-600";
                if (ing.isKeyActive)
                  style =
                    "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/50";
                if (ing.type === "TOXIC")
                  style =
                    "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 dark:hover:bg-rose-900/50";
                if (ing.type === "HARSH")
                  style =
                    "bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800 dark:hover:bg-orange-900/50";
                if (ing.type === "BUFFER")
                  style =
                    "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/50";

                return (
                  <button
                    key={`${ing.name}-${idx}`}
                    type="button"
                    onClick={() => setActiveIngredient(ing)}
                    className={`px-2.5 py-1.5 border rounded-lg text-xs font-bold capitalize shadow-xs transition-all hover:-translate-y-0.5 active:scale-95 flex items-center gap-1.5 ${style}`}
                  >
                    {ing.positionIndex && (
                      <span className="text-[9px] font-black opacity-60">
                        #{ing.positionIndex}
                      </span>
                    )}
                    <span>{ing.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Legenda Keterangan Warna */}
          <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-3.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400"></span> Bintang Utama
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-400"></span> Berbahaya
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-orange-400"></span> Keras / Aktif
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-400"></span> Penenang
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-500"></span>{" "}
              Standar
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 border-dashed"></span>{" "}
              Tidak Dikenali
            </div>
          </div>

          {/* DROPDOWN BAHAN KOMEDOGENIK */}
          {(() => {
            const comedoLabels: Record<number, string> = {
              1: "Sangat Rendah — Hampir tidak menyumbat",
              2: "Rendah — Masih aman untuk sebagian orang",
              3: "Sedang — Bisa menyumbat pori",
              4: "Cukup Tinggi — Berpotensi besar menyumbat",
              5: "Sangat Tinggi — Hampir pasti menyumbat pori",
            };
            const getComedoColor = (r: number) => {
              if (r >= 4)
                return "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
              if (r === 3)
                return "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800";
              return "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800";
            };
            if (comedoIngredients.length === 0) return null;
            return (
              <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-4">
                <button
                  type="button"
                  onClick={() => setShowComedogenicIngredients(!showComedogenicIngredients)}
                  className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 border border-violet-300 dark:border-violet-700/70 rounded-xl shadow-xs text-violet-800 dark:text-violet-300 text-xs font-bold hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors w-full sm:w-auto"
                >
                  <AppIcon name="lotion" size={15} />
                  <span>Detail Potensi Komedogenik ({comedoIngredients.length})</span>
                  <span className="ml-auto sm:ml-2 text-violet-500 dark:text-violet-400">
                    {showComedogenicIngredients ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {showComedogenicIngredients && (
                  <div className="mt-3 p-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-violet-200 dark:border-violet-800/60 shadow-xs animate-in slide-in-from-top-2">
                    <p className="text-xs text-violet-900 dark:text-violet-200 font-medium mb-3">
                      Menunjukkan potensi bahan menyumbat pori-pori pada skala 1–5. Arahkan kursor ke ikon info untuk detail.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {[...comedoIngredients]
                        .sort((a, b) => b.comedogenicRating - a.comedogenicRating)
                        .map((ing, idx) => (
                          <div
                            key={idx}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border shadow-xs ${getComedoColor(
                              ing.comedogenicRating
                            )}`}
                          >
                            <span className="text-xs font-bold capitalize">{ing.name}</span>
                            <span className="text-[10px] font-black">
                              {ing.comedogenicRating}/5
                            </span>
                            <div className="group relative flex items-center">
                              <Info className="w-3 h-3 cursor-help opacity-65" />
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2.5 bg-slate-800 dark:bg-slate-950 text-white text-[10px] font-medium rounded-lg shadow-xl border border-slate-700 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-30 leading-relaxed pointer-events-none">
                                {comedoLabels[ing.comedogenicRating] ||
                                  "Data tidak tersedia"}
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

          {/* DROPDOWN BAHAN ASING */}
          {result.engineResult.unknownIngredients.length > 0 && (
            <div className="mt-3.5 border-t border-slate-200 dark:border-slate-700 pt-4">
              <button
                type="button"
                onClick={() => setShowUnknownIngredients(!showUnknownIngredients)}
                className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700/70 rounded-xl shadow-xs text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors w-full sm:w-auto"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                </span>
                <span>
                  Bahan Asing Ditemukan ({result.engineResult.unknownIngredients.length})
                </span>
                <span className="ml-auto sm:ml-2 text-amber-500 dark:text-amber-400">
                  {showUnknownIngredients ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>

              {showUnknownIngredients && (
                <div className="mt-3 p-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-amber-200 dark:border-amber-800/60 shadow-xs animate-in slide-in-from-top-2">
                  <div className="bg-amber-50/60 dark:bg-amber-950/30 p-3.5 rounded-xl text-xs text-amber-900 dark:text-amber-200 font-medium leading-relaxed mb-4 border border-amber-100 dark:border-amber-800/50 flex gap-3 items-start">
                    <AppIcon name="warning" size={20} className="mt-0.5" />
                    <div>
                      <p className="font-bold mb-0.5 text-amber-800 dark:text-amber-300">
                        Telah Dilaporkan Secara Otomatis
                      </p>
                      <p>
                        Bahan asing ini telah direkam dan dikirim otomatis ke Pusat Tinjauan untuk diverifikasi dan ditambahkan ke Kamus Induk.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-widest mr-1">
                      Daftar Bahan Asing:
                    </span>
                    {result.engineResult.unknownIngredients.map((ing, idx) => (
                      <span
                        key={idx}
                        className="bg-slate-50 dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 lowercase"
                      >
                        {ing}
                      </span>
                    ))}
                  </div>

                  {result.aiHybridData?.aiUnknownAnalysis && (
                    <div className="mt-4 pt-3.5 border-t border-amber-100 dark:border-amber-800/40">
                      <button
                        type="button"
                        onClick={() => setShowAiUnknownAnalysis(!showAiUnknownAnalysis)}
                        className="flex items-center gap-2 px-3.5 py-2 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 rounded-xl text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors w-full sm:w-auto"
                      >
                        <AppIcon name="robot" size={15} />
                        <span>Analisis Bahan Asing (Oleh AI)</span>
                        <span className="ml-auto sm:ml-2">
                          {showAiUnknownAnalysis ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </span>
                      </button>

                      {showAiUnknownAnalysis && (
                        <div className="mt-2.5 p-3.5 bg-indigo-50/50 dark:bg-indigo-950/30 rounded-xl border border-indigo-100 dark:border-indigo-800/50 text-xs text-indigo-900 dark:text-indigo-200 font-medium leading-relaxed">
                          {result.aiHybridData.aiUnknownAnalysis}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </CollapsibleSection>
      )}

      {/* ================================================================= */}
      {/* P6. RUJUKAN ILMIAH (DOI) & TRANSPARANSI INCI (COLLAPSED DEFAULT)   */}
      {/* ================================================================= */}
      <CitationTransparencyPanel
        citations={result.engineResult.citations}
        onSelectCitation={setActiveCitation}
        isOpen={sections.citations}
        onToggle={() => handleToggleSection("citations")}
      />
    </div>
  );
}
