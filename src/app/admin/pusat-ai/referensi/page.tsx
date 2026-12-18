// src/app/admin/pusat-ai/referensi/page.tsx
"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";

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

const EMPTY_REF_FORM = {
  id: "",
  code: "",
  documentType: "CLINICAL_GUIDELINE",
  jurisdiction: "GLOBAL",
  evidenceTier: "PRIMARY",
  maxAllowedEnforcementTier: "CLINICAL_GUIDANCE",
  coiRisk: "LOW",
  title: "",
  authors: "",
  year: "",
  journalName: "",
  indexing: "Scopus Q1 / PubMed",
  doiOrUrl: "",
  clinicalTakeaway: "",
  aiPromptSnippet: "",
  limitationNote: "",
  pillars: ["P2_SENSITIVE_BARRIER"] as string[],
};

export default function AdminClinicalReferencesPage() {
  const router = useRouter();
  const [adminName, setAdminName] = useState("");
  const [adminRole, setAdminRole] = useState("");
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState("");
  const [authChecked, setAuthChecked] = useState(false);

  // Tab, Search (0.5s debounce), Filters, Pagination (max 10/page)
  const [activeTab, setActiveTab] = useState<ActiveTab>("references");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pillarFilter, setPillarFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [isFetching, setIsFetching] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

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

  // Modal Tambah / Edit Referensi
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [refForm, setRefForm] = useState(EMPTY_REF_FORM);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState("");

  // Cek otorisasi admin
  useEffect(() => {
    let cancelled = false;
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      router.push("/admin/login");
      return;
    }
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const profile = JSON.parse(profileString);
        setAdminName(profile.username || "Admin");
        setAdminRole(profile.role || "STAFF");
        const isAllowed =
          profile.role === "SUPERADMIN" || profile.role === "ADMIN";
        if (!isAllowed) {
          setAccessDeniedMessage(
            "Anda tidak memiliki wewenang untuk mengelola Referensi Klinis."
          );
        } else {
          setIsAuthorized(true);
        }
      } catch {
        sessionStorage.clear();
        router.push("/admin/login");
      } finally {
        setAuthChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Debounce pencarian 0.5 detik
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    if (!isAuthorized) return;
    setIsFetching(true);
    try {
      const params = new URLSearchParams({
        tab: activeTab,
        page: String(page),
        limit: "10",
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (pillarFilter) params.set("pillar", pillarFilter);
      if (tierFilter) params.set("tier", tierFilter);

      const res = await fetch(`/api/admin/clinical-references?${params.toString()}`);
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
    } catch (err) {
      console.error("Failed loading clinical references:", err);
    } finally {
      setIsFetching(false);
    }
  }, [isAuthorized, activeTab, page, debouncedSearch, pillarFilter, tierFilter]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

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
        await loadData();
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
      const payload = isEditMode
        ? { entity: "reference", ...refForm }
        : refForm;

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
      await loadData();
    } catch {
      setFormError("Terjadi kesalahan jaringan.");
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  if (accessDeniedMessage) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <AccessDeniedModal
          isOpen={true}
          message={accessDeniedMessage}
          onClose={() => router.push("/admin/login")}
        />
      </div>
    );
  }

  if (!authChecked || !isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-emerald-600 rounded-full animate-spin" />
      </div>
    );
  }

  const tierBadgeStyle = (tier: string) => {
    if (tier === "HARD_GATE")
      return "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
    if (tier === "SAFETY_WARNING")
      return "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800";
    if (tier === "PRIMARY")
      return "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    return "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800";
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 relative overflow-hidden p-4 md:p-8 lg:p-12">
      <div className="max-w-6xl mx-auto space-y-6 relative z-10">
        <AdminHeader
          adminName={adminName}
          adminRole={adminRole}
          onLogout={handleLogout}
          title="Referensi & Aturan Klinis"
          subtitle="Kelola 30 sumber jurnal/regulasi, 61 aturan ter-resolusi, dan 15 log resolusi konflik untuk Sistem Cepat & AI Hybrid."
        />

        {/* Breadcrumb + Tombol Tambah Referensi */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <Link
              href="/admin/pusat-ai"
              className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
            >
              ← Pusat AI
            </Link>
            <span className="text-slate-400">/</span>
            <span className="text-slate-600 dark:text-slate-300 font-bold">
              📚 Referensi &amp; Aturan Klinis
            </span>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
          >
            <span>+</span> Tambah Referensi Jurnal
          </button>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Sumber Jurnal &amp; Regulasi
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {stats.activeReferences}
              </span>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                / {stats.totalReferences} Aktif
              </span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Aturan Klinis Ter-Resolusi
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                {stats.activeRules}
              </span>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                / {stats.totalRules} Aktif
              </span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Log Resolusi Konflik
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-amber-600 dark:text-amber-400">
                {stats.totalConflicts}
              </span>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                Audit Trail Tercatat
              </span>
            </div>
          </div>
        </div>

        {/* Main Container */}
        <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-5">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            {(
              [
                { id: "references", label: "📚 Sumber Jurnal", count: stats.totalReferences },
                { id: "rules", label: "⚖️ Aturan Ter-Resolusi", count: stats.totalRules },
                { id: "conflicts", label: "🧩 Log Konflik", count: stats.totalConflicts },
              ] as { id: ActiveTab; label: string; count: number }[]
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setTierFilter("");
                    setPage(1);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
                    active
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      active
                        ? "bg-white/20"
                        : "bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search (0.5s debounce) + Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
            />

            <select
              value={pillarFilter}
              onChange={(e) => {
                setPillarFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              {PILLAR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {activeTab !== "conflicts" ? (
              <select
                value={tierFilter}
                onChange={(e) => {
                  setTierFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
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
              <div className="flex items-center text-xs font-semibold text-slate-500 dark:text-slate-400 px-2">
                Menampilkan {totalItems} log resolusi konflik
              </div>
            )}
          </div>

          {/* Content List */}
          {isFetching ? (
            <div className="py-16 flex justify-center">
              <div className="w-8 h-8 border-4 border-slate-200 dark:border-slate-700 border-t-emerald-600 rounded-full animate-spin" />
            </div>
          ) : (
            <div className="space-y-3">
              {/* TAB 1: REFERENCES */}
              {activeTab === "references" &&
                (references.length === 0 ? (
                  <p className="text-center py-12 text-xs font-semibold text-slate-400">
                    Tidak ada referensi yang cocok dengan pencarian.
                  </p>
                ) : (
                  references.map((ref) => (
                    <div
                      key={ref.id}
                      className={`p-4 rounded-xl border transition-all space-y-2 ${
                        ref.isActive
                          ? "bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                          : "bg-slate-100/60 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 opacity-65"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            {ref.code}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${tierBadgeStyle(
                              ref.evidenceTier
                            )}`}
                          >
                            {ref.evidenceTier}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {ref.jurisdiction} • {ref.year ?? "n.d."}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            COI: {ref.coiRisk}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(ref)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === ref.id}
                            onClick={() =>
                              handleToggleActive("reference", ref.id, ref.isActive)
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                              ref.isActive
                                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-rose-50 hover:text-rose-700"
                                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                            }`}
                          >
                            {ref.isActive ? "Aktif" : "Nonaktif"}
                          </button>
                        </div>
                      </div>

                      <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 leading-snug">
                        {ref.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                        {ref.authors} — <em>{ref.journalName}</em>
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {ref.clinicalTakeaway}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap gap-1">
                          {ref.pillars.map((p) => (
                            <span
                              key={p}
                              className="text-[9px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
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
                            className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            🔗 Tautan Resmi ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                ))}

              {/* TAB 2: RULES */}
              {activeTab === "rules" &&
                (rules.length === 0 ? (
                  <p className="text-center py-12 text-xs font-semibold text-slate-400">
                    Tidak ada aturan klinis yang cocok.
                  </p>
                ) : (
                  rules.map((rule) => (
                    <div
                      key={rule.id}
                      className={`p-4 rounded-xl border transition-all space-y-2 ${
                        rule.isActive
                          ? "bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                          : "bg-slate-100/60 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 opacity-65"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black px-2 py-0.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900">
                            {rule.ruleId}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${tierBadgeStyle(
                              rule.enforcementTier
                            )}`}
                          >
                            {rule.enforcementTier}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {rule.ruleType}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            {rule.productScope.join(", ")}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={togglingId === rule.id}
                          onClick={() =>
                            handleToggleActive("rule", rule.id, rule.isActive)
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            rule.isActive
                              ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-rose-50 hover:text-rose-700"
                              : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                          }`}
                        >
                          {rule.isActive ? "Aktif" : "Nonaktif"}
                        </button>
                      </div>

                      <p className="text-xs font-black text-slate-900 dark:text-slate-100">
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
                      <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-[11px] text-indigo-900 dark:text-indigo-200">
                        <strong>AI Directive:</strong> {rule.aiPromptDirective}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {rule.authoritativeSources.map((src) => (
                          <span
                            key={src}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100/70 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                          >
                            📚 {src}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                ))}

              {/* TAB 3: CONFLICTS */}
              {activeTab === "conflicts" &&
                (conflicts.length === 0 ? (
                  <p className="text-center py-12 text-xs font-semibold text-slate-400">
                    Tidak ada log resolusi konflik yang cocok.
                  </p>
                ) : (
                  conflicts.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/20 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black px-2 py-0.5 rounded-md bg-amber-500 text-white">
                          {c.conflictId}
                        </span>
                        <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                          {c.topic}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <strong>Keputusan Resolusi:</strong> {c.resolutionDecision}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed italic">
                        💬 Catatan Komunikasi AI: {c.aiCommunicationNote}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {c.appliedRuleIds.map((rid) => (
                          <span
                            key={rid}
                            className="text-[10px] font-black px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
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

          {/* Pagination (maks 10/halaman) */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-semibold">
                Halaman {page} dari {totalPages} ({totalItems} total data)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Tambah / Edit Referensi */}
      <AnimatePresence>
        {isModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveReference}
              className="bg-white dark:bg-slate-900 max-w-xl w-full rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-black text-slate-900 dark:text-slate-100">
                  {isEditMode ? `Edit Referensi (${refForm.code})` : "Tambah Referensi Jurnal / Regulasi"}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold"
                >
                  ✕
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Kode Unik *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEditMode}
                    value={refForm.code}
                    onChange={(e) => setRefForm({ ...refForm, code: e.target.value })}
                    placeholder="MISAL: AAD-2026"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Tahun
                  </label>
                  <input
                    type="number"
                    value={refForm.year}
                    onChange={(e) => setRefForm({ ...refForm, year: e.target.value })}
                    placeholder="2026"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Tier Bukti
                  </label>
                  <select
                    value={refForm.evidenceTier}
                    onChange={(e) => setRefForm({ ...refForm, evidenceTier: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="PRIMARY">PRIMARY</option>
                    <option value="SUPPORTING">SUPPORTING</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Yurisdiksi
                  </label>
                  <select
                    value={refForm.jurisdiction}
                    onChange={(e) => setRefForm({ ...refForm, jurisdiction: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="ID">ID (Indonesia)</option>
                    <option value="EU">EU (Uni Eropa)</option>
                    <option value="US">US (Amerika Serikat)</option>
                    <option value="GLOBAL">GLOBAL</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Judul Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={refForm.title}
                    onChange={(e) => setRefForm({ ...refForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Penulis / Otoritas *
                    </label>
                    <input
                      type="text"
                      required
                      value={refForm.authors}
                      onChange={(e) => setRefForm({ ...refForm, authors: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Nama Jurnal / Regulasi *
                    </label>
                    <input
                      type="text"
                      required
                      value={refForm.journalName}
                      onChange={(e) => setRefForm({ ...refForm, journalName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    DOI atau URL Resmi
                  </label>
                  <input
                    type="text"
                    value={refForm.doiOrUrl}
                    onChange={(e) => setRefForm({ ...refForm, doiOrUrl: e.target.value })}
                    placeholder="https://doi.org/10.xxxx/..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Ringkasan Klinis (Clinical Takeaway) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={refForm.clinicalTakeaway}
                    onChange={(e) => setRefForm({ ...refForm, clinicalTakeaway: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Snippet Ringkas AI (≤35 kata) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={refForm.aiPromptSnippet}
                    onChange={(e) => setRefForm({ ...refForm, aiPromptSnippet: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Catatan Keterbatasan
                  </label>
                  <textarea
                    rows={2}
                    value={refForm.limitationNote}
                    onChange={(e) => setRefForm({ ...refForm, limitationNote: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-50"
                >
                  {isSavingForm ? "Menyimpan..." : "Simpan & Reset Cache"}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
