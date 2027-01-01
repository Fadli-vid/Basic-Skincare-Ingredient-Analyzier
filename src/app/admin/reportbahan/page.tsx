// src/app/admin/reportbahan/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, Search, X } from "lucide-react";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import {
  useDeepResearch,
  type ResearchEngine,
} from "@/components/DeepResearchProvider";
import SystemUnknownsTab from "@/components/admin/reportbahan/SystemUnknownsTab";
import UserMismatchTab from "@/components/admin/reportbahan/UserMismatchTab";
import PendingProductsTab from "@/components/admin/reportbahan/PendingProductsTab";
import UserAppReviewsTab from "@/components/admin/reportbahan/UserAppReviewsTab";
import {
  MergeAliasModal,
  MismatchReviewModal,
  PendingProductPreviewModal,
} from "@/components/admin/reportbahan/ReportModals";
import type {
  AppReviewItem,
  AppReviewStats,
  AutocompleteIngredientOption,
  MismatchReport,
  PaginationMeta,
  PendingProductReport,
  ReportStats,
  UnknownReport,
} from "@/components/admin/reportbahan/types";

const ITEMS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 500;
const POLL_INTERVAL_MS = 5000;

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => { };

function readUrlSearchParam(key: string): string {
  if (typeof window === "undefined") return "";
  return (new URLSearchParams(window.location.search).get(key) || "").trim();
}

function readSessionValue(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return sessionStorage.getItem(key) ?? fallback;
}

