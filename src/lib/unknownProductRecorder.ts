// src/lib/unknownProductRecorder.ts
import { ProductType } from "@prisma/client";
import { prisma } from "./prisma";
import { normalizeProductName } from "./ingredientMatcher";

const VALID_PRODUCT_TYPES = new Set<string>(Object.values(ProductType));
const IGNORED_GENERIC_NAMES = new Set([
  "produk",
  "produk tanpa nama",
  "produk analisis",
  "tanpa nama",
  "test",
  "tes",
  "skincare",
  "unknown",
]);

interface RecordUnknownProductParams {
  productId?: string | null;
  productName?: string | null;
  productType?: string | null;
  ingredients?: string | null;
}

/**
 * Mencatat produk baru ke antrean UnknownProduct secara non-blocking
 * setelah analisis dijalankan, jika produk belum ada di ProductCatalog.
 *
 * Mengembalikan `catalogProductId` jika produk ternyata sudah ada di katalog
 * (agar AnalysisHistory.productId bisa tertaut secara akurat), atau `null`.
 */
export async function recordUnknownProductIfNeeded({
  productId,
  productName,
  productType,
  ingredients,
}: RecordUnknownProductParams): Promise<string | null> {
  try {
    // 1. Jika user memilih langsung dari dropdown katalog, verifikasi ID-nya
    if (typeof productId === "string" && productId.trim()) {
      const existingById = await prisma.productCatalog.findUnique({
        where: { id: productId.trim() },
        select: { id: true },
      });
      if (existingById) return existingById.id;
    }

    // 2. Validasi nama produk (wajib >= 3 karakter & bukan placeholder generik)
    const trimmedName = typeof productName === "string" ? productName.trim() : "";
    if (trimmedName.length < 3) return null;

    const normalizedName = normalizeProductName(trimmedName);
    if (normalizedName.length < 3 || IGNORED_GENERIC_NAMES.has(normalizedName)) {
      return null;
    }

    // 3. Cek cepat apakah produk sudah terdaftar di ProductCatalog (case-insensitive)
    const existingByName = await prisma.productCatalog.findFirst({
      where: {
        namaProduk: { equals: trimmedName, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existingByName) {
      return existingByName.id;
    }

    // 4. Catat / increment ke UnknownProduct
    const safeType: ProductType =
      typeof productType === "string" && VALID_PRODUCT_TYPES.has(productType.toUpperCase())
        ? (productType.toUpperCase() as ProductType)
        : ProductType.FACEWASH;

    const trimmedIngredients = typeof ingredients === "string" ? ingredients.trim() : "";
    if (!trimmedIngredients) return null;

    const existingPending = await prisma.unknownProduct.findUnique({
      where: { normalizedName },
      select: { id: true, komposisiAsli: true },
    });

    if (existingPending) {
      await prisma.unknownProduct.update({
        where: { id: existingPending.id },
        data: {
          reportCount: { increment: 1 },
          isReviewed: false,
          tipeProduk: safeType,
          // Perbarui komposisi jika entri baru lebih lengkap
          ...(trimmedIngredients.length > existingPending.komposisiAsli.length
            ? { komposisiAsli: trimmedIngredients }
            : {}),
        },
      });
    } else {
      await prisma.unknownProduct.create({
        data: {
          normalizedName,
          namaProduk: trimmedName,
          tipeProduk: safeType,
          komposisiAsli: trimmedIngredients,
          reportCount: 1,
        },
      });
    }

    return null;
  } catch (error: unknown) {
    // Jangan pernah gagalkan proses analisis utama jika pencatatan gagal
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("recordUnknownProductIfNeeded Error (non-blocking):", message);
    return null;
  }
}
