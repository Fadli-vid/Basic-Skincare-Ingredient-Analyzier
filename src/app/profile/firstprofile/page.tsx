// src/app/profile/firstprofile/page.tsx
"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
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

const STEPS: { id: number; title: string; subtitle: string; icon: AppIconName }[] = [
    { id: 1, title: "Halo! Siapa kamu?", subtitle: "Yuk, mulai kenalan dulu", icon: "wave" },
    { id: 2, title: "Kenali Kulitmu", subtitle: "Setiap kulit itu unik, seperti dirimu", icon: "lotion" },
    { id: 3, title: "Kondisi Jerawat", subtitle: "Jujur ya, ini rahasia kita", icon: "microscope" },
    { id: 4, title: "Target & Alergi", subtitle: "Biar AI-mu makin pintar rekomendasinya", icon: "target" },
];

const SKIN_TYPES: { id: string; label: string; icon: AppIconName; desc: string }[] = [
    { id: "Normal", label: "Normal", icon: "smile", desc: "Seimbang, tidak terlalu berminyak atau kering" },
    { id: "Kering", label: "Kering", icon: "desert", desc: "Terasa ketarik, kusam, atau mengelupas" },
    { id: "Berminyak", label: "Berminyak", icon: "droplet", desc: "Kilap di seluruh wajah, pori besar" },
    { id: "Kombinasi", label: "Kombinasi", icon: "yinYang", desc: "T-zone berminyak, pipi normal/kering" },
];

const SEVERITY_OPTIONS: { id: string; label: string; icon: AppIconName; desc: string; sel: string; dot: string; hover: string }[] = [
    { id: "BIASA", label: "Biasa / Bersih", icon: "check", desc: "Tidak ada masalah berarti", sel: "border-emerald-400 dark:border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 ring-2 ring-emerald-200 dark:ring-emerald-900/60", dot: "bg-emerald-500", hover: "hover:border-emerald-200 dark:hover:border-emerald-800" },
    { id: "SEDANG", label: "Sedang", icon: "warning", desc: "Ada beruntusan atau jerawat kecil", sel: "border-amber-400 dark:border-amber-500 bg-amber-50/80 dark:bg-amber-950/40 ring-2 ring-amber-200 dark:ring-amber-900/60", dot: "bg-amber-500", hover: "hover:border-amber-200 dark:hover:border-amber-800" },
    { id: "PARAH", label: "Parah / Meradang", icon: "redCircle", desc: "Banyak jerawat aktif / meradang", sel: "border-red-400 dark:border-red-500 bg-red-50/80 dark:bg-red-950/40 ring-2 ring-red-200 dark:ring-red-900/60", dot: "bg-red-500", hover: "hover:border-red-200 dark:hover:border-red-800" },
];

const FOCUS_OPTIONS: { id: string; icon: AppIconName }[] = [
    { id: "Mencerahkan & Bekas Jerawat", icon: "sparkles" },
    { id: "Mengatasi Jerawat & Mengontrol Sebum", icon: "shield" },
    { id: "Mengencangkan & Menyamarkan Garis Halus", icon: "hourglass" },
    { id: "Memperbaiki Skin Barrier & Hidrasi", icon: "brick" },
    { id: "Menenangkan Kemerahan (Soothing)", icon: "herb" },
    { id: "Eksfoliasi & Mengurangi Tampilan Pori-pori", icon: "tornado" },
];

interface FloaterItem {
    icon: AppIconName;
    px: number;
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
    duration: number;
    delay: number;
    mobileHidden?: boolean;
}

const FLOATERS: FloaterItem[] = [
    { icon: "herb", px: 52, top: "8%", left: "5%", duration: 6, delay: 0 },
    { icon: "sparkles", px: 38, top: "15%", right: "8%", duration: 4, delay: 0.5 },
    { icon: "lotion", px: 46, top: "40%", left: "3%", duration: 7, delay: 1 },
    { icon: "droplet", px: 46, top: "65%", right: "5%", duration: 5, delay: 0.8 },
    { icon: "microscope", px: 38, bottom: "10%", left: "8%", duration: 6, delay: 1.5, mobileHidden: true },
    { icon: "bubbles", px: 32, bottom: "20%", right: "10%", duration: 5, delay: 0.3, mobileHidden: true },
    { icon: "dna", px: 32, top: "55%", left: "1%", duration: 8, delay: 2, mobileHidden: true },
    { icon: "seedling", px: 38, top: "30%", right: "3%", duration: 9, delay: 1.2, mobileHidden: true },
];

