// src/app/admin/dashboard/downloadfile/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Download } from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

type ColumnKey =
  | "aliases"
  | "type"
  | "functionalCategory"
  | "isKeyActive"
  | "benefits"
  | "aiContext"
  | "comedogenicRating"
  | "safeForPregnancy"
  | "safeForSensitive"
  | "targetFocus"
  | "blacklistedSkinTypes";

const COLUMN_OPTIONS: {
  key: ColumnKey;
  label: string;
  shortLabel: string;
  icon?: AppIconName;
  danger?: boolean;
}[] = [
  { key: "aliases", label: "Sinonim / Alias", shortLabel: "Sinonim" },
  {
    key: "type",
    label: "Sifat Kimia & Level Kekuatan",
    shortLabel: "Sifat Kimia",
  },
  {
    key: "functionalCategory",
    label: "Fungsi Khusus",
    shortLabel: "Fungsi Khusus",
  },
  {
    key: "isKeyActive",
    label: "Indikator Bahan Aktif Utama",
    shortLabel: "Bahan Aktif",
    icon: "star",
  },
  { key: "benefits", label: "Manfaat Singkat", shortLabel: "Manfaat" },
  {
    key: "aiContext",
    label: "Analisis Mendalam AI",
    shortLabel: "Analisis AI",
    icon: "robot",
  },
  {
    key: "comedogenicRating",
    label: "Tingkat Komedogenik (0–5)",
    shortLabel: "Komedogenik",
  },
  {
    key: "safeForPregnancy",
    label: "Aman Bumil",
    shortLabel: "Aman Bumil",
    icon: "pregnant",
  },
  {
    key: "safeForSensitive",
    label: "Aman Sensitif",
    shortLabel: "Aman Sensitif",
    icon: "thermometer",
  },
  {
    key: "targetFocus",
    label: "Fokus Perawatan",
    shortLabel: "Fokus Perawatan",
    icon: "target",
  },
  {
    key: "blacklistedSkinTypes",
    label: "Dilarang Keras Untuk (Blacklist Mutlak)",
    shortLabel: "Blacklist",
    icon: "prohibited",
    danger: true,
  },
];

