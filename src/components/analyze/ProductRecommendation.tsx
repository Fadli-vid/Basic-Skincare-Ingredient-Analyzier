// src/components/analyze/ProductRecommendation.tsx
// Rekomendasi Produk V2 — Sadar Konteks Hasil Analisis, SkinTech Approved, Filter Kimia Minimalis & Lengkapi Rutinitas
"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, ChevronRight, RotateCcw, Star } from "lucide-react";
import AppIcon, { type AppIconName } from "@/components/ui/AppIcon";
import ProductDetailModal from "./viewproduk";
import CollapsibleSection from "./CollapsibleSection";
import type {
  AnalyzeAgainPayload,
  AnalyzedSummaryForComparison,
  ChemicalBadges,
  EnrichedRecommendationProduct,
  ProductReviewItem,
  RecommendationResponse,
} from "./types";

interface ProductRecommendationProps {
  recommendationData: RecommendationResponse;
  analyzedSummary?: AnalyzedSummaryForComparison | null;
  aiAlternativeCue?: string | null;
  userIngredients: string;
  onAnalyzeThis: (payload: string | AnalyzeAgainPayload) => void;
  isOpen?: boolean;
  onToggle?: () => void;
}

type FilterTab = "BEST" | "APPROVED" | "SIMILAR" | "COMMUNITY";
type ChemicalFilterKey = keyof ChemicalBadges;

const CHEMICAL_FILTER_CHIPS: {
  key: ChemicalFilterKey;
  label: string;
  icon: AppIconName;
}[] = [
  { key: "fragranceFree", label: "Bebas Pewangi", icon: "herb" },
  { key: "alcoholDenatFree", label: "Bebas Alkohol", icon: "droplet" },
  { key: "sulfateFree", label: "Bebas Sulfat", icon: "bubbles" },
  { key: "pregnancySafe", label: "Ramah Bumil", icon: "pregnant" },
  { key: "nonComedogenic", label: "Non-Komedo", icon: "sparkles" },
  { key: "barrierRich", label: "Kaya Barrier", icon: "shield" },
];

function getScoreBadgeClass(score: number): string {
  if (score >= 90) {
    return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70";
  }
  if (score >= 75) {
    return "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/70";
  }
  if (score >= 60) {
    return "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70";
  }
  return "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70";
}

function getPairingIcon(targetType: string): AppIconName {
  if (targetType === "SUNSCREEN") return "sun";
  if (targetType === "MOISTURIZER") return "droplet";
  return "bubbles";
}

