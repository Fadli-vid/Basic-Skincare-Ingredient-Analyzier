"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, LogIn, Menu } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";

// Static imports to prevent network latency when switching views
import SingleAnalyzer from "@/components/analyze/SingleAnalyzer";
import CombineAnalyzer from "@/components/analyze/CombineAnalyzer";

// Dynamic imports — these components only render on user interaction,
// so they don't need to be in the initial JS bundle (~200-300KB savings)
const LoginModal = dynamic(() => import("@/components/LoginModal"), { ssr: false });
const SubscriptionModal = dynamic(() => import("@/components/subscription/SubscriptionModal"), { ssr: false });
const BugReportModal = dynamic(() => import("@/components/BugReportModal"), { ssr: false });
const MobileSidebar = dynamic(() => import("@/components/layout/MobileSidebar"), { ssr: false });

interface Banner {
  id: string;
  imageUrl: string;
  altText: string;
}

interface DashboardClientProps {
  displayName: string;
  isGuest?: boolean;
}

// === FEATURES DATA ===
const FEATURES: { icon: AppIconName; title: string; desc: string }[] = [
  { icon: "dna", title: "AI-Powered Analysis", desc: "Didukung Multiple AI untuk analisis komposisi yang akurat" },
  { icon: "shield", title: "Safety Scoring", desc: "Skor keamanan berdasarkan profil unik kulitmu" },
  { icon: "chart", title: "Match Score", desc: "Persentase kecocokan produk dengan kondisi kulitmu" },
  { icon: "bolt", title: "Hasil Instan", desc: "Analisis real-time tanpa perlu menunggu lama" },
];

// Helper to optimize Cloudinary URLs on the fly (adding format auto, quality auto, width limits)
const optimizeCloudinaryUrl = (url: string) => {
  if (!url) return "";
  if (url.includes("cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", "/upload/f_auto,q_auto,w_400,c_limit/");
  }
  return url;
};

