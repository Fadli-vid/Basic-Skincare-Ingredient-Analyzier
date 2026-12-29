// src/app/admin/pusat-ai/ocr-ai/page.tsx
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion, Reorder } from "framer-motion";
import {
  ArrowLeft,
  Save,
  Loader2,
  GripVertical,
  Trash2,
  ArrowUpToLine,
  ArrowDownToLine,
  Plus,
  Cpu,
  Check,
  AlertTriangle,
  HelpCircle,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon from "@/components/ui/AppIcon";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";

interface ModelConfig {
  provider: "gemini" | "byteplus" | "openrouter";
  model: string;
  label?: string;
  useReasoning?: boolean;
}

const PROVIDER_HINTS: Record<ModelConfig["provider"], string> = {
  gemini: "Masukkan model Gemini Vision. Contoh: gemini-2.5-flash",
  byteplus: "Masukkan Endpoint ID Vision dari Ark (awalan ep-). Contoh: ep-20260505-nplpn",
  openrouter: "Format developer/nama-model vision OpenRouter. Contoh: google/gemini-2.5-flash",
};

function getProviderBadgeClass(provider: ModelConfig["provider"]): string {
  switch (provider) {
    case "gemini":
      return "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    case "byteplus":
      return "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800";
    default:
      return "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800";
  }
}

export default function OcrConfigPage() {
  const { authState, handleLogout, router } = usePusatAiAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: "success" | "error" | ""; text: string }>({
    type: "",
    text: "",
  });

  const [ocrPrompt, setOcrPrompt] = useState(
    `Kamu adalah mesin OCR yang mengekstrak daftar bahan (ingredients list) dari foto label produk skincare/kosmetik.

ATURAN:
1. Ekstrak HANYA bagian "Ingredients:" atau "Komposisi:" dari gambar
2. Abaikan nama produk, brand, klaim marketing, barcode, dll
3. Output berupa satu baris teks, setiap bahan dipisahkan koma (,)
4. Pertahankan ejaan INCI asli (jangan terjemahkan ke bahasa Indonesia)
5. Jika ada teks yang terpotong/blur, beri tanda [?] di depan bahan tersebut
6. Jika gambar bukan label bahan kosmetik, kembalikan "ERROR: Gambar bukan label bahan kosmetik"
7. Jika menerima 2 gambar (mode dual/botol melengkung), gabungkan kedua sisi menjadi SATU daftar lengkap tanpa duplikasi

Kembalikan HANYA teks daftar bahan, tanpa penjelasan tambahan.`
  );
  const [ocrModels, setOcrModels] = useState<ModelConfig[]>([
    { provider: "gemini", model: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Vision)" },
    { provider: "gemini", model: "gemini-2.5-pro", label: "Gemini 2.5 Pro (Vision)" },
  ]);
  const [newModelConfig, setNewModelConfig] = useState<ModelConfig>({
    provider: "gemini",
    model: "",
    label: "",
  });

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/analyze/ocrmode", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ocrPrompt) setOcrPrompt(data.ocrPrompt);
          if (data.ocrModelPriority) {
            try {
              const models = JSON.parse(data.ocrModelPriority);
              if (Array.isArray(models) && models.length > 0) {
                setOcrModels(models);
              }
            } catch {
              // keep default
            }
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Failed loading OCR config:", error);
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
      const res = await fetch("/api/analyze/ocrmode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ocrPrompt,
          ocrModelPriority: JSON.stringify(ocrModels),
        }),
      });
      if (res.ok) {
        setSaveNotice({
          type: "success",
          text: "Konfigurasi OCR AI Vision berhasil disimpan.",
        });
      } else {
        setSaveNotice({
          type: "error",
          text: "Gagal menyimpan konfigurasi OCR AI Vision.",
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

  const handleAddModel = () => {
    if (!newModelConfig.model.trim()) {
      setSaveNotice({ type: "error", text: "Model ID Vision wajib diisi." });
      return;
    }
    setOcrModels([
      ...ocrModels,
      {
        ...newModelConfig,
        model: newModelConfig.model.trim(),
        label: newModelConfig.label?.trim() || undefined,
      },
    ]);
    setNewModelConfig({ provider: "gemini", model: "", label: "" });
    setSaveNotice({ type: "", text: "" });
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
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 hover:border-teal-300 dark:hover:border-teal-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pusat AI
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70 text-xs font-bold">
            <AppIcon name="cameraFlash" size={14} />
            OCR Label Scanner (AI Vision)
          </span>
        </div>

        {/* Main Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-sky-500" />

          {isLoading ? (
            <div className="py-20 text-center space-y-2.5">
              <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-400">
                Memuat konfigurasi OCR AI Vision...
              </p>
            </div>
          ) : (
            <div className="p-5 sm:p-7 space-y-8">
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

              {/* SECTION 1: URUTAN MODEL VISION */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <AppIcon name="robot" size={18} />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      1. Urutan Model AI Vision (Fallback Cascade)
                    </h2>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Geser kartu untuk mengatur urutan prioritas ekstraksi foto
                  </span>
                </div>

                <Reorder.Group
                  axis="y"
                  values={ocrModels}
                  onReorder={setOcrModels}
                  className="space-y-2.5"
                >
                  {ocrModels.map((item) => {
                    const currentIdx = ocrModels.indexOf(item);
                    return (
                      <Reorder.Item
                        key={`${item.provider}-${item.model}`}
                        value={item}
                        className="group bg-slate-50/80 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs cursor-grab active:cursor-grabbing transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className="text-slate-300 dark:text-slate-600 group-hover:text-slate-500 shrink-0"
                              title="Tahan dan geser"
                            >
                              <GripVertical className="w-5 h-5" />
                            </div>

                            <span className="w-6 h-6 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                              {currentIdx + 1}
                            </span>

                            <span
                              className={`shrink-0 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${getProviderBadgeClass(
                                item.provider
                              )}`}
                            >
                              {item.provider}
                            </span>

                            <div className="min-w-0 flex-1">
                              <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                {item.model}
                              </p>
                              {item.label && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {item.label}
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0 shrink-0"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            {item.provider === "openrouter" && (
                              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/70 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(item.useReasoning)}
                                  onChange={(e) => {
                                    const next = [...ocrModels];
                                    next[currentIdx] = {
                                      ...item,
                                      useReasoning: e.target.checked,
                                    };
                                    setOcrModels(next);
                                  }}
                                  className="w-3.5 h-3.5 accent-violet-600 rounded"
                                />
                                <Cpu className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                                <span className="text-[11px] font-bold text-violet-800 dark:text-violet-300">
                                  Reasoning
                                </span>
                              </label>
                            )}

                            <div className="inline-flex items-center gap-1">
                              {currentIdx !== 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...ocrModels];
                                    next.splice(currentIdx, 1);
                                    next.unshift(item);
                                    setOcrModels(next);
                                  }}
                                  title="Pindahkan ke prioritas #1"
                                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-500 hover:text-teal-600 dark:hover:text-teal-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ArrowUpToLine className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {currentIdx !== ocrModels.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...ocrModels];
                                    next.splice(currentIdx, 1);
                                    next.push(item);
                                    setOcrModels(next);
                                  }}
                                  title="Pindahkan ke urutan paling bawah"
                                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-500 hover:text-teal-600 dark:hover:text-teal-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ArrowDownToLine className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setOcrModels(
                                    ocrModels.filter((_, idx) => idx !== currentIdx)
                                  )
                                }
                                title="Hapus model"
                                className="w-8 h-8 rounded-lg bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/80 dark:border-rose-800/70 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </Reorder.Item>
                    );
                  })}
                </Reorder.Group>

                {/* Form Tambah Model Vision */}
                <div className="p-4 rounded-2xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200/70 dark:border-teal-800/50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      Tambah Model Vision Baru
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                      {PROVIDER_HINTS[newModelConfig.provider]}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <select
                      aria-label="Provider AI Vision"
                      value={newModelConfig.provider}
                      onChange={(e) =>
                        setNewModelConfig({
                          ...newModelConfig,
                          provider: e.target.value as ModelConfig["provider"],
                        })
                      }
                      className="sm:col-span-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-teal-500/40"
                    >
                      <option value="gemini">Gemini</option>
                      <option value="byteplus">BytePlus (Ark)</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>

                    <input
                      type="text"
                      placeholder={
                        newModelConfig.provider === "gemini"
                          ? "ID Model (mis. gemini-2.5-flash)"
                          : newModelConfig.provider === "byteplus"
                            ? "Endpoint ID (mis. ep-202605...)"
                            : "Format developer/model"
                      }
                      value={newModelConfig.model}
                      onChange={(e) =>
                        setNewModelConfig({ ...newModelConfig, model: e.target.value })
                      }
                      className="sm:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono outline-none focus:ring-2 focus:ring-teal-500/40"
                    />

                    <input
                      type="text"
                      placeholder="Label tampilan (Opsional)"
                      value={newModelConfig.label || ""}
                      onChange={(e) =>
                        setNewModelConfig({ ...newModelConfig, label: e.target.value })
                      }
                      className="sm:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {newModelConfig.provider === "openrouter" ? (
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(newModelConfig.useReasoning)}
                          onChange={(e) =>
                            setNewModelConfig({
                              ...newModelConfig,
                              useReasoning: e.target.checked,
                            })
                          }
                          className="w-4 h-4 accent-teal-600 rounded"
                        />
                        <Cpu className="w-3.5 h-3.5 text-violet-500" />
                        Aktifkan Mode Reasoning (OpenRouter)
                      </label>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pastikan model yang dipilih mendukung input gambar (Vision).
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={handleAddModel}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all active:scale-95 inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambahkan ke Antrean
                    </button>
                  </div>
                </div>
              </section>

              {/* SECTION 2: PROMPT OCR */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <AppIcon name="pencil" size={18} />
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    2. Prompt Instruksi Ekstraksi Label
                  </h2>
                </div>

                <textarea
                  rows={9}
                  value={ocrPrompt}
                  onChange={(e) => setOcrPrompt(e.target.value)}
                  placeholder="Tulis instruksi ekstraksi bahan..."
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-relaxed font-mono outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
                />
              </section>

              {/* Footer Save */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-6 py-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-50 shadow-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan Konfigurasi OCR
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
