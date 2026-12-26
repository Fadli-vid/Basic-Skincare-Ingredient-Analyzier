// src/app/api/admin/reportbahan/route.ts
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getIngredientDictionaryLite } from "@/lib/ingredientDictionaryCache";
import {
  buildIngredientMatchIndex,
  matchSingleToken,
  type IngredientMatchIndex,
} from "@/lib/ingredientMatcher";
import {
  UNKNOWN_MAX_LENGTH,
  UNKNOWN_MIN_LENGTH,
  canonicalizeInci,
  findBestExistingCandidate,
  isGenericAliasDescriptor,
  type MinimalDictionaryRow,
} from "@/lib/inciNormalizer";

export const dynamic = "force-dynamic";

async function loadDictionaryLookupContext(): Promise<{
  matchIndex: IngredientMatchIndex;
  dictRows: MinimalDictionaryRow[];
  aliasMap: Record<string, string>;
}> {
  const dictEntries = await getIngredientDictionaryLite();
  const matchIndex = buildIngredientMatchIndex(dictEntries);
  const aliasMap: Record<string, string> = {};
  const dictRows: MinimalDictionaryRow[] = [];

  for (const item of dictEntries) {
    dictRows.push({
      id: item.id,
      name: item.name,
      aliases: item.aliases,
      type: item.type,
    });
    if (item.aliases) {
      aliasMap[item.name.toLowerCase()] = item.aliases;
    }
  }

  return { matchIndex, dictRows, aliasMap };
}

function isAlreadyKnownIngredient(
  rawName: string,
  matchIndex: IngredientMatchIndex
): boolean {
  const clean = canonicalizeInci(rawName);
  if (!clean) return true;
  const hit = matchSingleToken(clean, matchIndex);
  // Hanya anggap "sudah ada di kamus" jika cocok lewat EXACT atau ALIAS
  // (bukan FUZZY agar typo/varian ejaan tetap tampil di Pusat Tinjauan untuk diverifikasi/dijadikan alias)
  return Boolean(hit && (hit.matchType === "EXACT" || hit.matchType === "ALIAS"));
}

function getUnknownOrderBy(sort: string): Prisma.UnknownIngredientOrderByWithRelationInput[] {
  if (sort === "NEWEST") return [{ createdAt: "desc" }, { id: "asc" }];
  if (sort === "OLDEST") return [{ createdAt: "asc" }, { id: "asc" }];
  if (sort === "A_Z") return [{ name: "asc" }];
  return [{ reportCount: "desc" }, { createdAt: "desc" }];
}