export default function DownloadFilePage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const [filter, setFilter] = useState({
    statusFilter: "VERIFIED",
    typeFilter: "ALL",
  });

  const [columns, setColumns] = useState<Record<ColumnKey, boolean>>({
    aliases: true,
    type: true,
    functionalCategory: true,
    isKeyActive: true,
    benefits: true,
    aiContext: true,
    comedogenicRating: true,
    safeForPregnancy: true,
    safeForSensitive: true,
    targetFocus: true,
    blacklistedSkinTypes: true,
  });

  const [includePrompt, setIncludePrompt] = useState(false);
  const [includeResponseFormat, setIncludeResponseFormat] = useState(false);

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
      const isSuperAdmin = role === "SUPERADMIN";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = permissions.includes("MANAGE_KAMUS");

      if (!isSuperAdmin && !hasPermission) {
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
      alert("Akses Ditolak: Anda tidak memiliki izin untuk mengunduh data.");
      router.push("/admin/login");
    }
  }, [authState.status, router]);

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  const handleColumnChange = (key: ColumnKey) => {
    setColumns((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllColumns = (checked: boolean) => {
    setColumns({
      aliases: checked,
      type: checked,
      functionalCategory: checked,
      isKeyActive: checked,
      benefits: checked,
      aiContext: checked,
      comedogenicRating: checked,
      safeForPregnancy: checked,
      safeForSensitive: checked,
      targetFocus: checked,
      blacklistedSkinTypes: checked,
    });
  };

  const activeColumnCount = Object.values(columns).filter(Boolean).length;
  const activeColumnNames = COLUMN_OPTIONS.filter((c) => columns[c.key]).map(
    (c) => c.shortLabel
  );

  const handleDownload = async () => {
    setIsLoading(true);
    setMessage({ type: "", text: "" });

    try {
      const response = await fetch("/api/admin/downloadfile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statusFilter: filter.statusFilter,
          typeFilter: filter.typeFilter,
          columns,
          includePrompt,
          includeResponseFormat: includePrompt && includeResponseFormat,
        }),
      });

      if (!response.ok) {
        throw new Error("Gagal mengunduh file.");
      }

      const blob = await response.blob();
      const date = new Date().toISOString().split("T")[0];
      const statusText =
        filter.statusFilter === "ALL"
          ? "semua"
          : filter.statusFilter === "VERIFIED"
            ? "ditinjau"
            : "tertunda";
      const typeText =
        filter.typeFilter === "ALL" ? "" : `-${filter.typeFilter.toLowerCase()}`;
      const promptText = includePrompt ? "-prompt" : "";
      const filename = `bahan-${statusText}${typeText}${promptText}-${date}.txt`;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setMessage({
        type: "success",
        text: `File "${filename}" berhasil diunduh! ${
          includePrompt ? "(Prompt Deep Research disertakan)" : ""
        }`,
      });

      setTimeout(() => {
        router.push("/admin/dashboard");
      }, 2000);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan.";
      setMessage({ type: "error", text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  if (authState.status !== "authorized") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-mesh-bg relative overflow-x-clip p-3 sm:p-5 md:p-8">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 relative z-10">
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          title="Ekspor Data Kamus Bahan"
          subtitle="Unduh data bahan dalam format teks untuk pencadangan atau audit Deep Research AI."
        />

        {/* BAR KEMBALI */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/85 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 shadow-xs transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Kamus Bahan</span>
          </Link>

          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
            {activeColumnCount}/{COLUMN_OPTIONS.length} kolom dipilih
          </span>
        </div>

        {/* KARTU KONFIGURASI EKSPOR */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 p-5 sm:p-7 md:p-8 space-y-6"
        >
          {message.text && (
            <div
              className={`p-3.5 rounded-2xl text-xs sm:text-sm font-bold border flex items-center gap-2.5 ${
                message.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
              }`}
            >
              <AppIcon
                name={message.type === "success" ? "check" : "warning"}
                size={16}
                className="shrink-0"
              />
              <span>{message.text}</span>
            </div>
          )}

          {/* BAGIAN 1: FILTER BARIS */}
          <section className="space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <AppIcon name="clipboard" size={17} />
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                1. Filter Data yang Akan Diunduh
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="exportStatus"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                >
                  Status Tinjauan
                </label>
                <select
                  id="exportStatus"
                  value={filter.statusFilter}
                  onChange={(e) =>
                    setFilter({ ...filter, statusFilter: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500 cursor-pointer"
                >
                  <option value="ALL">Semua Bahan</option>
                  <option value="VERIFIED">Hanya yang Sudah Ditinjau</option>
                  <option value="UNVERIFIED">Hanya yang Belum Ditinjau</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="exportType"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                >
                  Sifat Kimia
                </label>
                <select
                  id="exportType"
                  value={filter.typeFilter}
                  onChange={(e) =>
                    setFilter({ ...filter, typeFilter: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500 cursor-pointer"
                >
                  <option value="ALL">Semua Sifat Kimia</option>
                  <option value="BASIC">BASIC (Standar)</option>
                  <option value="BUFFER">BUFFER (Penenang)</option>
                  <option value="HARSH">HARSH (Keras / Aktif)</option>
                  <option value="TOXIC">TOXIC (Berbahaya)</option>
                </select>
              </div>
            </div>
          </section>

          {/* BAGIAN 2: SPESIFIKASI KOLOM */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AppIcon name="books" size={17} />
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  2. Pilih Kolom Data
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAllColumns(true)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setAllColumns(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nama INCI bahan selalu disertakan secara otomatis di setiap baris ekspor.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {COLUMN_OPTIONS.map((col) => {
                const checked = columns[col.key];
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                      col.danger
                        ? checked
                          ? "bg-rose-50/80 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 sm:col-span-2 lg:col-span-2"
                          : "bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 sm:col-span-2 lg:col-span-2"
                        : checked
                          ? "bg-teal-50/70 dark:bg-teal-950/30 border-teal-300 dark:border-teal-800 text-teal-900 dark:text-teal-200"
                          : "bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleColumnChange(col.key)}
                      className={`w-4 h-4 shrink-0 ${
                        col.danger ? "accent-rose-600" : "accent-teal-600"
                      }`}
                    />
                    {col.icon && <AppIcon name={col.icon} size={14} />}
                    <span className="text-xs font-bold leading-snug">
                      {col.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* BAGIAN 3: OPSI PROMPT DEEP RESEARCH */}
          <section className="space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <AppIcon name="brain" size={17} />
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                3. Validasi Manual via AI Eksternal
              </h2>
            </div>

            <div
              className={`p-4 rounded-2xl border transition-all ${
                includePrompt
                  ? "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800"
                  : "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
              }`}
            >
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePrompt}
                  onChange={(e) => setIncludePrompt(e.target.checked)}
                  className="w-4 h-4 mt-1 accent-emerald-600 shrink-0"
                />
                <div className="space-y-1 min-w-0">
                  <span
                    className={`text-sm font-bold flex items-center gap-1.5 ${
                      includePrompt
                        ? "text-emerald-800 dark:text-emerald-300"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    <AppIcon name="sparkles" size={15} />
                    Sertakan Prompt Deep Research di Awal File
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Menambahkan instruksi lengkap (aturan parameter, sumber referensi, dan protokol anti-halusinasi) agar file siap langsung di-paste ke Gemini untuk validasi manual.
                  </p>
                </div>
              </label>

              {includePrompt && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  transition={{ duration: 0.2 }}
                  className="mt-4 p-4 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200/80 dark:border-emerald-800/70 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" strokeWidth={3} />
                    <span>
                      Prompt otomatis menyesuaikan dengan {activeColumnCount} kolom terpilih:
                    </span>
                  </div>

                  {activeColumnCount >= 10 ? (
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      Mode Lengkap — Seluruh {activeColumnCount} parameter disertakan.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {activeColumnNames.map((name, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-emerald-100 dark:border-emerald-900/60">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeResponseFormat}
                        onChange={(e) =>
                          setIncludeResponseFormat(e.target.checked)
                        }
                        className="w-4 h-4 mt-0.5 accent-amber-600 shrink-0"
                      />
                      <div className="space-y-0.5">
                        <span
                          className={`text-xs font-bold block ${
                            includeResponseFormat
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          Sertakan Template Format Jawaban Koreksi
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Menginstruksikan AI agar hanya melaporkan data yang keliru beserta nilai koreksi, alasan klinis, dan sumber referensi.
                        </p>
                      </div>
                    </label>
                  </div>

                  <div className="pt-2 border-t border-emerald-100 dark:border-emerald-900/60 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <AppIcon name="bulb" size={14} className="shrink-0 mt-0.5" />
                    <span>
                      <strong>Tips:</strong> Untuk audit terfokus (mis. hanya Komedogenik), kosongkan kolom lain di Bagian 2 agar prompt lebih ringkas dan presisi.
                    </span>
                  </div>
                </motion.div>
              )}
            </div>
          </section>

          {/* FOOTER AKSI */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {includePrompt
                ? "Output: Prompt Deep Research + Data Bahan (.txt) siap validasi eksternal."
                : "Output: Data Kamus Bahan (.txt) sesuai skema Deep Research."}
            </p>
            <button
              type="button"
              onClick={handleDownload}
              disabled={isLoading}
              className="w-full sm:w-auto px-6 py-3 rounded-xl text-xs sm:text-sm font-bold bg-[#111827] hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white shadow-sm transition-all active:scale-[0.99] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Menyiapkan File...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Generate &amp; Unduh Teks</span>
                </>
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
