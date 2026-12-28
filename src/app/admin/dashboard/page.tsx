// src/app/admin/dashboard/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import { splitAliasesRaw } from "@/lib/splitAliases";

const ITEMS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 500;
const MAX_VISIBLE_ALIASES = 3;

interface Ingredient {
  id: string;
  name: string;
  aliases: string | null;
  type: string;
  functionalCategory: string;
  isKeyActive: boolean;
  isVerified: boolean;
  hasAiContext: boolean;
  productCount?: number;
}

interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface IngredientStats {
  total: number;
  verified: number;
}

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

function readSessionValue(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return sessionStorage.getItem(key) ?? fallback;
}

function getPaginationRange(
  currentPage: number,
  totalPages: number
): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: (number | "ellipsis")[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);

  return pages;
}

function formatCategory(cat: string): string {
  if (!cat) return "-";
  return cat
    .split("_")
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(" ");
}

function getTypeBadgeStyle(type: string): string {
  switch (type) {
    case "TOXIC":
      return "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/90 dark:border-rose-800/70";
    case "HARSH":
      return "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/90 dark:border-amber-800/70";
    case "BUFFER":
      return "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200/90 dark:border-sky-800/70";
    default:
      return "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700";
  }
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.025 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0 },
};

export default function AdminDashboard() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });
  const [stats, setStats] = useState<IngredientStats>({ total: 0, verified: 0 });
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [settledKey, setSettledKey] = useState("");

  // STATE FILTER, SORT, DEBOUNCE SEARCH & PAGINATION
  const [searchQuery, setSearchQuery] = useState(() =>
    readSessionValue("admin_search", "")
  );
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    readSessionValue("admin_search", "")
  );
  const [filterVerified, setFilterVerified] = useState(() =>
    readSessionValue("admin_verified", "ALL")
  );
  const [filterCategory, setFilterCategory] = useState(() =>
    readSessionValue("admin_category", "ALL")
  );
  const [sortBy, setSortBy] = useState(() =>
    readSessionValue("admin_sort", "NEWEST")
  );
  const [currentPage, setCurrentPage] = useState(() =>
    Math.max(1, Number.parseInt(readSessionValue("admin_page", "1"), 10) || 1)
  );

  // EVALUASI PROFIL & HAK AKSES DARI SESSION STORAGE
  const authState = useMemo(() => {
    if (!isHydrated) {
      return {
        status: "loading" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        isSuperAdmin: false,
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }

    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return {
        status: "unauthenticated" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        isSuperAdmin: false,
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }

    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const superAdminCheck = role === "SUPERADMIN";
      const isViewOnly = role === "VIEWER";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = permissions.includes("MANAGE_KAMUS");

      if (!superAdminCheck && !isViewOnly && !hasPermission) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          isViewer: isViewOnly,
          isSuperAdmin: superAdminCheck,
          hasBannerPermission: false,
          accessDeniedMessage:
            "Anda tidak memiliki wewenang untuk mengelola Kamus Bahan.",
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        isViewer: isViewOnly,
        isSuperAdmin: superAdminCheck,
        hasBannerPermission:
          superAdminCheck ||
          (role === "ADMIN" && permissions.includes("MANAGE_BENNER")),
        accessDeniedMessage: "",
      };
    } catch {
      return {
        status: "corrupt" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        isSuperAdmin: false,
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }
  }, [isHydrated]);

  const isAuthorized = authState.status === "authorized";

  // REDIRECT JIKA BELUM LOGIN / SESI RUSAK
  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    }
  }, [authState.status, router]);

  // DEBOUNCE SEARCH (0.5 detik)
  useEffect(() => {
    if (!isAuthorized) return;
    if (searchQuery === debouncedSearch) return;

    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearch, isAuthorized]);

  // SIMPAN FILTER, SORT & HALAMAN KE SESSION STORAGE
  useEffect(() => {
    if (!isHydrated) return;
    sessionStorage.setItem("admin_search", searchQuery);
    sessionStorage.setItem("admin_verified", filterVerified);
    sessionStorage.setItem("admin_category", filterCategory);
    sessionStorage.setItem("admin_sort", sortBy);
    sessionStorage.setItem("admin_page", String(currentPage));
  }, [
    searchQuery,
    filterVerified,
    filterCategory,
    sortBy,
    currentPage,
    isHydrated,
  ]);

  const requestKey = `${currentPage}|${debouncedSearch.trim()}|${filterVerified}|${filterCategory}|${sortBy}|${refreshNonce}`;
  const isFetching = isAuthorized && settledKey !== requestKey;

  // TARIK DATA PAGINATED DARI SERVER
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE),
      verified: filterVerified,
      category: filterCategory,
      sort: sortBy,
    });

    const trimmedSearch = debouncedSearch.trim();
    if (trimmedSearch) {
      params.set("search", trimmedSearch);
    }

    (async () => {
      try {
        const res = await fetch(`/api/ingredients?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.ok) {
          const json = await res.json();
          setIngredients(Array.isArray(json.data) ? json.data : []);
          if (json.pagination) {
            setPagination(json.pagination);
            if (json.pagination.page !== currentPage) {
              setCurrentPage(json.pagination.page);
            }
          }
          if (json.stats) {
            setStats(json.stats);
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil data:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingData(false);
          setSettledKey(requestKey);
        }
      }
    })();

    return () => controller.abort();
  }, [
    isAuthorized,
    currentPage,
    debouncedSearch,
    filterVerified,
    filterCategory,
    sortBy,
    refreshNonce,
    requestKey,
  ]);

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  const handleDelete = async (id: string, name: string) => {
    if (authState.isViewer) return;

    if (!window.confirm(`Yakin ingin menghapus "${name}"?`)) return;

    try {
      const res = await fetch(`/api/ingredients/${id}`, { method: "DELETE" });
      if (res.ok) {
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);
            await fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Unknown",
                adminEmail: profile.username || "Unknown",
                adminRole: profile.role,
                action: "DELETE",
                entity: "INGREDIENT",
                details: `Menghapus bahan: ${name}`,
              }),
            });
          } catch (e) {
            console.error("Gagal menyimpan log:", e);
          }
        }
        setRefreshNonce((n) => n + 1);
      } else {
        alert("Gagal menghapus bahan.");
      }
    } catch {
      alert("Terjadi kesalahan sistem.");
    }
  };

  const handleRowClick = (id: string) => {
    router.push(`/admin/dashboard/edit/${id}`);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setFilterVerified("ALL");
    setFilterCategory("ALL");
    setSortBy("NEWEST");
    setCurrentPage(1);
  };

  const hasActiveFilter =
    debouncedSearch.trim() !== "" ||
    filterVerified !== "ALL" ||
    filterCategory !== "ALL" ||
    sortBy !== "NEWEST";
  const isSearchPending = searchQuery !== debouncedSearch;

  const unverifiedCount = Math.max(0, stats.total - stats.verified);
  const verifiedPercent =
    stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 0;

  const startItem =
    pagination.totalItems === 0
      ? 0
      : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(
    pagination.page * pagination.limit,
    pagination.totalItems
  );
  const pageNumbers = getPaginationRange(
    pagination.page,
    pagination.totalPages
  );

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center p-4">
        <AccessDeniedModal
          isOpen={true}
          message={authState.accessDeniedMessage}
          onClose={() => router.push("/admin/login")}
        />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-mesh-bg relative overflow-x-clip p-3 sm:p-5 md:p-8">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 relative z-10">
        {/* HEADER & NAVIGASI TERPUSAT */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Kamus Bahan Utama"
          subtitle="Kelola database bahan terverifikasi untuk logika Analyzer AI."
          hasBannerPermission={authState.hasBannerPermission}
          navBadges={{
            ingredientsTotal: stats.total,
            ingredientsVerified: stats.verified,
          }}
        />

        {/* RINGKASAN STATISTIK MINIMALIS (KLIKABEL SEBAGAI FILTER CEPAT) */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => {
              setFilterVerified("ALL");
              setCurrentPage(1);
            }}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
              filterVerified === "ALL"
                ? "bg-white dark:bg-slate-900 border-teal-400/90 dark:border-teal-600 shadow-sm ring-2 ring-teal-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Total Bahan
              </span>
              <AppIcon name="books" size={16} className="hidden sm:inline-block" />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {stats.total}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Tercatat di kamus induk
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterVerified("VERIFIED");
              setCurrentPage(1);
            }}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
              filterVerified === "VERIFIED"
                ? "bg-white dark:bg-slate-900 border-emerald-400/90 dark:border-emerald-600 shadow-sm ring-2 ring-emerald-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider truncate">
                Ditinjau
              </span>
              <AppIcon name="check" size={16} className="hidden sm:inline-block" />
            </div>
            <div className="flex items-baseline gap-1.5 mt-1">
              <p className="text-lg sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums leading-none">
                {stats.verified}
              </p>
              <span className="text-[10px] sm:text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80">
                ({verifiedPercent}%)
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Terverifikasi manual
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterVerified("UNVERIFIED");
              setCurrentPage(1);
            }}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
              filterVerified === "UNVERIFIED"
                ? "bg-white dark:bg-slate-900 border-amber-400/90 dark:border-amber-600 shadow-sm ring-2 ring-amber-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-800"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider truncate">
                Tertunda
              </span>
              <AppIcon name="clock" size={16} className="hidden sm:inline-block" />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {unverifiedCount}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Menunggu tinjauan admin
            </p>
          </button>
        </div>

        {/* KARTU UTAMA: TOOLBAR TERPADU + TABEL BAHAN */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 overflow-hidden"
        >
          {/* BARIS JUDUL & AKSI UTAMA */}
          <div className="p-4 sm:px-6 sm:pt-5 sm:pb-4 border-b border-slate-100 dark:border-slate-800 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  Daftar Bahan INCI
                </h2>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                  {pagination.totalItems} hasil
                </span>
                {isFetching && !isLoadingData && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 shrink-0">
                    <span className="w-2.5 h-2.5 border-2 border-teal-600 dark:border-teal-400 border-t-transparent rounded-full animate-spin" />
                    Memuat
                  </span>
                )}
              </div>

              {!authState.isViewer && (
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/admin/dashboard/downloadfile"
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Ekspor</span>
                  </Link>
                  <Link
                    href="/admin/dashboard/create"
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#111827] hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white shadow-xs transition-all inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                    <span>Tambah Bahan</span>
                  </Link>
                </div>
              )}
            </div>

            {/* BARIS PENCARIAN + FILTER TERPADU (PROPORSIONAL & MINIMALIS) */}
            <div className="flex flex-col lg:flex-row gap-2.5">
              {/* Input Cari */}
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari nama INCI atau alias..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-4 focus:ring-teal-500/10 outline-none transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    title="Hapus pencarian"
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 w-6 h-6 flex items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    {isSearchPending ? (
                      <span className="w-3 h-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <X className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {/* 3 Dropdown Filter + Reset */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex items-center gap-2 shrink-0">
                <select
                  id="filterVerified"
                  aria-label="Status Verifikasi"
                  value={filterVerified}
                  onChange={(e) => {
                    setFilterVerified(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:border-teal-500 cursor-pointer"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="VERIFIED">Sudah Ditinjau</option>
                  <option value="UNVERIFIED">Belum Ditinjau</option>
                </select>

                <select
                  id="filterCategory"
                  aria-label="Kategori Logika"
                  value={filterCategory}
                  onChange={(e) => {
                    setFilterCategory(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:border-teal-500 cursor-pointer"
                >
                  <option value="ALL">Semua Kategori</option>
                  <option value="HERO">Bintang Utama</option>
                  <option value="BASIC">Standar (Basic)</option>
                  <option value="HARSH">Keras (Harsh)</option>
                  <option value="BUFFER">Penenang (Buffer)</option>
                  <option value="TOXIC">Berbahaya (Toxic)</option>
                </select>

                <select
                  id="sortBy"
                  aria-label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="col-span-2 sm:col-span-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:border-teal-500 cursor-pointer"
                >
                  <option value="NEWEST">Terbaru ke Terlama</option>
                  <option value="OLDEST">Terlama ke Terbaru</option>
                  <option value="A_Z">Abjad A – Z</option>
                  <option value="Z_A">Abjad Z – A</option>
                </select>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    title="Reset semua filter"
                    className="col-span-2 sm:col-span-3 lg:col-span-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* KONTEN TABEL */}
          <div className="p-4 sm:p-6">
            {isLoadingData ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <div className="w-9 h-9 border-3 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-semibold">
                  Memuat daftar bahan...
                </p>
              </div>
            ) : stats.total === 0 ? (
              <div className="text-center py-20 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2.5">
                <AppIcon name="folder" size={38} className="mx-auto opacity-75" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  Kamus bahan masih kosong
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tambahkan bahan pertama untuk mulai mengisi kamus induk.
                </p>
              </div>
            ) : ingredients.length === 0 ? (
              <div className="text-center py-20 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                <AppIcon name="search" size={36} className="mx-auto opacity-75" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  Tidak ada bahan yang cocok dengan filter ini
                </p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <>
                <div
                  className={`overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200/90 dark:border-slate-800 transition-opacity duration-200 ${
                    isFetching ? "opacity-60 pointer-events-none" : "opacity-100"
                  }`}
                >
                  <table className="w-full text-left text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    <thead className="bg-slate-50 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/90 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3 whitespace-nowrap w-[108px] sticky left-0 z-20 bg-slate-50 dark:bg-slate-800">
                          Status
                        </th>
                        <th className="px-4 py-3 whitespace-nowrap sticky left-[108px] z-20 bg-slate-50 dark:bg-slate-800 shadow-[4px_0_10px_rgba(0,0,0,0.03)]">
                          Nama Bahan (INCI)
                        </th>
                        <th className="px-4 py-3 whitespace-nowrap">Alias</th>
                        <th className="px-4 py-3 whitespace-nowrap">Kategori</th>
                        <th className="px-4 py-3 whitespace-nowrap">Fungsi</th>
                        <th className="px-4 py-3 whitespace-nowrap text-center">
                          Produk
                        </th>
                        <th className="px-4 py-3 whitespace-nowrap text-right sticky right-0 z-20 bg-slate-50 dark:bg-slate-800 shadow-[-4px_0_10px_rgba(0,0,0,0.03)]">
                          Aksi
                        </th>
                      </tr>
                    </thead>

                    <motion.tbody
                      key={`${pagination.page}-${debouncedSearch}-${filterVerified}-${filterCategory}-${sortBy}`}
                      variants={containerVariants}
                      initial="hidden"
                      animate="visible"
                      className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900"
                    >
                      {ingredients.map((item) => {
                        const aliases = item.aliases
                          ? splitAliasesRaw(item.aliases)
                          : [];
                        const visibleAliases = aliases.slice(
                          0,
                          MAX_VISIBLE_ALIASES
                        );
                        const hiddenAliasCount = Math.max(
                          0,
                          aliases.length - MAX_VISIBLE_ALIASES
                        );

                        // Latar solid pada kolom sticky agar teks tidak tembus saat scroll horizontal
                        const stickyBgClass = item.isVerified
                          ? "bg-[#f2fdf7] dark:bg-[#092019] group-hover:bg-[#e7faef] dark:group-hover:bg-[#0d2a21]"
                          : "bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800";

                        return (
                          <motion.tr
                            variants={itemVariants}
                            key={item.id}
                            onClick={() => handleRowClick(item.id)}
                            className={`cursor-pointer transition-colors group ${
                              item.isVerified
                                ? "bg-[#f2fdf7] dark:bg-[#092019] hover:bg-[#e7faef] dark:hover:bg-[#0d2a21]"
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/80"
                            }`}
                          >
                            {/* STATUS */}
                            <td
                              className={`px-4 py-3.5 sticky left-0 z-10 transition-colors ${stickyBgClass}`}
                            >
                              {item.isVerified ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black tracking-wide uppercase bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                                  <Check className="w-3 h-3" strokeWidth={3} />
                                  Ditinjau
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                  <Clock className="w-3 h-3" />
                                  Tertunda
                                </span>
                              )}
                            </td>

                            {/* NAMA INCI */}
                            <td
                              className={`px-4 py-3.5 font-bold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors capitalize sticky left-[108px] z-10 shadow-[4px_0_10px_rgba(0,0,0,0.03)] ${stickyBgClass}`}
                            >
                              <div className="flex flex-wrap items-center gap-1.5 min-w-[150px] max-w-[240px] whitespace-normal break-words leading-snug">
                                <span>{item.name}</span>
                                {item.hasAiContext && !item.isVerified && (
                                  <span
                                    title="Diperkaya oleh AI"
                                    className="inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 text-[9px] px-1.5 py-0.5 rounded-md font-black uppercase tracking-wider whitespace-nowrap"
                                  >
                                    <AppIcon name="robot" size={10} />
                                    AI
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* ALIAS (MAKS 3 CHIP + SISA AGAR TINGGI BARIS RAPI) */}
                            <td className="px-4 py-3.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {aliases.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1 min-w-[140px] max-w-[230px]">
                                  {visibleAliases.map((alias, i) => (
                                    <span
                                      key={i}
                                      className="px-2 py-0.5 rounded-md bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 truncate max-w-[140px]"
                                      title={alias}
                                    >
                                      {alias}
                                    </span>
                                  ))}
                                  {hiddenAliasCount > 0 && (
                                    <span
                                      title={aliases
                                        .slice(MAX_VISIBLE_ALIASES)
                                        .join(", ")}
                                      className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-[10px]"
                                    >
                                      +{hiddenAliasCount}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-600">
                                  —
                                </span>
                              )}
                            </td>

                            {/* KATEGORI LOGIKA */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {item.isKeyActive ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black tracking-wide px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/90 dark:border-teal-800">
                                  <AppIcon name="star" size={11} />
                                  BINTANG UTAMA
                                </span>
                              ) : (
                                <span
                                  className={`inline-flex items-center text-[10px] font-black tracking-wide px-2.5 py-1 rounded-full border ${getTypeBadgeStyle(
                                    item.type
                                  )}`}
                                >
                                  {item.type}
                                </span>
                              )}
                            </td>

                            {/* FUNGSI UTAMA */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                                {formatCategory(item.functionalCategory)}
                              </span>
                            </td>

                            {/* DIPAKAI DI PRODUK */}
                            <td className="px-4 py-3.5 text-center whitespace-nowrap">
                              {(item.productCount ?? 0) > 0 ? (
                                <span
                                  title={`Terhubung ke ${item.productCount} produk katalog`}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 tabular-nums"
                                >
                                  <AppIcon name="cart" size={12} />
                                  {item.productCount}
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                                  0
                                </span>
                              )}
                            </td>

                            {/* AKSI */}
                            <td
                              className={`px-4 py-3.5 text-right whitespace-nowrap sticky right-0 z-10 shadow-[-4px_0_10px_rgba(0,0,0,0.03)] transition-colors ${stickyBgClass}`}
                            >
                              {!authState.isViewer ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDelete(item.id, item.name);
                                  }}
                                  title={`Hapus ${item.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 dark:hover:text-white border border-rose-200/70 dark:border-rose-900/60 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Hapus</span>
                                </button>
                              ) : (
                                <span className="text-[10px] font-semibold text-slate-400 italic">
                                  Pantau
                                </span>
                              )}
                            </td>
                          </motion.tr>
                        );
                      })}
                    </motion.tbody>
                  </table>
                </div>

                {/* PAGINASI */}
                <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Menampilkan{" "}
                    <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                      {startItem}–{endItem}
                    </span>{" "}
                    dari{" "}
                    <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                      {pagination.totalItems}
                    </span>{" "}
                    bahan
                  </p>

                  {pagination.totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        disabled={pagination.page <= 1 || isFetching}
                        onClick={() =>
                          setCurrentPage((p) => Math.max(1, p - 1))
                        }
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Sebelumnya</span>
                      </button>

                      {pageNumbers.map((entry, idx) =>
                        entry === "ellipsis" ? (
                          <span
                            key={`ellipsis-${idx}`}
                            className="px-1.5 py-1.5 text-xs font-bold text-slate-400 dark:text-slate-500 select-none"
                          >
                            …
                          </span>
                        ) : (
                          <button
                            key={entry}
                            type="button"
                            disabled={isFetching}
                            onClick={() => setCurrentPage(entry)}
                            aria-current={
                              entry === pagination.page ? "page" : undefined
                            }
                            className={`min-w-[32px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors tabular-nums cursor-pointer ${
                              entry === pagination.page
                                ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-xs"
                                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                            } disabled:cursor-not-allowed`}
                          >
                            {entry}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        disabled={
                          pagination.page >= pagination.totalPages || isFetching
                        }
                        onClick={() =>
                          setCurrentPage((p) =>
                            Math.min(pagination.totalPages, p + 1)
                          )
                        }
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span className="hidden sm:inline">Berikutnya</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
