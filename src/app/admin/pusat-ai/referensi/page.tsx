// src/app/admin/pusat-ai/referensi/page.tsx
"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Pencil,
  ExternalLink,
  CheckCircle2,
  EyeOff,
  BookOpen,
  Scale,
  GitMerge,
  MessageSquareText,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";
import AppIcon from "@/components/ui/AppIcon";
import PaginationBar from "@/components/admin/reportbahan/PaginationBar";
import { usePusatAiAuth } from "@/components/admin/pusat-ai/usePusatAiAuth";
import ReferenceFormModal, {
  EMPTY_REF_FORM,
  type ReferenceFormState,
} from "@/components/admin/pusat-ai/ReferenceFormModal";

type ActiveTab = "references" | "rules" | "conflicts";

interface ClinicalReferenceItem {
  id: string;
  code: string;
  documentType: string;
  jurisdiction: string;
  pillars: string[];
  evidenceTier: string;
  maxAllowedEnforcementTier: string;
  coiRisk: string;
  registryStatus: string;
  title: string;
  authors: string;
  year: number | null;
  journalName: string;
  indexing: string;
  doiOrUrl: string | null;
  clinicalTakeaway: string;
  aiPromptSnippet: string;
  limitationNote: string;
  isActive: boolean;
}

interface ClinicalRuleItem {
  id: string;
  ruleId: string;
  enforcementTier: string;
  jurisdictionScope: string;
  pillars: string[];
  productScope: string[];
  ruleType: string;
  target: string;
  threshold: string | null;
  condition: string;
  aiPromptDirective: string;
  authoritativeSources: string[];
  supportingSources: string[];
  isActive: boolean;
}

interface ClinicalConflictItem {
  id: string;
  conflictId: string;
  topic: string;
  pillars: string[];
  conflictingSources: unknown;
  resolutionDecision: string;
  appliedRuleIds: string[];
  aiCommunicationNote: string;
}

interface StatsSummary {
  totalReferences: number;
  activeReferences: number;
  totalRules: number;
  activeRules: number;
  totalConflicts: number;
}

const PILLAR_OPTIONS = [
  { value: "", label: "Semua Pilar (P1–P8)" },
  { value: "P1_WASHOFF_SURFACTANT", label: "P1: Wash-Off & Surfaktan" },
  { value: "P2_SENSITIVE_BARRIER", label: "P2: Sensitif, Barrier, Alergi" },
  { value: "P3_COMEDO_ACNE", label: "P3: Komedo & Jerawat" },
  { value: "P4_EXFOLIATION", label: "P4: Eksfoliasi & pH" },
  { value: "P5_PREGNANCY_LACTATION", label: "P5: Hamil & Menyusui" },
  { value: "P6_AGE", label: "P6: Usia / Pediatrik" },
  { value: "P7_UV_INCI", label: "P7: Filter UV & INCI" },
  { value: "P8_SKIN_TYPE_FOCUS", label: "P8: Tipe Kulit & Fokus" },
];

function getTierBadgeStyle(tier: string): string {
  if (tier === "HARD_GATE") {
    return "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
  }
  if (tier === "SAFETY_WARNING") {
    return "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800";
  }
  if (tier === "PRIMARY") {
    return "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
  }
  return "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800";
}