export default function DashboardClient({ displayName, isGuest = false }: DashboardClientProps) {
  const [activeView, setActiveView] = useState<"menu" | "single" | "combine">("menu");
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [isDark, setIsDark] = useState(false);
  const [stats, setStats] = useState({ ingredientCount: 0, productCount: 0 });

  // === KREDIT POIN & PENGATURAN STATE ===
  const [points, setPoints] = useState<number | null>(null);
  const [showSettingsDropdown, setShowSettingsDropdown] = useState(false);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [showBugReportModal, setShowBugReportModal] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [isFooterExpanded, setIsFooterExpanded] = useState(false);
  
  const settingsContainerRef = useRef<HTMLDivElement>(null);

  // Scroll listener for sticky footer peeking effect
  useEffect(() => {
    const handleScroll = () => {
      const threshold = 60;
      const scrolledToBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 150;
      
      if (window.scrollY > threshold || scrolledToBottom) {
        setIsFooterExpanded(true);
      } else {
        setIsFooterExpanded(false);
      }
    };
    
    window.addEventListener("scroll", handleScroll);
    handleScroll(); // Initial check
    
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    fetchBanners();
    fetchStats();
    // Load theme preference
    const saved = localStorage.getItem("theme");
    if (saved === "dark") {
      setIsDark(true);
      document.documentElement.setAttribute("data-theme", "dark");
    }
    // Auto-open SingleAnalyzer jika datang dari halaman History
    if (!isGuest && sessionStorage.getItem("autoOpenAnalyzer") === "true") {
      setActiveView("single");
      sessionStorage.removeItem("autoOpenAnalyzer");
    }
    // Ambil saldo poin pengguna
    if (!isGuest) {
      fetchPoints();
    }
  }, [isGuest]);

  // Click outside listener untuk settings dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        settingsContainerRef.current &&
        !settingsContainerRef.current.contains(event.target as Node)
      ) {
        setShowSettingsDropdown(false);
      }
    };

    if (showSettingsDropdown) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showSettingsDropdown]);

  const toggleTheme = () => {
    const newDark = !isDark;
    setIsDark(newDark);
    if (newDark) {
      document.documentElement.setAttribute("data-theme", "dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
      localStorage.setItem("theme", "light");
    }
  };

  const fetchPoints = async () => {
    try {
      const res = await fetch("/api/profile");
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.points === "number") {
          setPoints(data.points);
        }
      }
    } catch (err) {
      console.error("Gagal mengambil saldo poin:", err);
    }
  };

  const fetchBanners = async () => {
    try {
      const res = await fetch("/api/benner");
      if (res.ok) {
        const data = await res.json();
        setBanners(data);
      }
    } catch (err) {
      console.error("Gagal mengambil banner:", err);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch("/api/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error("Gagal mengambil statistik:", err);
    }
  };

  // Jika guest, tampilkan popup login. Jika sudah login, langsung navigasi.
  const handleMenuClick = (view: "single" | "combine") => {
    if (isGuest) {
      setShowLoginModal(true);
    } else {
      setActiveView(view);
    }
  };

  // Dynamic theme classes
  const textPrimary = isDark ? "text-slate-100" : "text-gray-900";
  const textSecondary = isDark ? "text-slate-400" : "text-slate-500";
  const textMuted = isDark ? "text-slate-500" : "text-slate-400";

  return (
    <>
      <main className="min-h-screen w-full overflow-x-clip p-2 sm:p-4 lg:p-6 font-sans flex flex-col relative">

        {/* === DOT PATTERN OVERLAY === */}
        <div className="fixed inset-0 dot-pattern pointer-events-none z-0" />

        {/* === AMBIENT BACKGROUND BLOBS === */}
        <div className="ambient-blob ambient-blob-1" />
        <div className="ambient-blob ambient-blob-2" />
        <div className="ambient-blob ambient-blob-3" />

        <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-8 w-full flex-grow relative z-10">

          {/* Top Header (100% Solid / Opaque — 1-Baris Slim di Mobile) */}
          <header
            className={`rounded-2xl sm:rounded-3xl px-3 py-2.5 sm:p-6 sticky top-2 sm:top-4 z-50 shadow-md sm:shadow-lg border overflow-visible ${isDark ? "bg-slate-900 border-slate-700" : "bg-white border-slate-200"}`}
          >
            {/* Gradient top accent bar */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400 rounded-t-2xl sm:rounded-t-3xl" />

            {/* === MOBILE NAVBAR (1 BARIS SLIM + SIDEBAR KIRI) === */}
            <div className="flex sm:hidden items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setShowMobileSidebar(true)}
                  aria-label="Buka menu navigasi"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 transition-colors btn-press ${
                    isDark
                      ? "bg-slate-800 border-slate-700 text-teal-400 hover:bg-slate-700"
                      : "bg-slate-50 border-slate-200 text-teal-700 hover:bg-slate-100"
                  }`}
                >
                  <Menu className="w-5 h-5" strokeWidth={2.2} />
                </button>

                {activeView !== "menu" && (
                  <button
                    type="button"
                    onClick={() => setActiveView("menu")}
                    aria-label="Kembali ke menu"
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 transition-colors btn-press ${
                      isDark
                        ? "bg-slate-800 border-slate-700 text-teal-400"
                        : "bg-white border-slate-200 text-teal-600"
                    }`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}

                <span className={`text-sm font-black truncate ${textPrimary}`}>
                  {activeView === "single"
                    ? "Single Ingredient"
                    : activeView === "combine"
                      ? "Combine Skincare"
                      : isGuest
                        ? "SkinTech Analyzer"
                        : `Halo, ${displayName.split(" ")[0]}`}
                </span>
              </div>

              {isGuest ? (
                <button
                  type="button"
                  onClick={() => setShowLoginModal(true)}
                  className="gradient-btn px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 btn-press"
                >
                  <span className="relative z-10">Masuk</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubscriptionModal(true)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-black bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center gap-1 shadow-xs shrink-0 btn-press"
                  title="Info Kredit & Bonus Harian"
                >
                  <img src="/wallet.png" alt="Poin" className="w-3.5 h-3.5 object-contain" />
                  <span>{points !== null ? points : "..."}</span>
                </button>
              )}
            </div>

            {/* === DESKTOP NAVBAR (TIDAK DIUBAH) === */}
            <div className="hidden sm:flex flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-4">
                {activeView !== "menu" && (
                  <button
                    onClick={() => setActiveView("menu")}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all border shrink-0 ${isDark ? "bg-slate-700/60 border-slate-600 hover:bg-slate-600/80 text-teal-400" : "bg-white border-slate-200 hover:bg-slate-50 text-teal-600"} btn-press`}
                    title="Kembali ke Menu"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}
                <div>
                  <h2 className={`text-xl sm:text-2xl font-bold ${textPrimary} flex items-center gap-2`}>
                    Halo, <span className="gradient-text">{displayName}</span>
                    <AppIcon name="wave" size={26} />
                  </h2>
                  <p className={`${textSecondary} text-xs sm:text-sm mt-1 font-medium hidden sm:block`}>
                    {isGuest ? "Masuk untuk mulai analisis skincare-mu!" : "Siap merawat kulitmu hari ini?"}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 sm:gap-3 items-center flex-wrap">
                {/* Dark/Light Mode Toggle */}
                <button
                  onClick={toggleTheme}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-300 border ${isDark ? "bg-slate-700/60 border-slate-600 hover:bg-slate-600/80 text-amber-300" : "bg-white border-slate-200 hover:bg-slate-50 hover:border-teal-200 text-slate-600"} btn-press`}
                  title={isDark ? "Mode Terang" : "Mode Gelap"}
                >
                  <AppIcon name={isDark ? "sun" : "moon"} size={20} />
                </button>

                {isGuest ? (
                  /* Guest: Tombol Login */
                  <button
                    onClick={() => setShowLoginModal(true)}
                    className="gradient-btn px-6 py-2.5 rounded-xl text-sm flex items-center gap-2 btn-press"
                  >
                    <LogIn className="w-4 h-4 relative z-10" />
                    <span className="relative z-10">Masuk</span>
                  </button>
                                ) : (
                  /* Logged in: Poin, Profil Kulit, Keluar & Tombol Pengaturan Dropdown */
                  <>
                    <button
                      onClick={() => setShowSubscriptionModal(true)}
                      className="px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-black bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 text-amber-500 flex items-center gap-1 sm:gap-1.5 shadow-sm transition-all btn-press"
                      title="Info Kredit & Bonus Harian"
                    >
                      <img src="/wallet.png" alt="Poin" className="w-3.5 h-3.5 object-contain" />
                      <span>{points !== null ? `${points}` : "..."}</span>
                    </button>

                    <Link href="/profile" className="gradient-btn px-3 sm:px-6 py-2 rounded-xl text-xs sm:text-sm flex items-center btn-press">
                      <span className="relative z-10 hidden sm:inline">Profil Kulit</span>
                      <span className="relative z-10 sm:hidden">Profil</span>
                    </Link>

                    <button
                      onClick={() => signOut({ callbackUrl: "/" })}
                      className={`hidden sm:block px-4 py-2 font-medium rounded-xl transition-all text-sm btn-press border ${isDark ? "bg-slate-700/60 border-slate-600 text-slate-400 hover:bg-red-900/30 hover:text-red-400 hover:border-red-800" : "bg-white border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200"}`}
                    >
                      Keluar
                    </button>

                    <div className="relative settings-dropdown-container" ref={settingsContainerRef}>
                      <button
                        onClick={() => setShowSettingsDropdown(!showSettingsDropdown)}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all border ${isDark ? "bg-slate-700/60 border-slate-600 hover:bg-slate-600/80 text-teal-400" : "bg-white border-slate-200 hover:bg-slate-50 text-teal-600"} btn-press`}
                        title="Pengaturan"
                      >
                        <AppIcon name="gear" size={20} />
                      </button>

                      <AnimatePresence>
                        {showSettingsDropdown && (
                          <motion.div
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                            transition={{ duration: 0.15 }}
                            className={`absolute right-0 mt-2 w-52 rounded-2xl shadow-xl border p-2 z-[60] flex flex-col gap-1 ${
                              isDark ? "bg-slate-800 border-slate-700" : "bg-white border-slate-200"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleTheme()}
                              className={`flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                                isDark ? "text-slate-300 hover:bg-slate-700 hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-teal-600"
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <AppIcon name={isDark ? "sun" : "moon"} size={16} />
                                <span>Mode {isDark ? "Terang" : "Gelap"}</span>
                              </span>
                              <span className={`w-8 h-4 rounded-full p-0.5 transition-all ${isDark ? "bg-amber-500" : "bg-slate-300"}`}>
                                <div className={`w-3 h-3 rounded-full bg-white transition-all transform ${isDark ? "translate-x-4" : "translate-x-0"}`} />
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setShowSettingsDropdown(false);
                                setShowSubscriptionModal(true);
                              }}
                              className={`flex items-center gap-2 px-3 py-2 w-full text-left rounded-xl text-xs font-bold transition-all ${
                                isDark ? "text-slate-300 hover:bg-slate-700 hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-teal-600"
                              }`}
                            >
                              <AppIcon name="creditCard" size={16} /> Info Kredit Poin
                            </button>

                            <Link
                              href="/history"
                              onClick={() => setShowSettingsDropdown(false)}
                              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                                isDark ? "text-slate-300 hover:bg-slate-700 hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-teal-600"
                              }`}
                            >
                              <AppIcon name="clock" size={16} /> Riwayat Analisis
                            </Link>

                            <button
                              type="button"
                              onClick={() => {
                                setShowSettingsDropdown(false);
                                if (isGuest) {
                                  setShowLoginModal(true);
                                } else {
                                  setShowBugReportModal(true);
                                }
                              }}
                              className={`flex items-center gap-2 px-3 py-2 w-full text-left rounded-xl text-xs font-bold transition-all ${
                                isDark ? "text-slate-300 hover:bg-slate-700 hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-teal-600"
                              }`}
                            >
                              <AppIcon name="bug" size={16} /> Lapor Bug
                            </button>

                            {/* Keluar — visible only on mobile (desktop has standalone button) */}
                            <button
                              type="button"
                              onClick={() => {
                                setShowSettingsDropdown(false);
                                signOut({ callbackUrl: "/" });
                              }}
                              className={`sm:hidden flex items-center gap-2 px-3 py-2 w-full text-left rounded-xl text-xs font-bold transition-all border-t mt-1 pt-2 ${
                                isDark ? "text-red-400 hover:bg-red-900/30 border-slate-700" : "text-red-500 hover:bg-red-50 border-slate-100"
                              }`}
                            >
                              <AppIcon name="door" size={16} /> Keluar
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          {/* Dynamic Content Area */}
          <div className="relative">
            <AnimatePresence mode="wait">

              {/* VIEW: MAIN MENU */}
              {activeView === "menu" && (
                <motion.div
                  key="menu"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className="space-y-8 w-full"
                >
                  {/* Hero Section */}


                  {/* Menu Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Menu 1: Single Ingredient */}
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => handleMenuClick("single")}
                      className={`group glass-card glass-card-hover shimmer-border rounded-2xl sm:rounded-3xl p-5 sm:p-8 flex flex-col justify-between min-h-[200px] sm:min-h-[280px] text-left relative overflow-hidden border ${isDark ? "border-slate-700" : "border-slate-200/80"}`}
                    >
                      {/* Gradient accent top */}
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 to-cyan-400 opacity-60 group-hover:opacity-100 transition-opacity" />

                      <div>
                        <div className={`w-16 h-16 bg-gradient-to-br from-teal-50 to-cyan-50 rounded-2xl flex items-center justify-center mb-6 ring-1 ring-teal-200 group-hover:ring-teal-300 group-hover:shadow-lg group-hover:shadow-teal-100/50 transition-all duration-300 ${isDark ? "from-teal-900/40 to-cyan-900/40 ring-teal-700" : ""}`}>
                          <AppIcon name="microscope" size={34} />
                        </div>
                        <h3 className={`text-2xl font-bold ${textPrimary} mb-3`}>Single Ingredient</h3>
                        <p className={`${textSecondary} leading-relaxed`}>Pindai atau ketik komposisi produk untuk melihat Match Score & Safety Score khusus untuk profil kulitmu.</p>
                      </div>
                      <div className="text-teal-600 font-bold group-hover:translate-x-2 transition-transform w-fit mt-6 flex items-center gap-2">
                        {isGuest ? "Masuk untuk Analisis" : "Mulai Analisis"}
                        <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
                      </div>
                    </motion.button>

                    {/* Menu 2: Combine */}
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => handleMenuClick("combine")}
                      className={`group glass-card glass-card-hover shimmer-border rounded-2xl sm:rounded-3xl p-5 sm:p-8 flex flex-col justify-between min-h-[200px] sm:min-h-[280px] text-left relative overflow-hidden border ${isDark ? "border-slate-700" : "border-slate-200/80"}`}
                    >
                      {/* Gradient accent top */}
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-400 to-violet-400 opacity-60 group-hover:opacity-100 transition-opacity" />

                      <div>
                        <div className={`w-16 h-16 bg-gradient-to-br from-indigo-50 to-violet-50 rounded-2xl flex items-center justify-center mb-6 ring-1 ring-indigo-200 group-hover:ring-indigo-300 group-hover:shadow-lg group-hover:shadow-indigo-100/50 transition-all duration-300 ${isDark ? "from-indigo-900/40 to-violet-900/40 ring-indigo-700" : ""}`}>
                          <AppIcon name="testTube" size={34} />
                        </div>
                        <h3 className={`text-2xl font-bold ${textPrimary} mb-3`}>Combine Skincare</h3>
                        <p className={`${textSecondary} leading-relaxed`}>Cek kecocokan antara dua produk berbeda, seperti Face Wash lama dengan Moisturizer baru.</p>
                      </div>
                      <div className="text-indigo-600 font-bold group-hover:translate-x-2 transition-transform w-fit mt-6 flex items-center gap-2">
                        {isGuest ? "Masuk untuk Kombinasi" : "Mulai Kombinasi"}
                        <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
                      </div>
                    </motion.button>
                  </div>

                  {/* Features Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
                    {FEATURES.map((f, i) => (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 * i, duration: 0.4 }}
                        className={`glass-card rounded-xl sm:rounded-2xl p-3 sm:p-5 text-center border transition-all hover:shadow-md ${isDark ? "border-slate-700 hover:border-slate-600" : "border-slate-200/80 hover:border-teal-200"}`}
                      >
                        <div className="mb-3 flex justify-center">
                          <AppIcon name={f.icon} size={32} />
                        </div>
                        <h4 className={`text-sm font-bold ${textPrimary} mb-1`}>{f.title}</h4>
                        <p className={`text-xs ${textMuted} leading-relaxed`}>{f.desc}</p>
                      </motion.div>
                    ))}
                  </div>

                  {/* Stats Bar */}
                  <div className={`glass-card rounded-xl sm:rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-center gap-4 sm:gap-6 md:gap-12 border ${isDark ? "border-slate-700" : "border-slate-200/80"}`}>
                    <div className="text-center">
                      <div className={`text-2xl font-black ${textPrimary}`}>{stats.ingredientCount || "100"}+</div>
                      <div className={`text-xs font-medium ${textMuted}`}>Bahan Terdata</div>
                    </div>
                    <div className={`w-px h-8 ${isDark ? "bg-slate-700" : "bg-slate-200"}`} />
                    <div className="text-center">
                      <div className={`text-2xl font-black ${textPrimary}`}>{stats.productCount || "120"}+</div>
                      <div className={`text-xs font-medium ${textMuted}`}>Skincare Terdaftar</div>
                    </div>
                    <div className={`w-px h-8 ${isDark ? "bg-slate-700" : "bg-slate-200"}`} />
                    <div className="text-center">
                      <div className={`text-2xl font-black ${textPrimary}`}>5+</div>
                      <div className={`text-xs font-medium ${textMuted}`}>Jenis Analisis</div>
                    </div>
                    <div className={`w-px h-8 hidden sm:block ${isDark ? "bg-slate-700" : "bg-slate-200"}`} />
                    <div className="text-center hidden sm:block">
                      <div className={`text-2xl font-black ${textPrimary}`}>Free</div>
                      <div className={`text-xs font-medium ${textMuted}`}>Gratis-Terbatas</div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* VIEW: SINGLE ANALYZER (hanya untuk user yang login) */}
              {activeView === "single" && !isGuest && (
                <motion.div
                  key="single"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className="space-y-4 w-full"
                >
                  <div className={`glass-card rounded-2xl sm:rounded-[2rem] p-2 sm:p-5 lg:p-6 relative overflow-x-clip border ${isDark ? "border-slate-700" : "border-slate-200/80"}`}>
                    <div className="absolute top-0 left-0 right-0 h-1 rounded-t-2xl sm:rounded-t-[2rem] bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />
                    <SingleAnalyzer points={points} onPointsChange={(newPoints) => setPoints(newPoints)} />
                  </div>
                </motion.div>
              )}

              {/* VIEW: COMBINE ANALYZER (hanya untuk user yang login) */}
              {activeView === "combine" && !isGuest && (
                <motion.div
                  key="combine"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className="space-y-4 w-full"
                >
                  <div className={`glass-card rounded-2xl sm:rounded-[2rem] p-2 sm:p-5 lg:p-6 relative overflow-hidden border ${isDark ? "border-slate-700" : "border-slate-200/80"}`}>
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-400 via-violet-400 to-purple-400" />
                    <CombineAnalyzer />
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </div>
        </div>

        {/* Footer Marquee Banner */}
        <footer className={`${
          activeView === "menu"
            ? `sticky bottom-0 z-30 shadow-[0_-8px_30px_rgba(0,0,0,0.05)] transition-all duration-500 ease-out hover:translate-y-0 ${
                isFooterExpanded ? "translate-y-0" : "translate-y-[45%]"
              }`
            : "relative translate-y-0"
        } mt-16 w-full overflow-hidden py-6 sm:py-8 glass-card rounded-t-3xl flex flex-col items-center shrink-0 border-t ${isDark ? "border-slate-700" : "border-slate-200/80"}`}>
          {/* Gradient accent top line */}
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-teal-400 to-transparent" />

          <p className={`text-xs font-bold ${textMuted} uppercase tracking-widest mb-6 text-center shrink-0`}>
            {banners.length > 0 ? "Produk Brand Terdaftar" : "Dipercaya oleh berbagai brand terkemuka"}
          </p>
          <div className="relative flex overflow-hidden group max-w-full w-full shrink-0">
            <div className="py-2 animate-marquee flex items-center gap-6 md:gap-16 pr-6 md:pr-16 shrink-0 w-max group-hover:[animation-play-state:paused]">
              {banners.length > 0 ? (
                <>
                  {banners.map((banner, i) => (
                    <span key={`a-${banner.id}-${i}`} className={`hover:scale-[1.04] transition-all duration-300 cursor-pointer flex-shrink-0 shadow-sm rounded-xl overflow-hidden ring-1 hover:shadow-md hover:shadow-teal-100/30 ${isDark ? "ring-slate-700 hover:ring-teal-700" : "ring-slate-200 hover:ring-teal-200"}`}>
                      <img src={optimizeCloudinaryUrl(banner.imageUrl)} alt={banner.altText || "Banner"} loading="lazy" decoding="async" className="h-[60px] sm:h-[80px] md:h-[120px] w-auto max-w-[200px] sm:max-w-[300px] md:max-w-[400px] object-cover" />
                    </span>
                  ))}
                  {banners.map((banner, i) => (
                    <span key={`a2-${banner.id}-${i}`} className={`hover:scale-[1.04] transition-all duration-300 cursor-pointer flex-shrink-0 shadow-sm rounded-xl overflow-hidden ring-1 hover:shadow-md hover:shadow-teal-100/30 ${isDark ? "ring-slate-700 hover:ring-teal-700" : "ring-slate-200 hover:ring-teal-200"}`}>
                      <img src={optimizeCloudinaryUrl(banner.imageUrl)} alt={banner.altText || "Banner"} decoding="async" className="h-[80px] md:h-[120px] w-auto max-w-[300px] md:max-w-[400px] object-cover" />
                    </span>
                  ))}
                </>
              ) : (
                [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => (
                  <span key={`dummy-a-${i}`} className="grayscale opacity-50 hover:grayscale-0 hover:opacity-100 hover:scale-110 transition-all duration-300 cursor-pointer flex-shrink-0">
                    <img src={`https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&q=80&w=200&h=100`} alt="Brand Logo" className="h-[50px] w-auto object-cover rounded-md" />
                  </span>
                ))
              )}
            </div>
            <div className="absolute top-0 py-2 animate-marquee2 flex items-center gap-6 md:gap-16 pr-6 md:pr-16 shrink-0 w-max group-hover:[animation-play-state:paused]">
              {banners.length > 0 ? (
                <>
                  {banners.map((banner, i) => (
                    <span key={`b-${banner.id}-${i}`} className={`hover:scale-[1.04] transition-all duration-300 cursor-pointer flex-shrink-0 shadow-sm rounded-xl overflow-hidden ring-1 hover:shadow-md hover:shadow-teal-100/30 ${isDark ? "ring-slate-700 hover:ring-teal-700" : "ring-slate-200 hover:ring-teal-200"}`}>
                      <img src={optimizeCloudinaryUrl(banner.imageUrl)} alt={banner.altText || "Banner"} loading="lazy" decoding="async" className="h-[60px] sm:h-[80px] md:h-[120px] w-auto max-w-[200px] sm:max-w-[300px] md:max-w-[400px] object-cover" />
                    </span>
                  ))}
                  {banners.map((banner, i) => (
                    <span key={`b2-${banner.id}-${i}`} className={`hover:scale-[1.04] transition-all duration-300 cursor-pointer flex-shrink-0 shadow-sm rounded-xl overflow-hidden ring-1 hover:shadow-md hover:shadow-teal-100/30 ${isDark ? "ring-slate-700 hover:ring-teal-700" : "ring-slate-200 hover:ring-teal-200"}`}>
                      <img src={optimizeCloudinaryUrl(banner.imageUrl)} alt={banner.altText || "Banner"} decoding="async" className="h-[80px] md:h-[120px] w-auto max-w-[300px] md:max-w-[400px] object-cover" />
                    </span>
                  ))}
                </>
              ) : (
                [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => (
                  <span key={`dummy-b-${i}`} className="grayscale opacity-50 hover:grayscale-0 hover:opacity-100 hover:scale-110 transition-all duration-300 cursor-pointer flex-shrink-0">
                    <img src={`https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&q=80&w=200&h=100`} alt="Brand Logo" className="h-[50px] w-auto object-cover rounded-md" />
                  </span>
                ))
              )}
            </div>
          </div>
        </footer>
      </main>

      {/* Login Modal — ditampilkan saat guest klik aksi */}
      <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />

      {/* Subscription Modal — modal langganan & pembelian poin */}
      <SubscriptionModal
        isOpen={showSubscriptionModal}
        onClose={() => setShowSubscriptionModal(false)}
        currentPoints={points}
        onPurchaseSuccess={(newPoints) => setPoints(newPoints)}
        isDark={isDark}
      />

      {/* Mobile Left-Slide Sidebar Drawer */}
      <MobileSidebar
        isOpen={showMobileSidebar}
        onClose={() => setShowMobileSidebar(false)}
        displayName={displayName}
        isGuest={isGuest}
        isDark={isDark}
        points={points}
        activeView={activeView}
        onSelectView={(view) => {
          if (view === "menu") setActiveView("menu");
          else handleMenuClick(view);
        }}
        onToggleTheme={toggleTheme}
        onOpenCredits={() => setShowSubscriptionModal(true)}
        onOpenBugReport={() => setShowBugReportModal(true)}
        onLogin={() => setShowLoginModal(true)}
        onLogout={() => signOut({ callbackUrl: "/" })}
      />

      {/* Bug Report Modal — modal pelaporan bug */}
      <BugReportModal
        isOpen={showBugReportModal}
        onClose={() => setShowBugReportModal(false)}
        isDark={isDark}
      />
    </>
  );
}
