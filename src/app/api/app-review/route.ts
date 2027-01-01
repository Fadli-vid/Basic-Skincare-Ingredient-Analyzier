// src/app/api/app-review/route.ts
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const REVIEW_COOLDOWN_DAYS = 30;
const REVIEW_COOLDOWN_MS = REVIEW_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
const MIN_ANALYSES_FOR_AUTO_PROMPT = 2;
const MAX_COMMENT_LENGTH = 500;

const ALLOWED_CONTEXTS = new Set([
  "SINGLE_ANALYZER",
  "DASHBOARD",
  "MANUAL_MENU",
]);
const ALLOWED_MODES = new Set(["FAST", "HYBRID"]);

// GET: Cek kelayakan tampil pop-up review untuk user login saat ini
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json(
        {
          eligible: false,
          canSubmitManually: false,
          analysisCount: 0,
          nextEligibleAt: null,
        },
        { status: 200 }
      );
    }

    const userId = (session.user as { id?: string }).id;
    if (!userId) {
      return NextResponse.json(
        {
          eligible: false,
          canSubmitManually: false,
          analysisCount: 0,
          nextEligibleAt: null,
        },
        { status: 200 }
      );
    }

    const [analysisCount, lastReview] = await Promise.all([
      prisma.analysisHistory.count({ where: { userId } }),
      prisma.appReview.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);

    const now = Date.now();
    const lastTime = lastReview ? lastReview.createdAt.getTime() : 0;
    const inCooldown = Boolean(lastReview && now - lastTime < REVIEW_COOLDOWN_MS);
    const nextEligibleAt =
      inCooldown && lastReview
        ? new Date(lastTime + REVIEW_COOLDOWN_MS).toISOString()
        : null;

    const canSubmitManually = !inCooldown;
    const eligible =
      !inCooldown && analysisCount >= MIN_ANALYSES_FOR_AUTO_PROMPT;

    return NextResponse.json(
      {
        eligible,
        canSubmitManually,
        analysisCount,
        nextEligibleAt,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("GET /api/app-review Error:", error);
    return NextResponse.json(
      {
        eligible: false,
        canSubmitManually: false,
        analysisCount: 0,
        nextEligibleAt: null,
      },
      { status: 500 }
    );
  }
}

// POST: Simpan review kepuasan aplikasi dari user login
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json(
        { message: "Silakan masuk terlebih dahulu untuk mengirim ulasan." },
        { status: 401 }
      );
    }

    const userId = (session.user as { id?: string }).id;
    if (!userId) {
      return NextResponse.json(
        { message: "Sesi pengguna tidak valid." },
        { status: 401 }
      );
    }

    const body = await req.json();
    const rating = Number(body?.rating);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { message: "Pilih tingkat kepuasan (1–5) terlebih dahulu." },
        { status: 400 }
      );
    }

    const rawComment =
      typeof body?.comment === "string" ? body.comment.trim() : "";
    const comment =
      rawComment.length > 0 ? rawComment.slice(0, MAX_COMMENT_LENGTH) : null;

    const rawContext =
      typeof body?.pageContext === "string"
        ? body.pageContext.trim().toUpperCase()
        : "MANUAL_MENU";
    const pageContext = ALLOWED_CONTEXTS.has(rawContext)
      ? rawContext
      : "MANUAL_MENU";

    const rawMode =
      typeof body?.analysisMode === "string"
        ? body.analysisMode.trim().toUpperCase()
        : "";
    const analysisMode = ALLOWED_MODES.has(rawMode) ? rawMode : null;

    // Cek batas 1x per 30 hari di server
    const lastReview = await prisma.appReview.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    if (lastReview) {
      const elapsed = Date.now() - lastReview.createdAt.getTime();
      if (elapsed < REVIEW_COOLDOWN_MS) {
        const nextDate = new Date(
          lastReview.createdAt.getTime() + REVIEW_COOLDOWN_MS
        );
        return NextResponse.json(
          {
            message: `Kamu sudah mengirim ulasan dalam ${REVIEW_COOLDOWN_DAYS} hari terakhir. Ulasan berikutnya dapat dikirim setelah ${nextDate.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}.`,
            nextEligibleAt: nextDate.toISOString(),
          },
          { status: 429 }
        );
      }
    }

    const created = await prisma.appReview.create({
      data: {
        userId,
        rating,
        comment,
        pageContext,
        analysisMode,
      },
    });

    const nextEligibleAt = new Date(
      created.createdAt.getTime() + REVIEW_COOLDOWN_MS
    ).toISOString();

    return NextResponse.json(
      {
        message: "Terima kasih! Masukanmu sangat membantu pengembangan SkinTech.",
        data: created,
        nextEligibleAt,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("POST /api/app-review Error:", error);
    return NextResponse.json(
      { message: "Gagal menyimpan ulasan. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
