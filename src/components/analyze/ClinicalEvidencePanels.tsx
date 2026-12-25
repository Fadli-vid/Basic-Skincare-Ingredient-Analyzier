// src/components/analyze/ClinicalEvidencePanels.tsx
"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, ExternalLink, X } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import CollapsibleSection from "./CollapsibleSection";

export interface CitationEntry {
  code: string;
  title: string;
  authors: string;
  year: number | null;
  journalName: string;
  documentType: string;
  jurisdiction: string;
  evidenceTier: string;
  doiOrUrl: string | null;
  clinicalTakeaway: string;
  limitationNote: string;
}

export interface RegulatoryAlert {
  ruleId: string;
  category:
    | "BPOM_BANNED"
    | "BPOM_DRUG_STATUS"
    | "BPOM_RINSE_OFF_VIOLATION"
    | "BPOM_LABEL_REQUIRED"
    | "BPOM_LIMIT_INFO"
    | "AGE_RESTRICTION"
    | "PREGNANCY_LACTATION";
  enforcementTier: "HARD_GATE" | "SAFETY_WARNING" | "CLINICAL_GUIDANCE";
  title: string;
  message: string;
  culprits: string[];
  referenceCodes: string[];
}

export interface DetectedUvFilter {
  matchedName: string;
  canonicalName: string;
  category: "MINERAL" | "CHEMICAL_MODERN" | "CHEMICAL_LEGACY_ABSORBED";
  spectrum: "UVA" | "UVB" | "BROAD";
  bpomMaxLimit: string;
  isEasListA: boolean;
  isInhalationRisk: boolean;
}

export interface UvFilterSummary {
  totalDetected: number;
  profileType:
    | "NONE"
    | "MINERAL_ONLY"
    | "MODERN_CHEMICAL"
    | "LEGACY_CHEMICAL"
    | "HYBRID";
  mineralFilters: DetectedUvFilter[];
  modernChemicalFilters: DetectedUvFilter[];
  legacyChemicalFilters: DetectedUvFilter[];
  hasUvaCoverage: boolean;
  hasUvbCoverage: boolean;
  isBroadSpectrum: boolean;
  hasOxybenzone: boolean;
  easListAFilters: string[];
  inhalationRiskFilters: string[];
}

export interface AllergenSummary {
  fragranceAllergens: string[];
  essentialOilAllergens: string[];
  highRiskPreservatives: string[];
  botanicalAllergens: string[];
  secondaryAllergens: string[];
  parabensDetected: string[];
  parabenFactNote: string | null;
  totalHighSensitizerCount: number;
  hasHighSensitizer: boolean;
}

export interface RedFlagReferral {
  triggered: boolean;
  level: "NONE" | "RECOMMENDED" | "URGENT";
  reasons: string[];
  ruleIds: string[];
  referenceCodes: string[];
}

export interface ActiveProfileSummary {
  skinType: string;
  baseSkinType: string;
  isSensitive: boolean;
  age: number;
  ageZone: string;
  pregnancyStatus: "NONE" | "PREGNANT" | "NURSING" | "BOTH";
  severity: "BIASA" | "SEDANG" | "PARAH";
  hasBarrierCondition: boolean;
  usingPrescriptionAcneMed: boolean;
  allergiesCount: number;
  primaryFocuses: string[];
}

const SHORT_CITATION_LABELS: Record<string, string> = {
  "BPOM-25-2025": "BPOM 25/2025",
  "EU-2023-1545": "EU 2023/1545",
  "EU-1223-2009": "EU 1223/2009",
  "SCCS-NOG-12-2023": "SCCS NoG 2023",
  "UTER-ESSCA-2026": "ESSCA 2026",
  "AAD-2024": "AAD 2024",
  "MATTA-2020": "JAMA 2020",
  "REFSUM-2026": "Refsum 2026",
  "BOZZO-2011": "Bozzo 2011",
  "BATUBARA-2026": "Batubara 2026",
  "HALES-2025": "Pediatrics 2025",
  "IFSI-2017": "IFSI 2017",
  "SCHACHNER-2020": "Schachner 2020",
  "PURNAMAWATI-2017": "Purnamawati 2017",
  "CIR-SLES-2010": "CIR SLES 2010",
  "CIR-APG-2011": "CIR APG 2011",
  "CIR-SLS-ALERT-1983": "CIR SLS",
  "ANANTHAPADMANABHAN-2019": "Ananthapadmanabhan 2019",
  "GOFF-2025-PED-COSM-P1": "Goff 2025",
};

