// src/components/admin/ProductIngredientEditor.tsx
"use client";

import { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  AlertTriangle,
  Star,
  Target,
  Check,
  Plus,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import type {
  FocusCategory,
  MatchedIngredientItem,
  SuggestedFocusItem,
  UnknownIngredientItem,
} from "@/lib/ingredientMatcher";

interface AutocompleteItem {
  id: string;
  name: string;
  aliases: string | null;
  type: string;
  isKeyActive: boolean;
  isVerified: boolean;
}

interface ResolveResponse {
  totalTokens: number;
  matched: MatchedIngredientItem[];
  unknown: UnknownIngredientItem[];
  suggestedFocuses: SuggestedFocusItem[];
}

interface ProductIngredientEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  selectedFocuses?: Record<string, boolean>;
  onApplySuggestedFocuses?: (focuses: FocusCategory[]) => void;
  onToggleSingleFocus?: (focus: FocusCategory) => void;
}

const AUTOCOMPLETE_DEBOUNCE_MS = 350;
const RESOLVE_DEBOUNCE_MS = 500;
const INITIAL_VISIBLE_CHIPS = 16;

function getSegmentAtCursor(text: string, cursorPos: number) {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const lastComma = text.lastIndexOf(",", safeCursor - 1);
  const start = lastComma === -1 ? 0 : lastComma + 1;
  const nextComma = text.indexOf(",", safeCursor);
  const end = nextComma === -1 ? text.length : nextComma;
  const token = text.slice(start, end).trim();
  return { start, end, token, hasNextComma: nextComma !== -1 };
}

function getIngredientBadgeClass(type: string, isKeyActive: boolean): string {
  if (isKeyActive) {
    return "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
  }
  if (type === "TOXIC") {
    return "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
  }
  if (type === "HARSH") {
    return "bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800";
  }
  if (type === "BUFFER") {
    return "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800";
  }
  return "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
}

function getTypeLabel(type: string, isKeyActive: boolean): string {
  if (isKeyActive) return "HERO";
  return type;
}

