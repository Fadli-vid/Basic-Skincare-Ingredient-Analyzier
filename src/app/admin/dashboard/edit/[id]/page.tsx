// src/app/admin/dashboard/edit/[id]/page.tsx
"use client";

import { useState, useEffect, use } from "react"; 
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import type { DuplicateConflict, NearMatchWarning } from "@/lib/inciNormalizer";

export default function EditIngredientPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  
  const resolvedParams = use(params);
  const ingredientId = resolvedParams.id;

  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [message, setMessage] = useState({ type: "", text: "" });

  const [isViewer, setIsViewer] = useState(false);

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

  const [initialData, setInitialData] = useState<Record<string, unknown> | null>(null);

  // ========================================================
  // 1. PENGAMANAN HALAMAN (ROUTE GUARD) & TARIK DATA
  // ========================================================
  useEffect(() => {
    const profileString = sessionStorage.getItem("adminProfile");
    
    if (!profileString) {
      router.push("/admin/login");
      return;
    }

    try {
      const profile = JSON.parse(profileString);
      const isSuperAdmin = profile.role === "SUPERADMIN";
      const isViewOnly = profile.role === "VIEWER";
      const hasPermission = profile.permissions && profile.permissions.includes("MANAGE_KAMUS");

      if (!isSuperAdmin && !isViewOnly && !hasPermission) {
        alert("Akses Ditolak: Anda tidak memiliki wewenang di Kamus Bahan.");
        router.push("/admin/login");
        return;
      }

      const fetchData = async () => {
        try {
          // Tarik hanya 1 data bahan saat ini (hemat bandwidth, cek duplikasi dilakukan via API ringan)
          const singleRes = await fetch(`/api/ingredients/${ingredientId}`);
          setIsViewer(isViewOnly);

          if (singleRes.ok) {
            const data = await singleRes.json();
            
            // 1. Set Data Form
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
              setFocuses(prev => {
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
              setBlacklistedTypes(prev => {
                const newBlacklists = { ...prev };
                dbBlacklists.forEach((b: string) => {
                  const cleanB = b.trim() as keyof typeof blacklistedTypes;
                  if (newBlacklists[cleanB] !== undefined) newBlacklists[cleanB] = true;
                });
                return newBlacklists;
              });
            }

          } else {
            setMessage({ type: "error", text: "Bahan tidak ditemukan." });
          }
        } catch {
          setMessage({ type: "error", text: "Gagal menarik data dari server." });
        } finally {
          setIsFetching(false);
        }
      };
      
      fetchData();

    } catch {
      sessionStorage.clear();
      router.push("/admin/login");
    }
  }, [ingredientId, router]); 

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
          setHardConflicts(Array.isArray(data.hardConflicts) ? data.hardConflicts : []);
          setSoftWarnings(Array.isArray(data.softWarnings) ? data.softWarnings : []);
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

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, name: e.target.value });
  };

  const handleAliasesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, aliases: e.target.value });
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
        "Mencerahkan & Bekas Jerawat": false, "Mengatasi Jerawat & Mengontrol Sebum": false, "Mengencangkan & Menyamarkan Garis Halus": false,
        "Memperbaiki Skin Barrier & Hidrasi": false, "Menenangkan Kemerahan (Soothing)": false, "Eksfoliasi & Mengurangi Tampilan Pori-pori": false,
      });

      setBlacklistedTypes({ Normal: false, Kering: false, Berminyak: false, Kombinasi: false });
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

    if (blacklistedSkinTypes.length > 0 && formData.blacklistReason.trim() === "") {
      setMessage({ type: "error", text: "Anda mencentang Blacklist. Alasan medis wajib diisi!" });
      setIsLoading(false);
      return;
    }

    const finalStrengthLevel = (formData.type === "HARSH" || formData.type === "BUFFER") 
      ? formData.strengthLevel 
      : 1;

    try {
      const penaltyVal = formData.blacklistPenalty === "" ? null : parseInt(formData.blacklistPenalty as string);

      const res = await fetch(`/api/ingredients/${ingredientId}`, {
        method: "PUT", 
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          ...formData, 
          strengthLevel: finalStrengthLevel,
          blacklistedSkinTypes, 
          targetFocus,
          blacklistPenalty: penaltyVal
        }),
      });

      if (res.ok) {
        // --- LOG ACTION ---
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);
            
            // --- DETEKSI PERUBAHAN ---
            const changedFields = [];
            if (initialData) {
              if (formData.name !== initialData.name) changedFields.push("Nama (INCI)");
              if (formData.aliases !== (initialData.aliases || "")) changedFields.push("Sinonim / Alias");
              if (formData.type !== initialData.type) changedFields.push("Sifat Kimia");
              if (formData.functionalCategory !== (initialData.functionalCategory || "UMUM")) changedFields.push("Fungsi Khusus");
              if (formData.benefits !== initialData.benefits) changedFields.push("Manfaat Singkat");
              if (formData.aiContext !== (initialData.aiContext || "")) changedFields.push("Analisis Mendalam");
              if (formData.comedogenicRating !== (initialData.comedogenicRating || 0)) changedFields.push("Komedogenik");
              if (formData.safeForPregnancy !== (initialData.safeForPregnancy ?? true)) changedFields.push("Aman Bumil 🤰");
              if (formData.safeForSensitive !== (initialData.safeForSensitive ?? true)) changedFields.push("Aman Sensitif 🌡️");
              if (formData.isKeyActive !== (initialData.isKeyActive || false)) changedFields.push("Bahan Aktif Utama ⭐");
              if (formData.isLowDosePotent !== (initialData.isLowDosePotent || false)) changedFields.push("Aktif Dosis Rendah ⚡");
              if (formData.isOnePercentMarker !== (initialData.isOnePercentMarker || false)) changedFields.push("Penanda Garis 1% 📏");
              if (finalStrengthLevel !== (initialData.strengthLevel || 1)) changedFields.push("Level Kekuatan");
              if (formData.blacklistReason !== (initialData.blacklistReason || "")) changedFields.push("Alasan Blacklist");
              if (formData.blacklistPenalty !== (initialData.blacklistPenalty?.toString() || "")) changedFields.push("Penalti Blacklist");
              if (formData.isVerified !== (initialData.isVerified || false)) changedFields.push("Verifikasi ✅");
              if (targetFocus !== (initialData.targetFocus || "")) changedFields.push("Fokus Perawatan");
              if (blacklistedSkinTypes !== (initialData.blacklistedSkinTypes || "")) changedFields.push("Dilarang Keras Untuk");
            }
            const changeText = changedFields.length > 0 ? ` (Perubahan: ${changedFields.join(", ")})` : "";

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
        // --- END LOG ACTION ---

        setMessage({ type: "success", text: "Bahan berhasil diupdate! Mengalihkan..." });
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

  if (isFetching) return <div className="min-h-screen flex items-center justify-center text-slate-500 font-bold">Memuat data bahan...</div>;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 lg:p-12">
      <div className="max-w-4xl mx-auto">
        <Link href="/admin/dashboard" className="text-sm font-bold text-slate-500 hover:text-black transition-colors mb-6 inline-block">
          ← Batal & Kembali
        </Link>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
          <h1 className="text-2xl font-black text-slate-900 mb-2">Edit Bahan ✍️</h1>
          <p className="text-sm text-slate-500 mb-8 font-medium">Arsitektur V3.3: Perbarui data bahan ke versi terbaru (Normalisasi Aktif).</p>

          {isViewer && (
            <div className="p-4 mb-6 rounded-xl text-sm font-bold border bg-purple-50 text-purple-700 border-purple-200 flex items-center gap-2">
              <span>👁️</span> Anda masuk dalam mode Pemantau (Read-Only). Perubahan tidak dapat disimpan.
            </div>
          )}

          {message.text && (
            <div className={`p-4 mb-6 rounded-xl text-sm font-bold border ${message.type === "success" ? "bg-green-50 text-green-700 border-green-100" : "bg-red-50 text-red-700 border-red-100"}`}>
              {message.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-8">
            
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="space-y-2 md:col-span-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="name" className="text-xs font-bold text-slate-700 uppercase">Nama (INCI)</label>
                  {isCheckingDup && (
                    <span className="text-[10px] font-bold text-indigo-500 animate-pulse">Cek duplikasi...</span>
                  )}
                </div>
                <input 
                  id="name" 
                  required 
                  disabled={isViewer} 
                  type="text" 
                  value={formData.name} 
                  onChange={handleNameChange} 
                  className={`w-full px-4 py-3 rounded-xl border focus:ring-2 outline-none transition-all text-sm font-medium bg-white disabled:bg-slate-50 disabled:text-slate-500 ${
                    nameConflicts.length > 0
                      ? 'border-rose-300 text-rose-900 focus:ring-rose-500 bg-rose-50'
                      : activeSoftWarnings.length > 0
                        ? 'border-amber-300 text-slate-900 focus:ring-amber-500 bg-amber-50/50'
                        : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                  }`} 
                  title="Peringatan: Hati-hati saat mengubah nama INCI" 
                />
                {nameConflicts.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                    {nameConflicts.map((c, idx) => (
                      <div key={idx} className="text-[11px] font-bold text-rose-700 leading-snug">
                        <p>🚫 {c.message}</p>
                        <Link
                          href={`/admin/dashboard/edit/${c.existingId}`}
                          className="inline-block mt-1 text-indigo-700 underline hover:text-indigo-900"
                        >
                          Buka &quot;{c.existingName}&quot; →
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
                {nameConflicts.length === 0 && activeSoftWarnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                      ⚠️ Mirip dengan bahan eksisting:
                    </p>
                    {activeSoftWarnings.map((w) => (
                      <div key={w.existingId} className="text-[11px] font-semibold text-amber-800 flex flex-wrap items-center justify-between gap-1">
                        <span className="capitalize">{w.existingName} ({w.reason})</span>
                        <Link
                          href={`/admin/dashboard/edit/${w.existingId}`}
                          className="text-[10px] font-bold text-indigo-700 underline"
                        >
                          Lihat →
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="type" className="text-xs font-bold text-slate-700 uppercase">Sifat Kimia</label>
                <select id="type" value={formData.type} disabled={isViewer} onChange={handleTypeChange} className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none text-sm font-medium bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500">
                  <option value="BASIC">BASIC (Standar)</option>
                  <option value="BUFFER">BUFFER (Penenang)</option>
                  <option value="HARSH">HARSH (Keras/Asam)</option>
                  <option value="TOXIC">TOXIC (Berbahaya)</option>
                </select>
              </div>

              <div className={`space-y-2 ${isToxic ? 'opacity-50' : ''}`}>
                <label htmlFor="strengthLevel" className="text-xs font-bold text-slate-700 uppercase">Level Kekuatan</label>
                <select 
                  id="strengthLevel" 
                  value={formData.strengthLevel} 
                  onChange={(e) => setFormData({...formData, strengthLevel: parseInt(e.target.value)})} 
                  disabled={formData.type !== "HARSH" && formData.type !== "BUFFER" || isViewer}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none text-sm font-medium bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <option value={1}>1 - Rendah/Lembut</option>
                  <option value={2}>2 - Menengah</option>
                  <option value={3}>3 - Sangat Kuat</option>
                </select>
                <p className="text-[10px] text-slate-500 font-medium min-h-[14px]">
                  {formData.type === "HARSH" ? (
                    <span className="text-amber-600 font-semibold block leading-tight">
                      * HARSH: Lvl 1 (PHA/LHA/Mandelic), Lvl 2 (Lactic/BHA std), Lvl 3 (Glycolic/Retinol)
                    </span>
                  ) : formData.type === "BUFFER" ? (
                    <span className="text-blue-600 font-semibold block leading-tight">
                      * BUFFER: Lvl 1 (Aloe/Chamomile), Lvl 2 (Panthenol), Lvl 3 (Madecassoside/Ceramide)
                    </span>
                  ) : (
                    "Hanya aktif untuk HARSH & BUFFER"
                  )}
                </p>
              </div>

              <div className={`space-y-2 ${isToxic ? 'opacity-50' : ''}`}>
                <label htmlFor="functionalCategory" className="text-xs font-bold text-slate-700 uppercase">Fungsi Khusus</label>
                <select 
                  id="functionalCategory" 
                  value={formData.functionalCategory} 
                  onChange={(e) => setFormData({...formData, functionalCategory: e.target.value})} 
                  disabled={isToxic || isViewer}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none text-sm font-medium bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <option value="UMUM">UMUM (Lainnya)</option>
                  <option value="SURFAKTAN">SURFAKTAN (Sabun)</option>
                  <option value="UV_FILTER">UV FILTER (Tabir Surya)</option>
                  <option value="PELEMBAP_HUMEKTAN">PELEMBAP (Air/Ringan)</option>
                  <option value="PELEMBAP_EMOLIEN">PELEMBAP (Lipid/Sedang)</option>
                  <option value="PELEMBAP_OKLUSIF">PELEMBAP (Minyak/Tebal)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-center">
              <div className="space-y-2 md:col-span-3">
                <label htmlFor="aliases" className="text-xs font-bold text-slate-700 uppercase">Sinonim / Alias</label>
                <input 
                  id="aliases" 
                  disabled={isViewer} 
                  type="text" 
                  placeholder="Contoh: bha; betahydroxy acid (Pisahkan dengan titik koma ;)"
                  value={formData.aliases} 
                  onChange={handleAliasesChange} 
                  className={`w-full px-4 py-3 rounded-xl border outline-none text-sm font-medium focus:ring-2 transition-all disabled:bg-slate-50 disabled:text-slate-500 ${
                    aliasConflicts.length > 0
                      ? 'bg-rose-50 border-rose-300 text-rose-900 focus:ring-rose-500' 
                      : 'bg-white border-slate-200 text-slate-900 focus:ring-blue-600'
                  }`} 
                />
                <p className="text-[10px] text-slate-500 font-medium">
                  Pisahkan dengan titik koma (;). Gunakan sinonim/nama dagang spesifik — hindari label fungsi umum seperti &quot;rheology modifier&quot;.
                </p>
                {aliasConflicts.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                    {aliasConflicts.map((c, idx) => (
                      <p key={idx} className="text-[11px] font-bold text-rose-700">
                        🚫 {c.message}{" "}
                        <Link
                          href={`/admin/dashboard/edit/${c.existingId}`}
                          className="underline text-indigo-700"
                        >
                          Buka →
                        </Link>
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <div className={`md:col-span-1 pt-4 ${isToxic ? 'opacity-50 pointer-events-none' : ''}`}>
                <label className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${isToxic ? 'bg-slate-100 border-slate-200' : 'bg-yellow-50 border-yellow-200 hover:bg-yellow-100 cursor-pointer'}`}>
                  <input type="checkbox" checked={formData.isKeyActive} disabled={isToxic || isViewer} onChange={(e) => setFormData({...formData, isKeyActive: e.target.checked})} className="w-5 h-5 accent-yellow-600 disabled:cursor-not-allowed" />
                  <span className={`text-sm font-bold ${isToxic ? 'text-slate-400' : 'text-yellow-800'}`}>⭐ Bahan Aktif Utama</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 bg-slate-50 p-5 rounded-2xl border border-slate-100">
              <div className="space-y-2">
                <label htmlFor="benefits" className="text-xs font-bold text-slate-700 uppercase flex items-center gap-2">
                  <span>📱</span> {isToxic ? "Alasan Berbahaya (Singkat)" : "Manfaat Singkat (Untuk Pengguna)"} <span className="text-rose-500">*</span>
                </label>
                <textarea id="benefits" disabled={isViewer} required rows={2} value={formData.benefits} onChange={(e) => setFormData({...formData, benefits: e.target.value})} className={`w-full px-4 py-3 rounded-xl border outline-none text-sm font-medium resize-none focus:ring-2 bg-white disabled:bg-slate-100 disabled:text-slate-500 ${isToxic ? 'border-rose-200 text-rose-900 focus:ring-rose-500' : 'border-slate-200 text-slate-900 focus:ring-blue-600'}`} />
              </div>

              <div className="space-y-2">
                <label htmlFor="aiContext" className="text-xs font-bold text-purple-700 uppercase flex items-center gap-2">
                  <span>🤖</span> Analisis Mendalam (Khusus Mesin AI) <span className="text-slate-400 font-normal lowercase tracking-normal">(Opsional)</span>
                </label>
                <textarea id="aiContext" disabled={isViewer} rows={3} value={formData.aiContext} onChange={(e) => setFormData({...formData, aiContext: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-purple-200 outline-none text-sm font-medium resize-none focus:ring-2 focus:ring-purple-500 bg-purple-50/30 text-purple-950 disabled:opacity-70 disabled:cursor-not-allowed" />
              </div>
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-slate-100 ${isToxic ? 'opacity-50' : ''}`}>
              <div className="space-y-2">
                <label htmlFor="comedogenicRating" className="text-xs font-bold text-slate-700 uppercase">Komedogenik (0-5)</label>
                <input id="comedogenicRating" type="number" min="0" max="5" disabled={isToxic || isViewer} value={formData.comedogenicRating} onChange={(e) => setFormData({...formData, comedogenicRating: parseInt(e.target.value)})} className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none text-sm font-medium bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed" />
              </div>
              <div className={`flex items-center gap-2 pt-6 ${isToxic || isViewer ? 'pointer-events-none' : 'cursor-pointer'}`}>
                <input type="checkbox" id="preg" checked={formData.safeForPregnancy} disabled={isToxic || isViewer} onChange={(e) => setFormData({...formData, safeForPregnancy: e.target.checked})} className="w-5 h-5 accent-blue-600 disabled:cursor-not-allowed" />
                <label htmlFor="preg" className="text-sm font-bold text-slate-700">Aman Bumil 🤰</label>
              </div>
              <div className={`flex items-center gap-2 pt-6 ${isToxic || isViewer ? 'pointer-events-none' : 'cursor-pointer'}`}>
                <input type="checkbox" id="sens" checked={formData.safeForSensitive} disabled={isToxic || isViewer} onChange={(e) => setFormData({...formData, safeForSensitive: e.target.checked})} className="w-5 h-5 accent-blue-600 disabled:cursor-not-allowed" />
                <label htmlFor="sens" className="text-sm font-bold text-slate-700">Aman Sensitif 🌡️</label>
              </div>
            </div>

            {/* Parameter Posisi INCI & Garis Batas 1% (V6.1) */}
            <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 pb-6 border-b border-slate-100 ${isToxic || isViewer ? 'opacity-60 pointer-events-none' : ''}`}>
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/60 cursor-pointer hover:bg-indigo-50 transition-colors">
                <input
                  type="checkbox"
                  checked={formData.isLowDosePotent}
                  disabled={isToxic || isViewer}
                  onChange={(e) => setFormData({ ...formData, isLowDosePotent: e.target.checked })}
                  className="w-5 h-5 mt-0.5 accent-indigo-600 shrink-0"
                />
                <div>
                  <span className="text-sm font-bold text-indigo-900 block">⚡ Aktif Dosis Rendah (&lt;1%)</span>
                  <span className="text-[11px] font-medium text-indigo-700/80 leading-snug block mt-0.5">
                    Tetap efektif/berpengaruh meski di bawah Garis Batas 1% (mis. Retinol, Peptides, Ceramide, Madecassoside, Allantoin).
                  </span>
                </div>
              </label>
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-teal-200 bg-teal-50/60 cursor-pointer hover:bg-teal-50 transition-colors">
                <input
                  type="checkbox"
                  checked={formData.isOnePercentMarker}
                  disabled={isToxic || isViewer}
                  onChange={(e) => setFormData({ ...formData, isOnePercentMarker: e.target.checked })}
                  className="w-5 h-5 mt-0.5 accent-teal-600 shrink-0"
                />
                <div>
                  <span className="text-sm font-bold text-teal-900 block">📏 Penanda Garis Batas 1% INCI</span>
                  <span className="text-[11px] font-medium text-teal-700/80 leading-snug block mt-0.5">
                    Bahan yang secara regulasi/formulasi hampir pasti ≤1% (mis. Phenoxyethanol, Paraben, Carbomer, Xanthan Gum, EDTA, Fragrance).
                  </span>
                </div>
              </label>
            </div>

            <div className={`space-y-3 ${isToxic ? 'opacity-50 pointer-events-none' : ''}`}>
              <label className="text-xs font-bold text-slate-700 uppercase">Fokus Perawatan (Bisa lebih dari 1)</label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(Object.keys(focuses) as Array<keyof typeof focuses>).map((focus) => (
                  <label key={focus} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${isToxic ? 'bg-slate-100 border-slate-200' : 'bg-slate-50 border-slate-200 hover:bg-slate-100 cursor-pointer'}`}>
                    <input type="checkbox" disabled={isToxic || isViewer} checked={focuses[focus]} onChange={() => handleFocusChange(focus)} className="w-5 h-5 accent-blue-600 disabled:cursor-not-allowed" />
                    <span className={`text-sm font-bold ${isToxic ? 'text-slate-400' : 'text-slate-800'}`}>{focus}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className={`space-y-3 pt-6 border-t border-slate-100 ${isToxic ? 'opacity-50 pointer-events-none' : ''}`}>
              <label className="text-xs font-black text-red-600 uppercase flex items-center gap-2">
                🚫 Dilarang Keras Untuk (Blacklist Mutlak)
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {(Object.keys(blacklistedTypes) as Array<keyof typeof blacklistedTypes>).map((type) => (
                  <label key={type} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${isToxic ? 'bg-slate-100 border-slate-200' : blacklistedTypes[type] ? 'bg-red-50 border-red-300 cursor-pointer' : 'bg-slate-50 border-slate-200 hover:bg-slate-100 cursor-pointer'}`}>
                    <input type="checkbox" disabled={isToxic || isViewer} checked={blacklistedTypes[type]} onChange={() => handleBlacklistChange(type)} className="w-5 h-5 accent-red-600 disabled:cursor-not-allowed" />
                    <span className={`text-sm font-bold ${isToxic ? 'text-slate-400' : blacklistedTypes[type] ? 'text-red-700' : 'text-slate-700'}`}>{type}</span>
                  </label>
                ))}
              </div>
              
              {hasBlacklist && !isToxic && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="pt-3 space-y-4">
                  <div>
                    <label htmlFor="blacklistReason" className="sr-only">Alasan Blacklist</label>
                    <textarea id="blacklistReason" required disabled={isViewer} rows={2} value={formData.blacklistReason} onChange={(e) => setFormData({...formData, blacklistReason: e.target.value})} className="w-full px-4 py-3 rounded-xl border-2 border-red-200 focus:border-red-500 focus:ring-2 focus:ring-red-200 outline-none text-sm font-medium resize-none bg-red-50 text-red-900 disabled:opacity-70 disabled:cursor-not-allowed" />
                  </div>
                  <div>
                    <label htmlFor="blacklistPenalty" className="block text-xs font-bold text-red-700 uppercase mb-2">Penalti Poin (Opsional)</label>
                    <input id="blacklistPenalty" type="number" min="1" max="100" placeholder="Default: 50" disabled={isViewer} value={formData.blacklistPenalty} onChange={(e) => setFormData({...formData, blacklistPenalty: e.target.value})} className="w-full sm:w-1/3 px-4 py-3 rounded-xl border border-red-200 focus:border-red-500 focus:ring-2 focus:ring-red-200 outline-none text-sm font-medium bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed" />
                    <p className="text-[10px] font-medium text-slate-500 mt-1">Kosongkan untuk menggunakan nilai standar 50 poin. Jika diisi &le; 25, label akan menjadi kuning (Warning).</p>
                  </div>
                </motion.div>
              )}
            </div>

            <div className={`pt-6 border-t border-slate-100 ${isViewer ? 'pointer-events-none opacity-80' : ''}`}>
              <label className={`flex items-center gap-4 p-5 rounded-2xl border-2 cursor-pointer transition-all ${formData.isVerified ? 'bg-emerald-50 border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.15)]' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${formData.isVerified ? 'bg-emerald-500 text-white' : 'bg-white border-2 border-slate-300'}`}>
                  {formData.isVerified && <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                </div>
                <div>
                  <span className={`block text-base font-black ${formData.isVerified ? 'text-emerald-800' : 'text-slate-700'}`}>
                    Tandai Bahan Ini Sebagai Terverifikasi ✅
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    Bahan yang terverifikasi akan ditandai hijau di dasbor utama dan siap digunakan oleh mesin AI.
                  </span>
                </div>
                <input type="checkbox" disabled={isViewer} className="hidden" checked={formData.isVerified} onChange={(e) => setFormData({...formData, isVerified: e.target.checked})} />
              </label>
            </div>

            <button 
              type="submit" 
              disabled={isLoading || isViewer || isCheckingDup || hasHardConflicts} 
              className={`w-full py-4 mt-4 font-bold rounded-2xl transition-all active:scale-95 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed shadow-md text-lg ${isToxic ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-slate-900 hover:bg-black text-white'}`}
            >
              {isLoading ? "Menyimpan..." : isViewer ? "Hanya Pantau (Read-Only) 👁️" : isToxic ? "Simpan Bahan Berbahaya 🚨" : "Simpan Perubahan 💾"}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}