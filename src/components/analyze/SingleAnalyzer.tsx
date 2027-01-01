// src/components/analyze/SingleAnalyzer.tsx
"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronUp, ChevronsDown, ChevronsUp, X } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
// Type-only import (stripped at compile time, no bundle cost)
import type {
  AnalysisSectionKey,
  AnalyzeAgainPayload,
  AnalyzedSummaryForComparison,
  ExpandedSectionsMap,
  FullAnalysisResponse,
  RecommendationResponse,
  UserProfileSummary,
} from "./types";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";

// Dynamic imports — these components only render AFTER analysis completes,
// so they don't need to be in the initial bundle (~400KB savings)
const CompactAnalysisView = dynamic(() => import("./CompactAnalysisView"), {
  ssr: false,
  loading: () => <div className="skeleton w-full h-[260px] rounded-2xl" />,
});
const SingleAnalyzerHasil = dynamic(() => import("./SingleAnalyzerHasil"), {
  ssr: false,
  loading: () => <div className="skeleton w-full h-[200px] rounded-2xl" />,
});
const SingleAnalyzerHasil2 = dynamic(() => import("./SingleAnalyzerHasil2"), {
  ssr: false,
  loading: () => <div className="skeleton w-full h-[300px] rounded-2xl" />,
});
const ProductRecommendation = dynamic(() => import("./ProductRecommendation"), {
  ssr: false,
  loading: () => <div className="skeleton w-full h-[200px] rounded-2xl" />,
});
const OcrMode = dynamic(() => import("./ocrmode"), {
  ssr: false,
});

interface ProductSuggestion {
  id: string;
  namaProduk: string;
  tipeProduk: "FACEWASH" | "MOISTURIZER" | "SUNSCREEN";
  thumbnailUrl: string;
  komposisiAsli: string;
  isPinKreator: boolean;
  ingredientCount: number;
}

const PRODUCT_SEARCH_DEBOUNCE_MS = 500;
const RESULT_VIEW_MODE_STORAGE_KEY = "skintech_result_view_mode";

type ResultViewMode = "COMPACT" | "DETAILED";

const PRODUCT_TYPE_META: Record<string, { label: string; shortLabel: string; icon: AppIconName }> = {
  FACEWASH: { label: "Face Wash", shortLabel: "Wash", icon: "droplet" },
  MOISTURIZER: { label: "Moisturizer", shortLabel: "Moist", icon: "sparkles" },
  SUNSCREEN: { label: "Sunscreen", shortLabel: "SPF", icon: "sun" },
};

const DEFAULT_EXPANDED_SECTIONS: ExpandedSectionsMap = {
  formulation: true,
  clinicalInsights: false,
  highlights: true,
  aiHybrid: true,
  detectedIngredients: false,
  citations: false,
  recommendations: true,
};

// Opsi A Mobile: di Detail Klinis hanya P0 + P1 & Rekomendasi terbuka di awal agar hemat scroll
const MOBILE_EXPANDED_SECTIONS: ExpandedSectionsMap = {
  formulation: false,
  clinicalInsights: false,
  highlights: false,
  aiHybrid: false,
  detectedIngredients: false,
  citations: false,
  recommendations: true,
};

interface SingleAnalyzerProps {
  points?: number | null;
  onPointsChange?: (newPoints: number) => void;
  onResultStateChange?: (
    hasResult: boolean,
    mode?: "FAST" | "HYBRID"
  ) => void;
}

// Helper parsing respons HTTP secara aman agar halaman error HTML (502/504/proxy)
// tidak memicu error mentah "Unexpected token '<', <!DOCTYPE ... is not valid JSON".
async function parseJsonResponseSafely(res: Response): Promise<{
  data: unknown;
  isHtmlError: boolean;
}> {
  const rawText = await res.text();
  if (!rawText.trim()) {
    return { data: null, isHtmlError: false };
  }
  try {
    return { data: JSON.parse(rawText), isHtmlError: false };
  } catch {
    const trimmed = rawText.trimStart().toLowerCase();
    const isHtmlError = trimmed.startsWith("<!doctype") || trimmed.startsWith("<html");
    return { data: null, isHtmlError };
  }
}

