// src/components/analyze/OverallScoreVisuals.tsx
// Komponen visual khusus Skor Utama (0–100):
// - OverallHalfDonutGauge: busur setengah lingkaran dominan untuk Mode Detail Klinis
// - OverallRingGauge: cincin penuh ringkas & dominan untuk Mode Ringkas (mobile-first)
// - OverallScoreTooltip: ikon "?" interaktif (hover di desktop + tap di mobile) dengan bahasa awam
"use client";

import { useEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import type { OverallScoreResult } from "@/lib/clinicalEvidence/overallScore";

export function getOverallTone(score: number) {
  if (score >= 80) {
    return {
      text: "text-emerald-600 dark:text-emerald-400",
      stroke: "text-emerald-500 dark:text-emerald-400",
      glow: "rgba(16, 185, 129, 0.38)",
      pill: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70",
      surface:
        "bg-gradient-to-br from-emerald-50/75 via-white to-teal-50/50 dark:from-emerald-950/25 dark:via-slate-900 dark:to-teal-950/20 border-emerald-200/80 dark:border-emerald-800/60",
    };
  }
  if (score >= 60) {
    return {
      text: "text-amber-600 dark:text-amber-400",
      stroke: "text-amber-500 dark:text-amber-400",
      glow: "rgba(245, 158, 11, 0.38)",
      pill: "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70",
      surface:
        "bg-gradient-to-br from-amber-50/70 via-white to-orange-50/40 dark:from-amber-950/25 dark:via-slate-900 dark:to-orange-950/15 border-amber-200/80 dark:border-amber-800/60",
    };
  }
  if (score >= 40) {
    return {
      text: "text-orange-600 dark:text-orange-400",
      stroke: "text-orange-500 dark:text-orange-400",
      glow: "rgba(249, 115, 22, 0.42)",
      pill: "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/70",
      surface:
        "bg-gradient-to-br from-orange-50/75 via-white to-rose-50/40 dark:from-orange-950/25 dark:via-slate-900 dark:to-rose-950/20 border-orange-200/80 dark:border-orange-800/60",
    };
  }
  return {
    text: "text-rose-600 dark:text-rose-400",
    stroke: "text-rose-500 dark:text-rose-400",
    glow: "rgba(244, 63, 94, 0.5)",
    pill: "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70",
    surface:
      "bg-gradient-to-br from-rose-50/80 via-white to-rose-50/40 dark:from-rose-950/30 dark:via-slate-900 dark:to-rose-950/20 border-rose-200/90 dark:border-rose-800/70",
  };
}

/**
 * Tooltip "?" interaktif untuk menjelaskan cara hitung Skor Utama dalam bahasa awam.
 * Mendukung hover (desktop) dan klik/tap (mobile) dengan posisi aman terhadap viewport.
 */
export function OverallScoreTooltip({
  overall,
  align = "center",
}: {
  overall: OverallScoreResult;
  align?: "left" | "center";
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const positionClass =
    align === "left"
      ? "left-0 sm:left-1/2 sm:-translate-x-1/2"
      : "left-1/2 -translate-x-1/2";

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center group">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Penjelasan perhitungan Skor Utama"
        aria-expanded={open}
        className="w-4 h-4 rounded-full text-slate-400 hover:text-teal-600 dark:text-slate-500 dark:hover:text-teal-400 transition-colors inline-flex items-center justify-center cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      <div
        role="tooltip"
        className={`absolute bottom-full mb-2.5 ${positionClass} w-64 sm:w-72 p-3 rounded-xl bg-slate-900 dark:bg-slate-950 text-slate-100 text-[11px] leading-relaxed shadow-xl border border-slate-700/90 z-40 transition-all duration-150 ${
          open
            ? "opacity-100 visible translate-y-0"
            : "opacity-0 invisible translate-y-1 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 pointer-events-none"
        }`}
      >
        <p className="font-extrabold text-white mb-1 flex items-center justify-between gap-2">
          <span>Cara Hitung Skor Utama</span>
          <span className="text-[10px] font-bold text-teal-300 bg-teal-950/80 border border-teal-800/70 px-1.5 py-0.5 rounded">
            65% Aman · 35% Cocok
          </span>
        </p>
        <p className="text-slate-300 font-medium">{overall.explanation}</p>
        {overall.capApplied !== "NONE" && (
          <p className="mt-1.5 pt-1.5 border-t border-slate-800 text-[10px] font-bold text-amber-300">
            Pagar Keamanan Klinis aktif menjaga hasil tetap realistis.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Circular Ring Gauge ringkas namun dominan untuk Mode Ringkas (mobile-first).
 */
export function OverallRingGauge({
  score,
  size = 92,
}: {
  score: number;
  size?: number;
}) {
  const safeTarget = Math.max(0, Math.min(100, Math.round(score)));
  const [animatedScore, setAnimatedScore] = useState(0);
  const strokeWidth = 8;
  const center = 50;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;
  const [dashOffset, setDashOffset] = useState(circumference);

  useEffect(() => {
    let rafId = 0;
    const duration = 900;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedScore(Math.round(safeTarget * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const strokeTimer = setTimeout(() => {
      setDashOffset(circumference - (safeTarget / 100) * circumference);
    }, 40);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(strokeTimer);
    };
  }, [safeTarget, circumference]);

  const tone = getOverallTone(safeTarget);
  const pulseClass = safeTarget < 40 ? "animate-pulse" : "";

  return (
    <div
      className={`relative shrink-0 flex items-center justify-center ${pulseClass}`}
      style={{ width: size, height: size }}
    >
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" style={{ overflow: "visible" }}>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200/80 dark:text-slate-800"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke={tone.glow}
          strokeWidth={strokeWidth + 5}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 1s ease-out" }}
          className="blur-[4px]"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 1s ease-out" }}
          className={tone.stroke}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-2xl sm:text-3xl font-black leading-none tabular-nums ${tone.text}`}>
          {animatedScore}
        </span>
        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums">
          /100
        </span>
      </div>
    </div>
  );
}

/**
 * Half-Donut Gauge besar & ikonik untuk Skor Utama pada Mode Detail Klinis.
 */
export function OverallHalfDonutGauge({
  overall,
}: {
  overall: OverallScoreResult;
}) {
  const safeTarget = Math.max(0, Math.min(100, Math.round(overall.overallScore)));
  const [animatedScore, setAnimatedScore] = useState(0);

  const radius = 50;
  const strokeWidth = 11;
  const normalizedRadius = radius - strokeWidth / 2;
  const circumference = normalizedRadius * Math.PI;
  const [dashOffset, setDashOffset] = useState(circumference);

  useEffect(() => {
    let rafId = 0;
    const duration = 1100;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedScore(Math.round(safeTarget * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const delayStroke = setTimeout(() => {
      setDashOffset(circumference - (safeTarget / 100) * circumference);
    }, 50);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(delayStroke);
    };
  }, [safeTarget, circumference]);

  const tone = getOverallTone(safeTarget);
  const pulseClass = safeTarget < 40 ? "animate-pulse" : "";

  return (
    <div className="flex flex-col items-center">
      {/* Header Label + Tooltip "?" */}
      <div className="flex items-center justify-center gap-1.5 mb-3">
        <span className="text-[11px] sm:text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
          Skor Utama
        </span>
        <OverallScoreTooltip overall={overall} align="center" />
      </div>

      {/* Busur Setengah Lingkaran Dominan */}
      <div className={`relative w-44 h-[88px] sm:w-56 sm:h-28 flex justify-center ${pulseClass}`}>
        <svg
          className="w-full h-full absolute top-0"
          viewBox="0 0 100 50"
          style={{ overflow: "visible" }}
        >
          <path
            d={`M ${strokeWidth / 2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth / 2} 50`}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            className="text-slate-100 dark:text-slate-800"
          />
          <path
            d={`M ${strokeWidth / 2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth / 2} 50`}
            fill="transparent"
            stroke={tone.glow}
            strokeWidth={strokeWidth + 7}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 1.2s ease-out" }}
            className="blur-md"
          />
          <path
            d={`M ${strokeWidth / 2} 50 A ${normalizedRadius} ${normalizedRadius} 0 0 1 ${100 - strokeWidth / 2} 50`}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 1.2s ease-out" }}
            className={`${tone.stroke} relative z-10`}
          />
        </svg>

        <div className="absolute bottom-0 flex items-baseline gap-0.5">
          <span className={`text-4xl sm:text-5xl font-black leading-none tabular-nums ${tone.text}`}>
            {animatedScore}
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-400 dark:text-slate-500 tabular-nums">
            /100
          </span>
        </div>
      </div>

      {/* Label Status & Info Bobot Singkat */}
      <div className="mt-3 flex flex-col items-center gap-1">
        <span
          className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] sm:text-xs font-extrabold border ${tone.pill}`}
        >
          {overall.overallLabel}
        </span>
        <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500">
          {overall.capApplied !== "NONE"
            ? "65% Keamanan · 35% Kecocokan · Pagar Klinis Aktif"
            : "65% Keamanan · 35% Kecocokan"}
        </span>
      </div>
    </div>
  );
}
