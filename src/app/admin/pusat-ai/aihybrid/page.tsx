// src/app/admin/pusat-ai/aihybrid/page.tsx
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
  Lock,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Zap,
  Check,
  AlertTriangle,
  HelpCircle,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon from "@/components/ui/AppIcon";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";

type ReasoningEffortLevel = "auto" | "none" | "low" | "medium" | "high";

interface ModelConfig {
  provider: "gemini" | "byteplus" | "openrouter" | "grok";
  model: string;
  label?: string;
  useReasoning?: boolean;
  reasoningEffort?: ReasoningEffortLevel;
  timeoutSeconds?: number;
}

const DEFAULT_MODEL_TIMEOUT_SECONDS = 30;
const MIN_MODEL_TIMEOUT_SECONDS = 8;
const MAX_MODEL_TIMEOUT_SECONDS = 110;

function clampTimeoutSeconds(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_MODEL_TIMEOUT_SECONDS;
  return Math.max(
    MIN_MODEL_TIMEOUT_SECONDS,
    Math.min(MAX_MODEL_TIMEOUT_SECONDS, Math.round(raw))
  );
}

const REASONING_EFFORT_OPTIONS: { value: ReasoningEffortLevel; label: string }[] = [
  { value: "auto", label: "Auto (Bawaan)" },
  { value: "none", label: "None (Nonaktif)" },
  { value: "low", label: "Low (Cepat)" },
  { value: "medium", label: "Medium (Seimbang)" },
  { value: "high", label: "High (Mendalam)" },
];

function getDisplayedReasoningEffort(item: ModelConfig): ReasoningEffortLevel {
  if (item.reasoningEffort) return item.reasoningEffort;
  if (item.useReasoning) return "high";
  if (item.provider === "grok" || item.provider === "byteplus") return "low";
  return "auto";
}

function getProviderBadgeClass(provider: ModelConfig["provider"]): string {
  switch (provider) {
    case "gemini":
      return "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    case "byteplus":
      return "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800";
    case "grok":
      return "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100";
    default:
      return "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800";
  }
}

const PROVIDER_HINTS: Record<ModelConfig["provider"], string> = {
  gemini: "Masukkan ID model Gemini. Contoh: gemini-2.5-flash atau gemini-3.1-flash-lite-preview",
  byteplus: "Masukkan Endpoint ID dari dasbor Ark (awalan ep-). Contoh: ep-20260505-nplpn",
  openrouter: "Format developer/nama-model sesuai OpenRouter. Contoh: anthropic/claude-3.5-sonnet",
  grok: "Masukkan ID model Grok dari konsol xAI (butuh XAI_API_KEY di .env). Contoh: grok-4.7",
};

