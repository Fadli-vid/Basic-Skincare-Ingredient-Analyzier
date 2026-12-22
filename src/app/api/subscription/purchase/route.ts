// src/app/api/subscription/purchase/route.ts
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import {
  getSubscriptionConfig,
  TOPUP_TEMPORARILY_CLOSED,
  DEFAULT_INITIAL_POINTS,
  DEFAULT_DAILY_REFRESH,
  DAILY_REFRESH_MAX_POINTS,
} from "@/lib/config";

export async function POST(req: Request) {
  try {
    if (TOPUP_TEMPORARILY_CLOSED) {
      return NextResponse.json(
        {
          message: `Fitur Top Up kredit sedang ditutup sementara selama integrasi payment gateway resmi. Akun baru mendapatkan ${DEFAULT_INITIAL_POINTS} kredit dan bonus +${DEFAULT_DAILY_REFRESH} kredit/hari (maks. ${DAILY_REFRESH_MAX_POINTS}).`,
        },
        { status: 503 }
      );
    }

    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Akses ditolak. Silakan login." }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const body = await req.json();
    const { packageName, paymentType } = body;

    if (!packageName || !paymentType) {
      return NextResponse.json({ message: "Paket dan metode pembayaran wajib dipilih." }, { status: 400 });
    }

    // Ambil konfigurasi langganan dari DB
    const config = await getSubscriptionConfig();
    const initialPoints = config.initialPoints;

    // Tentukan jumlah poin dan harga berdasarkan nama paket secara dinamis
    let amount = 0;
    let price = 0;

    if (packageName === "PRO") {
      amount = config.pointsPro;
      price = config.pricePro;
    } else if (packageName === "PRO_PLUS") {
      amount = config.pointsProPlus;
      price = config.priceProPlus;
    } else {
      return NextResponse.json({ message: "Paket langganan tidak valid." }, { status: 400 });
    }

    // Validasi metode pembayaran
    const validPaymentTypes = ["GOPAY", "DANA", "BANK_VA"];
    if (!validPaymentTypes.includes(paymentType)) {
      return NextResponse.json({ message: "Metode pembayaran tidak didukung." }, { status: 400 });
    }

    // Ambil data user saat ini
    const user = await prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user) {
      return NextResponse.json({ message: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    // Tambahkan poin ke saldo user
    const currentPoints = user.points ?? initialPoints;
    const newPoints = currentPoints + amount;

    // Transaksi Database: Tambah poin & Simpan riwayat transaksi sebagai SUCCESS
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { points: newPoints }
      }),
      prisma.pointTransaction.create({
        data: {
          userId,
          amount,
          price,
          packageName,
          paymentType,
          status: "SUCCESS"
        }
      })
    ]);

    return NextResponse.json({
      message: `Pembelian ${packageName} berhasil! Saldo poin Anda sekarang ${newPoints}.`,
      points: newPoints
    }, { status: 200 });

  } catch (error) {
    console.error("API Purchase Error:", error);
    return NextResponse.json({ message: "Terjadi kesalahan pada server saat memproses transaksi." }, { status: 500 });
  }
}
