// src/components/layout/MobileSidebar.tsx
"use client";

import { useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, LogIn, X } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";

interface MobileSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  displayName: string;
  isGuest?: boolean;
  isDark: boolean;
  points: number | null;
  activeView: "menu" | "single" | "combine";
  onSelectView: (view: "menu" | "single" | "combine") => void;
  onNavigateRoute?: (href: string) => void;
  onToggleTheme: () => void;
  onOpenCredits: () => void;
  onOpenAppReview?: () => void;
  onOpenBugReport: () => void;
  onLogin: () => void;
  onLogout: () => void;
}

export default function MobileSidebar({
  isOpen,
  onClose,
  displayName,
  isGuest = false,
  isDark,
  points,
  activeView,
  onSelectView,
  onNavigateRoute,
  onToggleTheme,
  onOpenCredits,
  onOpenAppReview,
  onOpenBugReport,
  onLogin,
  onLogout,
}: MobileSidebarProps) {
  // Kunci scroll halaman utama & dukung tombol Escape saat sidebar terbuka
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const initial = (displayName?.trim()?.[0] || "U").toUpperCase();

  const surfaceCls = isDark
    ? "bg-slate-900 text-slate-100 border-slate-800"
    : "bg-white text-slate-900 border-slate-200";
  const mutedCls = isDark ? "text-slate-400" : "text-slate-500";
  const dividerCls = isDark ? "border-slate-800" : "border-slate-100";
  const itemBaseCls = isDark
    ? "text-slate-200 hover:bg-slate-800"
    : "text-slate-700 hover:bg-slate-100";
  const itemActiveCls = isDark
    ? "bg-teal-950/60 text-teal-300 border border-teal-800/70"
    : "bg-teal-50 text-teal-700 border border-teal-200/80";

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[120] sm:hidden" role="dialog" aria-modal="true" aria-label="Menu Navigasi">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
          />

          {/* Slide-in Drawer dari Kiri */}
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className={`absolute top-0 left-0 bottom-0 w-[290px] max-w-[84vw] border-r shadow-2xl flex flex-col ${surfaceCls}`}
          >
            {/* Gradient Top Accent */}
            <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400 shrink-0" />

            {/* Header User Info */}
            <div className={`px-4 py-4 border-b ${dividerCls} flex items-center justify-between gap-3 shrink-0`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-500 text-white font-black text-base flex items-center justify-center shadow-sm shrink-0">
                  {initial}
                </div>
                <div className="min-w-0">
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    SkinTech Analyzer
                  </p>
                  <p className="text-sm font-black truncate">
                    {isGuest ? "Pengunjung" : displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup menu"
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm font-bold shrink-0 transition-colors ${
                  isDark
                    ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                    : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Scrollable */}
            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {/* Kartu Saldo Kredit (Khusus Login) */}
              {!isGuest && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCredits();
                  }}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.98] ${
                    isDark
                      ? "bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15"
                      : "bg-amber-50/90 border-amber-200 hover:bg-amber-100/70"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/wallet.png" alt="Poin" className="w-6 h-6 object-contain shrink-0" />
                    <div>
                      <p className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? "text-amber-300/80" : "text-amber-700/80"}`}>
                        Saldo Kredit
                      </p>
                      <p className="text-base font-black text-amber-500 leading-tight">
                        {points !== null ? `${points.toLocaleString("id-ID")} Poin` : "..."}
                      </p>
                    </div>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-1 rounded-lg inline-flex items-center gap-0.5 ${isDark ? "bg-amber-500/20 text-amber-200" : "bg-white text-amber-700 border border-amber-200"}`}>
                    Info
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              )}

              {/* Navigasi Utama */}
              <div className="space-y-1">
                <p className={`px-3 pb-1 text-[10px] font-black uppercase tracking-widest ${mutedCls}`}>
                  Navigasi
                </p>

                <button
                  type="button"
                  onClick={() => {
                    onSelectView("menu");
                    onClose();
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${
                    activeView === "menu" ? itemActiveCls : itemBaseCls
                  }`}
                >
                  <AppIcon name="home" size={18} />
                  <span>Beranda / Menu</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSelectView("single");
                    onClose();
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${
                    activeView === "single" ? itemActiveCls : itemBaseCls
                  }`}
                >
                  <AppIcon name="microscope" size={18} />
                  <span>Single Ingredient</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSelectView("combine");
                    onClose();
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${
                    activeView === "combine" ? itemActiveCls : itemBaseCls
                  }`}
                >
                  <AppIcon name="testTube" size={18} />
                  <span>Combine Skincare</span>
                </button>

                {!isGuest && (
                  <>
                    <Link
                      href="/profile"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onClose();
                          onNavigateRoute("/profile");
                        } else {
                          onClose();
                        }
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${itemBaseCls}`}
                    >
                      <AppIcon name="user" size={18} />
                      <span>Profil Kulit</span>
                    </Link>

                    <Link
                      href="/history"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onClose();
                          onNavigateRoute("/history");
                        } else {
                          onClose();
                        }
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${itemBaseCls}`}
                    >
                      <AppIcon name="clock" size={18} />
                      <span>Riwayat Analisis</span>
                    </Link>
                  </>
                )}
              </div>

              {/* Preferensi & Bantuan */}
              <div className={`pt-4 border-t ${dividerCls} space-y-1`}>
                <p className={`px-3 pb-1 text-[10px] font-black uppercase tracking-widest ${mutedCls}`}>
                  Preferensi &amp; Bantuan
                </p>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center justify-between transition-colors ${itemBaseCls}`}
                >
                  <span className="flex items-center gap-3">
                    <AppIcon name={isDark ? "sun" : "moon"} size={18} />
                    <span>Mode {isDark ? "Terang" : "Gelap"}</span>
                  </span>
                  <span className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${isDark ? "bg-amber-500 justify-end" : "bg-slate-300 justify-start"}`}>
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                {onOpenAppReview && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (isGuest) onLogin();
                      else onOpenAppReview();
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${itemBaseCls}`}
                  >
                    <AppIcon name="star" size={18} />
                    <span>Beri Ulasan Aplikasi</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (isGuest) onLogin();
                    else onOpenBugReport();
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 transition-colors ${itemBaseCls}`}
                >
                  <AppIcon name="bug" size={18} />
                  <span>Lapor Bug</span>
                </button>
              </div>
            </div>

            {/* Footer Action: Login / Logout */}
            <div className={`p-3 border-t ${dividerCls} shrink-0`}>
              {isGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogin();
                  }}
                  className="w-full py-2.5 gradient-btn rounded-xl text-sm font-bold flex items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">Masuk ke Akun</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className={`w-full py-2.5 rounded-xl text-sm font-bold border flex items-center justify-center gap-2 transition-colors ${
                    isDark
                      ? "bg-red-950/30 border-red-900/60 text-red-400 hover:bg-red-900/40"
                      : "bg-red-50 border-red-200 text-red-600 hover:bg-red-100"
                  }`}
                >
                  <AppIcon name="door" size={18} />
                  <span>Keluar</span>
                </button>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
