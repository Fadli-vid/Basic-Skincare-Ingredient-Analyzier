// src/components/profile/ProfileForm.tsx
"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, Variants } from "framer-motion";
import { Check, Plus } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import { QUICK_ALLERGY_CHIPS } from "@/lib/clinicalEvidence/ruleTokenMap";

type PregnancyStatus = "NONE" | "PREGNANT" | "NURSING" | "BOTH";

const PREGNANCY_OPTIONS: { id: PregnancyStatus; label: string; icon: AppIconName }[] = [
  { id: "NONE", label: "Tidak Keduanya", icon: "sparkles" },
  { id: "PREGNANT", label: "Sedang Hamil", icon: "pregnant" },
  { id: "NURSING", label: "Sedang Menyusui", icon: "nursing" },
  { id: "BOTH", label: "Hamil & Menyusui", icon: "heartPurple" },
];

function parseAllergyList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function toggleAllergyToken(currentRaw: string, tokenValue: string): string {
  const list = parseAllergyList(currentRaw);
  const targetLower = tokenValue.toLowerCase();
  const exists = list.some((item) => item.toLowerCase() === targetLower);
  const next = exists
    ? list.filter((item) => item.toLowerCase() !== targetLower)
    : [...list, tokenValue];
  return next.join(", ");
}

function hasAllergyToken(currentRaw: string, tokenValue: string): boolean {
  const targetLower = tokenValue.toLowerCase();
  return parseAllergyList(currentRaw).some(
    (item) => item.toLowerCase() === targetLower
  );
}

function resolveInitialPregnancyStatus(
  status?: string,
  legacyFlag?: boolean
): PregnancyStatus {
  if (
    status === "NONE" ||
    status === "PREGNANT" ||
    status === "NURSING" ||
    status === "BOTH"
  ) {
    return status;
  }
  return legacyFlag ? "PREGNANT" : "NONE";
}

function splitSkinType(skinType?: string): { baseSkin: string; isSensitive: boolean } {
  const current = skinType || "Normal";
  if (current.includes(" & Sensitif")) {
    return { baseSkin: current.replace(" & Sensitif", ""), isSensitive: true };
  }
  if (current === "Sensitif") {
    return { baseSkin: "Normal", isSensitive: true };
  }
  return { baseSkin: current, isSensitive: false };
}

// DAFTAR FOKUS V3 (Sesuai dengan Dasbor Admin & Scoring Engine)
const FOCUS_OPTIONS: { id: string; icon: AppIconName }[] = [
  { id: "Mencerahkan & Bekas Jerawat", icon: "sparkles" },
  { id: "Mengatasi Jerawat & Mengontrol Sebum", icon: "shield" },
  { id: "Mengencangkan & Menyamarkan Garis Halus", icon: "hourglass" },
  { id: "Memperbaiki Skin Barrier & Hidrasi", icon: "brick" },
  { id: "Menenangkan Kemerahan (Soothing)", icon: "herb" },
  { id: "Eksfoliasi & Mengurangi Tampilan Pori-pori", icon: "tornado" },
];

const VALID_FOCUS_IDS = new Set(FOCUS_OPTIONS.map((item) => item.id));

// Normalisasi nama fokus lama -> nama baru V3 agar data profil lama tetap terbaca
const LEGACY_FOCUS_NAME_MAP: Record<string, string> = {
  "Merawat Jerawat & Sebum": "Mengatasi Jerawat & Mengontrol Sebum",
  "Anti-Aging & Garis Halus": "Mengencangkan & Menyamarkan Garis Halus",
  "Eksfoliasi & Tekstur Pori-pori": "Eksfoliasi & Mengurangi Tampilan Pori-pori",
  "Eksfoliasi & Mengurangi Penampakan Pori-pori":
    "Eksfoliasi & Mengurangi Tampilan Pori-pori",
  "Skin Barrier & Hidrasi": "Memperbaiki Skin Barrier & Hidrasi",
  "Menenangkan Kemerahan": "Menenangkan Kemerahan (Soothing)",
  "Mencerahkan & Noda Hitam": "Mencerahkan & Bekas Jerawat",
};

