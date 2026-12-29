// src/app/admin/benner/edit/[id]/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, AlertCircle, Loader2, Save } from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import BannerImageUploader from "@/components/admin/benner/BannerImageUploader";

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

export default function EditBannerPage() {
  const router = useRouter();
  const params = useParams();
  const bannerId = typeof params.id === "string" ? params.id : "";
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const authState = useMemo(() => {
    if (!isHydrated) {
      return { status: "loading" as const, adminName: "", adminRole: "" };
    }
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return { status: "unauthenticated" as const, adminName: "", adminRole: "" };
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
      return { status: "corrupt" as const, adminName: "", adminRole: "" };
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

  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [message, setMessage] = useState<{
    type: "success" | "error" | "";
    text: string;
  }>({ type: "", text: "" });
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    altText: "",
    isActive: true,
  });

  useEffect(() => {
    if (authState.status !== "authorized" || !bannerId) return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/admin/benner/${encodeURIComponent(bannerId)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setFormData({
            altText: data.altText || "",
            isActive: Boolean(data.isActive),
          });
          setUploadedImage(data.imageUrl || null);
        } else {
          setMessage({ type: "error", text: "Banner tidak ditemukan atau gagal dimuat." });
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMessage({ type: "error", text: "Terjadi kesalahan jaringan saat memuat banner." });
      } finally {
        if (!controller.signal.aborted) {
          setIsFetching(false);
        }
      }
    })();

    return () => controller.abort();
  }, [authState.status, bannerId]);

  const handleLogout = () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage({ type: "", text: "" });

    if (!uploadedImage) {
      setMessage({
        type: "error",
        text: "Unggah dan potong foto banner terlebih dahulu sebelum menyimpan perubahan.",
      });
      setIsLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/admin/benner/${encodeURIComponent(bannerId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          imageUrl: uploadedImage,
        }),
      });

      if (res.ok) {
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);
            await fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Admin",
                adminEmail: profile.username || "Admin",
                adminRole: profile.role || "ADMIN",
                action: "UPDATE",
                entity: "BANNER",
                details: `Mengedit banner: ${formData.altText || bannerId}`,
              }),
            });
          } catch {
            // ignore log failure
          }
        }

        setMessage({ type: "success", text: "Perubahan banner berhasil disimpan!" });
        setTimeout(() => {
          router.push("/admin/benner");
        }, 1200);
      } else {
        const data = await res.json();
        throw new Error(data.message || "Gagal memperbarui banner.");
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan sistem.";
      setMessage({ type: "error", text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  if (authState.status !== "authorized") return null;

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* Clean Subpage Header (No Nav, No Crowded Title) */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          showNav={false}
        />

        {/* Compact Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/benner"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 hover:border-teal-300 dark:hover:border-teal-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Kelola Banner
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70 text-xs font-bold">
            <AppIcon name="pencil" size={14} />
            Edit Banner
          </span>
        </div>

        {/* Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />

          {isFetching ? (
            <div className="py-20 text-center space-y-2.5">
              <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                Memuat detail banner...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-8">
              {message.text && (
                <div
                  className={`p-4 rounded-2xl text-sm font-bold border flex items-center gap-2.5 ${
                    message.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                      : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                  }`}
                >
                  {message.type === "success" ? (
                    <Check className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{message.text}</span>
                </div>
              )}

              {/* SECTION 1: GAMBAR BANNER */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <AppIcon name="camera" size={18} />
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    1. Gambar Banner (Rasio 16:9) *
                  </h2>
                </div>

                <BannerImageUploader
                  imageUrl={uploadedImage}
                  onChange={setUploadedImage}
                  onError={(errMsg) => setMessage({ type: "error", text: errMsg })}
                />
              </section>

              {/* SECTION 2: DETAIL & STATUS */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <AppIcon name="memo" size={18} />
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    2. Keterangan &amp; Status Tayang
                  </h2>
                </div>

                <div className="space-y-1.5 max-w-2xl">
                  <label
                    htmlFor="altText"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                  >
                    Teks Alternatif / Keterangan (Opsional)
                  </label>
                  <input
                    id="altText"
                    type="text"
                    placeholder="Contoh: Promo Skincare Barrier & Panduan Analisis AI"
                    value={formData.altText}
                    onChange={(e) => setFormData({ ...formData, altText: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                  />
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Membantu identifikasi banner di admin serta meningkatkan SEO dan aksesibilitas.
                  </p>
                </div>

                <label
                  htmlFor="isActive"
                  className={`max-w-2xl flex items-center gap-3 p-4 rounded-2xl border cursor-pointer transition-all ${
                    formData.isActive
                      ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40"
                  }`}
                >
                  <input
                    id="isActive"
                    type="checkbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-5 h-5 accent-emerald-600 rounded shrink-0"
                  />
                  <div>
                    <span className="block text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      Tampilkan Banner Sekarang (Aktif)
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Banner aktif langsung tampil di carousel halaman beranda pengguna.
                    </span>
                  </div>
                </label>
              </section>

              {/* Footer Submit */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-center justify-end gap-3">
                <Link
                  href="/admin/benner"
                  className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold text-center transition-colors"
                >
                  Batal
                </Link>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-50 shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan Perubahan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan Perubahan
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
