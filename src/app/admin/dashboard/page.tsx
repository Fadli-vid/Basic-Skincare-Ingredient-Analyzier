// src/app/admin/dashboard/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";
import { splitAliasesRaw } from "@/lib/splitAliases";

const ITEMS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 500;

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

function getPaginationRange(currentPage: number, totalPages: number): (number | "ellipsis")[] {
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

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.03 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 8 },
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
  const [searchQuery, setSearchQuery] = useState(() => readSessionValue("admin_search", ""));
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    readSessionValue("admin_search", "")
  );
  const [filterVerified, setFilterVerified] = useState(() =>
    readSessionValue("admin_verified", "ALL")
  );
  const [filterCategory, setFilterCategory] = useState(() =>
    readSessionValue("admin_category", "ALL")
  );
  const [sortBy, setSortBy] = useState(() => readSessionValue("admin_sort", "NEWEST"));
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
          accessDeniedMessage: "Anda tidak memiliki wewenang untuk mengelola Kamus Bahan.",
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        isViewer: isViewOnly,
        isSuperAdmin: superAdminCheck,
        hasBannerPermission:
          superAdminCheck || (role === "ADMIN" && permissions.includes("MANAGE_BENNER")),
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
  }, [searchQuery, filterVerified, filterCategory, sortBy, currentPage, isHydrated]);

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
        // Picu reload halaman aktif agar slot tabel & badge statistik tetap sinkron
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
    debouncedSearch.trim() !== "" || filterVerified !== "ALL" || filterCategory !== "ALL";
  const isSearchPending = searchQuery !== debouncedSearch;

  const startItem =
    pagination.totalItems === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(pagination.page * pagination.limit, pagination.totalItems);
  const pageNumbers = getPaginationRange(pagination.page, pagination.totalPages);

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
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
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-blue-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 relative overflow-hidden p-4 md:p-8 lg:p-12">
      <div className="max-w-7xl mx-auto space-y-8 relative z-10">
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Admin Control Panel"
          subtitle="Kelola database bahan untuk logika Analyzer AI."
        />

        {/* Menu Navigasi Utama */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          className="flex flex-nowrap overflow-x-auto gap-2 pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible md:flex-wrap md:pb-0 custom-scrollbar"
        >
          <div className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg flex items-center gap-2 transition-all bg-slate-900 text-white shadow-md cursor-default">
            <span>📚 Kamus Bahan Utama</span>
            <div className="flex gap-1 ml-1">
              <span
                title="Total Bahan"
                className="bg-slate-700 text-white text-[10px] px-2 py-0.5 rounded-md transition-all duration-300"
              >
                {stats.total}
              </span>
              <span
                title="Bahan Terverifikasi"
                className="bg-emerald-500 text-white text-[10px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all duration-300"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                </svg>
                {stats.verified}
              </span>
            </div>
          </div>

          <Link
            href="/admin/reportbahan"
            className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <span>❓ Pusat Tinjauan</span>
          </Link>

          <Link
            href="/admin/products"
            className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <span>🛒 Katalog Produk</span>
          </Link>

          <Link
            href="/admin/products/review"
            className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <span>⭐ Moderasi Ulasan</span>
          </Link>

          {authState.hasBannerPermission && (
            <Link
              href="/admin/benner"
              className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
            >
              <span>🖼️ Kelola Banner</span>
            </Link>
          )}

          {(authState.isSuperAdmin || authState.adminRole === "ADMIN") && (
            <Link
              href="/admin/pusat-ai"
              className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
            >
              <span>🧠 Pusat AI</span>
            </Link>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="bg-white dark:bg-slate-900 min-h-[500px] p-6 md:p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700"
        >
          <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-4 mb-6">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Daftar Bahan Terverifikasi
              </h2>
              {isFetching && !isLoadingData && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                  <span className="w-2.5 h-2.5 border-2 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full animate-spin"></span>
                  Memuat...
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-72">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
                <input
                  type="text"
                  placeholder="Cari nama atau alias..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-blue-600 outline-none transition-all shadow-inner"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    title="Hapus pencarian"
                    aria-label="Hapus pencarian"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    {isSearchPending ? (
                      <span className="w-3 h-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      "✕"
                    )}
                  </button>
                )}
              </div>

              {!authState.isViewer && (
                <>
                  <Link
                    href="/admin/dashboard/downloadfile"
                    className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
                  >
                    <span>📥</span> Ekspor
                  </Link>
                  <Link
                    href="/admin/dashboard/create"
                    className="bg-slate-900 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-black transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <span>✨</span> Tambah Baru
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8 p-4 bg-slate-100 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="filterVerified"
                className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
              >
                Status Verifikasi
              </label>
              <select
                id="filterVerified"
                aria-label="Status Verifikasi"
                value={filterVerified}
                onChange={(e) => {
                  setFilterVerified(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-sm"
              >
                <option value="ALL">Semua Status</option>
                <option value="VERIFIED">✅ Sudah Ditinjau</option>
                <option value="UNVERIFIED">⏳ Belum Ditinjau</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="filterCategory"
                className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
              >
                Kategori Logika
              </label>
              <select
                id="filterCategory"
                aria-label="Kategori Logika"
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-sm"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="HERO">⭐ Bintang Utama</option>
                <option value="BASIC">Standar (Basic)</option>
                <option value="HARSH">Keras (Harsh)</option>
                <option value="BUFFER">Penenang (Buffer)</option>
                <option value="TOXIC">Berbahaya (Toxic)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="sortBy"
                className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
              >
                Urutkan Berdasarkan
              </label>
              <select
                id="sortBy"
                aria-label="Urutkan Berdasarkan"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-sm"
              >
                <option value="NEWEST">⏳ Tanggal: Terbaru ke Terlama</option>
                <option value="OLDEST">🕰️ Tanggal: Terlama ke Terbaru</option>
                <option value="A_Z">🔤 Abjad: A - Z</option>
                <option value="Z_A">🔠 Abjad: Z - A</option>
              </select>
            </div>
          </div>

          {isLoadingData ? (
            <div className="flex flex-col items-center justify-center py-20 opacity-50">
              <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-800 border-t-blue-600 rounded-full animate-spin mb-4"></div>
              <p className="text-slate-500 dark:text-slate-400 font-medium animate-pulse">
                Memuat data dari server...
              </p>
            </div>
          ) : stats.total === 0 ? (
            <div className="text-center py-24 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <span className="text-4xl block mb-3 opacity-50">📂</span>
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                Tabel kosong. Belum ada bahan yang ditambahkan.
              </p>
            </div>
          ) : ingredients.length === 0 ? (
            <div className="text-center py-24 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
              <span className="text-4xl block opacity-50">🔍</span>
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                Tidak ada bahan yang cocok dengan filter ini.
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-slate-900 dark:bg-slate-700 text-white hover:bg-black dark:hover:bg-slate-600 transition-colors"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            <>
              <div
                className={`overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-opacity duration-200 ${
                  isFetching ? "opacity-60 pointer-events-none" : "opacity-100"
                }`}
              >
                <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-4 whitespace-nowrap w-24 sticky left-0 z-20 bg-slate-100 dark:bg-slate-800">
                        Status
                      </th>
                      <th className="p-4 whitespace-nowrap sticky left-[96px] z-20 bg-slate-100 dark:bg-slate-800 shadow-[4px_0_10px_rgba(0,0,0,0.03)]">
                        Nama Bahan (INCI)
                      </th>
                      <th className="p-4 whitespace-nowrap">Alias</th>
                      <th className="p-4 whitespace-nowrap">Kategori Logika</th>
                      <th className="p-4 whitespace-nowrap">Fungsi Utama</th>
                      <th className="p-4 whitespace-nowrap text-center">Dipakai di</th>
                      <th className="p-4 whitespace-nowrap text-right sticky right-0 bg-slate-100 dark:bg-slate-800 shadow-[-4px_0_10px_rgba(0,0,0,0.03)] z-20">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <motion.tbody
                    key={`${pagination.page}-${debouncedSearch}-${filterVerified}-${filterCategory}-${sortBy}`}
                    variants={containerVariants}
                    initial="hidden"
                    animate="visible"
                    className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900"
                  >
                    {ingredients.map((item) => (
                      <motion.tr
                        variants={itemVariants}
                        key={item.id}
                        onClick={() => handleRowClick(item.id)}
                        className={`cursor-pointer transition-colors group ${
                          item.isVerified
                            ? "bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/50"
                            : "hover:bg-blue-50/50 dark:hover:bg-slate-800/50"
                        }`}
                      >
                        <td
                          className={`p-4 sticky left-0 z-10 ${
                            item.isVerified
                              ? "bg-emerald-50/60 dark:bg-emerald-950/30 group-hover:bg-emerald-100/60 dark:group-hover:bg-emerald-950/50"
                              : "bg-white dark:bg-slate-900 group-hover:bg-blue-50/50 dark:group-hover:bg-slate-800/50"
                          } transition-colors`}
                        >
                          {item.isVerified ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black tracking-wider uppercase bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 shadow-sm">
                              <svg
                                className="w-3 h-3"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={3}
                                  d="M5 13l4 4L19 7"
                                />
                              </svg>
                              Ditinjau
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black tracking-wider uppercase bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shadow-sm">
                              <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse"></span>
                              Tertunda
                            </span>
                          )}
                        </td>

                        <td
                          className={`p-4 font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors capitalize sticky left-[96px] z-10 shadow-[4px_0_10px_rgba(0,0,0,0.03)] ${
                            item.isVerified
                              ? "bg-emerald-50/60 dark:bg-emerald-950/30 group-hover:bg-emerald-100/60 dark:group-hover:bg-emerald-950/50"
                              : "bg-white dark:bg-slate-900 group-hover:bg-blue-50/50 dark:group-hover:bg-slate-800/50"
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-[150px] max-w-[250px] whitespace-normal break-words leading-tight">
                            {item.name}
                            {item.hasAiContext && !item.isVerified && (
                              <span
                                title="Dihasilkan oleh AI"
                                className="inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 text-[9px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest shadow-sm whitespace-nowrap"
                              >
                                🤖 AI
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="p-4 text-xs font-medium text-slate-500 dark:text-slate-400">
                          {item.aliases ? (
                            <div className="flex flex-wrap gap-1 min-w-[150px] max-w-[250px]">
                              {splitAliasesRaw(item.aliases).map((alias, i) => (
                                <span
                                  key={i}
                                  className={`px-2 py-0.5 rounded border ${
                                    item.isVerified
                                      ? "bg-white dark:bg-slate-800 border-emerald-200 dark:border-emerald-700"
                                      : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                                  }`}
                                >
                                  {alias}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="opacity-50">-</span>
                          )}
                        </td>

                        <td className="p-4">
                          {item.isKeyActive ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black tracking-wider px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 shadow-sm whitespace-nowrap">
                              ⭐ BINTANG UTAMA
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] font-black tracking-wider px-2.5 py-1 rounded-full border whitespace-nowrap ${
                                item.type === "TOXIC"
                                  ? "bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-700"
                                  : item.type === "HARSH"
                                    ? "bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-700"
                                    : item.type === "BUFFER"
                                      ? "bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-700"
                                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              {item.type}
                            </span>
                          )}
                        </td>

                        <td className="p-4 font-bold text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          <span
                            className={`px-2 py-1 rounded-md border ${
                              item.isVerified
                                ? "bg-white dark:bg-slate-800 border-emerald-200 dark:border-emerald-700"
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {formatCategory(item.functionalCategory)}
                          </span>
                        </td>

                        <td className="p-4 text-center whitespace-nowrap">
                          {(item.productCount ?? 0) > 0 ? (
                            <span
                              title={`Terhubung ke ${item.productCount} produk di katalog`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-sm"
                            >
                              🛒 {item.productCount} Produk
                            </span>
                          ) : (
                            <span
                              title="Belum digunakan pada produk katalog"
                              className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-50 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700"
                            >
                              0 Produk
                            </span>
                          )}
                        </td>

                        <td
                          className={`p-4 text-right whitespace-nowrap sticky right-0 shadow-[-4px_0_10px_rgba(0,0,0,0.03)] transition-colors z-10 ${
                            item.isVerified
                              ? "bg-emerald-50/60 dark:bg-emerald-950/30 group-hover:bg-emerald-100/60 dark:group-hover:bg-emerald-950/50"
                              : "bg-white dark:bg-slate-900 group-hover:bg-blue-50/50 dark:group-hover:bg-slate-800/50"
                          }`}
                        >
                          {!authState.isViewer ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(item.id, item.name);
                              }}
                              className="text-red-500 dark:text-red-400 font-bold hover:text-red-700 dark:hover:text-red-300 transition-colors bg-red-50/50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/40 px-3 py-1.5 rounded-lg active:scale-95 opacity-50 group-hover:opacity-100 border border-transparent hover:border-red-200 dark:hover:border-red-700"
                            >
                              Hapus
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400 italic">
                              Hanya Pantau
                            </span>
                          )}
                        </td>
                      </motion.tr>
                    ))}
                  </motion.tbody>
                </table>
              </div>

              {/* KONTROL PAGINASI */}
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Menampilkan{" "}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {startItem}–{endItem}
                  </span>{" "}
                  dari{" "}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {pagination.totalItems}
                  </span>{" "}
                  bahan{" "}
                  <span className="text-slate-400 dark:text-slate-500">
                    (Halaman {pagination.page} / {pagination.totalPages})
                  </span>
                </p>

                {pagination.totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={pagination.page <= 1 || isFetching}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      ‹ Sebelumnya
                    </button>

                    {pageNumbers.map((entry, idx) =>
                      entry === "ellipsis" ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-2 py-1.5 text-xs font-bold text-slate-400 dark:text-slate-500 select-none"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          disabled={isFetching}
                          onClick={() => setCurrentPage(entry)}
                          aria-current={entry === pagination.page ? "page" : undefined}
                          className={`min-w-[34px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            entry === pagination.page
                              ? "bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600 shadow-sm"
                              : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                          } disabled:cursor-not-allowed`}
                        >
                          {entry}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages || isFetching}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
                      }
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Berikutnya ›
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
