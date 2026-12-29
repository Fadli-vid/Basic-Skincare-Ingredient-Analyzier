// src/app/admin/reportbahan/bugreportuser/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Check, ShieldAlert, X, ZoomIn } from "lucide-react";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";

interface UserCompact {
  name: string;
  email: string;
  points: number;
}

interface BugReport {
  id: string;
  userId: string;
  user: UserCompact;
  comment: string;
  images: string[];
  status: string;
  reward: number;
  createdAt: string;
}

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

type BugFilter = "ALL" | "PENDING" | "INVALID" | "REWARDED";

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800 text-amber-700 dark:text-amber-300";
    case "VALID":
      return "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300";
    case "REWARDED":
      return "bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200/80 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300";
    default:
      return "bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800 text-rose-700 dark:text-rose-300";
  }
}

function getStatusStripeClass(status: string): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-400";
    case "VALID":
      return "bg-emerald-500";
    case "REWARDED":
      return "bg-indigo-500";
    default:
      return "bg-rose-500";
  }
}

export default function AdminBugReportPage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [reports, setReports] = useState<BugReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [activeFilter, setActiveFilter] = useState<BugFilter>("ALL");
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const [rewardModal, setRewardModal] = useState<{
    isOpen: boolean;
    reportId: string | null;
    targetUserEmail: string | null;
    mode: "REWARDED" | "INVALID";
    points: string;
    password: string;
    errorMessage: string;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    reportId: null,
    targetUserEmail: null,
    mode: "REWARDED",
    points: "50",
    password: "",
    errorMessage: "",
    isSubmitting: false,
  });

  const authState = useMemo(() => {
    if (!isHydrated) {
      return { status: "loading" as const, adminName: "", adminRole: "" };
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
      const superAdminCheck = role === "SUPERADMIN";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasTinjauanAccess = permissions.includes("MANAGE_TINJAUAN");

      if (!superAdminCheck && !hasTinjauanAccess) {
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
    }
  }, [authState.status, router]);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `/api/admin/reportbahan/bugreport?adminUsername=${encodeURIComponent(
            authState.adminName
          )}`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setReports(Array.isArray(data) ? data : []);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Kesalahan koneksi saat memuat laporan bug:", err);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();

    return () => controller.abort();
  }, [authState.status, authState.adminName, refreshNonce]);

  const filteredReports = useMemo(
    () =>
      activeFilter === "ALL"
        ? reports
        : reports.filter((r) => r.status === activeFilter),
    [reports, activeFilter]
  );

  const counts = useMemo(
    () => ({
      ALL: reports.length,
      PENDING: reports.filter((r) => r.status === "PENDING").length,
      INVALID: reports.filter((r) => r.status === "INVALID").length,
      REWARDED: reports.filter((r) => r.status === "REWARDED").length,
    }),
    [reports]
  );

  const handleLogout = () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  const openActionModal = (
    reportId: string,
    userEmail: string | undefined,
    mode: "REWARDED" | "INVALID"
  ) => {
    setRewardModal({
      isOpen: true,
      reportId,
      targetUserEmail: userEmail || "-",
      mode,
      points: mode === "REWARDED" ? "50" : "0",
      password: "",
      errorMessage: "",
      isSubmitting: false,
    });
  };

  const submitSecureMutation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardModal.password) {
      setRewardModal((prev) => ({
        ...prev,
        errorMessage: "Sandi konfirmasi wajib diisi.",
      }));
      return;
    }

    setRewardModal((prev) => ({
      ...prev,
      isSubmitting: true,
      errorMessage: "",
    }));

    try {
      const res = await fetch("/api/admin/reportbahan/bugreport", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId: rewardModal.reportId,
          status: rewardModal.mode,
          rewardPoints:
            rewardModal.mode === "REWARDED"
              ? parseInt(rewardModal.points, 10)
              : 0,
          adminUsername: authState.adminName,
          adminPassword: rewardModal.password,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setRefreshNonce((n) => n + 1);
        setRewardModal((prev) => ({ ...prev, isOpen: false }));
        alert(data.message || "Aksi berhasil diterapkan.");
      } else {
        setRewardModal((prev) => ({
          ...prev,
          errorMessage: data.message || "Gagal menerapkan aksi.",
        }));
      }
    } catch {
      setRewardModal((prev) => ({
        ...prev,
        errorMessage: "Terjadi kesalahan pada server.",
      }));
    } finally {
      setRewardModal((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center p-4">
        <AccessDeniedModal
          isOpen={true}
          onClose={() => router.push("/admin/dashboard")}
          message="Anda tidak memiliki wewenang memantau Pusat Laporan Bug."
        />
      </div>
    );
  }

  if (authState.status !== "authorized") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
      </div>
    );
  }

  const filterMeta: { key: BugFilter; label: string }[] = [
    { key: "ALL", label: "Semua" },
    { key: "PENDING", label: "Pending" },
    { key: "INVALID", label: "Invalid" },
    { key: "REWARDED", label: "Rewarded" },
  ];

  return (
    <div className="min-h-screen gradient-mesh-bg relative overflow-x-clip p-3 sm:p-5 md:p-8">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 relative z-10">
        {/* HEADER SUB-HALAMAN BERSIH (TANPA TAB NAVIGASI & TANPA TEKS PADAT) */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          showNav={false}
        />

        {/* BAR KEMBALI & IDENTITAS SUB-HALAMAN */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Link
            href="/admin/reportbahan"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/85 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 shadow-xs transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Pusat Tinjauan</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70">
            <AppIcon name="bug" size={14} />
            <span>Laporan Bug Pengguna</span>
          </span>
        </div>

        {/* KARTU DAFTAR LAPORAN BUG */}
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 overflow-hidden">
          {/* FILTER BAR */}
          <div className="p-4 sm:px-6 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {filterMeta.map(({ key, label }) => {
                const active = activeFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveFilter(key)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-slate-900 dark:bg-teal-600 border-slate-900 dark:border-teal-600 text-white shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {counts[key]}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Mutasi reward &amp; status memerlukan konfirmasi sandi admin.
            </p>
          </div>

          {/* KONTEN */}
          <div className="p-4 sm:p-6">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <div className="w-9 h-9 border-3 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Memuat daftar laporan bug...
                </p>
              </div>
            ) : filteredReports.length === 0 ? (
              <div className="text-center py-16 bg-slate-50/70 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                <AppIcon name="bug" size={36} className="mx-auto opacity-75" />
                <p className="text-sm font-black text-slate-800 dark:text-slate-200">
                  Tidak Ada Laporan Bug
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Belum ada laporan bug untuk filter yang dipilih.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredReports.map((report) => (
                  <motion.div
                    key={report.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200/85 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row justify-between gap-4 relative overflow-hidden"
                  >
                    <div
                      className={`absolute top-0 bottom-0 left-0 w-1 ${getStatusStripeClass(
                        report.status
                      )}`}
                    />

                    <div className="space-y-3 flex-1 pl-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                            <AppIcon name="user" size={16} />
                          </div>
                          <div className="min-w-0 leading-tight">
                            <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                              {report.user?.name || "Skincare Lover"}
                            </h4>
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                              {report.user?.email || "Tidak ada email"}
                            </p>
                          </div>
                        </div>

                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                          {new Date(report.createdAt).toLocaleString("id-ID", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>

                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ml-auto md:ml-1 ${getStatusBadgeClass(
                            report.status
                          )}`}
                        >
                          {report.status}
                        </span>
                      </div>

                      <div className="p-3.5 rounded-xl text-xs sm:text-sm font-medium leading-relaxed bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                        {report.comment}
                      </div>

                      {report.images && report.images.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Lampiran ({report.images.length})
                          </span>
                          <div className="flex flex-wrap gap-2.5">
                            {report.images.map((imgUrl, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setZoomImage(imgUrl)}
                                className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-zoom-in group shrink-0"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={imgUrl}
                                  alt={`Lampiran ${i + 1}`}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/35 flex items-center justify-center transition-colors">
                                  <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* AKSI */}
                    <div className="flex flex-row md:flex-col justify-end items-end gap-2 shrink-0 self-end md:self-center">
                      {report.status === "PENDING" && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              openActionModal(
                                report.id,
                                report.user?.email,
                                "REWARDED"
                              )
                            }
                            className="px-3.5 py-2 text-xs font-bold bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <AppIcon name="coin" size={14} />
                            <span>Kirim Reward</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openActionModal(
                                report.id,
                                report.user?.email,
                                "INVALID"
                              )
                            }
                            className="px-3.5 py-2 text-xs font-bold bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800 rounded-xl transition-colors cursor-pointer"
                          >
                            Tandai Invalid
                          </button>
                        </>
                      )}

                      {report.status === "REWARDED" && (
                        <div className="text-right space-y-0.5 px-3 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/70 dark:border-indigo-800">
                          <p className="text-xs font-black text-indigo-700 dark:text-indigo-300 flex items-center justify-end gap-1">
                            <Check className="w-3.5 h-3.5" strokeWidth={3} />
                            Reward Terkirim
                          </p>
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                            +{report.reward} Poin Kredit
                          </p>
                        </div>
                      )}

                      {report.status === "INVALID" && (
                        <button
                          type="button"
                          onClick={() =>
                            openActionModal(
                              report.id,
                              report.user?.email,
                              "REWARDED"
                            )
                          }
                          className="px-3.5 py-2 text-xs font-bold bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <AppIcon name="coin" size={14} />
                          <span>Kirim Reward</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* LIGHTBOX ZOOM GAMBAR */}
      <AnimatePresence>
        {zoomImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] bg-slate-950/90 flex items-center justify-center p-4 cursor-zoom-out"
            onClick={() => setZoomImage(null)}
          >
            <button
              type="button"
              onClick={() => setZoomImage(null)}
              aria-label="Tutup pratinjau gambar"
              className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <motion.img
              initial={{ scale: 0.96 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.96 }}
              src={zoomImage}
              alt="Lampiran laporan bug"
              className="max-w-full max-h-[90vh] object-contain rounded-2xl shadow-2xl border border-white/10"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL KONFIRMASI AMAN */}
      <AnimatePresence>
        {rewardModal.isOpen && (
          <div
            className="fixed inset-0 z-[9998] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() =>
              !rewardModal.isSubmitting &&
              setRewardModal((prev) => ({ ...prev, isOpen: false }))
            }
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-md p-6 sm:p-7 rounded-3xl shadow-2xl relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-indigo-400" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
                    {rewardModal.mode === "INVALID"
                      ? "Tandai Laporan Invalid"
                      : "Kirim Reward Poin Kredit"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Penerima:{" "}
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {rewardModal.targetUserEmail}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={rewardModal.isSubmitting}
                  onClick={() =>
                    setRewardModal((prev) => ({ ...prev, isOpen: false }))
                  }
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {rewardModal.errorMessage && (
                <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                  <AppIcon name="warning" size={14} className="shrink-0" />
                  <span>{rewardModal.errorMessage}</span>
                </div>
              )}

              <form onSubmit={submitSecureMutation} className="mt-5 space-y-4">
                {rewardModal.mode === "REWARDED" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="modalRewardPoints"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                    >
                      Jumlah Koin Reward
                    </label>
                    <input
                      id="modalRewardPoints"
                      type="number"
                      min="1"
                      required
                      value={rewardModal.points}
                      onChange={(e) =>
                        setRewardModal((prev) => ({
                          ...prev,
                          points: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="modalAdminPassword"
                    className="block text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400"
                  >
                    Sandi Konfirmasi Admin (Wajib)
                  </label>
                  <input
                    id="modalAdminPassword"
                    type="password"
                    required
                    placeholder="Masukkan sandi akun admin Anda..."
                    value={rewardModal.password}
                    onChange={(e) =>
                      setRewardModal((prev) => ({
                        ...prev,
                        password: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-sm font-semibold outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 text-[11px] font-semibold text-amber-800 dark:text-amber-300 leading-relaxed flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Mutasi saldo koin pengguna dan perubahan status bug divalidasi langsung dengan sandi administrator.
                  </span>
                </div>

                <div className="flex gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={rewardModal.isSubmitting}
                    onClick={() =>
                      setRewardModal((prev) => ({ ...prev, isOpen: false }))
                    }
                    className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={rewardModal.isSubmitting}
                    className={`flex-1 py-2.5 text-white font-bold text-xs rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      rewardModal.mode === "INVALID"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-slate-900 hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500"
                    }`}
                  >
                    {rewardModal.isSubmitting ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Memproses...</span>
                      </>
                    ) : (
                      <span>Terapkan Aksi</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
