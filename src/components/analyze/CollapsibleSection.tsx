// src/components/analyze/CollapsibleSection.tsx
"use client";

import type { ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";

export type SectionTone = "neutral" | "indigo" | "rose" | "emerald" | "amber" | "slate";

interface CollapsibleSectionProps {
  id?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  badges?: ReactNode;
  rightSlot?: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  tone?: SectionTone;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

const TONE_STYLES: Record<
  SectionTone,
  {
    wrapper: string;
    headerHover: string;
    iconBox: string;
    title: string;
    border: string;
  }
> = {
  neutral: {
    wrapper:
      "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-sm",
    headerHover: "hover:bg-slate-50/80 dark:hover:bg-slate-800/40",
    iconBox:
      "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
    title: "text-slate-900 dark:text-slate-100",
    border: "border-slate-100 dark:border-slate-800",
  },
  slate: {
    wrapper:
      "bg-slate-50/90 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700/80 shadow-sm",
    headerHover: "hover:bg-slate-100/70 dark:hover:bg-slate-800/60",
    iconBox:
      "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
    title: "text-slate-800 dark:text-slate-100",
    border: "border-slate-200/80 dark:border-slate-800",
  },
  indigo: {
    wrapper:
      "bg-gradient-to-br from-indigo-50/80 via-purple-50/30 to-white dark:from-indigo-950/25 dark:via-purple-950/10 dark:to-slate-900/90 border-indigo-200/70 dark:border-indigo-900/40 shadow-[0_10px_30px_rgba(99,102,241,0.06)]",
    headerHover: "hover:bg-indigo-500/5 dark:hover:bg-indigo-950/30",
    iconBox:
      "bg-indigo-600 text-white shadow-md shadow-indigo-500/25",
    title: "text-slate-900 dark:text-slate-100",
    border: "border-indigo-100/80 dark:border-indigo-900/30",
  },
  rose: {
    wrapper:
      "bg-rose-50/45 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/60 shadow-sm",
    headerHover: "hover:bg-rose-50/80 dark:hover:bg-rose-950/30",
    iconBox:
      "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800",
    title: "text-rose-900 dark:text-rose-200",
    border: "border-rose-200/60 dark:border-rose-800/40",
  },
  emerald: {
    wrapper:
      "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 shadow-sm",
    headerHover: "hover:bg-emerald-50/80 dark:hover:bg-emerald-950/30",
    iconBox:
      "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800",
    title: "text-emerald-900 dark:text-emerald-200",
    border: "border-emerald-200/60 dark:border-emerald-800/40",
  },
  amber: {
    wrapper:
      "bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60 shadow-sm",
    headerHover: "hover:bg-amber-50/80 dark:hover:bg-amber-950/30",
    iconBox:
      "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800",
    title: "text-amber-900 dark:text-amber-200",
    border: "border-amber-200/60 dark:border-amber-800/40",
  },
};

export default function CollapsibleSection({
  id,
  title,
  subtitle,
  icon,
  badges,
  rightSlot,
  isOpen,
  onToggle,
  tone = "neutral",
  children,
  className = "",
  contentClassName = "p-3 sm:p-6",
}: CollapsibleSectionProps) {
  const st = TONE_STYLES[tone];

  return (
    <section
      id={id}
      className={`scroll-mt-48 rounded-2xl sm:rounded-[1.75rem] border overflow-hidden transition-colors ${st.wrapper} ${className}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`w-full text-left px-3 py-3 sm:px-6 sm:py-5 flex flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors select-none cursor-pointer ${st.headerHover}`}
      >
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {icon && (
            <div
              className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-sm sm:text-lg shrink-0 ${st.iconBox}`}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`text-[13px] sm:text-base font-black leading-snug ${st.title}`}>
                {title}
              </h3>
            </div>
            {subtitle && (
              <p className="hidden sm:block text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
            {badges && <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-1.5 sm:mt-2">{badges}</div>}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0 mt-0.5 sm:mt-0">
          {rightSlot}
          <span className="inline-flex items-center justify-center gap-1.5 w-7 h-7 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-bold bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shadow-xs">
            <span className="hidden sm:inline">{isOpen ? "Tutup" : "Lihat Detail"}</span>
            <motion.span
              animate={{ rotate: isOpen ? 180 : 0 }}
              transition={{ duration: 0.22 }}
              className="inline-flex items-center justify-center"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </motion.span>
          </span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className={`border-t ${st.border} ${contentClassName}`}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