export function formatCitationShortLabel(code: string): string {
  return SHORT_CITATION_LABELS[code] || code;
}

function resolveDoiLink(doiOrUrl: string | null): string | null {
  if (!doiOrUrl) return null;
  const trimmed = doiOrUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^10\.\d{4,9}\//i.test(trimmed)) return `https://doi.org/${trimmed}`;
  return null;
}

export function CitationBadgeList({
  codes,
  citationMap,
  onSelectCitation,
  size = "sm",
}: {
  codes?: string[];
  citationMap: Record<string, CitationEntry>;
  onSelectCitation: (citation: CitationEntry) => void;
  size?: "xs" | "sm";
}) {
  if (!codes || codes.length === 0) return null;
  const uniqueCodes = Array.from(new Set(codes));

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {uniqueCodes.map((code) => {
        const entry = citationMap[code];
        const label = formatCitationShortLabel(code);
        const isClickable = Boolean(entry);
        const sizeCls =
          size === "xs"
            ? "px-2 py-0.5 text-[9px]"
            : "px-2.5 py-0.5 text-[10px]";

        if (!isClickable) {
          return (
            <span
              key={code}
              className={`inline-flex items-center gap-1 rounded-full font-bold bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 ${sizeCls}`}
            >
              <AppIcon name="books" size={size === "xs" ? 11 : 12} />
              <span>{label}</span>
            </span>
          );
        }

        return (
          <button
            key={code}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectCitation(entry);
            }}
            title={`Klik untuk melihat detail rujukan: ${entry.title}`}
            className={`inline-flex items-center gap-1 rounded-full font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 hover:border-indigo-400 transition-all cursor-pointer active:scale-95 ${sizeCls}`}
          >
            <AppIcon name="books" size={size === "xs" ? 11 : 12} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CitationDetailModal({
  citation,
  onClose,
}: {
  citation: CitationEntry | null;
  onClose: () => void;
}) {
  const href = citation ? resolveDoiLink(citation.doiOrUrl) : null;

  const jurisdictionBadge: Record<string, { icon: AppIconName; label: string }> = {
    ID: { icon: "flagID", label: "Indonesia" },
    EU: { icon: "flagEU", label: "Uni Eropa" },
    US: { icon: "flagUS", label: "Amerika Serikat" },
    GLOBAL: { icon: "globe", label: "Global" },
  };
  const jurInfo = citation ? jurisdictionBadge[citation.jurisdiction] : undefined;

  return (
    <AnimatePresence>
      {citation && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white dark:bg-slate-900 max-w-lg w-full rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                    {citation.code}
                  </span>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                      citation.evidenceTier === "PRIMARY"
                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {citation.evidenceTier === "PRIMARY" ? "Bukti Utama" : "Bukti Pendukung"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {jurInfo ? (
                      <>
                        <AppIcon name={jurInfo.icon} size={12} />
                        <span>{jurInfo.label}</span>
                      </>
                    ) : (
                      citation.jurisdiction
                    )}
                  </span>
                </div>
                <h4 className="font-black text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-snug">
                  {citation.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                  Penulis / Otoritas
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {citation.authors}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <span className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                  Publikasi &amp; Tahun
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {citation.journalName} ({citation.year ?? "n.d."})
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
              <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
                Ringkasan Klinis Utama
              </span>
              <p className="text-xs font-medium text-emerald-950 dark:text-emerald-100 leading-relaxed">
                {citation.clinicalTakeaway}
              </p>
            </div>

            {citation.limitationNote && (
              <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
                <span className="block text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                  Catatan Keterbatasan Bukti
                </span>
                <p className="text-xs font-medium text-amber-950 dark:text-amber-100 leading-relaxed">
                  {citation.limitationNote}
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs text-center transition-colors flex items-center justify-center gap-1.5"
                >
                  <AppIcon name="link" size={14} /> Buka Tautan Resmi / DOI <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors"
              >
                Tutup
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

const ALERT_CATEGORY_STYLE: Record<
  RegulatoryAlert["category"],
  { badge: string; box: string; icon: AppIconName; label: string }
> = {
  BPOM_BANNED: {
    badge: "bg-rose-600 text-white",
    box: "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70",
    icon: "prohibited",
    label: "Terlarang BPOM",
  },
  BPOM_DRUG_STATUS: {
    badge: "bg-indigo-600 text-white",
    box: "bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/70",
    icon: "pill",
    label: "Status Obat RI (Non-Kosmetik)",
  },
  BPOM_RINSE_OFF_VIOLATION: {
    badge: "bg-rose-600 text-white",
    box: "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70",
    icon: "shower",
    label: "Khusus Bilas",
  },
  BPOM_LABEL_REQUIRED: {
    badge: "bg-amber-600 text-white",
    box: "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70",
    icon: "label",
    label: "Peringatan Label Wajib",
  },
  BPOM_LIMIT_INFO: {
    badge: "bg-teal-600 text-white",
    box: "bg-teal-50/80 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800/70",
    icon: "ruler",
    label: "Batas Kadar BPOM",
  },
  AGE_RESTRICTION: {
    badge: "bg-orange-600 text-white",
    box: "bg-orange-50/80 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800/70",
    icon: "baby",
    label: "Batasan Usia",
  },
  PREGNANCY_LACTATION: {
    badge: "bg-pink-600 text-white",
    box: "bg-pink-50/80 dark:bg-pink-950/30 border-pink-200 dark:border-pink-800/70",
    icon: "pregnant",
    label: "Hamil / Menyusui",
  },
};

const UV_PROFILE_LABELS: Record<UvFilterSummary["profileType"], string> = {
  NONE: "Tidak Ada Filter UV",
  MINERAL_ONLY: "Mineral / Fisik Murni (Paling Lembut)",
  MODERN_CHEMICAL: "Kimia Generasi Baru (Photostable)",
  LEGACY_CHEMICAL: "Kimia Generasi Lama",
  HYBRID: "Hybrid (Mineral + Kimia)",
};

export function isCriticalRegulatoryAlert(alert: RegulatoryAlert): boolean {
  return (
    alert.enforcementTier === "HARD_GATE" ||
    alert.category === "BPOM_BANNED" ||
    alert.category === "BPOM_DRUG_STATUS" ||
    alert.category === "BPOM_RINSE_OFF_VIOLATION"
  );
}

function CriticalAlertCard({
  alert,
  citationMap,
  onSelectCitation,
}: {
  alert: RegulatoryAlert;
  citationMap: Record<string, CitationEntry>;
  onSelectCitation: (citation: CitationEntry) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const st = ALERT_CATEGORY_STYLE[alert.category];
  const isLong = alert.message.length > 130;

  return (
    <div className={`p-3 sm:p-3.5 rounded-xl border ${st.box} space-y-2`}>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <AppIcon name={st.icon} size={16} />
        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${st.badge}`}>
          {st.label}
        </span>
        <span className="text-xs font-black text-slate-900 dark:text-slate-100 leading-snug">
          {alert.title}
        </span>
      </div>
      <div>
        <p
          className={`text-[11px] sm:text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed ${
            isLong && !expanded ? "line-clamp-3 sm:line-clamp-none" : ""
          }`}
        >
          {alert.message}
        </p>
        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="sm:hidden mt-1 text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1"
          >
            <span>{expanded ? "Ringkas" : "Baca lengkap"}</span>
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        )}
      </div>
      {alert.culprits.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {alert.culprits.map((c, cIdx) => (
            <span
              key={cIdx}
              className="text-[10px] font-bold capitalize px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            >
              {c}
            </span>
          ))}
        </div>
      )}
      <CitationBadgeList
        codes={alert.referenceCodes}
        citationMap={citationMap}
        onSelectCitation={onSelectCitation}
        size="xs"
      />
    </div>
  );
}

/**
 * P0 — Banner Kritis Medis (SpKK Red-Flag) & Larangan/Status Obat BPOM (HARD_GATE).
 * Selalu tampil terbuka di posisi paling atas demi keselamatan pengguna.
 */
export function CriticalClinicalBanner({
  citations = [],
  regulatoryAlerts = [],
  redFlagReferral,
  onSelectCitation,
}: {
  citations?: CitationEntry[];
  regulatoryAlerts?: RegulatoryAlert[];
  redFlagReferral?: RedFlagReferral;
  onSelectCitation?: (citation: CitationEntry) => void;
}) {
  const [internalCitation, setInternalCitation] = useState<CitationEntry | null>(null);

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of citations) map[c.code] = c;
    return map;
  }, [citations]);

  const handleSelectCitation = (c: CitationEntry) => {
    if (onSelectCitation) onSelectCitation(c);
    else setInternalCitation(c);
  };

  const showRedFlag = Boolean(redFlagReferral?.triggered && redFlagReferral.reasons.length > 0);
  const criticalAlerts = useMemo(
    () => regulatoryAlerts.filter(isCriticalRegulatoryAlert),
    [regulatoryAlerts]
  );

  if (!showRedFlag && criticalAlerts.length === 0) return null;

  return (
    <div className="space-y-3.5">
      {!onSelectCitation && (
        <CitationDetailModal
          citation={internalCitation}
          onClose={() => setInternalCitation(null)}
        />
      )}

      {/* 1. KOTAK RUJUKAN MEDIS SpKK (RED-FLAG) */}
      {showRedFlag && redFlagReferral && (
        <div
          className={`p-3 sm:p-5 rounded-2xl border-2 shadow-sm ${
            redFlagReferral.level === "URGENT"
              ? "bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-700"
              : "bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700"
          }`}
        >
          <div className="flex items-start gap-3">
            <AppIcon name="stethoscope" size={26} className="mt-0.5" />
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className={`text-sm font-black ${
                    redFlagReferral.level === "URGENT"
                      ? "text-rose-800 dark:text-rose-200"
                      : "text-amber-800 dark:text-amber-200"
                  }`}
                >
                  Rekomendasi Evaluasi Dokter Spesialis Kulit (SpKK)
                </h3>
                <span
                  className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                    redFlagReferral.level === "URGENT"
                      ? "bg-rose-600 text-white"
                      : "bg-amber-500 text-white"
                  }`}
                >
                  {redFlagReferral.level === "URGENT" ? "Prioritas Tinggi" : "Disarankan"}
                </span>
              </div>
              <ul className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed list-disc pl-4">
                {redFlagReferral.reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
              <CitationBadgeList
                codes={redFlagReferral.referenceCodes}
                citationMap={citationMap}
                onSelectCitation={handleSelectCitation}
                size="xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. PERINGATAN KRITIS REGULASI BPOM RI (HARD_GATE) */}
      {criticalAlerts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 p-3 sm:p-5 rounded-2xl shadow-sm border-2 border-rose-200 dark:border-rose-800/70 space-y-2.5 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 dark:border-rose-900/50 pb-2">
            <h3 className="text-[13px] sm:text-sm font-black text-rose-800 dark:text-rose-200 flex items-center gap-1.5 sm:gap-2">
              <AppIcon name="flagID" size={16} /> Peringatan Kritis Regulasi BPOM RI
            </h3>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              {criticalAlerts.length} Wajib Diperhatikan
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
            {criticalAlerts.map((alert, idx) => (
              <CriticalAlertCard
                key={`${alert.ruleId}-${idx}`}
                alert={alert}
                citationMap={citationMap}
                onSelectCitation={handleSelectCitation}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * P2b — Insight Klinis & Regulasi Pendukung (Filter UV, Alergen/Paraben, & Catatan BPOM Non-Kritis).
 * Menggunakan CollapsibleSection dengan ringkasan badge di header.
 */
export function ClinicalInsightsGrid({
  citations = [],
  regulatoryAlerts = [],
  uvFilterSummary,
  allergenSummary,
  onSelectCitation,
  isOpen,
  onToggle,
}: {
  citations?: CitationEntry[];
  regulatoryAlerts?: RegulatoryAlert[];
  uvFilterSummary?: UvFilterSummary;
  allergenSummary?: AllergenSummary;
  onSelectCitation?: (citation: CitationEntry) => void;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const [internalCitation, setInternalCitation] = useState<CitationEntry | null>(null);

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of citations) map[c.code] = c;
    return map;
  }, [citations]);

  const handleSelectCitation = (c: CitationEntry) => {
    if (onSelectCitation) onSelectCitation(c);
    else setInternalCitation(c);
  };

  const nonCriticalAlerts = useMemo(
    () => regulatoryAlerts.filter((a) => !isCriticalRegulatoryAlert(a)),
    [regulatoryAlerts]
  );
  const showUvCard = Boolean(uvFilterSummary && uvFilterSummary.totalDetected > 0);
  const showAllergenCard = Boolean(
    allergenSummary &&
      (allergenSummary.hasHighSensitizer ||
        allergenSummary.parabenFactNote ||
        allergenSummary.secondaryAllergens.length > 0)
  );

  if (!showUvCard && !showAllergenCard && nonCriticalAlerts.length === 0) {
    return null;
  }

  return (
    <>
      {!onSelectCitation && (
        <CitationDetailModal
          citation={internalCitation}
          onClose={() => setInternalCitation(null)}
        />
      )}

      <CollapsibleSection
        id="section-clinical-insights"
        title="Insight Klinis & Regulasi Pendukung"
        subtitle="Profil filter UV, deteksi alergen kontak EU 2023/1545, fakta pengawet, & catatan batas kadar BPOM"
        icon={<AppIcon name="testTube" size={20} />}
        isOpen={isOpen}
        onToggle={onToggle}
        tone="neutral"
        badges={
          <>
            {showUvCard && uvFilterSummary && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                <AppIcon name="sun" size={12} /> {uvFilterSummary.totalDetected} Filter UV
                {uvFilterSummary.isBroadSpectrum ? " (Broad-Spectrum)" : ""}
              </span>
            )}
            {showAllergenCard && allergenSummary && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                  allergenSummary.hasHighSensitizer
                    ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                    : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                }`}
              >
                {allergenSummary.hasHighSensitizer ? (
                  <>
                    <AppIcon name="warning" size={12} />
                    <span>{allergenSummary.totalHighSensitizerCount} Sensitiser Terdeteksi</span>
                  </>
                ) : (
                  <>
                    <AppIcon name="check" size={12} />
                    <span>Minim Sensitiser Tinggi</span>
                  </>
                )}
              </span>
            )}
            {nonCriticalAlerts.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                <AppIcon name="flagID" size={12} /> {nonCriticalAlerts.length} Catatan Regulasi
              </span>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {/* GRID KARTU FILTER UV & ALERGEN KONTAK */}
          {(showUvCard || showAllergenCard) && (
            <div
              className={`grid grid-cols-1 ${
                showUvCard && showAllergenCard ? "lg:grid-cols-2" : ""
              } gap-4`}
            >
              {/* KARTU PROFIL FILTER UV */}
              {showUvCard && uvFilterSummary && (
                <div className="bg-slate-50/70 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/70 pb-2.5">
                    <h4 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <AppIcon name="sun" size={16} /> Profil Filter UV ({uvFilterSummary.totalDetected})
                    </h4>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        uvFilterSummary.isBroadSpectrum
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {uvFilterSummary.isBroadSpectrum ? "Broad-Spectrum (UVA+UVB)" : "Spektrum Parsial"}
                    </span>
                  </div>

                  <p className="text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50/80 dark:bg-teal-950/30 px-3 py-2 rounded-xl border border-teal-100 dark:border-teal-800/50">
                    Kategori: {UV_PROFILE_LABELS[uvFilterSummary.profileType]}
                  </p>

                  <div className="space-y-2 text-xs">
                    {uvFilterSummary.mineralFilters.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block mb-1">
                          Mineral / Anorganik
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {uvFilterSummary.mineralFilters.map((f) => (
                            <span
                              key={f.canonicalName}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800"
                            >
                              {f.canonicalName} ({f.spectrum})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {uvFilterSummary.modernChemicalFilters.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400 block mb-1">
                          Kimia Modern (Photostable)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {uvFilterSummary.modernChemicalFilters.map((f) => (
                            <span
                              key={f.canonicalName}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800"
                            >
                              {f.canonicalName} ({f.spectrum})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {uvFilterSummary.legacyChemicalFilters.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block mb-1">
                          Kimia Generasi Lama
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {uvFilterSummary.legacyChemicalFilters.map((f) => (
                            <span
                              key={f.canonicalName}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800"
                            >
                              {f.canonicalName} ({f.spectrum})
                              {f.isEasListA ? " • List A EAS" : ""}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <CitationBadgeList
                    codes={["BPOM-25-2025", "MATTA-2020", "SCCS-NOG-12-2023"].filter(
                      (c) => Boolean(citationMap[c])
                    )}
                    citationMap={citationMap}
                    onSelectCitation={handleSelectCitation}
                    size="xs"
                  />
                </div>
              )}

              {/* KARTU ALERGEN KONTAK & FAKTA PENGAWET */}
              {showAllergenCard && allergenSummary && (
                <div className="bg-slate-50/70 dark:bg-slate-800/40 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/70 pb-2.5">
                    <h4 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <AppIcon name="testTube" size={16} /> Alergen Kontak &amp; Fakta Pengawet
                    </h4>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        allergenSummary.hasHighSensitizer
                          ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {allergenSummary.hasHighSensitizer
                        ? `${allergenSummary.totalHighSensitizerCount} Sensitiser Terdeteksi`
                        : "Minim Sensitiser Tinggi"}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {allergenSummary.fragranceAllergens.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block mb-1">
                          Alergen Pewangi (EU 2023/1545)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allergenSummary.fragranceAllergens.map((a) => (
                            <span
                              key={a}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold capitalize bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {allergenSummary.essentialOilAllergens.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-orange-600 dark:text-orange-400 block mb-1">
                          Minyak Esensial Alergenik
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allergenSummary.essentialOilAllergens.map((a) => (
                            <span
                              key={a}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold capitalize bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-800"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {allergenSummary.highRiskPreservatives.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400 block mb-1">
                          Pengawet Risiko Sensitisasi Tinggi
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allergenSummary.highRiskPreservatives.map((a) => (
                            <span
                              key={a}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold capitalize bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {allergenSummary.botanicalAllergens.length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block mb-1">
                          Alergen Botani / Propolis
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allergenSummary.botanicalAllergens.map((a) => (
                            <span
                              key={a}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold capitalize bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {allergenSummary.parabenFactNote && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-[11px] font-medium leading-relaxed flex items-start gap-2">
                        <AppIcon name="check" size={14} className="mt-0.5" />
                        <span>{allergenSummary.parabenFactNote}</span>
                      </div>
                    )}
                  </div>

                  <CitationBadgeList
                    codes={["EU-2023-1545", "UTER-ESSCA-2026"].filter((c) =>
                      Boolean(citationMap[c])
                    )}
                    citationMap={citationMap}
                    onSelectCitation={handleSelectCitation}
                    size="xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* CATATAN REGULASI BPOM NON-KRITIS (LIMIT INFO / LABEL / USIA / LAKTASI) */}
          {nonCriticalAlerts.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <AppIcon name="flagID" size={14} /> Catatan Batas Kadar, Label, &amp; Regulasi BPOM RI
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {nonCriticalAlerts.map((alert, idx) => {
                  const st = ALERT_CATEGORY_STYLE[alert.category];
                  return (
                    <div
                      key={`${alert.ruleId}-${idx}`}
                      className={`p-3.5 rounded-xl border ${st.box} space-y-2`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <AppIcon name={st.icon} size={16} />
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${st.badge}`}>
                          {st.label}
                        </span>
                        <span className="text-xs font-black text-slate-900 dark:text-slate-100">
                          {alert.title}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                        {alert.message}
                      </p>
                      {alert.culprits.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {alert.culprits.map((c, cIdx) => (
                            <span
                              key={cIdx}
                              className="text-[10px] font-bold capitalize px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                      <CitationBadgeList
                        codes={alert.referenceCodes}
                        citationMap={citationMap}
                        onSelectCitation={handleSelectCitation}
                        size="xs"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </CollapsibleSection>
    </>
  );
}

/**
 * P6 — Rujukan Ilmiah DOI & Catatan Transparansi Label INCI (Collapsible).
 */
export function CitationTransparencyPanel({
  citations = [],
  onSelectCitation,
  isOpen,
  onToggle,
}: {
  citations?: CitationEntry[];
  onSelectCitation?: (citation: CitationEntry) => void;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const [internalCitation, setInternalCitation] = useState<CitationEntry | null>(null);

  const citationMap = useMemo(() => {
    const map: Record<string, CitationEntry> = {};
    for (const c of citations) map[c.code] = c;
    return map;
  }, [citations]);

  const handleSelectCitation = (c: CitationEntry) => {
    if (onSelectCitation) onSelectCitation(c);
    else setInternalCitation(c);
  };

  if (citations.length === 0) return null;

  return (
    <>
      {!onSelectCitation && (
        <CitationDetailModal
          citation={internalCitation}
          onClose={() => setInternalCitation(null)}
        />
      )}

      <CollapsibleSection
        id="section-citations"
        title="Rujukan Ilmiah & Transparansi Label INCI"
        subtitle="Klik lencana jurnal atau regulasi untuk membaca ringkasan klinis & tautan DOI resmi"
        icon={<AppIcon name="books" size={20} />}
        isOpen={isOpen}
        onToggle={onToggle}
        tone="slate"
        badges={
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            {citations.length} Sumber Terverifikasi (BPOM / Jurnal)
          </span>
        }
      >
        <div className="space-y-3">
          <CitationBadgeList
            codes={citations.map((c) => c.code)}
            citationMap={citationMap}
            onSelectCitation={handleSelectCitation}
            size="sm"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 leading-relaxed">
            <AppIcon name="info" size={14} className="mr-1 align-text-bottom" />
            <strong>Transparansi Label INCI:</strong> Evaluasi berbasis daftar INCI tidak mencantumkan persentase konsentrasi pasti maupun pH akhir produk jadi, dan masa transisi deklarasi penuh 80+ alergen pewangi (EU 2023/1545) berlangsung hingga 2028.
          </p>
        </div>
      </CollapsibleSection>
    </>
  );
}

export function ClinicalEvidencePanels({
  citations = [],
  regulatoryAlerts = [],
  uvFilterSummary,
  allergenSummary,
  redFlagReferral,
  onSelectCitation,
}: {
  citations?: CitationEntry[];
  regulatoryAlerts?: RegulatoryAlert[];
  uvFilterSummary?: UvFilterSummary;
  allergenSummary?: AllergenSummary;
  redFlagReferral?: RedFlagReferral;
  onSelectCitation?: (citation: CitationEntry) => void;
}) {
  const [insightsOpen, setInsightsOpen] = useState(true);
  const [citationsOpen, setCitationsOpen] = useState(true);

  return (
    <div className="space-y-4">
      <CriticalClinicalBanner
        citations={citations}
        regulatoryAlerts={regulatoryAlerts}
        redFlagReferral={redFlagReferral}
        onSelectCitation={onSelectCitation}
      />
      <ClinicalInsightsGrid
        citations={citations}
        regulatoryAlerts={regulatoryAlerts}
        uvFilterSummary={uvFilterSummary}
        allergenSummary={allergenSummary}
        onSelectCitation={onSelectCitation}
        isOpen={insightsOpen}
        onToggle={() => setInsightsOpen((v) => !v)}
      />
      <CitationTransparencyPanel
        citations={citations}
        onSelectCitation={onSelectCitation}
        isOpen={citationsOpen}
        onToggle={() => setCitationsOpen((v) => !v)}
      />
    </div>
  );
}
