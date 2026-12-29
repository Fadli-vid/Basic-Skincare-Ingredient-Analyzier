// src/app/admin/products/page.tsx
"use client";

import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Search,
  X,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  ExternalLink,
  SlidersHorizontal,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Link2,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import PaginationBar from "@/components/admin/reportbahan/PaginationBar";
import ProductInspectModal from "@/components/admin/products/ProductInspectModal";
import {
  type AdminProfile,
  type Product,
  type CatalogSyncFeedback,
  type PaginationMeta,
  getProductTypeMeta,
  getPrimaryProductImage,
  SKIN_TYPES,
} from "@/components/admin/products/types";

const ITEMS_PER_PAGE = 10;
const emptySubscribe = () => () => {};

function readInitialSession(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return sessionStorage.getItem(key) || fallback;
}

export default function AdminProductsPage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // Auth & RBAC derived cleanly from sessionStorage (React 19 safe)
  const authState = useMemo(() => {
    if (!isHydrated) {
      return {
        status: "loading" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        hasBannerPermission: false,
      };
    }

    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return {
        status: "unauthenticated" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        hasBannerPermission: false,
      };
    }

    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const isViewer = role === "VIEWER";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasProductPerm =
        isSuperAdmin || isViewer || permissions.includes("MANAGE_KATALOG");
      const hasBannerPerm = isSuperAdmin || permissions.includes("MANAGE_BENNER");

      if (!hasProductPerm) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          isViewer,
          hasBannerPermission: hasBannerPerm,
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        isViewer,
        hasBannerPermission: hasBannerPerm,
      };
    } catch {
      return {
        status: "corrupt" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        hasBannerPermission: false,
      };
    }
  }, [isHydrated]);

  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    } else if (authState.status === "denied") {
      alert("Akses Ditolak: Anda tidak memiliki izin untuk mengelola Katalog Produk.");
      router.push("/admin/dashboard");
    }
  }, [authState.status, router]);

  // Filter, Search, Sort & Pagination State
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetchingPage, setIsFetchingPage] = useState(false);

  const [searchInput, setSearchInput] = useState(() =>
    readInitialSession("products_search", "")
  );
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    readInitialSession("products_search", "")
  );
  const [filterCategory, setFilterCategory] = useState(() =>
    readInitialSession("products_category", "ALL")
  );
  const [filterSkinType, setFilterSkinType] = useState(() =>
    readInitialSession("products_skinType", "ALL")
  );
  const [filterCoverage, setFilterCoverage] = useState(() =>
    readInitialSession("products_coverage", "ALL")
  );
  const [sortBy, setSortBy] = useState(() =>
    readInitialSession("products_sort", "NEWEST")
  );
  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window === "undefined") return 1;
    const saved = parseInt(sessionStorage.getItem("products_page") || "1", 10);
    return Number.isFinite(saved) && saved >= 1 ? saved : 1;
  });

  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });

  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isSyncingSingleId, setIsSyncingSingleId] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<CatalogSyncFeedback | null>(null);
  const [inspectProduct, setInspectProduct] = useState<Product | null>(null);

  const hasLoadedOnceRef = useRef(false);

  // Debounce search (450ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== searchInput) {
          setCurrentPage(1);
        }
        return searchInput;
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Persist filters to sessionStorage
  useEffect(() => {
    if (!isHydrated) return;
    sessionStorage.setItem("products_search", searchInput);
    sessionStorage.setItem("products_category", filterCategory);
    sessionStorage.setItem("products_skinType", filterSkinType);
    sessionStorage.setItem("products_coverage", filterCoverage);
    sessionStorage.setItem("products_sort", sortBy);
    sessionStorage.setItem("products_page", String(currentPage));
  }, [
    isHydrated,
    searchInput,
    filterCategory,
    filterSkinType,
    filterCoverage,
    sortBy,
    currentPage,
  ]);

  const [reloadNonce, setReloadNonce] = useState(0);

  const triggerReload = useCallback(() => {
    setIsFetchingPage(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE),
      sort: sortBy,
    });

    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (filterCategory !== "ALL") params.set("category", filterCategory);
    if (filterSkinType !== "ALL") params.set("skinType", filterSkinType);
    if (filterCoverage !== "ALL") params.set("coverage", filterCoverage);

    (async () => {
      try {
        const res = await fetch(`/api/admin/products?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const json = await res.json();
          const items: Product[] = Array.isArray(json)
            ? json
            : Array.isArray(json.data)
              ? json.data
              : Array.isArray(json.items)
                ? json.items
                : [];
          setProducts(items);

          if (json.pagination) {
            setPagination(json.pagination);
            if (json.pagination.page !== currentPage) {
              setCurrentPage(json.pagination.page);
            }
          } else {
            setPagination({
              page: 1,
              limit: ITEMS_PER_PAGE,
              totalItems: items.length,
              totalPages: Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE)),
            });
          }

          setInspectProduct((prev) =>
            prev ? items.find((p) => p.id === prev.id) ?? prev : null
          );
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal memuat produk:", error);
      } finally {
        if (!controller.signal.aborted) {
          hasLoadedOnceRef.current = true;
          setIsLoading(false);
          setIsFetchingPage(false);
        }
      }
    })();

    return () => controller.abort();
  }, [
    authState.status,
    currentPage,
    debouncedSearch,
    filterCategory,
    filterSkinType,
    filterCoverage,
    sortBy,
    reloadNonce,
  ]);

  const handleLogout = async () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setFilterCategory("ALL");
    setFilterSkinType("ALL");
    setFilterCoverage("ALL");
    setSortBy("NEWEST");
    setCurrentPage(1);
  };

  const hasActiveFilters =
    searchInput.trim() !== "" ||
    filterCategory !== "ALL" ||
    filterSkinType !== "ALL" ||
    filterCoverage !== "ALL" ||
    sortBy !== "NEWEST";

  const handleSyncAllCatalog = async () => {
    if (authState.isViewer) {
      alert("Akses Ditolak: Akun Viewer hanya diizinkan memantau data.");
      return;
    }

    const ok = window.confirm(
      "Sinkronkan seluruh produk di katalog sekarang?\n\nSistem akan memperbarui relasi ProductIngredient dengan kamus terbaru dan mengirim bahan INCI valid yang belum ada di kamus ke Pusat Tinjauan (Bahan Asing)."
    );
    if (!ok) return;

    setIsSyncingAll(true);
    setSyncFeedback(null);
    try {
      const res = await fetch("/api/admin/products/sync-unknowns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "ALL",
          adminName: authState.adminName,
          adminRole: authState.adminRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || data.error || "Gagal menyinkronkan katalog produk.");
        return;
      }

      setSyncFeedback({
        scopeLabel: "Seluruh Katalog Produk",
        syncedProductsCount: data.syncedProductsCount ?? 0,
        updatedLinksProductsCount: data.updatedLinksProductsCount ?? 0,
        totalLinksCreated: data.totalLinksCreated ?? 0,
        totalLinksRemoved: data.totalLinksRemoved ?? 0,
        reportedUnknownCount: data.reportedUnknownCount ?? 0,
        ignoredGenericCount: data.ignoredGenericCount ?? 0,
      });

      triggerReload();
    } catch {
      alert("Terjadi kesalahan jaringan saat menyinkronkan katalog.");
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleSyncSingleProduct = async (product: Product) => {
    if (authState.isViewer) return;
    setIsSyncingSingleId(product.id);
    try {
      const res = await fetch("/api/admin/products/sync-unknowns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "SINGLE",
          productId: product.id,
          adminName: authState.adminName,
          adminRole: authState.adminRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || data.error || "Gagal menyinkronkan produk ini.");
        return;
      }

      setSyncFeedback({
        scopeLabel: product.namaProduk,
        syncedProductsCount: data.syncedProductsCount ?? 1,
        updatedLinksProductsCount: data.updatedLinksProductsCount ?? 0,
        totalLinksCreated: data.totalLinksCreated ?? 0,
        totalLinksRemoved: data.totalLinksRemoved ?? 0,
        reportedUnknownCount: data.reportedUnknownCount ?? 0,
        ignoredGenericCount: data.ignoredGenericCount ?? 0,
      });

      triggerReload();
    } catch {
      alert("Terjadi kesalahan jaringan saat menyinkronkan produk.");
    } finally {
      setIsSyncingSingleId(null);
    }
  };

  const handleDelete = async (id: string, nama: string) => {
    if (authState.isViewer) {
      alert("Akses Ditolak: Akun Viewer hanya diizinkan memantau data.");
      return;
    }

    if (!window.confirm(`Yakin ingin menghapus produk "${nama}" secara permanen dari katalog?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/products?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        const profile = JSON.parse(sessionStorage.getItem("adminProfile") || "{}");
        fetch("/api/admin/log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            adminName: profile.username || "Admin",
            adminEmail: profile.username || "Admin",
            adminRole: profile.role || "ADMIN",
            action: "DELETE",
            entity: "PRODUCT",
            details: `Menghapus permanen produk dari katalog: ${nama}`,
          }),
        }).catch(() => {});
        triggerReload();
      } else {
        alert("Gagal menghapus produk.");
      }
    } catch {
      alert("Terjadi kesalahan jaringan.");
    }
  };

  if (authState.status !== "authorized") return null;

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* UNIFIED ADMIN HEADER + NAV */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          hasBannerPermission={authState.hasBannerPermission}
          navBadges={{ productsTotal: pagination.totalItems }}
        />

        {/* MAIN CATALOG CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          {/* Top Gradient Accent */}
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Header Row + Action Buttons */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center shrink-0">
                  <AppIcon name="cart" size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                      Katalog Produk Skincare
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 tabular-nums">
                      {pagination.totalItems} produk
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Kelola database produk, relasi komposisi INCI, dan sinkronisasi bahan asing.
                  </p>
                </div>
              </div>

              {!authState.isViewer && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSyncingAll || isLoading}
                    onClick={handleSyncAllCatalog}
                    title="Sinkronkan relasi bahan kamus dan kirim bahan INCI valid yang belum ada ke Pusat Tinjauan"
                    className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-teal-50/70 dark:hover:bg-teal-950/40 text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 text-xs font-bold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncingAll ? "animate-spin text-teal-600" : ""}`}
                    />
                    {isSyncingAll ? "Menyinkronkan..." : "Sinkronkan Bahan Asing"}
                  </button>

                  <Link
                    href="/admin/products/create"
                    className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold transition-all active:scale-95 shadow-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Produk
                  </Link>
                </div>
              )}
            </div>

            {/* Sync Feedback Banner */}
            {syncFeedback && (
              <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-extrabold">
                      Sinkronisasi selesai — {syncFeedback.scopeLabel}
                    </p>
                    <p className="font-medium text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                      <strong>{syncFeedback.syncedProductsCount}</strong> produk diproses ·{" "}
                      <strong>+{syncFeedback.totalLinksCreated}</strong> /{" "}
                      <strong>-{syncFeedback.totalLinksRemoved}</strong> relasi bahan diperbarui ·{" "}
                      <strong>{syncFeedback.reportedUnknownCount}</strong> bahan asing unik
                      dikirim ke Pusat Tinjauan
                      {syncFeedback.ignoredGenericCount > 0
                        ? ` · ${syncFeedback.ignoredGenericCount} potongan teks generik disaring`
                        : ""}
                      .
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/admin/reportbahan"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors inline-flex items-center gap-1"
                  >
                    Pusat Tinjauan
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSyncFeedback(null)}
                    aria-label="Tutup notifikasi sinkronisasi"
                    className="w-7 h-7 rounded-lg bg-white/80 dark:bg-slate-900/60 hover:bg-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Search & Filter Toolbar */}
            <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                {/* Search Input */}
                <div className="relative lg:col-span-4">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari nama produk, fokus, atau tag..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setDebouncedSearch("");
                        setCurrentPage(1);
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Filter Selects */}
                <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    title="Filter Kategori Produk"
                    value={filterCategory}
                    onChange={(e) => {
                      setFilterCategory(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                  >
                    <option value="ALL">Semua Kategori</option>
                    <option value="FACEWASH">Sabun Muka</option>
                    <option value="MOISTURIZER">Pelembap</option>
                    <option value="SUNSCREEN">Tabir Surya</option>
                  </select>

                  <select
                    title="Filter Target Kulit"
                    value={filterSkinType}
                    onChange={(e) => {
                      setFilterSkinType(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                  >
                    <option value="ALL">Semua Kulit</option>
                    {SKIN_TYPES.map((st) => (
                      <option key={st} value={st}>
                        Kulit {st}
                      </option>
                    ))}
                  </select>

                  <select
                    title="Filter Status Kamus Bahan"
                    value={filterCoverage}
                    onChange={(e) => {
                      setFilterCoverage(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                  >
                    <option value="ALL">Semua Status Kamus</option>
                    <option value="INCOMPLETE">Belum Lengkap</option>
                    <option value="COMPLETE">Lengkap (100%)</option>
                  </select>

                  <select
                    title="Urutkan Produk"
                    value={sortBy}
                    onChange={(e) => {
                      setSortBy(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                  >
                    <option value="NEWEST">Terbaru</option>
                    <option value="OLDEST">Terlama</option>
                    <option value="PINNED">Pin Kreator Dulu</option>
                    <option value="A_Z">Nama (A - Z)</option>
                    <option value="Z_A">Nama (Z - A)</option>
                  </select>
                </div>
              </div>

              {hasActiveFilters && (
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 font-medium">
                    <SlidersHorizontal className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                    Filter aktif — menampilkan {pagination.totalItems} hasil
                  </span>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Reset Semua Filter
                  </button>
                </div>
              )}
            </div>

            {/* Table Content */}
            {isLoading ? (
              <div className="py-16 text-center space-y-2.5">
                <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  Memuat katalog produk...
                </p>
              </div>
            ) : products.length === 0 ? (
              <div className="py-16 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2.5 px-4">
                <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center mx-auto shadow-2xs">
                  <AppIcon name="shoppingBags" size={24} />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {hasActiveFilters
                    ? "Tidak ada produk yang cocok dengan filter"
                    : "Belum ada produk dalam katalog"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {hasActiveFilters
                    ? "Coba ubah kata kunci pencarian atau atur ulang filter di atas."
                    : "Mulai tambahkan produk skincare agar muncul di hasil rekomendasi pengguna."}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="mt-1 px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <>
                <div
                  className={`overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 transition-opacity ${
                    isFetchingPage ? "opacity-60 pointer-events-none" : ""
                  }`}
                >
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4 w-[32%]">Produk</th>
                        <th className="py-3 px-3">Kategori</th>
                        <th className="py-3 px-3">Relasi Kamus</th>
                        <th className="py-3 px-3">Target &amp; Tag</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {products.map((p) => {
                        const thumb = getPrimaryProductImage(p.gambarUrl);
                        const typeMeta = getProductTypeMeta(p.tipeProduk);
                        const totalValid = p.totalIngredientCount ?? 0;
                        const linked = p.linkedIngredientCount ?? 0;
                        const unlinked = p.unknownIngredientCount ?? 0;
                        const noiseCount = p.genericTokenCount ?? 0;
                        const dupCount = p.duplicateTokenCount ?? 0;
                        const isFullyLinked =
                          totalValid > 0 && unlinked === 0 && noiseCount === 0 && !p.needsResync;

                        const firstAffiliateLink = p.tautanAfiliasi
                          ? p.tautanAfiliasi.split("|").find((u) => u.trim().length > 0)
                          : null;

                        const skinList = p.targetSkinTypes
                          ? p.targetSkinTypes
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean)
                          : [];

                        const tagList = p.tagKhusus
                          ? p.tagKhusus
                              .split(",")
                              .map((t) => t.trim())
                              .filter(Boolean)
                          : [];

                        return (
                          <tr
                            key={p.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors group"
                          >
                            {/* Produk */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                                  {thumb ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumb}
                                      alt={p.namaProduk}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <AppIcon name={typeMeta.icon} size={20} />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm leading-snug line-clamp-1">
                                      {p.namaProduk}
                                    </span>
                                    {p.isPinKreator && (
                                      <span
                                        title={p.catatanKreator || "Rekomendasi Pin Kreator"}
                                        className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded-md border border-amber-200/80 dark:border-amber-800/70 shrink-0"
                                      >
                                        <AppIcon name="pin" size={11} />
                                        Pin
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1 max-w-[280px]">
                                    {p.fokusProduk}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Kategori */}
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${typeMeta.badgeClass}`}
                              >
                                <AppIcon name={typeMeta.icon} size={13} />
                                {typeMeta.shortLabel}
                              </span>
                            </td>

                            {/* Relasi Kamus */}
                            <td className="py-3.5 px-3">
                              {totalValid === 0 ? (
                                <span className="text-xs text-slate-400 italic">
                                  Komposisi kosong
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInspectProduct(p)}
                                  title="Klik untuk audit rincian bahan & status Pusat Tinjauan"
                                  className="text-left group/rel cursor-pointer"
                                >
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all group-hover/rel:shadow-xs ${
                                      isFullyLinked
                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70"
                                        : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70"
                                    }`}
                                  >
                                    {isFullyLinked ? (
                                      <Link2 className="w-3 h-3" />
                                    ) : (
                                      <AlertTriangle className="w-3 h-3" />
                                    )}
                                    <span className="tabular-nums">
                                      {linked}/{totalValid} bahan
                                    </span>
                                  </span>

                                  {(unlinked > 0 || noiseCount > 0 || dupCount > 0) && (
                                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1 text-[10px] font-semibold">
                                      {unlinked > 0 && (
                                        <span className="text-amber-600 dark:text-amber-400 group-hover/rel:underline">
                                          {unlinked} belum di kamus
                                        </span>
                                      )}
                                      {noiseCount > 0 && (
                                        <span className="text-rose-600 dark:text-rose-400">
                                          {noiseCount} teks tidak valid
                                        </span>
                                      )}
                                      {dupCount > 0 && (
                                        <span className="text-slate-400 dark:text-slate-500">
                                          {dupCount} duplikat
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </button>
                              )}
                            </td>

                            {/* Target & Tag */}
                            <td className="py-3.5 px-3 max-w-[210px]">
                              <div className="flex flex-wrap gap-1">
                                {skinList.slice(0, 3).map((st) => (
                                  <span
                                    key={st}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50/80 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/60"
                                  >
                                    {st}
                                  </span>
                                ))}
                                {skinList.length > 3 && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                    +{skinList.length - 3}
                                  </span>
                                )}
                                {tagList.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 capitalize"
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {skinList.length === 0 && tagList.length === 0 && (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </div>
                            </td>

                            {/* Aksi */}
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {firstAffiliateLink && (
                                  <a
                                    href={firstAffiliateLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Buka tautan afiliasi"
                                    className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 border border-transparent hover:border-sky-200 dark:hover:border-sky-800 inline-flex items-center justify-center transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}

                                <Link
                                  href={`/admin/products/edit/${p.id}`}
                                  title={authState.isViewer ? "Lihat detail produk" : "Edit produk"}
                                  className="px-2.5 h-8 rounded-lg bg-white dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>{authState.isViewer ? "Detail" : "Edit"}</span>
                                </Link>

                                {!authState.isViewer && (
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(p.id, p.namaProduk)}
                                    title="Hapus produk"
                                    className="w-8 h-8 rounded-lg bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                <PaginationBar
                  pagination={pagination}
                  itemLabel="produk"
                  isFetching={isFetchingPage}
                  onPageChange={(nextPage) => setCurrentPage(nextPage)}
                />
              </>
            )}
          </div>
        </motion.div>
      </div>

      {/* Inspect Relasi Bahan Modal */}
      <ProductInspectModal
        product={inspectProduct}
        isViewer={authState.isViewer}
        isSyncingSingle={
          inspectProduct !== null && isSyncingSingleId === inspectProduct.id
        }
        onClose={() => setInspectProduct(null)}
        onSyncSingle={handleSyncSingleProduct}
      />
    </div>
  );
}
