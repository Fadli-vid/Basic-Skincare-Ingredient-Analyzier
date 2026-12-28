// src/app/admin/login/page.tsx
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";

const subscribeTheme = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("skintech-theme-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("skintech-theme-change", callback);
  };
};
const getThemeSnapshot = () => localStorage.getItem("theme") === "dark";
const getServerThemeSnapshot = () => false;

export default function AdminLogin() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }, [isDark]);

  const toggleTheme = () => {
    localStorage.setItem("theme", isDark ? "light" : "dark");
    window.dispatchEvent(new Event("skintech-theme-change"));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (res.ok) {
        sessionStorage.setItem("adminProfile", JSON.stringify(data.user));
        sessionStorage.setItem("isAdminAuth", "true");

        // --- LOG ACTION ---
        try {
          const loginTime = new Date().toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
          });
          const loginDate = new Date().toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          });
          await fetch("/api/admin/log", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              adminName: data.user.username || "Unknown",
              adminEmail: data.user.username || "Unknown",
              adminRole: data.user.role,
              action: "LOGIN",
              entity: "AUTH",
              details: `Berhasil masuk ke dalam sistem pada tanggal ${loginDate} jam ${loginTime}`,
            }),
          });
        } catch (e) {
          console.error("Gagal menyimpan log login:", e);
        }
        // --- END LOG ACTION ---

        // ==========================================================
        // SMART REDIRECT: Melempar admin sesuai dengan hak aksesnya
        // ==========================================================
        const role = data.user.role;
        const permissions = data.user.permissions || [];

        if (
          role === "SUPERADMIN" ||
          role === "VIEWER" ||
          permissions.includes("MANAGE_KAMUS")
        ) {
          router.push("/admin/dashboard");
        } else if (permissions.includes("MANAGE_TINJAUAN")) {
          router.push("/admin/reportbahan");
        } else if (permissions.includes("MANAGE_KATALOG")) {
          router.push("/admin/products");
        } else if (permissions.includes("MANAGE_ULASAN")) {
          router.push("/admin/products/review");
        } else {
          setLoginError(
            "Akun Anda belum diberikan hak akses ruangan manapun oleh Superadmin."
          );
          sessionStorage.clear();
        }
      } else {
        setLoginError(data.message || "ID atau Password salah!");
      }
    } catch {
      setLoginError("Terjadi kesalahan pada koneksi server. Coba lagi.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen gradient-mesh-bg flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden">
      {/* BAR UTILITAS ATAS: KEMBALI KE BERANDA & TOGGLE TEMA */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between relative z-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 shadow-xs transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Beranda</span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          title={isDark ? "Mode Terang" : "Mode Gelap"}
          aria-label={isDark ? "Mode Terang" : "Mode Gelap"}
          className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 hover:border-teal-300 dark:hover:border-teal-700 shadow-xs transition-all cursor-pointer"
        >
          <AppIcon name={isDark ? "sun" : "moon"} size={18} />
        </button>
      </div>

      {/* KARTU FORMULIR LOGIN */}
      <div className="flex-1 flex items-center justify-center py-6">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="relative z-10 w-full max-w-md"
        >
          <form
            onSubmit={handleLogin}
            className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-6 sm:p-9 rounded-3xl shadow-xl shadow-teal-900/5 dark:shadow-slate-950/50 border border-slate-200/80 dark:border-slate-800 space-y-6 relative overflow-hidden"
          >
            {/* Aksen Gradien Khas SkinTech di Bagian Atas */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

            {/* HEADER: LOGO SKINTECH + BADGE PORTAL ADMIN */}
            <div className="text-center space-y-3 pt-1">
              <div className="flex justify-center">
                <div className="relative w-[176px] h-12 overflow-hidden flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/SkinTech%20Skincare%20Science%20Logo.png"
                    alt="SkinTech"
                    className="absolute -top-[38px] left-1/2 -translate-x-1/2 h-[140px] w-auto max-w-none select-none pointer-events-none"
                  />
                </div>
              </div>

              <div className="flex justify-center">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black tracking-wide bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70">
                  <AppIcon name="shield" size={13} />
                  <span>Portal Administrator</span>
                </span>
              </div>

              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                  Masuk ke Pusat Kendali
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                  Kelola kamus bahan, produk katalog, &amp; konfigurasi AI SkinTech.
                </p>
              </div>
            </div>

            {/* ALERT ERROR */}
            <AnimatePresence>
              {loginError && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: "auto", y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  className="p-3.5 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-bold rounded-2xl border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5"
                >
                  <AppIcon name="warning" size={16} className="mt-0.5 shrink-0" />
                  <span className="leading-snug">{loginError}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* INPUT CREDENTIALS */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-username"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider pl-1"
                >
                  ID Administrator
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <AppIcon name="user" size={18} />
                  </div>
                  <input
                    id="admin-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 outline-none text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-4 focus:ring-teal-500/10 transition-all"
                    placeholder="Masukkan ID Anda"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider pl-1"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <AppIcon name="lock" size={18} />
                  </div>
                  <input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-11 pr-11 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 outline-none text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-4 focus:ring-teal-500/10 transition-all"
                    placeholder="••••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* TOMBOL SUBMIT */}
            <button
              type="submit"
              disabled={isLoading || !username.trim() || !password}
              className="w-full py-3.5 px-5 bg-[#111827] hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-bold rounded-2xl shadow-lg shadow-slate-900/15 dark:shadow-teal-950/30 transition-all active:scale-[0.99] disabled:opacity-55 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer group"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <span>Masuk ke Dasbor</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </>
              )}
            </button>

            {/* CATATAN KEAMANAN RINGKAS */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              <AppIcon name="shield" size={13} />
              <span>Akses terbatas · Aktivitas login tercatat pada audit log</span>
            </div>
          </form>
        </motion.div>
      </div>

      {/* SPACER BAWAH AGAR KARTU SEIMBANG VERTIKAL */}
      <div className="h-9" aria-hidden="true" />
    </div>
  );
}
