// src/app/admin/pusat-ai/page.tsx
"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";

interface AiModuleCard {
  href: string;
  icon: AppIconName;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  ctaLabel: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  hoverBorder: string;
}

const ENGINE_MODULES: AiModuleCard[] = [
  {
    href: "/admin/pusat-ai/aihybrid",
    icon: "brain",
    title: "AI Hybrid Analyzer",
    subtitle: "Analisis Formulasi & Cascade Model",
    description:
      "Atur prompt identitas, urutan fallback model (Gemini, BytePlus, OpenRouter, Grok), reasoning effort, dan batas timeout per model.",
    tags: ["Prompt AI", "Model Cascade", "Reasoning & Timeout"],
    ctaLabel: "Buka Konfigurasi",
    accentBg: "bg-indigo-50 dark:bg-indigo-950/50",
    accentBorder: "border-indigo-200/70 dark:border-indigo-800/70",
    accentText: "text-indigo-700 dark:text-indigo-300",
    hoverBorder: "hover:border-indigo-300 dark:hover:border-indigo-700",
  },
  {
    href: "/admin/pusat-ai/deepresearch",
    icon: "microscope",
    title: "Deep Research",
    subtitle: "Riset Bahan Kamus Otomatis",
    description:
      "Kelola sumber prioritas per parameter bahan, system prompt riset mendalam, dan protokol anti-halusinasi berbasis BPOM & 30 jurnal.",
    tags: ["Sumber Prioritas", "System Prompt", "Anti-Halusinasi"],
    ctaLabel: "Buka Konfigurasi",
    accentBg: "bg-emerald-50 dark:bg-emerald-950/50",
    accentBorder: "border-emerald-200/70 dark:border-emerald-800/70",
    accentText: "text-emerald-700 dark:text-emerald-300",
    hoverBorder: "hover:border-emerald-300 dark:hover:border-emerald-700",
  },
  {
    href: "/admin/pusat-ai/ocr-ai",
    icon: "cameraFlash",
    title: "OCR Label Scanner",
    subtitle: "Ekstraksi Komposisi via Vision",
    description:
      "Konfigurasi instruksi pembacaan foto label kemasan (single & dual-photo) serta urutan fallback model AI Vision.",
    tags: ["Prompt OCR", "Model Vision", "Dual-Photo"],
    ctaLabel: "Buka Konfigurasi",
    accentBg: "bg-teal-50 dark:bg-teal-950/50",
    accentBorder: "border-teal-200/70 dark:border-teal-800/70",
    accentText: "text-teal-700 dark:text-teal-300",
    hoverBorder: "hover:border-teal-300 dark:hover:border-teal-700",
  },
];

const MONITORING_MODULES: AiModuleCard[] = [
  {
    href: "/admin/pusat-ai/referensi",
    icon: "books",
    title: "Referensi & Aturan Klinis",
    subtitle: "Basis Bukti 30 Jurnal & 61 Master Rules",
    description:
      "Kelola sumber jurnal & regulasi resmi (PerBPOM RI, EU, SCCS, AAD, ESSCA), aktif/nonaktifkan aturan deterministik, serta audit log resolusi konflik.",
    tags: ["30 Sumber Jurnal", "61 Aturan Klinis", "15 Log Konflik", "Auto-Reset Cache"],
    ctaLabel: "Buka Panel Referensi",
    accentBg: "bg-amber-50 dark:bg-amber-950/50",
    accentBorder: "border-amber-200/70 dark:border-amber-800/70",
    accentText: "text-amber-700 dark:text-amber-300",
    hoverBorder: "hover:border-amber-300 dark:hover:border-amber-700",
  },
  {
    href: "/admin/pusat-ai/history-aihybrid",
    icon: "clipboard",
    title: "Riwayat & Cache AI-Hybrid",
    subtitle: "Audit Hasil & Pembersihan Cache",
    description:
      "Pantau riwayat hasil analisis tersimpan, periksa model AI yang aktif digunakan, unduh prompt mentah, atau bersihkan cache selektif/massal.",
    tags: ["Manajemen Cache", "Unduh Prompt", "Hapus Selektif & Massal"],
    ctaLabel: "Buka Riwayat & Cache",
    accentBg: "bg-violet-50 dark:bg-violet-950/50",
    accentBorder: "border-violet-200/70 dark:border-violet-800/70",
    accentText: "text-violet-700 dark:text-violet-300",
    hoverBorder: "hover:border-violet-300 dark:hover:border-violet-700",
  },
];

export default function PusatAIPage() {
  const { authState, handleLogout, router } = usePusatAiAuth();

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

  if (authState.status !== "authorized") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const renderCard = (item: AiModuleCard, index: number) => (
    <motion.div
      key={item.href}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: index * 0.04 }}
      className="h-full"
    >
      <Link
        href={item.href}
        className={`group flex flex-col justify-between h-full p-5 sm:p-6 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 ${item.hoverBorder} hover:shadow-md transition-all duration-200 space-y-4`}
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-11 h-11 rounded-xl ${item.accentBg} border ${item.accentBorder} flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform`}
            >
              <AppIcon name={item.icon} size={22} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                {item.title}
              </h3>
              <p className={`text-xs font-bold mt-0.5 ${item.accentText}`}>
                {item.subtitle}
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {item.description}
          </p>
        </div>

        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap gap-1.5">
            {item.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
              >
                {tag}
              </span>
            ))}
          </div>

          <div
            className={`pt-2.5 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-xs font-extrabold ${item.accentText}`}
          >
            <span>{item.ctaLabel}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      </Link>
    </motion.div>
  );

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* UNIFIED ADMIN HEADER + NAV */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          hasBannerPermission={authState.hasBannerPermission}
        />

        {/* MAIN HUB CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-teal-400 to-emerald-500" />

          <div className="p-4 sm:p-6 space-y-6">
            {/* Hub Header */}
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center shrink-0">
                <AppIcon name="brain" size={20} />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Pusat Kontrol AI &amp; Basis Klinis
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kelola mesin LLM, vision OCR, referensi jurnal dermatologi, dan cache hasil analisis.
                </p>
              </div>
            </div>

            {/* Section 1: Konfigurasi Mesin AI */}
            <div className="space-y-3">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Konfigurasi Mesin AI
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {ENGINE_MODULES.map((item, idx) => renderCard(item, idx))}
              </div>
            </div>

            {/* Section 2: Basis Bukti & Pemantauan */}
            <div className="space-y-3 pt-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Basis Bukti Klinis &amp; Pemantauan Cache
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MONITORING_MODULES.map((item, idx) => renderCard(item, idx + 3))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
