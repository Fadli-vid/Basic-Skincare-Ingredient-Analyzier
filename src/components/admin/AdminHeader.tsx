// src/components/admin/AdminHeader.tsx
// Single Source of Truth untuk Header + Bilah Navigasi Utama seluruh lingkungan Admin SkinTech
"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, LogOut } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";

export interface AdminNavBadges {
  ingredientsTotal?: number;
  ingredientsVerified?: number;
  unknownCount?: number;
  mismatchCount?: number;
  pendingProductsCount?: number;
  productsTotal?: number;
  reviewsTotal?: number;
}

interface AdminHeaderProps {
  adminName: string;
  adminRole: string;
  onLogout: () => void;
  title?: string;
  subtitle?: string;
  /** Tampilkan bilah navigasi utama admin (default: otomatis tampil hanya di halaman utama admin, tersembunyi di sub-halaman) */
  showNav?: boolean;
  /** Override izin kelola banner jika sudah dihitung halaman (opsional; otomatis dibaca dari sessionStorage) */
  hasBannerPermission?: boolean;
  /** Lencana penghitung real-time opsional pada tab yang relevan */
  navBadges?: AdminNavBadges;
}

const MAIN_ADMIN_PATHS = new Set([
  "/admin/dashboard",
  "/admin/reportbahan",
  "/admin/products",
  "/admin/products/review",
  "/admin/benner",
  "/admin/pusat-ai",
  "/admin/subscription",
  "/admin/management",
]);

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

const subscribeNoop = () => () => {};
const getSessionBannerPermissionSnapshot = () => {
  try {
    const raw = sessionStorage.getItem("adminProfile");
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      role?: string;
      permissions?: string[];
    };
    if (parsed.role === "SUPERADMIN") return true;
    return Array.isArray(parsed.permissions)
      ? parsed.permissions.includes("MANAGE_BENNER")
      : raw.includes("MANAGE_BENNER");
  } catch {
    return false;
  }
};
const getServerBannerPermissionSnapshot = () => false;

interface AdminNavItem {
  key:
    | "dashboard"
    | "reportbahan"
    | "products"
    | "review"
    | "benner"
    | "pusat-ai"
    | "subscription";
  href: string;
  label: string;
  icon: AppIconName;
  visible: boolean;
  isActive: (pathname: string) => boolean;
}

function getRoleBadgeStyle(role: string): string {
  switch (role.toUpperCase()) {
    case "SUPERADMIN":
      return "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/70";
    case "ADMIN":
      return "bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/70";
    default:
      return "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700";
  }
}

