// src/components/feedback/AppReviewPopup.tsx
// Modal Tengah Ringan Review Kepuasan Pengguna (5 ekspresi wajah + komentar opsional)
// Dilengkapi helper throttling localStorage: cooldown 30 hari pasca submit, 14 hari pasca dismiss (maks 2x dismiss)
"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import ReviewFaceIcon, { REVIEW_RATING_META } from "./ReviewFaceIcon";

const STORAGE_KEY = "skintech_app_review_throttle_v1";
const SESSION_SHOWN_KEY = "skintech_app_review_shown_session";
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 hari
const SUBMIT_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari
const MAX_AUTO_DISMISSES = 2;

interface ThrottleRecord {
  lastSubmittedAt?: number;
  lastDismissedAt?: number;
  dismissCount?: number;
}

function readThrottle(): ThrottleRecord {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ThrottleRecord;
  } catch {
    return {};
  }
}

function writeThrottle(record: ThrottleRecord) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Abaikan jika private browsing memblokir localStorage
  }
}

/** Cek lokal cepat (0 query DB) apakah pop-up otomatis boleh dipertimbangkan di sesi ini */
export function canAutoTriggerAppReviewLocally(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(SESSION_SHOWN_KEY) === "1") {
      return false;
    }
  } catch {
    // ignore
  }

  const state = readThrottle();
  const now = Date.now();

  if (state.lastSubmittedAt && now - state.lastSubmittedAt < SUBMIT_COOLDOWN_MS) {
    return false;
  }
  if ((state.dismissCount ?? 0) >= MAX_AUTO_DISMISSES) {
    return false;
  }
  if (state.lastDismissedAt && now - state.lastDismissedAt < DISMISS_COOLDOWN_MS) {
    return false;
  }
  return true;
}

export function markAppReviewShownInSession() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_SHOWN_KEY, "1");
  } catch {
    // ignore
  }
}

export function recordAppReviewDismissed() {
  const prev = readThrottle();
  writeThrottle({
    ...prev,
    lastDismissedAt: Date.now(),
    dismissCount: (prev.dismissCount ?? 0) + 1,
  });
}

export function recordAppReviewSubmitted(submittedAtMs = Date.now()) {
  const prev = readThrottle();
  writeThrottle({
    ...prev,
    lastSubmittedAt: submittedAtMs,
    dismissCount: 0,
  });
}

interface AppReviewPopupProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
  /** True bila dibuka otomatis oleh sistem (penutupan × akan mencatat cooldown 14 hari) */
  isAutoTriggered?: boolean;
  pageContext?: "SINGLE_ANALYZER" | "DASHBOARD" | "MANUAL_MENU";
  analysisMode?: "FAST" | "HYBRID" | null;
}

const RATINGS: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export default function AppReviewPopup({
  isOpen,
  onClose,
  isDark = false,
  isAutoTriggered = false,
  pageContext = "MANUAL_MENU",
  analysisMode = null,
}: AppReviewPopupProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <AppReviewModalContent
          onClose={onClose}
          isDark={isDark}
          isAutoTriggered={isAutoTriggered}
          pageContext={pageContext}
          analysisMode={analysisMode}
        />
      )}
    </AnimatePresence>
  );
}