export default function AdminClinicalReferencesPage() {
  const { authState, handleLogout, router } = usePusatAiAuth(
    "Anda tidak memiliki wewenang untuk mengelola Referensi Klinis."
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>("references");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pillarFilter, setPillarFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [isFetching, setIsFetching] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [stats, setStats] = useState<StatsSummary>({
    totalReferences: 0,
    activeReferences: 0,
    totalRules: 0,
    activeRules: 0,
    totalConflicts: 0,
  });

  const [references, setReferences] = useState<ClinicalReferenceItem[]>([]);
  const [rules, setRules] = useState<ClinicalRuleItem[]>([]);
  const [conflicts, setConflicts] = useState<ClinicalConflictItem[]>([]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [refForm, setRefForm] = useState<ReferenceFormState>(EMPTY_REF_FORM);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState("");

  // Debounce search (450ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const triggerReload = useCallback(() => {
    setIsFetching(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authState.status !== "authorized") return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      tab: activeTab,
      page: String(page),
      limit: "10",
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (pillarFilter) params.set("pillar", pillarFilter);
    if (tierFilter) params.set("tier", tierFilter);

    (async () => {
      try {
        const res = await fetch(`/api/admin/clinical-references?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        setStats(data.stats);
        setTotalItems(data.total || 0);
        setTotalPages(data.totalPages || 1);

        if (activeTab === "references") {
          setReferences(data.items || []);
        } else if (activeTab === "rules") {
          setRules(data.items || []);
        } else {
          setConflicts(data.items || []);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Failed loading clinical references:", error);
      } finally {
        if (!controller.signal.aborted) {
          setIsFetching(false);
        }
      }
    })();

    return () => controller.abort();
  }, [authState.status, activeTab, page, debouncedSearch, pillarFilter, tierFilter, reloadNonce]);

  const handleToggleActive = async (
    entity: "reference" | "rule",
    id: string,
    currentState: boolean
  ) => {
    setTogglingId(id);
    try {
      const res = await fetch("/api/admin/clinical-references", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, id, isActive: !currentState }),
      });
      if (res.ok) {
        triggerReload();
      }
    } catch (err) {
      console.error("Toggle error:", err);
    } finally {
      setTogglingId(null);
    }
  };

  const openCreateModal = () => {
    setIsEditMode(false);
    setRefForm(EMPTY_REF_FORM);
    setFormError("");
    setIsModalOpen(true);
  };

  const openEditModal = (ref: ClinicalReferenceItem) => {
    setIsEditMode(true);
    setRefForm({
      id: ref.id,
      code: ref.code,
      documentType: ref.documentType,
      jurisdiction: ref.jurisdiction,
      evidenceTier: ref.evidenceTier,
      maxAllowedEnforcementTier: ref.maxAllowedEnforcementTier,
      coiRisk: ref.coiRisk,
      title: ref.title,
      authors: ref.authors,
      year: ref.year ? String(ref.year) : "",
      journalName: ref.journalName,
      indexing: ref.indexing,
      doiOrUrl: ref.doiOrUrl || "",
      clinicalTakeaway: ref.clinicalTakeaway,
      aiPromptSnippet: ref.aiPromptSnippet,
      limitationNote: ref.limitationNote,
      pillars: ref.pillars,
    });
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSaveReference = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingForm(true);
    setFormError("");
    try {
      const method = isEditMode ? "PATCH" : "POST";
      const payload = isEditMode ? { entity: "reference", ...refForm } : refForm;

      const res = await fetch("/api/admin/clinical-references", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.message || "Gagal menyimpan referensi.");
        return;
      }
      setIsModalOpen(false);
      triggerReload();
    } catch {
      setFormError("Terjadi kesalahan jaringan.");
    } finally {
      setIsSavingForm(false);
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

  const itemLabel =
    activeTab === "references"
      ? "sumber jurnal"
      : activeTab === "rules"
        ? "aturan klinis"
        : "log konflik";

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
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-300 dark:hover:border-amber-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Pusat AI
          </Link>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold transition-all active:scale-95 shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Referensi Jurnal
          </button>
        </div>

        {/* Compact Stat Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Sumber Jurnal &amp; Regulasi
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {stats.activeReferences}
                </span>
                <span className="text-xs font-semibold text-slate-400 tabular-nums">
                  / {stats.totalReferences} aktif
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center">
              <AppIcon name="books" size={20} />
            </div>
          </div>

          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Aturan Klinis Ter-Resolusi
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {stats.activeRules}
                </span>
                <span className="text-xs font-semibold text-slate-400 tabular-nums">
                  / {stats.totalRules} aktif
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center">
              <AppIcon name="scale" size={20} />
            </div>
          </div>

          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Log Resolusi Konflik
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">
                  {stats.totalConflicts}
                </span>
                <span className="text-xs font-semibold text-slate-400">audit trail</span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/70 flex items-center justify-center">
              <AppIcon name="shield" size={20} />
            </div>
          </div>
        </div>

        {/* MAIN CONTAINER CARD */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-500" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Tabs Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      id: "references" as ActiveTab,
                      label: "Sumber Jurnal",
                      count: stats.totalReferences,
                      icon: BookOpen,
                    },
                    {
                      id: "rules" as ActiveTab,
                      label: "Aturan Ter-Resolusi",
                      count: stats.totalRules,
                      icon: Scale,
                    },
                    {
                      id: "conflicts" as ActiveTab,
                      label: "Log Konflik",
                      count: stats.totalConflicts,
                      icon: GitMerge,
                    },
                  ]
                ).map((t) => {
                  const active = activeTab === t.id;
                  const TabIcon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(t.id);
                        setTierFilter("");
                        setPage(1);
                        setIsFetching(true);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-2 cursor-pointer ${
                        active
                          ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-2xs"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}
                    >
                      <TabIcon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search & Filters */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={
                    activeTab === "references"
                      ? "Cari kode, judul, penulis, jurnal..."
                      : activeTab === "rules"
                        ? "Cari ruleId (MR-BAN-001), target, kondisi..."
                        : "Cari conflictId (CR-01), topik, keputusan..."
                  }
                  className="w-full pl-10 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium outline-none focus:ring-2 focus:ring-teal-500/40"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput("")}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <select
                aria-label="Filter Pilar"
                value={pillarFilter}
                onChange={(e) => {
                  setPillarFilter(e.target.value);
                  setPage(1);
                  setIsFetching(true);
                }}
                className="md:col-span-4 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 cursor-pointer"
              >
                {PILLAR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {activeTab !== "conflicts" ? (
                <select
                  aria-label="Filter Tier"
                  value={tierFilter}
                  onChange={(e) => {
                    setTierFilter(e.target.value);
                    setPage(1);
                    setIsFetching(true);
                  }}
                  className="md:col-span-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 cursor-pointer"
                >
                  <option value="">Semua Tier</option>
                  {activeTab === "references" ? (
                    <>
                      <option value="PRIMARY">PRIMARY (Bukti Utama)</option>
                      <option value="SUPPORTING">SUPPORTING (Pendukung)</option>
                    </>
                  ) : (
                    <>
                      <option value="HARD_GATE">HARD_GATE (Blokir/Wajib)</option>
                      <option value="SAFETY_WARNING">SAFETY_WARNING (Peringatan)</option>
                      <option value="CLINICAL_GUIDANCE">CLINICAL_GUIDANCE (Edukasi)</option>
                    </>
                  )}
                </select>
              ) : (
                <div className="md:col-span-3 flex items-center px-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {totalItems} log resolusi konflik
                </div>
              )}
            </div>

            {/* List Body */}
            {isFetching ? (
              <div className="py-16 text-center space-y-2.5">
                <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-400">Memuat data klinis...</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* TAB 1: REFERENCES */}
                {activeTab === "references" &&
                  (references.length === 0 ? (
                    <p className="text-center py-14 text-xs font-semibold text-slate-400">
                      Tidak ada referensi yang cocok dengan filter.
                    </p>
                  ) : (
                    references.map((ref) => (
                      <div
                        key={ref.id}
                        className={`p-4 rounded-2xl border transition-all space-y-2.5 ${
                          ref.isActive
                            ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/80"
                            : "bg-slate-100/50 dark:bg-slate-900/60 border-slate-200/60 dark:border-slate-800 opacity-65"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono">
                              {ref.code}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${getTierBadgeStyle(
                                ref.evidenceTier
                              )}`}
                            >
                              {ref.evidenceTier}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {ref.jurisdiction} · {ref.year ?? "n.d."}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              COI: {ref.coiRisk}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(ref)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-400 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === ref.id}
                              onClick={() =>
                                handleToggleActive("reference", ref.id, ref.isActive)
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                                ref.isActive
                                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-rose-50 hover:text-rose-700"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                              }`}
                            >
                              {ref.isActive ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  Aktif
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3" />
                                  Nonaktif
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                            {ref.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                            {ref.authors} — <em>{ref.journalName}</em>
                          </p>
                        </div>

                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {ref.clinicalTakeaway}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-1">
                            {ref.pillars.map((p) => (
                              <span
                                key={p}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                          {ref.doiOrUrl && /^https?:\/\//i.test(ref.doiOrUrl) && (
                            <a
                              href={ref.doiOrUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                            >
                              Tautan Resmi
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))
                  ))}

                {/* TAB 2: RULES */}
                {activeTab === "rules" &&
                  (rules.length === 0 ? (
                    <p className="text-center py-14 text-xs font-semibold text-slate-400">
                      Tidak ada aturan klinis yang cocok.
                    </p>
                  ) : (
                    rules.map((rule) => (
                      <div
                        key={rule.id}
                        className={`p-4 rounded-2xl border transition-all space-y-2.5 ${
                          rule.isActive
                            ? "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/80"
                            : "bg-slate-100/50 dark:bg-slate-900/60 border-slate-200/60 dark:border-slate-800 opacity-65"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-mono">
                              {rule.ruleId}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${getTierBadgeStyle(
                                rule.enforcementTier
                              )}`}
                            >
                              {rule.enforcementTier}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {rule.ruleType}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              {rule.productScope.join(", ")}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={togglingId === rule.id}
                            onClick={() =>
                              handleToggleActive("rule", rule.id, rule.isActive)
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                              rule.isActive
                                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-rose-50 hover:text-rose-700"
                                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                            }`}
                          >
                            {rule.isActive ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Aktif
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3 h-3" />
                                Nonaktif
                              </>
                            )}
                          </button>
                        </div>

                        <div className="space-y-1">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                            Target: {rule.target}
                          </p>
                          {rule.threshold && (
                            <p className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                              Ambang Batas: {rule.threshold}
                            </p>
                          )}
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {rule.condition}
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/50 text-[11px] text-indigo-900 dark:text-indigo-200">
                          <strong>AI Directive:</strong> {rule.aiPromptDirective}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {rule.authoritativeSources.map((src) => (
                            <span
                              key={src}
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60"
                            >
                              <BookOpen className="w-3 h-3" />
                              {src}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  ))}

                {/* TAB 3: CONFLICTS */}
                {activeTab === "conflicts" &&
                  (conflicts.length === 0 ? (
                    <p className="text-center py-14 text-xs font-semibold text-slate-400">
                      Tidak ada log resolusi konflik yang cocok.
                    </p>
                  ) : (
                    conflicts.map((c) => (
                      <div
                        key={c.id}
                        className="p-4 rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-amber-500 text-white font-mono">
                            {c.conflictId}
                          </span>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {c.topic}
                          </h3>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <strong>Keputusan Resolusi:</strong> {c.resolutionDecision}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed italic flex items-start gap-1.5">
                          <MessageSquareText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>Catatan Komunikasi AI: {c.aiCommunicationNote}</span>
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {c.appliedRuleIds.map((rid) => (
                            <span
                              key={rid}
                              className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                            >
                              {rid}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  ))}
              </div>
            )}

            {/* Unified PaginationBar */}
            <PaginationBar
              pagination={{
                page,
                limit: 10,
                totalItems,
                totalPages,
              }}
              itemLabel={itemLabel}
              isFetching={isFetching}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                setIsFetching(true);
              }}
            />
          </div>
        </motion.div>
      </div>

      {/* Create / Edit Modal */}
      <ReferenceFormModal
        isOpen={isModalOpen}
        isEditMode={isEditMode}
        form={refForm}
        isSaving={isSavingForm}
        error={formError}
        onChange={setRefForm}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSaveReference}
      />
    </div>
  );
}
