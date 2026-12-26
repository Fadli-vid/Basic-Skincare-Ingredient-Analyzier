// src/app/admin/reportbahan/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";
import { useDeepResearch, ResearchEngine } from "@/components/DeepResearchProvider";

const ITEMS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 500;
const POLL_INTERVAL_MS = 5000;

interface SuggestedMatch {
  id: string;
  name: string;
  score: number;
  reason: string;
}

interface UnknownReport {
  id: string;
  name: string;
  reportCount: number;
  createdAt: string;
  analyzedBy?: string | null;
  suggestedMatch?: SuggestedMatch | null;
}

interface AutocompleteIngredientOption {
  id: string;
  name: string;
  aliases: string | null;
  type: string;
}

interface MismatchReport {
  id: string;
  ingredientName: string;
  reason: string;
  createdAt: string;
  analyzedBy?: string | null;
}

interface PendingProductReport {
  id: string;
  namaProduk: string;
  tipeProduk: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  komposisiAsli: string;
  reportCount: number;
  analyzedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  ingredientCount: number;
}

const PRODUCT_TYPE_META: Record<
  PendingProductReport["tipeProduk"],
  { label: string; badgeClass: string }
> = {
  FACEWASH: {
    label: "🫧 Facewash",
    badgeClass:
      "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  },
  MOISTURIZER: {
    label: "💧 Moisturizer",
    badgeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  SUNSCREEN: {
    label: "☀️ Sunscreen",
    badgeClass:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
};

interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface ReportStats {
  unknownCount: number;
  mismatchGroupCount: number;
}

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

function readUrlSearchParam(key: string): string {
  if (typeof window === "undefined") return "";
  return (new URLSearchParams(window.location.search).get(key) || "").trim();
}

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

export default function AdminReportBahan() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [unknownReports, setUnknownReports] = useState<UnknownReport[]>([]);
  const [unknownPagination, setUnknownPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });
  const [mismatchReports, setMismatchReports] = useState<MismatchReport[]>([]);
  const [mismatchAliases, setMismatchAliases] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<ReportStats>({ unknownCount: 0, mismatchGroupCount: 0 });

  // STATE ANTREAN PRODUK BARU
  const [pendingProducts, setPendingProducts] = useState<PendingProductReport[]>([]);
  const [pendingPagination, setPendingPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });
  const [pendingTotalCount, setPendingTotalCount] = useState(0);
  const [settledPendingQueryKey, setSettledPendingQueryKey] = useState("");
  const [previewPendingProduct, setPreviewPendingProduct] =
    useState<PendingProductReport | null>(null);

  // STATE MODAL "JADIKAN ALIAS" (MERGE UNKNOWN KE BAHAN EKSISTING)
  const [mergeAliasReport, setMergeAliasReport] = useState<UnknownReport | null>(null);
  const [mergeSearchQuery, setMergeSearchQuery] = useState("");
  const [mergeSearchResults, setMergeSearchResults] = useState<AutocompleteIngredientOption[]>([]);
  const [isSearchingMergeTarget, setIsSearchingMergeTarget] = useState(false);
  const [selectedMergeTarget, setSelectedMergeTarget] = useState<{ id: string; name: string } | null>(null);
  const [isMergingAlias, setIsMergingAlias] = useState(false);
  const [mergeFeedback, setMergeFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [settledQueryKey, setSettledQueryKey] = useState("");

  const [activeTab, setActiveTab] = useState<"SYSTEM" | "USER" | "PRODUCT">(() => {
    if (readUrlSearchParam("search")) return "SYSTEM";
    const saved = readSessionValue("reportbahan_tab", "SYSTEM");
    if (saved === "USER" || saved === "PRODUCT") return saved;
    return "SYSTEM";
  });
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(null);

  // STATE SEARCH DEBOUNCE, SORT & PAGINATION
  const [searchQuery, setSearchQuery] = useState(
    () => readUrlSearchParam("search") || readSessionValue("reportbahan_search", "")
  );
  const [debouncedSearch, setDebouncedSearch] = useState(
    () => readUrlSearchParam("search") || readSessionValue("reportbahan_search", "")
  );
  const [sortBy, setSortBy] = useState(() =>
    readSessionValue("reportbahan_sort", "MOST_REPORTED")
  );
  const [currentPage, setCurrentPage] = useState(() =>
    readUrlSearchParam("search")
      ? 1
      : Math.max(1, Number.parseInt(readSessionValue("reportbahan_page", "1"), 10) || 1)
  );
  const [pendingTypeFilter, setPendingTypeFilter] = useState(() =>
    readSessionValue("reportbahan_product_type", "ALL")
  );
  const [pendingSortBy, setPendingSortBy] = useState(() =>
    readSessionValue("reportbahan_product_sort", "MOST_REPORTED")
  );
  const [pendingPage, setPendingPage] = useState(() =>
    Math.max(1, Number.parseInt(readSessionValue("reportbahan_product_page", "1"), 10) || 1)
  );

  // STATE DEEP RESEARCH (Map id -> name agar seleksi bertahan lintas halaman)
  const [selectedItems, setSelectedItems] = useState<Record<string, string>>({});
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const { isResearching, startResearch } = useDeepResearch();
  const [selectedEngine, setSelectedEngine] = useState<ResearchEngine>({
    provider: "gemini",
    model: "gemini-2.5-pro",
  });
  const [customEndpoint, setCustomEndpoint] = useState("");
  const [useLiveSearch, setUseLiveSearch] = useState(false);
  const [autoReportUnknowns, setAutoReportUnknowns] = useState(true);

  // EVALUASI PROFIL & HAK AKSES DARI SESSION STORAGE
  const authState = useMemo(() => {
    if (!isHydrated) {
      return {
        status: "loading" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
        canManageKamus: false,
        canManageKatalog: false,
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
        canManageKamus: false,
        canManageKatalog: false,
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
      const hasTinjauanAccess = permissions.includes("MANAGE_TINJAUAN");
      const hasKamusAccess = permissions.includes("MANAGE_KAMUS");
      const hasKatalogAccess = permissions.includes("MANAGE_KATALOG");

      if (!superAdminCheck && !isViewOnly && !hasTinjauanAccess) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          isViewer: isViewOnly,
          canManageKamus: false,
          canManageKatalog: false,
          isSuperAdmin: superAdminCheck,
          hasBannerPermission: false,
          accessDeniedMessage: "Anda tidak memiliki wewenang memantau Pusat Tinjauan.",
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        isViewer: isViewOnly,
        canManageKamus: (superAdminCheck || hasKamusAccess) && !isViewOnly,
        canManageKatalog: (superAdminCheck || hasKatalogAccess) && !isViewOnly,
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
        canManageKamus: false,
        canManageKatalog: false,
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

  // TARIK KONFIGURASI AUTO-REPORT SEKALI SAAT HALAMAN DIBUKA
  useEffect(() => {
    if (!isAuthorized) return;
    const controller = new AbortController();

    fetch("/api/admin/deep-research/ai-config", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setAutoReportUnknowns(data.autoReportUnknowns ?? true);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil ai-config:", error);
      });

    return () => controller.abort();
  }, [isAuthorized]);

  // DEBOUNCE SEARCH (0.5 detik)
  useEffect(() => {
    if (!isAuthorized) return;
    if (searchQuery === debouncedSearch) return;

    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
      setPendingPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearch, isAuthorized]);

  // SIMPAN FILTER, TAB, SORT & HALAMAN KE SESSION STORAGE
  useEffect(() => {
    if (!isHydrated) return;
    sessionStorage.setItem("reportbahan_tab", activeTab);
    sessionStorage.setItem("reportbahan_search", searchQuery);
    sessionStorage.setItem("reportbahan_sort", sortBy);
    sessionStorage.setItem("reportbahan_page", String(currentPage));
    sessionStorage.setItem("reportbahan_product_type", pendingTypeFilter);
    sessionStorage.setItem("reportbahan_product_sort", pendingSortBy);
    sessionStorage.setItem("reportbahan_product_page", String(pendingPage));
  }, [
    activeTab,
    searchQuery,
    sortBy,
    currentPage,
    pendingTypeFilter,
    pendingSortBy,
    pendingPage,
    isHydrated,
  ]);

  const trimmedSearch = debouncedSearch.trim();
  const queryKey = `${currentPage}|${trimmedSearch}|${sortBy}`;
  const isFetching = isAuthorized && settledQueryKey !== queryKey;

  const pendingSearch = activeTab === "PRODUCT" ? trimmedSearch : "";
  const pendingQueryKey = `${pendingPage}|${pendingSearch}|${pendingTypeFilter}|${pendingSortBy}`;
  const isFetchingPending = isAuthorized && settledPendingQueryKey !== pendingQueryKey;

  // TARIK DATA PAGINATED DARI SERVER + CANCEL STALE REQUEST
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE),
      sort: sortBy,
    });

    if (trimmedSearch) {
      params.set("search", trimmedSearch);
    }

    (async () => {
      try {
        const res = await fetch(`/api/admin/reportbahan?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.ok) {
          const data = await res.json();
          setUnknownReports(Array.isArray(data.unknownReports) ? data.unknownReports : []);
          if (data.unknownPagination) {
            setUnknownPagination(data.unknownPagination);
            if (data.unknownPagination.page !== currentPage) {
              setCurrentPage(data.unknownPagination.page);
            }
          }
          setMismatchReports(Array.isArray(data.mismatchReports) ? data.mismatchReports : []);
          setMismatchAliases(data.mismatchAliases ?? {});
          if (data.stats) {
            setStats(data.stats);
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil laporan:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setSettledQueryKey(queryKey);
        }
      }
    })();

    return () => controller.abort();
  }, [isAuthorized, currentPage, trimmedSearch, sortBy, refreshNonce, queryKey]);

  // TARIK DATA ANTREAN PRODUK BARU (PAGINATED + BADGE COUNT)
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(pendingPage),
      limit: String(ITEMS_PER_PAGE),
      type: pendingTypeFilter,
      sort: pendingSortBy,
    });

    if (pendingSearch) {
      params.set("search", pendingSearch);
    }

    (async () => {
      try {
        const res = await fetch(`/api/admin/reportproduk?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.ok) {
          const data = await res.json();
          setPendingProducts(Array.isArray(data.items) ? data.items : []);
          if (data.pagination) {
            setPendingPagination(data.pagination);
            if (data.pagination.page !== pendingPage) {
              setPendingPage(data.pagination.page);
            }
          }
          if (typeof data.stats?.totalPending === "number") {
            setPendingTotalCount(data.stats.totalPending);
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil laporan produk baru:", error);
      } finally {
        if (!controller.signal.aborted) {
          setSettledPendingQueryKey(pendingQueryKey);
        }
      }
    })();

    return () => controller.abort();
  }, [
    isAuthorized,
    pendingPage,
    pendingSearch,
    pendingTypeFilter,
    pendingSortBy,
    refreshNonce,
    pendingQueryKey,
  ]);

  // POLLING RINGAN SETIAP 5 DETIK (HANYA SAAT TAB BROWSER AKTIF)
  useEffect(() => {
    if (!isAuthorized) return;

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        setRefreshNonce((n) => n + 1);
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [isAuthorized]);

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  const handleDeleteUnknown = async (id: string, name: string) => {
    if (authState.isViewer) return;

    if (!window.confirm(`Abaikan dan hapus bahan "${name}" dari antrean sistem?`)) return;
    try {
      const res = await fetch(`/api/admin/reportbahan?id=${id}&type=unknown`, { method: "DELETE" });
      if (res.ok) {
        setSelectedItems((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setRefreshNonce((n) => n + 1);
      }
    } catch {
      alert("Terjadi kesalahan.");
    }
  };

  const handleDeleteMismatchGroup = async (ingredientName: string) => {
    if (authState.isViewer) return;

    if (!window.confirm(`Abaikan dan hapus semua laporan pengguna terkait "${ingredientName}"?`))
      return;

    const reportsToDelete = mismatchReports.filter((r) => r.ingredientName === ingredientName);

    try {
      await Promise.all(
        reportsToDelete.map((r) =>
          fetch(`/api/admin/reportbahan?id=${r.id}&type=mismatch`, { method: "DELETE" })
        )
      );

      setMismatchReports((prev) => prev.filter((r) => r.ingredientName !== ingredientName));
      setSelectedIngredient(null);
      setRefreshNonce((n) => n + 1);
    } catch {
      alert("Terjadi kesalahan saat menghapus laporan pengguna.");
    }
  };

  const handleToggleAutoReport = async () => {
    if (authState.isViewer) return;
    const newValue = !autoReportUnknowns;
    setAutoReportUnknowns(newValue);
    try {
      await fetch("/api/admin/deep-research/ai-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoReportUnknowns: newValue }),
      });
    } catch (e) {
      console.error("Gagal update auto report:", e);
      setAutoReportUnknowns(!newValue);
    }
  };

  const groupedMismatch = useMemo(
    () =>
      mismatchReports.reduce((acc, report) => {
        if (!acc[report.ingredientName]) acc[report.ingredientName] = [];
        acc[report.ingredientName].push(report);
        return acc;
      }, {} as Record<string, MismatchReport[]>),
    [mismatchReports]
  );

  const handleQuickEdit = (ingredientName: string) => {
    if (!authState.canManageKamus) return;
    sessionStorage.setItem("admin_search", ingredientName);
    sessionStorage.setItem("admin_page", "1");
    router.push("/admin/dashboard");
  };

  // ========================================================
  // DEEP RESEARCH HANDLERS (Mendukung seleksi lintas halaman)
  // ========================================================
  const selectedCount = Object.keys(selectedItems).length;

  const toggleSelectId = (id: string, name: string) => {
    setSelectedItems((prev) => {
      const next = { ...prev };
      if (id in next) {
        delete next[id];
      } else if (Object.keys(next).length < 200) {
        next[id] = name;
      }
      return next;
    });
  };

  const toggleSelectAll = async () => {
    if (selectedCount > 0) {
      setSelectedItems({});
      return;
    }

    // Jika semua hasil muat di 1 halaman saat ini, tidak perlu hit API tambahan
    if (unknownPagination.totalPages <= 1) {
      const next: Record<string, string> = {};
      for (const r of unknownReports) {
        if (r.analyzedBy && r.analyzedBy !== authState.adminName) continue;
        next[r.id] = r.name;
        if (Object.keys(next).length >= 200) break;
      }
      setSelectedItems(next);
      return;
    }

    setIsSelectingAll(true);
    try {
      const params = new URLSearchParams({
        action: "selectable",
        sort: sortBy,
        adminName: authState.adminName,
        limit: "200",
      });
      if (trimmedSearch) {
        params.set("search", trimmedSearch);
      }

      const res = await fetch(`/api/admin/reportbahan?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        const next: Record<string, string> = {};
        for (const item of (json.items ?? []) as { id: string; name: string }[]) {
          next[item.id] = item.name;
        }
        setSelectedItems(next);
      }
    } catch (error) {
      console.error("Gagal memilih semua bahan:", error);
    } finally {
      setIsSelectingAll(false);
    }
  };

  const handleDeepResearch = () => {
    if (!authState.canManageKamus || selectedCount === 0 || isResearching) return;

    const selectedNames = Object.values(selectedItems);

    const engineToUse = { ...selectedEngine };
    if (engineToUse.provider === "byteplus" && engineToUse.model === "custom") {
      if (!customEndpoint.trim()) {
        alert("Silakan masukkan Endpoint ID terlebih dahulu!");
        return;
      }
      engineToUse.model = customEndpoint.trim();
    } else if (engineToUse.provider === "openrouter" && engineToUse.model === "custom") {
      if (!customEndpoint.trim()) {
        alert("Silakan masukkan Model ID terlebih dahulu!");
        return;
      }
      engineToUse.model = customEndpoint.trim();
    }

    startResearch(
      selectedNames,
      authState.adminName,
      authState.adminRole,
      engineToUse,
      useLiveSearch
    );
    setSelectedItems({});
  };

  const handleToggleClaim = async (
    id: string,
    type: "unknown" | "mismatch",
    currentClaim: string | null | undefined
  ) => {
    if (authState.isViewer) return;

    const action = currentClaim ? "unclaim" : "claim";

    if (currentClaim && currentClaim !== authState.adminName && action === "claim") {
      if (!window.confirm(`Bahan ini sedang dianalisis oleh ${currentClaim}. Ambil alih?`))
        return;
    }

    try {
      const res = await fetch("/api/admin/reportbahan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, type, adminName: authState.adminName, action }),
      });

      if (res.ok) {
        if (type === "unknown") {
          setUnknownReports((prev) =>
            prev.map((r) =>
              r.id === id ? { ...r, analyzedBy: action === "claim" ? authState.adminName : null } : r
            )
          );
        } else {
          setMismatchReports((prev) =>
            prev.map((r) =>
              r.id === id ? { ...r, analyzedBy: action === "claim" ? authState.adminName : null } : r
            )
          );
        }
      }
    } catch (error) {
      console.error("Gagal update status analisis:", error);
    }
  };

  const handleTogglePendingClaim = async (
    id: string,
    currentClaim: string | null | undefined
  ) => {
    if (authState.isViewer) return;

    const action = currentClaim ? "unclaim" : "claim";
    if (currentClaim && currentClaim !== authState.adminName && action === "claim") {
      if (!window.confirm(`Produk ini sedang dicek oleh ${currentClaim}. Ambil alih?`)) {
        return;
      }
    }

    try {
      const res = await fetch("/api/admin/reportproduk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, adminName: authState.adminName }),
      });

      if (res.ok) {
        setPendingProducts((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, analyzedBy: action === "claim" ? authState.adminName : null }
              : item
          )
        );
      }
    } catch (error) {
      console.error("Gagal update status cek produk:", error);
    }
  };

  const handleDeletePendingProduct = async (id: string, namaProduk: string) => {
    if (authState.isViewer) return;

    if (!window.confirm(`Abaikan dan hapus produk "${namaProduk}" dari antrean tinjauan?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/reportproduk?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setPreviewPendingProduct((prev) => (prev?.id === id ? null : prev));
        setRefreshNonce((n) => n + 1);
      }
    } catch {
      alert("Terjadi kesalahan saat menghapus antrean produk.");
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setCurrentPage(1);
    setPendingPage(1);
  };

  const handleResetPendingFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setPendingTypeFilter("ALL");
    setPendingPage(1);
  };

  // DEBOUNCE SEARCH TARGET BAHAN INCI UNTUK MODAL "JADIKAN ALIAS"
  const trimmedMergeQuery = mergeSearchQuery.trim();
  const canSearchMerge = Boolean(mergeAliasReport) && trimmedMergeQuery.length >= 2;

  useEffect(() => {
    if (!canSearchMerge) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingMergeTarget(true);
      try {
        const res = await fetch(
          `/api/ingredients?autocomplete=true&q=${encodeURIComponent(trimmedMergeQuery)}&limit=8`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setMergeSearchResults(Array.isArray(data.items) ? data.items : []);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) setIsSearchingMergeTarget(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedMergeQuery, canSearchMerge]);

  const visibleMergeSearchResults = canSearchMerge ? mergeSearchResults : [];

  const openMergeAliasModal = (report: UnknownReport) => {
    setMergeAliasReport(report);
    setMergeFeedback(null);
    setMergeSearchResults([]);
    if (report.suggestedMatch) {
      setSelectedMergeTarget({
        id: report.suggestedMatch.id,
        name: report.suggestedMatch.name,
      });
      setMergeSearchQuery(report.suggestedMatch.name);
    } else {
      setSelectedMergeTarget(null);
      setMergeSearchQuery("");
    }
  };

  const closeMergeAliasModal = () => {
    if (isMergingAlias) return;
    setMergeAliasReport(null);
    setSelectedMergeTarget(null);
    setMergeSearchQuery("");
    setMergeSearchResults([]);
    setMergeFeedback(null);
  };

  const handleConfirmMergeAlias = async () => {
    if (!mergeAliasReport || !selectedMergeTarget || isMergingAlias) return;
    setIsMergingAlias(true);
    setMergeFeedback(null);
    try {
      const res = await fetch("/api/admin/reportbahan/merge-alias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unknownId: mergeAliasReport.id,
          targetIngredientId: selectedMergeTarget.id,
          adminName: authState.adminName,
          adminRole: authState.adminRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Gagal menggabungkan alias.");
      }

      setSelectedItems((prev) => {
        if (!(mergeAliasReport.id in prev)) return prev;
        const next = { ...prev };
        delete next[mergeAliasReport.id];
        return next;
      });
      setRefreshNonce((n) => n + 1);
      setMergeAliasReport(null);
      setSelectedMergeTarget(null);
      setMergeSearchQuery("");
      setMergeSearchResults([]);
      alert(`✅ ${data.message}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan.";
      setMergeFeedback({ type: "error", text: msg });
    } finally {
      setIsMergingAlias(false);
    }
  };

  const isSearchPending = searchQuery !== debouncedSearch;
  const startItem =
    unknownPagination.totalItems === 0
      ? 0
      : (unknownPagination.page - 1) * unknownPagination.limit + 1;
  const endItem = Math.min(
    unknownPagination.page * unknownPagination.limit,
    unknownPagination.totalItems
  );
  const pageNumbers = getPaginationRange(
    unknownPagination.page,
    unknownPagination.totalPages
  );

  const pendingStartItem =
    pendingPagination.totalItems === 0
      ? 0
      : (pendingPagination.page - 1) * pendingPagination.limit + 1;
  const pendingEndItem = Math.min(
    pendingPagination.page * pendingPagination.limit,
    pendingPagination.totalItems
  );
  const pendingPageNumbers = getPaginationRange(
    pendingPagination.page,
    pendingPagination.totalPages
  );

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
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-800 border-t-blue-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8 lg:p-12 relative overflow-hidden">
      {/* POP-UP MODAL JADIKAN ALIAS (MERGE BAHAN ASING KE INCI EKSISTING) */}
      <AnimatePresence>
        {mergeAliasReport && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeMergeAliasModal}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-7 max-w-lg w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 mb-2">
                    🔗 Anti-Duplikasi Kamus
                  </span>
                  <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                    Jadikan Alias Bahan Eksisting
                  </h3>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                    Tambahkan <span className="font-bold text-amber-700 dark:text-amber-400">&quot;{mergeAliasReport.name}&quot;</span> sebagai alias dari bahan INCI yang sudah terdaftar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeMergeAliasModal}
                  className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full font-bold"
                >
                  ✕
                </button>
              </div>

              {mergeAliasReport.suggestedMatch && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      💡 Saran Sistem ({mergeAliasReport.suggestedMatch.reason})
                    </p>
                    <p className="text-sm font-black text-slate-900 dark:text-slate-100 capitalize mt-0.5">
                      {mergeAliasReport.suggestedMatch.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedMergeTarget({
                        id: mergeAliasReport.suggestedMatch!.id,
                        name: mergeAliasReport.suggestedMatch!.name,
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                      selectedMergeTarget?.id === mergeAliasReport.suggestedMatch.id
                        ? "bg-indigo-600 text-white"
                        : "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    {selectedMergeTarget?.id === mergeAliasReport.suggestedMatch.id ? "✓ Dipilih" : "Pilih Saran"}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Cari Bahan INCI Induk di Kamus
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Ketik minimal 2 huruf nama INCI atau alias..."
                    value={mergeSearchQuery}
                    onChange={(e) => setMergeSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">🔍</span>
                </div>

                {isSearchingMergeTarget && (
                  <p className="text-[11px] font-semibold text-indigo-500 animate-pulse">Mencari di kamus...</p>
                )}

                {visibleMergeSearchResults.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {visibleMergeSearchResults.map((opt) => {
                      const isPicked = selectedMergeTarget?.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedMergeTarget({ id: opt.id, name: opt.name })}
                          className={`w-full text-left px-3.5 py-2.5 text-xs transition-colors flex items-center justify-between gap-2 ${
                            isPicked
                              ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100 font-bold"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold capitalize truncate">{opt.name}</p>
                            {opt.aliases && (
                              <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                Alias: {opt.aliases}
                              </p>
                            )}
                          </div>
                          <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {isPicked ? "✓ Dipilih" : opt.type}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedMergeTarget && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  Target dipilih:{" "}
                  <span className="font-black capitalize">{selectedMergeTarget.name}</span>
                  <span className="block text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
                    Antrean ini akan dibersihkan &amp; produk katalog yang mencantumkan &quot;{mergeAliasReport.name}&quot; akan otomatis tertaut.
                  </span>
                </div>
              )}

              {mergeFeedback && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {mergeFeedback.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeMergeAliasModal}
                  disabled={isMergingAlias}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMergeAlias}
                  disabled={!selectedMergeTarget || isMergingAlias}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-all active:scale-95"
                >
                  {isMergingAlias ? "Menggabungkan..." : "🔗 Simpan sebagai Alias"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* POP-UP MODAL TINJAUAN KELUHAN */}
      <AnimatePresence>
        {selectedIngredient && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setSelectedIngredient(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl border border-slate-100 dark:border-slate-800 max-h-[80vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start mb-6 shrink-0">
                <div>
                  <h4 className="font-black text-xl text-slate-900 dark:text-slate-100 capitalize tracking-tight">
                    {selectedIngredient}
                  </h4>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mt-1 block">
                    {groupedMismatch[selectedIngredient]?.length || 0} Laporan Pengguna
                  </span>
                </div>
                <button
                  onClick={() => setSelectedIngredient(null)}
                  className="w-8 h-8 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="overflow-y-auto pr-2 space-y-3 mb-6 flex-1">
                {groupedMismatch[selectedIngredient]?.map((report, idx) => (
                  <div
                    key={report.id}
                    className="bg-rose-50/50 dark:bg-rose-950/20 p-4 rounded-xl border border-rose-100 dark:border-rose-900/40 relative"
                  >
                    <span className="absolute top-3 right-3 text-[9px] font-bold text-rose-300">
                      #{idx + 1}
                    </span>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed pr-6">
                      &quot;{report.reason}&quot;
                    </p>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mt-3 block">
                      Dilaporkan pada: {new Date(report.createdAt).toLocaleDateString("id-ID")}
                    </span>
                  </div>
                ))}
              </div>

              {/* AKSI MODAL DENGAN PERENDERAN BERSYARAT */}
              <div className="flex gap-3 shrink-0 pt-4 border-t border-slate-100 dark:border-slate-800 mt-auto">
                {!authState.isViewer && (
                  <button
                    onClick={() => handleDeleteMismatchGroup(selectedIngredient)}
                    className="flex-1 py-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 transition-colors shadow-sm active:scale-95"
                  >
                    🗑️ Abaikan Semua
                  </button>
                )}

                {authState.canManageKamus && (
                  <button
                    onClick={() => {
                      startResearch(
                        [selectedIngredient],
                        authState.adminName,
                        authState.adminRole,
                        selectedEngine,
                        useLiveSearch,
                        true
                      );
                      setSelectedIngredient(null);
                    }}
                    disabled={isResearching}
                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl border border-transparent transition-colors shadow-sm active:scale-95 disabled:opacity-50"
                  >
                    🔬 Riset Ulang (Force Update)
                  </button>
                )}

                {authState.canManageKamus && (
                  <button
                    onClick={() => handleQuickEdit(selectedIngredient)}
                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl border border-transparent transition-colors shadow-sm active:scale-95"
                  >
                    ✍️ Cari &amp; Edit
                  </button>
                )}

                {authState.isViewer && !authState.canManageKamus && (
                  <div className="flex-1 py-3 text-center text-xs font-bold text-slate-400 italic bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
                    Mode Pemantau: Aksi dinonaktifkan
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* POP-UP MODAL PREVIEW KOMPOSISI PRODUK BARU */}
      <AnimatePresence>
        {previewPendingProduct && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setPreviewPendingProduct(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 max-w-2xl w-full shadow-2xl border border-slate-100 dark:border-slate-800 max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start gap-4 mb-5 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span
                      className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                        PRODUCT_TYPE_META[previewPendingProduct.tipeProduk].badgeClass
                      }`}
                    >
                      {PRODUCT_TYPE_META[previewPendingProduct.tipeProduk].label}
                    </span>
                    <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {previewPendingProduct.reportCount}x Dianalisis
                    </span>
                    <span className="text-[10px] font-bold text-slate-400">
                      {previewPendingProduct.ingredientCount} bahan terdeteksi
                    </span>
                  </div>
                  <h4 className="font-black text-xl text-slate-900 dark:text-slate-100 tracking-tight break-words">
                    {previewPendingProduct.namaProduk}
                  </h4>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mt-1 block">
                    Pertama dilaporkan:{" "}
                    {new Date(previewPendingProduct.createdAt).toLocaleDateString("id-ID")}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewPendingProduct(null)}
                  className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="overflow-y-auto pr-1 mb-6 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                  Daftar Komposisi Asli dari Analisis Pengguna
                </p>
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                  {previewPendingProduct.komposisiAsli}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 shrink-0 pt-4 border-t border-slate-100 dark:border-slate-800 mt-auto">
                {!authState.isViewer && (
                  <button
                    type="button"
                    onClick={() =>
                      handleDeletePendingProduct(
                        previewPendingProduct.id,
                        previewPendingProduct.namaProduk
                      )
                    }
                    className="flex-1 py-3 px-4 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors shadow-sm active:scale-95"
                  >
                    🗑️ Abaikan Produk
                  </button>
                )}

                {authState.canManageKatalog && (
                  <Link
                    href={`/admin/products/create?pendingProductId=${encodeURIComponent(previewPendingProduct.id)}`}
                    className="flex-1 py-3 px-4 bg-slate-900 dark:bg-indigo-600 hover:bg-black dark:hover:bg-indigo-700 text-white text-xs font-bold rounded-xl text-center transition-colors shadow-sm active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    <span>✨</span> Tambah ke Katalog
                  </Link>
                )}

                {authState.isViewer && !authState.canManageKatalog && (
                  <div className="flex-1 py-3 text-center text-xs font-bold text-slate-400 italic bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
                    Mode Pemantau: Aksi dinonaktifkan
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="max-w-7xl mx-auto space-y-8 relative z-10">
        {/* Header Admin */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Admin Control Panel"
          subtitle="Kelola antrean pelaporan bahan untuk AI."
        />

        {/* Menu Navigasi (Dengan 3 Lencana Real-time) */}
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

          <div className="shrink-0 px-5 py-2.5 font-bold text-sm rounded-lg flex items-center gap-2 bg-slate-900 text-white shadow-md cursor-default">
            <span>❓ Pusat Tinjauan</span>
            <div className="flex gap-1 ml-1">
              <span
                title="Laporan Sistem (Bahan Asing)"
                className="bg-slate-700 text-white text-[10px] px-2 py-0.5 rounded-md transition-all duration-300"
              >
                🤖 {stats.unknownCount}
              </span>
              <span
                title="Laporan Pengguna (Keluhan Bahan)"
                className="bg-rose-500 text-white text-[10px] px-2 py-0.5 rounded-md transition-all duration-300"
              >
                👤 {stats.mismatchGroupCount}
              </span>
              <span
                title="Antrean Produk Baru"
                className="bg-blue-600 text-white text-[10px] px-2 py-0.5 rounded-md transition-all duration-300"
              >
                🛒 {pendingTotalCount}
              </span>
            </div>
          </div>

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

        {/* Konten Utama */}
        <div className="bg-white dark:bg-slate-900 min-h-[500px] p-6 md:p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700">
          {/* AUTO-REPORT TOGGLE */}
          {!authState.isViewer && (
            <div className="mb-6 p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl border border-indigo-100 dark:border-indigo-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-indigo-900 dark:text-indigo-100">
                  Otomatis Catat Bahan Asing
                </h4>
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mt-1">
                  Jika diaktifkan, AI akan otomatis memasukkan bahan yang tidak dikenali ke tab
                  &quot;Laporan Sistem&quot; selama proses analisis pengguna.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer ml-4 shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={autoReportUnknowns}
                  onChange={handleToggleAutoReport}
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          )}

          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-8 border-b border-slate-100 dark:border-slate-700 pb-4">
            <div className="flex flex-wrap gap-4">
              <button
                onClick={() => setActiveTab("SYSTEM")}
                className={`pb-2 px-2 text-sm font-bold transition-all flex items-center gap-2 border-b-2 ${
                  activeTab === "SYSTEM"
                    ? "border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                🤖 Laporan Sistem (Bahan Asing)
                {stats.unknownCount > 0 && (
                  <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded-md text-[10px] transition-all">
                    {stats.unknownCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab("USER")}
                className={`pb-2 px-2 text-sm font-bold transition-all flex items-center gap-2 border-b-2 ${
                  activeTab === "USER"
                    ? "border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                👤 Laporan Pengguna
                {stats.mismatchGroupCount > 0 && (
                  <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded-md text-[10px] transition-all">
                    {stats.mismatchGroupCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab("PRODUCT")}
                className={`pb-2 px-2 text-sm font-bold transition-all flex items-center gap-2 border-b-2 ${
                  activeTab === "PRODUCT"
                    ? "border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                🛒 Produk Baru
                {pendingTotalCount > 0 && (
                  <span className="bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-md text-[10px] transition-all">
                    {pendingTotalCount}
                  </span>
                )}
              </button>

              {(authState.isSuperAdmin || authState.adminRole === "ADMIN") && (
                <Link
                  href="/admin/reportbahan/bugreportuser"
                  className="pb-2 px-2 text-sm font-bold text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-300 transition-all flex items-center gap-2 border-b-2 border-transparent"
                >
                  🐛 Laporan Bug
                </Link>
              )}
            </div>

            {/* SEARCH & SORT CONTROLS */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
              {activeTab === "SYSTEM" && (
                <select
                  aria-label="Urutkan bahan asing"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="MOST_REPORTED">🔥 Paling Sering Dicari</option>
                  <option value="NEWEST">⏳ Terbaru</option>
                  <option value="OLDEST">🕰️ Terlama</option>
                  <option value="A_Z">🔤 Abjad A - Z</option>
                </select>
              )}

              {activeTab === "PRODUCT" && (
                <>
                  <select
                    aria-label="Filter tipe produk baru"
                    value={pendingTypeFilter}
                    onChange={(e) => {
                      setPendingTypeFilter(e.target.value);
                      setPendingPage(1);
                    }}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">📦 Semua Tipe</option>
                    <option value="FACEWASH">🫧 Facewash</option>
                    <option value="MOISTURIZER">💧 Moisturizer</option>
                    <option value="SUNSCREEN">☀️ Sunscreen</option>
                  </select>

                  <select
                    aria-label="Urutkan produk baru"
                    value={pendingSortBy}
                    onChange={(e) => {
                      setPendingSortBy(e.target.value);
                      setPendingPage(1);
                    }}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="MOST_REPORTED">🔥 Paling Sering Dianalisis</option>
                    <option value="NEWEST">⏳ Terbaru</option>
                    <option value="OLDEST">🕰️ Terlama</option>
                    <option value="A_Z">🔤 Abjad A - Z</option>
                  </select>
                </>
              )}

              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  placeholder={
                    activeTab === "SYSTEM"
                      ? "Cari bahan asing..."
                      : activeTab === "PRODUCT"
                        ? "Cari nama produk baru..."
                        : "Cari bahan atau keluhan..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900 dark:text-slate-100"
                />
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    title="Hapus pencarian"
                    aria-label="Hapus pencarian"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold w-5 h-5 flex items-center justify-center rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                  >
                    {isSearchPending ? (
                      <span className="w-3 h-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      "✕"
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 opacity-50">
              <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-slate-800 rounded-full animate-spin mb-4"></div>
              <p className="text-slate-500 dark:text-slate-400 font-medium animate-pulse">
                Menarik data pelaporan...
              </p>
            </div>
          ) : (
            <>
              {activeTab === "SYSTEM" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                >
                  <div className="flex items-center justify-between gap-3 mb-6">
                    <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                      Bahan yang dimasukkan pengguna tetapi belum ada di database.
                    </p>
                    {isFetching && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0">
                        <span className="w-2.5 h-2.5 border-2 border-indigo-600 dark:border-indigo-400 border-t-transparent rounded-full animate-spin"></span>
                        Memuat...
                      </span>
                    )}
                  </div>

                  {/* SELECTION BAR + DEEP RESEARCH BUTTON */}
                  {stats.unknownCount > 0 && authState.canManageKamus && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          disabled={isResearching || isSelectingAll || unknownPagination.totalItems === 0}
                          className="text-xs font-bold text-slate-600 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg transition-all active:scale-95 disabled:opacity-50"
                        >
                          {isSelectingAll
                            ? "Memilih..."
                            : selectedCount > 0
                              ? "Bersihkan Pilihan"
                              : "Pilih Semua (max 200)"}
                        </button>
                        {selectedCount > 0 && (
                          <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 rounded-lg border border-indigo-100 dark:border-indigo-800">
                            {selectedCount}/{Math.min(unknownPagination.totalItems || stats.unknownCount, 200)} dipilih
                          </span>
                        )}
                      </div>
                      {selectedCount > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={JSON.stringify({
                              provider: selectedEngine.provider,
                              model: selectedEngine.model,
                            })}
                            onChange={(e) => {
                              const newEngine = JSON.parse(e.target.value);
                              setSelectedEngine({
                                ...newEngine,
                                useReasoning: selectedEngine.useReasoning,
                              });
                            }}
                            disabled={isResearching}
                            className="px-3 py-2.5 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                          >
                            <optgroup label="Google Gemini">
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-3.1-flash-lite-preview",
                                })}
                              >
                                Gemini 3.1 Flash-Lite Preview
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-3.1-flash-preview",
                                })}
                              >
                                Gemini 3.1 Flash Preview
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-3-flash-preview",
                                })}
                              >
                                Gemini 3 Flash Preview
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-3-flash",
                                })}
                              >
                                Gemini 3 Flash
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-2.5-pro",
                                })}
                              >
                                Gemini 2.5 Pro
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemini-2.5-flash",
                                })}
                              >
                                Gemini 2.5 Flash
                              </option>
                            </optgroup>
                            <optgroup label="Google Gemma">
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemma-4-31b-it",
                                })}
                              >
                                Gemma 4 31B
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "gemini",
                                  model: "gemma-4-26b-a4b-it",
                                })}
                              >
                                Gemma 4 26B MoE
                              </option>
                            </optgroup>
                            <optgroup label="ByteDance Ark (Endpoint Aktif)">
                              <option
                                value={JSON.stringify({
                                  provider: "byteplus",
                                  model: "ep-20260505074455-nplpn",
                                })}
                              >
                                DeepSeek-V3.2 (Active)
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "byteplus",
                                  model: "ep-20260505075908-hgqh7",
                                })}
                              >
                                GLM-4.7 (Active)
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "byteplus",
                                  model: "ep-20260505075317-2sht5",
                                })}
                              >
                                GPT-OSS-120B (Active)
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "byteplus",
                                  model: "custom",
                                })}
                              >
                                -- Gunakan Endpoint ID Custom --
                              </option>
                            </optgroup>
                            <optgroup label="OpenRouter">
                              <option
                                value={JSON.stringify({
                                  provider: "openrouter",
                                  model: "deepseek/deepseek-r1",
                                })}
                              >
                                DeepSeek R1 (Free)
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "openrouter",
                                  model: "deepseek/deepseek-v4-flash",
                                })}
                              >
                                DeepSeek V4 Flash (Free)
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "openrouter",
                                  model: "anthropic/claude-3.5-sonnet",
                                })}
                              >
                                Claude 3.5 Sonnet
                              </option>
                              <option
                                value={JSON.stringify({
                                  provider: "openrouter",
                                  model: "custom",
                                })}
                              >
                                -- Gunakan Model ID Custom --
                              </option>
                            </optgroup>
                          </select>

                          {selectedEngine.provider === "gemini" &&
                            selectedEngine.model.startsWith("gemini-2") && (
                              <label className="flex items-center gap-2 px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                                <input
                                  type="checkbox"
                                  checked={useLiveSearch}
                                  onChange={(e) => setUseLiveSearch(e.target.checked)}
                                  disabled={isResearching}
                                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 cursor-pointer"
                                />
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 select-none">
                                  🌍 Live Search
                                </span>
                              </label>
                            )}

                          {selectedEngine.provider === "openrouter" && (
                            <label className="flex items-center gap-2 px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                              <input
                                type="checkbox"
                                checked={selectedEngine.useReasoning || false}
                                onChange={(e) =>
                                  setSelectedEngine({
                                    ...selectedEngine,
                                    useReasoning: e.target.checked,
                                  })
                                }
                                disabled={isResearching}
                                className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 disabled:opacity-50 cursor-pointer"
                              />
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 select-none">
                                🧠 Reasoning
                              </span>
                            </label>
                          )}

                          {(selectedEngine.provider === "byteplus" ||
                            selectedEngine.provider === "openrouter") &&
                            selectedEngine.model === "custom" && (
                              <input
                                type="text"
                                placeholder={
                                  selectedEngine.provider === "byteplus"
                                    ? "Masukkan Endpoint ID (ep-...)"
                                    : "Masukkan Model ID (e.g. meta-llama/...)"
                                }
                                value={customEndpoint}
                                onChange={(e) => setCustomEndpoint(e.target.value)}
                                className="px-3 py-2.5 text-xs font-bold bg-white dark:bg-slate-900 border border-indigo-300 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 w-48"
                              />
                            )}

                          {selectedEngine.provider === "openrouter" && (
                            <button
                              onClick={async () => {
                                try {
                                  const res = await fetch("/api/admin/openrouter/reset-cooldown", {
                                    method: "POST",
                                  });
                                  if (res.ok)
                                    alert("✅ Semua cooldown OpenRouter API key berhasil di-reset!");
                                  else alert("❌ Gagal mereset cooldown.");
                                } catch {
                                  alert("❌ Terjadi kesalahan saat mereset cooldown.");
                                }
                              }}
                              disabled={isResearching}
                              className="px-3 py-2.5 text-[10px] font-bold bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 hover:text-rose-700 dark:bg-rose-950/30 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-900/50 rounded-xl shadow-sm transition-colors active:scale-95 disabled:opacity-50"
                              title="Reset Cooldown Semua Key"
                            >
                              🔄 Reset Key
                            </button>
                          )}
                          <button
                            onClick={handleDeepResearch}
                            disabled={isResearching}
                            className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                          >
                            {isResearching ? (
                              <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                Sedang Riset...
                              </>
                            ) : (
                              <>🔬 Riset ({selectedCount})</>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {stats.unknownCount === 0 ? (
                    <div className="text-center py-20 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      <span className="text-4xl block mb-4 opacity-50">✨</span>
                      <p className="text-slate-700 dark:text-slate-200 font-bold text-lg mb-1">
                        Sistem Bersih!
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                        Tidak ada bahan asing yang antre untuk direview.
                      </p>
                    </div>
                  ) : unknownReports.length === 0 ? (
                    <div className="text-center py-20 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                      <span className="text-4xl block opacity-50">🔍</span>
                      <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                        Tidak ada bahan asing yang cocok dengan pencarian &quot;{trimmedSearch}&quot;.
                      </p>
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="px-4 py-2 text-xs font-bold rounded-lg bg-slate-900 dark:bg-slate-700 text-white hover:bg-black dark:hover:bg-slate-600 transition-colors"
                      >
                        Reset Pencarian
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm transition-opacity duration-200 ${
                          isFetching ? "opacity-60 pointer-events-none" : "opacity-100"
                        }`}
                      >
                        <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                          <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              {authState.canManageKamus && (
                                <th className="p-4 w-12">
                                  <input
                                    type="checkbox"
                                    checked={selectedCount > 0}
                                    onChange={toggleSelectAll}
                                    disabled={isResearching || isSelectingAll}
                                    className="w-4 h-4 rounded accent-indigo-600 cursor-pointer disabled:opacity-50"
                                  />
                                </th>
                              )}
                              <th className="p-4 whitespace-nowrap">Nama Bahan (INCI)</th>
                              <th className="p-4 text-center whitespace-nowrap">Frekuensi Deteksi</th>
                              <th className="p-4 whitespace-nowrap">Laporan Pertama</th>
                              <th className="p-4 text-right whitespace-nowrap">Tindakan Admin</th>
                            </tr>
                          </thead>
                          <motion.tbody
                            key={`${unknownPagination.page}-${trimmedSearch}-${sortBy}`}
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900"
                          >
                            {unknownReports.map((report) => {
                              const isClaimedByMe = report.analyzedBy === authState.adminName;
                              const isClaimedByOther =
                                Boolean(report.analyzedBy) &&
                                report.analyzedBy !== authState.adminName;
                              const isSelected = report.id in selectedItems;

                              return (
                                <motion.tr
                                  variants={itemVariants}
                                  key={report.id}
                                  className={`transition-colors group relative ${
                                    isSelected
                                      ? "bg-indigo-50/40 dark:bg-indigo-950/30"
                                      : isClaimedByMe
                                        ? "bg-emerald-50 dark:bg-emerald-950/30 border-l-4 border-l-emerald-500"
                                        : isClaimedByOther
                                          ? "bg-slate-100 dark:bg-slate-800/50 grayscale-[0.5]"
                                          : "hover:bg-amber-50/30 dark:hover:bg-slate-800/50"
                                  }`}
                                >
                                  {authState.canManageKamus && (
                                    <td className="p-4">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleSelectId(report.id, report.name)}
                                        disabled={
                                          isResearching ||
                                          isClaimedByOther ||
                                          (!isSelected && selectedCount >= 200)
                                        }
                                        className="w-4 h-4 rounded accent-indigo-600 cursor-pointer disabled:opacity-50"
                                      />
                                    </td>
                                  )}
                                  <td className="p-4">
                                    <div className="flex flex-col items-start">
                                      <span
                                        className={`font-black lowercase text-lg ${
                                          isClaimedByOther
                                            ? "text-slate-400"
                                            : "text-amber-700 dark:text-amber-400"
                                        }`}
                                      >
                                        {report.name}
                                      </span>
                                      {report.suggestedMatch && (
                                        <button
                                          type="button"
                                          disabled={!authState.canManageKamus}
                                          onClick={() => openMergeAliasModal(report)}
                                          className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors disabled:opacity-60 disabled:cursor-default text-left"
                                          title="Klik untuk langsung jadikan alias bahan ini"
                                        >
                                          <span>💡 Mirip:</span>
                                          <span className="capitalize underline decoration-dotted">
                                            {report.suggestedMatch.name}
                                          </span>
                                          <span className="text-[10px] opacity-75">
                                            ({report.suggestedMatch.reason})
                                          </span>
                                        </button>
                                      )}
                                      {report.analyzedBy && (
                                        <span
                                          className={`text-[10px] font-black mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md w-fit shadow-sm border ${
                                            isClaimedByMe
                                              ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                                              : "bg-slate-200 text-slate-600 border-slate-300"
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              isClaimedByMe
                                                ? "bg-emerald-500 animate-pulse"
                                                : "bg-slate-400"
                                            }`}
                                          ></span>
                                          {isClaimedByMe
                                            ? "Sedang Anda Cek"
                                            : `Di Cek: ${report.analyzedBy}`}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="p-4 text-center">
                                    <span className="inline-block bg-amber-100 text-amber-800 px-3 py-1 rounded-full font-black text-xs border border-amber-200 shadow-sm">
                                      {report.reportCount}x Dicari
                                    </span>
                                  </td>
                                  <td className="p-4 text-slate-500 dark:text-slate-400 font-medium text-xs">
                                    {new Date(report.createdAt).toLocaleDateString("id-ID")}
                                  </td>
                                  <td className="p-4 text-right">
                                    <div className="flex items-center justify-end gap-3 opacity-80 group-hover:opacity-100 transition-opacity">
                                      {!authState.isViewer && (
                                        <button
                                          onClick={() =>
                                            handleToggleClaim(
                                              report.id,
                                              "unknown",
                                              report.analyzedBy
                                            )
                                          }
                                          disabled={isClaimedByOther}
                                          className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border transition-all ${
                                            isClaimedByMe
                                              ? "bg-emerald-600 text-white border-emerald-700 shadow-sm hover:bg-emerald-700"
                                              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm"
                                          } disabled:opacity-30`}
                                          title={
                                            isClaimedByMe
                                              ? "Selesai Pengecekan"
                                              : "Tandai Sedang Anda Cek"
                                          }
                                        >
                                          {isClaimedByMe ? "✓ Selesai" : "⏳ Cek Bahan"}
                                        </button>
                                      )}

                                      {!authState.isViewer ? (
                                        <button
                                          onClick={() =>
                                            handleDeleteUnknown(report.id, report.name)
                                          }
                                          className="text-slate-400 hover:text-red-600 font-bold text-xs px-2 py-1"
                                        >
                                          🗑️ Abaikan
                                        </button>
                                      ) : (
                                        <span className="text-[10px] font-bold text-slate-400 italic mr-2">
                                          Hanya Pantau
                                        </span>
                                      )}

                                      {authState.canManageKamus && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => openMergeAliasModal(report)}
                                            className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 px-3 py-2 rounded-xl text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap"
                                            title="Gabungkan sebagai alias dari bahan INCI yang sudah ada"
                                          >
                                            <span>🔗</span> Jadikan Alias
                                          </button>
                                          <Link
                                            href={`/admin/dashboard/create?name=${encodeURIComponent(report.name)}`}
                                            className="bg-black text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-800 shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap"
                                          >
                                            <span>✨</span> Buat
                                          </Link>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </motion.tr>
                              );
                            })}
                          </motion.tbody>
                        </table>
                      </div>

                      {/* KONTROL PAGINASI TABEL BAHAN ASING */}
                      <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Menampilkan{" "}
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {startItem}–{endItem}
                          </span>{" "}
                          dari{" "}
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {unknownPagination.totalItems}
                          </span>{" "}
                          bahan asing{" "}
                          <span className="text-slate-400 dark:text-slate-500">
                            (Halaman {unknownPagination.page} / {unknownPagination.totalPages})
                          </span>
                        </p>

                        {unknownPagination.totalPages > 1 && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={unknownPagination.page <= 1 || isFetching}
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
                                  aria-current={
                                    entry === unknownPagination.page ? "page" : undefined
                                  }
                                  className={`min-w-[34px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                    entry === unknownPagination.page
                                      ? "bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600 shadow-sm"
                                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                                  } disabled:cursor-not-allowed`}
                                >
                                  {entry}
                                </button>
                              )
                            )}

                            <button
                              type="button"
                              disabled={
                                unknownPagination.page >= unknownPagination.totalPages || isFetching
                              }
                              onClick={() =>
                                setCurrentPage((p) =>
                                  Math.min(unknownPagination.totalPages, p + 1)
                                )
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
              )}

              {activeTab === "USER" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                >
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 font-medium">
                    Bahan terdaftar yang dilaporkan memiliki ketidaksesuaian fungsi atau manfaat
                    oleh pengguna.
                  </p>

                  {Object.keys(groupedMismatch).length === 0 ? (
                    <div className="text-center py-20 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      <span className="text-4xl block mb-4 opacity-50">🎉</span>
                      <p className="text-slate-700 dark:text-slate-200 font-bold text-lg mb-1">
                        Pengguna Puas!
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                        Tidak ada keluhan ketidaksesuaian data saat ini.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                      <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                        <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="p-4 whitespace-nowrap">Nama Bahan (INCI)</th>
                            <th className="p-4 text-center whitespace-nowrap">Total Keluhan</th>
                            <th className="p-4 whitespace-nowrap text-right">Tindakan Admin</th>
                          </tr>
                        </thead>
                        <motion.tbody
                          variants={containerVariants}
                          initial="hidden"
                          animate="visible"
                          className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900"
                        >
                          {Object.entries(groupedMismatch)
                            .filter(([ingredientName, reports]) => {
                              if (!trimmedSearch) return true;
                              const sq = trimmedSearch.toLowerCase();
                              if (ingredientName.toLowerCase().includes(sq)) return true;

                              const aliases = mismatchAliases[ingredientName.toLowerCase()];
                              if (aliases && aliases.toLowerCase().includes(sq)) return true;

                              return reports.some((r) => r.reason.toLowerCase().includes(sq));
                            })
                            .map(([ingredientName, reports]) => (
                              <motion.tr
                                variants={itemVariants}
                                key={ingredientName}
                                className="hover:bg-rose-50/30 dark:hover:bg-rose-950/20 transition-colors group"
                              >
                                <td className="p-4 font-black text-rose-700 dark:text-rose-400 capitalize">
                                  {ingredientName}
                                </td>
                                <td className="p-4 text-center">
                                  <span className="inline-block bg-rose-100 text-rose-800 px-3 py-1 rounded-full font-black text-xs border border-rose-200 shadow-sm">
                                    {reports.length} Keluhan
                                  </span>
                                </td>
                                <td className="p-4 text-right">
                                  <button
                                    onClick={() => setSelectedIngredient(ingredientName)}
                                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm active:scale-95 flex items-center justify-center gap-1.5 ml-auto"
                                  >
                                    <span>🔍</span> Tinjau Keluhan
                                  </button>
                                </td>
                              </motion.tr>
                            ))}
                        </motion.tbody>
                      </table>
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === "PRODUCT" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                >
                  <div className="flex items-center justify-between gap-3 mb-6">
                    <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                      Produk baru yang dianalisis pengguna tetapi belum terdaftar di Katalog Produk.
                    </p>
                    {isFetchingPending && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0">
                        <span className="w-2.5 h-2.5 border-2 border-indigo-600 dark:border-indigo-400 border-t-transparent rounded-full animate-spin"></span>
                        Memuat...
                      </span>
                    )}
                  </div>

                  {pendingTotalCount === 0 ? (
                    <div className="text-center py-20 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      <span className="text-4xl block mb-4 opacity-50">🛒</span>
                      <p className="text-slate-700 dark:text-slate-200 font-bold text-lg mb-1">
                        Antrean Produk Bersih!
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                        Belum ada produk baru dari analisis pengguna yang perlu ditinjau.
                      </p>
                    </div>
                  ) : pendingProducts.length === 0 ? (
                    <div className="text-center py-20 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                      <span className="text-4xl block opacity-50">🔍</span>
                      <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                        Tidak ada produk baru yang cocok dengan filter atau pencarian saat ini.
                      </p>
                      <button
                        type="button"
                        onClick={handleResetPendingFilters}
                        className="px-4 py-2 text-xs font-bold rounded-lg bg-slate-900 dark:bg-slate-700 text-white hover:bg-black dark:hover:bg-slate-600 transition-colors"
                      >
                        Reset Filter &amp; Pencarian
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm transition-opacity duration-200 ${
                          isFetchingPending ? "opacity-60 pointer-events-none" : "opacity-100"
                        }`}
                      >
                        <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                          <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="p-4 whitespace-nowrap">Nama Produk</th>
                              <th className="p-4 whitespace-nowrap">Klasifikasi</th>
                              <th className="p-4 whitespace-nowrap">Komposisi</th>
                              <th className="p-4 text-center whitespace-nowrap">Frekuensi</th>
                              <th className="p-4 whitespace-nowrap">Pertama Masuk</th>
                              <th className="p-4 text-right whitespace-nowrap">Tindakan Admin</th>
                            </tr>
                          </thead>
                          <motion.tbody
                            key={`${pendingPagination.page}-${pendingSearch}-${pendingTypeFilter}-${pendingSortBy}`}
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900"
                          >
                            {pendingProducts.map((item) => {
                              const isClaimedByMe = item.analyzedBy === authState.adminName;
                              const isClaimedByOther =
                                Boolean(item.analyzedBy) && item.analyzedBy !== authState.adminName;
                              const typeMeta = PRODUCT_TYPE_META[item.tipeProduk];

                              return (
                                <motion.tr
                                  variants={itemVariants}
                                  key={item.id}
                                  className={`transition-colors group relative ${
                                    isClaimedByMe
                                      ? "bg-emerald-50 dark:bg-emerald-950/30 border-l-4 border-l-emerald-500"
                                      : isClaimedByOther
                                        ? "bg-slate-100 dark:bg-slate-800/50 grayscale-[0.5]"
                                        : "hover:bg-blue-50/30 dark:hover:bg-slate-800/50"
                                  }`}
                                >
                                  <td className="p-4 max-w-[260px]">
                                    <div className="flex flex-col items-start">
                                      <span
                                        className={`font-black text-base leading-snug break-words ${
                                          isClaimedByOther
                                            ? "text-slate-400"
                                            : "text-slate-900 dark:text-slate-100"
                                        }`}
                                      >
                                        {item.namaProduk}
                                      </span>
                                      {item.analyzedBy && (
                                        <span
                                          className={`text-[10px] font-black mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md w-fit shadow-sm border ${
                                            isClaimedByMe
                                              ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                                              : "bg-slate-200 text-slate-600 border-slate-300"
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              isClaimedByMe
                                                ? "bg-emerald-500 animate-pulse"
                                                : "bg-slate-400"
                                            }`}
                                          ></span>
                                          {isClaimedByMe
                                            ? "Sedang Anda Cek"
                                            : `Di Cek: ${item.analyzedBy}`}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="p-4 whitespace-nowrap">
                                    <span
                                      className={`inline-block text-[11px] font-black px-2.5 py-1 rounded-full border ${typeMeta.badgeClass}`}
                                    >
                                      {typeMeta.label}
                                    </span>
                                  </td>
                                  <td className="p-4 whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                        {item.ingredientCount} bahan
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setPreviewPendingProduct(item)}
                                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-100 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 transition-colors"
                                      >
                                        👁️ Lihat
                                      </button>
                                    </div>
                                  </td>
                                  <td className="p-4 text-center whitespace-nowrap">
                                    <span className="inline-block bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 px-3 py-1 rounded-full font-black text-xs border border-blue-200 dark:border-blue-800 shadow-sm">
                                      {item.reportCount}x Dianalisis
                                    </span>
                                  </td>
                                  <td className="p-4 text-slate-500 dark:text-slate-400 font-medium text-xs whitespace-nowrap">
                                    {new Date(item.createdAt).toLocaleDateString("id-ID")}
                                  </td>
                                  <td className="p-4 text-right whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-2.5 opacity-85 group-hover:opacity-100 transition-opacity">
                                      {!authState.isViewer && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleTogglePendingClaim(item.id, item.analyzedBy)
                                          }
                                          disabled={isClaimedByOther}
                                          className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border transition-all ${
                                            isClaimedByMe
                                              ? "bg-emerald-600 text-white border-emerald-700 shadow-sm hover:bg-emerald-700"
                                              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm"
                                          } disabled:opacity-30`}
                                          title={
                                            isClaimedByMe
                                              ? "Selesai Pengecekan"
                                              : "Tandai Sedang Anda Cek"
                                          }
                                        >
                                          {isClaimedByMe ? "✓ Selesai" : "⏳ Cek Produk"}
                                        </button>
                                      )}

                                      {!authState.isViewer ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDeletePendingProduct(item.id, item.namaProduk)
                                          }
                                          className="text-slate-400 hover:text-red-600 font-bold text-xs px-2 py-1"
                                        >
                                          🗑️ Abaikan
                                        </button>
                                      ) : (
                                        <span className="text-[10px] font-bold text-slate-400 italic mr-2">
                                          Hanya Pantau
                                        </span>
                                      )}

                                      {authState.canManageKatalog && (
                                        <Link
                                          href={`/admin/products/create?pendingProductId=${encodeURIComponent(item.id)}`}
                                          className="bg-black dark:bg-indigo-600 text-white px-3.5 py-2 rounded-xl text-xs font-bold hover:bg-slate-800 dark:hover:bg-indigo-700 shadow-sm active:scale-95 flex items-center gap-1.5"
                                        >
                                          <span>✨</span> Tambah ke Katalog
                                        </Link>
                                      )}
                                    </div>
                                  </td>
                                </motion.tr>
                              );
                            })}
                          </motion.tbody>
                        </table>
                      </div>

                      {/* KONTROL PAGINASI TABEL PRODUK BARU */}
                      <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Menampilkan{" "}
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {pendingStartItem}–{pendingEndItem}
                          </span>{" "}
                          dari{" "}
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {pendingPagination.totalItems}
                          </span>{" "}
                          produk baru{" "}
                          <span className="text-slate-400 dark:text-slate-500">
                            (Halaman {pendingPagination.page} / {pendingPagination.totalPages})
                          </span>
                        </p>

                        {pendingPagination.totalPages > 1 && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={pendingPagination.page <= 1 || isFetchingPending}
                              onClick={() => setPendingPage((p) => Math.max(1, p - 1))}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            >
                              ‹ Sebelumnya
                            </button>

                            {pendingPageNumbers.map((entry, idx) =>
                              entry === "ellipsis" ? (
                                <span
                                  key={`pending-ellipsis-${idx}`}
                                  className="px-2 py-1.5 text-xs font-bold text-slate-400 dark:text-slate-500 select-none"
                                >
                                  ...
                                </span>
                              ) : (
                                <button
                                  key={entry}
                                  type="button"
                                  disabled={isFetchingPending}
                                  onClick={() => setPendingPage(entry)}
                                  aria-current={
                                    entry === pendingPagination.page ? "page" : undefined
                                  }
                                  className={`min-w-[34px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                    entry === pendingPagination.page
                                      ? "bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600 shadow-sm"
                                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                                  } disabled:cursor-not-allowed`}
                                >
                                  {entry}
                                </button>
                              )
                            )}

                            <button
                              type="button"
                              disabled={
                                pendingPagination.page >= pendingPagination.totalPages ||
                                isFetchingPending
                              }
                              onClick={() =>
                                setPendingPage((p) =>
                                  Math.min(pendingPagination.totalPages, p + 1)
                                )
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
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
