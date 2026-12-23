// src/lib/splitAliases.ts
// =========================================================
// FUNGSI UNIVERSAL PEMISAH ALIAS
// Mendukung format baru (titik koma ";") dan format lama (koma ",")
// sekaligus melindungi koma pada angka kimia (mis. "1,2-hexanediol").
// =========================================================

const COMMA_PLACEHOLDER = "__KOMA_ANGKA__";

function splitRawProtected(aliasStr: string): string[] {
  // Lindungi koma di antara digit (mis. "1,2-hexanediol", "1,3-propanediol", "c10,30")
  const protectedStr = aliasStr.replace(/(\d),(\d)/g, `$1${COMMA_PLACEHOLDER}$2`);
  return protectedStr
    .split(/;|,(?![^()]*\))/g)
    .map((part) => part.replace(new RegExp(COMMA_PLACEHOLDER, "g"), ",").trim())
    .filter((part) => part.length > 0);
}

/**
 * Membagi string alias menjadi array lowercase yang dibersihkan untuk pencocokan.
 * - Mendukung pemisahan dengan ";" ATAU "," (selama koma bukan di dalam kurung atau angka kimia)
 * - Merapikan spasi di sekitar tanda "/" dan spasi ganda.
 */
export function splitAliases(aliasStr: string | null | undefined): string[] {
  if (!aliasStr || !aliasStr.trim()) return [];

  return splitRawProtected(aliasStr)
    .map((a) =>
      a
        .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
        .replace(/\u00a0/g, " ")
        .replace(/[()]/g, "")
        .replace(/\s*\/\s*/g, "/")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase()
    )
    .filter((a) => a.length > 0);
}

/**
 * Versi "raw" tanpa lowercase/hapus kurung, untuk ditampilkan ke user (misal di UI).
 */
export function splitAliasesRaw(aliasStr: string | null | undefined): string[] {
  if (!aliasStr || !aliasStr.trim()) return [];
  return splitRawProtected(aliasStr);
}
