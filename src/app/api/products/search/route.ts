// src/app/api/products/search/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ekstrakDaftarBahan } from "@/lib/pemisahBahan";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const limit = Math.min(10, Math.max(1, Number.parseInt(searchParams.get("limit") || "8", 10) || 8));

    if (q.length < 2) {
      return NextResponse.json({ items: [] }, { status: 200 });
    }

    const rows = await prisma.productCatalog.findMany({
      where: {
        namaProduk: { contains: q, mode: "insensitive" },
      },
      orderBy: [{ isPinKreator: "desc" }, { namaProduk: "asc" }],
      take: limit * 2,
      select: {
        id: true,
        namaProduk: true,
        tipeProduk: true,
        gambarUrl: true,
        komposisiAsli: true,
        isPinKreator: true,
        _count: {
          select: {
            ingredients: true,
          },
        },
      },
    });

    const qLower = q.toLowerCase();
    rows.sort((a, b) => {
      const aStarts = a.namaProduk.toLowerCase().startsWith(qLower) ? 0 : 1;
      const bStarts = b.namaProduk.toLowerCase().startsWith(qLower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.isPinKreator !== b.isPinKreator) return a.isPinKreator ? -1 : 1;
      return a.namaProduk.localeCompare(b.namaProduk);
    });

    const items = rows.slice(0, limit).map((p) => {
      const firstThumb = p.gambarUrl
        ? p.gambarUrl
            .split(",")
            .map((u) => u.trim())
            .find(Boolean) || ""
        : "";
      const ingredientCount =
        p._count.ingredients > 0
          ? p._count.ingredients
          : ekstrakDaftarBahan(p.komposisiAsli).length;

      return {
        id: p.id,
        namaProduk: p.namaProduk,
        tipeProduk: p.tipeProduk,
        thumbnailUrl: firstThumb,
        komposisiAsli: p.komposisiAsli,
        isPinKreator: p.isPinKreator,
        ingredientCount,
      };
    });

    return NextResponse.json({ items }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("GET Public Product Search Error:", message);
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
