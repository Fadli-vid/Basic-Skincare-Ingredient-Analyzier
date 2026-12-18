// src/app/api/profile/route.ts
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getSubscriptionConfig } from "@/lib/config";

// ==========================================
// GET: MENGAMBIL DATA PROFIL PENGGUNA
// ==========================================
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Akses ditolak. Silakan login." }, { status: 401 });
    }

    const userId = (session.user as { id: string }).id;

    // Cari user di database dengan relasi profil
    let user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      return NextResponse.json({ message: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    // Ambil konfigurasi langganan dari DB
    const config = await getSubscriptionConfig();
    const initialPoints = config.initialPoints;
    const dailyRefresh = config.dailyRefresh;

    // --- LAZY DAILY REFRESH LOGIC ---
    const now = new Date();
    const lastRefresh = user.lastPointRefresh || now;

    // Hitung perbedaan hari kalender (berdasarkan pergantian hari pada pukul 24:00/00:00)
    const d1 = new Date(lastRefresh);
    d1.setHours(0, 0, 0, 0);
    const d2 = new Date(now);
    d2.setHours(0, 0, 0, 0);
    const diffDays = Math.floor((d2.getTime() - d1.getTime()) / (24 * 60 * 60 * 1000));

    let updatedPoints = user.points ?? initialPoints;
    let shouldUpdateUser = false;
    const updateData: { points?: number; lastPointRefresh?: Date } = {};

    if (diffDays > 0) {
      updatedPoints = (user.points ?? initialPoints) + (diffDays * dailyRefresh);
      updateData.points = updatedPoints;
      updateData.lastPointRefresh = now;
      shouldUpdateUser = true;
    }

    // Pengaman jika points bernilai null di database (migrasi user lama)
    if (user.points === null || user.points === undefined) {
      updateData.points = initialPoints;
      shouldUpdateUser = true;
    }
    if (!user.lastPointRefresh) {
      updateData.lastPointRefresh = now;
      shouldUpdateUser = true;
    }

    if (shouldUpdateUser) {
      user = await prisma.user.update({
        where: { id: userId },
        data: updateData,
        include: { profile: true },
      });
    }

    // Kirimkan format objek gabungan agar tetap kompatibel dengan pembacaan langsung `.skinType`
    // maupun pembacaan properti `.profile`
    return NextResponse.json({
      profile: user.profile,
      points: user.points ?? initialPoints,
    }, { status: 200 });

  } catch (error) {
    console.error("API GET Profile Error:", error);
    return NextResponse.json({ message: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

const VALID_PREGNANCY_STATUSES = ["NONE", "PREGNANT", "NURSING", "BOTH"] as const;
type PregnancyStatus = (typeof VALID_PREGNANCY_STATUSES)[number];

function normalizePregnancyStatus(
  rawStatus: unknown,
  legacyFlag: unknown
): PregnancyStatus {
  if (typeof rawStatus === "string") {
    const upper = rawStatus.trim().toUpperCase();
    if ((VALID_PREGNANCY_STATUSES as readonly string[]).includes(upper)) {
      return upper as PregnancyStatus;
    }
  }
  return Boolean(legacyFlag) ? "PREGNANT" : "NONE";
}

// ==========================================
// POST: MENYIMPAN / MEMPERBARUI PROFIL
// ==========================================
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Akses ditolak. Silakan login." }, { status: 401 });
    }

    const userId = (session.user as { id: string }).id;
    const body = await req.json();
    const {
      name,
      skinType,
      age,
      severity,
      primaryFocus,
      allergies,
      isPregnantOrNursing,
      pregnancyStatus,
      hasBarrierCondition,
      usingPrescriptionAcneMed,
    } = body;

    const normalizedPregnancyStatus = normalizePregnancyStatus(
      pregnancyStatus,
      isPregnantOrNursing
    );
    const syncedIsPregnantOrNursing = normalizedPregnancyStatus !== "NONE";
    const normalizedBarrierCondition = Boolean(hasBarrierCondition);
    const normalizedPrescriptionAcneMed = Boolean(usingPrescriptionAcneMed);
    const normalizedAllergies =
      typeof allergies === "string" ? allergies.trim() : null;

    // 1. Perbarui Nama di tabel User (Bawaan Google)
    if (name) {
      await prisma.user.update({
        where: { id: userId },
        data: { name: String(name).trim() },
      });
    }

    // 2. Simpan/Perbarui data Profil Kulit (backward-compatible)
    const profile = await prisma.profile.upsert({
      where: { userId: userId },
      update: {
        skinType,
        age: Number(age),
        severity,
        primaryFocus,
        allergies: normalizedAllergies,
        isPregnantOrNursing: syncedIsPregnantOrNursing,
        pregnancyStatus: normalizedPregnancyStatus,
        hasBarrierCondition: normalizedBarrierCondition,
        usingPrescriptionAcneMed: normalizedPrescriptionAcneMed,
      },
      create: {
        userId,
        skinType,
        age: Number(age),
        severity,
        primaryFocus,
        allergies: normalizedAllergies,
        isPregnantOrNursing: syncedIsPregnantOrNursing,
        pregnancyStatus: normalizedPregnancyStatus,
        hasBarrierCondition: normalizedBarrierCondition,
        usingPrescriptionAcneMed: normalizedPrescriptionAcneMed,
      },
    });

    return NextResponse.json(
      { message: "Profil berhasil disimpan!", profile },
      { status: 200 }
    );

  } catch (error) {
    console.error("API Profile Error:", error);
    return NextResponse.json({ message: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}