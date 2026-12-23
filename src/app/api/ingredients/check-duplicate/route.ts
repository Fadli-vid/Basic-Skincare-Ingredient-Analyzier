// src/app/api/ingredients/check-duplicate/route.ts
import { NextResponse } from "next/server";
import { getIngredientDictionaryLite } from "@/lib/ingredientDictionaryCache";
import { evaluateIngredientDuplicates } from "@/lib/inciNormalizer";

export const dynamic = "force-dynamic";

/**
 * Endpoint ringan untuk validasi live anti-duplikasi di form Create & Edit bahan.
 * Memanfaatkan cache kamus Lite di memori (0 query DB pada cache hit).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = typeof body.name === "string" ? body.name : "";
    const aliases = typeof body.aliases === "string" ? body.aliases : "";
    const excludeId = typeof body.excludeId === "string" ? body.excludeId : undefined;

    if (!name.trim() && !aliases.trim()) {
      return NextResponse.json(
        { hardConflicts: [], softWarnings: [] },
        { status: 200 }
      );
    }

    const dictionary = await getIngredientDictionaryLite();
    const result = evaluateIngredientDuplicates(
      { name, aliases, excludeId },
      dictionary
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("Check Duplicate Ingredient Error:", error);
    return NextResponse.json(
      { message: "Gagal memeriksa duplikasi bahan", hardConflicts: [], softWarnings: [] },
      { status: 500 }
    );
  }
}
