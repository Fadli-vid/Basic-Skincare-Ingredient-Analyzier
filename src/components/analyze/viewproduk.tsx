// src/components/analyze/viewproduk.tsx
"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useSession } from "next-auth/react";
import { Check, ChevronDown, ChevronUp, MessageCircle, Star, ThumbsUp, X } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";
import type {
  AnalyzeAgainPayload,
  AnalyzedSummaryForComparison,
  EnrichedRecommendationProduct,
  ProductReviewItem,
} from "./types";

interface ProductDetailModalProps {
  product: EnrichedRecommendationProduct;
  analyzedSummary?: AnalyzedSummaryForComparison | null;
  userIngredients: string;
  onClose: () => void;
  onAnalyzeThis: (payload: string | AnalyzeAgainPayload) => void;
  onReviewAdded?: (newReview: ProductReviewItem) => void;
  showSimilarity?: boolean;
}

export default function ProductDetailModal({
  product,
  analyzedSummary,
  userIngredients,
  onClose,
  onAnalyzeThis,
  onReviewAdded,
  showSimilarity = false,
}: ProductDetailModalProps) {
  const { data: session } = useSession();

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [localReviews, setLocalReviews] = useState<ProductReviewItem[]>(product.reviews || []);
  const [filterStar, setFilterStar] = useState<number>(0);
  const [showAllComposition, setShowAllComposition] = useState(false);
  const [showApprovalChecks, setShowApprovalChecks] = useState(false);

  const productImages = product.gambarUrl ? product.gambarUrl.split(',').map((u: string) => u.trim()).filter(Boolean) : [];
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  const getStoreLogo = (url: string) => {
    if (!url) return { name: "Beli Sekarang", icon: "🛒", bg: "bg-rose-500 hover:bg-rose-600 shadow-rose-500/20" };
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.includes("shopee") || lowerUrl.includes("shp.ee")) {
      return { 
        name: "Shopee Affiliate", 
        iconImg: "/shopee-seeklogo.png", 
        logoHeight: "h-7",
        bg: "bg-[#FF5000] hover:bg-[#E64800] shadow-[#FF5000]/20" 
      };
    }
    if (lowerUrl.includes("tokopedia") || lowerUrl.includes("tiktok")) {
      return { 
        name: "Tokopedia / TikTok", 
        iconImg: "/vecteezy_tiktok-shop-tokopedia-marketplace-online-shopping-icon_66779667-removebg-preview.png", 
        logoHeight: "h-10",
        bg: "bg-[#00AA5B] hover:bg-[#008F4C] shadow-[#00AA5B]/20" 
      };
    }
    return { name: "Beli Sekarang", icon: "🛒", logoHeight: "h-7", bg: "bg-rose-500 hover:bg-rose-600 shadow-rose-500/20" };
  };

  const purchaseLinks = product.tautanAfiliasi 
    ? product.tautanAfiliasi.split("|").map((t: string) => t.trim()).filter(Boolean) 
    : [];

  useEffect(() => {
    if (productImages.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentImageIndex((prev) => (prev + 1) % productImages.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [productImages.length]);

  const userIngredientsParsed = userIngredients ? ekstrakDaftarBahan(userIngredients) : [];
  const catalogIngs = product.komposisiAsli ? ekstrakDaftarBahan(product.komposisiAsli) : [];
  const focusList = product.fokusProduk ? product.fokusProduk.split(',').map((f: string) => f.trim()) : [];
  const charCount = comment.length;

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!session?.user?.email) {
      return alert("Harap masuk (login) terlebih dahulu untuk memberikan ulasan.");
    }

    if (charCount > 60) return alert("Ulasan terlalu panjang! Maksimal 60 huruf.");

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/analyze/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          rating: rating,
          komentar: comment,
          userEmail: session.user.email
        }),
      });

      const responseData = await res.json();

      if (!res.ok) {
        if (responseData.isMaxEdits) {
          alert(responseData.message);
          return;
        }
        throw new Error(responseData.message || "Gagal mengirim ulasan");
      }

      // 1. Update tampilan di dalam Modal
      if (responseData.isEdited) {
        // Ganti review yang lama
        setLocalReviews(prev => prev.map(r => r.id === responseData.id ? responseData : r));
        alert(responseData.message);
      } else {
        // Tambah review baru di atas
        setLocalReviews([responseData, ...localReviews]);
        alert("Ulasan pertama Anda berhasil ditambahkan! Anda memiliki sisa 1x kesempatan edit.");
      }

      // 2. Laporkan ke Komponen Kartu (Parent) agar bintang di luar ikut berubah
      if (onReviewAdded) {
        onReviewAdded(responseData);
      }

      setComment("");
      setRating(5);

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan sistem saat menyimpan ulasan.";
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!session?.user?.email) return;
    if (!confirm("Apakah Anda yakin ingin menghapus ulasan ini? Anda hanya memiliki kesempatan menulis ulang 1 kali.")) return;

    try {
      const res = await fetch(`/api/analyze/reviews?id=${reviewId}&email=${session.user.email}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);

      alert(data.message);
      // Hapus dari state lokal
      setLocalReviews(prev => prev.filter(r => r.id !== reviewId));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus ulasan.";
      alert(msg);
    }
  };

  const filteredReviews = filterStar === 0 ? localReviews : localReviews.filter(r => r.rating === filterStar);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-900/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 1, y: 60, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 1, y: 60, opacity: 0 }} transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className="bg-slate-50 dark:bg-slate-950 w-full max-w-5xl max-h-[95vh] rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl overflow-hidden flex flex-col relative border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-white dark:bg-slate-900 sticky top-0 z-20 shadow-sm">
          <div className="flex items-center gap-3 min-w-0 flex-1 mr-4">
            <button onClick={onClose} className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 rounded-full transition-all shrink-0">
              <X className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="font-black text-slate-900 dark:text-slate-100 text-sm sm:text-base leading-tight truncate" title={product.namaProduk}>{product.namaProduk}</h2>
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">{product.tipeProduk}</p>
            </div>
          </div>
          {showSimilarity && product.similarity === 100 && (
            <div className="bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 border border-emerald-400 px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-500/25 text-white animate-pulse">
              <AppIcon name="sparkles" size={18} />
              <span className="text-xs font-black">Formulasi Identik (100%) dengan analisis bahanmu</span>
            </div>
          )}
        </div>

        <div className="overflow-y-auto flex-1 p-4 sm:p-6 lg:p-7 space-y-6 custom-scrollbar">

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-8">
            <div className="md:col-span-5 flex flex-col gap-4">
              <div className="aspect-square bg-white dark:bg-slate-900 rounded-[1.5rem] border border-slate-200 dark:border-slate-800 shadow-sm p-3 sm:p-6 flex items-center justify-center relative overflow-hidden group">
                {product.isPinKreator && (
                  <div className="absolute top-4 left-4 bg-gradient-to-r from-amber-400 to-orange-500 text-white text-[9px] font-black px-3 py-1.5 rounded-lg shadow-md z-20 inline-flex items-center gap-1">
                    <AppIcon name="crown" size={12} /> VIP KREATOR
                  </div>
                )}

                <AnimatePresence mode="wait">
                  {productImages.length > 0 ? (
                    <motion.img
                      key={currentImageIndex}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.3 }}
                      src={productImages[currentImageIndex]}
                      alt={`Produk ${currentImageIndex + 1}`}
                      className="max-w-full max-h-full object-contain group-hover:scale-110 transition-transform duration-500 mix-blend-multiply"
                    />
                  ) : (
                    <AppIcon name="package" size={44} className="opacity-35 grayscale" />
                  )}
                </AnimatePresence>

                {/* Dot Indicators */}
                {productImages.length > 1 && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 z-20 bg-white/60 backdrop-blur-sm px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
                    {productImages.map((_: string, idx: number) => (
                      <button
                        key={idx}
                        onClick={() => setCurrentImageIndex(idx)}
                        className={`w-2 h-2 rounded-full transition-all ${currentImageIndex === idx ? 'bg-blue-600 w-4' : 'bg-blue-200 hover:bg-blue-400'}`}
                        aria-label={`Go to slide ${idx + 1}`}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2.5 w-full">
                {purchaseLinks.length === 0 ? (
                  <button disabled className="w-full py-3 bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 text-center text-xs font-black rounded-xl cursor-not-allowed flex items-center justify-center gap-2 border border-slate-300 dark:border-slate-700">
                    <AppIcon name="prohibited" size={14} /> Tautan Pembelian Tidak Tersedia
                  </button>
                ) : (
                  <div className={`grid gap-2 ${purchaseLinks.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    {purchaseLinks.map((link: string, idx: number) => {
                      const store = getStoreLogo(link);
                      return (
                        <a 
                          key={idx} 
                          href={link} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="w-full py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-850 rounded-xl shadow-sm hover:shadow-md hover:scale-[1.02] transition-all flex items-center justify-center gap-3 min-h-[50px] px-4"
                        >
                          {store.iconImg ? (
                            <img src={store.iconImg} alt={store.name} className={`${store.logoHeight || 'h-7'} w-auto object-contain`} />
                          ) : (
                            <AppIcon name="cart" size={18} />
                          )}
                          {purchaseLinks.length === 1 && (
                            <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                              Beli di {store.name.split(" ")[0]}
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onAnalyzeThis({
                      namaProduk: product.namaProduk,
                      tipeProduk: product.tipeProduk,
                      komposisiAsli: product.komposisiAsli,
                    });
                    onClose();
                  }}
                  className="w-full py-3 bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-center text-xs font-black rounded-xl transition-all shadow-md inline-flex items-center justify-center gap-2"
                >
                  <AppIcon name="microscope" size={15} /> Analisis Ulang
                </button>
              </div>
            </div>

            <div className="md:col-span-7 space-y-4">
              {/* STATUS SKINTECH APPROVED (1 BARIS RINGKAS + EXPAND 5 SYARAT KLINIS) */}
              {product.skinTechApproval && (
                <div
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    product.skinTechApproval.approved
                      ? "bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AppIcon
                        name={product.skinTechApproval.approved ? "shield" : "scale"}
                        size={17}
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-black leading-tight ${
                            product.skinTechApproval.approved
                              ? "text-emerald-800 dark:text-emerald-300"
                              : "text-slate-800 dark:text-slate-100"
                          }`}
                        >
                          {product.skinTechApproval.approved
                            ? "SkinTech Approved untuk Profilmu"
                            : `Evaluasi Klinis Profilmu (${product.skinTechApproval.passedCount}/${product.skinTechApproval.totalChecks} Syarat)`}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Aman {product.safetyScore}/100 · Cocok {product.matchScore}/100
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowApprovalChecks((v) => !v)}
                      className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      <span>{showApprovalChecks ? "Tutup" : "5 Syarat"}</span>
                      {showApprovalChecks ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {showApprovalChecks && (
                    <ul className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                      {product.skinTechApproval.checks.map((chk) => (
                        <li
                          key={chk.key}
                          className="flex items-start gap-2 text-[11px]"
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                              chk.passed
                                ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300"
                            }`}
                          >
                            {chk.passed ? (
                              <Check className="w-2.5 h-2.5" strokeWidth={3} />
                            ) : (
                              <X className="w-2.5 h-2.5" strokeWidth={3} />
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {chk.label}:{" "}
                            </span>
                            <span className="text-slate-600 dark:text-slate-400 font-medium">
                              {chk.detail}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* PERBANDINGAN HEAD-TO-HEAD (RINGKAS: PRODUK INI VS PRODUK YANG DIANALISIS) */}
              {analyzedSummary && product.comparison && !product.isSameAsAnalyzed && (
                <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Perbandingan vs {analyzedSummary.productName}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                      <span className="block text-[9px] font-bold uppercase text-slate-400">
                        Keamanan Klinis
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-400 line-through">
                          {analyzedSummary.safetyScore}
                        </span>
                        <span className="text-sm font-black text-slate-900 dark:text-slate-100">
                          → {product.safetyScore}
                        </span>
                        {product.comparison.safetyDelta !== 0 && (
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                              product.comparison.safetyDelta > 0
                                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300"
                            }`}
                          >
                            {product.comparison.safetyDelta > 0 ? "+" : ""}
                            {product.comparison.safetyDelta}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700">
                      <span className="block text-[9px] font-bold uppercase text-slate-400">
                        Kecocokan Profil
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-400 line-through">
                          {analyzedSummary.matchScore}
                        </span>
                        <span className="text-sm font-black text-slate-900 dark:text-slate-100">
                          → {product.matchScore}
                        </span>
                        {product.comparison.matchDelta !== 0 && (
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                              product.comparison.matchDelta > 0
                                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {product.comparison.matchDelta > 0 ? "+" : ""}
                            {product.comparison.matchDelta}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {(product.comparison.avoidedCulprits.length > 0 ||
                    product.comparison.gainedBenefits.length > 0) && (
                    <div className="space-y-1.5 pt-1 text-[11px]">
                      {product.comparison.avoidedCulprits.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                            ✓ Bebas dari:
                          </span>
                          {product.comparison.avoidedCulprits.map((c, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200/70 dark:border-emerald-800/60 text-[10px] font-bold capitalize"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                      {product.comparison.gainedBenefits.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-teal-700 dark:text-teal-300 shrink-0">
                            + Keunggulan:
                          </span>
                          {product.comparison.gainedBenefits.map((b, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border border-teal-200/70 dark:border-teal-800/60 text-[10px] font-bold capitalize"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2.5">Fokus &amp; Atribut Klinis</h3>
                <div className="flex flex-wrap gap-1.5">
                  {focusList.map((fokus: string, idx: number) => (
                    <span key={idx} className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black uppercase px-2.5 py-1 rounded-lg shadow-xs">
                      <AppIcon name="sparkles" size={12} /> {fokus}
                    </span>
                  ))}
                  {product.chemicalBadges?.fragranceFree && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      Bebas Pewangi
                    </span>
                  )}
                  {product.chemicalBadges?.alcoholDenatFree && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      Bebas Alkohol Denat
                    </span>
                  )}
                  {product.chemicalBadges?.sulfateFree && product.tipeProduk === "FACEWASH" && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      Bebas Sulfat
                    </span>
                  )}
                  {product.chemicalBadges?.pregnancySafe && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      Ramah Bumil
                    </span>
                  )}
                  {product.chemicalBadges?.nonComedogenic && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      Non-Komedogenik
                    </span>
                  )}
                </div>
              </div>

              {product.isPinKreator && product.catatanKreator && (
                <div className="bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/20 p-4 rounded-2xl border border-amber-200 dark:border-amber-800/60 relative shadow-xs">
                  <div className="flex items-center gap-2 mb-1.5">
                    <AppIcon name="pin" size={15} />
                    <span className="text-[10px] font-black text-amber-800 dark:text-amber-300 uppercase tracking-widest">Catatan Ahli Kreator</span>
                  </div>
                  <p className="text-sm italic text-amber-900 dark:text-amber-200 font-medium leading-relaxed">&ldquo;{product.catatanKreator}&rdquo;</p>
                </div>
              )}

              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-3.5">
                  <h3 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    Pembedahan Label Komposisi ({catalogIngs.length} Bahan)
                  </h3>
                  <span className="text-[9px] font-bold text-rose-500 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 px-2 py-1 rounded border border-rose-100 dark:border-rose-800">
                    Merah Muda = Cocok dengan inputmu
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 p-0.5">
                  {(showAllComposition ? catalogIngs : catalogIngs.slice(0, 12)).map((ing: string, idx: number) => {
                    const isMatch = userIngredientsParsed.includes(ing);
                    return (
                      <span
                        key={idx}
                        className={`px-3 py-1.5 rounded-xl text-[10px] font-bold border transition-all capitalize leading-none ${
                          isMatch
                            ? "bg-rose-500 text-white border-rose-600 shadow-xs"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {ing}
                      </span>
                    );
                  })}
                </div>
                {catalogIngs.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllComposition((v) => !v)}
                    className="mt-3.5 w-full py-2 rounded-xl text-[11px] font-bold bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {showAllComposition
                        ? "Ringkas Daftar Bahan"
                        : `Tampilkan Semua (${catalogIngs.length - 12} bahan lainnya)`}
                    </span>
                    {showAllComposition ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
          </div>

          <hr className="border-slate-200 dark:border-slate-800 border-dashed" />

          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base sm:text-lg flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-slate-800 dark:text-slate-200" />
                Diskusi &amp; Ulasan Komunitas ({localReviews.length})
              </h3>
              <div className="flex items-center gap-3">

                {/* FILTER BINTANG */}
                <select
                  value={filterStar}
                  onChange={(e) => setFilterStar(Number(e.target.value))}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-xs outline-none cursor-pointer focus:border-rose-400"
                >
                  <option value={0}>Semua Bintang</option>
                  <option value={5}>★★★★★ (5)</option>
                  <option value={4}>★★★★ (4)</option>
                  <option value={3}>★★★ (3)</option>
                  <option value={2}>★★ (2)</option>
                  <option value={1}>★ (1)</option>
                </select>

                <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 shadow-xs">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span className="font-black text-amber-800 dark:text-amber-300 text-sm">
                    {localReviews.length > 0 ? (localReviews.reduce((acc: number, r: ProductReviewItem) => acc + r.rating, 0) / localReviews.length).toFixed(1) : "0.0"}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form onSubmit={handleReviewSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 rounded-[1.5rem] space-y-4 relative overflow-hidden shadow-xs">
                <div className="absolute -top-10 -right-10 w-40 h-40 bg-rose-200 dark:bg-rose-900 rounded-full blur-[80px] opacity-30 pointer-events-none"></div>
                <div className="relative z-10">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100 mb-1">Berikan Penilaianmu</h4>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Bantu orang lain dengan membagikan efeknya di kulitmu.</p>
                </div>

                <div className="flex gap-1.5 relative z-10 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 w-fit shadow-xs">
                  {[1, 2, 3, 4, 5].map(s => (
                    <button 
                      key={s} 
                      type="button" 
                      onClick={() => setRating(s)} 
                      aria-label={`Beri ${s} bintang`}
                      className="transition-all hover:scale-110 active:scale-95"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          s <= rating
                            ? "fill-amber-400 text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.3)]"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <textarea
                  value={comment} onChange={(e) => setComment(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-teal-400 focus:ring-2 focus:ring-teal-500/20 outline-none text-sm text-slate-700 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 resize-none transition-all relative z-10 shadow-xs"
                  placeholder={session ? "Tulis pendapatmu di sini... (Maks 60 Huruf)" : "Silakan login untuk mengulas..."}
                  rows={3} disabled={!session}
                />

                <div className="flex justify-between items-center relative z-10">
                  <span className="text-[9px] font-bold px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700">
                    {charCount}/60 HURUF
                  </span>
                  <div className="flex gap-2">
                    {(() => {
                      const ownRev = session?.user?.name
                        ? localReviews.find(
                            (r) => r.user?.name === session.user?.name && !r.isDeleted && r.id
                          )
                        : null;
                      return ownRev?.id ? (
                        <button type="button" onClick={() => handleDeleteReview(ownRev.id!)} className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-black rounded-xl text-xs transition-all active:scale-95 shadow-xs inline-flex items-center gap-1.5">
                          <span>Hapus Ulasan</span>
                          <AppIcon name="trash" size={14} />
                        </button>
                      ) : null;
                    })()}
                    <button 
                      disabled={isSubmitting || !comment.trim() || charCount > 60 || !session} 
                      className={`px-5 py-2 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                        isSubmitting || !comment.trim() || charCount > 60 || !session
                          ? "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                          : "bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white shadow-md"
                      }`}
                    >
                      <span>{isSubmitting ? "Mengirim..." : "Kirim Ulasan"}</span>
                      <AppIcon name="pencil" size={14} />
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-3.5 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                {filteredReviews.length > 0 ? (
                  filteredReviews.map((rev: ProductReviewItem, i: number) => (
                    <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} key={i} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch overflow-hidden">
                      <div className="flex-shrink-0 w-full sm:w-[135px] flex flex-col justify-start border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 pb-2.5 sm:pb-0 sm:pr-3.5">
                        <span className="font-black text-teal-700 dark:text-teal-400 text-xs sm:text-sm leading-snug break-words">{rev.user?.name || "Pengguna Aplikasi"}</span>
                        <span className="text-[10px] italic text-slate-400 dark:text-slate-500 mt-0.5">
                          {rev.createdAt ? new Date(rev.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        {(rev.editCount ?? 0) > 1 && (
                          <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded mt-1.5 w-fit">
                            Ditulis Ulang
                          </span>
                        )}
                      </div>
                      <div className="flex-1 flex flex-col justify-start min-w-0">
                        <div className="flex mb-1.5 drop-shadow-sm gap-0.5">
                          {[...Array(5)].map((_, star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star < rev.rating ? "fill-amber-400 text-amber-400" : "text-slate-300 dark:text-slate-700"
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed break-words whitespace-pre-wrap">&ldquo;{rev.komentar}&rdquo;</p>
                      </div>
                    </motion.div>
                  ))
                ) : (
                  <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-6 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 shadow-xs">
                    <ThumbsUp className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-2.5" strokeWidth={1.5} />
                    <p className="text-slate-800 dark:text-slate-200 text-sm font-bold mb-1">
                      {filterStar === 0 ? "Jadilah yang pertama!" : "Tidak ada ulasan"}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 text-xs font-semibold max-w-[220px] leading-relaxed">
                      {filterStar === 0 ? "Bagikan pengalamanmu mencoba produk ini." : "Belum ada ulasan untuk filter bintang ini."}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>
      </motion.div>
    </motion.div>
  );
}