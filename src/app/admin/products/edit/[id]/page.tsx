// src/app/admin/products/edit/[id]/page.tsx
"use client";

import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import ProductIngredientEditor from "@/components/admin/ProductIngredientEditor";
import type { FocusCategory } from "@/lib/ingredientMatcher";
import ReactCrop, { centerCrop, makeAspectCrop, Crop, PixelCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";

interface DuplicateCandidate {
  id: string;
  namaProduk: string;
  tipeProduk: string;
}

interface ProductDetail {
  id: string;
  namaProduk: string;
  tipeProduk: string;
  gambarUrl: string | null;
  tautanAfiliasi: string;
  komposisiAsli: string;
  fokusProduk: string | null;
  isPinKreator: boolean;
  catatanKreator: string | null;
  targetSkinTypes: string | null;
  tagKhusus: string | null;
}

const INITIAL_FOCUSES: Record<FocusCategory, boolean> = {
  "Mencerahkan & Bekas Jerawat": false,
  "Mengatasi Jerawat & Mengontrol Sebum": false,
  "Mengencangkan & Menyamarkan Garis Halus": false,
  "Memperbaiki Skin Barrier & Hidrasi": false,
  "Menenangkan Kemerahan (Soothing)": false,
  "Eksfoliasi & Mengurangi Tampilan Pori-pori": false,
};

const emptySubscribe = () => () => {};

interface AdminProfile {
  username?: string;
  role?: string;
  permissions?: unknown;
}

export default function EditProductPage() {
  const router = useRouter();
  const params = useParams();
  const productId = typeof params.id === "string" ? params.id : "";
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingProduct, setIsFetchingProduct] = useState(true);
  const [message, setMessage] = useState({ type: "", text: "" });

  const authState = useMemo(() => {
    if (!isHydrated) {
      return { status: "loading" as const, isViewer: false };
    }
    const profileString = sessionStorage.getItem("adminProfile");
    if (!profileString) {
      return { status: "unauthenticated" as const, isViewer: false };
    }
    try {
      const profile = JSON.parse(profileString) as AdminProfile;
      const role = profile.role || "STAFF";
      const isSuperAdmin = role === "SUPERADMIN";
      const isViewOnly = role === "VIEWER";
      const permissions = Array.isArray(profile.permissions)
        ? profile.permissions.filter((p): p is string => typeof p === "string")
        : [];
      const hasPermission = permissions.includes("MANAGE_KATALOG");
      if (!isSuperAdmin && !isViewOnly && !hasPermission) {
        return { status: "denied" as const, isViewer: false };
      }
      return { status: "authorized" as const, isViewer: isViewOnly };
    } catch {
      return { status: "corrupt" as const, isViewer: false };
    }
  }, [isHydrated]);

  const isViewer = authState.isViewer;

  const [formData, setFormData] = useState({
    namaProduk: "",
    tipeProduk: "FACEWASH",
    gambarUrl: "",
    tautanAfiliasi: "",
    komposisiAsli: "",
    isPinKreator: false,
    catatanKreator: "",
    tagKhusus: "",
  });

  const [tautanShopee, setTautanShopee] = useState("");
  const [tautanTokopedia, setTautanTokopedia] = useState("");

  const [skinTypes, setSkinTypes] = useState({
    Berminyak: false,
    Kering: false,
    Kombinasi: false,
    Normal: false,
    Sensitif: false,
  });

  const handleSkinTypeChange = (st: keyof typeof skinTypes) => {
    setSkinTypes((prev) => ({ ...prev, [st]: !prev[st] }));
  };

  // Cek duplikasi nama ringan dengan debounce 500ms (Fase 4E)
  const [similarProducts, setSimilarProducts] = useState<DuplicateCandidate[]>([]);
  const [initialData, setInitialData] = useState<ProductDetail | null>(null);

  useEffect(() => {
    const query = formData.namaProduk.trim();
    if (query.length < 3 || isFetchingProduct) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/admin/products?checkDuplicate=${encodeURIComponent(query)}&excludeId=${encodeURIComponent(productId)}`,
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
  }, [formData.namaProduk, productId, isFetchingProduct]);

  const visibleSimilarProducts =
    !isFetchingProduct && formData.namaProduk.trim().length >= 3 ? similarProducts : [];

  const [imgSrc, setImgSrc] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const [focuses, setFocuses] = useState<Record<FocusCategory, boolean>>(INITIAL_FOCUSES);

  // ========================================================
  // 1. PENGAMANAN HALAMAN (ROUTE GUARD) & TARIK 1 PRODUK BY ID (Fase 4E)
  // ========================================================
  useEffect(() => {
    if (authState.status === "corrupt") {
      sessionStorage.clear();
      router.push("/admin/login");
    } else if (authState.status === "unauthenticated") {
      router.push("/admin/login");
    } else if (authState.status === "denied") {
      alert("Akses Ditolak: Anda tidak memiliki wewenang di Katalog Produk.");
      router.push("/admin/dashboard");
    }
  }, [authState.status, router]);

  useEffect(() => {
    if (authState.status !== "authorized" || !productId) return;

    const controller = new AbortController();

    fetch(`/api/admin/products?id=${encodeURIComponent(productId)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((product: ProductDetail | null) => {
        if (!product) return;
        setInitialData(product);
        setFormData({
          namaProduk: product.namaProduk,
          tipeProduk: product.tipeProduk,
          gambarUrl: product.gambarUrl || "",
          tautanAfiliasi: product.tautanAfiliasi,
          komposisiAsli: product.komposisiAsli,
          isPinKreator: product.isPinKreator,
          catatanKreator: product.catatanKreator || "",
          tagKhusus: product.tagKhusus || "",
        });

        const links = product.tautanAfiliasi
          ? product.tautanAfiliasi
              .split("|")
              .map((l) => l.trim())
              .filter(Boolean)
          : [];
        let shopee = "";
        let tokopediatiktok = "";

        links.forEach((link) => {
          const lower = link.toLowerCase();
          if (lower.includes("shopee") || lower.includes("shp.ee")) {
            shopee = link;
          } else if (lower.includes("tokopedia") || lower.includes("tiktok")) {
            tokopediatiktok = link;
          }
        });

        if (links.length > 0 && !shopee && !tokopediatiktok) {
          shopee = links[0] || "";
          tokopediatiktok = links[1] || "";
        } else if (links.length > 1) {
          if (!shopee) shopee = links.find((l) => l !== tokopediatiktok) || "";
          if (!tokopediatiktok) tokopediatiktok = links.find((l) => l !== shopee) || "";
        }

        setTautanShopee(shopee);
        setTautanTokopedia(tokopediatiktok);

        if (product.targetSkinTypes) {
          const selectedSTs = product.targetSkinTypes.split(",").map((s) => s.trim());
          setSkinTypes((prev) => {
            const newST = { ...prev };
            selectedSTs.forEach((st) => {
              if (st in newST) newST[st as keyof typeof prev] = true;
            });
            return newST;
          });
        }

        if (product.gambarUrl) {
          setUploadedImages(product.gambarUrl.split(",").filter((u) => u.trim() !== ""));
        }

        if (product.fokusProduk) {
          const selectedFocuses = product.fokusProduk.split(", ");
          setFocuses((prev) => {
            const newFocuses = { ...prev };
            selectedFocuses.forEach((focus) => {
              if (focus in newFocuses) {
                newFocuses[focus as FocusCategory] = true;
              }
            });
            return newFocuses;
          });
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Gagal menarik data produk", err);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsFetchingProduct(false);
        }
      });

    return () => controller.abort();
  }, [authState.status, productId]);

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

  const handleCatatanChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const inputText = e.target.value;
    const wordCount = inputText.trim() === "" ? 0 : inputText.trim().split(/\s+/).length;

    if (wordCount <= 30 || inputText.length < formData.catatanKreator.length) {
      setFormData({ ...formData, catatanKreator: inputText });
    }
  };

  const catatanWordCount =
    formData.catatanKreator.trim() === "" ? 0 : formData.catatanKreator.trim().split(/\s+/).length;

  function onSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      setCrop(undefined);
      const reader = new FileReader();
      reader.addEventListener("load", () => setImgSrc(reader.result?.toString() || ""));
      reader.readAsDataURL(e.target.files[0]);
    }
  }

  function onImageLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const { width, height } = e.currentTarget;
    const initialCrop = centerCrop(
      makeAspectCrop({ unit: "%", width: 90 }, 1, width, height),
      width,
      height
    );
    setCrop(initialCrop);
  }

  async function uploadToCloudinary(canvas: HTMLCanvasElement) {
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), "image/jpeg")
    );
    const data = new FormData();
    data.append("file", blob);
    data.append("upload_preset", "skincare_katalog");

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload`,
      {
        method: "POST",
        body: data,
      }
    );
    const file = await res.json();
    return file.secure_url;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isViewer) {
      alert("Mode Pemantau: Anda tidak diizinkan menyimpan perubahan data.");
      return;
    }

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
        text: "Kegagalan: Anda harus memilih minimal satu Fokus Produk.",
      });
      setIsLoading(false);
      return;
    }

    if (formData.isPinKreator && formData.catatanKreator.trim() === "") {
      setMessage({ type: "error", text: "Kegagalan: Catatan wajib diisi untuk Pin Kreator." });
      setIsLoading(false);
      return;
    }

    if (uploadedImages.length === 0) {
      setMessage({
        type: "error",
        text: "Kegagalan: Anda harus mengunggah dan menambahkan minimal 1 foto produk.",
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
        id: productId,
        ...formData,
        masalahKulitPin: null,
        tautanAfiliasi: combinedTautan,
        gambarUrl: finalImageUrl,
        fokusProduk: selectedFocuses,
        targetSkinTypes: selectedSkinTypes || null,
      };

      const res = await fetch("/api/admin/products", {
        method: "PUT",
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

        // --- LOG ACTION ---
        const profileStr = sessionStorage.getItem("adminProfile");
        if (profileStr) {
          try {
            const profile = JSON.parse(profileStr);

            const changedFields: string[] = [];
            if (initialData) {
              if (formData.namaProduk !== initialData.namaProduk)
                changedFields.push("Nama Lengkap & Merek");
              if (formData.tipeProduk !== initialData.tipeProduk)
                changedFields.push("Tipe Kategori Produk");
              if (finalImageUrl !== (initialData.gambarUrl || ""))
                changedFields.push("Gambar Produk");
              if (combinedTautan !== initialData.tautanAfiliasi)
                changedFields.push("Tautan Pembelian (Afiliasi)");
              if (formData.komposisiAsli !== initialData.komposisiAsli)
                changedFields.push("Daftar Komposisi Penuh (Ingredients)");
              if (formData.isPinKreator !== initialData.isPinKreator)
                changedFields.push("Pin Kreator");
              if (formData.catatanKreator !== (initialData.catatanKreator || ""))
                changedFields.push("Catatan Pribadi Kreator");
              if (selectedFocuses !== (initialData.fokusProduk || ""))
                changedFields.push("Fokus Perawatan");
            }
            const changeText =
              changedFields.length > 0 ? ` (Perubahan: ${changedFields.join(", ")})` : "";

            await fetch("/api/admin/log", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adminName: profile.username || "Unknown",
                adminEmail: profile.username || "Unknown",
                adminRole: profile.role,
                action: "UPDATE",
                entity: "PRODUCT",
                details: `Mengubah data produk: ${formData.namaProduk}${changeText}${syncDetail}`,
              }),
            });
          } catch (err) {
            console.error("Gagal menyimpan log:", err);
          }
        }
        // --- END LOG ACTION ---

        setMessage({
          type: "success",
          text: `Perubahan produk berhasil disimpan! 🛒${syncDetail}`,
        });
        setTimeout(() => {
          router.push("/admin/products");
        }, 1600);
      } else {
        const data = await res.json();
        throw new Error(data.message || "Gagal memperbarui produk di basis data.");
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan sistem.";
      setMessage({ type: "error", text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8 lg:p-12">
      <div className="max-w-4xl mx-auto">
        <Link
          href="/admin/products"
          className="text-sm font-bold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors mb-6 inline-block"
        >
          ← Kembali ke Dasbor Produk
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="bg-white dark:bg-slate-900 p-6 md:p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700"
        >
          <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 mb-2">
            Ubah Data Produk ✍️
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 font-medium">
            Perbarui informasi produk afiliasi di bawah ini.
          </p>

          {isViewer && (
            <div className="p-4 mb-6 rounded-xl text-sm font-bold border bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 flex items-center gap-2">
              <span>👁️</span> Anda masuk dalam mode Pemantau (Read-Only). Perubahan tidak dapat
              disimpan.
            </div>
          )}

          {message.text && (
            <div
              className={`p-4 mb-6 rounded-xl text-sm font-bold border ${
                message.type === "success"
                  ? "bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-300 border-green-200 dark:border-emerald-800"
                  : "bg-red-50 dark:bg-rose-950/40 text-red-700 dark:text-rose-300 border-red-200 dark:border-rose-800"
              }`}
            >
              {message.text}
            </div>
          )}

          {isFetchingProduct ? (
            <div className="flex flex-col items-center justify-center py-20 opacity-60">
              <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-blue-600 rounded-full animate-spin mb-4" />
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Memuat detail produk...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Bagian Edit Gambar & Cropper */}
              <div className="space-y-4 bg-slate-100 dark:bg-slate-800/60 p-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 relative overflow-hidden">
                {isViewer && (
                  <div className="absolute inset-0 bg-slate-100/50 dark:bg-slate-900/40 cursor-not-allowed z-20"></div>
                )}

                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                    Galeri Foto Produk (Bisa lebih dari 1)
                  </label>
                  <span className="text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2 py-1 rounded">
                    {uploadedImages.length} Foto Ditambahkan
                  </span>
                </div>

                {uploadedImages.length > 0 && (
                  <div className="flex flex-wrap gap-4 mb-4">
                    {uploadedImages.map((url, idx) => (
                      <div
                        key={idx}
                        className="relative w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden group"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Preview ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {!isViewer && (
                          <button
                            type="button"
                            onClick={() =>
                              setUploadedImages((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="absolute top-1 right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <input
                  id="fotoUpload"
                  title="Pilih foto produk"
                  type="file"
                  accept="image/*"
                  onChange={onSelectFile}
                  disabled={isViewer}
                  className="block w-full text-sm text-slate-500 dark:text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer disabled:opacity-50"
                />

                {imgSrc && !isViewer && (
                  <div className="flex flex-col items-center gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl shadow-inner border border-blue-100 dark:border-slate-700 mt-4">
                    <ReactCrop
                      crop={crop}
                      onChange={(c) => setCrop(c)}
                      onComplete={(c) => setCompletedCrop(c)}
                      aspect={1}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={imgRef}
                        alt="Area potong gambar"
                        src={imgSrc}
                        onLoad={onImageLoad}
                        className="max-h-[300px] rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                    </ReactCrop>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Geser area terang untuk menyesuaikan potongan gambar (Rasio 1:1).
                    </p>

                    <div className="flex gap-2 w-full">
                      <button
                        type="button"
                        onClick={() => {
                          setImgSrc("");
                          setCompletedCrop(undefined);
                        }}
                        className="flex-1 py-2.5 bg-red-50 dark:bg-rose-950/40 text-red-600 dark:text-rose-300 rounded-xl font-bold text-xs hover:bg-red-100 dark:hover:bg-rose-900/50 transition-all border border-red-200 dark:border-rose-800"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingImage || !completedCrop}
                        onClick={async () => {
                          if (!completedCrop || !imgRef.current) return;
                          setIsUploadingImage(true);
                          try {
                            const canvas = document.createElement("canvas");
                            const scaleX = imgRef.current.naturalWidth / imgRef.current.width;
                            const scaleY = imgRef.current.naturalHeight / imgRef.current.height;
                            canvas.width = completedCrop.width;
                            canvas.height = completedCrop.height;
                            const ctx = canvas.getContext("2d");
                            if (ctx) {
                              ctx.drawImage(
                                imgRef.current,
                                completedCrop.x * scaleX,
                                completedCrop.y * scaleY,
                                completedCrop.width * scaleX,
                                completedCrop.height * scaleY,
                                0,
                                0,
                                completedCrop.width,
                                completedCrop.height
                              );
                              const newUrl = await uploadToCloudinary(canvas);
                              setUploadedImages((prev) => [...prev, newUrl]);
                              setImgSrc("");
                              setCrop(undefined);
                              setCompletedCrop(undefined);
                            }
                          } catch {
                            alert("Gagal mengunggah gambar. Silakan coba lagi.");
                          } finally {
                            setIsUploadingImage(false);
                          }
                        }}
                        className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm rounded-xl transition-all shadow-sm disabled:opacity-50"
                      >
                        {isUploadingImage ? "Menambahkan..." : "➕ Tambahkan"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Identitas Produk */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
                <div className="space-y-2 relative">
                  <label
                    htmlFor="namaProduk"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase"
                  >
                    Nama Lengkap &amp; Merek
                  </label>
                  <input
                    id="namaProduk"
                    required
                    disabled={isViewer}
                    type="text"
                    value={formData.namaProduk}
                    onChange={(e) => setFormData({ ...formData, namaProduk: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl outline-none text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 transition-all disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
                    autoComplete="off"
                  />
                  {visibleSimilarProducts.length > 0 && (
                    <div className="absolute left-0 right-0 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl mt-1 p-2 max-h-48 overflow-y-auto">
                      <p className="text-[10px] font-black text-rose-500 uppercase tracking-widest px-2 py-1 flex items-center gap-1.5">
                        <span>⚠️</span> Terdeteksi Produk Serupa (Hindari Duplikasi):
                      </p>
                      {visibleSimilarProducts.map((p) => {
                        const isExact =
                          p.namaProduk.trim().toLowerCase() ===
                          formData.namaProduk.trim().toLowerCase();
                        return (
                          <div
                            key={p.id}
                            className={`flex items-center justify-between p-2 rounded-lg text-xs font-medium ${
                              isExact
                                ? "bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold"
                                : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            }`}
                          >
                            <span>
                              {p.namaProduk}{" "}
                              <span className="text-[9px] opacity-75 font-normal">
                                ({p.tipeProduk})
                              </span>
                            </span>
                            {isExact && (
                              <span className="text-[9px] font-black bg-rose-100 dark:bg-rose-900 text-rose-600 dark:text-rose-300 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
                                KEMBAR PERSIS
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="tipeProduk"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase"
                  >
                    Tipe Kategori Produk
                  </label>
                  <select
                    id="tipeProduk"
                    title="Tipe Produk"
                    disabled={isViewer}
                    value={formData.tipeProduk}
                    onChange={(e) => setFormData({ ...formData, tipeProduk: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 outline-none text-sm font-medium bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    <option value="FACEWASH">Sabun Cuci Muka (Facewash)</option>
                    <option value="MOISTURIZER">Pelembap (Moisturizer)</option>
                    <option value="SUNSCREEN">Tabir Surya (Sunscreen)</option>
                  </select>
                </div>
              </div>

              {/* Tautan Afiliasi */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label
                    htmlFor="tautanShopee"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase flex items-center gap-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/shopee-seeklogo.png" alt="" className="w-4 h-4 object-contain" />
                    Tautan Shopee Affiliate
                  </label>
                  <input
                    id="tautanShopee"
                    disabled={isViewer}
                    type="url"
                    placeholder="https://s.shopee.co.id/..."
                    value={tautanShopee}
                    onChange={(e) => setTautanShopee(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl outline-none text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="tautanTokopedia"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase flex items-center gap-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/vecteezy_tiktok-shop-tokopedia-marketplace-online-shopping-icon_66779667-removebg-preview.png"
                      alt=""
                      className="w-4 h-4 object-contain"
                    />
                    Tautan Tokopedia / TikTok
                  </label>
                  <input
                    id="tautanTokopedia"
                    disabled={isViewer}
                    type="url"
                    placeholder="https://vt.tokopedia.com/..."
                    value={tautanTokopedia}
                    onChange={(e) => setTautanTokopedia(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl outline-none text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
                  />
                </div>
              </div>

              {/* SMART INGREDIENT EDITOR */}
              <ProductIngredientEditor
                value={formData.komposisiAsli}
                onChange={(nextValue) => setFormData({ ...formData, komposisiAsli: nextValue })}
                disabled={isViewer}
                selectedFocuses={focuses}
                onApplySuggestedFocuses={handleApplySuggestedFocuses}
                onToggleSingleFocus={handleFocusChange}
              />

              {/* Fokus Produk */}
              <div
                className={`space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800 ${
                  isViewer ? "opacity-80 pointer-events-none" : ""
                }`}
              >
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                  Fokus Perawatan (Pilih minimal satu)
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(Object.keys(focuses) as FocusCategory[]).map((focus) => (
                    <label
                      key={focus}
                      htmlFor={`focus-${focus}`}
                      className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                    >
                      <input
                        id={`focus-${focus}`}
                        title={`Pilih fokus ${focus}`}
                        type="checkbox"
                        disabled={isViewer}
                        checked={focuses[focus]}
                        onChange={() => handleFocusChange(focus)}
                        className="w-5 h-5 accent-blue-600 disabled:cursor-not-allowed"
                      />
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {focus}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Target Jenis Kulit */}
              <div
                className={`space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800 ${
                  isViewer ? "opacity-80 pointer-events-none" : ""
                }`}
              >
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                  Target Jenis Kulit (Opsional)
                </label>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium -mt-1">
                  Pilih jenis kulit yang paling cocok menggunakan produk ini.
                </p>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  {(Object.keys(skinTypes) as Array<keyof typeof skinTypes>).map((st) => (
                    <label
                      key={st}
                      htmlFor={`skin-${st}`}
                      className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                    >
                      <input
                        id={`skin-${st}`}
                        title={`Target kulit ${st}`}
                        type="checkbox"
                        disabled={isViewer}
                        checked={skinTypes[st]}
                        onChange={() => handleSkinTypeChange(st)}
                        className="w-5 h-5 accent-teal-600 disabled:cursor-not-allowed"
                      />
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {st}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Tag Khusus */}
              <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                <label
                  htmlFor="tagKhusus"
                  className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase"
                >
                  Tag Khusus (Opsional)
                </label>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium -mt-1">
                  Pisahkan dengan koma. Contoh: fragrance-free, alcohol-free, vegan
                </p>
                <input
                  id="tagKhusus"
                  type="text"
                  disabled={isViewer}
                  placeholder="fragrance-free, alcohol-free, vegan"
                  value={formData.tagKhusus}
                  onChange={(e) => setFormData({ ...formData, tagKhusus: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl outline-none text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-teal-600 transition-all disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
                />
              </div>

              {/* Pin Kreator */}
              <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                <label
                  htmlFor="isPinKreator"
                  className={`flex items-center gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 cursor-pointer transition-colors ${
                    isViewer ? "opacity-80 pointer-events-none" : ""
                  }`}
                >
                  <input
                    id="isPinKreator"
                    title="Jadikan Pin Kreator"
                    type="checkbox"
                    disabled={isViewer}
                    checked={formData.isPinKreator}
                    onChange={(e) => setFormData({ ...formData, isPinKreator: e.target.checked })}
                    className="w-6 h-6 accent-amber-600 disabled:cursor-not-allowed"
                  />
                  <span className="text-base font-black text-amber-800 dark:text-amber-300 tracking-tight">
                    📌 Jadikan Rekomendasi Utama (Pin Kreator)
                  </span>
                </label>

                {formData.isPinKreator && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="grid grid-cols-1 gap-6 bg-amber-50/50 dark:bg-amber-950/20 p-5 rounded-2xl border border-amber-100 dark:border-amber-800/50"
                  >
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label
                          htmlFor="catatanKreator"
                          className="text-xs font-bold text-amber-800 dark:text-amber-300 uppercase"
                        >
                          Catatan Pribadi Kreator
                        </label>
                        <span
                          className={`text-[10px] font-black ${
                            catatanWordCount >= 30
                              ? "text-rose-500"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {catatanWordCount}/30 Kata
                        </span>
                      </div>
                      <textarea
                        id="catatanKreator"
                        required={formData.isPinKreator}
                        disabled={isViewer}
                        rows={3}
                        value={formData.catatanKreator}
                        onChange={handleCatatanChange}
                        className="w-full px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-800/70 outline-none text-sm font-medium resize-none bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500 disabled:bg-amber-100 dark:disabled:bg-amber-950/40 disabled:text-amber-800 dark:disabled:text-amber-300"
                      />
                    </div>
                  </motion.div>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading || isViewer}
                className={`w-full py-4 mt-8 font-bold rounded-2xl transition-all active:scale-95 disabled:opacity-50 shadow-md text-lg ${
                  isViewer
                    ? "bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-400 cursor-not-allowed"
                    : "bg-slate-900 hover:bg-black dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
                }`}
              >
                {isLoading
                  ? "Menyimpan & Menyinkronkan Bahan..."
                  : isViewer
                    ? "Hanya Pantau (Read-Only) 👁️"
                    : "Simpan Perubahan Data ✍️"}
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