function parseValidFocuses(raw?: string | null): string[] {
  if (!raw) return [];
  const normalized = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => LEGACY_FOCUS_NAME_MAP[item] || item)
    .filter((item) => VALID_FOCUS_IDS.has(item));
  return Array.from(new Set(normalized)).slice(0, 3);
}

interface ProfileFormProps {
  initialData?: {
    name: string;
    skinType?: string;
    age?: number;
    severity?: string;
    primaryFocus?: string;
    allergies?: string | null;
    isPregnantOrNursing?: boolean;
    pregnancyStatus?: string;
    hasBarrierCondition?: boolean;
    usingPrescriptionAcneMed?: boolean;
  } | null;
}

export default function ProfileForm({ initialData }: ProfileFormProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const initialPregnancyStatus = resolveInitialPregnancyStatus(
    initialData?.pregnancyStatus,
    initialData?.isPregnantOrNursing
  );

  const [formData, setFormData] = useState({
    name: initialData?.name || "",
    skinType: initialData?.skinType || "Normal",
    age: initialData?.age ? String(initialData.age) : "",
    severity: initialData?.severity || "BIASA",
    allergies: initialData?.allergies || "",
    pregnancyStatus: initialPregnancyStatus,
    isPregnantOrNursing: initialPregnancyStatus !== "NONE",
    hasBarrierCondition: initialData?.hasBarrierCondition ?? false,
    usingPrescriptionAcneMed: initialData?.usingPrescriptionAcneMed ?? false,
  });

  // STATE BARU V3: Array fokus valid & ter-normalisasi (Maksimal 3)
  const [selectedFocuses, setSelectedFocuses] = useState<string[]>(() =>
    parseValidFocuses(initialData?.primaryFocus)
  );

  const initialSkin = splitSkinType(initialData?.skinType);
  const [baseSkin, setBaseSkin] = useState(initialSkin.baseSkin);
  const [isSensitive, setIsSensitive] = useState(initialSkin.isSensitive);

  useEffect(() => {
    if (localStorage.getItem("theme") === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  useEffect(() => {
    const quizResult = localStorage.getItem("quizSkinType");
    if (!quizResult) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const parsed = splitSkinType(quizResult);
      setIsSensitive(parsed.isSensitive);
      setBaseSkin(parsed.baseSkin);
      setFormData((prev) => ({ ...prev, skinType: quizResult }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBaseSkinChange = (type: string) => {
    setBaseSkin(type);
    const newSkinType = isSensitive ? `${type} & Sensitif` : type;
    setFormData({ ...formData, skinType: newSkinType });
  };

  const handleSensitiveToggle = (checked: boolean) => {
    setIsSensitive(checked);
    const newSkinType = checked ? `${baseSkin} & Sensitif` : baseSkin;
    setFormData({ ...formData, skinType: newSkinType });
  };

  // FUNGSI BARU V3: Menangani klik tombol fokus dengan batasan max 3
  const handleFocusToggle = (focusId: string) => {
    if (selectedFocuses.includes(focusId)) {
      // Jika sudah terpilih, hapus dari daftar (Uncheck)
      setSelectedFocuses(selectedFocuses.filter((id) => id !== focusId));
    } else {
      // Jika belum terpilih dan masih di bawah batas maksimal, tambahkan
      if (selectedFocuses.length < 3) {
        setSelectedFocuses([...selectedFocuses, focusId]);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    if (selectedFocuses.length === 0) {
      setError("Pilih minimal 1 fokus utama perawatan kulitmu.");
      setIsLoading(false);
      return;
    }

    // Gabungkan array fokus menjadi string yang dipisah koma untuk database
    const submitData = {
      ...formData,
      primaryFocus: selectedFocuses.join(","),
    };

    try {
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submitData),
      });

      if (response.ok) {
        localStorage.removeItem("quizSkinType");
        router.push("/");
        router.refresh();
      } else {
        const data = await response.json();
        setError(data.message || "Gagal menyimpan profil.");
      }
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setIsLoading(false);
    }
  };

  const formVariants: Variants = {
    hidden: { opacity: 0, y: 40, scale: 0.8 },
    visible: {
      opacity: 1, y: 0, scale: 1,
      transition: { type: "spring", bounce: 0.3, duration: 0.8, staggerChildren: 0.1 }
    }
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 15 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.4 } }
  };

  return (
    <div className="relative w-full max-w-5xl mx-auto flex justify-center origin-top mb-12 mt-2">
      {/* --- DEKORASI BACKGROUND ANIMASI --- */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden md:overflow-visible flex justify-center">
        <motion.div animate={{ y: [0, -20, 0], rotate: [-5, 5, -5] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} className="absolute top-4 -left-8 md:-left-28 opacity-[0.12] filter blur-[2px]"><AppIcon name="lotion" size={110} /></motion.div>
        <motion.div animate={{ scale: [1, 1.3, 1], opacity: [0.08, 0.2, 0.08], rotate: [0, 90, 180] }} transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }} className="absolute top-12 right-0 md:-right-10 filter blur-[1px]"><AppIcon name="sparkles" size={76} /></motion.div>
        <motion.div animate={{ y: [0, 25, 0], rotate: [10, -5, 10] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 1 }} className="absolute top-64 -right-10 md:-right-24 opacity-[0.12] filter blur-[2px]"><AppIcon name="testTube" size={115} /></motion.div>
        <motion.div animate={{ y: [0, -40, 0], x: [0, 15, 0] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 2 }} className="absolute top-80 -left-6 md:-left-16 opacity-[0.15] filter blur-[1px]"><AppIcon name="bubbles" size={90} /></motion.div>
        <motion.div animate={{ y: [0, 15, 0], rotate: [-10, 10, -10] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.5 }} className="absolute bottom-40 -left-10 md:-left-20 opacity-[0.12] filter blur-[2px]"><AppIcon name="herb" size={105} /></motion.div>
        <motion.div animate={{ y: [0, -30, 0] }} transition={{ duration: 4, repeat: Infinity, ease: "easeInOut", delay: 1.5 }} className="absolute bottom-16 -right-8 md:-right-16 opacity-[0.15] filter blur-[2px]"><AppIcon name="droplet" size={96} /></motion.div>
        <motion.div animate={{ rotate: [0, 360] }} transition={{ duration: 50, repeat: Infinity, ease: "linear" }} className="absolute -bottom-20 right-1/4 opacity-[0.07] filter blur-[3px]"><AppIcon name="microscope" size={135} /></motion.div>
      </div>

      {/* --- KOTAK FORM UTAMA --- */}
      <motion.form
        variants={formVariants} initial="hidden" animate="visible" onSubmit={handleSubmit}
        className="w-full mx-auto space-y-6 sm:space-y-8 glass-card p-6 sm:p-8 md:p-10 rounded-3xl shadow-[0_8px_40px_rgba(13,148,136,0.08)] relative z-10 border border-slate-200/80 dark:border-slate-700/60"
      >
        {error && (
          <motion.div variants={itemVariants} className="p-4 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-sm font-medium border border-red-200 dark:border-red-800/60 shadow-sm">
            {error}
          </motion.div>
        )}

        {/* 1. Nama Panggilan & 2. Umur (Sejajar 4 kolom dengan grid Jenis Kulit di bawah) */}
        <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="space-y-2.5 sm:col-span-3">
            <label htmlFor="name" className="block text-sm font-bold text-gray-900 dark:text-slate-100">1. Siapa namamu?</label>
            <input id="name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full px-4 py-3 rounded-xl premium-input text-gray-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium text-sm" />
          </div>
          <div className="space-y-2.5 sm:col-span-1">
            <label htmlFor="age" className="block text-sm font-bold text-gray-900 dark:text-slate-100">2. Berapa umurmu?</label>
            <input id="age" type="number" required min="10" max="100" value={formData.age} onChange={(e) => setFormData({ ...formData, age: e.target.value })} placeholder="Contoh: 22" className="w-full px-4 py-3 rounded-xl premium-input text-gray-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium text-sm" />
          </div>
        </motion.div>

        {/* 2. Jenis Kulit */}
        <motion.div variants={itemVariants} className="space-y-3">
          <div className="flex justify-between items-end mb-2">
            <label className="block text-sm font-bold text-gray-900 dark:text-slate-100">3. Apa jenis kulitmu?</label>
            <Link href="/quiz" className="text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 hover:shadow-md transition-all flex items-center gap-1.5 group btn-press">
              <span className="group-hover:animate-bounce inline-flex"><AppIcon name="thinking" size={16} /></span> Bingung? Lakukan Tes !!!
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {["Normal", "Kering", "Berminyak", "Kombinasi"].map((type) => (
              <button key={type} type="button" onClick={() => handleBaseSkinChange(type)} className={`py-3 px-4 rounded-xl border-2 text-sm font-bold transform active:scale-95 transition-all ${baseSkin === type ? "bg-gradient-to-br from-teal-500 to-cyan-500 text-white border-teal-500 shadow-lg shadow-teal-200/50 dark:shadow-teal-900/40" : "bg-white dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 shadow-sm hover:border-teal-400 dark:hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-slate-800 hover:shadow-md"}`}>
                {type}
              </button>
            ))}
          </div>

          <div className={`flex items-center gap-3 p-4 rounded-xl mt-3 transition-all border-2 ${isSensitive ? "bg-amber-50/80 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/70 shadow-sm" : "bg-white dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 shadow-sm hover:bg-amber-50/30 dark:hover:bg-amber-950/20 hover:border-amber-300 dark:hover:border-amber-700/60"}`}>
            <input type="checkbox" id="sensitive" checked={isSensitive} onChange={(e) => handleSensitiveToggle(e.target.checked)} className="w-5 h-5 text-amber-600 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 rounded focus:ring-amber-500 cursor-pointer accent-amber-500" />
            <label htmlFor="sensitive" className="text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer select-none inline-flex items-center gap-1.5">
              <span>Kulit saya rentan Kemerahan / Sensitif</span>
              <AppIcon name="thermometer" size={16} />
            </label>
          </div>
        </motion.div>

        {/* Kondisi Khusus: Status Kehamilan / Menyusui (4-Opsi) */}
        <motion.div variants={itemVariants} className="space-y-3">
          <div>
            <label className="text-sm font-bold text-gray-900 dark:text-slate-100 inline-flex items-center gap-1.5">
              <span>Status Kehamilan &amp; Menyusui</span>
              <AppIcon name="pregnant" size={16} />
            </label>
            <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400 mt-0.5">
              Beberapa bahan aktif (seperti Retinoid atau Salicylic Acid dosis tinggi) memiliki aturan keamanan berbeda antara masa hamil dan menyusui.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {PREGNANCY_OPTIONS.map((opt) => {
              const isSelected = formData.pregnancyStatus === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      pregnancyStatus: opt.id,
                      isPregnantOrNursing: opt.id !== "NONE",
                    })
                  }
                  className={`py-2.5 px-3 rounded-xl border-2 text-xs sm:text-sm font-bold transform active:scale-95 transition-all flex items-center justify-center gap-1.5 ${
                    isSelected
                      ? opt.id === "NONE"
                        ? "bg-gradient-to-br from-teal-500 to-cyan-500 text-white border-teal-500 shadow-md shadow-teal-200/50 dark:shadow-teal-900/40"
                        : "bg-gradient-to-br from-indigo-500 to-violet-500 text-white border-indigo-500 shadow-md shadow-indigo-200/50 dark:shadow-indigo-900/40"
                      : "bg-white dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 shadow-sm hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-slate-800"
                  }`}
                >
                  <AppIcon name={opt.icon} size={16} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* Kondisi Klinis Tambahan (Opsional) */}
        <motion.div variants={itemVariants} className="space-y-3">
          <label className="block text-sm font-bold text-gray-900 dark:text-slate-100">
            Kondisi Klinis Tambahan <span className="font-normal text-slate-400">(Opsional)</span>
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label
              htmlFor="barrierCondition"
              className={`flex items-start gap-3 p-4 rounded-xl transition-all border-2 cursor-pointer select-none ${
                formData.hasBarrierCondition
                  ? "bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700/70 shadow-sm"
                  : "bg-white dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 shadow-sm hover:bg-rose-50/30 dark:hover:bg-rose-950/20 hover:border-rose-300 dark:hover:border-rose-700/60"
              }`}
            >
              <input
                type="checkbox"
                id="barrierCondition"
                checked={formData.hasBarrierCondition}
                onChange={(e) =>
                  setFormData({ ...formData, hasBarrierCondition: e.target.checked })
                }
                className="w-5 h-5 mt-0.5 text-rose-600 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 rounded focus:ring-rose-500 cursor-pointer accent-rose-500 shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 flex-wrap">
                  <span>Saya memiliki riwayat Eksim / Dermatitis Atopik / Rosacea</span>
                  <AppIcon name="bandage" size={16} />
                </div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  Memperketat deteksi iritan, pewangi alergenik, minyak atsiri, dan eksfolian kuat pada skin barrier rentan.
                </p>
              </div>
            </label>

            <label
              htmlFor="prescriptionAcneMed"
              className={`flex items-start gap-3 p-4 rounded-xl transition-all border-2 cursor-pointer select-none ${
                formData.usingPrescriptionAcneMed
                  ? "bg-violet-50/80 dark:bg-violet-950/40 border-violet-300 dark:border-violet-700/70 shadow-sm"
                  : "bg-white dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 shadow-sm hover:bg-violet-50/30 dark:hover:bg-violet-950/20 hover:border-violet-300 dark:hover:border-violet-700/60"
              }`}
            >
              <input
                type="checkbox"
                id="prescriptionAcneMed"
                checked={formData.usingPrescriptionAcneMed}
                onChange={(e) =>
                  setFormData({ ...formData, usingPrescriptionAcneMed: e.target.checked })
                }
                className="w-5 h-5 mt-0.5 text-violet-600 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 rounded focus:ring-violet-500 cursor-pointer accent-violet-500 shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 flex-wrap">
                  <span>Saya sedang memakai obat jerawat resep dokter</span>
                  <AppIcon name="pill" size={16} />
                </div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  Seperti Tretinoin, Adapalene, Benzoyl Peroxide, atau Antibiotik topikal — membantu mencegah iritasi tumpuk (over-exfoliation).
                </p>
              </div>
            </label>
          </div>
        </motion.div>

        {/* 4. Tingkat Keparahan */}
        <motion.div variants={itemVariants} className="space-y-3">
          <label className="block text-sm font-bold text-gray-900 dark:text-slate-100">4. Tingkat Keparahan Kulit (Jerawat)</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: "BIASA", label: "Biasa / Normal" },
              { id: "SEDANG", label: "Sedang (Beruntusan)" },
              { id: "PARAH", label: "Parah (Meradang)" },
            ].map((item) => (
              <button key={item.id} type="button" onClick={() => setFormData({ ...formData, severity: item.id })} className={`py-3 px-4 rounded-xl border-2 text-sm font-bold transform active:scale-95 transition-all ${formData.severity === item.id ? "bg-gradient-to-br from-teal-500 to-cyan-500 text-white border-teal-500 shadow-lg shadow-teal-200/50 dark:shadow-teal-900/40" : "bg-white dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 shadow-sm hover:border-teal-400 dark:hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-slate-800 hover:shadow-md"}`}>
                {item.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* 5. Fokus Utama (Multi-Select V3) */}
        <motion.div variants={itemVariants} className="space-y-3">
          <div className="flex justify-between items-end">
            <label className="block text-sm font-bold text-gray-900 dark:text-slate-100">5. Apa fokus utama skincare-mu?</label>
            <span className={`text-xs font-bold px-2 py-1 rounded-lg border ${selectedFocuses.length === 3 ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/60 dark:border-amber-800/60" : "bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-300 border-teal-200/60 dark:border-teal-800/60"}`}>
              {selectedFocuses.length}/3 Terpilih
            </span>
          </div>
          <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400 mb-2">Kamu bisa memilih maksimal 3 fokus untuk menghindari iritasi akibat terlalu banyak bahan aktif.</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {FOCUS_OPTIONS.map((item) => {
              const isSelected = selectedFocuses.includes(item.id);
              const isDisabled = !isSelected && selectedFocuses.length >= 3;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleFocusToggle(item.id)}
                  className={`py-3 px-4 rounded-xl border-2 text-sm font-bold transform active:scale-95 transition-all text-left flex items-center gap-2 
                    ${isSelected ? "bg-gradient-to-br from-teal-500 to-cyan-500 text-white border-teal-500 shadow-lg shadow-teal-200/50 dark:shadow-teal-900/40" : "bg-white dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 shadow-sm"}
                    ${isDisabled ? "opacity-50 cursor-not-allowed" : "hover:border-teal-400 dark:hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-slate-800 hover:shadow-md"}
                  `}
                >
                  <AppIcon name={item.icon} size={18} />
                  <span>{item.id}</span>
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* 6. Alergi */}
        <motion.div variants={itemVariants} className="space-y-3">
          <div>
            <label htmlFor="allergies" className="block text-sm font-bold text-gray-900 dark:text-slate-100">
              6. Alergi Bahan / Sensitivitas (Opsional)
            </label>
            <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400 mt-0.5">
              Klik cepat alergen umum di bawah (otomatis mencakup turunan INCI terkait sesuai standar EU/ESSCA), atau ketik nama bahan lain dipisah koma.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_ALLERGY_CHIPS.map((chip) => {
              const active = hasAllergyToken(formData.allergies, chip.tokenValue);
              return (
                <button
                  key={chip.id}
                  type="button"
                  title={chip.hint}
                  onClick={() =>
                    setFormData({
                      ...formData,
                      allergies: toggleAllergyToken(formData.allergies, chip.tokenValue),
                    })
                  }
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all active:scale-95 flex items-center gap-1.5 ${
                    active
                      ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                      : "bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30"
                  }`}
                >
                  {active ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>

          <input
            id="allergies"
            type="text"
            value={formData.allergies}
            onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
            placeholder="Contoh: Fragrance, Essential Oil, Niacinamide..."
            className="w-full px-4 py-3 rounded-xl premium-input text-gray-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium text-sm"
          />
        </motion.div>

        <motion.div variants={itemVariants} className="pt-4 space-y-3">
          <Link
            href="/profile/firstprofile"
            className="w-full py-3 border-2 border-teal-200 dark:border-teal-800/70 bg-gradient-to-r from-teal-50 to-cyan-50 dark:from-teal-950/50 dark:to-cyan-950/50 text-teal-600 dark:text-teal-300 font-bold rounded-xl hover:from-teal-100 hover:to-cyan-100 dark:hover:from-teal-900/60 dark:hover:to-cyan-900/60 transition-all text-sm flex justify-center items-center gap-2 hover:border-teal-300 dark:hover:border-teal-700 btn-press"
          >
            <AppIcon name="sparkles" size={16} />
            <span>Isi Ulang Profil lewat Kuesioner</span>
          </Link>
          <button type="submit" disabled={isLoading || !formData.age || !formData.name} className="w-full py-4 gradient-btn rounded-xl text-lg flex justify-center items-center disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none">
            {isLoading ? (
              <span className="flex items-center gap-3 relative z-10">
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div> Menyimpan...
              </span>
            ) : (
              <span className="relative z-10 inline-flex items-center gap-2">
                <span>Simpan Profil Kulit</span>
                <AppIcon name="sparkles" size={20} />
              </span>
            )}
          </button>
        </motion.div>
      </motion.form>
    </div>
  );
}