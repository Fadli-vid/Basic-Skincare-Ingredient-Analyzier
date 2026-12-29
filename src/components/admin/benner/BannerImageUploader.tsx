// src/components/admin/benner/BannerImageUploader.tsx
"use client";

import { useState, useRef } from "react";
import ReactCrop, {
  Crop,
  PixelCrop,
  centerCrop,
  makeAspectCrop,
} from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import {
  UploadCloud,
  X,
  Check,
  Loader2,
  Crop as CropIcon,
  RefreshCw,
} from "lucide-react";

interface BannerImageUploaderProps {
  imageUrl: string | null;
  onChange: (nextUrl: string | null) => void;
  onError?: (message: string) => void;
}

export default function BannerImageUploader({
  imageUrl,
  onChange,
  onError,
}: BannerImageUploaderProps) {
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [isUploading, setIsUploading] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setCrop(undefined);
      setCompletedCrop(undefined);
      const reader = new FileReader();
      reader.addEventListener("load", () =>
        setImgSrc(reader.result?.toString() || null)
      );
      reader.readAsDataURL(e.target.files[0]);
      e.target.value = "";
    }
  };

  const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { width, height } = e.currentTarget;
    try {
      const initialCrop = centerCrop(
        makeAspectCrop({ unit: "%", width: 92 }, 16 / 9, width, height),
        width,
        height
      );
      setCrop(initialCrop);
    } catch {
      setCrop(centerCrop({ unit: "%", width: 80, height: 45 }, width, height));
    }
  };

  const handleUploadCropped = async () => {
    if (!completedCrop || !imgRef.current) return;
    setIsUploading(true);
    try {
      const canvas = document.createElement("canvas");
      const scaleX = imgRef.current.naturalWidth / imgRef.current.width;
      const scaleY = imgRef.current.naturalHeight / imgRef.current.height;
      canvas.width = Math.max(1, Math.round(completedCrop.width * scaleX));
      canvas.height = Math.max(1, Math.round(completedCrop.height * scaleY));

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Gagal menginisialisasi kanvas gambar.");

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
        canvas.toBlob(resolve, "image/jpeg", 0.92)
      );
      if (!blob) throw new Error("Gagal memproses hasil potongan gambar.");

      const uploadData = new FormData();
      uploadData.append("file", blob, `banner-${Date.now()}.jpg`);
      uploadData.append("upload_preset", "skincare_katalog");

      const cloudName =
        process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "dcq9s821p";
      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        { method: "POST", body: uploadData }
      );
      const data = await res.json();

      if (res.ok && data.secure_url) {
        onChange(data.secure_url);
        setImgSrc(null);
        setCrop(undefined);
        setCompletedCrop(undefined);
      } else {
        throw new Error(
          data.error?.message || "Gagal mengunggah gambar ke Cloudinary."
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengunggah foto banner.";
      onError?.(msg);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        id="bannerFotoUpload"
        type="file"
        accept="image/*"
        onChange={onSelectFile}
        className="hidden"
      />

      {/* Crop Modal */}
      {imgSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-cyan-500 to-indigo-500" />
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center shrink-0">
                    <CropIcon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                      Sesuaikan Area Banner (16:9)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Geser bingkai agar banner tampil proporsional di slider beranda.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setImgSrc(null)}
                  aria-label="Tutup modal crop"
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
                  aspect={16 / 9}
                  className="max-w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    alt="Area potong banner"
                    src={imgSrc}
                    onLoad={onImageLoad}
                    className="max-h-[48vh] object-contain"
                  />
                </ReactCrop>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setImgSrc(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isUploading || !completedCrop}
                  onClick={handleUploadCropped}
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
                      Potong &amp; Simpan Banner
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Preview Surface */}
      <div className="space-y-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Gunakan gambar beresolusi baik dengan rasio layar lebar (16:9) agar tajam di desktop maupun mobile.
        </p>

        {imageUrl ? (
          <div className="relative w-full max-w-2xl aspect-video rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-xs group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Pratinjau Banner"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white text-slate-900 text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti Gambar
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Hapus
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full max-w-2xl aspect-video rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-400 dark:hover:border-teal-600 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-all text-slate-500 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 p-6 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shadow-2xs">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Klik untuk memilih foto banner
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                PNG, JPG, atau WEBP · Otomatis dipotong rasio 16:9
              </p>
            </div>
          </button>
        )}
      </div>
    </>
  );
}
