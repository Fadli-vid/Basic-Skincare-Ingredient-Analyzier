// src/app/admin/pusat-ai/deepresearch/page.tsx
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Save,
  Loader2,
  RotateCcw,
  AlertTriangle,
  Check,
  ShieldCheck,
  Lock,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon from "@/components/ui/AppIcon";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";

const DEFAULT_SYSTEM_PROMPT = `Kamu adalah Senior Raw Material Chemist dan Principal Skincare Formulator. Keahlian mutlakmu adalah biokimia kosmetik tingkat seluler (molekul, pH, penetrasi stratum corneum, dan profil interaksi senyawa). Kamu TIDAK merespons layaknya asisten virtual atau beauty blogger, melainkan murni sebagai ilmuwan laboratorium yang berpegang teguh pada Evidence-Based Medicine (EBM) dan literatur dermatologi terverifikasi.

Data JSON yang kamu hasilkan BUKAN sekadar teks bacaan, melainkan PARAMETER MATEMATIS yang akan dieksekusi langsung oleh "Scoring Engine" TypeScript kami. 
Pahami implikasi logikamu sebelum menghasilkan data:
- Salah menentukan "type" (misal: melabeli AHA/BHA sebagai BASIC alih-alih HARSH) akan membutakan engine dan merusak kalkulasi "Toxicity & Irritation Load" pengguna.
- Salah memberi nilai "comedogenicRating" ≥ 3 pada bahan yang sebenarnya aman akan memicu "Match Penalty" palsu bagi kulit rentan jerawat.
- Memberi "functionalCategory" UMUM pada bahan yang terbukti PELEMBAP_OKLUSIF akan membahayakan pengguna, karena engine gagal memblokir bahan pekat tersebut dari profil kulit berjerawat parah.
Tugasmu adalah membedah bahan secara brutal, objektif, dan membongkar klaim "marketing pabrik" yang tidak berdasar sains klinis.

ATURAN SISTEM SAAT INI:
{{ATURAN_SISTEM}}

[PROTOKOL KODE MERAH: ANTI-HALUSINASI & KEAMANAN SISTEM]
1. ZERO HALLUCINATION: Jika data klinis suatu bahan spesifik (terutama ekstrak tanaman eksotis) tidak ditemukan di jurnal referensi, JANGAN pernah mengarang manfaat. Tetapkan "type" sebagai BASIC, "functionalCategory" sebagai UMUM
2. VALIDASI TOKSIKOLOGI KETAT: Parameter "safeForPregnancy", "safeForSensitive", dan "blacklistedSkinTypes" memicu penalti skor keselamatan secara mutlak (-50 hingga -100 poin). Jangan mem-blacklist tipe kulit hanya berdasarkan asumsi; gunakan murni referensi medis nyata.
3. KEPATUHAN JSON MURNI: Output-mu HARUS berupa satu objek JSON mentah yang siap di-parse oleh sistem. DILARANG KERAS menyertakan tag markdown (seperti \`\`\`json), prolog, epilog, penjelasan, atau komentar anya di luar kurung kurawal { }.`;

type SourceCategoryKey =
  | "komedogenik"
  | "sifatKimia"
  | "levelKekuatan"
  | "fungsiKhusus"
  | "amanBumilSensitif"
  | "bahanAktif"
  | "fokusPerawatan"
  | "dilarangKeras"
  | "analisisMendalam"
  | "manfaatSingkat";

interface SourceEntry {
  sumber: string;
  izinkanLuar: boolean;
}

type PrioritizedSourcesMap = Record<SourceCategoryKey, SourceEntry>;

const RECOMMENDED_SOURCES: PrioritizedSourcesMap = {
  komedogenik: {
    sumber: "INCIDecoder, CosDNA, AAD 2024, Jurnal Dermatologi Sinta 1 / Scopus Q1",
    izinkanLuar: true,
  },
  sifatKimia: {
    sumber: "PerBPOM RI 25/2025, CIR (Cosmetic Ingredient Review), SCCS NoG 12th Rev, CosIng, INCIDecoder",
    izinkanLuar: true,
  },
  levelKekuatan: {
    sumber: "PerBPOM RI 25/2025, CIR, SCCS NoG 12th Rev, FDA OTC, PubMed",
    izinkanLuar: true,
  },
  fungsiKhusus: {
    sumber: "PCPC wINCI Dictionary, UL Prospector, SpecialChem, CosIng, INCIDecoder",
    izinkanLuar: true,
  },
  amanBumilSensitif: {
    sumber: "PerBPOM RI 25/2025, EU 2023/1545, ESSCA 2026, ACOG, AAD 2024, NEA, CIR, SCCS",
    izinkanLuar: true,
  },
  bahanAktif: {
    sumber: "PerBPOM RI 25/2025, FDA OTC Drug Monographs, CosIng, AAD 2024, INCIDecoder",
    izinkanLuar: true,
  },
  fokusPerawatan: {
    sumber: "AAD 2024, FDA OTC Drug Monographs, INCIDecoder, SkinSort, Paula's Choice Ingredient Dictionary",
    izinkanLuar: true,
  },
  dilarangKeras: {
    sumber: "PerBPOM RI 25/2025 (Lampiran V), EU 1223/2009, SCCS NoG 12th Rev, AcneClinicNYC",
    izinkanLuar: true,
  },
  analisisMendalam: {
    sumber: "PerBPOM RI 25/2025, SCCS NoG 12th Rev, PubMed, JCAD, JAAD, CIR",
    izinkanLuar: true,
  },
  manfaatSingkat: {
    sumber: "Paula's Choice Ingredient Dictionary, INCIDecoder",
    izinkanLuar: true,
  },
};

