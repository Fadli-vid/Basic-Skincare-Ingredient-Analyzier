// src/app/admin/products/create/page.tsx
"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  AlertCircle,
  Loader2,
  Save,
  ClipboardList,
} from "lucide-react";
import AdminHeader from "@/components/admin/AdminHeader";
import AppIcon from "@/components/ui/AppIcon";
import ProductIngredientEditor from "@/components/admin/ProductIngredientEditor";
import ProductImageUploader from "@/components/admin/products/ProductImageUploader";
import {
  type AdminProfile,
  FOCUS_CATEGORIES,
  PRODUCT_TYPE_OPTIONS,
  SKIN_TYPES,
  type SkinTypeKey,
} from "@/components/admin/products/types";
import type { FocusCategory } from "@/lib/ingredientMatcher";

interface DuplicateCandidate {
  id: string;
  namaProduk: string;
  tipeProduk: string;
}

const INITIAL_FOCUSES: Record<FocusCategory, boolean> = {
  "Mencerahkan & Bekas Jerawat": false,
  "Mengatasi Jerawat & Mengontrol Sebum": false,
  "Mengencangkan & Menyamarkan Garis Halus": false,
  "Memperbaiki Skin Barrier & Hidrasi": false,
  "Menenangkan Kemerahan (Soothing)": false,
  "Eksfoliasi & Mengurangi Tampilan Pori-pori": false,
};

const INITIAL_SKIN_TYPES: Record<SkinTypeKey, boolean> = {
  Normal: false,
  Kering: false,
  Berminyak: false,
  Kombinasi: false,
  Sensitif: false,
};

const emptySubscribe = () => () => {};