export default function SingleAnalyzer({
  points,
  onPointsChange,
  onResultStateChange,
}: SingleAnalyzerProps = {}) {
  const [productName, setProductName] = useState("");
  const [productType, setProductType] = useState("FACEWASH");
  const [ingredients, setIngredients] = useState("");
  const [displayIngredientCount, setDisplayIngredientCount] = useState(0);
  const [analysisMode, setAnalysisMode] = useState<"HYBRID" | "FAST">("FAST");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [costFast, setCostFast] = useState(1);
  const [costHybrid, setCostHybrid] = useState(2);

  // Data Hasil API
  const [result, setResult] = useState<FullAnalysisResponse | null>(null);

  useEffect(() => {
    onResultStateChange?.(Boolean(result), analysisMode);
    return () => {
      onResultStateChange?.(false);
    };
  }, [result, analysisMode, onResultStateChange]);
  const [userProfile, setUserProfile] = useState<UserProfileSummary | null>(null);
  const [recommendationData, setRecommendationData] =
    useState<RecommendationResponse | null>(null);
  const [error, setError] = useState("");

  // Titik Referensi untuk animasi gulir otomatis (Auto-Scroll)
  const resultRef = useRef<HTMLDivElement>(null);
  const [isFormCollapsed, setIsFormCollapsed] = useState(false);
  const [expandedSections, setExpandedSections] = useState<ExpandedSectionsMap>(
    DEFAULT_EXPANDED_SECTIONS
  );
  const [resultViewMode, setResultViewMode] = useState<ResultViewMode>("COMPACT");
  const [isOcrOpen, setIsOcrOpen] = useState(false);

  const handleChangeViewMode = (mode: ResultViewMode) => {
    setResultViewMode(mode);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(RESULT_VIEW_MODE_STORAGE_KEY, mode);
      } catch {
        // Abaikan jika storage tidak tersedia (private mode)
      }
    }
  };

  const handleOpenDetailedFromCompact = (targetElementId?: string) => {
    handleChangeViewMode("DETAILED");
    if (targetElementId === "ai-hybrid-dashboard") {
      setExpandedSections((prev) => ({ ...prev, aiHybrid: true }));
    }
    if (targetElementId) {
      setTimeout(() => {
        const el = document.getElementById(targetElementId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 180);
    }
  };

  // Autocomplete Produk dari Katalog (Debounce 0.5 detik)
  const productBoxRef = useRef<HTMLDivElement>(null);
  const [selectedCatalogProduct, setSelectedCatalogProduct] = useState<{
    id: string;
    namaProduk: string;
  } | null>(null);
  const [productSuggestions, setProductSuggestions] = useState<ProductSuggestion[]>([]);
  const [isSearchingProduct, setIsSearchingProduct] = useState(false);
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const [activeProductIdx, setActiveProductIdx] = useState(0);

  const toggleSection = (key: AnalysisSectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const scrollToSection = (elementId: string, sectionKey?: AnalysisSectionKey) => {
    if (sectionKey) {
      setExpandedSections((prev) => ({ ...prev, [sectionKey]: true }));
    }
    setTimeout(() => {
      const element = document.getElementById(elementId);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 140);
  };

  const handleGoToAiSummary = () => {
    scrollToSection("ai-hybrid-dashboard", "aiHybrid");
  };

  const allSectionsOpen = Object.values(expandedSections).every(Boolean);

  const handleToggleAllSections = () => {
    const nextOpen = !allSectionsOpen;
    setExpandedSections({
      formulation: nextOpen,
      clinicalInsights: nextOpen,
      highlights: nextOpen,
      aiHybrid: nextOpen,
      detectedIngredients: nextOpen,
      citations: nextOpen,
      recommendations: nextOpen,
    });
  };

  const [localPoints, setLocalPoints] = useState<number | null>(null);
  const pointsVal = points !== undefined ? points : localPoints;

  const updatePointsVal = (newPoints: number) => {
    if (onPointsChange) {
      onPointsChange(newPoints);
    } else {
      setLocalPoints(newPoints);
    }
  };

  // Ambil profil pengguna saat pertama kali komponen dimuat
  // + Baca data dari sessionStorage jika datang dari halaman History
  useEffect(() => {
    fetch('/api/profile')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          if (data.skinType) setUserProfile(data);
          else if (data.profile) setUserProfile(data.profile);

          if (typeof data.points === "number") {
            updatePointsVal(data.points);
          }
        }
      })
      .catch(() => console.log("Gagal memuat profil"));

    fetch("/api/admin/subscription/config")
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          if (typeof data.costFast === "number") setCostFast(data.costFast);
          if (typeof data.costHybrid === "number") setCostHybrid(data.costHybrid);
        }
      })
      .catch(() => console.log("Gagal memuat tarif poin"));

    // Pre-fill form dari History page (Analisis Ulang)
    const savedProduct = sessionStorage.getItem("lastAnalysisProduct");
    const savedIngredients = sessionStorage.getItem("lastAnalysisIngredients");
    const savedType = sessionStorage.getItem("lastAnalysisType");

    if (savedIngredients) {
      if (savedProduct) setProductName(savedProduct);
      setIngredients(savedIngredients);
      if (savedType) setProductType(savedType);

      // Bersihkan sessionStorage agar tidak menempel di refresh berikutnya
      sessionStorage.removeItem("lastAnalysisProduct");
      sessionStorage.removeItem("lastAnalysisIngredients");
      sessionStorage.removeItem("lastAnalysisType");
    }
  }, []);

  const handleOCRClick = () => {
    setIsOcrOpen(true);
  };

  const handleOcrResult = (extractedText: string) => {
    setIngredients(extractedText);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingredients.trim()) return;

    // Cek kecukupan kredit poin lokal
    const requiredPoints = analysisMode === "HYBRID" ? costHybrid : costFast;
    if (pointsVal !== null && pointsVal < requiredPoints) {
      setError(`Kredit poin Anda tidak cukup. Anda membutuhkan minimal ${requiredPoints} kredit poin untuk analisis ${analysisMode === "HYBRID" ? "AI Hybrid" : "Sistem Cepat"}. Silakan isi ulang kredit Anda melalui Pengaturan.`);
      return;
    }

    setIsAnalyzing(true);
    setError("");
    setResult(null);
    const isMobileViewport =
      typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
    setExpandedSections(
      isMobileViewport ? MOBILE_EXPANDED_SECTIONS : DEFAULT_EXPANDED_SECTIONS
    );
    // Opsi A: Mulai di Mode Ringkas secara default, namun ingat pilihan Detail Klinis user di browser ini
    if (typeof window !== "undefined") {
      try {
        const savedMode = window.localStorage.getItem(RESULT_VIEW_MODE_STORAGE_KEY);
        setResultViewMode(savedMode === "DETAILED" ? "DETAILED" : "COMPACT");
      } catch {
        setResultViewMode("COMPACT");
      }
    }
    setRecommendationData(null); // Reset rekomendasi lama setiap mulai analisis baru

    try {
      // 1. Jalankan Analisis Utama (Evaluasi Laboratorium Klinis)
      const endpoint = analysisMode === "HYBRID" ? "/api/analyze/ai-hybrid" : "/api/analyze/single";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName,
          productType,
          ingredients,
          productId: selectedCatalogProduct?.id ?? null,
        }),
      });

      const { data: rawResponseData, isHtmlError } = await parseJsonResponseSafely(response);
      const responseData =
        rawResponseData && typeof rawResponseData === "object"
          ? (rawResponseData as FullAnalysisResponse & {
              message?: string;
              pointsCharged?: number;
              remainingPoints?: number;
            })
          : null;

      if (!response.ok) {
        if (responseData?.message) {
          throw new Error(String(responseData.message));
        }
        if (
          isHtmlError ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504
        ) {
          throw new Error(
            "Server analisis sedang sibuk atau melewati batas waktu respons. Kredit Anda tidak terpotong — silakan coba jalankan analisis kembali."
          );
        }
        throw new Error(`Gagal menganalisis (HTTP ${response.status}). Silakan coba lagi.`);
      }

      if (!responseData) {
        throw new Error(
          isHtmlError
            ? "Server analisis mengembalikan respons tidak terduga (timeout gateway). Silakan coba lagi beberapa saat."
            : "Respons hasil analisis kosong atau tidak valid. Silakan coba lagi."
        );
      }

      setResult(responseData);

      // Sinkronkan saldo kredit di state lokal/global sesuai nilai aktual dari server
      if (typeof responseData.remainingPoints === "number") {
        updatePointsVal(responseData.remainingPoints);
      } else if (pointsVal !== null) {
        const deducted =
          typeof responseData.pointsCharged === "number"
            ? responseData.pointsCharged
            : requiredPoints;
        updatePointsVal(Math.max(0, pointsVal - deducted));
      }

      // 2. Jalankan Pencarian Rekomendasi Produk V2 (Sadar Konteks + SkinTech Approved + Pairing Rutinitas)
      const eng = responseData.engineResult;
      const attentionCulprits = (eng.detectedIngredients || [])
        .filter(
          (i) =>
            i.profileHighlight?.role === "ATTENTION" &&
            (i.profileHighlight.severity === "CRITICAL" ||
              i.profileHighlight.severity === "WARNING")
        )
        .map((i) => i.canonicalName || i.name);

      const hasHardGate =
        (eng.safetyFlags || []).some(
          (f) => f.enforcementTier === "HARD_GATE" && f.pointsDeducted > 0
        ) ||
        (eng.regulatoryAlerts || []).some((a) => a.enforcementTier === "HARD_GATE");

      const hasPhotoRisk =
        (eng.matchedRuleIds || []).includes("MR-BPOM-007") ||
        (eng.detectedIngredients || []).some((i) =>
          /\b(glycolic acid|lactic acid|mandelic acid|retinol|retinal|retinaldehyde|adapalene|tretinoin|tazarotene)\b/i.test(
            i.canonicalName || i.name
          )
        );

      const needsSoothingBuffer =
        (eng.safetyFlags || []).some((f) =>
          f.message.toLowerCase().includes("formulasi kurang lembut")
        ) ||
        ((eng.detectedIngredients || []).some((i) => i.type === "HARSH") &&
          (eng.detectedIngredients || []).filter((i) => i.type === "BUFFER").length === 0);

      const resRec = await fetch("/api/analyze/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ingredientsRaw: ingredients,
          productType: productType,
          userProfile: userProfile,
          analyzedContext: {
            productId: selectedCatalogProduct?.id ?? null,
            productName: productName.trim() || null,
            matchScore: eng.matchScore,
            safetyScore: eng.safetyScore,
            attentionCulprits,
            hasHardGate,
            hasPhotoRisk,
            needsSoothingBuffer,
          },
        }),
      });

      if (resRec.ok) {
        const { data: dataRec } = await parseJsonResponseSafely(resRec);
        if (dataRec && typeof dataRec === "object" && !Array.isArray(dataRec) && "items" in dataRec) {
          setRecommendationData(dataRec as RecommendationResponse);
        } else if (Array.isArray(dataRec)) {
          setRecommendationData({
            contextMode: "BEST_FIT",
            contextBanner: null,
            items: dataRec,
            complementaryRoutine: null,
          });
        }
      }

      // Gulir otomatis (Auto-scroll) ke komponen hasil
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);

    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // --- FUNGSI TAHAP 5: DIPANGGIL DARI DALAM JENDELA TIMBUL (MODAL) ---
  const handleAnalyzeThis = (payload: string | AnalyzeAgainPayload) => {
    if (typeof payload === "string") {
      setIngredients(payload);
    } else {
      setIngredients(payload.komposisiAsli);
      if (payload.namaProduk) setProductName(payload.namaProduk);
      if (payload.tipeProduk) setProductType(payload.tipeProduk);
    }
    setSelectedCatalogProduct(null);
    setIsFormCollapsed(false);
    setResult(null); // Tutup hasil lama
    setRecommendationData(null); // Tutup rekomendasi lama
    window.scrollTo({ top: 0, behavior: "smooth" }); // Gulir ke atas secara mulus
  };

  // Debounce pencarian rekomendasi produk (0.5 detik)
  useEffect(() => {
    const query = productName.trim();
    const isExactSelected =
      selectedCatalogProduct &&
      selectedCatalogProduct.namaProduk.trim().toLowerCase() === query.toLowerCase();

    if (!isProductDropdownOpen || query.length < 2 || isExactSelected) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingProduct(true);
      try {
        const res = await fetch(
          `/api/products/search?q=${encodeURIComponent(query)}&limit=8`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          setProductSuggestions(Array.isArray(json.items) ? json.items : []);
          setActiveProductIdx(0);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingProduct(false);
        }
      }
    }, PRODUCT_SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [productName, isProductDropdownOpen, selectedCatalogProduct]);

  // Tutup dropdown saat klik di luar kotak input produk
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (productBoxRef.current && !productBoxRef.current.contains(e.target as Node)) {
        setIsProductDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const handleSelectCatalogProduct = (item: ProductSuggestion) => {
    setSelectedCatalogProduct({ id: item.id, namaProduk: item.namaProduk });
    setProductName(item.namaProduk);
    setProductType(item.tipeProduk);
    setIngredients(item.komposisiAsli);
    setProductSuggestions([]);
    setIsProductDropdownOpen(false);
  };

  const handleProductNameChange = (val: string) => {
    setProductName(val);
    setIsProductDropdownOpen(true);
    if (
      selectedCatalogProduct &&
      val.trim().toLowerCase() !== selectedCatalogProduct.namaProduk.trim().toLowerCase()
    ) {
      setSelectedCatalogProduct(null);
    }
  };

  const showProductSuggestions =
    isProductDropdownOpen &&
    productName.trim().length >= 2 &&
    !selectedCatalogProduct &&
    productSuggestions.length > 0;

  const handleProductKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showProductSuggestions) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveProductIdx((prev) => (prev + 1) % productSuggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveProductIdx(
        (prev) => (prev - 1 + productSuggestions.length) % productSuggestions.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = productSuggestions[activeProductIdx];
      if (chosen) handleSelectCatalogProduct(chosen);
    } else if (e.key === "Escape") {
      setIsProductDropdownOpen(false);
    }
  };

  // Debouncing penghitungan bahan agar pengetikan di desktop tidak lag
  useEffect(() => {
    const timer = setTimeout(() => {
      setDisplayIngredientCount(ekstrakDaftarBahan(ingredients).length);
    }, 300);

    return () => clearTimeout(timer);
  }, [ingredients]);

  const hasClinicalInsights = Boolean(
    result &&
    ((result.engineResult.uvFilterSummary &&
      result.engineResult.uvFilterSummary.totalDetected > 0) ||
      (result.engineResult.allergenSummary &&
        (result.engineResult.allergenSummary.hasHighSensitizer ||
          result.engineResult.allergenSummary.parabenFactNote ||
          result.engineResult.allergenSummary.secondaryAllergens.length > 0)) ||
      (result.engineResult.regulatoryAlerts &&
        result.engineResult.regulatoryAlerts.some(
          (a) => a.enforcementTier !== "HARD_GATE"
        )))
  );

  const hasFormulationFocus = Boolean(
    result &&
    (result.engineResult.primaryProductFocus ||
      (result.engineResult.secondaryProductFocuses &&
        result.engineResult.secondaryProductFocuses.length > 0))
  );

  const hasHighlights = Boolean(
    result &&
    result.engineResult.detectedIngredients.some(
      (i) => i.type === "HARSH" || i.type === "TOXIC" || i.isKeyActive || i.type === "BUFFER"
    )
  );

  return (
    <div className="w-full max-w-7xl mx-auto space-y-3.5 sm:space-y-6 pb-4">

      {/* === KOTAK FORMULIR (TETAP TERBUKA DEFAULT + COLLAPSE MANUAL) === */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-6 lg:p-7 rounded-2xl sm:rounded-[1.75rem] shadow-sm border border-slate-200 dark:border-slate-700 relative">
        <div
          className={`relative z-10 flex gap-2.5 sm:gap-4 ${isFormCollapsed
              ? "flex-row items-center justify-between mb-0 pb-0"
              : "flex-col lg:flex-row lg:items-center justify-between mb-4 sm:mb-6 border-b border-slate-100 dark:border-slate-800 pb-3.5 sm:pb-5"
            }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
            <span className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-black text-xs sm:text-base px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">01</span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">Formulir Analisis Klinis</h2>
              {isFormCollapsed ? (
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium truncate flex items-center gap-1">
                  <span className="truncate">{productName.trim() || "Produk Tanpa Nama"}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {PRODUCT_TYPE_META[productType] && (
                      <AppIcon name={PRODUCT_TYPE_META[productType].icon} size={13} />
                    )}
                    {PRODUCT_TYPE_META[productType]?.label || productType}
                  </span>
                  <span>·</span>
                  <span className="shrink-0">{displayIngredientCount} bahan</span>
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 font-medium hidden sm:block">Masukkan komposisi produk untuk dievaluasi sistem</p>
              )}
            </div>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-1.5 shrink-0">
            <div className="flex items-center justify-end gap-2">
              {!isFormCollapsed && (
                <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-50 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-inner flex-1 sm:flex-none sm:w-fit">
                  <button
                    type="button"
                    onClick={() => setAnalysisMode("FAST")}
                    className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs font-bold rounded-lg transition-all inline-flex items-center justify-center gap-1 ${analysisMode === "FAST" ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200 dark:border-slate-700" : "text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"}`}
                    title={`Biaya: ${costFast} Kredit`}
                  >
                    <AppIcon name="bolt" size={14} />
                    <span className="sm:hidden">Cepat ({costFast})</span>
                    <span className="hidden sm:inline">Sistem Cepat ({costFast} Poin)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnalysisMode("HYBRID")}
                    className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs font-bold rounded-lg transition-all inline-flex items-center justify-center gap-1 ${analysisMode === "HYBRID" ? "bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-sm border border-slate-200 dark:border-slate-700" : "text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"}`}
                    title={`Biaya: ${costHybrid} Kredit`}
                  >
                    <AppIcon name="robot" size={14} />
                    <span className="sm:hidden">Hybrid ({costHybrid})</span>
                    <span className="hidden sm:inline">AI Hybrid ({costHybrid} Poin)</span>
                  </button>
                </div>
              )}

              {result && (
                <button
                  type="button"
                  onClick={() => setIsFormCollapsed((prev) => !prev)}
                  title={isFormCollapsed ? "Buka Form" : "Ringkas Form"}
                  aria-label={isFormCollapsed ? "Buka Form" : "Ringkas Form"}
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center shrink-0"
                >
                  <ChevronUp
                    className={`w-4 h-4 transition-transform duration-200 ${isFormCollapsed ? "rotate-180" : ""}`}
                    strokeWidth={2.5}
                  />
                </button>
              )}
            </div>

            {!isFormCollapsed && pointsVal !== null && (
              <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 text-right">
                Saldo: <span className="text-amber-600 dark:text-amber-400 font-extrabold inline-flex items-center gap-1 align-middle"><img src="/wallet.png" alt="Poin" className="w-3.5 h-3.5 object-contain" /> {pointsVal} Kredit</span>
              </div>
            )}
          </div>
        </div>

        {!isFormCollapsed && (
          <form onSubmit={handleAnalyze} className="space-y-5 sm:space-y-6 relative z-10">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8">
              <div ref={productBoxRef} className="relative">
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-3">
                  Nama Produk <span className="text-slate-400 dark:text-slate-500 font-normal">(opsional)</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => handleProductNameChange(e.target.value)}
                    onFocus={() => setIsProductDropdownOpen(true)}
                    onKeyDown={handleProductKeyDown}
                    autoComplete="off"
                    placeholder="Contoh: laboré (ketik untuk cari produk di katalog)"
                    className="w-full px-5 pr-10 py-4 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-bold focus:bg-white dark:focus:bg-slate-800/90 focus:outline-none focus:border-slate-800 dark:focus:border-teal-500 transition-all text-sm shadow-sm"
                  />
                  {isSearchingProduct && !selectedCatalogProduct && (
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                  )}
                  {selectedCatalogProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCatalogProduct(null);
                        setProductName("");
                      }}
                      title="Lepas pilihan produk katalog"
                      aria-label="Lepas pilihan produk katalog"
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {selectedCatalogProduct && (
                  <p className="mt-2 text-[11px] font-bold text-teal-600 dark:text-teal-400 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" /> Klasifikasi &amp; komposisi diisi otomatis dari katalog
                  </p>
                )}

                {showProductSuggestions && (
                  <div className="absolute left-0 right-0 z-40 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Produk Tersedia di Katalog
                      </span>
                      <span className="text-[10px] font-semibold text-teal-600 dark:text-teal-400">
                        Klik untuk isi otomatis
                      </span>
                    </div>
                    <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {productSuggestions.map((item, idx) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectCatalogProduct(item);
                            }}
                            onMouseEnter={() => setActiveProductIdx(idx)}
                            className={`w-full text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors ${idx === activeProductIdx
                              ? "bg-teal-50/70 dark:bg-teal-950/40"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                              }`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex shrink-0 items-center justify-center p-0.5">
                              {item.thumbnailUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.namaProduk}
                                  loading="lazy"
                                  className="max-w-full max-h-full object-contain"
                                />
                              ) : (
                                <AppIcon name="lotion" size={20} />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                                <span className="truncate">{item.namaProduk}</span>
                                {item.isPinKreator && (
                                  <span className="shrink-0 inline-flex items-center bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded border border-amber-200/70 dark:border-amber-800">
                                    <AppIcon name="pin" size={11} />
                                  </span>
                                )}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  {PRODUCT_TYPE_META[item.tipeProduk] && (
                                    <AppIcon name={PRODUCT_TYPE_META[item.tipeProduk].icon} size={12} />
                                  )}
                                  {PRODUCT_TYPE_META[item.tipeProduk]?.label || item.tipeProduk}
                                </span>
                                <span>•</span>
                                <span>{item.ingredientCount} bahan</span>
                              </div>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-3">Klasifikasi Produk</label>
                <div className="flex bg-slate-50 dark:bg-slate-800 p-1 sm:p-1.5 rounded-2xl border-2 border-slate-100 dark:border-slate-700 shadow-inner gap-0.5 sm:gap-0">
                  {(["FACEWASH", "MOISTURIZER", "SUNSCREEN"] as const).map((typeId) => {
                    const type = PRODUCT_TYPE_META[typeId];
                    return (
                      <button key={typeId} type="button" onClick={() => setProductType(typeId)} className={`flex-1 py-2 sm:py-3 text-[9px] sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1 sm:gap-2 transition-all duration-300 ${productType === typeId ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-md border border-slate-200 dark:border-slate-700" : "text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"}`}>
                        <AppIcon name={type.icon} size={16} />
                        <span className="sm:hidden">{type.shortLabel}</span>
                        <span className="hidden sm:inline">{type.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3 gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <label className="block text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-0 shrink-0">Komposisi <span className="text-rose-500">*</span></label>
                  <div className="group relative flex items-center justify-center shrink-0">
                    <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-black flex items-center justify-center cursor-help transition-colors group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/50 group-hover:text-indigo-600 dark:group-hover:text-indigo-300">?</span>
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 sm:w-64 p-2.5 sm:p-3 bg-slate-800 dark:bg-slate-950 text-slate-200 text-[10px] sm:text-[11px] font-medium rounded-xl shadow-xl border border-slate-700 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 leading-relaxed pointer-events-none">
                      Masukkan daftar bahan yang dipisahkan dengan koma (,). Dapatkan data ini dari label kemasan produk.
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-800 dark:border-t-slate-950"></div>
                    </div>
                  </div>
                </div>
                <button type="button" onClick={handleOCRClick} className="text-[10px] sm:text-xs flex items-center gap-1.5 sm:gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 font-bold shadow-sm transition-all active:scale-95 shrink-0">
                  <AppIcon name="camera" size={15} /> <span className="hidden sm:inline">Pindai Label</span><span className="sm:hidden">Pindai</span>
                </button>
              </div>
              <textarea rows={6} required value={ingredients} onChange={(e) => setIngredients(e.target.value)} placeholder="Paste daftar ingredients di sini, pisahkan dengan koma..." className="w-full px-5 py-4 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium focus:bg-white dark:focus:bg-slate-800/90 focus:outline-none focus:border-slate-800 dark:focus:border-teal-500 transition-all text-sm resize-none shadow-inner leading-relaxed" />
              {ingredients.trim().length > 0 && (
                <p className="text-xs font-bold text-slate-400 dark:text-slate-400 mt-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> {displayIngredientCount} bahan terdeteksi dari teks
                </p>
              )}
            </div>

            <button type="submit" disabled={isAnalyzing || !ingredients.trim()} className="w-full py-3 sm:py-4 bg-[#111827] dark:bg-teal-600 text-white font-bold rounded-2xl hover:bg-black dark:hover:bg-teal-500 transition-all disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:shadow-none flex items-center justify-center gap-2 sm:gap-3 shadow-lg shadow-slate-900/20 dark:shadow-teal-950/30 text-sm sm:text-base tracking-wide relative overflow-hidden">
              {isAnalyzing ? (
                <>
                  <svg className="animate-spin h-4 w-4 sm:h-5 sm:w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <span className="sm:hidden">Memproses...</span>
                  <span className="hidden sm:inline">Memproses Data Lab...</span>
                </>
              ) : (
                <><AppIcon name="testTube" size={18} /> <span className="sm:hidden">Jalankan Analisis</span><span className="hidden sm:inline">Jalankan Analisis Laboratorium</span></>
              )}
            </button>
          </form>
        )}
        {error && <div className="mt-6 p-4 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 rounded-2xl text-sm font-bold border border-rose-100 dark:border-rose-800/60">{error}</div>}
      </div>

      {/* === AREA HASIL (HASIL ANALISIS & REKOMENDASI) === */}
      {result && !isAnalyzing && (
        <div ref={resultRef} className="animate-in fade-in zoom-in-95 duration-500 scroll-mt-40 pt-1 sm:pt-2 space-y-3.5 sm:space-y-5">

          {/* SEGMENTED TOGGLE: RINGKAS (DEFAULT) vs DETAIL KLINIS (MOBILE-FIRST FULL WIDTH) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Mode tampilan hasil analisis"
              className="grid grid-cols-2 sm:inline-grid bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-1 rounded-2xl shadow-xs w-full sm:w-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={resultViewMode === "COMPACT"}
                onClick={() => handleChangeViewMode("COMPACT")}
                className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-xl text-xs font-black transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  resultViewMode === "COMPACT"
                    ? "bg-slate-900 dark:bg-teal-600 text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <AppIcon name="bolt" size={14} />
                <span>Ringkas</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={resultViewMode === "DETAILED"}
                onClick={() => handleChangeViewMode("DETAILED")}
                className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-xl text-xs font-black transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  resultViewMode === "DETAILED"
                    ? "bg-slate-900 dark:bg-teal-600 text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <AppIcon name="microscope" size={14} />
                <span>Detail Klinis</span>
              </button>
            </div>
            <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {resultViewMode === "COMPACT"
                ? "Menampilkan skor, kelebihan & kekurangan, saran utama, dan rekomendasi produk."
                : "Menampilkan bedah laboratorium lengkap, daftar INCI zona 1%, & rujukan jurnal."}
            </p>
          </div>

          {resultViewMode === "COMPACT" ? (
            /* MODE RINGKAS (DEFAULT — HEMAT SCROLL, FOKUS INTI) */
            <CompactAnalysisView
              result={result}
              productName={productName}
              productType={productType}
              userProfile={userProfile}
              onOpenDetailed={handleOpenDetailedFromCompact}
            />
          ) : (
            /* MODE DETAIL KLINIS (TAMPILAN LABORATORIUM LENGKAP + QUICK-JUMP) */
            <>
              {/* QUICK-JUMP NAVIGATION BAR (1 BARIS KOMPAK DI MOBILE + STICKY DI DESKTOP) */}
              <div className="relative lg:sticky lg:top-[8.25rem] z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl px-2 py-2 sm:px-3 sm:py-2.5 shadow-sm sm:shadow-md flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2.5">
                <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto min-w-0 flex-1 scrollbar-hide" style={{ scrollbarWidth: "none" }}>
                  <button
                    type="button"
                    onClick={() => scrollToSection("section-scorecard")}
                    className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                  >
                    <AppIcon name="chart" size={14} /> Skor
                  </button>
                  {hasFormulationFocus && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("section-formulation", "formulation")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="target" size={14} /> Formulasi
                    </button>
                  )}
                  {hasClinicalInsights && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("section-clinical-insights", "clinicalInsights")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="testTube" size={14} /> <span className="sm:hidden">Klinis</span><span className="hidden sm:inline">Insight Klinis</span>
                    </button>
                  )}
                  {hasHighlights && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("section-highlights", "highlights")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="scale" size={14} /> <span className="sm:hidden">Sorotan</span><span className="hidden sm:inline">Sorotan Bahan</span>
                    </button>
                  )}
                  {result.aiHybridData && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("ai-hybrid-dashboard", "aiHybrid")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="microscope" size={14} /> <span className="sm:hidden">AI</span><span className="hidden sm:inline">AI Hybrid</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => scrollToSection("section-detected-ingredients", "detectedIngredients")}
                    className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                  >
                    <AppIcon name="clipboard" size={14} /> <span className="sm:hidden">INCI</span><span className="hidden sm:inline">Daftar INCI</span>
                  </button>
                  {result.engineResult.citations && result.engineResult.citations.length > 0 && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("section-citations", "citations")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="books" size={14} /> {result.engineResult.citations.length}
                    </button>
                  )}
                  {recommendationData && recommendationData.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => scrollToSection("section-recommendations", "recommendations")}
                      className="shrink-0 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                    >
                      <AppIcon name="shoppingBags" size={14} /> <span className="sm:hidden">Produk</span><span className="hidden sm:inline">Rekomendasi</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleToggleAllSections}
                  title={allSectionsOpen ? "Ringkas semua bagian" : "Buka semua detail"}
                  aria-label={allSectionsOpen ? "Ringkas semua bagian" : "Buka semua detail"}
                  className="shrink-0 px-2.5 py-1.5 sm:px-3 rounded-xl text-[10px] sm:text-[11px] font-black bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70 transition-colors inline-flex items-center gap-1"
                >
                  {allSectionsOpen ? <ChevronsUp className="w-3.5 h-3.5" /> : <ChevronsDown className="w-3.5 h-3.5" />}
                  <span className="sm:hidden">{allSectionsOpen ? "Tutup" : "Semua"}</span>
                  <span className="hidden sm:inline">{allSectionsOpen ? "Tutup Semua" : "Buka Semua"}</span>
                </button>
              </div>

              {/* BAGIAN A: Evaluasi Klinis (P0 Critical Banner + P1 Hero Scorecard + P2-P6 Terstruktur) */}
              <div className="space-y-3 sm:space-y-5">
                <SingleAnalyzerHasil
                  result={result}
                  userProfile={userProfile}
                  onGoToAiSummary={handleGoToAiSummary}
                />
                <SingleAnalyzerHasil2
                  result={result}
                  expandedSections={expandedSections}
                  onToggleSection={toggleSection}
                />
              </div>
            </>
          )}

          {/* BAGIAN B: Katalog Rekomendasi V2 (Selalu Tampil di Mode Ringkas maupun Detail Klinis) */}
          {recommendationData &&
            (recommendationData.items.length > 0 ||
              (recommendationData.complementaryRoutine?.items.length ?? 0) > 0) && (
              <div className="pt-1 sm:pt-2">
                <ProductRecommendation
                  recommendationData={recommendationData}
                  analyzedSummary={
                    {
                      productName: productName.trim() || "Produk yang Dianalisis",
                      productType,
                      matchScore: result.engineResult.matchScore,
                      safetyScore: result.engineResult.safetyScore,
                    } satisfies AnalyzedSummaryForComparison
                  }
                  aiAlternativeCue={
                    result.engineResult.safetyScore < 80 ||
                    result.engineResult.matchScore < 80
                      ? (result.aiHybridData?.compactInsights
                          ?.alternativeSearchCue ?? null)
                      : null
                  }
                  userIngredients={ingredients}
                  onAnalyzeThis={handleAnalyzeThis}
                  isOpen={expandedSections.recommendations}
                  onToggle={() => toggleSection("recommendations")}
                />
              </div>
            )}
        </div>
      )}

      {/* Modal OCR */}
      <OcrMode
        isOpen={isOcrOpen}
        onClose={() => setIsOcrOpen(false)}
        onResult={handleOcrResult}
      />
    </div>
  );
}