export default function AdminReportBahan() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // DATA UTAMA
  const [unknownReports, setUnknownReports] = useState<UnknownReport[]>([]);
  const [unknownPagination, setUnknownPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    totalItems: 0,
    totalPages: 1,
  });
  const [mismatchReports, setMismatchReports] = useState<MismatchReport[]>([]);
  const [mismatchAliases, setMismatchAliases] = useState<
    Record<string, string>
  >({});
  const [stats, setStats] = useState<ReportStats>({
    unknownCount: 0,
    mismatchGroupCount: 0,
  });

  // DATA ANTREAN PRODUK BARU
  const [pendingProducts, setPendingProducts] = useState<
    PendingProductReport[]
  >([]);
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

  // DATA REVIEW PENGGUNA (APP CSAT)
  const [appReviews, setAppReviews] = useState<AppReviewItem[]>([]);
  const [appReviewPagination, setAppReviewPagination] =
    useState<PaginationMeta>({
      page: 1,
      limit: ITEMS_PER_PAGE,
      totalItems: 0,
      totalPages: 1,
    });
  const [appReviewStats, setAppReviewStats] = useState<AppReviewStats>({
    totalCount: 0,
    unreadCount: 0,
    rewardedCount: 0,
    avgRating: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  });
  const [settledReviewQueryKey, setSettledReviewQueryKey] = useState("");

  // STATE MODAL "JADIKAN ALIAS"
  const [mergeAliasReport, setMergeAliasReport] =
    useState<UnknownReport | null>(null);
  const [mergeSearchQuery, setMergeSearchQuery] = useState("");
  const [mergeSearchResults, setMergeSearchResults] = useState<
    AutocompleteIngredientOption[]
  >([]);
  const [isSearchingMergeTarget, setIsSearchingMergeTarget] = useState(false);
  const [selectedMergeTarget, setSelectedMergeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isMergingAlias, setIsMergingAlias] = useState(false);
  const [mergeFeedback, setMergeFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [settledQueryKey, setSettledQueryKey] = useState("");

  const [activeTab, setActiveTab] = useState<
    "SYSTEM" | "USER" | "PRODUCT" | "REVIEW"
  >(() => {
    if (readUrlSearchParam("search")) return "SYSTEM";
    const saved = readSessionValue("reportbahan_tab", "SYSTEM");
    if (saved === "USER" || saved === "PRODUCT" || saved === "REVIEW")
      return saved;
    return "SYSTEM";
  });
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(
    null
  );

  // FILTER, SEARCH, & PAGINATION
  const [searchQuery, setSearchQuery] = useState(
    () =>
      readUrlSearchParam("search") ||
      readSessionValue("reportbahan_search", "")
  );
  const [debouncedSearch, setDebouncedSearch] = useState(
    () =>
      readUrlSearchParam("search") ||
      readSessionValue("reportbahan_search", "")
  );
  const [sortBy, setSortBy] = useState(() =>
    readSessionValue("reportbahan_sort", "MOST_REPORTED")
  );
  const [currentPage, setCurrentPage] = useState(() =>
    readUrlSearchParam("search")
      ? 1
      : Math.max(
        1,
        Number.parseInt(readSessionValue("reportbahan_page", "1"), 10) || 1
      )
  );
  const [pendingTypeFilter, setPendingTypeFilter] = useState(() =>
    readSessionValue("reportbahan_product_type", "ALL")
  );
  const [pendingSortBy, setPendingSortBy] = useState(() =>
    readSessionValue("reportbahan_product_sort", "MOST_REPORTED")
  );
  const [pendingPage, setPendingPage] = useState(() =>
    Math.max(
      1,
      Number.parseInt(
        readSessionValue("reportbahan_product_page", "1"),
        10
      ) || 1
    )
  );
  const [reviewRatingFilter, setReviewRatingFilter] = useState(() =>
    readSessionValue("reportbahan_review_rating", "ALL")
  );
  const [reviewStatusFilter, setReviewStatusFilter] = useState(() =>
    readSessionValue("reportbahan_review_status", "ALL")
  );
  const [reviewPage, setReviewPage] = useState(() =>
    Math.max(
      1,
      Number.parseInt(readSessionValue("reportbahan_review_page", "1"), 10) || 1
    )
  );

  // DEEP RESEARCH
  const [selectedItems, setSelectedItems] = useState<Record<string, string>>(
    {}
  );
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const { isResearching, startResearch } = useDeepResearch();
  const [selectedEngine, setSelectedEngine] = useState<ResearchEngine>({
    provider: "gemini",
    model: "gemini-2.5-pro",
  });
  const [customEndpoint, setCustomEndpoint] = useState("");
  const [useLiveSearch, setUseLiveSearch] = useState(false);
  const [autoReportUnknowns, setAutoReportUnknowns] = useState(true);

  // EVALUASI PROFIL & HAK AKSES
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
          accessDeniedMessage:
            "Anda tidak memiliki wewenang memantau Pusat Tinjauan.",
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
        canManageKamus: false,
        canManageKatalog: false,
        isSuperAdmin: false,
        hasBannerPermission: false,
        accessDeniedMessage: "",
      };
    }
  }, [isHydrated]);

  const isAuthorized = authState.status === "authorized";

  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    }
  }, [authState.status, router]);

  // TARIK KONFIGURASI AUTO-REPORT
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

  // DEBOUNCE SEARCH
  useEffect(() => {
    if (!isAuthorized) return;
    if (searchQuery === debouncedSearch) return;

    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
      setPendingPage(1);
      setReviewPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearch, isAuthorized]);

  // SIMPAN STATE KE SESSION STORAGE
  useEffect(() => {
    if (!isHydrated) return;
    sessionStorage.setItem("reportbahan_tab", activeTab);
    sessionStorage.setItem("reportbahan_search", searchQuery);
    sessionStorage.setItem("reportbahan_sort", sortBy);
    sessionStorage.setItem("reportbahan_page", String(currentPage));
    sessionStorage.setItem("reportbahan_product_type", pendingTypeFilter);
    sessionStorage.setItem("reportbahan_product_sort", pendingSortBy);
    sessionStorage.setItem("reportbahan_product_page", String(pendingPage));
    sessionStorage.setItem("reportbahan_review_rating", reviewRatingFilter);
    sessionStorage.setItem("reportbahan_review_status", reviewStatusFilter);
    sessionStorage.setItem("reportbahan_review_page", String(reviewPage));
  }, [
    activeTab,
    searchQuery,
    sortBy,
    currentPage,
    pendingTypeFilter,
    pendingSortBy,
    pendingPage,
    reviewRatingFilter,
    reviewStatusFilter,
    reviewPage,
    isHydrated,
  ]);

  const trimmedSearch = debouncedSearch.trim();
  const queryKey = `${currentPage}|${trimmedSearch}|${sortBy}`;
  const isFetching = isAuthorized && settledQueryKey !== queryKey;

  const pendingSearch = activeTab === "PRODUCT" ? trimmedSearch : "";
  const pendingQueryKey = `${pendingPage}|${pendingSearch}|${pendingTypeFilter}|${pendingSortBy}`;
  const isFetchingPending =
    isAuthorized && settledPendingQueryKey !== pendingQueryKey;

  const reviewSearch = activeTab === "REVIEW" ? trimmedSearch : "";
  const reviewQueryKey = `${reviewPage}|${reviewSearch}|${reviewRatingFilter}|${reviewStatusFilter}`;
  const isFetchingReviews =
    isAuthorized && settledReviewQueryKey !== reviewQueryKey;

  // FETCH BAHAN ASING & KELUHAN PENGGUNA
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE),
      sort: sortBy,
    });
    if (trimmedSearch) params.set("search", trimmedSearch);

    (async () => {
      try {
        const res = await fetch(`/api/admin/reportbahan?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.ok) {
          const data = await res.json();
          setUnknownReports(
            Array.isArray(data.unknownReports) ? data.unknownReports : []
          );
          if (data.unknownPagination) {
            setUnknownPagination(data.unknownPagination);
            if (data.unknownPagination.page !== currentPage) {
              setCurrentPage(data.unknownPagination.page);
            }
          }
          setMismatchReports(
            Array.isArray(data.mismatchReports) ? data.mismatchReports : []
          );
          setMismatchAliases(data.mismatchAliases ?? {});
          if (data.stats) setStats(data.stats);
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

  // FETCH ANTREAN PRODUK BARU
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(pendingPage),
      limit: String(ITEMS_PER_PAGE),
      type: pendingTypeFilter,
      sort: pendingSortBy,
    });
    if (pendingSearch) params.set("search", pendingSearch);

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

  // FETCH REVIEW PENGGUNA (APP CSAT)
  useEffect(() => {
    if (!isAuthorized) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(reviewPage),
      limit: String(ITEMS_PER_PAGE),
      rating: reviewRatingFilter,
      status: reviewStatusFilter,
    });
    if (reviewSearch) params.set("search", reviewSearch);

    (async () => {
      try {
        const res = await fetch(
          `/api/admin/reportbahan/app-reviews?${params.toString()}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        if (res.ok) {
          const data = await res.json();
          setAppReviews(Array.isArray(data.items) ? data.items : []);
          if (data.pagination) {
            setAppReviewPagination(data.pagination);
            if (data.pagination.page !== reviewPage) {
              setReviewPage(data.pagination.page);
            }
          }
          if (data.stats) {
            setAppReviewStats(data.stats);
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil review pengguna:", error);
      } finally {
        if (!controller.signal.aborted) {
          setSettledReviewQueryKey(reviewQueryKey);
        }
      }
    })();

    return () => controller.abort();
  }, [
    isAuthorized,
    reviewPage,
    reviewSearch,
    reviewRatingFilter,
    reviewStatusFilter,
    refreshNonce,
    reviewQueryKey,
  ]);

  // POLLING 5 DETIK SAAT TAB BROWSER AKTIF
  useEffect(() => {
    if (!isAuthorized) return;
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        setRefreshNonce((n) => n + 1);
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [isAuthorized]);

  // AUTOCOMPLETE TARGET MERGE ALIAS
  const trimmedMergeQuery = mergeSearchQuery.trim();
  const canSearchMerge =
    Boolean(mergeAliasReport) && trimmedMergeQuery.length >= 2;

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

  const groupedMismatch = useMemo(
    () =>
      mismatchReports.reduce(
        (acc, report) => {
          if (!acc[report.ingredientName]) acc[report.ingredientName] = [];
          acc[report.ingredientName].push(report);
          return acc;
        },
        {} as Record<string, MismatchReport[]>
      ),
    [mismatchReports]
  );

  // HANDLERS
  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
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

  const handleDeleteUnknown = async (id: string, name: string) => {
    if (authState.isViewer) return;
    if (
      !window.confirm(`Abaikan dan hapus bahan "${name}" dari antrean sistem?`)
    )
      return;
    try {
      const res = await fetch(`/api/admin/reportbahan?id=${id}&type=unknown`, {
        method: "DELETE",
      });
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
    if (
      !window.confirm(
        `Abaikan dan hapus semua laporan pengguna terkait "${ingredientName}"?`
      )
    )
      return;

    const reportsToDelete = mismatchReports.filter(
      (r) => r.ingredientName === ingredientName
    );
    try {
      await Promise.all(
        reportsToDelete.map((r) =>
          fetch(`/api/admin/reportbahan?id=${r.id}&type=mismatch`, {
            method: "DELETE",
          })
        )
      );
      setMismatchReports((prev) =>
        prev.filter((r) => r.ingredientName !== ingredientName)
      );
      setSelectedIngredient(null);
      setRefreshNonce((n) => n + 1);
    } catch {
      alert("Terjadi kesalahan saat menghapus laporan pengguna.");
    }
  };

  const handleQuickEdit = (ingredientName: string) => {
    if (!authState.canManageKamus) return;
    sessionStorage.setItem("admin_search", ingredientName);
    sessionStorage.setItem("admin_page", "1");
    router.push("/admin/dashboard");
  };

  const toggleSelectId = (id: string, name: string) => {
    setSelectedItems((prev) => {
      const next = { ...prev };
      if (id in next) delete next[id];
      else if (Object.keys(next).length < 200) next[id] = name;
      return next;
    });
  };

  const toggleSelectAll = async () => {
    if (Object.keys(selectedItems).length > 0) {
      setSelectedItems({});
      return;
    }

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
      if (trimmedSearch) params.set("search", trimmedSearch);
      const res = await fetch(`/api/admin/reportbahan?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        const next: Record<string, string> = {};
        for (const item of (json.items ?? []) as {
          id: string;
          name: string;
        }[]) {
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
    if (
      !authState.canManageKamus ||
      Object.keys(selectedItems).length === 0 ||
      isResearching
    )
      return;

    const selectedNames = Object.values(selectedItems);
    const engineToUse = { ...selectedEngine };
    if (
      (engineToUse.provider === "byteplus" ||
        engineToUse.provider === "openrouter") &&
      engineToUse.model === "custom"
    ) {
      if (!customEndpoint.trim()) {
        alert("Silakan masukkan Endpoint / Model ID terlebih dahulu!");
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

  const handleToggleUnknownClaim = async (
    id: string,
    currentClaim: string | null | undefined
  ) => {
    if (authState.isViewer) return;
    const action = currentClaim ? "unclaim" : "claim";
    if (
      currentClaim &&
      currentClaim !== authState.adminName &&
      action === "claim"
    ) {
      if (
        !window.confirm(
          `Bahan ini sedang dianalisis oleh ${currentClaim}. Ambil alih?`
        )
      )
        return;
    }
    try {
      const res = await fetch("/api/admin/reportbahan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          type: "unknown",
          adminName: authState.adminName,
          action,
        }),
      });
      if (res.ok) {
        setUnknownReports((prev) =>
          prev.map((r) =>
            r.id === id
              ? {
                ...r,
                analyzedBy: action === "claim" ? authState.adminName : null,
              }
              : r
          )
        );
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
    if (
      currentClaim &&
      currentClaim !== authState.adminName &&
      action === "claim"
    ) {
      if (
        !window.confirm(
          `Produk ini sedang dicek oleh ${currentClaim}. Ambil alih?`
        )
      )
        return;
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
              ? {
                ...item,
                analyzedBy: action === "claim" ? authState.adminName : null,
              }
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
    if (
      !window.confirm(
        `Abaikan dan hapus produk "${namaProduk}" dari antrean tinjauan?`
      )
    )
      return;
    try {
      const res = await fetch(
        `/api/admin/reportproduk?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setPreviewPendingProduct((prev) => (prev?.id === id ? null : prev));
        setRefreshNonce((n) => n + 1);
      }
    } catch {
      alert("Terjadi kesalahan saat menghapus antrean produk.");
    }
  };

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
      if (!res.ok) throw new Error(data.message || "Gagal menggabungkan alias.");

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
      alert(data.message);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan.";
      setMergeFeedback({ type: "error", text: msg });
    } finally {
      setIsMergingAlias(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setCurrentPage(1);
    setPendingPage(1);
    setReviewPage(1);
  };

  const handleToggleAppReviewReviewed = async (item: AppReviewItem) => {
    if (authState.isViewer) return;
    try {
      const res = await fetch("/api/admin/reportbahan/app-reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          action: "TOGGLE_REVIEWED",
          isReviewed: !item.isReviewed,
        }),
      });
      if (res.ok) {
        setRefreshNonce((n) => n + 1);
      }
    } catch (error) {
      console.error("Gagal mengubah status review:", error);
    }
  };

  const handleDeleteAppReview = async (item: AppReviewItem) => {
    if (authState.isViewer) return;
    const label = item.user?.name || item.user?.email || "pengguna";
    if (
      !window.confirm(
        `Hapus ulasan aplikasi dari "${label}" (rating ${item.rating}/5)?`
      )
    ) {
      return;
    }

    try {
      const res = await fetch(
        `/api/admin/reportbahan/app-reviews?id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        fetch("/api/admin/log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            adminName: authState.adminName,
            adminRole: authState.adminRole,
            action: "DELETE",
            target: `Review Aplikasi: ${label} (${item.rating}/5)`,
            details: item.comment
              ? item.comment.slice(0, 140)
              : "Tanpa komentar",
          }),
        }).catch(() => {});
        setRefreshNonce((n) => n + 1);
      }
    } catch {
      alert("Terjadi kesalahan saat menghapus review pengguna.");
    }
  };

  const handleResetPendingFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setPendingTypeFilter("ALL");
    setPendingPage(1);
  };

  const isSearchPending = searchQuery !== debouncedSearch;

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center p-4">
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
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-mesh-bg relative overflow-x-clip p-3 sm:p-5 md:p-8">
      {/* MODALS TERPISAH */}
      <MergeAliasModal
        report={mergeAliasReport}
        searchQuery={mergeSearchQuery}
        onSearchQueryChange={setMergeSearchQuery}
        searchResults={visibleMergeSearchResults}
        isSearching={isSearchingMergeTarget}
        selectedTarget={selectedMergeTarget}
        onSelectTarget={setSelectedMergeTarget}
        isMerging={isMergingAlias}
        feedback={mergeFeedback}
        onClose={closeMergeAliasModal}
        onConfirm={handleConfirmMergeAlias}
      />

      <MismatchReviewModal
        ingredientName={selectedIngredient}
        reports={
          selectedIngredient ? groupedMismatch[selectedIngredient] || [] : []
        }
        isViewer={authState.isViewer}
        canManageKamus={authState.canManageKamus}
        isResearching={isResearching}
        onClose={() => setSelectedIngredient(null)}
        onDeleteAll={handleDeleteMismatchGroup}
        onForceResearch={(name) => {
          startResearch(
            [name],
            authState.adminName,
            authState.adminRole,
            selectedEngine,
            useLiveSearch,
            true
          );
          setSelectedIngredient(null);
        }}
        onQuickEdit={handleQuickEdit}
      />

      <PendingProductPreviewModal
        product={previewPendingProduct}
        isViewer={authState.isViewer}
        canManageKatalog={authState.canManageKatalog}
        onClose={() => setPreviewPendingProduct(null)}
        onDelete={handleDeletePendingProduct}
      />

      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 relative z-10">
        {/* HEADER & NAVIGASI TERPUSAT */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Pusat Tinjauan"
          subtitle="Kelola bahan asing, keluhan pengguna, produk baru, & review aplikasi."
          hasBannerPermission={authState.hasBannerPermission}
          navBadges={{
            unknownCount: stats.unknownCount,
            mismatchCount: stats.mismatchGroupCount,
            pendingProductsCount: pendingTotalCount,
          }}
        />

        {/* 4 KARTU RINGKASAN INTERAKTIF (KLIKABEL PINDAH TAB) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("SYSTEM")}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === "SYSTEM"
                ? "bg-white dark:bg-slate-900 border-amber-400/90 dark:border-amber-600 shadow-sm ring-2 ring-amber-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-800"
              }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider truncate">
                Bahan Asing
              </span>
              <AppIcon
                name="robot"
                size={16}
                className="hidden sm:inline-block"
              />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {stats.unknownCount}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Antrean dari sistem
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("USER")}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === "USER"
                ? "bg-white dark:bg-slate-900 border-rose-400/90 dark:border-rose-600 shadow-sm ring-2 ring-rose-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800"
              }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider truncate">
                Keluhan Bahan
              </span>
              <AppIcon
                name="user"
                size={16}
                className="hidden sm:inline-block"
              />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {stats.mismatchGroupCount}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Laporan dari pengguna
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("PRODUCT")}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === "PRODUCT"
                ? "bg-white dark:bg-slate-900 border-sky-400/90 dark:border-sky-600 shadow-sm ring-2 ring-sky-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-800"
              }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-sky-700 dark:text-sky-400 uppercase tracking-wider truncate">
                Produk Baru
              </span>
              <AppIcon
                name="cart"
                size={16}
                className="hidden sm:inline-block"
              />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {pendingTotalCount}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              Belum masuk katalog
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("REVIEW")}
            className={`text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === "REVIEW"
                ? "bg-white dark:bg-slate-900 border-emerald-400/90 dark:border-emerald-600 shadow-sm ring-2 ring-emerald-500/10"
                : "bg-white/90 dark:bg-slate-900/90 border-slate-200/85 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800"
              }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider truncate">
                Review Pengguna
              </span>
              <AppIcon
                name="star"
                size={16}
                className="hidden sm:inline-block"
              />
            </div>
            <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums leading-none">
              {appReviewStats.totalCount}
            </p>
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 truncate">
              {appReviewStats.totalCount > 0
                ? `Rata-rata ${appReviewStats.avgRating.toFixed(1)}/5${appReviewStats.unreadCount > 0 ? ` · ${appReviewStats.unreadCount} baru` : ""}`
                : "Belum ada ulasan"}
            </p>
          </button>
        </div>

        {/* KARTU KONTEN UTAMA */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 overflow-hidden"
        >
          {/* TOOLBAR ATAS: TAB + AUTO-REPORT + PENCARIAN & SORT */}
          <div className="p-4 sm:px-6 sm:pt-5 sm:pb-4 border-b border-slate-100 dark:border-slate-800 space-y-3.5">
            {/* Baris 1: Tab + Link Laporan Bug + Toggle Auto-Report */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("SYSTEM")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${activeTab === "SYSTEM"
                      ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                >
                  <AppIcon name="robot" size={14} />
                  <span>Bahan Asing</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${activeTab === "SYSTEM"
                        ? "bg-white/20 text-white"
                        : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                      }`}
                  >
                    {stats.unknownCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("PRODUCT")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${activeTab === "PRODUCT"
                      ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                >
                  <AppIcon name="cart" size={14} />
                  <span>Produk Baru</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${activeTab === "PRODUCT"
                        ? "bg-white/20 text-white"
                        : "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                      }`}
                  >
                    {pendingTotalCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("USER")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${activeTab === "USER"
                      ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                >
                  <AppIcon name="user" size={14} />
                  <span>Keluhan Pengguna</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${activeTab === "USER"
                        ? "bg-white/20 text-white"
                        : "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                      }`}
                  >
                    {stats.mismatchGroupCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("REVIEW")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${activeTab === "REVIEW"
                      ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                >
                  <AppIcon name="star" size={14} />
                  <span>Review</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${activeTab === "REVIEW"
                        ? "bg-white/20 text-white"
                        : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      }`}
                  >
                    {appReviewStats.totalCount}
                  </span>
                </button>

                {(authState.isSuperAdmin || authState.adminRole === "ADMIN") && (
                  <Link
                    href="/admin/reportbahan/bugreportuser"
                    className="px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/90 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 transition-all inline-flex items-center gap-1.5"
                  >
                    <AppIcon name="bug" size={14} />
                    <span>Laporan Bug</span>
                    <ArrowUpRight className="w-3 h-3 opacity-60" />
                  </Link>
                )}
              </div>

              {/* Compact Auto-Report Switch */}
              {!authState.isViewer && (
                <label
                  className="inline-flex items-center justify-between lg:justify-end gap-2.5 px-3 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 cursor-pointer shrink-0"
                  title="Jika aktif, bahan yang tidak dikenali saat analisis pengguna otomatis dicatat ke antrean Bahan Asing."
                >
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Auto-Catat Bahan Asing
                  </span>
                  <span className="relative inline-flex items-center">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={autoReportUnknowns}
                      onChange={handleToggleAutoReport}
                    />
                    <span className="w-9 h-5 bg-slate-300 dark:bg-slate-600 rounded-full peer peer-checked:bg-teal-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
                  </span>
                </label>
              )}
            </div>

            {/* Baris 2: Pencarian & Sort Terpadu */}
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder={
                    activeTab === "SYSTEM"
                      ? "Cari nama bahan asing..."
                      : activeTab === "PRODUCT"
                        ? "Cari nama produk baru..."
                        : activeTab === "REVIEW"
                          ? "Cari komentar, nama, atau email pengguna..."
                          : "Cari bahan atau isi keluhan..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 transition-all"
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

              {activeTab === "SYSTEM" && (
                <select
                  aria-label="Urutkan bahan asing"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-teal-500 cursor-pointer shrink-0"
                >
                  <option value="MOST_REPORTED">Paling Sering Dicari</option>
                  <option value="NEWEST">Terbaru</option>
                  <option value="OLDEST">Terlama</option>
                  <option value="A_Z">Abjad A – Z</option>
                </select>
              )}

              {activeTab === "PRODUCT" && (
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <select
                    aria-label="Filter tipe produk baru"
                    value={pendingTypeFilter}
                    onChange={(e) => {
                      setPendingTypeFilter(e.target.value);
                      setPendingPage(1);
                    }}
                    className="px-3 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-teal-500 cursor-pointer"
                  >
                    <option value="ALL">Semua Tipe</option>
                    <option value="FACEWASH">Facewash</option>
                    <option value="MOISTURIZER">Moisturizer</option>
                    <option value="SUNSCREEN">Sunscreen</option>
                  </select>

                  <select
                    aria-label="Urutkan produk baru"
                    value={pendingSortBy}
                    onChange={(e) => {
                      setPendingSortBy(e.target.value);
                      setPendingPage(1);
                    }}
                    className="px-3 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-teal-500 cursor-pointer"
                  >
                    <option value="MOST_REPORTED">Paling Sering Dianalisis</option>
                    <option value="NEWEST">Terbaru</option>
                    <option value="OLDEST">Terlama</option>
                    <option value="A_Z">Abjad A – Z</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* ISI TAB AKTIF */}
          <div className="p-4 sm:p-6">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <div className="w-9 h-9 border-3 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-semibold">
                  Menarik data pelaporan...
                </p>
              </div>
            ) : activeTab === "SYSTEM" ? (
              <SystemUnknownsTab
                reports={unknownReports}
                totalUnknownCount={stats.unknownCount}
                pagination={unknownPagination}
                trimmedSearch={trimmedSearch}
                sortBy={sortBy}
                isFetching={isFetching}
                adminName={authState.adminName}
                isViewer={authState.isViewer}
                canManageKamus={authState.canManageKamus}
                selectedItems={selectedItems}
                isSelectingAll={isSelectingAll}
                isResearching={isResearching}
                selectedEngine={selectedEngine}
                customEndpoint={customEndpoint}
                useLiveSearch={useLiveSearch}
                onToggleSelectId={toggleSelectId}
                onToggleSelectAll={toggleSelectAll}
                onEngineChange={setSelectedEngine}
                onCustomEndpointChange={setCustomEndpoint}
                onUseLiveSearchChange={setUseLiveSearch}
                onDeepResearch={handleDeepResearch}
                onToggleClaim={handleToggleUnknownClaim}
                onDelete={handleDeleteUnknown}
                onOpenMergeAlias={openMergeAliasModal}
                onClearSearch={handleClearSearch}
                onPageChange={setCurrentPage}
              />
            ) : activeTab === "USER" ? (
              <UserMismatchTab
                groupedMismatch={groupedMismatch}
                mismatchAliases={mismatchAliases}
                trimmedSearch={trimmedSearch}
                onSelectIngredient={setSelectedIngredient}
              />
            ) : activeTab === "REVIEW" ? (
              <UserAppReviewsTab
                items={appReviews}
                stats={appReviewStats}
                pagination={appReviewPagination}
                ratingFilter={reviewRatingFilter}
                statusFilter={reviewStatusFilter}
                isFetching={isFetchingReviews}
                isViewer={authState.isViewer}
                canReward={
                  authState.isSuperAdmin || authState.adminRole === "ADMIN"
                }
                adminName={authState.adminName}
                onRatingFilterChange={(rating) => {
                  setReviewRatingFilter(rating);
                  setReviewPage(1);
                }}
                onStatusFilterChange={(status) => {
                  setReviewStatusFilter(status);
                  setReviewPage(1);
                }}
                onPageChange={setReviewPage}
                onToggleReviewed={handleToggleAppReviewReviewed}
                onDelete={handleDeleteAppReview}
                onRewardSubmitted={() => setRefreshNonce((n) => n + 1)}
              />
            ) : (
              <PendingProductsTab
                products={pendingProducts}
                totalPendingCount={pendingTotalCount}
                pagination={pendingPagination}
                pendingSearch={pendingSearch}
                pendingTypeFilter={pendingTypeFilter}
                pendingSortBy={pendingSortBy}
                isFetching={isFetchingPending}
                adminName={authState.adminName}
                isViewer={authState.isViewer}
                canManageKatalog={authState.canManageKatalog}
                onPreview={setPreviewPendingProduct}
                onToggleClaim={handleTogglePendingClaim}
                onDelete={handleDeletePendingProduct}
                onResetFilters={handleResetPendingFilters}
                onPageChange={setPendingPage}
              />
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
