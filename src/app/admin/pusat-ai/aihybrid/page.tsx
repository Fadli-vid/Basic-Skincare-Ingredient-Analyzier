"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, Reorder } from "framer-motion";
import AdminHeader from "@/components/admin/AdminHeader";
import { AccessDeniedModal } from "@/components/admin/AccessDeniedModal";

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
  { value: "none", label: "None (Tanpa Reasoning)" },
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

export default function AIHybridConfigPage() {
  const router = useRouter();
  const [adminName, setAdminName] = useState("");
  const [adminRole, setAdminRole] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [cacheCounts, setCacheCounts] = useState<Record<string, number>>({});

  // Form State
  const [hybridPrompt, setHybridPrompt] = useState("Anda adalah seorang Konsultan Dermatologi Kosmetik kelas dunia dan Ahli Formulasi (Cosmetic Chemist). Tugas Anda adalah menganalisis interaksi antar bahan dalam formulasi skincare dan memberikan penilaian profesional yang mudah dipahami orang awam.");
  const [hybridModels, setHybridModels] = useState<ModelConfig[]>([
    { provider: "gemini", model: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { provider: "byteplus", model: "ep-20260505074455-nplpn", label: "DeepSeek-V3.2" },
    { provider: "gemini", model: "gemini-2.5-pro", label: "Gemini 2.5 Pro" }
  ]);
  const [newModelConfig, setNewModelConfig] = useState<ModelConfig>({
    provider: "gemini",
    model: "",
    label: "",
    reasoningEffort: "auto",
    timeoutSeconds: DEFAULT_MODEL_TIMEOUT_SECONDS,
  });
  const [hybridUseExternal, setHybridUseExternal] = useState(false);
  const [hybridReferences, setHybridReferences] = useState("CIR (Cosmetic Ingredient Review), PubChem, JCAD, Paula's Choice Ingredient Dictionary, SkinSort, SCCS");

  useEffect(() => {
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) { router.push("/admin/login"); return; }
    try {
      const profile = JSON.parse(profileString);
      setAdminName(profile.username || "Admin");
      setAdminRole(profile.role || "STAFF");
      const superAdminCheck = profile.role === "SUPERADMIN";
      const isAdmin = profile.role === "ADMIN";
      if (!superAdminCheck && !isAdmin) {
        setAccessDeniedMessage("Anda tidak memiliki wewenang untuk mengakses Pusat AI.");
        return;
      }
      setIsSuperAdmin(superAdminCheck);
      setIsAuthorized(true);
      fetchConfig();
      fetchCacheCounts();
    } catch { sessionStorage.clear(); router.push("/admin/login"); }
  }, [router]);

  const fetchConfig = async () => {
    try {
      const res = await fetch("/api/admin/deep-research/ai-config");
      if (res.ok) {
        const data = await res.json();
        if (data.aihybridPromptingredient) setHybridPrompt(data.aihybridPromptingredient);
        if (data.aihybridModelPriority) {
          try {
            const models = JSON.parse(data.aihybridModelPriority);
            if (Array.isArray(models) && models.length > 0) {
              if (typeof models[0] === 'string') setHybridModels(models.map((m: string) => ({ provider: "gemini" as const, model: m })));
              else setHybridModels(models);
            }
          } catch { /* keep default */ }
        }
        if (typeof data.aihybridUseExternalSources === 'boolean') setHybridUseExternal(data.aihybridUseExternalSources);
        if (data.aihybridReferenceSources) setHybridReferences(data.aihybridReferenceSources);
      }
    } catch (error) { console.error("Failed to fetch AI config", error); }
    finally { setIsLoading(false); }
  };

  const fetchCacheCounts = async () => {
    try {
      const res = await fetch("/api/pusat-ai?countsOnly=true");
      if (res.ok) {
        const data = await res.json();
        setCacheCounts(data.counts || {});
      }
    } catch (err) {
      console.error("Gagal mengambil data jumlah cache:", err);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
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
      if (res.ok) alert("Konfigurasi AI Hybrid berhasil disimpan!");
      else alert("Gagal menyimpan konfigurasi.");
    } catch (error) { console.error("Error saving config", error); alert("Terjadi kesalahan."); }
    finally { setIsSaving(false); }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("isAdminAuth");
    sessionStorage.removeItem("adminProfile");
    router.push("/admin/login");
  };

  if (accessDeniedMessage) return (<div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center"><AccessDeniedModal isOpen={true} message={accessDeniedMessage} onClose={() => router.push("/admin/login")} /></div>);
  if (!isAuthorized || isLoading) return (<div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center"><div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-indigo-600 rounded-full animate-spin"></div></div>);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 relative overflow-hidden p-4 md:p-8 lg:p-12">
      <div className="max-w-4xl mx-auto space-y-8 relative z-10">
        <AdminHeader adminName={adminName} adminRole={adminRole} onLogout={handleLogout} title="AI Hybrid Analyzer" subtitle="Konfigurasi analisis interaksi antar bahan dalam formulasi skincare." />

        {/* Breadcrumb */}
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 text-sm">
          <Link href="/admin/pusat-ai" className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold">← Pusat AI</Link>
          <span className="text-slate-400">/</span>
          <span className="text-slate-600 dark:text-slate-300 font-bold">🧠 AI Hybrid Analyzer</span>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.2 }}
          className="bg-white dark:bg-slate-900 p-6 md:p-8 rounded-2xl shadow-sm border border-indigo-200 dark:border-indigo-800/50 space-y-6">
          <h2 className="text-xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">🧠 Konfigurasi AI Hybrid Analyzer</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-medium -mt-3">Mengatur perilaku AI saat menganalisis interaksi antar bahan dalam formulasi skincare.</p>

          <div className="space-y-6">
            {/* 1. Prompt Identitas AI */}
            <div>
              <label className="block text-sm font-bold text-indigo-700 dark:text-indigo-400 mb-2 flex items-center gap-2">✏️ Prompt Identitas AI (Editable)</label>
              <textarea value={hybridPrompt} onChange={(e) => setHybridPrompt(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none transition-all h-32 custom-scrollbar text-sm"
                placeholder="Anda adalah seorang Konsultan Dermatologi..." />
            </div>

            {/* 2. Aturan Perilaku (LOCKED) */}
            <div className="bg-slate-100 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-300 dark:border-slate-600">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-2">🔒 Aturan Perilaku Sistem (Dikunci Permanen)</label>
              <div className="text-xs text-slate-500 dark:text-slate-400 italic leading-relaxed font-mono bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-700 space-y-1.5">
                <p>• AI HANYA bisa MENGURANGI/MENETRALISIR penalti (maks 50 poin per item)</p>
                <p>• AI TIDAK bisa menambah skor atau memberikan bonus positif</p>
                <p>• Penalti MUTLAK (Toksik, Hamil, Alergi, Tanpa UV) TIDAK bisa disentuh</p>
                <p>• Bahan tanpa aiContext + sumber luar OFF = AI dilarang menyesuaikan</p>
                <p>• Output WAJIB bahasa Indonesia, DILARANG menyebutkan angka skor</p>
                <p>• AI wajib mempertimbangkan urutan bahan (konsentrasi tinggi → rendah)</p>
                <p>• AI wajib memvalidasi parameter database: Aman Bumil, Aman Sensitif, Blacklist & Alasan, serta Tingkat Komedogenik (0-5)</p>
                <p>• Laporan rekomendasi akhir wajib ditulis dalam 1 PARAGRAF UTUH tanpa list/newline, menyertakan klasifikasi, kecocokan, uji usap, dan outlook efektivitas, serta menuliskan nama INCI pemicu sensitivitas secara jelas agar menjadi tombol interaktif</p>
                <div className="border-t border-slate-200 dark:border-slate-800 my-2 pt-2 text-indigo-600 dark:text-indigo-400 font-bold">
                  ⚠️ PARAMETER & KONDISI KLINIS MUTLAK (AKTIF):
                </div>
                <p>• <b>Definisi Kulit Sensitif</b>: Kondisi barrier stratum corneum rusak/TEWL tinggi (bukan bawaan lahir); menilai ketidakamanan SLS/Alkohol Denat vs keamanan Ceramide/Panthenol/Centella.</p>
                <p>• <b>Kelas Pelembap</b>: Mengidentifikasi moistLight (humektan), moistMedium (emolien), dan moistHeavy (oklusif) sesuai profil sebum/kering pengguna.</p>
                <p>• <b>Tingkat Eksfoliasi (HARSH)</b>: Level 1 (PHA/LHA/Mandelic), Level 2 (Lactic/BHA), Level 3 (Glycolic/Retinol/Tretinoin).</p>
                <p>• <b>Kekuatan Buffer (BUFFER)</b>: Level 1 (Aloe/Chamomile), Level 2 (Panthenol), Level 3 (Madecassoside/Ceramide Complex).</p>
                <p>• <b>Kategori Filter UV</b>: Membedakan Mineral/Physical (aman/soothing) vs Chemical (sensitisasi panas pada barrier rusak).</p>
                <p>• <b>Logika Kontak Fisik</b>: Wash-Off (FACEWASH: kontak singkat ~60 detik mengurangi risiko iritasi/oklusi) vs Leave-On (MOISTURIZER & SUNSCREEN: kontak penuh maks).</p>
              </div>
            </div>

            {/* 3. Sumber Referensi */}
            <div>
              <label className="block text-sm font-bold text-indigo-700 dark:text-indigo-400 mb-2">📖 Sumber Referensi Formulasi</label>
              <div className="flex items-center gap-3 mb-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={hybridUseExternal} onChange={(e) => setHybridUseExternal(e.target.checked)}
                    className="w-5 h-5 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500" />
                  <span className={`text-sm font-bold ${hybridUseExternal ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {hybridUseExternal ? '🟢 AI boleh merujuk sumber luar' : '🔴 AI hanya pakai database (aiContext)'}
                  </span>
                </label>
              </div>
              {hybridUseExternal && (
                <textarea value={hybridReferences} onChange={(e) => setHybridReferences(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none transition-all h-20 text-sm"
                  placeholder="CIR, PubChem, JCAD, Paula's Choice..." />
              )}
            </div>

            {/* 4. Model AI Prioritas (Sortable) */}
            <div>
              <label className="block text-sm font-bold text-indigo-700 dark:text-indigo-400 mb-2">🤖 Urutan Model AI (Fallback Cascade)</label>
              <Reorder.Group axis="y" values={hybridModels} onReorder={setHybridModels} className="space-y-3 mb-6">
                {hybridModels.map((item, idx) => (
                  <Reorder.Item key={`${item.provider}-${item.model}`} value={item}
                    className="group flex items-center gap-4 bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm cursor-grab active:cursor-grabbing relative">
                    {/* Drag Handle */}
                    <div className="flex flex-col items-center justify-center border-r border-slate-100 dark:border-slate-700 pr-3 shrink-0 text-slate-300 hover:text-slate-500 transition-colors" title="Tahan dan geser">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 9h16.5m-16.5 6.75h16.5" /></svg>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
                      <span className="shrink-0 w-6 h-6 flex items-center justify-center bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300 rounded-full text-xs font-bold">{hybridModels.indexOf(item) + 1}</span>
                      <span className={`shrink-0 text-xs font-bold px-2 py-1 rounded ${item.provider === 'gemini' ? 'bg-emerald-100 text-emerald-700' : item.provider === 'byteplus' ? 'bg-blue-100 text-blue-700' : item.provider === 'grok' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-orange-100 text-orange-700'}`}>{item.provider.toUpperCase()}</span>
                      <div className="flex flex-col truncate flex-1 min-w-[140px]">
                        <span className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{item.model}</span>
                        {item.label && <span className="text-xs text-slate-500 truncate">{item.label}</span>}
                      </div>

                      {/* Konfigurasi Reasoning Effort (General untuk semua provider yang mendukung) */}
                      <label
                        className="flex items-center gap-1 shrink-0 px-2 py-1 rounded-md bg-purple-50 dark:bg-purple-900/15 border border-purple-200 dark:border-purple-800/70"
                        title="Tingkat penalaran internal (reasoning_effort). Gunakan Low untuk model flagship reasoning seperti Grok 4.7 agar respons cepat & bebas timeout."
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <span className="text-[10px] font-black text-purple-700 dark:text-purple-300 select-none">🧠</span>
                        <select
                          aria-label={`Reasoning effort untuk ${item.model}`}
                          value={getDisplayedReasoningEffort(item)}
                          onChange={(e) => {
                            const val = e.target.value as ReasoningEffortLevel;
                            const newArr = [...hybridModels];
                            const ci = hybridModels.indexOf(item);
                            newArr[ci] = {
                              ...item,
                              reasoningEffort: val,
                              useReasoning: val === "low" || val === "medium" || val === "high",
                            };
                            setHybridModels(newArr);
                          }}
                          className="bg-transparent text-[10px] font-black text-purple-700 dark:text-purple-300 outline-none cursor-pointer"
                        >
                          {REASONING_EFFORT_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-semibold"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* Konfigurasi Timeout Per-Model (detik, 8-110s) */}
                      <label
                        className="flex items-center gap-1 shrink-0 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/70"
                        title="Batas waktu tunggu model ini (8–110 detik). Naikkan ke 60–90 detik untuk menguji model thinking yang lama."
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <span className="text-[10px] font-black text-amber-700 dark:text-amber-300 select-none">⏱️</span>
                        <input
                          type="number"
                          min={MIN_MODEL_TIMEOUT_SECONDS}
                          max={MAX_MODEL_TIMEOUT_SECONDS}
                          aria-label={`Timeout detik untuk ${item.model}`}
                          value={item.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            const newArr = [...hybridModels];
                            const ci = hybridModels.indexOf(item);
                            newArr[ci] = {
                              ...item,
                              timeoutSeconds: Number.isNaN(parsed)
                                ? DEFAULT_MODEL_TIMEOUT_SECONDS
                                : parsed,
                            };
                            setHybridModels(newArr);
                          }}
                          onBlur={(e) => {
                            const clamped = clampTimeoutSeconds(Number(e.target.value));
                            const newArr = [...hybridModels];
                            const ci = hybridModels.indexOf(item);
                            newArr[ci] = { ...item, timeoutSeconds: clamped };
                            setHybridModels(newArr);
                          }}
                          className="w-11 bg-transparent text-[11px] font-black text-amber-800 dark:text-amber-300 outline-none text-center tabular-nums"
                        />
                        <span className="text-[10px] font-bold text-amber-700/80 dark:text-amber-400/80 select-none">s</span>
                      </label>

                      {/* Lencana Jumlah Cache */}
                      {cacheCounts[item.model] !== undefined && cacheCounts[item.model] > 0 ? (
                        <span className="shrink-0 text-[10px] font-black px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 animate-pulse">
                          ⚡ {cacheCounts[item.model]} Cache
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-600 border border-slate-200 dark:border-slate-700">
                          0 Cache
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {hybridModels.indexOf(item) !== 0 && (
                        <button onClick={() => { const ci = hybridModels.indexOf(item); const a = [...hybridModels]; a.splice(ci, 1); a.unshift(item); setHybridModels(a); }}
                          className="shrink-0 px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md transition-colors" title="Pindahkan ke Paling Atas">↑ Puncak</button>
                      )}
                      {hybridModels.indexOf(item) !== hybridModels.length - 1 && (
                        <button onClick={() => { const ci = hybridModels.indexOf(item); const a = [...hybridModels]; a.splice(ci, 1); a.push(item); setHybridModels(a); }}
                          className="shrink-0 px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md transition-colors" title="Pindahkan ke Paling Bawah">↓ Dasar</button>
                      )}
                    </div>
                    <button onClick={() => setHybridModels(hybridModels.filter((_, i) => i !== hybridModels.indexOf(item)))}
                      className="shrink-0 p-2 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors" title="Hapus Model">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                    </button>
                  </Reorder.Item>
                ))}
              </Reorder.Group>

              {/* Form Tambah Model */}
              <div className="bg-indigo-50/50 dark:bg-indigo-900/10 p-4 rounded-xl border border-indigo-100 dark:border-indigo-800/30">
                <p className="text-sm font-bold text-indigo-800 dark:text-indigo-300 mb-3 flex items-center gap-2"><span>➕</span> Tambah Model Baru</p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-3">
                  <div className="sm:col-span-3">
                    <select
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
                      className="w-full px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-sm outline-none">
                      <option value="gemini">Gemini</option>
                      <option value="byteplus">BytePlus (OpenAI)</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="grok">Grok (xAI)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-5 relative group">
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-indigo-400 dark:text-indigo-500 cursor-help flex items-center justify-center w-5 h-5 rounded-full border border-indigo-200 dark:border-indigo-700 text-[10px] font-bold bg-white dark:bg-slate-800 hover:bg-indigo-50 hover:text-indigo-600 transition-colors">?</div>
                    <div className="absolute opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity z-10 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 bg-slate-900 text-white text-[11px] p-2.5 rounded-lg shadow-xl text-center font-medium leading-relaxed">
                      {newModelConfig.provider === 'gemini' && "Masukkan versi model Gemini. Contoh: gemini-3.1-flash-lite-preview"}
                      {newModelConfig.provider === 'byteplus' && "Masukkan Endpoint ID dari dasbor Ark, berawalan 'ep-'. Contoh: ep-20260505-nplpn"}
                      {newModelConfig.provider === 'openrouter' && "Masukkan format 'developer/nama-model' sesuai situs OpenRouter. Contoh: anthropic/claude-3.5-sonnet"}
                      {newModelConfig.provider === 'grok' && "Masukkan ID model Grok dari konsol xAI (membutuhkan XAI_API_KEY di .env). Contoh: grok-4.7 atau grok-4.20-0309-non-reasoning"}
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900"></div>
                    </div>
                    <input type="text" placeholder={newModelConfig.provider === 'gemini' ? "e.g. gemini-3.1-flash" : newModelConfig.provider === 'byteplus' ? "e.g. ep-202605..." : newModelConfig.provider === 'grok' ? "e.g. grok-4.7" : "e.g. anthropic/claude-3"}
                      value={newModelConfig.model} onChange={(e) => setNewModelConfig({...newModelConfig, model: e.target.value})}
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-sm outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:ring-2 focus:ring-indigo-500/50" />
                  </div>
                  <div className="sm:col-span-4">
                    <input type="text" placeholder="Label (Opsional)" value={newModelConfig.label} onChange={(e) => setNewModelConfig({...newModelConfig, label: e.target.value})}
                      className="w-full px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-sm outline-none" />
                  </div>
                </div>
                <div className="mb-4 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 shrink-0">
                      <span>🧠 Reasoning Effort:</span>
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
                        className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none"
                      >
                        {REASONING_EFFORT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 shrink-0">
                      <span>⏱️ Timeout:</span>
                      <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800">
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
                          className="w-12 bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 outline-none text-center tabular-nums"
                        />
                        <span className="text-[11px] font-semibold text-slate-500">detik</span>
                      </div>
                    </label>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Gunakan <strong>Low (Cepat)</strong> + timeout <strong>45–90 detik</strong> untuk menguji model thinking berat (seperti Grok 4.7 / DeepSeek R1). Batas aman: 8–110 detik.
                  </span>
                </div>
                <button
                  onClick={() => {
                    if (!newModelConfig.model.trim()) return alert("Model ID harus diisi!");
                    const eff = newModelConfig.reasoningEffort || "auto";
                    const timeoutSec = clampTimeoutSeconds(
                      newModelConfig.timeoutSeconds ?? DEFAULT_MODEL_TIMEOUT_SECONDS
                    );
                    setHybridModels([
                      ...hybridModels,
                      {
                        ...newModelConfig,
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
                  }}
                  className="px-4 py-2 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-bold text-sm rounded-lg transition-colors w-full sm:w-auto">Tambahkan ke Antrean</button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">Model pertama (nomor 1) akan dicoba terlebih dahulu. Jika mengalami limit/error, sistem akan otomatis beralih (fallback) ke model nomor 2, dan seterusnya.</p>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-indigo-100 dark:border-indigo-800/30">
            <button onClick={handleSave} disabled={isSaving}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50 flex items-center gap-2">
              {isSaving ? (<><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>Menyimpan...</>) : (<><span>💾</span> Simpan Konfigurasi Hybrid</>)}
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