// ========================================================
// 1. POST: Menerima laporan dari komponen Analyzer
// ========================================================
export async function POST(req: Request) {
  try {
    const body = await req.json();

    // CEK JALUR 1: Laporan Ketidaksesuaian dari Pengguna (Manual)
    if (body.type === "mismatch") {
      const { ingredientName, reason } = body;

      if (!ingredientName || !reason) {
        return NextResponse.json(
          { message: "Nama bahan dan alasan keluhan wajib diisi" },
          { status: 400 }
        );
      }

      const newReport = await prisma.ingredientReport.create({
        data: {
          ingredientName: ingredientName.toLowerCase().trim(),
          reason: reason.trim(),
        },
      });

      return NextResponse.json(
        {
          message: "Laporan ketidaksesuaian berhasil dikirim",
          data: newReport,
        },
        { status: 200 }
      );
    }

    // CEK JALUR 2: Laporan Bahan Asing dari Sistem (Otomatis)
    const { name } = body;

    if (!name || typeof name !== "string" || name.trim() === "") {
      return NextResponse.json({ message: "Nama bahan tidak valid" }, { status: 400 });
    }

    const cleanName = canonicalizeInci(name);
    if (
      cleanName.length < UNKNOWN_MIN_LENGTH ||
      cleanName.length > UNKNOWN_MAX_LENGTH ||
      isGenericAliasDescriptor(cleanName)
    ) {
      return NextResponse.json(
        { message: "Nama bahan generik atau di luar batas pelaporan otomatis", skipped: true },
        { status: 200 }
      );
    }

    // Cek dulu apakah bahan ini sebenarnya sudah dikenali (variasi kurung, slash sinonim, compact)
    const { matchIndex } = await loadDictionaryLookupContext();
    if (isAlreadyKnownIngredient(cleanName, matchIndex)) {
      return NextResponse.json(
        { message: "Bahan sudah dikenali di kamus", skipped: true },
        { status: 200 }
      );
    }

    const reportedIngredient = await prisma.unknownIngredient.upsert({
      where: { name: cleanName },
      update: {
        reportCount: { increment: 1 },
        isReviewed: false,
      },
      create: {
        name: cleanName,
        reportCount: 1,
      },
    });

    return NextResponse.json(
      {
        message: "Bahan asing otomatis dilaporkan",
        data: reportedIngredient,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("POST Report Error:", message);
    return NextResponse.json({ message: "Gagal menyimpan laporan ke sistem" }, { status: 500 });
  }
}

// ========================================================
// 2. GET: Mengambil daftar laporan untuk Dasbor Admin
// Mendukung mode paginasi (?page=&limit=&search=&sort=) & batch select (?action=selectable)
// ========================================================
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action");
    const isPaginated = searchParams.has("page") || searchParams.has("limit");

    // Pertahankan format lama jika dipanggil tanpa parameter paginasi/action
    if (!isPaginated && !action) {
      const [unknownReports, mismatchReports] = await Promise.all([
        prisma.unknownIngredient.findMany({
          where: { isReviewed: false },
          orderBy: { reportCount: "desc" },
        }),
        prisma.ingredientReport.findMany({
          where: { isReviewed: false },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      return NextResponse.json(
        {
          unknownReports,
          mismatchReports,
        },
        { status: 200 }
      );
    }

    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const sort = searchParams.get("sort") || "MOST_REPORTED";
    const orderBy = getUnknownOrderBy(sort);

    // Mode batch select (Pilih Semua max 200 yang cocok dengan search & belum di-claim admin lain)
    if (action === "selectable") {
      const adminName = searchParams.get("adminName") || "";
      const maxBatch = Math.min(
        200,
        Math.max(1, Number.parseInt(searchParams.get("limit") || "200", 10) || 200)
      );

      const [{ matchIndex }, rawUnknowns] = await Promise.all([
        loadDictionaryLookupContext(),
        prisma.unknownIngredient.findMany({
          where: {
            isReviewed: false,
            ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
          },
          orderBy,
          select: { id: true, name: true, analyzedBy: true },
        }),
      ]);

      const selectable = rawUnknowns
        .filter((r) => {
          if (isAlreadyKnownIngredient(r.name, matchIndex)) return false;
          if (r.analyzedBy && r.analyzedBy !== adminName) return false;
          return true;
        })
        .slice(0, maxBatch)
        .map(({ id, name }) => ({ id, name }));

      return NextResponse.json({ items: selectable }, { status: 200 });
    }

    // Mode paginasi untuk tabel bahan asing + data laporan pengguna
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10)
    );

    const [{ matchIndex, dictRows, aliasMap }, rawUnknownKeys, mismatchReports] = await Promise.all([
      loadDictionaryLookupContext(),
      prisma.unknownIngredient.findMany({
        where: { isReviewed: false },
        orderBy,
        select: { id: true, name: true },
      }),
      prisma.ingredientReport.findMany({
        where: { isReviewed: false },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          ingredientName: true,
          reason: true,
          createdAt: true,
          analyzedBy: true,
        },
      }),
    ]);

    const activeUnknownKeys = rawUnknownKeys.filter(
      (r) => !isAlreadyKnownIngredient(r.name, matchIndex)
    );

    const matchingUnknownKeys = search
      ? activeUnknownKeys.filter((r) => r.name.toLowerCase().includes(search))
      : activeUnknownKeys;

    const totalItems = matchingUnknownKeys.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const pageIds = matchingUnknownKeys
      .slice((safePage - 1) * limit, safePage * limit)
      .map((r) => r.id);

    const rawPageUnknowns =
      pageIds.length === 0
        ? []
        : await prisma.unknownIngredient.findMany({
            where: { id: { in: pageIds } },
            orderBy,
            select: {
              id: true,
              name: true,
              reportCount: true,
              createdAt: true,
              analyzedBy: true,
            },
          });

    // Hitung saran kandidat bahan eksisting terdekat hanya untuk maks 10 baris di halaman aktif
    const unknownReports = rawPageUnknowns.map((item) => ({
      ...item,
      suggestedMatch: findBestExistingCandidate(item.name, dictRows),
    }));

    const mismatchAliases: Record<string, string> = {};
    const mismatchGroups = new Set<string>();
    for (const report of mismatchReports) {
      mismatchGroups.add(report.ingredientName);
      const key = report.ingredientName.toLowerCase();
      if (aliasMap[key] && !mismatchAliases[key]) {
        mismatchAliases[key] = aliasMap[key];
      }
    }

    return NextResponse.json(
      {
        unknownReports,
        unknownPagination: {
          page: safePage,
          limit,
          totalItems,
          totalPages,
        },
        mismatchReports,
        mismatchAliases,
        stats: {
          unknownCount: activeUnknownKeys.length,
          mismatchGroupCount: mismatchGroups.size,
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("GET Reports Error:", message);
    return NextResponse.json({ message: "Gagal mengambil data laporan bahan" }, { status: 500 });
  }
}

// ========================================================
// 3. DELETE: Menghapus laporan berdasarkan jenisnya
// ========================================================
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const type = searchParams.get("type");

    if (!id) return NextResponse.json({ message: "ID laporan tidak ditemukan" }, { status: 400 });

    if (type === "mismatch") {
      await prisma.ingredientReport.delete({
        where: { id },
      });
    } else {
      await prisma.unknownIngredient.delete({
        where: { id },
      });
    }

    return NextResponse.json({ message: "Laporan berhasil dihapus" }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("DELETE Report Error:", message);
    return NextResponse.json({ message: "Gagal menghapus laporan" }, { status: 500 });
  }
}

// ========================================================
// 4. PATCH: Mengklaim atau melepas analisis bahan
// ========================================================
export async function PATCH(req: Request) {
  try {
    const { id, type, adminName, action } = await req.json();

    if (!id || !type) {
      return NextResponse.json({ message: "Data tidak lengkap" }, { status: 400 });
    }

    const data =
      action === "claim"
        ? { analyzedBy: adminName, analyzedAt: new Date() }
        : { analyzedBy: null, analyzedAt: null };

    if (type === "mismatch") {
      await prisma.ingredientReport.update({
        where: { id },
        data,
      });
    } else {
      await prisma.unknownIngredient.update({
        where: { id },
        data,
      });
    }

    return NextResponse.json({ message: "Status berhasil diperbarui" }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("PATCH Report Error:", message);
    return NextResponse.json({ message: "Gagal memperbarui status analisis" }, { status: 500 });
  }
}