function AppReviewModalContent({
  onClose,
  isDark,
  isAutoTriggered,
  pageContext,
  analysisMode,
}: Omit<AppReviewPopupProps, "isOpen">) {
  const [selectedRating, setSelectedRating] = useState<1 | 2 | 3 | 4 | 5 | null>(
    null
  );
  const [hoveredRating, setHoveredRating] = useState<1 | 2 | 3 | 4 | 5 | null>(
    null
  );
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleDismiss = () => {
    if (isAutoTriggered && !isSubmitted) {
      recordAppReviewDismissed();
    }
    onClose();
  };

  // Dukungan tombol Escape saat modal aktif
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isAutoTriggered && !isSubmitted) {
          recordAppReviewDismissed();
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAutoTriggered, isSubmitted, onClose]);

  const activeDisplayRating = hoveredRating ?? selectedRating;
  const activeMeta = activeDisplayRating
    ? REVIEW_RATING_META[activeDisplayRating]
    : null;

  const commentPrompt =
    selectedRating !== null && selectedRating <= 3
      ? "Apa yang perlu kami perbaiki?"
      : "Apa yang bisa kami tingkatkan? (Opsional)";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRating) {
      setErrorMessage("Pilih salah satu ekspresi kepuasan terlebih dahulu.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/app-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: selectedRating,
          comment: comment.trim(),
          pageContext,
          analysisMode,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        recordAppReviewSubmitted();
        setIsSubmitted(true);
        setTimeout(() => {
          onClose();
        }, 1600);
      } else {
        if (res.status === 429) {
          recordAppReviewSubmitted();
        }
        setErrorMessage(
          data.message || "Gagal mengirim ulasan. Silakan coba lagi."
        );
      }
    } catch {
      setErrorMessage("Terjadi kesalahan jaringan. Silakan coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-review-modal-title"
      onClick={handleDismiss}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[430px] rounded-2xl shadow-2xl border overflow-hidden relative ${
          isDark
            ? "bg-slate-900 border-slate-700/90 text-slate-100"
            : "bg-white border-slate-200/90 text-slate-900"
        }`}
      >
            {/* Tombol Tutup (×) */}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Tutup ulasan"
              className={`absolute top-3.5 right-3.5 w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isDark
                  ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                  : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              }`}
            >
              <X className="w-4 h-4" />
            </button>

            {isSubmitted ? (
              <div className="px-6 py-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-extrabold">
                  Terima kasih atas ulasanmu!
                </h3>
                <p
                  className={`text-xs leading-relaxed max-w-xs mx-auto ${
                    isDark ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Masukanmu sudah tersimpan dan sangat membantu kami membuat
                  SkinTech semakin akurat dan nyaman digunakan.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                {/* Body */}
                <div className="px-5 sm:px-6 pt-6 pb-5 space-y-5">
                  <h3
                    id="app-review-modal-title"
                    className="text-[15px] sm:text-base font-bold leading-snug pr-7"
                  >
                    Seberapa puas kamu dengan pengalaman menggunakan SkinTech?
                  </h3>

                  {/* 5 Ekspresi Wajah Interaktif */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-1">
                      {RATINGS.map((val) => {
                        const isSelected = selectedRating === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              setSelectedRating(val);
                              setErrorMessage("");
                            }}
                            onMouseEnter={() => setHoveredRating(val)}
                            onMouseLeave={() => setHoveredRating(null)}
                            aria-label={`Rating ${val} - ${REVIEW_RATING_META[val].label}`}
                            aria-pressed={isSelected}
                            className={`p-1 rounded-full transition-transform duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                              isSelected
                                ? "scale-110"
                                : "hover:scale-105 opacity-90 hover:opacity-100"
                            }`}
                          >
                            <ReviewFaceIcon
                              rating={val}
                              selected={isSelected}
                              size={48}
                            />
                          </button>
                        );
                      })}
                    </div>

                    {/* Label Dinamis */}
                    <div className="h-4 text-center">
                      {activeMeta && (
                        <span
                          className={`text-[11px] font-bold transition-opacity ${
                            isDark ? "text-slate-300" : "text-slate-600"
                          }`}
                        >
                          {activeMeta.label} ({activeMeta.value}/5)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Komentar Opsional */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="app-review-comment"
                        className={`text-xs font-bold ${
                          isDark ? "text-slate-200" : "text-slate-700"
                        }`}
                      >
                        {commentPrompt}
                      </label>
                      {comment.length > 0 && (
                        <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                          {comment.length}/500
                        </span>
                      )}
                    </div>
                    <textarea
                      id="app-review-comment"
                      rows={3}
                      maxLength={500}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Tulis saran, keluhan, atau fitur yang kamu harapkan di sini..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm outline-none resize-none transition-all ${
                        isDark
                          ? "bg-slate-950/70 border-slate-700 text-slate-100 placeholder-slate-500 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25"
                          : "bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                      }`}
                    />
                  </div>

                  {errorMessage && (
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 px-3 py-2 rounded-xl">
                      {errorMessage}
                    </p>
                  )}
                </div>

                {/* Footer selaras referensi */}
                <div
                  className={`px-5 sm:px-6 py-3.5 border-t flex items-center justify-between gap-3 ${
                    isDark
                      ? "bg-slate-800/40 border-slate-800"
                      : "bg-slate-50/70 border-slate-100"
                  }`}
                >
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                      isDark ? "text-slate-400" : "text-slate-400"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    SkinTech Feedback
                  </span>

                  <button
                    type="submit"
                    disabled={isSubmitting || !selectedRating}
                    className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs sm:text-sm font-bold transition-all active:scale-95 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shadow-xs"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Mengirim...
                      </>
                    ) : (
                      "Kirim"
                    )}
                  </button>
                </div>
              </form>
            )}
      </motion.div>
    </div>
  );
}