export default function FirstProfilePage() {
    const router = useRouter();
    const [step, setStep] = useState(0);
    const [direction, setDirection] = useState(1);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");

    const [name, setName] = useState("");
    const [age, setAge] = useState("");
    const [baseSkin, setBaseSkin] = useState("Normal");
    const [isSensitive, setIsSensitive] = useState(false);
    const [pregnancyStatus, setPregnancyStatus] = useState<PregnancyStatus>("NONE");
    const [hasBarrierCondition, setHasBarrierCondition] = useState(false);
    const [usingPrescriptionAcneMed, setUsingPrescriptionAcneMed] = useState(false);
    const [severity, setSeverity] = useState("BIASA");
    const [focuses, setFocuses] = useState<string[]>([]);
    const [allergies, setAllergies] = useState("");

    useEffect(() => {
        if (localStorage.getItem("theme") === "dark") {
            document.documentElement.setAttribute("data-theme", "dark");
        }
    }, []);

    // Sinkronisasi hasil quiz & langsung lompat ke step 2
    useEffect(() => {
        let cancelled = false;
        const savedName = localStorage.getItem("tempProfileName");
        const savedAge = localStorage.getItem("tempProfileAge");
        const quizResult = localStorage.getItem("quizSkinType");

        if (!savedName && !savedAge && !quizResult) return;

        queueMicrotask(() => {
            if (cancelled) return;
            if (savedName) setName(savedName);
            if (savedAge) setAge(savedAge);

            if (quizResult) {
                if (quizResult.includes("& Sensitif")) {
                    setIsSensitive(true);
                    setBaseSkin(quizResult.replace(" & Sensitif", ""));
                } else if (quizResult === "Sensitif") {
                    setIsSensitive(true);
                    setBaseSkin("Normal");
                } else {
                    setBaseSkin(quizResult);
                }
                // Langsung lompat ke step 2 (index 1)
                setStep(1);
                setDirection(1);
            }
        });

        return () => {
            cancelled = true;
        };
    }, []);

    const handleNameChange = (val: string) => {
        setName(val);
        localStorage.setItem("tempProfileName", val);
    };

    const handleAgeChange = (val: string) => {
        setAge(val);
        localStorage.setItem("tempProfileAge", val);
    };

    const skinType = isSensitive ? `${baseSkin} & Sensitif` : baseSkin;

    const goNext = () => { setDirection(1); setStep((s) => Math.min(s + 1, STEPS.length - 1)); };
    const goPrev = () => { setDirection(-1); setStep((s) => Math.max(s - 1, 0)); };

    const toggleFocus = (id: string) => {
        if (focuses.includes(id)) setFocuses(focuses.filter((f) => f !== id));
        else if (focuses.length < 3) setFocuses([...focuses, id]);
    };

    const handleSubmit = async () => {
        if (!name.trim() || name.trim().length < 2) { setError("Nama panggilan minimal 2 karakter."); return; }
        if (!age.trim() || Number(age) < 10) { setError("Umur minimal 10 tahun."); return; }
        if (focuses.length === 0) { setError("Pilih minimal 1 fokus utama perawatan kulitmu."); return; }
        setIsLoading(true); setError("");
        try {
            const res = await fetch("/api/profile", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name,
                    age,
                    skinType,
                    severity,
                    primaryFocus: focuses.join(","),
                    allergies,
                    isPregnantOrNursing: pregnancyStatus !== "NONE",
                    pregnancyStatus,
                    hasBarrierCondition,
                    usingPrescriptionAcneMed,
                }),
            });
            if (res.ok) {
                localStorage.removeItem("quizSkinType");
                localStorage.removeItem("tempProfileName");
                localStorage.removeItem("tempProfileAge");
                router.push("/profile");
                router.refresh();
            } else {
                const d = await res.json();
                setError(d.message || "Gagal menyimpan profil.");
            }
        } catch { setError("Terjadi kesalahan jaringan."); }
        finally { setIsLoading(false); }
    };

    const currentStep = STEPS[step];
    const canProceed = [
        name.trim().length >= 2 && age.trim() !== "" && Number(age) >= 10,
        true,
        true,
        focuses.length > 0,
    ][step];

    const variants = {
        enter: (d: number) => ({ opacity: 0, x: d > 0 ? 60 : -60 }),
        center: { opacity: 1, x: 0 },
        exit: (d: number) => ({ opacity: 0, x: d > 0 ? -60 : 60 }),
    };

    return (
        <main className="min-h-screen flex flex-col items-center justify-center px-4 py-10 font-sans overflow-hidden relative">

            {/* === ANIMATED BACKGROUND BLOBS (hidden on mobile for GPU perf) === */}
            <motion.div animate={{ scale: [1, 1.15, 1], opacity: [0.2, 0.35, 0.2] }} transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:block absolute top-0 right-0 w-[300px] md:w-[500px] h-[300px] md:h-[500px] bg-teal-200 rounded-full blur-[80px] md:blur-[100px] -translate-y-1/3 translate-x-1/3 pointer-events-none" />
            <motion.div animate={{ scale: [1, 1.2, 1], opacity: [0.15, 0.3, 0.15] }} transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 2 }}
                className="hidden sm:block absolute bottom-0 left-0 w-[250px] md:w-[450px] h-[250px] md:h-[450px] bg-indigo-200 rounded-full blur-[70px] md:blur-[90px] translate-y-1/3 -translate-x-1/3 pointer-events-none" />
            <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 1 }}
                className="hidden sm:block absolute top-1/2 left-1/2 w-48 md:w-72 h-48 md:h-72 bg-amber-100 rounded-full blur-[60px] md:blur-[80px] -translate-x-1/2 -translate-y-1/2 pointer-events-none" />

            {/* === FLOATING SKINCARE ICONS === */}
            {FLOATERS.map((f, i) => (
                <motion.div
                    key={i}
                    animate={{ y: [0, -18, 0], rotate: [-4, 4, -4], opacity: [0.10, 0.20, 0.10] }}
                    transition={{ duration: f.duration, repeat: Infinity, ease: "easeInOut", delay: f.delay }}
                    className={`absolute select-none pointer-events-none filter blur-[1px] ${f.mobileHidden ? 'hidden sm:block' : ''}`}
                    style={{ top: f.top, bottom: f.bottom, left: f.left, right: f.right }}
                >
                    <AppIcon name={f.icon} size={f.px} />
                </motion.div>
            ))}

            <div className="w-full max-w-2xl relative z-10">

                {/* Top Back Button */}
                <div className="mb-4">
                    <Link
                        href="/profile"
                        className="inline-flex items-center gap-2 glass-card px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-teal-700 dark:text-teal-300 border border-slate-200/80 dark:border-slate-700/70 hover:border-teal-300 dark:hover:border-teal-600 transition-all shadow-sm btn-press"
                        title="Kembali ke Halaman Profil"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Kembali</span>
                    </Link>
                </div>

                {/* Header */}
                <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
                    <div className="inline-flex items-center gap-2 glass-card px-4 py-1.5 rounded-full text-xs font-bold text-teal-600 dark:text-teal-400 mb-4">
                        <span className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-pulse" />
                        SkinTech Analyzer
                    </div>
                    <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100">Profil Kulit Pertamamu</h1>
                    <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Lengkapi 4 langkah singkat untuk hasil analisis yang akurat</p>
                </motion.div>

                {/* Step Indicator */}
                <div className="flex items-center justify-center gap-2 mb-6">
                    {STEPS.map((s, i) => (
                        <div key={s.id} className="flex items-center gap-2">
                            <motion.div
                                animate={{ 
                                    backgroundColor: i <= step ? "#0d9488" : "#ccfbf1", 
                                    color: i <= step ? "#fff" : "#5eead4", 
                                    scale: i === step ? 1.15 : 1 
                                }}
                                transition={{ duration: 0.3 }}
                                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shadow-sm"
                            >
                                {i < step ? <Check className="w-4 h-4" strokeWidth={3} /> : i + 1}
                            </motion.div>
                            {i < STEPS.length - 1 && (
                                <div className="w-12 h-1 rounded-full bg-teal-100 overflow-hidden">
                                    <motion.div animate={{ width: i < step ? "100%" : "0%" }} transition={{ duration: 0.5 }} className="h-full bg-gradient-to-r from-teal-400 to-cyan-400 rounded-full" />
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                {/* Main Card */}
                <div className="glass-card rounded-3xl shadow-[0_8px_48px_rgba(13,148,136,0.10)] overflow-hidden">

                    {/* Card Header Gradient */}
                    <div className="bg-gradient-to-r from-teal-500 via-cyan-500 to-indigo-500 p-6 text-white relative overflow-hidden">
                        {/* Subtle pattern overlay */}
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(255,255,255,0.1),transparent_70%)]" />
                        <motion.div key={step + "-hdr"} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center gap-4 relative z-10">
                            <div className="w-14 h-14 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center shadow-inner shrink-0">
                                <AppIcon name={currentStep.icon} size={32} />
                            </div>
                            <div>
                                <p className="text-white/70 text-[11px] font-bold uppercase tracking-widest">Langkah {step + 1} dari 4</p>
                                <h2 className="text-xl font-black">{currentStep.title}</h2>
                                <p className="text-white/80 text-sm">{currentStep.subtitle}</p>
                            </div>
                        </motion.div>
                    </div>

                    {/* Card Body */}
                    <div className="p-6 min-h-[340px] flex flex-col">
                        <AnimatePresence mode="wait" custom={direction}>

                            {/* STEP 1 — Nama & Umur */}
                            {step === 0 && (
                                <motion.div key="s0" custom={direction} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.3 }} className="flex flex-col gap-5 flex-1">
                                    <div className="space-y-2">
                                        <label className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                            <span>Nama Panggilanmu</span>
                                            <AppIcon name="smile" size={16} />
                                        </label>
                                        <input type="text" value={name} onChange={(e) => handleNameChange(e.target.value)} placeholder="Contoh: Sarah, Dika, Nana..."
                                            className="w-full px-4 py-3.5 rounded-2xl premium-input text-slate-800 dark:text-slate-100 font-medium text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500" />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                            <span>Umurmu</span>
                                            <AppIcon name="cake" size={16} />
                                        </label>
                                        <input type="number" value={age} onChange={(e) => handleAgeChange(e.target.value)} placeholder="Contoh: 22" min="10" max="100"
                                            className="w-full px-4 py-3.5 rounded-2xl premium-input text-slate-800 dark:text-slate-100 font-medium text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500" />
                                    </div>
                                    <div className="mt-auto p-4 bg-gradient-to-r from-teal-50/80 to-cyan-50/80 dark:from-teal-950/40 dark:to-cyan-950/40 rounded-2xl border border-teal-100 dark:border-teal-800/60">
                                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-2">
                                            <AppIcon name="lock" size={15} />
                                            <span>Data ini hanya digunakan untuk mempersonalisasi analisis bahan skincare-mu.</span>
                                        </p>
                                    </div>
                                </motion.div>
                            )}

                            {/* STEP 2 — Jenis Kulit */}
                            {step === 1 && (
                                <motion.div key="s1" custom={direction} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.3 }} className="flex flex-col gap-4 flex-1">
                                    <div className="flex justify-between items-center">
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Pilih jenis kulitmu:</p>
                                        <Link href="/quiz?from=firstprofile"
                                            className="flex items-center gap-1.5 text-xs font-bold text-teal-600 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-3 py-1.5 rounded-xl hover:bg-teal-100 dark:hover:bg-teal-900/60 hover:shadow-md transition-all btn-press">
                                            <AppIcon name="thinking" size={15} />
                                            <span>Bingung? Lakukan Tes!!!</span>
                                        </Link>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {SKIN_TYPES.map((t) => (
                                            <button key={t.id} type="button" onClick={() => setBaseSkin(t.id)}
                                                className={`p-3 rounded-2xl border-2 text-left transition-all active:scale-95 ${baseSkin === t.id ? "border-teal-400 bg-gradient-to-br from-teal-50 to-cyan-50 dark:from-teal-950/50 dark:to-cyan-950/50 shadow-md ring-1 ring-teal-200 dark:ring-teal-800" : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 hover:border-teal-200 dark:hover:border-teal-600 hover:bg-teal-50/30 dark:hover:bg-slate-800"}`}>
                                                <div className="mb-1.5">
                                                    <AppIcon name={t.icon} size={26} />
                                                </div>
                                                <div className="font-bold text-sm text-slate-800 dark:text-slate-100">{t.label}</div>
                                                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">{t.desc}</div>
                                            </button>
                                        ))}
                                    </div>
                                    <button type="button" onClick={() => setIsSensitive(!isSensitive)}
                                        className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border-2 text-left transition-all ${isSensitive ? "border-amber-300 dark:border-amber-600 bg-amber-50/80 dark:bg-amber-950/40 ring-1 ring-amber-200 dark:ring-amber-800" : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 hover:border-amber-200 dark:hover:border-amber-700"}`}>
                                        <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${isSensitive ? "bg-amber-500 border-amber-500" : "border-slate-300 dark:border-slate-600"}`}>
                                            {isSensitive && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                                        </div>
                                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                                            <span>Kulit saya rentan Kemerahan / Sensitif</span>
                                            <AppIcon name="thermometer" size={16} />
                                        </span>
                                    </button>
                                    <button type="button" onClick={() => setHasBarrierCondition(!hasBarrierCondition)}
                                        className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border-2 text-left transition-all ${hasBarrierCondition ? "border-rose-300 dark:border-rose-600 bg-rose-50/80 dark:bg-rose-950/40 ring-1 ring-rose-200 dark:ring-rose-800" : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 hover:border-rose-200 dark:hover:border-rose-700"}`}>
                                        <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${hasBarrierCondition ? "bg-rose-500 border-rose-500" : "border-slate-300 dark:border-slate-600"}`}>
                                            {hasBarrierCondition && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                                        </div>
                                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                                            <span>Riwayat Eksim / Dermatitis Atopik / Rosacea</span>
                                            <AppIcon name="bandage" size={16} />
                                        </span>
                                    </button>
                                    <div className="space-y-2 pt-1">
                                        <p className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                                            <span>Status Kehamilan &amp; Menyusui</span>
                                            <AppIcon name="pregnant" size={15} />
                                        </p>
                                        <div className="grid grid-cols-2 gap-2">
                                            {PREGNANCY_OPTIONS.map((opt) => {
                                                const isSelected = pregnancyStatus === opt.id;
                                                return (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        onClick={() => setPregnancyStatus(opt.id)}
                                                        className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                                                            isSelected
                                                                ? opt.id === "NONE"
                                                                    ? "border-teal-400 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 ring-1 ring-teal-200 dark:ring-teal-800"
                                                                    : "border-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200 dark:ring-indigo-800"
                                                                : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-indigo-200 dark:hover:border-indigo-700"
                                                        }`}
                                                    >
                                                        <AppIcon name={opt.icon} size={15} />
                                                        <span>{opt.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </motion.div>
                            )}

                            {/* STEP 3 — Tingkat Keparahan */}
                            {step === 2 && (
                                <motion.div key="s2" custom={direction} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.3 }} className="flex flex-col gap-4 flex-1">
                                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Bagaimana kondisi jerawat kulitmu saat ini?</p>
                                    <div className="space-y-3">
                                        {SEVERITY_OPTIONS.map((opt) => {
                                            const isSelected = severity === opt.id;
                                            return (
                                                <button key={opt.id} type="button" onClick={() => setSeverity(opt.id)}
                                                    className={`w-full flex items-center gap-4 p-4 rounded-2xl border-2 transition-all active:scale-95 ${isSelected ? `${opt.sel} shadow-md` : `border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 ${opt.hover}`}`}>
                                                    <AppIcon name={opt.icon} size={26} />
                                                    <div className="text-left flex-1">
                                                        <div className="font-bold text-slate-800 dark:text-slate-100 text-sm">{opt.label}</div>
                                                        <div className="text-xs text-slate-500 dark:text-slate-400">{opt.desc}</div>
                                                    </div>
                                                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${isSelected ? `${opt.dot} border-transparent` : "border-slate-300 dark:border-slate-600"}`}>
                                                        {isSelected && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button type="button" onClick={() => setUsingPrescriptionAcneMed(!usingPrescriptionAcneMed)}
                                        className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border-2 text-left transition-all ${usingPrescriptionAcneMed ? "border-violet-300 dark:border-violet-600 bg-violet-50/80 dark:bg-violet-950/40 ring-1 ring-violet-200 dark:ring-violet-800" : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 hover:border-violet-200 dark:hover:border-violet-700"}`}>
                                        <div className={`w-5 h-5 mt-0.5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${usingPrescriptionAcneMed ? "bg-violet-500 border-violet-500" : "border-slate-300 dark:border-slate-600"}`}>
                                            {usingPrescriptionAcneMed && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                                        </div>
                                        <div>
                                            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                                                <span>Sedang memakai obat jerawat resep dokter</span>
                                                <AppIcon name="pill" size={16} />
                                            </div>
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Tretinoin, Adapalene, Benzoyl Peroxide, atau Antibiotik topikal</div>
                                        </div>
                                    </button>
                                </motion.div>
                            )}

                            {/* STEP 4 — Fokus & Alergi */}
                            {step === 3 && (
                                <motion.div key="s3" custom={direction} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.3 }} className="flex flex-col gap-4 flex-1">
                                    <div className="flex justify-between items-center">
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Fokus utama skincare-mu:</p>
                                        <span className={`text-xs font-bold px-2 py-1 rounded-lg ${focuses.length >= 3 ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300" : "bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-300"}`}>{focuses.length}/3</span>
                                    </div>
                                    <p className="text-[11px] text-slate-400 -mt-2">Pilih maksimal 3 agar tidak overload bahan aktif</p>
                                    <div className="grid grid-cols-2 gap-2">
                                        {FOCUS_OPTIONS.map((f) => {
                                            const isSelected = focuses.includes(f.id);
                                            const isDisabled = !isSelected && focuses.length >= 3;
                                            return (
                                                <button key={f.id} type="button" disabled={isDisabled} onClick={() => toggleFocus(f.id)}
                                                    className={`p-3 rounded-2xl border-2 text-left transition-all active:scale-95 ${isSelected ? "border-teal-400 bg-gradient-to-br from-teal-50 to-cyan-50 dark:from-teal-950/50 dark:to-cyan-950/50 shadow-md ring-1 ring-teal-200 dark:ring-teal-800" : isDisabled ? "border-slate-100 dark:border-slate-800 bg-white/40 dark:bg-slate-800/40 opacity-40 cursor-not-allowed" : "border-slate-100 dark:border-slate-700 bg-white/60 dark:bg-slate-800/70 hover:border-teal-200 dark:hover:border-teal-600 hover:bg-teal-50/30 dark:hover:bg-slate-800"}`}>
                                                    <div className="mb-1.5">
                                                        <AppIcon name={f.icon} size={22} />
                                                    </div>
                                                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-tight">{f.id}</div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="space-y-2 mt-1">
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">Alergi Bahan <span className="font-normal text-slate-400">(Opsional)</span></label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {QUICK_ALLERGY_CHIPS.map((chip) => {
                                                const active = hasAllergyToken(allergies, chip.tokenValue);
                                                return (
                                                    <button
                                                        key={chip.id}
                                                        type="button"
                                                        title={chip.hint}
                                                        onClick={() => setAllergies((prev) => toggleAllergyToken(prev, chip.tokenValue))}
                                                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all active:scale-95 flex items-center gap-1 ${
                                                            active
                                                                ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                                                                : "bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400"
                                                        }`}
                                                    >
                                                        {active ? <Check className="w-3 h-3" strokeWidth={3} /> : <Plus className="w-3 h-3" strokeWidth={2.5} />}
                                                        <span>{chip.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <input type="text" value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Contoh: Fragrance, Essential Oil, Retinol..."
                                            className="w-full px-4 py-3 rounded-2xl premium-input text-slate-800 dark:text-slate-100 font-medium text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500" />
                                    </div>
                                    {error && <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-600 dark:text-red-300">{error}</div>}
                                </motion.div>
                            )}

                        </AnimatePresence>

                        {/* Navigation Buttons */}
                        <div className={`flex gap-3 mt-6 ${step === 0 ? "justify-end" : "justify-between"}`}>
                            {step > 0 && (
                                <button onClick={goPrev} className="px-5 py-3 rounded-2xl border-2 border-teal-100 text-teal-500 font-bold text-sm hover:border-teal-300 hover:bg-teal-50 transition-all btn-press inline-flex items-center gap-1.5">
                                    <ArrowLeft className="w-4 h-4" />
                                    <span>Kembali</span>
                                </button>
                            )}
                            {step < STEPS.length - 1 ? (
                                <button onClick={goNext} disabled={!canProceed}
                                    className="flex-1 py-3 rounded-2xl gradient-btn text-sm disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none inline-flex items-center justify-center gap-1.5">
                                    <span className="relative z-10">Lanjutkan</span>
                                    <ArrowRight className="w-4 h-4 relative z-10" />
                                </button>
                            ) : (
                                <button onClick={handleSubmit} disabled={isLoading || !canProceed}
                                    className="flex-1 py-3 rounded-2xl gradient-btn text-sm disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2">
                                    {isLoading ? (
                                        <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin relative z-10" /> <span className="relative z-10">Menyimpan...</span></>
                                    ) : (
                                        <span className="relative z-10 inline-flex items-center gap-1.5">
                                            <span>Simpan Profil Kulitku</span>
                                            <AppIcon name="sparkles" size={16} />
                                        </span>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <p className="text-center text-xs text-slate-400 mt-6">
                    Sudah punya profil?{" "}
                    <Link href="/profile" className="text-teal-500 font-bold hover:text-teal-700 transition-colors">Lihat Profil Saya</Link>
                </p>
            </div>
        </main>
    );
}
