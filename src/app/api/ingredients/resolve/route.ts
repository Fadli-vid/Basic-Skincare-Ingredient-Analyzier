// src/app/api/ingredients/resolve/route.ts
import { NextResponse } from "next/server";
import {
  loadIngredientMatchIndex,
  resolveIngredientsFromText,
} from "@/lib/ingredientMatcher";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const ingredientsText = typeof body?.ingredientsText === "string" ? body.ingredientsText : "";

    if (!ingredientsText.trim()) {
      return NextResponse.json(
        {
          totalTokens: 0,
          matched: [],
          unknown: [],
          suggestedFocuses: [],
        },
        { status: 200 }
      );
    }

    const index = await loadIngredientMatchIndex();
    const resolved = resolveIngredientsFromText(ingredientsText, index);

    return NextResponse.json(resolved, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("POST Resolve Ingredients Error:", message);
    return NextResponse.json(
      { message: "Gagal memvalidasi daftar bahan terhadap kamus." },
      { status: 500 }
    );
  }
}
