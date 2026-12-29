// src/app/admin/benner/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  EyeOff,
  Eye,
  Calendar,
  X,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

interface Banner {
  id: string;
  imageUrl: string;
  altText: string | null;
  isActive: boolean;
  createdAt: string;
}

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

const emptySubscribe = () => () => {};

export default function AdminBannerPage() {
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
      };
    }

    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return {
        status: "unauthenticated" as const,
        adminName: "",
        adminRole: "",
      };
    }

    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = isSuperAdmin || permissions.includes("MANAGE_BENNER");

      if (!hasPermission) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
        };
      }

      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
      };
    } catch {
      return {
        status: "corrupt" as const,
        adminName: "",
        adminRole: "",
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
      alert("Akses Ditolak: Anda tidak memiliki izin mengelola Banner.");
      router.push("/admin/dashboard");
    }
  }, [authState.status, router]);

  const [banners, setBanners] = useState<Banner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewBanner, setPreviewBanner] = useState<Banner | null>(null);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/admin/benner?t=${Date.now()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setBanners(Array.isArray(data) ? data : []);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Gagal mengambil data banner:", error);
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

  const handleDelete = async (banner: Banner) => {
    if (!window.confirm("Yakin ingin menghapus banner ini secara permanen?")) return;

    setDeletingId(banner.id);
    try {
      const res = await fetch(`/api/admin/benner/${banner.id}`, {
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
                entity: "BANNER",
                details: `Menghapus banner: ${banner.altText || banner.id}`,
              }),
            }).catch(() => {});
          } catch {
            // ignore log error
          }
        }

        setBanners((prev) => prev.filter((item) => item.id !== banner.id));
        if (previewBanner?.id === banner.id) setPreviewBanner(null);
      } else {
        alert("Gagal menghapus banner.");
      }
    } catch {
      alert("Terjadi kesalahan sistem.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleActive = async (banner: Banner) => {
    setTogglingId(banner.id);
    const nextStatus = !banner.isActive;
    try {
      const res = await fetch(`/api/admin/benner/${banner.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: banner.imageUrl,
          altText: banner.altText,
          isActive: nextStatus,
        }),
      });

      if (res.ok) {
        setBanners((prev) =>
          prev.map((b) =>
            b.id === banner.id ? { ...b, isActive: nextStatus } : b
          )
        );
      } else {
        alert("Gagal mengubah status banner.");
      }
    } catch {
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setTogglingId(null);
    }
  };

  const activeCount = useMemo(
    () => banners.filter((b) => b.isActive).length,
    [banners]
  );
  const inactiveCount = banners.length - activeCount;

  const filteredBanners = useMemo(() => {
    if (statusFilter === "ACTIVE") return banners.filter((b) => b.isActive);
    if (statusFilter === "INACTIVE") return banners.filter((b) => !b.isActive);
    return banners;
  }, [banners, statusFilter]);

  if (authState.status !== "authorized") return null;

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* UNIFIED ADMIN HEADER + NAV */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          hasBannerPermission
        />

        {/* MAIN BANNER MANAGEMENT CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Header Row + Add Action */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center shrink-0">
                  <AppIcon name="picture" size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                      Kelola Banner Beranda
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 tabular-nums">
                      {banners.length} banner
                    </span>
                    {activeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 tabular-nums">
                        {activeCount} aktif
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Atur slider gambar promo &amp; informasi yang tampil di beranda pengguna.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {/* Compact Status Filter */}
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
                  {(
                    [
                      { key: "ALL", label: "Semua", count: banners.length },
                      { key: "ACTIVE", label: "Aktif", count: activeCount },
                      { key: "INACTIVE", label: "Nonaktif", count: inactiveCount },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer tabular-nums ${
                        statusFilter === tab.key
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>

                <Link
                  href="/admin/benner/create"
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold transition-all active:scale-95 shadow-xs inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Banner
                </Link>
              </div>
            </div>

            {/* Banner Grid */}
            {isLoading ? (
              <div className="py-16 text-center space-y-2.5">
                <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  Memuat daftar banner...
                </p>
              </div>
            ) : filteredBanners.length === 0 ? (
              <div className="py-16 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2.5 px-4">
                <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center mx-auto shadow-2xs">
                  <AppIcon name="picture" size={24} />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {banners.length === 0
                    ? "Belum ada banner yang tersimpan"
                    : `Tidak ada banner berstatus ${statusFilter === "ACTIVE" ? "aktif" : "nonaktif"}`}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {banners.length === 0
                    ? "Tambahkan banner 16:9 pertama Anda agar muncul di slider beranda aplikasi."
                    : "Ubah filter status di atas atau tambahkan banner baru."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <AnimatePresence mode="popLayout">
                  {filteredBanners.map((banner) => {
                    const isToggling = togglingId === banner.id;
                    const isDeleting = deletingId === banner.id;
                    const dateLabel = new Date(banner.createdAt).toLocaleDateString(
                      "id-ID",
                      { day: "numeric", month: "short", year: "numeric" }
                    );

                    return (
                      <motion.div
                        layout
                        initial={{ opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.18 }}
                        key={banner.id}
                        className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs hover:shadow-md transition-all overflow-hidden flex flex-col group"
                      >
                        {/* 16:9 Image Container */}
                        <div className="aspect-video w-full bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={banner.imageUrl}
                            alt={banner.altText || "Banner Beranda"}
                            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                              !banner.isActive ? "grayscale-[45%] opacity-75" : ""
                            }`}
                          />

                          {/* Top Actions Overlay */}
                          <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewBanner(banner)}
                              title="Lihat pratinjau penuh"
                              className="w-8 h-8 rounded-xl bg-slate-900/65 hover:bg-slate-900/90 text-white backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => handleToggleActive(banner)}
                              title="Klik untuk mengaktifkan / menonaktifkan banner"
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold backdrop-blur-md shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                                banner.isActive
                                  ? "bg-emerald-500/90 hover:bg-emerald-600 text-white"
                                  : "bg-slate-800/80 hover:bg-slate-900 text-slate-200"
                              }`}
                            >
                              {banner.isActive ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Aktif
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Nonaktif
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Card Details + Actions */}
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-slate-800 dark:text-slate-100 line-clamp-1">
                              {banner.altText?.trim() ? (
                                banner.altText
                              ) : (
                                <span className="italic font-medium text-slate-400 dark:text-slate-500">
                                  Tanpa teks alternatif
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              Ditambahkan {dateLabel}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                            <Link
                              href={`/admin/benner/edit/${banner.id}`}
                              className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-700 text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </Link>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDelete(banner)}
                              className="py-2 px-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {isDeleting ? "Menghapus..." : "Hapus"}
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* LIGHTBOX PREVIEW MODAL */}
      <AnimatePresence>
        {previewBanner && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setPreviewBanner(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {previewBanner.altText || "Pratinjau Banner Beranda"}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Status: {previewBanner.isActive ? "Aktif di beranda" : "Nonaktif"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewBanner(null)}
                  aria-label="Tutup pratinjau"
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 bg-slate-100 dark:bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.imageUrl}
                  alt={previewBanner.altText || "Banner"}
                  className="w-full max-h-[70vh] object-contain rounded-2xl"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