export default function ProductIngredientEditor({
  value,
  onChange,
  disabled = false,
  selectedFocuses,
  onApplySuggestedFocuses,
  onToggleSingleFocus,
}: ProductIngredientEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [cursorPos, setCursorPos] = useState(0);
  const [isFocused, setIsFocused] = useState(false);

  // Autocomplete state
  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const [isSearchingSuggest, setIsSearchingSuggest] = useState(false);

  // Live resolve state
  const [debouncedText, setDebouncedText] = useState(value);
  const [resolved, setResolved] = useState<ResolveResponse | null>(null);
  const [settledResolveText, setSettledResolveText] = useState("");
  const [showAllMatched, setShowAllMatched] = useState(false);

  const segment = getSegmentAtCursor(value, cursorPos);
  const activeQuery = isFocused && !disabled ? segment.token : "";

  // Debounce resolve text (500ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedText(value);
    }, RESOLVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  // Fetch autocomplete suggestions (350ms debounce)
  useEffect(() => {
    if (activeQuery.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingSuggest(true);
      try {
        const res = await fetch(
          `/api/ingredients?autocomplete=true&q=${encodeURIComponent(activeQuery)}&limit=8`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          setSuggestions(Array.isArray(json.items) ? json.items : []);
          setActiveSuggestionIdx(0);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingSuggest(false);
        }
      }
    }, AUTOCOMPLETE_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeQuery]);

  // Fetch live ingredient resolution against dictionary
  useEffect(() => {
    const trimmed = debouncedText.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/ingredients/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ingredientsText: trimmed }),
          signal: controller.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as ResolveResponse;
          setResolved(json);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) {
          setSettledResolveText(trimmed);
        }
      }
    })();

    return () => controller.abort();
  }, [debouncedText]);

  // Close autocomplete on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const showDropdown = isFocused && !disabled && activeQuery.length >= 2 && suggestions.length > 0;
  const trimmedValue = value.trim();
  const activeResolved = trimmedValue ? resolved : null;
  const isResolving =
    trimmedValue.length > 0 &&
    (value !== debouncedText || settledResolveText !== debouncedText.trim());

  const insertSuggestion = (item: AutocompleteItem) => {
    const { start, end, hasNextComma } = getSegmentAtCursor(value, cursorPos);
    const before = value.slice(0, start);
    const after = value.slice(end);

    const prefixSpace = start > 0 && !before.endsWith(" ") ? " " : "";
    const suffix = hasNextComma ? "" : ", ";
    const inserted = `${prefixSpace}${item.name}${suffix}`;
    const nextValue = `${before}${inserted}${after}`;
    const nextCursor = before.length + inserted.length;

    onChange(nextValue);
    setSuggestions([]);
    setCursorPos(nextCursor);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!showDropdown) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      const chosen = suggestions[activeSuggestionIdx];
      if (chosen) insertSuggestion(chosen);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsFocused(false);
    }
  };

  const handleStandardizeToInci = () => {
    if (!activeResolved || disabled) return;
    // Pertahankan urutan asli label (orderIndex) sambil mengganti alias/fuzzy ke nama INCI resmi
    const combined: Array<{ orderIndex: number; text: string }> = [
      ...activeResolved.matched.map((m) => ({ orderIndex: m.orderIndex, text: m.inciName })),
      ...activeResolved.unknown.map((u) => ({ orderIndex: u.orderIndex, text: u.rawName })),
    ].sort((a, b) => a.orderIndex - b.orderIndex);

    onChange(combined.map((c) => c.text).join(", "));
  };

  const hasIndirectMatches =
    activeResolved?.matched.some((m) => m.matchType === "ALIAS" || m.matchType === "FUZZY") ??
    false;

  const visibleMatched = activeResolved
    ? showAllMatched
      ? activeResolved.matched
      : activeResolved.matched.slice(0, INITIAL_VISIBLE_CHIPS)
    : [];

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="komposisiAsli"
          className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase"
        >
          Daftar Komposisi Penuh (Ingredients)
        </label>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Ketik manual untuk saran bahan atau tempel langsung dipisah koma (,)
        </span>
      </div>

      {/* TEXTAREA + AUTOCOMPLETE DROPDOWN */}
      <div className="relative">
        <textarea
          ref={textareaRef}
          id="komposisiAsli"
          required
          disabled={disabled}
          rows={5}
          placeholder="Tempel seluruh komposisi produk atau ketik nama bahan (misal: niacinamide, glycerin)..."
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setCursorPos(e.target.selectionStart ?? e.target.value.length);
            setIsFocused(true);
          }}
          onFocus={(e) => {
            setIsFocused(true);
            setCursorPos(e.target.selectionStart ?? e.target.value.length);
          }}
          onClick={(e) => setCursorPos(e.currentTarget.selectionStart ?? value.length)}
          onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart ?? value.length)}
          onKeyDown={handleKeyDown}
          className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-medium resize-y bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 transition-all leading-relaxed"
        />

        {isSearchingSuggest && isFocused && activeQuery.length >= 2 && (
          <div className="absolute right-3 top-3 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400">
            <span className="w-2.5 h-2.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            Mencari saran...
          </div>
        )}

        {showDropdown && (
          <div className="absolute left-0 right-0 z-50 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden">
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Rekomendasi Bahan untuk &quot;{activeQuery}&quot;
              </span>
              <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                ↑↓ pilih • Enter masukkan
              </span>
            </div>
            <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {suggestions.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertSuggestion(item);
                    }}
                    onMouseEnter={() => setActiveSuggestionIdx(idx)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      idx === activeSuggestionIdx
                        ? "bg-blue-50 dark:bg-blue-950/40"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 capitalize truncate">
                          {item.name}
                        </span>
                        {item.isVerified && (
                          <span
                            title="Terverifikasi"
                            className="text-[10px] text-emerald-600 dark:text-emerald-400 font-black"
                          >
                            ✓
                          </span>
                        )}
                      </div>
                      {item.aliases && (
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                          Alias: {item.aliases}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${getIngredientBadgeClass(
                        item.type,
                        item.isKeyActive
                      )}`}
                    >
                      {getTypeLabel(item.type, item.isKeyActive)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* PANEL VALIDASI REAL-TIME TERHADAP KAMUS BAHAN */}
      {trimmedValue.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
          {/* Bar Ringkasan */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {activeResolved ? `${activeResolved.totalTokens} bahan terdeteksi` : "Memproses teks..."}
              </span>

              {activeResolved && (
                <>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check className="w-3 h-3" />
                    {activeResolved.matched.length} Terhubung ke Kamus
                  </span>
                  {activeResolved.unknown.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      <AlertTriangle className="w-3 h-3" />
                      {activeResolved.unknown.length} Belum di Kamus
                    </span>
                  )}
                </>
              )}

              {isResolving && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                  <span className="w-2.5 h-2.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                  Menyinkronkan...
                </span>
              )}
            </div>

            {!disabled && hasIndirectMatches && (
              <button
                type="button"
                onClick={handleStandardizeToInci}
                className="text-[11px] font-bold px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Mengganti alias/typo yang terdeteksi menjadi nama INCI resmi dari kamus"
              >
                <Sparkles className="w-3 h-3" />
                Standarisasi ke Nama INCI
              </button>
            )}
          </div>

          {/* Peringatan Bahan Asing (akan masuk Pusat Tinjauan) */}
          {activeResolved && activeResolved.unknown.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
              <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Bahan berikut belum ada di Kamus Bahan dan akan otomatis masuk ke{" "}
                <span className="underline">Pusat Tinjauan (Bahan Asing)</span> saat produk
                disimpan:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeResolved.unknown.map((u) => (
                  <span
                    key={`${u.orderIndex}-${u.rawName}`}
                    className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/70 border-dashed"
                  >
                    {u.rawName}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Daftar Chip Bahan Terhubung */}
          {activeResolved && activeResolved.matched.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {visibleMatched.map((m) => (
                  <span
                    key={m.ingredientId}
                    title={
                      m.matchType === "EXACT"
                        ? `Cocok persis INCI: ${m.inciName}`
                        : `Input "${m.rawName}" dipetakan ke "${m.inciName}" (${m.matchType})`
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border capitalize ${getIngredientBadgeClass(
                      m.type,
                      m.isKeyActive
                    )}`}
                  >
                    {m.isKeyActive && (
                      <Star className="w-3 h-3 fill-emerald-500 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span>{m.inciName}</span>
                    {m.matchType !== "EXACT" && (
                      <span className="text-[9px] font-black uppercase opacity-75 ml-0.5">
                        ({m.matchType === "ALIAS" ? "alias" : "fuzzy"})
                      </span>
                    )}
                  </span>
                ))}
              </div>

              {activeResolved.matched.length > INITIAL_VISIBLE_CHIPS && (
                <button
                  type="button"
                  onClick={() => setShowAllMatched((prev) => !prev)}
                  className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {showAllMatched ? (
                    <>
                      Tampilkan lebih ringkas
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Lihat semua {activeResolved.matched.length} bahan terhubung
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Saran Otomatis Fokus Perawatan (Fase 4D) */}
          {!disabled &&
            activeResolved &&
            activeResolved.suggestedFocuses.length > 0 &&
            (onApplySuggestedFocuses || onToggleSingleFocus) && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 shrink-0" />
                    Saran Fokus Perawatan dari Komposisi
                  </span>
                  {onApplySuggestedFocuses && (
                    <button
                      type="button"
                      onClick={() =>
                        onApplySuggestedFocuses(
                          activeResolved.suggestedFocuses.slice(0, 3).map((s) => s.focus)
                        )
                      }
                      className="text-[11px] font-bold px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors active:scale-95 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Terapkan Saran Fokus
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeResolved.suggestedFocuses.slice(0, 4).map((sf) => {
                    const isChecked = Boolean(selectedFocuses?.[sf.focus]);
                    return (
                      <button
                        key={sf.focus}
                        type="button"
                        onClick={() => onToggleSingleFocus?.(sf.focus)}
                        title={`Didukung oleh: ${sf.supportingIngredients.join(", ")}`}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1.5 ${
                          isChecked
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                        }`}
                      >
                        {isChecked ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          <Plus className="w-3 h-3 shrink-0" />
                        )}
                        <span>{sf.focus}</span>
                        <span className="text-[9px] opacity-75">
                          ({sf.supportingIngredients.length} bahan)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
