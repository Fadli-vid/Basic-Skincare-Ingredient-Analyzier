// src/app/api/admin/reportbahan/app-reviews/route.ts
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// GET: Daftar review pengguna (paginasi 10/halaman, filter rating/status, pencarian, + agregat CSAT)
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1
    );
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "10", 10) || 10)
    );
    const ratingParam = (searchParams.get("rating") || "ALL").toUpperCase();
    const statusParam = (searchParams.get("status") || "ALL").toUpperCase();
    const search = (searchParams.get("search") || "").trim();

    const where: Prisma.AppReviewWhereInput = {};

    if (ratingParam !== "ALL") {
      const parsedRating = Number.parseInt(ratingParam, 10);
      if (parsedRating >= 1 && parsedRating <= 5) {
        where.rating = parsedRating;
      }
    }

    if (statusParam === "UNREAD") {
      where.isReviewed = false;
    } else if (statusParam === "REVIEWED") {
      where.isReviewed = true;
    } else if (statusParam === "REWARDED") {
      where.reward = { gt: 0 };
    }

    if (search) {
      where.OR = [
        { comment: { contains: search, mode: "insensitive" } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { user: { email: { contains: search, mode: "insensitive" } } },
      ];
    }

    const [
      filteredCount,
      overallAgg,
      unreadCount,
      rewardedCount,
      groupedRatings,
    ] = await Promise.all([
      prisma.appReview.count({ where }),
      prisma.appReview.aggregate({
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.appReview.count({ where: { isReviewed: false } }),
      prisma.appReview.count({ where: { reward: { gt: 0 } } }),
      prisma.appReview.groupBy({
        by: ["rating"],
        _count: { _all: true },
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(filteredCount / limit));
    const safePage = Math.min(page, totalPages);

    const items =
      filteredCount === 0
        ? []
        : await prisma.appReview.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (safePage - 1) * limit,
            take: limit,
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  image: true,
                  points: true,
                },
              },
            },
          });

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const row of groupedRatings) {
      if (row.rating >= 1 && row.rating <= 5) {
        distribution[row.rating] = row._count._all;
      }
    }

    return NextResponse.json(
      {
        items,
        pagination: {
          page: safePage,
          limit,
          totalItems: filteredCount,
          totalPages,
        },
        stats: {
          totalCount: overallAgg._count._all,
          unreadCount,
          rewardedCount,
          avgRating: overallAgg._avg.rating
            ? Number(overallAgg._avg.rating.toFixed(2))
            : 0,
          distribution,
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("GET /api/admin/reportbahan/app-reviews Error:", error);
    return NextResponse.json(
      { message: "Gagal memuat daftar review pengguna." },
      { status: 500 }
    );
  }
}

// PATCH: Tandai sudah dibaca ATAU berikan reward kredit poin ke user (dengan verifikasi sandi admin)
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const action = typeof body?.action === "string" ? body.action : "";
    const id = typeof body?.id === "string" ? body.id : "";

    if (!id || !action) {
      return NextResponse.json(
        { message: "Parameter id dan action wajib diisi." },
        { status: 400 }
      );
    }

    const review = await prisma.appReview.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true, points: true } },
      },
    });

    if (!review) {
      return NextResponse.json(
        { message: "Review pengguna tidak ditemukan." },
        { status: 404 }
      );
    }

    if (action === "TOGGLE_REVIEWED") {
      const nextReviewed =
        typeof body?.isReviewed === "boolean"
          ? body.isReviewed
          : !review.isReviewed;

      const updated = await prisma.appReview.update({
        where: { id },
        data: { isReviewed: nextReviewed },
      });

      return NextResponse.json(
        { message: "Status tinjauan diperbarui.", data: updated },
        { status: 200 }
      );
    }

    if (action === "REWARD") {
      const adminUsername =
        typeof body?.adminUsername === "string" ? body.adminUsername.trim() : "";
      const adminPassword =
        typeof body?.adminPassword === "string" ? body.adminPassword : "";
      const pointsToReward = Number.parseInt(String(body?.rewardPoints ?? ""), 10);

      if (!adminUsername || !adminPassword) {
        return NextResponse.json(
          { message: "Username dan sandi admin wajib diisi untuk mengirim reward." },
          { status: 400 }
        );
      }

      if (review.reward > 0) {
        return NextResponse.json(
          { message: "Review ini sudah pernah diberikan reward kredit sebelumnya." },
          { status: 400 }
        );
      }

      if (
        !Number.isFinite(pointsToReward) ||
        pointsToReward < 1 ||
        pointsToReward > 500
      ) {
        return NextResponse.json(
          { message: "Jumlah kredit reward harus antara 1 hingga 500 poin." },
          { status: 400 }
        );
      }

      const admin = await prisma.adminAccount.findUnique({
        where: { username: adminUsername },
      });

      if (!admin || admin.password !== adminPassword) {
        return NextResponse.json(
          { message: "Autentikasi gagal! Sandi admin tidak cocok." },
          { status: 401 }
        );
      }

      if (admin.role !== "SUPERADMIN" && admin.role !== "ADMIN") {
        return NextResponse.json(
          { message: "Akses ditolak. Hanya Admin/Superadmin yang dapat mengirim reward." },
          { status: 403 }
        );
      }

      const [updatedReview] = await prisma.$transaction([
        prisma.appReview.update({
          where: { id },
          data: {
            reward: pointsToReward,
            rewardedAt: new Date(),
            rewardedBy: admin.username,
            isReviewed: true,
          },
        }),
        prisma.user.update({
          where: { id: review.userId },
          data: { points: { increment: pointsToReward } },
        }),
        prisma.adminLog.create({
          data: {
            adminName: admin.username,
            adminEmail: admin.username,
            adminRole: admin.role,
            action: "UPDATE",
            entity: "APP_REVIEW",
            details: `Memberikan reward +${pointsToReward} kredit kepada ${review.user.name || review.user.email || review.userId} atas review aplikasi (${review.rating}/5).`,
          },
        }),
      ]);

      return NextResponse.json(
        {
          message: `Reward +${pointsToReward} kredit berhasil dikirim ke ${review.user.name || review.user.email || "pengguna"}!`,
          data: updatedReview,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { message: "Aksi tidak dikenali." },
      { status: 400 }
    );
  } catch (error: unknown) {
    console.error("PATCH /api/admin/reportbahan/app-reviews Error:", error);
    return NextResponse.json(
      { message: "Gagal memperbarui data review." },
      { status: 500 }
    );
  }
}

// DELETE: Hapus 1 review pengguna
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { message: "ID review tidak ditemukan." },
        { status: 400 }
      );
    }

    await prisma.appReview.delete({ where: { id } });

    return NextResponse.json(
      { message: "Review pengguna berhasil dihapus." },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("DELETE /api/admin/reportbahan/app-reviews Error:", error);
    return NextResponse.json(
      { message: "Gagal menghapus review pengguna." },
      { status: 500 }
    );
  }
}
