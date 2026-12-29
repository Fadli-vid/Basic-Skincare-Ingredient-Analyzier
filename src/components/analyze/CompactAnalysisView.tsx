// src/components/analyze/CompactAnalysisView.tsx
// Mode Ringkas (Default Mobile-First) — Fokus 100% pada Skor, Verdict, Kelebihan/Kekurangan, & Privilege AI-Hybrid
"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import { buildCompactAnalysisSummary } from "./analysisSummaryHelper";
import {
  OverallRingGauge,
  OverallScoreTooltip,
  getOverallTone,
} from "./OverallScoreVisuals";
import type {
  FullAnalysisResponse,
  UsageTiming,
  UserProfileSummary,
} from "./types";

function getUsageTimingMeta(timing: UsageTiming): {
  icon: AppIconName;
  label: string;
  className: string;
} {
  switch (timing) {
    case "PAGI":
      return {
        icon: "sun",
        label: "Pagi saja",
        className:
          "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70",
      };
    case "MALAM":
      return {
        icon: "moon",
        label: "Malam saja",
        className:
          "bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/70",
      };
    case "HINDARI":
      return {
        icon: "prohibited",
        label: "Tidak disarankan dipakai",
        className:
          "bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      };
    default:
      return {
        icon: "sparkles",
        label: "Pagi & Malam",
        className:
          "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/70",
      };
  }
}

interface CompactAnalysisViewProps {
  result: FullAnalysisResponse;
  productName: string;
  productType?: string;
  userProfile: UserProfileSummary | null;
  onOpenDetailed: (targetElementId?: string) => void;
}

function getScoreTone(score: number, isSafety: boolean) {
  const high = isSafety ? 80 : 75;
  const mid = isSafety ? 60 : 50;
  if (score >= high) {
    return {
      text: "text-emerald-600 dark:text-emerald-400",
      bar: "bg-emerald-500",
      bg: "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/60",
    };
  }
  if (score >= mid) {
    return {
      text: "text-amber-600 dark:text-amber-400",
      bar: "bg-amber-500",
      bg: "bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60",
    };
  }
  return {
    text: "text-rose-600 dark:text-rose-400",
    bar: "bg-rose-500",
    bg: "bg-rose-50/70 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-800/60",
  };
}

export default function CompactAnalysisView({
  result,
  productName,
  userProfile,
  onOpenDetailed,
}: CompactAnalysisViewProps) {
  const [expandAiSummary, setExpandAiSummary] = useState(false);
  const [expandOptionalGuide, setExpandOptionalGuide] = useState(false);

  const summary = useMemo(
    () => buildCompactAnalysisSummary(result, userProfile),
    [result, userProfile]
  );

  const hasBlockingHardGate = summary.criticalAlerts.some(
    (a) => a.severity === "HARD_GATE"
  );
  const isUnsafeToUse =
    result.engineResult.safetyScore < 40 ||
    (hasBlockingHardGate && result.engineResult.safetyScore < 70);
  const matchTone = isUnsafeToUse
    ? {
        text: "text-slate-600 dark:text-slate-300",
        bar: "bg-slate-400 dark:bg-slate-500",
        bg: "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70",
      }
    : getScoreTone(result.engineResult.matchScore, false);
  const safetyTone = getScoreTone(result.engineResult.safetyScore, true);
  const overallTone = getOverallTone(summary.overall.overallScore);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* P0: ALERT DARURAT KRITIS (HANYA MUNCUL JIKA ADA HARD_GATE / SPKK URGENT) */}
      {summary.criticalAlerts.length > 0 && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 p-3 sm:p-4 space-y-2 shadow-xs">
          {summary.criticalAlerts.map((alert) => (
            <div key={alert.id} className="flex items-start gap-2.5">
              <AppIcon
                name={alert.severity === "URGENT" ? "stethoscope" : "alert"}
                size={18}
                className="shrink-0 mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-rose-800 dark:text-rose-200 leading-snug">
                  {alert.title}
                </p>
                <p className="text-[11px] font-medium text-rose-700/90 dark:text-rose-300/90 mt-0.5 leading-relaxed">
                  {alert.summary}
                </p>
              </div>
            </div>
          ))}
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onOpenDetailed("section-scorecard")}
              className="text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Lihat dasar regulasi &amp; rincian klinis
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* KARTU KESIMPULAN UTAMA (MOBILE-FIRST, BERSIH & RINGKAS) */}
      <div
        className={`bg-white dark:bg-slate-900 rounded-2xl sm:rounded-[1.75rem] border ${summary.verdict.accentBorderClass} p-3.5 sm:p-6 shadow-sm space-y-4`}
      >
        {/* HEADER: NAMA PRODUK, VERDICT, & PROFIL UJI 1 BARIS */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0 space-y-1">
            {summary.aiPrivilege && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-gradient-to-r from-indigo-50 to-violet-50 dark:from-indigo-950/60 dark:to-violet-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70">
                  <AppIcon name="robot" size={11} /> AI-Hybrid
                </span>
              </div>
            )}
            <h2 className="text-sm sm:text-lg font-black text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
              {productName.trim() || "Hasil Analisis Produk"}
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              Profil uji: {summary.profileLine}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-black border w-fit shrink-0 shadow-xs ${summary.verdict.badgeClass}`}
          >
            <AppIcon name={summary.verdict.icon} size={14} />
            <span>{summary.verdict.label}</span>
          </span>
        </div>

        {/* HERO SKOR UTAMA (DOMINAN) + 2 SUB-SKOR RAMPING (KEAMANAN & KECOCOKAN) */}
        <div
          className={`rounded-2xl border p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 ${overallTone.surface}`}
        >
          {/* Kiri / Atas: Skor Utama dengan Circular Ring Gauge */}
          <div className="flex items-center gap-3.5 sm:gap-4 shrink-0">
            <OverallRingGauge score={summary.overall.overallScore} size={88} />

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Skor Utama
                </span>
                <OverallScoreTooltip overall={summary.overall} align="left" />
              </div>

              <p className={`text-base sm:text-lg font-black leading-tight ${overallTone.text}`}>
                {summary.overall.overallLabel}
              </p>

              <p className="text-[10px] sm:text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
                {summary.overall.capApplied !== "NONE"
                  ? "Pagar keamanan klinis aktif"
                  : "65% Keamanan · 35% Kecocokan"}
              </p>
            </div>
          </div>

          {/* Kanan / Bawah: 2 Sub-Bar Ramping (Keamanan & Kecocokan) */}
          <div className="flex-1 min-w-0 pt-3 sm:pt-0 border-t sm:border-t-0 sm:border-l border-slate-200/70 dark:border-slate-700/70 sm:pl-6 space-y-3">
            {/* Sub-skor 1: Keamanan (65%) */}
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200">
                    Keamanan
                  </span>
                  <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 truncate">
                    · {result.engineResult.safetyLabel}
                  </span>
                </div>
                <span className={`text-xs sm:text-sm font-black tabular-nums shrink-0 ${safetyTone.text}`}>
                  {result.engineResult.safetyScore}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${safetyTone.bar}`}
                  style={{ width: `${Math.max(4, result.engineResult.safetyScore)}%` }}
                />
              </div>
            </div>

            {/* Sub-skor 2: Kecocokan (35%) */}
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200">
                    Kecocokan
                  </span>
                  <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 truncate">
                    ·{" "}
                    {isUnsafeToUse
                      ? "Fokus sesuai, tidak aman dipakai"
                      : result.engineResult.matchLabel}
                  </span>
                </div>
                <span className={`text-xs sm:text-sm font-black tabular-nums shrink-0 ${matchTone.text}`}>
                  {result.engineResult.matchScore}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${matchTone.bar}`}
                  style={{ width: `${Math.max(4, result.engineResult.matchScore)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* KELEBIHAN & KEKURANGAN (BAHASA AWAM, MAKS 3 POIN PER SISI) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
          {/* Kelebihan / Manfaat */}
          <div className="rounded-2xl bg-emerald-50/45 dark:bg-emerald-950/20 border border-emerald-200/75 dark:border-emerald-800/50 p-3 sm:p-4 space-y-2">
            <h3 className="text-[11px] sm:text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <AppIcon name="check" size={14} /> Kelebihan &amp; Manfaat
            </h3>
            {summary.pros.length > 0 ? (
              <ul className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                {summary.pros.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                Tidak ada manfaat unggulan spesifik yang menonjol untuk fokusmu.
              </p>
            )}
          </div>

          {/* Kekurangan / Perlu Diwaspadai */}
          <div className="rounded-2xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200/75 dark:border-rose-800/50 p-3 sm:p-4 space-y-2">
            <h3 className="text-[11px] sm:text-xs font-black text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
              <AppIcon name="warning" size={14} /> Perlu Diperhatikan
            </h3>
            {summary.cons.length > 0 ? (
              <ul className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                {summary.cons.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />
                Tidak ada catatan risiko berarti untuk profil kulitmu.
              </p>
            )}
          </div>
        </div>

        {/* PRIVILEGE AI-HYBRID (TERINTEGRASI RINGKAS + EXPAND/COLLAPSE OPSIONAL) ATAU SARAN CEPAT */}
        {summary.aiPrivilege ? (() => {
          const aiPriv = summary.aiPrivilege;
          const usagePlan = aiPriv.usagePlan;
          const timingMeta = usagePlan
            ? getUsageTimingMeta(isUnsafeToUse ? "HINDARI" : usagePlan.timing)
            : null;
          const showAvoidChip =
            Boolean(usagePlan) &&
            (isUnsafeToUse || usagePlan?.timing === "HINDARI");
          const hasOptionalGuide = Boolean(
            usagePlan?.shortTip ||
              aiPriv.formulationNotes.length > 0 ||
              aiPriv.alternativeSkinType
          );

          return (
            <div className="rounded-2xl bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/60 dark:from-indigo-950/35 dark:via-slate-900 dark:to-violet-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-indigo-800 dark:text-indigo-300">
                  <AppIcon name="sparkles" size={14} /> Kesimpulan &amp; Saran AI-Hybrid
                </span>
                {aiPriv.neutralizedCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                    {aiPriv.neutralizedCount} risiko dinetralkan (+
                    {aiPriv.restoredPoints} poin)
                  </span>
                )}
              </div>

              {/* MINI-CHIP JADWAL PAKAI (2 CHIP RINGKAS ATAU 1 CHIP HINDARI) */}
              {usagePlan && timingMeta && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {showAvoidChip ? (
                    <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black px-2.5 py-0.5 rounded-full bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                      <AppIcon name="prohibited" size={11} />
                      <span>Tidak disarankan dipakai</span>
                    </span>
                  ) : (
                    <>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full border ${timingMeta.className}`}
                      >
                        <AppIcon name={timingMeta.icon} size={11} />
                        <span>{timingMeta.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700">
                        <AppIcon name="clock" size={11} />
                        <span>{usagePlan.frequency}</span>
                      </span>
                    </>
                  )}
                </div>
              )}

              <p className="text-xs sm:text-[13px] font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                {expandAiSummary ? aiPriv.fullText : aiPriv.summaryText}
                {aiPriv.isTruncated && (
                  <button
                    type="button"
                    onClick={() => setExpandAiSummary((v) => !v)}
                    className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {expandAiSummary ? (
                      <>
                        Ringkas <ChevronUp className="w-3 h-3" />
                      </>
                    ) : (
                      <>
                        Baca penuh <ChevronDown className="w-3 h-3" />
                      </>
                    )}
                  </button>
                )}
              </p>

              {/* EXPAND/COLLAPSE OPSIONAL: CARA PAKAI, CATATAN FORMULA, & ALTERNATIF TIPE KULIT (DEFAULT TERTUTUP) */}
              {hasOptionalGuide && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setExpandOptionalGuide((v) => !v)}
                    aria-expanded={expandOptionalGuide}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/80 hover:bg-white dark:bg-slate-800/70 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 transition-colors cursor-pointer"
                  >
                    <AppIcon name="bulb" size={12} />
                    <span>
                      {aiPriv.formulationNotes.length > 0
                        ? "Panduan Pakai & Catatan Formula"
                        : "Panduan Pakai"}
                    </span>
                    {expandOptionalGuide ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>

                  {expandOptionalGuide && (
                    <div className="rounded-xl bg-white/85 dark:bg-slate-900/70 border border-indigo-100 dark:border-indigo-900/60 p-2.5 sm:p-3 space-y-2 text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {usagePlan?.shortTip && (
                        <div className="flex items-start gap-2">
                          <AppIcon name="bulb" size={13} className="shrink-0 mt-0.5" />
                          <p>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              Cara Pakai:{" "}
                            </span>
                            {usagePlan.shortTip}
                          </p>
                        </div>
                      )}

                      {aiPriv.formulationNotes.length > 0 && (
                        <div className="flex items-start gap-2">
                          <AppIcon name="testTube" size={13} className="shrink-0 mt-0.5" />
                          <div className="min-w-0 space-y-1">
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              Catatan Karakter Formula:
                            </p>
                            <ul className="space-y-1">
                              {aiPriv.formulationNotes.map((note, idx) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <span className="w-1 h-1 rounded-full bg-indigo-400 mt-1.5 shrink-0" />
                                  <span>{note}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      {aiPriv.alternativeSkinType && (
                        <div className="flex items-start gap-2">
                          <AppIcon name="user" size={13} className="shrink-0 mt-0.5" />
                          <p>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              Lebih ideal untuk:{" "}
                            </span>
                            {aiPriv.alternativeSkinType}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1 flex items-center justify-between gap-2 flex-wrap border-t border-indigo-100/80 dark:border-indigo-900/50">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {aiPriv.synergiesCount > 0 || aiPriv.clashesCount > 0
                    ? `${aiPriv.synergiesCount} sinergi · ${aiPriv.clashesCount} potensi bentrok`
                    : "Tersedia rincian mitigasi & interaksi bahan"}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDetailed("ai-hybrid-dashboard")}
                  className="text-[11px] font-black text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Lihat Mitigasi &amp; Sinergi AI
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })() : (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3.5 py-2.5 flex items-start gap-2.5">
            <AppIcon name="bulb" size={16} className="shrink-0 mt-0.5" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Saran Pemakaian:{" "}
              </span>
              {summary.quickTip}
            </p>
          </div>
        )}

        {/* FOOTER CTA HALUS KE DETAIL KLINIS (MUDAH DI-TAP DI MOBILE) */}
        <button
          type="button"
          onClick={() => onOpenDetailed()}
          className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors flex items-center justify-between gap-2 cursor-pointer group"
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            <AppIcon name="microscope" size={15} className="shrink-0" />
            <span className="truncate">
              Buka Detail Klinis ({summary.totalIngredientsCount} bahan
              {summary.citationsCount > 0 ? ` · ${summary.citationsCount} rujukan` : ""})
            </span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all shrink-0" />
        </button>
      </div>
    </div>
  );
}
