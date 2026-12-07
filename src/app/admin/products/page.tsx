// src/app/admin/products/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";

const ITEMS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 500;

interface Product {
  id: string;
  namaProduk: string;
  tipeProduk: string;
  gambarUrl: string;
  tautanAfiliasi: string;
  fokusProduk: string;
  isPinKreator: boolean;
  targetSkinTypes: string | null;
  tagKhusus: string | null;
  linkedIngredientCount?: number;
  totalIngredientCount?: number;
}

interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface ProductStats {
  total: number;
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

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, x: -12 },
  visible: { opacity: 1, x: 0 },
};

export default function AdminProductsDashboard() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });
  const [stats, setStats] = useState<ProductStats>({ total: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [settledKey, setSettledKey] = useState("");

  // STATE SEARCH DEBOUNCE, FILTER, SORT & PAGINATION
  const [searchQuery, setSearchQuery] = useState(() => readSessionValue("products_search", ""));
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    readSessionValue("products_search", "")
  );
  const [filterCategory, setFilterCategory] = useState(() =>
    readSessionValue("products_category", "ALL")
  );
  const [filterSkinType, setFilterSkinType] = useState(() =>
    readSessionValue("products_skintype", "ALL")
  );
  const [sortBy, setSortBy] = useState(() => readSessionValue("products_sort", "NEWEST"));
  const [currentPage, setCurrentPage] = useState(() =>
    Math.max(1, Number.parseInt(readSessionValue("products_page", "1"), 10) || 1)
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
      const hasPermission = permissions.includes("MANAGE_KATALOG");

      if (!superAdminCheck && !isViewOnly && !hasPermission) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          isViewer: isViewOnly,
          isSuperAdmin: superAdminCheck,
          hasBannerPermission: false,
          accessDeniedMessage: "Anda tidak berwenang mengelola Katalog Produk.",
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
    sessionStorage.setItem("products_search", searchQuery);
    sessionStorage.setItem("products_category", filterCategory);
    sessionStorage.setItem("products_skintype", filterSkinType);
    sessionStorage.setItem("products_sort", sortBy);
    sessionStorage.setItem("products_page", String(currentPage));
  }, [searchQuery, filterCategory, filterSkinType, sortBy, currentPage, isHydrated]);

  const trimmedSearch = debouncedSearch.trim();
  const requestKey = `${currentPage}|${trimmedSearch}|${filterCategory}|${filterSkinType}|${sortBy}|${refreshNonce}`;
  const isFetching = isAuthorized && settledKey !== requestKey;

  // TARIK DATA PAGINATED DARI SERVER + CANCEL STALE REQUEST
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE),
      category: filterCategory,
      skinType: filterSkinType,
      sort: sortBy,
    });

    if (trimmedSearch) {
      params.set("search", trimmedSearch);
    }

    (async () => {
      try {
        const res = await fetch(`/api/admin/products?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.ok) {
          const json = await res.json();
          setProducts(Array.isArray(json.data) ? json.data : []);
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
        console.error("Gagal mengambil data produk:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setSettledKey(requestKey);
        }
      }
    })();

    return () => controller.abort();
  }, [
    isAuthorized,
    currentPage,
    trimmedSearch,
    filterCategory,
    filterSkinType,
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

    if (
      !window.confirm(`Peringatan: Yakin ingin menghapus produk "${name}" dari katalog afiliasi?`)
    ) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/products?id=${id}`, { method: "DELETE" });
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
                entity: "PRODUCT",
                details: `Menghapus produk: ${name}`,
              }),
            });
          } catch (e) {
            console.error("Gagal menyimpan log:", e);
          }
        }
        setRefreshNonce((n) => n + 1);
      } else {
        alert("Gagal menghapus produk.");
      }
    } catch {
      alert("Terjadi kesalahan pada sistem.");
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setFilterCategory("ALL");
    setFilterSkinType("ALL");
    setSortBy("NEWEST");
    setCurrentPage(1);
  };

  const hasActiveFilter =
    trimmedSearch !== "" || filterCategory !== "ALL" || filterSkinType !== "ALL";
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
          onClose={() => router.push("/admin/dashboard")}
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8 lg:p-12 relative overflow-hidden">
      <div className="max-w-7xl mx-auto space-y-8 relative z-10">
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Admin Control Panel"
          subtitle="Etalase Manajemen Produk Afiliasi & Rekomendasi Pintar."
        />

        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          className="flex flex-nowrap overflow-x-auto gap-2 pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible md:flex-wrap md:pb-0 custom-scrollbar"
        >
          <Link
            href="/admin/dashboard"
            className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <span>📚 Kamus Bahan Utama</span>
          </Link>

          <Link
            href="/admin/reportbahan"
            className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg transition-all flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <span>❓ Pusat Tinjauan</span>
          </Link>

          <div className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg flex items-center gap-2 bg-slate-900 text-white shadow-md cursor-default">
            <span>🛒 Katalog Produk</span>
            <span className="bg-slate-700 text-white text-[10px] px-2 py-0.5 rounded-md">
              {stats.total}
            </span>
          </div>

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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                  Daftar Produk Rekomendasi
                </h2>
                {isFetching && !isLoading && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                    <span className="w-2.5 h-2.5 border-2 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full animate-spin"></span>
                    Memuat...
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 font-medium">
                Kelola produk afiliasi yang akan ditampilkan kepada pengguna.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-72">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
                <input
                  type="text"
                  placeholder="Cari nama, fokus, atau tag..."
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
                <Link
                  href="/admin/products/create"
                  className="bg-slate-900 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-black transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>➕</span> Tambah Produk Baru
                </Link>
              )}
            </div>
          </div>

          {/* FILTER & SORT BAR */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8 p-4 bg-slate-100 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="filterCategory"
                className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
              >
                Kategori Produk
              </label>
              <select
                id="filterCategory"
                aria-label="Kategori Produk"
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-sm"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="FACEWASH">Sabun Cuci Muka</option>
                <option value="MOISTURIZER">Pelembap</option>
                <option value="SUNSCREEN">Tabir Surya</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="filterSkinType"
                className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
              >
                Target Kulit
              </label>
              <select
                id="filterSkinType"
                aria-label="Target Kulit"
                value={filterSkinType}
                onChange={(e) => {
                  setFilterSkinType(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer shadow-sm"
              >
                <option value="ALL">Semua Kulit</option>
                <option value="Berminyak">🎯 Berminyak</option>
                <option value="Kering">🎯 Kering</option>
                <option value="Kombinasi">🎯 Kombinasi</option>
                <option value="Normal">🎯 Normal</option>
                <option value="Sensitif">🎯 Sensitif</option>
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
                <option value="PINNED">📌 Pin Kreator Teratas</option>
                <option value="A_Z">🔤 Nama: A - Z</option>
                <option value="Z_A">🔠 Nama: Z - A</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 opacity-50">
              <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-blue-600 rounded-full animate-spin mb-4"></div>
              <p className="text-slate-500 dark:text-slate-400 font-medium animate-pulse">
                Menarik data katalog produk...
              </p>
            </div>
          ) : stats.total === 0 ? (
            <div className="text-center py-24 bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
              <span className="text-4xl block mb-4 opacity-50">🛍️</span>
              <p className="text-slate-700 dark:text-slate-300 font-bold text-lg mb-1">
                Katalog Masih Kosong
              </p>
              <p className="text-slate-500 dark:text-slate-400 text-sm font-medium mb-6">
                Belum ada produk afiliasi yang kamu daftarkan ke sistem.
              </p>
              {!authState.isViewer && (
                <Link
                  href="/admin/products/create"
                  className="text-blue-600 dark:text-blue-400 font-bold text-sm hover:underline"
                >
                  Mulai masukkan produk pertamamu sekarang →
                </Link>
              )}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-24 bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-4xl block opacity-50">🔍</span>
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                Tidak ada produk yang cocok dengan pencarian atau filter ini.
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
                className={`overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-opacity duration-200 ${
                  isFetching ? "opacity-60 pointer-events-none" : "opacity-100"
                }`}
              >
                <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-4 whitespace-nowrap">Detail Produk</th>
                      <th className="p-4 whitespace-nowrap">Tipe Produk</th>
                      <th className="p-4 whitespace-nowrap">Relasi Bahan</th>
                      <th className="p-4 whitespace-nowrap">Target Kulit &amp; Tag</th>
                      <th className="p-4 whitespace-nowrap">Tautan Afiliasi</th>
                      <th className="p-4 text-right whitespace-nowrap">Tindakan Admin</th>
                    </tr>
                  </thead>
                  <motion.tbody
                    key={`${pagination.page}-${trimmedSearch}-${filterCategory}-${filterSkinType}-${sortBy}`}
                    variants={containerVariants}
                    initial="hidden"
                    animate="visible"
                    className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900"
                  >
                    {products.map((product) => (
                      <motion.tr
                        variants={itemVariants}
                        key={product.id}
                        className="hover:bg-blue-50/30 dark:hover:bg-slate-800/50 transition-colors group"
                      >
                        <td className="p-4">
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex shrink-0 items-center justify-center p-1">
                              {product.gambarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={product.gambarUrl}
                                  alt={product.namaProduk}
                                  loading="lazy"
                                  decoding="async"
                                  className="max-w-full max-h-full object-contain"
                                />
                              ) : (
                                <span className="text-xl">📦</span>
                              )}
                            </div>
                            <div>
                              <p className="font-black text-slate-800 dark:text-slate-200 flex items-center gap-2 flex-wrap">
                                {product.namaProduk}
                                {product.isPinKreator && (
                                  <span
                                    className="bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60 text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider"
                                    title="Pin Kreator"
                                  >
                                    📌 Tersemat
                                  </span>
                                )}
                              </p>
                              <p
                                className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 max-w-[220px] truncate"
                                title={product.fokusProduk}
                              >
                                {product.fokusProduk}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <span className="inline-block bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-1 rounded-md font-bold text-[10px] uppercase tracking-widest border border-slate-200 dark:border-slate-700">
                            {product.tipeProduk}
                          </span>
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          {(() => {
                            const linked = product.linkedIngredientCount ?? 0;
                            const total = product.totalIngredientCount ?? 0;
                            if (total === 0) {
                              return (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700">
                                  Belum ada bahan
                                </span>
                              );
                            }
                            const isComplete = linked >= total;
                            const missing = Math.max(0, total - linked);
                            return (
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  title={
                                    isComplete
                                      ? "Seluruh komposisi terhubung dengan Kamus Bahan"
                                      : `${missing} bahan belum terhubung dengan Kamus Bahan`
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border shadow-sm ${
                                    isComplete
                                      ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                                      : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                                  }`}
                                >
                                  🔗 {linked}/{total} bahan
                                </span>
                                {!isComplete && (
                                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    {missing} belum di kamus
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-4">
                          <div className="flex flex-col gap-1.5">
                            {product.targetSkinTypes ? (
                              <div className="flex flex-wrap gap-1">
                                {product.targetSkinTypes.split(",").map((st, i) => (
                                  <span
                                    key={i}
                                    className="text-[9px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/50 px-1.5 py-0.5 rounded"
                                  >
                                    {st.trim()}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[9px] text-slate-400 italic">Belum diatur</span>
                            )}
                            {product.tagKhusus && (
                              <div className="flex flex-wrap gap-1">
                                {product.tagKhusus.split(",").map((tag, i) => (
                                  <span
                                    key={i}
                                    className="text-[8px] font-bold text-violet-600 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/50 px-1.5 py-0.5 rounded capitalize"
                                  >
                                    {tag.trim()}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-4">
                          <a
                            href={product.tautanAfiliasi}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-bold text-xs underline underline-offset-2 flex items-center gap-1 whitespace-nowrap"
                          >
                            Buka Tautan ↗
                          </a>
                        </td>

                        <td className="p-4 text-right whitespace-nowrap">
                          {!authState.isViewer ? (
                            <div className="flex items-center justify-end gap-2 opacity-80 group-hover:opacity-100 transition-opacity">
                              <Link
                                href={`/admin/products/edit/${product.id}`}
                                className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-600 shadow-sm transition-colors"
                              >
                                ✍️ Edit
                              </Link>
                              <button
                                onClick={() => handleDelete(product.id, product.namaProduk)}
                                className="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-900/50 hover:text-rose-700 dark:hover:text-rose-300 border border-rose-200 dark:border-rose-800/60 shadow-sm transition-colors"
                              >
                                🗑️ Hapus
                              </button>
                            </div>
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
                  produk{" "}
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
