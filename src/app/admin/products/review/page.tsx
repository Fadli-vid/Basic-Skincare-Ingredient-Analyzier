// src/app/admin/products/review/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  X,
  Star,
  MessageSquare,
  Trash2,
  User as UserIcon,
  Calendar,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import PaginationBar from "@/components/admin/reportbahan/PaginationBar";
import {
  type AdminProfile,
  type PaginationMeta,
  getPrimaryProductImage,
} from "@/components/admin/products/types";

const ITEMS_PER_PAGE = 10;

interface ReviewProduct {
  namaProduk: string;
  gambarUrl: string | null;
}

interface ReviewItem {
  id: string;
  productId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  product: ReviewProduct;
  user: {
    name: string | null;
    email: string | null;
  };
}

interface GroupedProductReviews {
  productId: string;
  product: ReviewProduct;
  reviews: ReviewItem[];
  avgRating: number;
}

const emptySubscribe = () => () => {};

export default function AdminReviewsPage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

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
      const hasReviewPerm =
        isSuperAdmin || isViewer || permissions.includes("MANAGE_ULASAN");
      const hasBannerPerm = isSuperAdmin || permissions.includes("MANAGE_BENNER");

      if (!hasReviewPerm) {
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
      alert("Akses Ditolak: Anda tidak memiliki izin untuk mengelola Moderasi Ulasan.");
      router.push("/admin/dashboard");
    }
  }, [authState.status, router]);

  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/admin/reviews", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setReviews(Array.isArray(data) ? data : []);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal menarik data ulasan:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [authState.status]);

  const handleLogout = () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  const handleDeleteReview = async (id: string, userName: string, productName: string) => {
    if (authState.isViewer) {
      alert("Akses Ditolak: Akun Viewer hanya diizinkan memantau data.");
      return;
    }

    if (
      !window.confirm(
        `Hapus permanen ulasan dari "${userName}" pada produk "${productName}"?`
      )
    ) {
      return;
    }

    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/reviews?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      if (res.ok) {
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);
            fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Admin",
                adminEmail: profile.username || "Admin",
                adminRole: profile.role || "ADMIN",
                action: "DELETE",
                entity: "REVIEW",
                details: `Menghapus ulasan dari ${userName} pada produk ${productName}`,
              }),
            }).catch(() => {});
          } catch {
            // ignore
          }
        }

        setReviews((prev) => prev.filter((r) => r.id !== id));
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.message || "Gagal menghapus ulasan.");
      }
    } catch {
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setDeletingId(null);
    }
  };

  const groupedProducts = useMemo<GroupedProductReviews[]>(() => {
    const map = new Map<
      string,
      { productId: string; product: ReviewProduct; reviews: ReviewItem[] }
    >();
    for (const r of reviews) {
      const existing = map.get(r.productId);
      if (existing) {
        existing.reviews.push(r);
      } else {
        map.set(r.productId, {
          productId: r.productId,
          product: r.product,
          reviews: [r],
        });
      }
    }
    return Array.from(map.values())
      .map((entry) => {
        const total = entry.reviews.reduce((sum, item) => sum + item.rating, 0);
        return {
          ...entry,
          avgRating: entry.reviews.length > 0 ? total / entry.reviews.length : 0,
        };
      })
      .sort((a, b) => b.reviews.length - a.reviews.length);
  }, [reviews]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groupedProducts;
    return groupedProducts.filter(
      (group) =>
        group.product.namaProduk.toLowerCase().includes(q) ||
        group.reviews.some(
          (r) =>
            (r.user.name || "").toLowerCase().includes(q) ||
            (r.user.email || "").toLowerCase().includes(q) ||
            (r.comment || "").toLowerCase().includes(q)
        )
    );
  }, [groupedProducts, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedProducts = useMemo(() => {
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredProducts, safePage]);

  const pagination: PaginationMeta = useMemo(
    () => ({
      page: safePage,
      limit: ITEMS_PER_PAGE,
      totalItems: filteredProducts.length,
      totalPages,
    }),
    [safePage, filteredProducts.length, totalPages]
  );

  const activeGroup = useMemo(
    () => groupedProducts.find((g) => g.productId === selectedProductId) || null,
    [groupedProducts, selectedProductId]
  );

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
          navBadges={{ reviewsTotal: reviews.length }}
        />

        {/* MAIN MODERATION CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-teal-400 to-indigo-500" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Header + Search Row */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/70 flex items-center justify-center shrink-0">
                  <AppIcon name="star" size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                      Moderasi Ulasan Produk
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70 tabular-nums">
                      {reviews.length} ulasan · {groupedProducts.length} produk
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Pantau rating komunitas dan hapus komentar yang melanggar pedoman.
                  </p>
                </div>
              </div>

              {/* Search Input */}
              <div className="relative w-full md:w-80 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari produk, pengulas, atau isi ulasan..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setCurrentPage(1);
                    }}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Content */}
            {isLoading ? (
              <div className="py-16 text-center space-y-2.5">
                <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  Memuat daftar ulasan...
                </p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="py-16 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2 px-4">
                <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center mx-auto shadow-2xs">
                  <AppIcon name="star" size={24} />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {searchQuery.trim()
                    ? "Tidak ada ulasan yang cocok dengan pencarian"
                    : "Belum ada ulasan produk dari pengguna"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ulasan yang dikirim pengguna pada produk rekomendasi akan tampil di sini.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Produk</th>
                        <th className="py-3 px-3">Rating Rata-rata</th>
                        <th className="py-3 px-3">Total Ulasan</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {paginatedProducts.map((item) => {
                        const thumb = getPrimaryProductImage(item.product.gambarUrl);

                        return (
                          <tr
                            key={item.productId}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                                  {thumb ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumb}
                                      alt={item.product.namaProduk}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <AppIcon name="package" size={20} />
                                  )}
                                </div>
                                <span className="font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
                                  {item.product.namaProduk}
                                </span>
                              </div>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/70">
                                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                                <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                                  {item.avgRating.toFixed(1)}
                                </span>
                                <span className="text-[10px] font-semibold text-amber-600/80 dark:text-amber-400/80">
                                  / 5.0
                                </span>
                              </div>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold tabular-nums">
                                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                                {item.reviews.length} ulasan
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedProductId(item.productId)}
                                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Lihat &amp; Moderasi
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  pagination={pagination}
                  itemLabel="produk berulasan"
                  isFetching={false}
                  onPageChange={(nextPage) => setCurrentPage(nextPage)}
                />
              </>
            )}
          </div>
        </motion.div>
      </div>

      {/* MODERATION MODAL */}
      <AnimatePresence>
        {activeGroup && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setSelectedProductId(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800"
            >
              <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-teal-400 to-indigo-500 shrink-0" />

              {/* Modal Header */}
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                      {activeGroup.product.namaProduk}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2.5 mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      {activeGroup.avgRating.toFixed(1)}
                    </span>
                    <span>·</span>
                    <span>{activeGroup.reviews.length} ulasan aktif</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProductId(null)}
                  aria-label="Tutup modal"
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-3">
                {activeGroup.reviews.map((rev) => {
                  const reviewerName = rev.user.name || rev.user.email || "Pengguna";
                  const dateLabel = new Date(rev.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  });

                  return (
                    <div
                      key={rev.id}
                      className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                            <UserIcon className="w-4 h-4 text-slate-400" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                              {reviewerName}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                              <span className="inline-flex items-center gap-0.5">
                                {Array.from({ length: 5 }).map((_, i) => (
                                  <Star
                                    key={i}
                                    className={`w-3 h-3 ${
                                      i < rev.rating
                                        ? "text-amber-500 fill-amber-400"
                                        : "text-slate-300 dark:text-slate-600"
                                    }`}
                                  />
                                ))}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {dateLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {rev.comment?.trim() ? (
                            rev.comment
                          ) : (
                            <span className="italic text-slate-400 dark:text-slate-500">
                              Hanya memberikan rating bintang tanpa komentar teks.
                            </span>
                          )}
                        </p>
                      </div>

                      {!authState.isViewer && (
                        <button
                          type="button"
                          disabled={deletingId === rev.id}
                          onClick={() =>
                            handleDeleteReview(
                              rev.id,
                              reviewerName,
                              activeGroup.product.namaProduk
                            )
                          }
                          className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 text-xs font-bold transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer self-start"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {deletingId === rev.id ? "Menghapus..." : "Hapus"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Modal Footer */}
              <div className="px-5 sm:px-6 py-3.5 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedProductId(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-black dark:hover:bg-slate-600 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
