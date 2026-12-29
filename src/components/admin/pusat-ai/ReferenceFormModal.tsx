// src/components/admin/pusat-ai/ReferenceFormModal.tsx
"use client";

import { motion, AnimatePresence } from "framer-motion";
import { X, Save, Loader2, AlertCircle } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";

export interface ReferenceFormState {
  id: string;
  code: string;
  documentType: string;
  jurisdiction: string;
  evidenceTier: string;
  maxAllowedEnforcementTier: string;
  coiRisk: string;
  title: string;
  authors: string;
  year: string;
  journalName: string;
  indexing: string;
  doiOrUrl: string;
  clinicalTakeaway: string;
  aiPromptSnippet: string;
  limitationNote: string;
  pillars: string[];
}

export const EMPTY_REF_FORM: ReferenceFormState = {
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
  pillars: ["P2_SENSITIVE_BARRIER"],
};

interface ReferenceFormModalProps {
  isOpen: boolean;
  isEditMode: boolean;
  form: ReferenceFormState;
  isSaving: boolean;
  error: string;
  onChange: (next: ReferenceFormState) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function ReferenceFormModal({
  isOpen,
  isEditMode,
  form,
  isSaving,
  error,
  onChange,
  onClose,
  onSubmit,
}: ReferenceFormModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={onSubmit}
            className="bg-white dark:bg-slate-900 max-w-2xl w-full rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-500 shrink-0" />

            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/70 flex items-center justify-center shrink-0">
                  <AppIcon name="books" size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                    {isEditMode
                      ? `Edit Referensi (${form.code})`
                      : "Tambah Referensi Jurnal / Regulasi"}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Menyimpan perubahan akan otomatis mereset cache bukti klinis.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold border border-rose-200 dark:border-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Kode Unik *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEditMode}
                    value={form.code}
                    onChange={(e) => onChange({ ...form, code: e.target.value })}
                    placeholder="MISAL: AAD-2026"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40 disabled:opacity-50"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Tahun
                  </label>
                  <input
                    type="number"
                    value={form.year}
                    onChange={(e) => onChange({ ...form, year: e.target.value })}
                    placeholder="2026"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Tier Bukti
                  </label>
                  <select
                    value={form.evidenceTier}
                    onChange={(e) => onChange({ ...form, evidenceTier: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  >
                    <option value="PRIMARY">PRIMARY</option>
                    <option value="SUPPORTING">SUPPORTING</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Yurisdiksi
                  </label>
                  <select
                    value={form.jurisdiction}
                    onChange={(e) => onChange({ ...form, jurisdiction: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  >
                    <option value="ID">ID (Indonesia)</option>
                    <option value="EU">EU (Uni Eropa)</option>
                    <option value="US">US (Amerika Serikat)</option>
                    <option value="GLOBAL">GLOBAL</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  Judul Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => onChange({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Penulis / Otoritas *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.authors}
                    onChange={(e) => onChange({ ...form, authors: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-600 dark:text-slate-300">
                    Nama Jurnal / Regulasi *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.journalName}
                    onChange={(e) => onChange({ ...form, journalName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  DOI atau URL Resmi
                </label>
                <input
                  type="text"
                  value={form.doiOrUrl}
                  onChange={(e) => onChange({ ...form, doiOrUrl: e.target.value })}
                  placeholder="https://doi.org/10.xxxx/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  Ringkasan Klinis (Clinical Takeaway) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.clinicalTakeaway}
                  onChange={(e) => onChange({ ...form, clinicalTakeaway: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  Snippet Ringkas AI (≤35 kata) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.aiPromptSnippet}
                  onChange={(e) => onChange({ ...form, aiPromptSnippet: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  Catatan Keterbatasan
                </label>
                <textarea
                  rows={2}
                  value={form.limitationNote}
                  onChange={(e) => onChange({ ...form, limitationNote: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white font-bold text-xs disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Simpan &amp; Reset Cache
                  </>
                )}
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
