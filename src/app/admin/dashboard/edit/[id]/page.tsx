// src/app/admin/dashboard/edit/[id]/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Eye, Save } from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import type { DuplicateConflict, NearMatchWarning } from "@/lib/inciNormalizer";

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

const emptySubscribe = () => () => {};

export default function EditIngredientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const resolvedParams = use(params);
  const ingredientId = resolvedParams.id;

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [message, setMessage] = useState({ type: "", text: "" });

  // STATE VALIDASI ANTI-DUPLIKASI LIVE (Debounced server check)
  const [hardConflicts, setHardConflicts] = useState<DuplicateConflict[]>([]);
  const [softWarnings, setSoftWarnings] = useState<NearMatchWarning[]>([]);
  const [isCheckingDup, setIsCheckingDup] = useState(false);

  const [blacklistedTypes, setBlacklistedTypes] = useState({
    Normal: false,
    Kering: false,
    Berminyak: false,
    Kombinasi: false,
  });

  const [focuses, setFocuses] = useState({
    "Mencerahkan & Bekas Jerawat": false,
    "Mengatasi Jerawat & Mengontrol Sebum": false,
    "Mengencangkan & Menyamarkan Garis Halus": false,
    "Memperbaiki Skin Barrier & Hidrasi": false,
    "Menenangkan Kemerahan (Soothing)": false,
    "Eksfoliasi & Mengurangi Tampilan Pori-pori": false,
  });

  const [formData, setFormData] = useState({
    name: "",
    aliases: "",
    type: "BASIC",
    functionalCategory: "UMUM",
    benefits: "",
    aiContext: "",
    comedogenicRating: 0,
    safeForPregnancy: true,
    safeForSensitive: true,
    isKeyActive: false,
    isLowDosePotent: false,
    isOnePercentMarker: false,
    strengthLevel: 1,
    blacklistReason: "",
    blacklistPenalty: "",
    isVerified: false,
  });

  const [initialData, setInitialData] = useState<Record<string, unknown> | null>(
    null
  );

  // 1. EVALUASI PROFIL & HAK AKSES
  const authState = useMemo(() => {
    if (!isHydrated) {
      return {
        status: "loading" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
      };
    }
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return {
        status: "unauthenticated" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
      };
    }
    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const isViewOnly = role === "VIEWER";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = permissions.includes("MANAGE_KAMUS");

      if (!isSuperAdmin && !isViewOnly && !hasPermission) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
          isViewer: isViewOnly,
        };
      }
      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
        isViewer: isViewOnly,
      };
    } catch {
      return {
        status: "corrupt" as const,
        adminName: "",
        adminRole: "",
        isViewer: false,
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
      alert("Akses Ditolak: Anda tidak memiliki wewenang di Kamus Bahan.");
      router.push("/admin/login");
    }
  }, [authState.status, router]);

  // TARIK DATA BAHAN
  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const singleRes = await fetch(`/api/ingredients/${ingredientId}`, {
          signal: controller.signal,
        });

        if (singleRes.ok) {
          const data = await singleRes.json();
          setInitialData(data);
          setFormData({
            name: data.name,
            aliases: data.aliases || "",
            type: data.type,
            functionalCategory: data.functionalCategory || "UMUM",
            benefits: data.benefits,
            aiContext: data.aiContext || "",
            comedogenicRating: data.comedogenicRating || 0,
            safeForPregnancy: data.safeForPregnancy ?? true,
            safeForSensitive: data.safeForSensitive ?? true,
            isKeyActive: data.isKeyActive || false,
            isLowDosePotent: data.isLowDosePotent || false,
            isOnePercentMarker: data.isOnePercentMarker || false,
            strengthLevel: data.strengthLevel || 1,
            blacklistReason: data.blacklistReason || "",
            blacklistPenalty: data.blacklistPenalty?.toString() || "",
            isVerified: data.isVerified || false,
          });

          if (data.targetFocus) {
            const dbFocuses = data.targetFocus.split(",");
            setFocuses((prev) => {
              const newFocuses = { ...prev };
              dbFocuses.forEach((f: string) => {
                const cleanF = f.trim() as keyof typeof focuses;
                if (newFocuses[cleanF] !== undefined) newFocuses[cleanF] = true;
              });
              return newFocuses;
            });
          }

          if (data.blacklistedSkinTypes) {
            const dbBlacklists = data.blacklistedSkinTypes.split(",");
            setBlacklistedTypes((prev) => {
              const newBlacklists = { ...prev };
              dbBlacklists.forEach((b: string) => {
                const cleanB = b.trim() as keyof typeof blacklistedTypes;
                if (newBlacklists[cleanB] !== undefined)
                  newBlacklists[cleanB] = true;
              });
              return newBlacklists;
            });
          }
        } else {
          setMessage({ type: "error", text: "Bahan tidak ditemukan." });
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setMessage({
          type: "error",
          text: "Gagal menarik data dari server.",
        });
      } finally {
        if (!controller.signal.aborted) setIsFetching(false);
      }
    })();

    return () => controller.abort();
  }, [authState.status, ingredientId]);

  const trimmedName = formData.name.trim();
  const trimmedAliases = formData.aliases.trim();
  const hasDupInput = Boolean(trimmedName || trimmedAliases);

  // DEBOUNCED LIVE CHECK ANTI-DUPLIKASI (mengecualikan bahan ini sendiri)
  useEffect(() => {
    if (isFetching || !hasDupInput) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsCheckingDup(true);
      try {
        const res = await fetch("/api/ingredients/check-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            aliases: trimmedAliases,
            excludeId: ingredientId,
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setHardConflicts(
            Array.isArray(data.hardConflicts) ? data.hardConflicts : []
          );
          setSoftWarnings(
            Array.isArray(data.softWarnings) ? data.softWarnings : []
          );
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) setIsCheckingDup(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedName, trimmedAliases, hasDupInput, ingredientId, isFetching]);

  const activeHardConflicts = hasDupInput ? hardConflicts : [];
  const activeSoftWarnings = hasDupInput ? softWarnings : [];
  const nameConflicts = activeHardConflicts.filter((c) => c.field === "name");
  const aliasConflicts = activeHardConflicts.filter((c) => c.field === "alias");
  const hasHardConflicts = activeHardConflicts.length > 0;
  const isViewer = authState.isViewer;

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newType = e.target.value;

    if (newType === "TOXIC") {
      setFormData((prev) => ({
        ...prev,
        type: newType,
        functionalCategory: "UMUM",
        comedogenicRating: 0,
        safeForPregnancy: false,
        safeForSensitive: false,
        isKeyActive: false,
        strengthLevel: 1,
        blacklistReason: "",
      }));

      setFocuses({
        "Mencerahkan & Bekas Jerawat": false,
        "Mengatasi Jerawat & Mengontrol Sebum": false,
        "Mengencangkan & Menyamarkan Garis Halus": false,
        "Memperbaiki Skin Barrier & Hidrasi": false,
        "Menenangkan Kemerahan (Soothing)": false,
        "Eksfoliasi & Mengurangi Tampilan Pori-pori": false,
      });

      setBlacklistedTypes({
        Normal: false,
        Kering: false,
        Berminyak: false,
        Kombinasi: false,
      });
    } else {
      setFormData((prev) => ({
        ...prev,
        type: newType,
        safeForPregnancy: prev.type === "TOXIC" ? true : prev.safeForPregnancy,
        safeForSensitive: prev.type === "TOXIC" ? true : prev.safeForSensitive,
      }));
    }
  };

  const handleBlacklistChange = (type: keyof typeof blacklistedTypes) => {
    setBlacklistedTypes((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  const handleFocusChange = (focus: keyof typeof focuses) => {
    setFocuses((prev) => ({ ...prev, [focus]: !prev[focus] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isViewer) {
      alert("Mode Pemantau: Anda tidak diizinkan menyimpan perubahan data.");
      return;
    }

    if (hasHardConflicts) return;

    setIsLoading(true);
    setMessage({ type: "", text: "" });

    const blacklistedSkinTypes = Object.entries(blacklistedTypes)
      .filter(([, isChecked]) => isChecked)
      .map(([key]) => key)
      .join(",");

    const targetFocus = Object.entries(focuses)
      .filter(([, isChecked]) => isChecked)
      .map(([key]) => key)
      .join(",");

    if (
      blacklistedSkinTypes.length > 0 &&
      formData.blacklistReason.trim() === ""
    ) {
      setMessage({
        type: "error",
        text: "Anda mencentang Blacklist. Alasan medis wajib diisi!",
      });
      setIsLoading(false);
      return;
    }

    const finalStrengthLevel =
      formData.type === "HARSH" || formData.type === "BUFFER"
        ? formData.strengthLevel
        : 1;

    try {
      const penaltyVal =
        formData.blacklistPenalty === ""
          ? null
          : parseInt(formData.blacklistPenalty as string, 10);

      const res = await fetch(`/api/ingredients/${ingredientId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          strengthLevel: finalStrengthLevel,
          blacklistedSkinTypes,
          targetFocus,
          blacklistPenalty: penaltyVal,
        }),
      });

      if (res.ok) {
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);

            const changedFields: string[] = [];
            if (initialData) {
              if (formData.name !== initialData.name)
                changedFields.push("Nama (INCI)");
              if (formData.aliases !== (initialData.aliases || ""))
                changedFields.push("Sinonim / Alias");
              if (formData.type !== initialData.type)
                changedFields.push("Sifat Kimia");
              if (
                formData.functionalCategory !==
                (initialData.functionalCategory || "UMUM")
              )
                changedFields.push("Fungsi Khusus");
              if (formData.benefits !== initialData.benefits)
                changedFields.push("Manfaat Singkat");
              if (formData.aiContext !== (initialData.aiContext || ""))
                changedFields.push("Analisis Mendalam");
              if (
                formData.comedogenicRating !==
                (initialData.comedogenicRating || 0)
              )
                changedFields.push("Komedogenik");
              if (
                formData.safeForPregnancy !==
                (initialData.safeForPregnancy ?? true)
              )
                changedFields.push("Aman Bumil");
              if (
                formData.safeForSensitive !==
                (initialData.safeForSensitive ?? true)
              )
                changedFields.push("Aman Sensitif");
              if (formData.isKeyActive !== (initialData.isKeyActive || false))
                changedFields.push("Bahan Aktif Utama");
              if (
                formData.isLowDosePotent !==
                (initialData.isLowDosePotent || false)
              )
                changedFields.push("Aktif Dosis Rendah");
              if (
                formData.isOnePercentMarker !==
                (initialData.isOnePercentMarker || false)
              )
                changedFields.push("Penanda Garis 1%");
              if (finalStrengthLevel !== (initialData.strengthLevel || 1))
                changedFields.push("Level Kekuatan");
              if (
                formData.blacklistReason !== (initialData.blacklistReason || "")
              )
                changedFields.push("Alasan Blacklist");
              if (
                formData.blacklistPenalty !==
                (initialData.blacklistPenalty?.toString() || "")
              )
                changedFields.push("Penalti Blacklist");
              if (formData.isVerified !== (initialData.isVerified || false))
                changedFields.push("Verifikasi");
              if (targetFocus !== (initialData.targetFocus || ""))
                changedFields.push("Fokus Perawatan");
              if (
                blacklistedSkinTypes !==
                (initialData.blacklistedSkinTypes || "")
              )
                changedFields.push("Dilarang Keras Untuk");
            }
            const changeText =
              changedFields.length > 0
                ? ` (Perubahan: ${changedFields.join(", ")})`
                : "";

            await fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Unknown",
                adminEmail: profile.username || "Unknown",
                adminRole: profile.role,
                action: "UPDATE",
                entity: "INGREDIENT",
                details: `Mengubah data bahan: ${formData.name}${changeText}`,
              }),
            });
          } catch (e) {
            console.error("Gagal menyimpan log:", e);
          }
        }

        setMessage({
          type: "success",
          text: "Bahan berhasil diperbarui! Mengalihkan ke Kamus Bahan...",
        });
        setTimeout(() => {
          router.push("/admin/dashboard");
        }, 1000);
      } else {
        const data = await res.json();
        throw new Error(data.message || "Gagal mengupdate data.");
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan.";
      setMessage({ type: "error", text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  const hasBlacklist = Object.values(blacklistedTypes).some(Boolean);
  const isToxic = formData.type === "TOXIC";

  if (authState.status !== "authorized" || isFetching) {
    return (
      <div className="min-h-screen gradient-mesh-bg flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
        <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
          Memuat detail bahan...
        </p>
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
          title={`Edit Bahan: ${formData.name || "Detail INCI"}`}
          subtitle="Perbarui parameter klinis, alias, konteks AI, dan status verifikasi bahan."
        />

        {/* BAR KEMBALI & STATUS */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200/85 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:text-teal-700 dark:hover:text-teal-300 shadow-xs transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Batal &amp; Kembali</span>
          </Link>

          <div className="flex items-center gap-2">
            {formData.isVerified && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                <Check className="w-3 h-3" strokeWidth={3} />
                Terverifikasi
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70">
              <AppIcon name="pencil" size={13} />
              <span>{isViewer ? "Mode Pemantau" : "Normalisasi INCI Aktif"}</span>
            </span>
          </div>
        </div>

        {/* FORMULIR UTAMA */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/85 dark:border-slate-800 p-5 sm:p-7 md:p-8"
        >
          {isViewer && (
            <div className="p-3.5 mb-6 rounded-2xl text-xs sm:text-sm font-bold border bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800 flex items-center gap-2.5">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Anda masuk dalam mode Pemantau (Read-Only). Perubahan tidak dapat disimpan.
              </span>
            </div>
          )}

          {message.text && (
            <div
              className={`p-3.5 mb-6 rounded-2xl text-xs sm:text-sm font-bold border flex items-center gap-2.5 ${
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

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* BAGIAN 1: IDENTITAS & KLASIFIKASI KIMIA */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="dna" size={17} />
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  1. Identitas &amp; Klasifikasi Kimia
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Nama INCI */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="name"
                      className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                    >
                      Nama Bahan (INCI) <span className="text-rose-500">*</span>
                    </label>
                    {isCheckingDup && (
                      <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400 animate-pulse">
                        Memeriksa duplikasi...
                      </span>
                    )}
                  </div>
                  <input
                    id="name"
                    required
                    disabled={isViewer}
                    type="text"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    title="Peringatan: Hati-hati saat mengubah nama INCI"
                    className={`w-full px-3.5 py-2.5 rounded-xl outline-none text-sm font-semibold focus:ring-4 transition-all disabled:opacity-70 disabled:cursor-not-allowed ${
                      nameConflicts.length > 0
                        ? "bg-rose-50 dark:bg-rose-950/30 border-2 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200 focus:ring-rose-500/15"
                        : activeSoftWarnings.length > 0
                          ? "bg-amber-50/70 dark:bg-amber-950/20 border-2 border-amber-300 dark:border-amber-700 text-slate-900 dark:text-slate-100 focus:ring-amber-500/15"
                          : "bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:border-teal-500 focus:ring-teal-500/10"
                    }`}
                  />
                  {nameConflicts.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-1.5">
                      {nameConflicts.map((c, idx) => (
                        <div
                          key={idx}
                          className="text-[11px] font-bold text-rose-700 dark:text-rose-300 leading-snug"
                        >
                          <p className="flex items-start gap-1.5">
                            <AppIcon
                              name="prohibited"
                              size={13}
                              className="mt-0.5 shrink-0"
                            />
                            <span>{c.message}</span>
                          </p>
                          <Link
                            href={`/admin/dashboard/edit/${c.existingId}`}
                            className="inline-block mt-1 text-teal-700 dark:text-teal-400 underline"
                          >
                            Buka &quot;{c.existingName}&quot; →
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                  {nameConflicts.length === 0 && activeSoftWarnings.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                        <AppIcon name="warning" size={12} />
                        Mirip dengan bahan eksisting:
                      </p>
                      {activeSoftWarnings.map((w) => (
                        <div
                          key={w.existingId}
                          className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-1"
                        >
                          <span className="capitalize">
                            {w.existingName} ({w.reason})
                          </span>
                          <Link
                            href={`/admin/dashboard/edit/${w.existingId}`}
                            className="text-[10px] font-bold text-teal-700 dark:text-teal-400 underline"
                          >
                            Lihat →
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sinonim / Alias */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="aliases"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Sinonim / Alias
                  </label>
                  <input
                    id="aliases"
                    disabled={isViewer}
                    type="text"
                    placeholder="Contoh: bha; beta hydroxy acid (pisahkan dengan ;)"
                    value={formData.aliases}
                    onChange={(e) =>
                      setFormData({ ...formData, aliases: e.target.value })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl outline-none text-sm font-semibold focus:ring-4 transition-all disabled:opacity-70 disabled:cursor-not-allowed ${
                      aliasConflicts.length > 0
                        ? "bg-rose-50 dark:bg-rose-950/30 border-2 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200 focus:ring-rose-500/15"
                        : "bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:border-teal-500 focus:ring-teal-500/10"
                    }`}
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pisahkan dengan titik koma (;). Gunakan sinonim spesifik — hindari label fungsi umum.
                  </p>
                  {aliasConflicts.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-1">
                      {aliasConflicts.map((c, idx) => (
                        <p
                          key={idx}
                          className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-start gap-1.5"
                        >
                          <AppIcon
                            name="prohibited"
                            size={13}
                            className="mt-0.5 shrink-0"
                          />
                          <span>
                            {c.message}{" "}
                            <Link
                              href={`/admin/dashboard/edit/${c.existingId}`}
                              className="underline text-teal-700 dark:text-teal-400"
                            >
                              Buka →
                            </Link>
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
                <div className="space-y-1.5">
                  <label
                    htmlFor="type"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Sifat Kimia
                  </label>
                  <select
                    id="type"
                    value={formData.type}
                    disabled={isViewer}
                    onChange={handleTypeChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500 disabled:opacity-70"
                  >
                    <option value="BASIC">BASIC (Standar)</option>
                    <option value="BUFFER">BUFFER (Penenang)</option>
                    <option value="HARSH">HARSH (Keras/Asam)</option>
                    <option value="TOXIC">TOXIC (Berbahaya)</option>
                  </select>
                </div>

                <div className={`space-y-1.5 ${isToxic ? "opacity-50" : ""}`}>
                  <label
                    htmlFor="strengthLevel"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Level Kekuatan
                  </label>
                  <select
                    id="strengthLevel"
                    value={formData.strengthLevel}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        strengthLevel: parseInt(e.target.value, 10),
                      })
                    }
                    disabled={
                      (formData.type !== "HARSH" &&
                        formData.type !== "BUFFER") ||
                      isViewer
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-400 disabled:cursor-not-allowed"
                  >
                    <option value={1}>1 - Rendah / Lembut</option>
                    <option value={2}>2 - Menengah</option>
                    <option value={3}>3 - Sangat Kuat</option>
                  </select>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {formData.type === "HARSH"
                      ? "Lvl 1: PHA/LHA · Lvl 2: Lactic/BHA · Lvl 3: Glycolic/Retinol"
                      : formData.type === "BUFFER"
                        ? "Lvl 1: Aloe · Lvl 2: Panthenol · Lvl 3: Ceramide/Madecassoside"
                        : "Aktif hanya untuk HARSH & BUFFER"}
                  </p>
                </div>

                <div className={`space-y-1.5 ${isToxic ? "opacity-50" : ""}`}>
                  <label
                    htmlFor="functionalCategory"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Fungsi Khusus
                  </label>
                  <select
                    id="functionalCategory"
                    value={formData.functionalCategory}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        functionalCategory: e.target.value,
                      })
                    }
                    disabled={isToxic || isViewer}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-400 disabled:cursor-not-allowed"
                  >
                    <option value="UMUM">UMUM (Lainnya)</option>
                    <option value="SURFAKTAN">SURFAKTAN (Sabun)</option>
                    <option value="UV_FILTER">UV FILTER (Tabir Surya)</option>
                    <option value="PELEMBAP_HUMEKTAN">PELEMBAP (Humektan)</option>
                    <option value="PELEMBAP_EMOLIEN">PELEMBAP (Emolien)</option>
                    <option value="PELEMBAP_OKLUSIF">PELEMBAP (Oklusif)</option>
                  </select>
                </div>

                <div
                  className={`space-y-1.5 ${
                    isToxic || isViewer ? "opacity-55 pointer-events-none" : ""
                  }`}
                >
                  <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Sorotan Aktif
                  </span>
                  <label
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      formData.isKeyActive
                        ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300"
                        : "bg-slate-50/80 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={formData.isKeyActive}
                      disabled={isToxic || isViewer}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          isKeyActive: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-amber-500 shrink-0"
                    />
                    <AppIcon name="star" size={15} />
                    <span className="text-xs font-bold">Bahan Aktif Utama</span>
                  </label>
                </div>
              </div>
            </section>

            {/* BAGIAN 2: DESKRIPSI & KONTEKS AI */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="memo" size={17} />
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  2. Manfaat Pengguna &amp; Konteks AI
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="benefits"
                    className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <AppIcon name={isToxic ? "alert" : "sparkles"} size={14} />
                    <span>
                      {isToxic
                        ? "Alasan Berbahaya (Singkat)"
                        : "Manfaat Singkat (Untuk Pengguna)"}
                    </span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    id="benefits"
                    disabled={isViewer}
                    required
                    rows={4}
                    value={formData.benefits}
                    onChange={(e) =>
                      setFormData({ ...formData, benefits: e.target.value })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border outline-none text-sm font-medium resize-y focus:ring-4 transition-all disabled:opacity-70 disabled:cursor-not-allowed ${
                      isToxic
                        ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 focus:ring-rose-500/15"
                        : "bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:border-teal-500 focus:ring-teal-500/10"
                    }`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="aiContext"
                    className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <AppIcon name="robot" size={14} />
                    <span>Analisis Mendalam (Khusus Mesin AI)</span>
                    <span className="text-slate-400 font-normal normal-case">
                      (Opsional)
                    </span>
                  </label>
                  <textarea
                    id="aiContext"
                    disabled={isViewer}
                    rows={4}
                    value={formData.aiContext}
                    onChange={(e) =>
                      setFormData({ ...formData, aiContext: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-indigo-200/90 dark:border-indigo-800/70 outline-none text-sm font-medium resize-y focus:ring-4 focus:ring-indigo-500/15 bg-indigo-50/35 dark:bg-indigo-950/25 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-70 disabled:cursor-not-allowed transition-all"
                  />
                </div>
              </div>
            </section>

            {/* BAGIAN 3: KEAMANAN KLINIS & POSISI INCI */}
            <section
              className={`space-y-4 ${
                isToxic || isViewer ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="shield" size={17} />
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  3. Parameter Keamanan &amp; Posisi INCI
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                <div className="space-y-1.5">
                  <label
                    htmlFor="comedogenicRating"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Tingkat Komedogenik (0–5)
                  </label>
                  <input
                    id="comedogenicRating"
                    type="number"
                    min="0"
                    max="5"
                    disabled={isToxic || isViewer}
                    value={formData.comedogenicRating}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        comedogenicRating: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-500"
                  />
                </div>

                <label
                  htmlFor="preg"
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    formData.safeForPregnancy
                      ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    id="preg"
                    checked={formData.safeForPregnancy}
                    disabled={isToxic || isViewer}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        safeForPregnancy: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <AppIcon name="pregnant" size={16} />
                  <span className="text-xs font-bold">Aman Bumil</span>
                </label>

                <label
                  htmlFor="sens"
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    formData.safeForSensitive
                      ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    id="sens"
                    checked={formData.safeForSensitive}
                    disabled={isToxic || isViewer}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        safeForSensitive: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <AppIcon name="thermometer" size={16} />
                  <span className="text-xs font-bold">Aman Sensitif</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/25 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={formData.isLowDosePotent}
                    disabled={isToxic || isViewer}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        isLowDosePotent: e.target.checked,
                      })
                    }
                    className="w-4 h-4 mt-0.5 accent-indigo-600 shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                      <AppIcon name="bolt" size={14} />
                      Aktif Dosis Rendah (&lt;1%)
                    </span>
                    <span className="text-[11px] font-medium text-indigo-700/80 dark:text-indigo-300/80 leading-snug block mt-0.5">
                      Tetap efektif/berpengaruh meski di bawah Garis Batas 1% (Retinol, Peptides, Ceramide, Madecassoside, Allantoin).
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-teal-200/80 dark:border-teal-800/60 bg-teal-50/50 dark:bg-teal-950/25 cursor-pointer hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={formData.isOnePercentMarker}
                    disabled={isToxic || isViewer}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        isOnePercentMarker: e.target.checked,
                      })
                    }
                    className="w-4 h-4 mt-0.5 accent-teal-600 shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                      <AppIcon name="ruler" size={14} />
                      Penanda Garis Batas 1% INCI
                    </span>
                    <span className="text-[11px] font-medium text-teal-700/80 dark:text-teal-300/80 leading-snug block mt-0.5">
                      Bahan yang hampir pasti ≤1% (Phenoxyethanol, Paraben, Carbomer, Xanthan Gum, EDTA, Fragrance).
                    </span>
                  </div>
                </label>
              </div>
            </section>

            {/* BAGIAN 4: FOKUS PERAWATAN & BLACKLIST */}
            <section
              className={`space-y-5 ${
                isToxic || isViewer ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <AppIcon name="target" size={17} />
                  <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                    4. Fokus Perawatan &amp; Pantangan Kulit
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {(Object.keys(focuses) as Array<keyof typeof focuses>).map(
                    (focus) => (
                      <label
                        key={focus}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                          focuses[focus]
                            ? "bg-teal-50/75 dark:bg-teal-950/35 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200"
                            : "bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isToxic || isViewer}
                          checked={focuses[focus]}
                          onChange={() => handleFocusChange(focus)}
                          className="w-4 h-4 accent-teal-600 shrink-0"
                        />
                        <span className="text-xs font-bold leading-snug">
                          {focus}
                        </span>
                      </label>
                    )
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/40 dark:bg-rose-950/15 border border-rose-200/75 dark:border-rose-900/50 space-y-3">
                <span className="text-xs font-black text-rose-700 dark:text-rose-400 uppercase tracking-wide flex items-center gap-1.5">
                  <AppIcon name="prohibited" size={14} />
                  Dilarang Keras Untuk (Blacklist Mutlak)
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    Object.keys(blacklistedTypes) as Array<
                      keyof typeof blacklistedTypes
                    >
                  ).map((type) => (
                    <label
                      key={type}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                        blacklistedTypes[type]
                          ? "bg-rose-100/80 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-rose-200"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={isToxic || isViewer}
                        checked={blacklistedTypes[type]}
                        onChange={() => handleBlacklistChange(type)}
                        className="w-4 h-4 accent-rose-600 shrink-0"
                      />
                      <span className="text-xs font-bold">{type}</span>
                    </label>
                  ))}
                </div>

                {hasBlacklist && !isToxic && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="pt-2 grid grid-cols-1 md:grid-cols-3 gap-3.5"
                  >
                    <div className="md:col-span-2 space-y-1">
                      <label
                        htmlFor="blacklistReason"
                        className="block text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider"
                      >
                        Alasan Medis Blacklist <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        id="blacklistReason"
                        required
                        disabled={isViewer}
                        rows={2}
                        value={formData.blacklistReason}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            blacklistReason: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/15 outline-none text-xs sm:text-sm font-medium resize-none bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="blacklistPenalty"
                        className="block text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider"
                      >
                        Penalti Poin (Opsional)
                      </label>
                      <input
                        id="blacklistPenalty"
                        type="number"
                        min="1"
                        max="100"
                        placeholder="Default: 50"
                        disabled={isViewer}
                        value={formData.blacklistPenalty}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            blacklistPenalty: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/15 outline-none text-sm font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Kosongkan = 50 poin. Nilai ≤25 menjadi Warning.
                      </p>
                    </div>
                  </motion.div>
                )}
              </div>
            </section>

            {/* BAGIAN 5: STATUS VERIFIKASI */}
            <section
              className={`pt-2 ${isViewer ? "pointer-events-none opacity-75" : ""}`}
            >
              <label
                className={`flex items-center gap-3.5 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                  formData.isVerified
                    ? "bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-700 shadow-xs"
                    : "bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-800"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    formData.isVerified
                      ? "bg-emerald-500 text-white"
                      : "bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-600"
                  }`}
                >
                  {formData.isVerified && (
                    <Check className="w-4 h-4" strokeWidth={3} />
                  )}
                </div>
                <div className="min-w-0">
                  <span
                    className={`block text-sm font-black ${
                      formData.isVerified
                        ? "text-emerald-800 dark:text-emerald-300"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    Tandai Bahan Ini Sebagai Terverifikasi
                  </span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mt-0.5">
                    Bahan terverifikasi ditandai hijau di Kamus Bahan dan menjadi rujukan utama mesin AI.
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={isViewer}
                  className="hidden"
                  checked={formData.isVerified}
                  onChange={(e) =>
                    setFormData({ ...formData, isVerified: e.target.checked })
                  }
                />
              </label>
            </section>

            {/* FOOTER AKSI */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
              <Link
                href="/admin/dashboard"
                className="w-full sm:w-auto px-5 py-3 rounded-xl text-xs sm:text-sm font-bold text-center bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                Batal
              </Link>
              <button
                type="submit"
                disabled={
                  isLoading || isViewer || isCheckingDup || hasHardConflicts
                }
                className={`w-full sm:w-auto px-6 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isToxic
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "bg-[#111827] hover:bg-black dark:bg-teal-600 dark:hover:bg-teal-500 text-white"
                }`}
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : isViewer ? (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Hanya Pantau (Read-Only)</span>
                  </>
                ) : isToxic ? (
                  <>
                    <AppIcon name="alert" size={15} />
                    <span>Simpan Bahan Berbahaya</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Perubahan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