export default function AIHybridConfigPage() {
  const { authState, handleLogout, router } = usePusatAiAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showLockedRules, setShowLockedRules] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: "success" | "error" | ""; text: string }>({
    type: "",
    text: "",
  });
  const [cacheCounts, setCacheCounts] = useState<Record<string, number>>({});

  const [hybridPrompt, setHybridPrompt] = useState(
    "Anda adalah seorang Konsultan Dermatologi Kosmetik kelas dunia dan Ahli Formulasi (Cosmetic Chemist). Tugas Anda adalah menganalisis interaksi antar bahan dalam formulasi skincare dan memberikan penilaian profesional yang mudah dipahami orang awam."
  );
  const [hybridModels, setHybridModels] = useState<ModelConfig[]>([
    { provider: "gemini", model: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { provider: "byteplus", model: "ep-20260505074455-nplpn", label: "DeepSeek-V3.2" },
    { provider: "gemini", model: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  ]);
  const [newModelConfig, setNewModelConfig] = useState<ModelConfig>({
    provider: "gemini",
    model: "",
    label: "",
    reasoningEffort: "auto",
    timeoutSeconds: DEFAULT_MODEL_TIMEOUT_SECONDS,
  });
  const [hybridUseExternal, setHybridUseExternal] = useState(false);
  const [hybridReferences, setHybridReferences] = useState(
    "CIR (Cosmetic Ingredient Review), PubChem, JCAD, Paula's Choice Ingredient Dictionary, SkinSort, SCCS"
  );

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    (async () => {
      try {
        const [configRes, cacheRes] = await Promise.all([
          fetch("/api/admin/deep-research/ai-config", {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch("/api/pusat-ai?countsOnly=true", {
            cache: "no-store",
            signal: controller.signal,
          }),
        ]);

        if (configRes.ok) {
          const data = await configRes.json();
          if (data.aihybridPromptingredient) setHybridPrompt(data.aihybridPromptingredient);
          if (data.aihybridModelPriority) {
            try {
              const models = JSON.parse(data.aihybridModelPriority);
              if (Array.isArray(models) && models.length > 0) {
                if (typeof models[0] === "string") {
                  setHybridModels(
                    models.map((m: string) => ({ provider: "gemini" as const, model: m }))
                  );
                } else {
                  setHybridModels(models);
                }
              }
            } catch {
              // keep default
            }
          }
          if (typeof data.aihybridUseExternalSources === "boolean") {
            setHybridUseExternal(data.aihybridUseExternalSources);
          }
          if (data.aihybridReferenceSources) {
            setHybridReferences(data.aihybridReferenceSources);
          }
        }

        if (cacheRes.ok) {
          const cacheData = await cacheRes.json();
          setCacheCounts(cacheData.counts || {});
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Failed loading AI Hybrid config:", error);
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
      const normalizedModels = hybridModels.map((m) => ({
        ...m,
        timeoutSeconds: clampTimeoutSeconds(
          m.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS
        ),
      }));
      setHybridModels(normalizedModels);

      const res = await fetch("/api/admin/deep-research/ai-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aihybridPromptingredient: hybridPrompt,
          aihybridModelPriority: JSON.stringify(normalizedModels),
          aihybridUseExternalSources: hybridUseExternal,
          aihybridReferenceSources: hybridReferences,
        }),
      });
      if (res.ok) {
        setSaveNotice({
          type: "success",
          text: "Konfigurasi AI Hybrid Analyzer berhasil disimpan.",
        });
      } else {
        setSaveNotice({
          type: "error",
          text: "Gagal menyimpan konfigurasi AI Hybrid.",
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
      setSaveNotice({ type: "error", text: "Model ID wajib diisi sebelum menambahkan ke antrean." });
      return;
    }
    const eff = newModelConfig.reasoningEffort || "auto";
    const timeoutSec = clampTimeoutSeconds(
      newModelConfig.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS
    );
    setHybridModels([
      ...hybridModels,
      {
        ...newModelConfig,
        model: newModelConfig.model.trim(),
        label: newModelConfig.label?.trim() || undefined,
        reasoningEffort: eff,
        useReasoning: eff === "low" || eff === "medium" || eff === "high",
        timeoutSeconds: timeoutSec,
      },
    ]);
    setNewModelConfig({
      provider: "gemini",
      model: "",
      label: "",
      reasoningEffort: "auto",
      timeoutSeconds: DEFAULT_MODEL_TIMEOUT_SECONDS,
    });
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
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pusat AI
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 text-xs font-bold">
            <AppIcon name="brain" size={14} />
            AI Hybrid Analyzer
          </span>
        </div>

        {/* Main Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-teal-400" />

          {isLoading ? (
            <div className="py-20 text-center space-y-2.5">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-400">
                Memuat konfigurasi AI Hybrid...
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

              {/* SECTION 1: URUTAN MODEL AI (FALLBACK CASCADE) — PRIORITAS UTAMA */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <AppIcon name="robot" size={18} />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      1. Urutan Model AI (Fallback Cascade)
                    </h2>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Geser kartu untuk mengatur prioritas — model #1 dicoba terlebih dahulu
                  </span>
                </div>

                <Reorder.Group
                  axis="y"
                  values={hybridModels}
                  onReorder={setHybridModels}
                  className="space-y-2.5"
                >
                  {hybridModels.map((item) => {
                    const currentIdx = hybridModels.indexOf(item);
                    const count = cacheCounts[item.model] ?? 0;

                    return (
                      <Reorder.Item
                        key={`${item.provider}-${item.model}`}
                        value={item}
                        className="group bg-slate-50/80 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs cursor-grab active:cursor-grabbing transition-colors"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          {/* Left: Handle + Rank + Provider + Model Name */}
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className="text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 shrink-0"
                              title="Tahan dan geser untuk mengurutkan"
                            >
                              <GripVertical className="w-5 h-5" />
                            </div>

                            <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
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

                          {/* Right: Reasoning + Timeout + Cache + Quick Actions */}
                          <div
                            className="flex flex-wrap items-center gap-2 pl-8 lg:pl-0 shrink-0"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            {/* Reasoning Select */}
                            <label
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/70"
                              title="Tingkat penalaran internal (reasoning_effort)"
                            >
                              <Cpu className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                              <select
                                aria-label={`Reasoning effort untuk ${item.model}`}
                                value={getDisplayedReasoningEffort(item)}
                                onChange={(e) => {
                                  const val = e.target.value as ReasoningEffortLevel;
                                  const next = [...hybridModels];
                                  next[currentIdx] = {
                                    ...item,
                                    reasoningEffort: val,
                                    useReasoning:
                                      val === "low" || val === "medium" || val === "high",
                                  };
                                  setHybridModels(next);
                                }}
                                className="bg-transparent text-[11px] font-bold text-violet-800 dark:text-violet-300 outline-none cursor-pointer"
                              >
                                {REASONING_EFFORT_OPTIONS.map((opt) => (
                                  <option
                                    key={opt.value}
                                    value={opt.value}
                                    className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                                  >
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            {/* Timeout Input */}
                            <label
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70"
                              title="Batas waktu tunggu model (8–110 detik)"
                            >
                              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <input
                                type="number"
                                min={MIN_MODEL_TIMEOUT_SECONDS}
                                max={MAX_MODEL_TIMEOUT_SECONDS}
                                aria-label={`Timeout detik untuk ${item.model}`}
                                value={item.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS}
                                onChange={(e) => {
                                  const parsed = Number(e.target.value);
                                  const next = [...hybridModels];
                                  next[currentIdx] = {
                                    ...item,
                                    timeoutSeconds: Number.isNaN(parsed)
                                      ? DEFAULT_MODEL_TIMEOUT_SECONDS
                                      : parsed,
                                  };
                                  setHybridModels(next);
                                }}
                                onBlur={(e) => {
                                  const clamped = clampTimeoutSeconds(Number(e.target.value));
                                  const next = [...hybridModels];
                                  next[currentIdx] = { ...item, timeoutSeconds: clamped };
                                  setHybridModels(next);
                                }}
                                className="w-10 bg-transparent text-[11px] font-extrabold text-amber-800 dark:text-amber-300 outline-none text-center tabular-nums"
                              />
                              <span className="text-[10px] font-bold text-amber-700/80 dark:text-amber-400/80">
                                dtk
                              </span>
                            </label>

                            {/* Cache Badge */}
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border tabular-nums ${
                                count > 0
                                  ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/70"
                                  : "bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              <Zap className="w-3 h-3" />
                              {count} Cache
                            </span>

                            {/* Move / Delete Buttons */}
                            <div className="inline-flex items-center gap-1">
                              {currentIdx !== 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...hybridModels];
                                    next.splice(currentIdx, 1);
                                    next.unshift(item);
                                    setHybridModels(next);
                                  }}
                                  title="Pindahkan ke prioritas #1"
                                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ArrowUpToLine className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {currentIdx !== hybridModels.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...hybridModels];
                                    next.splice(currentIdx, 1);
                                    next.push(item);
                                    setHybridModels(next);
                                  }}
                                  title="Pindahkan ke urutan paling bawah"
                                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ArrowDownToLine className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setHybridModels(
                                    hybridModels.filter((_, idx) => idx !== currentIdx)
                                  )
                                }
                                title="Hapus model dari antrean"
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

                {/* Form Tambah Model Baru */}
                <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-800/50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      Tambah Model ke Antrean Fallback
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      {PROVIDER_HINTS[newModelConfig.provider]}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <select
                      aria-label="Provider AI"
                      value={newModelConfig.provider}
                      onChange={(e) => {
                        const nextProvider = e.target.value as ModelConfig["provider"];
                        setNewModelConfig({
                          ...newModelConfig,
                          provider: nextProvider,
                          reasoningEffort:
                            nextProvider === "grok" || nextProvider === "byteplus"
                              ? "low"
                              : "auto",
                        });
                      }}
                      className="sm:col-span-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500/40"
                    >
                      <option value="gemini">Gemini</option>
                      <option value="byteplus">BytePlus (Ark)</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="grok">Grok (xAI)</option>
                    </select>

                    <input
                      type="text"
                      placeholder={
                        newModelConfig.provider === "gemini"
                          ? "ID Model (mis. gemini-2.5-flash)"
                          : newModelConfig.provider === "byteplus"
                            ? "Endpoint ID (mis. ep-202605...)"
                            : newModelConfig.provider === "grok"
                              ? "ID Model (mis. grok-4.7)"
                              : "Format developer/model"
                      }
                      value={newModelConfig.model}
                      onChange={(e) =>
                        setNewModelConfig({ ...newModelConfig, model: e.target.value })
                      }
                      className="sm:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />

                    <input
                      type="text"
                      placeholder="Label tampilan (Opsional)"
                      value={newModelConfig.label || ""}
                      onChange={(e) =>
                        setNewModelConfig({ ...newModelConfig, label: e.target.value })
                      }
                      className="sm:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                        <Cpu className="w-3.5 h-3.5 text-violet-500" />
                        <span>Reasoning:</span>
                        <select
                          value={newModelConfig.reasoningEffort || "auto"}
                          onChange={(e) => {
                            const val = e.target.value as ReasoningEffortLevel;
                            setNewModelConfig({
                              ...newModelConfig,
                              reasoningEffort: val,
                              useReasoning: val === "low" || val === "medium" || val === "high",
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {REASONING_EFFORT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                        <span>Timeout:</span>
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                          <input
                            type="number"
                            min={MIN_MODEL_TIMEOUT_SECONDS}
                            max={MAX_MODEL_TIMEOUT_SECONDS}
                            value={newModelConfig.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS}
                            onChange={(e) =>
                              setNewModelConfig({
                                ...newModelConfig,
                                timeoutSeconds: Number(e.target.value),
                              })
                            }
                            onBlur={(e) =>
                              setNewModelConfig({
                                ...newModelConfig,
                                timeoutSeconds: clampTimeoutSeconds(Number(e.target.value)),
                              })
                            }
                            className="w-11 bg-transparent text-xs font-extrabold outline-none text-center tabular-nums"
                          />
                          <span className="text-[11px] font-semibold text-slate-400">detik</span>
                        </div>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddModel}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all active:scale-95 inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambahkan ke Antrean
                    </button>
                  </div>
                </div>
              </section>

              {/* SECTION 2: PROMPT IDENTITAS & SUMBER REFERENSI */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <AppIcon name="pencil" size={18} />
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    2. Prompt Identitas AI &amp; Sumber Referensi
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="hybridPrompt"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                  >
                    Prompt Identitas AI (Editable)
                  </label>
                  <textarea
                    id="hybridPrompt"
                    rows={4}
                    value={hybridPrompt}
                    onChange={(e) => setHybridPrompt(e.target.value)}
                    placeholder="Anda adalah seorang Konsultan Dermatologi..."
                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                  />
                </div>

                {/* Sumber Referensi */}
                <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hybridUseExternal}
                      onChange={(e) => setHybridUseExternal(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-indigo-600 rounded shrink-0"
                    />
                    <div>
                      <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                        {hybridUseExternal
                          ? "AI diizinkan merujuk sumber referensi luar"
                          : "AI hanya menggunakan konteks database internal (aiContext)"}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Aktifkan bila ingin AI melengkapi penalaran menggunakan literatur dermatologi di bawah ini.
                      </span>
                    </div>
                  </label>

                  {hybridUseExternal && (
                    <textarea
                      rows={2}
                      value={hybridReferences}
                      onChange={(e) => setHybridReferences(e.target.value)}
                      placeholder="CIR, PubChem, JCAD, Paula's Choice..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                  )}
                </div>

                {/* Collapsible Locked System Rules */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowLockedRules((prev) => !prev)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-600 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      Aturan Perilaku Sistem &amp; Parameter Klinis Mutlak (Terkunci Permanen)
                    </div>
                    {showLockedRules ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {showLockedRules && (
                    <div className="px-4 pb-4 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-400 leading-relaxed space-y-1.5 font-mono">
                      <p>• AI HANYA bisa mengurangi/menetralisir penalti (maks 50 poin per item)</p>
                      <p>• AI TIDAK bisa menambah skor atau memberikan bonus positif</p>
                      <p>• Penalti MUTLAK (Toksik, Hamil, Alergi, Tanpa UV) TIDAK bisa disentuh</p>
                      <p>• Bahan tanpa aiContext + sumber luar OFF = AI dilarang menyesuaikan</p>
                      <p>• Output WAJIB Bahasa Indonesia dan dilarang menyebut angka skor mentah</p>
                      <p>• Wajib mempertimbangkan urutan konsentrasi bahan &amp; validasi parameter DB</p>
                      <p className="pt-2 text-indigo-600 dark:text-indigo-400 font-bold">
                        Parameter Klinis Aktif: Kulit Sensitif (TEWL/barrier), Kelas Pelembap (Humektan/Emolien/Oklusif), Level Eksfoliasi (1–3), Kekuatan Buffer (1–3), Filter UV (Mineral vs Chemical), dan Wash-Off vs Leave-On.
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {/* Footer Save */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-6 py-3 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-black dark:hover:bg-indigo-500 text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-50 shadow-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Simpan Konfigurasi AI Hybrid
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