export default function ProductRecommendation({
  recommendationData,
  analyzedSummary,
  aiAlternativeCue,
  userIngredients,
  onAnalyzeThis,
  isOpen,
  onToggle,
}: ProductRecommendationProps) {
  const [localOpen, setLocalOpen] = useState(true);
  const sectionOpen = isOpen !== undefined ? isOpen : localOpen;
  const handleToggle = onToggle ?? (() => setLocalOpen((prev) => !prev));

  const [addedReviewsByProduct, setAddedReviewsByProduct] = useState<
    Record<string, ProductReviewItem[]>
  >({});
  const [selectedProduct, setSelectedProduct] =
    useState<EnrichedRecommendationProduct | null>(null);
  const [selectedIsCrossCategory, setSelectedIsCrossCategory] = useState(false);

  const [activeTab, setActiveTab] = useState<FilterTab>("BEST");
  const [activeChemFilters, setActiveChemFilters] = useState<ChemicalFilterKey[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const isUpgradeMode = recommendationData.contextMode === "UPGRADE_SAFER";
  const trimmedAiCue = aiAlternativeCue?.trim() || null;

  const enrichWithLocalReviews = (
    list: EnrichedRecommendationProduct[]
  ): EnrichedRecommendationProduct[] =>
    list.map((p) => {
      const extra = addedReviewsByProduct[p.id];
      if (!extra || extra.length === 0) return p;
      const updatedReviews = [...extra, ...p.reviews];
      const newAvgRating =
        updatedReviews.reduce((acc, r) => acc + r.rating, 0) /
        updatedReviews.length;
      return {
        ...p,
        reviews: updatedReviews,
        rating: newAvgRating,
        reviewCount: updatedReviews.length,
      };
    });

  const localProducts = useMemo(
    () => enrichWithLocalReviews(recommendationData.items || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recommendationData.items, addedReviewsByProduct]
  );

  const localComplementaryItems = useMemo(
    () => enrichWithLocalReviews(recommendationData.complementaryRoutine?.items || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recommendationData.complementaryRoutine, addedReviewsByProduct]
  );

  const handleReviewAdded = (newReview: ProductReviewItem) => {
    if (!selectedProduct) return;
    const prodId = selectedProduct.id;
    setAddedReviewsByProduct((prev) => ({
      ...prev,
      [prodId]: [newReview, ...(prev[prodId] || [])],
    }));
  };

  const toggleChemFilter = (key: ChemicalFilterKey) => {
    setActiveChemFilters((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
    setCurrentPage(1);
  };

  // Hitung daftar per tab (Opsi A Self-Exclusion: produk identik hanya tampil di tab SIMILAR)
  const tabDatasets = useMemo(() => {
    const safeAlternatives = localProducts.filter(
      (p) => !p.isSameAsAnalyzed && p.safetyScore > 0
    );

    const best = [...safeAlternatives].sort(
      (a, b) => (b.finalRankScore ?? 0) - (a.finalRankScore ?? 0)
    );

    const approved = safeAlternatives
      .filter((p) => p.skinTechApproval?.approved)
      .sort((a, b) => (b.finalRankScore ?? 0) - (a.finalRankScore ?? 0));

    const similar = localProducts
      .filter((p) => p.similarity >= 15 || p.isSameAsAnalyzed)
      .sort((a, b) => {
        if (b.similarity !== a.similarity) return b.similarity - a.similarity;
        return (b.finalRankScore ?? 0) - (a.finalRankScore ?? 0);
      });

    const community = [...safeAlternatives].sort((a, b) => {
      const aPinEligible = a.isPinKreator && a.safetyScore >= 75;
      const bPinEligible = b.isPinKreator && b.safetyScore >= 75;
      if (aPinEligible !== bPinEligible) return aPinEligible ? -1 : 1;
      const bayesA = a.bayesianRating ?? a.rating;
      const bayesB = b.bayesianRating ?? b.rating;
      if (bayesB !== bayesA) return bayesB - bayesA;
      return (b.finalRankScore ?? 0) - (a.finalRankScore ?? 0);
    });

    return { BEST: best, APPROVED: approved, SIMILAR: similar, COMMUNITY: community };
  }, [localProducts]);

  // Filter kimia V6.2 diterapkan pada tab aktif
  const filteredProducts = useMemo(() => {
    const base = tabDatasets[activeTab];
    if (activeChemFilters.length === 0) return base;
    return base.filter((p) => {
      if (!p.chemicalBadges) return false;
      return activeChemFilters.every((key) => p.chemicalBadges?.[key]);
    });
  }, [tabDatasets, activeTab, activeChemFilters]);

  // Chip filter kimia yang relevan (hanya tampilkan yang memiliki >0 produk di tab aktif)
  const availableChemChips = useMemo(() => {
    const base = tabDatasets[activeTab];
    return CHEMICAL_FILTER_CHIPS.filter((chip) =>
      base.some((p) => p.chemicalBadges?.[chip.key])
    );
  }, [tabDatasets, activeTab]);

  const approvedTotalCount = tabDatasets.APPROVED.length;
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);
  const currentItems = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const FILTER_TABS: {
    key: FilterTab;
    label: string;
    icon: AppIconName;
    desc: string;
    count: number;
  }[] = [
    {
      key: "BEST",
      label: isUpgradeMode ? "Alternatif Lebih Aman" : "Terbaik Untukmu",
      icon: isUpgradeMode ? "shield" : "target",
      desc: isUpgradeMode
        ? "Diurutkan berdasarkan skor keamanan lebih tinggi & bebas bahan pemicu di produkmu"
        : "Peringkat klinis V6.2 paling aman & selaras dengan 10 parameter profil kulitmu",
      count: tabDatasets.BEST.length,
    },
    {
      key: "APPROVED",
      label: "SkinTech Approved",
      icon: "check",
      desc: "Lulus 5 syarat ketat keamanan klinis berbasis 30 jurnal untuk profil kulitmu",
      count: tabDatasets.APPROVED.length,
    },
    {
      key: "SIMILAR",
      label: "Formula Serupa",
      icon: "dna",
      desc: "Kemiripan berbasis bahan aktif utama (Active-Weighted Similarity)",
      count: tabDatasets.SIMILAR.length,
    },
    {
      key: "COMMUNITY",
      label: "Ulasan & Kreator",
      icon: "star",
      desc: "Peringkat ulasan komunitas (Bayesian Rating) & kurasi kreator yang aman",
      count: tabDatasets.COMMUNITY.length,
    },
  ];

  const activeTabMeta = FILTER_TABS.find((t) => t.key === activeTab);

  if (localProducts.length === 0 && localComplementaryItems.length === 0) {
    return null;
  }

  return (
    <div className="relative">
      {/* === MODAL DETAIL PRODUK === */}
      <AnimatePresence>
        {selectedProduct && (
          <ProductDetailModal
            product={selectedProduct}
            analyzedSummary={selectedIsCrossCategory ? null : analyzedSummary}
            userIngredients={userIngredients}
            onClose={() => {
              setSelectedProduct(null);
              setSelectedIsCrossCategory(false);
            }}
            onAnalyzeThis={onAnalyzeThis}
            onReviewAdded={handleReviewAdded}
            showSimilarity={!selectedIsCrossCategory && activeTab === "SIMILAR"}
          />
        )}
      </AnimatePresence>

      {/* === SEKSI REKOMENDASI V2 (COLLAPSIBLE) === */}
      <CollapsibleSection
        id="section-recommendations"
        title="Rekomendasi & Alternatif Produk"
        subtitle={activeTabMeta?.desc || "Rekomendasi terpersonalisasi berbasis Mesin Klinis V6.2"}
        icon={<AppIcon name="shoppingBags" size={20} />}
        isOpen={sectionOpen}
        onToggle={handleToggle}
        tone="neutral"
        badges={
          <div className="flex items-center gap-1.5 flex-wrap">
            {approvedTotalCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <AppIcon name="shield" size={11} /> {approvedTotalCount} SkinTech Approved
              </span>
            )}
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {tabDatasets.BEST.length} Alternatif
            </span>
          </div>
        }
        contentClassName="p-3 sm:p-5 lg:p-6 space-y-4 sm:space-y-5"
      >
        {/* BANNER KONTEKS RINGKAS (KHUSUS MODE UPGRADE_SAFER, DIPERKAYA KRITERIA AI-HYBRID) */}
        {isUpgradeMode && recommendationData.contextBanner ? (
          <div className="p-3 sm:p-3.5 rounded-xl bg-teal-50/75 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/70 flex items-start gap-2.5">
            <AppIcon name="shield" size={18} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs font-black text-teal-900 dark:text-teal-200 leading-snug">
                  {recommendationData.contextBanner.title}
                </p>
                {trimmedAiCue && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-indigo-100/90 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70">
                    <AppIcon name="robot" size={10} /> AI-Hybrid
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-teal-800/85 dark:text-teal-300/85 mt-0.5 leading-relaxed">
                {trimmedAiCue || recommendationData.contextBanner.subtitle}
              </p>
            </div>
          </div>
        ) : trimmedAiCue ? (
          <div className="px-3 py-2 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-800/60 flex items-start gap-2">
            <AppIcon name="sparkles" size={14} className="shrink-0 mt-0.5" />
            <p className="text-[11px] font-medium text-indigo-900/90 dark:text-indigo-200/90 leading-snug">
              <span className="font-black">Saran Pencarian AI-Hybrid: </span>
              {trimmedAiCue}
            </p>
          </div>
        ) : null}

        {/* 4 TAB ADAPTIF BERSIH */}
        <div
          className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        >
          {FILTER_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setCurrentPage(1);
                }}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-sm"
                    : "bg-white dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                }`}
              >
                <AppIcon name={tab.icon} size={14} />
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* QUICK CHEMICAL FILTER CHIPS (MOBILE: RAPI 3 KOLOM x 2 BARIS | DESKTOP: FLEX WRAP) */}
        {availableChemChips.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:flex-wrap">
            {availableChemChips.map((chip) => {
              const active = activeChemFilters.includes(chip.key);
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => toggleChemFilter(chip.key)}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1 px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-bold border transition-colors cursor-pointer min-w-0 ${
                    active
                      ? "bg-teal-600 text-white border-teal-600 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  {active ? (
                    <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                  ) : (
                    <AppIcon name={chip.icon} size={12} className="shrink-0" />
                  )}
                  <span className="truncate">{chip.label}</span>
                </button>
              );
            })}
            {activeChemFilters.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveChemFilters([]);
                  setCurrentPage(1);
                }}
                className="col-span-3 sm:col-span-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset Filter
              </button>
            )}
          </div>
        )}

        {/* GRID PRODUK REKOMENDASI (MINIMALIS) */}
        {currentItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center bg-slate-50/70 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <AppIcon name="package" size={34} className="mb-2.5 grayscale opacity-40" />
            <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm font-bold">
              {activeChemFilters.length > 0
                ? "Tidak ada produk yang memenuhi kombinasi filter kimia ini."
                : activeTab === "APPROVED"
                  ? "Belum ada produk di kategori ini yang lulus seluruh 5 syarat ketat SkinTech Approved untuk profilmu."
                  : activeTab === "SIMILAR"
                    ? "Belum ada produk dengan kemiripan bahan aktif ≥ 15%."
                    : "Belum ada alternatif aman yang tersedia untuk kategori ini."}
            </p>
            {activeChemFilters.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveChemFilters([])}
                className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 transition-opacity"
              >
                Hapus Filter Kimia
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {currentItems.map((product, idx) => {
              const isApproved = Boolean(product.skinTechApproval?.approved);
              const isCurrent = Boolean(product.isSameAsAnalyzed);
              const isCreatorPick =
                product.isPinKreator &&
                activeTab === "COMMUNITY" &&
                product.safetyScore >= 75;
              const primaryReason = product.reasons?.[0] || null;
              const safetyDelta = product.comparison?.safetyDelta ?? 0;

              return (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.02 }}
                  onClick={() => {
                    setSelectedProduct(product);
                    setSelectedIsCrossCategory(false);
                  }}
                  className={`flex flex-col rounded-2xl overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer group relative h-full ${
                    isApproved
                      ? "bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-emerald-800/70 hover:border-emerald-400 dark:hover:border-emerald-600"
                      : isCreatorPick
                        ? "bg-gradient-to-b from-amber-50/60 to-white dark:from-amber-950/20 dark:to-slate-900 border border-amber-200 dark:border-amber-800/70"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700"
                  }`}
                >
                  {/* MAKSIMAL 1 BADGE UTAMA DI SUDUT GAMBAR (BERSIH & MINIMALIS) */}
                  {isCurrent ? (
                    <div className="absolute top-2 left-2 z-10 bg-slate-900/85 dark:bg-slate-800/90 text-white text-[9px] font-black px-2 py-0.5 rounded-md shadow-xs">
                      Sedang Dianalisis
                    </div>
                  ) : isApproved ? (
                    <div className="absolute top-2 left-2 z-10 bg-emerald-600 text-white text-[9px] font-black px-2 py-0.5 rounded-md shadow-xs inline-flex items-center gap-1">
                      <Check className="w-2.5 h-2.5" strokeWidth={3} /> SkinTech Approved
                    </div>
                  ) : isCreatorPick ? (
                    <div className="absolute top-2 left-2 z-10 bg-amber-500 text-white text-[9px] font-black px-2 py-0.5 rounded-md shadow-xs inline-flex items-center gap-1">
                      <AppIcon name="crown" size={10} /> Kreator
                    </div>
                  ) : activeTab === "SIMILAR" ? (
                    <div className="absolute top-2 left-2 z-10 bg-slate-900/80 text-white text-[9px] font-black px-2 py-0.5 rounded-md shadow-xs">
                      {product.similarity}% Mirip
                    </div>
                  ) : null}

                  {/* GAMBAR PRODUK */}
                  <div className="w-full aspect-square relative flex items-center justify-center p-3 bg-slate-50/80 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-800">
                    <img
                      src={product.gambarUrl?.split(",")[0] || ""}
                      alt={product.namaProduk}
                      className="max-w-full max-h-full object-contain mix-blend-multiply dark:mix-blend-normal group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>

                  {/* INFO PRODUK RINGKAS */}
                  <div className="p-3 flex flex-col flex-1 gap-2">
                    <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs line-clamp-2 leading-snug">
                      {product.namaProduk}
                    </h3>

                    {/* 2 SKOR MINI BERSIH (AMAN & COCOK) */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.5 rounded-md border ${getScoreBadgeClass(
                          product.safetyScore
                        )}`}
                      >
                        Aman {product.safetyScore}
                        {isUpgradeMode &&
                          activeTab === "BEST" &&
                          !isCurrent &&
                          safetyDelta >= 10 && (
                            <span className="ml-0.5 text-emerald-600 dark:text-emerald-300">
                              (+{safetyDelta})
                            </span>
                          )}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md border bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700">
                        Cocok {product.matchScore}
                      </span>
                    </div>

                    {/* 1 BARIS ALASAN KLINIS PERSONAL (MINIMALIS) */}
                    {primaryReason && (
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug pl-2 border-l-2 border-teal-400/70 dark:border-teal-600/70">
                        {primaryReason}
                      </p>
                    )}

                    {/* FOOTER */}
                    <div className="pt-2 mt-auto border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        <span className="text-[10px] font-black">
                          {product.rating > 0 ? product.rating.toFixed(1) : "—"}
                        </span>
                        {(product.reviewCount ?? product.reviews?.length ?? 0) > 0 && (
                          <span className="text-[9px] font-semibold text-slate-400 dark:text-slate-500">
                            ({product.reviewCount ?? product.reviews?.length})
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-600 dark:text-teal-400 group-hover:underline">
                        Detail
                        <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* PAGINASI */}
        {totalPages > 1 && (
          <div className="flex justify-center items-center gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              {[...Array(totalPages)].map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-7 h-7 rounded-lg text-xs font-black transition-all ${
                    currentPage === i + 1
                      ? "bg-slate-900 dark:bg-teal-600 text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700"
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STRIP KOMPAK: LENGKAPI RUTINITASMU (CROSS-CATEGORY CLINICAL PAIRING) */}
        {recommendationData.complementaryRoutine &&
          localComplementaryItems.length > 0 && (
            <div className="pt-4 sm:pt-5 border-t border-dashed border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AppIcon
                    name={getPairingIcon(
                      recommendationData.complementaryRoutine.targetType
                    )}
                    size={18}
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 leading-tight">
                      {recommendationData.complementaryRoutine.title}
                    </h4>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
                      {recommendationData.complementaryRoutine.triggerReason}
                    </p>
                  </div>
                </div>
                {recommendationData.complementaryRoutine.citationCode && (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shrink-0">
                    {recommendationData.complementaryRoutine.citationCode}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {localComplementaryItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedProduct(item);
                      setSelectedIsCrossCategory(true);
                    }}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 hover:border-teal-300 dark:hover:border-teal-700 transition-all text-left cursor-pointer group"
                  >
                    <div className="w-12 h-12 rounded-lg bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 p-1 flex items-center justify-center shrink-0">
                      <img
                        src={item.gambarUrl?.split(",")[0] || ""}
                        alt={item.namaProduk}
                        className="max-w-full max-h-full object-contain mix-blend-multiply dark:mix-blend-normal"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-1 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">
                        {item.namaProduk}
                      </p>
                      <div className="flex items-center gap-1 flex-wrap">
                        {item.skinTechApproval?.approved && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                            <Check className="w-2.5 h-2.5" strokeWidth={3} /> Approved
                          </span>
                        )}
                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400">
                          Aman {item.safetyScore} · Cocok {item.matchScore}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
      </CollapsibleSection>
    </div>
  );
}