export default function CreateProductPage() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error" | ""; text: string }>({
    type: "",
    text: "",
  });

  const authState = useMemo(() => {
    if (!isHydrated) {
      return { status: "loading" as const, adminName: "", adminRole: "" };
    }
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return { status: "unauthenticated" as const, adminName: "", adminRole: "" };
    }
    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = permissions.includes("MANAGE_KATALOG");
      if (!isSuperAdmin && !hasPermission) {
        return {
          status: "denied" as const,
          adminName: profile.username || "Admin",
          adminRole: role,
        };
      }
      return {
        status: "authorized" as const,
        adminName: profile.username || "Admin",
        adminRole: role,
      };
    } catch {
      return { status: "corrupt" as const, adminName: "", adminRole: "" };
    }
  }, [isHydrated]);

  const pendingProductId = useMemo(() => {
    if (!isHydrated) return null;
    return new URLSearchParams(window.location.search).get("pendingProductId");
  }, [isHydrated]);

  const [formData, setFormData] = useState({
    namaProduk: "",
    tipeProduk: "FACEWASH",
    tautanAfiliasi: "",
    komposisiAsli: "",
    isPinKreator: false,
    catatanKreator: "",
    tagKhusus: "",
  });

  const [tautanShopee, setTautanShopee] = useState("");
  const [tautanTokopedia, setTautanTokopedia] = useState("");
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [focuses, setFocuses] = useState<Record<FocusCategory, boolean>>(INITIAL_FOCUSES);
  const [skinTypes, setSkinTypes] = useState<Record<SkinTypeKey, boolean>>(INITIAL_SKIN_TYPES);
  const [similarProducts, setSimilarProducts] = useState<DuplicateCandidate[]>([]);

  // Auth Guard
  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    } else if (authState.status === "denied") {
      alert("Akses Ditolak: Anda tidak memiliki izin untuk menambah produk ke katalog.");
      router.push("/admin/dashboard");
    }
  }, [authState.status, router]);

  // Prefill from Pending Product Review Queue
  useEffect(() => {
    if (authState.status !== "authorized" || !pendingProductId) return;
    const controller = new AbortController();

    fetch(`/api/admin/reportproduk?id=${encodeURIComponent(pendingProductId)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((pending) => {
        if (pending?.namaProduk) {
          setFormData((prev) => ({
            ...prev,
            namaProduk: pending.namaProduk || prev.namaProduk,
            tipeProduk: pending.tipeProduk || prev.tipeProduk,
            komposisiAsli: pending.komposisiAsli || prev.komposisiAsli,
          }));
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [authState.status, pendingProductId]);

  // Debounced Duplicate Check
  useEffect(() => {
    const query = formData.namaProduk.trim();
    if (query.length < 3) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/admin/products?checkDuplicate=${encodeURIComponent(query)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          setSimilarProducts(Array.isArray(json.items) ? json.items : []);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [formData.namaProduk]);

  const visibleSimilarProducts =
    formData.namaProduk.trim().length >= 3 ? similarProducts : [];

  const handleLogout = () => {
    sessionStorage.clear();
    router.push("/admin/login");
  };

  const handleFocusChange = (focus: FocusCategory) => {
    setFocuses((prev) => ({ ...prev, [focus]: !prev[focus] }));
  };

  const handleApplySuggestedFocuses = (suggested: FocusCategory[]) => {
    setFocuses((prev) => {
      const next = { ...prev };
      for (const f of suggested) {
        if (f in next) next[f] = true;
      }
      return next;
    });
  };

  const handleSkinTypeChange = (st: SkinTypeKey) => {
    setSkinTypes((prev) => ({ ...prev, [st]: !prev[st] }));
  };

  const handleCatatanChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const inputText = e.target.value;
    const wordCount = inputText.trim() === "" ? 0 : inputText.trim().split(/\s+/).length;
    if (wordCount <= 30 || inputText.length < formData.catatanKreator.length) {
      setFormData({ ...formData, catatanKreator: inputText });
    }
  };

  const catatanWordCount =
    formData.catatanKreator.trim() === ""
      ? 0
      : formData.catatanKreator.trim().split(/\s+/).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage({ type: "", text: "" });

    const selectedFocuses = Object.entries(focuses)
      .filter(([, isChecked]) => isChecked)
      .map(([key]) => key)
      .join(", ");

    const selectedSkinTypes = Object.entries(skinTypes)
      .filter(([, isChecked]) => isChecked)
      .map(([key]) => key)
      .join(",");

    if (!selectedFocuses) {
      setMessage({
        type: "error",
        text: "Pilih minimal satu Fokus Perawatan sebelum menyimpan produk.",
      });
      setIsLoading(false);
      return;
    }

    if (formData.isPinKreator && formData.catatanKreator.trim() === "") {
      setMessage({
        type: "error",
        text: "Catatan Kreator wajib diisi saat Pin Kreator diaktifkan.",
      });
      setIsLoading(false);
      return;
    }

    if (uploadedImages.length === 0) {
      setMessage({
        type: "error",
        text: "Unggah minimal 1 foto produk sebelum menyimpan ke katalog.",
      });
      setIsLoading(false);
      return;
    }

    try {
      const finalImageUrl = uploadedImages.join(",");
      const combinedTautan = [tautanShopee.trim(), tautanTokopedia.trim()]
        .filter(Boolean)
        .join("|");

      const payloadData = {
        ...formData,
        masalahKulitPin: null,
        tautanAfiliasi: combinedTautan,
        gambarUrl: finalImageUrl,
        fokusProduk: selectedFocuses,
        targetSkinTypes: selectedSkinTypes || null,
        ...(pendingProductId ? { pendingProductId } : {}),
      };

      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadData),
      });

      if (res.ok) {
        const resJson = await res.json();
        const sync = resJson.ingredientSync;
        const syncDetail = sync
          ? ` (${sync.matchedCount} bahan terhubung ke kamus${
              sync.unknownCount > 0
                ? `, ${sync.unknownCount} bahan baru masuk ke Pusat Tinjauan`
                : ""
            })`
          : "";

        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);
            await fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Unknown",
                adminEmail: profile.username || "Unknown",
                adminRole: profile.role,
                action: "CREATE",
                entity: "PRODUCT",
                details: `Menambahkan produk baru: ${formData.namaProduk}${syncDetail}`,
              }),
            });
          } catch (err) {
            console.error("Gagal menyimpan log:", err);
          }
        }

        setMessage({
          type: "success",
          text: `Produk berhasil ditambahkan ke katalog!${syncDetail}`,
        });
        setTimeout(() => {
          router.push("/admin/products");
        }, 1500);
      } else {
        const data = await res.json();
        throw new Error(data.message || "Gagal menyimpan produk ke basis data.");
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan sistem.";
      setMessage({ type: "error", text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  if (authState.status !== "authorized") return null;

  return (
    <div className="min-h-screen gradient-mesh-bg text-slate-900 dark:text-slate-100 p-3 sm:p-5 md:p-8 font-sans transition-colors">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
        {/* Clean Subpage Header (No Nav, No Crowded Title) */}
        <AdminHeader
          adminName={authState.adminName}
          adminRole={authState.adminRole}
          onLogout={handleLogout}
          showNav={false}
        />

        {/* Compact Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 hover:border-teal-300 dark:hover:border-teal-700 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Katalog Produk
          </Link>

          <div className="flex items-center gap-2">
            {pendingProductId && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 text-xs font-bold">
                <ClipboardList className="w-3.5 h-3.5" />
                Dari Antrean Laporan User
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70 text-xs font-bold">
              <AppIcon name="cart" size={14} />
              Tambah Produk Baru
            </span>
          </div>
        </div>

        {/* Main Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />

          <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-8">
            {pendingProductId && (
              <div className="p-3.5 rounded-2xl text-xs font-semibold border bg-indigo-50/80 dark:bg-indigo-950/35 text-indigo-800 dark:text-indigo-200 border-indigo-200/80 dark:border-indigo-800/70 flex items-start gap-2.5">
                <AppIcon name="clipboard" size={16} className="mt-0.5 shrink-0" />
                <span>
                  Data awal diisi otomatis dari antrean Pusat Tinjauan Produk. Setelah disimpan,
                  laporan antrean tersebut otomatis ditandai selesai ditinjau.
                </span>
              </div>
            )}

            {message.text && (
              <div
                className={`p-4 rounded-2xl text-sm font-bold border flex items-center gap-2.5 ${
                  message.type === "success"
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                }`}
              >
                {message.type === "success" ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            {/* SECTION 1: GALERI FOTO */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="camera" size={18} />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  1. Galeri Foto Produk (Wajib min. 1)
                </h2>
              </div>

              <ProductImageUploader
                imageUrls={uploadedImages}
                onChange={setUploadedImages}
                onError={(errMsg) => setMessage({ type: "error", text: errMsg })}
              />
            </section>

            {/* SECTION 2: IDENTITAS & TAUTAN AFILIASI */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="package" size={18} />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  2. Identitas Produk &amp; Tautan Afiliasi
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 space-y-1.5">
                  <label
                    htmlFor="namaProduk"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                  >
                    Nama Lengkap &amp; Merek Produk *
                  </label>
                  <input
                    id="namaProduk"
                    required
                    type="text"
                    placeholder="Contoh: Skintific 5X Ceramide Barrier Repair Moisture Gel"
                    value={formData.namaProduk}
                    onChange={(e) => setFormData({ ...formData, namaProduk: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                  />

                  {visibleSimilarProducts.length > 0 && (
                    <div className="mt-2 p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 space-y-1.5">
                      <p className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <AppIcon name="warning" size={13} />
                        Produk dengan nama mirip sudah ada di katalog:
                      </p>
                      <div className="space-y-1">
                        {visibleSimilarProducts.map((p) => {
                          const isExact =
                            p.namaProduk.trim().toLowerCase() ===
                            formData.namaProduk.trim().toLowerCase();
                          return (
                            <div
                              key={p.id}
                              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                                isExact
                                  ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold"
                                  : "bg-white/80 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 font-medium"
                              }`}
                            >
                              <span className="truncate">
                                {p.namaProduk}{" "}
                                <span className="text-[10px] opacity-70 font-normal">
                                  ({p.tipeProduk})
                                </span>
                              </span>
                              {isExact && (
                                <span className="text-[10px] font-extrabold bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-200 px-2 py-0.5 rounded shrink-0 ml-2">
                                  Duplikat Persis
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tipeProduk"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                  >
                    Tipe Kategori *
                  </label>
                  <select
                    id="tipeProduk"
                    value={formData.tipeProduk}
                    onChange={(e) => setFormData({ ...formData, tipeProduk: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 cursor-pointer"
                  >
                    {PRODUCT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tautanShopee"
                    className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/shopee-seeklogo.png" alt="" className="w-4 h-4 object-contain" />
                    Tautan Shopee Affiliate (Opsional)
                  </label>
                  <input
                    id="tautanShopee"
                    type="url"
                    placeholder="https://s.shopee.co.id/..."
                    value={tautanShopee}
                    onChange={(e) => setTautanShopee(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tautanTokopedia"
                    className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/vecteezy_tiktok-shop-tokopedia-marketplace-online-shopping-icon_66779667-removebg-preview.png"
                      alt=""
                      className="w-4 h-4 object-contain"
                    />
                    Tautan Tokopedia / TikTok (Opsional)
                  </label>
                  <input
                    id="tautanTokopedia"
                    type="url"
                    placeholder="https://vt.tokopedia.com/..."
                    value={tautanTokopedia}
                    onChange={(e) => setTautanTokopedia(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                  />
                </div>
              </div>
            </section>

            {/* SECTION 3: KOMPOSISI BAHAN */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="dna" size={18} />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  3. Daftar Komposisi Bahan (INCI)
                </h2>
              </div>

              <ProductIngredientEditor
                value={formData.komposisiAsli}
                onChange={(nextValue) => setFormData({ ...formData, komposisiAsli: nextValue })}
                selectedFocuses={focuses}
                onApplySuggestedFocuses={handleApplySuggestedFocuses}
                onToggleSingleFocus={handleFocusChange}
              />
            </section>

            {/* SECTION 4: FOKUS, TARGET KULIT & TAG */}
            <section className="space-y-5">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="target" size={18} />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  4. Fokus Perawatan, Target Kulit &amp; Tag Khusus
                </h2>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Fokus Perawatan (Pilih minimal satu) *
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {FOCUS_CATEGORIES.map((focus) => {
                    const checked = focuses[focus];
                    return (
                      <label
                        key={focus}
                        htmlFor={`focus-${focus}`}
                        className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                          checked
                            ? "border-teal-400 dark:border-teal-600 bg-teal-50/70 dark:bg-teal-950/35"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800"
                        }`}
                      >
                        <input
                          id={`focus-${focus}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleFocusChange(focus)}
                          className="w-4 h-4 accent-teal-600 rounded shrink-0"
                        />
                        <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 leading-snug">
                          {focus}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Target Jenis Kulit (Opsional)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {SKIN_TYPES.map((st) => {
                    const checked = skinTypes[st];
                    return (
                      <label
                        key={st}
                        htmlFor={`skin-${st}`}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                          checked
                            ? "border-teal-400 dark:border-teal-600 bg-teal-50/70 dark:bg-teal-950/35"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800"
                        }`}
                      >
                        <input
                          id={`skin-${st}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleSkinTypeChange(st)}
                          className="w-4 h-4 accent-teal-600 rounded shrink-0"
                        />
                        <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                          {st}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tagKhusus"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
                >
                  Tag Khusus (Opsional)
                </label>
                <input
                  id="tagKhusus"
                  type="text"
                  placeholder="Pisahkan dengan koma — contoh: fragrance-free, alcohol-free, vegan"
                  value={formData.tagKhusus}
                  onChange={(e) => setFormData({ ...formData, tagKhusus: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-medium outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
                />
              </div>
            </section>

            {/* SECTION 5: PIN KREATOR */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <AppIcon name="pin" size={18} />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  5. Rekomendasi Utama (Pin Kreator)
                </h2>
              </div>

              <label
                htmlFor="isPinKreator"
                className={`flex items-center gap-3 p-4 rounded-2xl border cursor-pointer transition-all ${
                  formData.isPinKreator
                    ? "border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/35"
                    : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-amber-50/40 dark:hover:bg-amber-950/20"
                }`}
              >
                <input
                  id="isPinKreator"
                  type="checkbox"
                  checked={formData.isPinKreator}
                  onChange={(e) => setFormData({ ...formData, isPinKreator: e.target.checked })}
                  className="w-5 h-5 accent-amber-600 rounded shrink-0"
                />
                <div>
                  <span className="block text-sm font-extrabold text-amber-900 dark:text-amber-200">
                    Jadikan Produk Rekomendasi Utama (Pin Kreator)
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Produk akan diprioritaskan di tab Ulasan &amp; Kreator beserta catatan singkat Anda.
                  </span>
                </div>
              </label>

              {formData.isPinKreator && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="p-4 sm:p-5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/50 space-y-2"
                >
                  <div className="flex justify-between items-center">
                    <label
                      htmlFor="catatanKreator"
                      className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300"
                    >
                      Catatan Pribadi Kreator *
                    </label>
                    <span
                      className={`text-[11px] font-extrabold tabular-nums ${
                        catatanWordCount >= 30
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {catatanWordCount}/30 Kata
                    </span>
                  </div>
                  <textarea
                    id="catatanKreator"
                    required={formData.isPinKreator}
                    rows={3}
                    placeholder="Jelaskan secara singkat mengapa produk ini layak direkomendasikan..."
                    value={formData.catatanKreator}
                    onChange={handleCatatanChange}
                    className="w-full px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-sm font-medium outline-none resize-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                </motion.div>
              )}
            </section>

            {/* Footer Submit */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-center justify-end gap-3">
              <Link
                href="/admin/products"
                className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold text-center transition-colors"
              >
                Batal
              </Link>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-50 shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyimpan &amp; Menyinkronkan...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    Simpan Produk ke Katalog
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