export default function AdminHeader({
  adminName,
  adminRole,
  onLogout,
  title,
  subtitle,
  showNav,
  hasBannerPermission,
  navBadges,
}: AdminHeaderProps) {
  const pathname = usePathname() || "";
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const shouldShowNav =
    showNav !== undefined ? showNav : MAIN_ADMIN_PATHS.has(normalizedPath);
  const hasHeading = Boolean(title?.trim() || subtitle?.trim());
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const sessionHasBannerPerm = useSyncExternalStore(
    subscribeNoop,
    getSessionBannerPermissionSnapshot,
    getServerBannerPermissionSnapshot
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

  const roleUpper = (adminRole || "").toUpperCase();
  const isSuperAdmin = roleUpper === "SUPERADMIN";
  const isAdminOrSuper = isSuperAdmin || roleUpper === "ADMIN";
  const canManageBanner =
    isSuperAdmin || (hasBannerPermission ?? sessionHasBannerPerm);
  const isManagementActive = pathname.startsWith("/admin/management");

  const navItems: AdminNavItem[] = [
    {
      key: "dashboard",
      href: "/admin/dashboard",
      label: "Kamus Bahan",
      icon: "books",
      visible: true,
      isActive: (p) => p.startsWith("/admin/dashboard"),
    },
    {
      key: "reportbahan",
      href: "/admin/reportbahan",
      label: "Pusat Tinjauan",
      icon: "question",
      visible: true,
      isActive: (p) => p.startsWith("/admin/reportbahan"),
    },
    {
      key: "products",
      href: "/admin/products",
      label: "Katalog Produk",
      icon: "cart",
      visible: true,
      isActive: (p) =>
        p.startsWith("/admin/products") && !p.startsWith("/admin/products/review"),
    },
    {
      key: "review",
      href: "/admin/products/review",
      label: "Moderasi Ulasan",
      icon: "star",
      visible: true,
      isActive: (p) => p.startsWith("/admin/products/review"),
    },
    {
      key: "benner",
      href: "/admin/benner",
      label: "Kelola Banner",
      icon: "picture",
      visible: canManageBanner,
      isActive: (p) => p.startsWith("/admin/benner"),
    },
    {
      key: "pusat-ai",
      href: "/admin/pusat-ai",
      label: "Pusat AI",
      icon: "brain",
      visible: isAdminOrSuper,
      isActive: (p) => p.startsWith("/admin/pusat-ai"),
    },
    {
      key: "subscription",
      href: "/admin/subscription",
      label: "Langganan",
      icon: "creditCard",
      visible: isSuperAdmin,
      isActive: (p) => p.startsWith("/admin/subscription"),
    },
  ];

  const renderTabBadges = (item: AdminNavItem, active: boolean) => {
    if (!navBadges) return null;

    if (
      item.key === "dashboard" &&
      (navBadges.ingredientsTotal !== undefined ||
        navBadges.ingredientsVerified !== undefined)
    ) {
      return (
        <span className="inline-flex items-center gap-1 ml-0.5">
          {navBadges.ingredientsTotal !== undefined && (
            <span
              title="Total Bahan"
              className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                active
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {navBadges.ingredientsTotal}
            </span>
          )}
          {navBadges.ingredientsVerified !== undefined && (
            <span
              title="Bahan Terverifikasi"
              className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-500 text-white tabular-nums"
            >
              <Check className="w-2.5 h-2.5" strokeWidth={3} />
              {navBadges.ingredientsVerified}
            </span>
          )}
        </span>
      );
    }

    if (
      item.key === "reportbahan" &&
      (navBadges.unknownCount !== undefined ||
        navBadges.mismatchCount !== undefined ||
        navBadges.pendingProductsCount !== undefined)
    ) {
      return (
        <span className="inline-flex items-center gap-1 ml-0.5">
          {navBadges.unknownCount !== undefined && (
            <span
              title="Laporan Sistem (Bahan Asing)"
              className={`inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                active
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              }`}
            >
              <AppIcon name="robot" size={11} />
              {navBadges.unknownCount}
            </span>
          )}
          {navBadges.mismatchCount !== undefined && (
            <span
              title="Laporan Pengguna (Keluhan Bahan)"
              className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-md bg-rose-500 text-white tabular-nums"
            >
              <AppIcon name="user" size={11} />
              {navBadges.mismatchCount}
            </span>
          )}
          {navBadges.pendingProductsCount !== undefined && (
            <span
              title="Antrean Produk Baru"
              className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-md bg-sky-500 text-white tabular-nums"
            >
              <AppIcon name="cart" size={11} />
              {navBadges.pendingProductsCount}
            </span>
          )}
        </span>
      );
    }

    if (item.key === "products" && navBadges.productsTotal !== undefined) {
      return (
        <span
          title="Total Produk Katalog"
          className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ml-0.5 ${
            active
              ? "bg-white/20 text-white"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          {navBadges.productsTotal}
        </span>
      );
    }

    if (item.key === "review" && navBadges.reviewsTotal !== undefined) {
      return (
        <span
          title="Total Ulasan"
          className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ml-0.5 ${
            active
              ? "bg-white/20 text-white"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          {navBadges.reviewsTotal}
        </span>
      );
    }

    return null;
  };

  return (
    <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 relative overflow-hidden transition-colors">
      {/* Garis Aksen Gradien Khas SkinTech */}
      <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

      {/* BARIS ATAS: LOGO SKINTECH, JUDUL HALAMAN (OPSIONAL), & AKSI ADMIN */}
      <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        {/* Kiri: Logo + Identitas Halaman */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
          <Link
            href="/admin/dashboard"
            aria-label="SkinTech Admin Dashboard"
            title="SkinTech Admin Dashboard"
            className="relative w-[112px] sm:w-[132px] h-9 sm:h-10 overflow-hidden flex items-center shrink-0 rounded-xl hover:opacity-85 transition-opacity"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/SkinTech%20Skincare%20Science%20Logo.png"
              alt="SkinTech"
              className="absolute -top-[27px] sm:-top-[31px] left-1/2 -translate-x-1/2 h-[96px] sm:h-[112px] w-auto max-w-none select-none pointer-events-none"
            />
          </Link>

          {hasHeading && (
            <>
              <div className="h-7 w-px bg-slate-200 dark:bg-slate-700/80 shrink-0 hidden sm:block" />

              <div className="min-w-0 flex-1">
                {title?.trim() && (
                  <h1 className="text-sm sm:text-base md:text-lg font-black text-slate-900 dark:text-slate-100 leading-tight truncate">
                    {title}
                  </h1>
                )}
                {subtitle?.trim() && (
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        {/* Kanan: Theme Toggle, Profil Admin, Manajemen Akun, & Keluar */}
        <div className="flex items-center justify-between lg:justify-end gap-2.5 sm:gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
          {/* Info Admin */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0">
              <AppIcon name="user" size={16} />
            </div>
            <div className="leading-tight shrink-0">
              <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {adminName || "Admin"}
              </p>
              <span
                className={`inline-block text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border mt-0.5 whitespace-nowrap ${getRoleBadgeStyle(
                  adminRole
                )}`}
              >
                {adminRole || "STAFF"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Dark/Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? "Aktifkan Mode Terang" : "Aktifkan Mode Gelap"}
              aria-label={isDark ? "Aktifkan Mode Terang" : "Aktifkan Mode Gelap"}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <AppIcon name={isDark ? "sun" : "moon"} size={18} />
            </button>

            {/* Tombol Manajemen Akun (Khusus Superadmin) */}
            {isSuperAdmin && (
              <Link
                href="/admin/management"
                title="Manajemen Akun Administrator"
                className={`px-3 py-2 rounded-xl font-bold text-xs transition-all border inline-flex items-center gap-1.5 shrink-0 ${
                  isManagementActive
                    ? "bg-violet-600 text-white border-violet-600 shadow-xs"
                    : "bg-violet-50/80 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/70 hover:bg-violet-100 dark:hover:bg-violet-900/50"
                }`}
              >
                <AppIcon name="crown" size={14} />
                <span className="hidden md:inline">Manajemen Akun</span>
              </Link>
            )}

            {/* Tombol Logout */}
            <button
              type="button"
              onClick={onLogout}
              title="Keluar dari Panel Admin"
              className="px-3 sm:px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 dark:hover:text-white border border-rose-200/80 dark:border-rose-800/70 font-bold text-xs transition-all inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </div>

      {/* BARIS BAWAH: BILAH NAVIGASI UTAMA TERPUSAT (HANYA DI HALAMAN UTAMA ADMIN) */}
      {shouldShowNav && (
        <nav
          aria-label="Navigasi Panel Admin"
          className="px-3 py-2.5 sm:px-6 bg-slate-50/75 dark:bg-slate-950/45 border-t border-slate-100 dark:border-slate-800/80"
        >
          <div
            className="flex flex-nowrap overflow-x-auto md:flex-wrap items-center gap-1.5 scrollbar-hide"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const active = item.isActive(pathname);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                      active
                        ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/85 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <AppIcon name={item.icon} size={15} />
                    <span>{item.label}</span>
                    {renderTabBadges(item, active)}
                  </Link>
                );
              })}
          </div>
        </nav>
      )}
    </header>
  );
}
