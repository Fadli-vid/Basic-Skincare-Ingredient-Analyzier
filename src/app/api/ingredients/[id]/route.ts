// src/app/api/ingredients/[id]/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { linkIngredientToExistingProducts } from "@/lib/ingredientMatcher";
import { invalidateIngredientDictionaryCache } from "@/lib/ingredientDictionaryCache";
import {
  canonicalizeInci,
  evaluateIngredientDuplicates,
} from "@/lib/inciNormalizer";

// ========================================================
// 1. GET: Mengambil 1 bahan spesifik untuk halaman Edit
// ========================================================
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params; // Buka bungkus promise
    const ingredient = await prisma.ingredientDictionary.findUnique({
      where: { id: resolvedParams.id },
    });
    
    if (!ingredient) return NextResponse.json({ message: "Bahan tidak ditemukan" }, { status: 404 });
    return NextResponse.json(ingredient, { status: 200 });
  } catch (error) {
    return NextResponse.json({ message: "Gagal mengambil bahan" }, { status: 500 });
  }
}

// ========================================================
// 2. PUT: Mengupdate seluruh data bahan (Dari halaman Edit)
// ========================================================
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params; // Buka bungkus promise
    const body = await req.json();
    
    const cleanName = canonicalizeInci(body.name);
    if (!cleanName) {
      return NextResponse.json({ message: "Nama bahan tidak boleh kosong." }, { status: 400 });
    }
    const cleanAliasesRaw = body.aliases ? String(body.aliases).toLowerCase().trim() : null;

    // Guard Anti-Duplikasi Server-Side (kecuali baris bahan ini sendiri)
    const existingRows = await prisma.ingredientDictionary.findMany({
      select: { id: true, name: true, aliases: true },
    });
    const dupCheck = evaluateIngredientDuplicates(
      { name: cleanName, aliases: cleanAliasesRaw, excludeId: resolvedParams.id },
      existingRows
    );
    if (dupCheck.hardConflicts.length > 0) {
      return NextResponse.json(
        {
          message: dupCheck.hardConflicts[0].message,
          conflicts: dupCheck.hardConflicts,
        },
        { status: 409 }
      );
    }

    // Proses update ke database dengan Arsitektur V3
    const updatedIngredient = await prisma.ingredientDictionary.update({
      where: { id: resolvedParams.id },
      data: {
        name: cleanName,
        aliases: cleanAliasesRaw,
        type: body.type,
        functionalCategory: body.functionalCategory || "UMUM",
        benefits: body.benefits,
        comedogenicRating: Number(body.comedogenicRating) || 0,
        safeForPregnancy: Boolean(body.safeForPregnancy),
        safeForSensitive: Boolean(body.safeForSensitive),
        
        // --- DATA ARSITEKTUR V3 & V6.1 (POSISI INCI) ---
        isKeyActive: Boolean(body.isKeyActive),
        ...(typeof body.isLowDosePotent === "boolean"
          ? { isLowDosePotent: body.isLowDosePotent }
          : {}),
        ...(typeof body.isOnePercentMarker === "boolean"
          ? { isOnePercentMarker: body.isOnePercentMarker }
          : {}),
        strengthLevel: Number(body.strengthLevel) || 1,
        blacklistedSkinTypes: body.blacklistedSkinTypes || null,
        blacklistReason: body.blacklistReason || null,
        blacklistPenalty: body.blacklistPenalty !== undefined ? body.blacklistPenalty : null,
        targetFocus: body.targetFocus || null,
        aiContext: body.aiContext || null, // <-- TAMBAHAN BARU
        isVerified: Boolean(body.isVerified), // <-- TAMBAHAN BARU (Bisa diubah dari halaman Edit)
      },
    });

    // Auto-link jika nama atau alias bahan yang baru diperbarui cocok dengan produk eksisting
    let linkedProductsCount = 0;
    try {
      linkedProductsCount = await linkIngredientToExistingProducts(updatedIngredient.id);
    } catch (linkError) {
      console.error("[Auto-Link Edit Bahan] Gagal menautkan ke produk eksisting:", linkError);
    }

    invalidateIngredientDictionaryCache();
    await prisma.aiHybridCache.deleteMany({});
    console.log("[Invalidasi Cache] Seluruh cache AI-Hybrid dikosongkan karena edit bahan.");

    return NextResponse.json({ ...updatedIngredient, linkedProductsCount }, { status: 200 });
  } catch (error) {
    console.error("PUT Error:", error);
    return NextResponse.json({ message: "Gagal mengupdate bahan" }, { status: 500 });
  }
}

// ========================================================
// 3. PATCH: Mengupdate status verifikasi (Ceklis di Tabel)
// ========================================================
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params;
    const body = await req.json();
    const { isVerified } = body;

    const updatedIngredient = await prisma.ingredientDictionary.update({
      where: { id: resolvedParams.id },
      data: { isVerified: Boolean(isVerified) },
    });

    invalidateIngredientDictionaryCache();
    await prisma.aiHybridCache.deleteMany({});
    console.log("[Invalidasi Cache] Seluruh cache AI-Hybrid dikosongkan karena verifikasi bahan.");

    return NextResponse.json(updatedIngredient, { status: 200 });
  } catch (error) {
    return NextResponse.json({ message: "Gagal memverifikasi bahan" }, { status: 500 });
  }
}

// ========================================================
// 4. DELETE: Menghapus bahan
// ========================================================
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params; // Buka bungkus promise
    await prisma.ingredientDictionary.delete({
      where: { id: resolvedParams.id },
    });

    invalidateIngredientDictionaryCache();
    await prisma.aiHybridCache.deleteMany({});
    console.log("[Invalidasi Cache] Seluruh cache AI-Hybrid dikosongkan karena hapus bahan.");
    
    return NextResponse.json({ message: "Berhasil dihapus" }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ message: "Gagal menghapus bahan" }, { status: 500 });
  }
}