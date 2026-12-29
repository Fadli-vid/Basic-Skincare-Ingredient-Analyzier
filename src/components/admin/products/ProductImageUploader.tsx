// src/components/admin/products/ProductImageUploader.tsx
"use client";

import { useState, useRef } from "react";
import ReactCrop, { Crop, PixelCrop, centerCrop, makeAspectCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { UploadCloud, X, Check, Loader2, Crop as CropIcon } from "lucide-react";
import AppIcon from "@/components/ui/AppIcon";

interface ProductImageUploaderProps {
  imageUrls: string[];
  onChange: (nextUrls: string[]) => void;
  disabled?: boolean;
  maxImages?: number;
  onError?: (message: string) => void;
}

export default function ProductImageUploader({
  imageUrls,
  onChange,
  disabled = false,
  maxImages = 5,
  onError,
}: ProductImageUploaderProps) {
  const [upImg, setUpImg] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [isUploading, setIsUploading] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const onSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.target.files && e.target.files.length > 0) {
      if (imageUrls.length >= maxImages) {
        onError?.(`Maksimal ${maxImages} foto produk yang diizinkan.`);
        return;
      }
      const reader = new FileReader();
      reader.addEventListener("load", () => setUpImg(reader.result?.toString() || null));
      reader.readAsDataURL(e.target.files[0]);
      e.target.value = "";
    }
  };

  const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { width, height } = e.currentTarget;
    const initialCrop = centerCrop(
      makeAspectCrop({ unit: "%", width: 90 }, 1, width, height),
      width,
      height
    );
    setCrop(initialCrop);
  };

  const handleUploadCroppedImage = async () => {
    if (!completedCrop || !imgRef.current) return;
    setIsUploading(true);
    try {
      const canvas = document.createElement("canvas");
      const scaleX = imgRef.current.naturalWidth / imgRef.current.width;
      const scaleY = imgRef.current.naturalHeight / imgRef.current.height;
      canvas.width = completedCrop.width * scaleX;
      canvas.height = completedCrop.height * scaleY;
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
          canvas.width,
          canvas.height
        );

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.9)
        );
        if (!blob) throw new Error("Gagal memproses hasil potongan gambar.");

        const uploadData = new FormData();
        uploadData.append("file", blob, `produk-${Date.now()}.jpg`);
        uploadData.append("upload_preset", "skincare_katalog");

        const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "dcq9s821p";
        const res = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
          { method: "POST", body: uploadData }
        );

        const data = await res.json();
        if (res.ok && data.secure_url) {
          onChange([...imageUrls, data.secure_url]);
          setUpImg(null);
        } else {
          throw new Error(data.error?.message || "Gagal mengunggah gambar ke server.");
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah gambar.";
      onError?.(`Gagal mengunggah gambar: ${msg}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    if (disabled) return;
    onChange(imageUrls.filter((_, idx) => idx !== indexToRemove));
  };

  return (
    <>
      {/* Crop Modal */}
      {upImg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center">
                    <CropIcon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                      Sesuaikan Foto Produk (1:1)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Geser area kotak agar kemasan tampil proporsional di katalog.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setUpImg(null)}
                  className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex justify-center bg-slate-100 dark:bg-slate-950 rounded-2xl p-3 max-h-[55vh] overflow-auto border border-slate-200/80 dark:border-slate-800">
                <ReactCrop
                  crop={crop}
                  onChange={(_, percentCrop) => setCrop(percentCrop)}
                  onComplete={(c) => setCompletedCrop(c)}
                  aspect={1}
                  className="max-w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    alt="Crop preview"
                    src={upImg}
                    onLoad={onImageLoad}
                    className="max-h-[48vh] object-contain"
                  />
                </ReactCrop>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setUpImg(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleUploadCroppedImage}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-black dark:hover:bg-teal-500 text-white text-xs font-bold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Mengunggah...
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Potong &amp; Simpan Foto
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Gallery Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Foto pertama otomatis menjadi sampul utama di katalog &amp; rekomendasi.
          </p>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {imageUrls.length} / {maxImages} foto
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
          {imageUrls.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative aspect-square rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 group shadow-xs"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`Foto produk ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              {idx === 0 && (
                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 backdrop-blur-xs text-[10px] font-bold text-white">
                  Utama
                </span>
              )}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => handleRemoveImage(idx)}
                  title="Hapus foto"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-sm cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}

          {!disabled && imageUrls.length < maxImages && (
            <label className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-400 dark:hover:border-teal-600 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all text-slate-500 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 p-3 text-center">
              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shadow-2xs">
                <UploadCloud className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Unggah Foto</span>
              <span className="text-[10px] opacity-75">Rasio 1:1</span>
              <input
                type="file"
                accept="image/*"
                onChange={onSelectFile}
                className="hidden"
              />
            </label>
          )}

          {disabled && imageUrls.length === 0 && (
            <div className="col-span-full py-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400 dark:text-slate-500">
              <AppIcon name="picture" size={16} />
              Belum ada foto produk tersimpan.
            </div>
          )}
        </div>
      </div>
    </>
  );
}