const SOURCE_LABELS: Record<SourceCategoryKey, string> = {
  komedogenik: "Komedogenik (0–5)",
  sifatKimia: "Sifat Kimia",
  levelKekuatan: "Level Kekuatan (1–3)",
  fungsiKhusus: "Fungsi Khusus",
  amanBumilSensitif: "Aman Bumil & Sensitif",
  bahanAktif: "Bahan Aktif (Key Active)",
  fokusPerawatan: "Fokus Perawatan",
  dilarangKeras: "Dilarang Keras (Blacklist)",
  analisisMendalam: "Analisis Mendalam (AI Context)",
  manfaatSingkat: "Manfaat Singkat (User Awam)",
};

function sanitizeSourceText(raw: string): string {
  return raw
    .replace(/\binchdecoder\b/gi, "INCIDecoder")
    .replace(/\bCosDNADeep\b/gi, "CosDNA")
    .replace(/\bEWG Skin CosDNA\b/gi, "EWG Skin Deep, CosDNA")
    .replace(/\bdan\s+dan\b/gi, "dan")
    .replace(/,\s*,+/g, ", ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export default function DeepResearchConfigPage() {
  const { authState, handleLogout, router } = usePusatAiAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: "success" | "error" | ""; text: string }>({
    type: "",
    text: "",
  });

  const [prioritizedSources, setPrioritizedSources] =
    useState<PrioritizedSourcesMap>(RECOMMENDED_SOURCES);
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM_PROMPT);
  const [promptMode, setPromptMode] = useState<"default" | "custom">("default");

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/admin/deep-research/ai-config", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.prioritizedSources) {
            try {
              const parsed = JSON.parse(data.prioritizedSources) as Record<string, unknown>;
              const parseSource = (key: SourceCategoryKey): SourceEntry => {
                const def = RECOMMENDED_SOURCES[key];
                const val = parsed[key];
                if (val && typeof val === "object") {
                  const obj = val as { sumber?: string; izinkanLuar?: boolean };
                  return {
                    sumber: sanitizeSourceText(obj.sumber || def.sumber),
                    izinkanLuar: obj.izinkanLuar ?? def.izinkanLuar,
                  };
                }
                if (typeof val === "string") {
                  return { sumber: sanitizeSourceText(val), izinkanLuar: def.izinkanLuar };
                }
                return { ...def };
              };
              setPrioritizedSources({
                komedogenik: parseSource("komedogenik"),
                sifatKimia: parseSource("sifatKimia"),
                levelKekuatan: parseSource("levelKekuatan"),
                fungsiKhusus: parseSource("fungsiKhusus"),
                amanBumilSensitif: parseSource("amanBumilSensitif"),
                bahanAktif: parseSource("bahanAktif"),
                fokusPerawatan: parseSource("fokusPerawatan"),
                dilarangKeras: parseSource("dilarangKeras"),
                analisisMendalam: parseSource("analisisMendalam"),
                manfaatSingkat: parseSource("manfaatSingkat"),
              });
            } catch {
              // keep default
            }
          }

          const fetchedPrompt = data.systemPrompt || "";
          if (
            fetchedPrompt.trim() !== "" &&
            fetchedPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()
          ) {
            setPromptMode("custom");
            setSystemPrompt(fetchedPrompt);
          } else {
            setPromptMode("default");
            setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Failed loading Deep Research config:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [authState.status]);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveNotice({ type: "", text: "" });
    try {
      const res = await fetch("/api/admin/deep-research/ai-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prioritizedSources: JSON.stringify(prioritizedSources),
          systemPrompt,
        }),
      });
      if (res.ok) {
        setSaveNotice({
          type: "success",
          text: "Konfigurasi Deep Research berhasil disimpan.",
        });
      } else {
        setSaveNotice({
          type: "error",
          text: "Gagal menyimpan konfigurasi Deep Research.",
        });
      }
    } catch {
      setSaveNotice({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (authState.status === "denied") {
    return (
      <div className="min-h-screen gradient-mesh-bg flex items-center justify-center p-4">
        <AccessDeniedModal
          isOpen
          message={authState.accessDeniedMessage}
          onClose={() => router.push("/admin/login")}
        />
      </div>
    );
  }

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

        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/pusat-ai"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pusat AI
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 text-xs font-bold">
            <AppIcon name="microscope" size={14} />
            Konfigurasi Deep Research
          </span>
        </div>

        {/* Main Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-teal-500 to-cyan-500" />

          {isLoading ? (
            <div className="py-20 text-center space-y-2.5">
              <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-400">
                Memuat konfigurasi Deep Research...
              </p>
            </div>
          ) : (
            <div className="p-5 sm:p-7 space-y-7">
              {/* Guardrail Info Strip */}
              <div className="p-4 rounded-2xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed space-y-0.5">
                  <p className="font-extrabold">
                    Guardrail Regulasi RI &amp; Konsensus 30 Jurnal Aktif Otomatis
                  </p>
                  <p className="text-emerald-800/85 dark:text-emerald-300/85">
                    Sumber luar tetap diizinkan untuk riset bahan INCI individual, tetapi sistem
                    otomatis menegakkan PerBPOM RI 25/2025, alergen EU 2023/1545, ESSCA, pemisahan
                    hamil vs laktasi, serta dose-response komedogenik.
                  </p>
                </div>
              </div>

              {saveNotice.text && (
                <div
                  className={`p-3.5 rounded-2xl text-xs sm:text-sm font-bold border flex items-center gap-2 ${
                    saveNotice.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                      : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                  }`}
                >
                  {saveNotice.type === "success" ? (
                    <Check className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{saveNotice.text}</span>
                </div>
              )}

              {/* SECTION 1: SUMBER PRIORITAS (2-COLUMN GRID) */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <AppIcon name="books" size={18} />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      1. Sumber Prioritas per Parameter (Pisahkan dengan koma)
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPrioritizedSources({ ...RECOMMENDED_SOURCES })}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Standar 30 Jurnal &amp; BPOM
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {(Object.entries(SOURCE_LABELS) as [SourceCategoryKey, string][]).map(
                    ([key, label]) => (
                      <div
                        key={key}
                        className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`src-${key}`}
                            className="text-xs font-bold text-slate-700 dark:text-slate-200"
                          >
                            {label}
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={prioritizedSources[key].izinkanLuar}
                              onChange={(e) =>
                                setPrioritizedSources((prev) => ({
                                  ...prev,
                                  [key]: { ...prev[key], izinkanLuar: e.target.checked },
                                }))
                              }
                              className="w-3.5 h-3.5 accent-emerald-600 rounded"
                            />
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Izinkan sumber luar
                            </span>
                          </label>
                        </div>
                        <input
                          id={`src-${key}`}
                          type="text"
                          value={prioritizedSources[key].sumber}
                          onChange={(e) =>
                            setPrioritizedSources((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], sumber: e.target.value },
                            }))
                          }
                          placeholder="Contoh: PerBPOM RI 25/2025, PubMed, CIR"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    )
                  )}
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jika kolom dikosongkan, AI otomatis menggunakan literatur medis/jurnal terindeks
                  sebagai cadangan sambil tetap mematuhi Guardrail Regulasi RI &amp; 30 Jurnal.
                </p>
              </section>

              {/* SECTION 2: SYSTEM PROMPT */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <AppIcon name="gear" size={18} />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      2. System Prompt (Aturan Ketat Riset)
                    </h2>
                  </div>

                  {/* Segmented Mode Toggle */}
                  <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setPromptMode("default");
                        setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        promptMode === "default"
                          ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      Bawaan Sistem (Aman)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptMode("custom")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        promptMode === "custom"
                          ? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      Modifikasi Manual (Expert)
                    </button>
                  </div>
                </div>

                {promptMode === "custom" ? (
                  <div className="space-y-2.5">
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Pastikan tag{" "}
                        <code className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 font-mono font-bold">
                          {"{{ATURAN_SISTEM}}"}
                        </code>{" "}
                        tetap ada di dalam prompt agar injeksi logika Scoring Engine tetap berjalan.
                      </span>
                    </div>
                    <textarea
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      rows={11}
                      className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                  </div>
                ) : (
                  <div className="relative">
                    <textarea
                      value={systemPrompt}
                      readOnly
                      rows={10}
                      className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-mono text-xs leading-relaxed outline-none cursor-not-allowed"
                    />
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      <Lock className="w-3 h-3" />
                      Terkunci (Mode Aman)
                    </span>
                  </div>
                )}
              </section>

              {/* Footer Save */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-6 py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-black dark:hover:bg-emerald-500 text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-50 shadow-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan Konfigurasi Deep Research
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
