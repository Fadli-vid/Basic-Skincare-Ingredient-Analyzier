// src/lib/inciNormalizer.ts
// =========================================================================
// SINGLE SOURCE OF TRUTH: NORMALISASI, PENCOCOKAN CERDAS, & ANTI-DUPLIKASI INCI
// Digunakan seragam oleh parser, scoringEngine, ingredientMatcher, reportbahan,
// form create/edit admin, API ingredients, dan Deep Research.
// =========================================================================

import { splitAliases } from "./splitAliases";

export const UNKNOWN_MIN_LENGTH = 2;
export const UNKNOWN_MAX_LENGTH = 90;

/**
 * Daftar frasa deskriptif generik yang kadang ditulis AI ke kolom aliases.
 * Tidak dipakai sebagai pemicu konflik duplikasi keras maupun matching sinonim ambigu.
 */
export const GENERIC_ALIAS_DESCRIPTORS = new Set<string>([
  "1",
  "2",
  "1,2",
  "ester",
  "esters",
  "copolymer",
  "crosspolymer",
  "polymer",
  "extract",
  "oil",
  "acid",
  "wax",
  "gum",
  "butter",
  "salt",
  "ingredients",
  "ingredients overview",
  "may contain",
  "rheology modifier",
  "thickening agent",
  "pengental polimer",
  "polymer thickener",
  "acrylic polymer",
  "silicone elastomer",
  "silikon elastomer",
  "silicone copolymer",
  "silicone emulsifier",
  "amino acid surfactant",
  "surfaktan asam amino",
  "amphoteric surfactant",
  "zwitterionic surfactant",
  "mild anionic surfactant",
  "mild coconut surfactant",
  "non-ionic surfactant",
  "nonionic surfactant",
  "non-ionic emulsifier",
  "nonionic emulsifier",
  "pengemulsi non-ionik",
  "pembersih lembut",
  "pembersih berbasis gula",
  "sugar-based surfactant",
  "conditioning polymer",
  "kationik polimer",
  "polycationic conditioning polymer",
  "film-forming polymer",
  "emollient ester",
  "emollient coconut",
  "ester kelapa",
  "oil-absorbing beads",
  "matte-finish polymer",
  "polymer stabilizer",
  "polyacrylate-based thickener",
  "polyacrylamide-based thickener",
  "cross-linked polyacrylic acid",
  "alkyl polyglucoside",
  "alkylpolyglucoside",
]);

/**
 * Normalisasi kanonik standar INCI:
 * - Hapus zero-width chars & ubah NBSP menjadi spasi biasa
 * - Rapikan spasi di kedua sisi tanda "/" ("Aqua / Water" -> "aqua/water")
 * - Rapikan spasi ganda, titik ujung, dan ubah ke lowercase
 */
export function canonicalizeInci(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .replace(/\.+$/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Menghapus seluruh isi tanda kurung (...) dari nama INCI.
 * Contoh: "Melaleuca Alternifolia (Tea Tree) Leaf Oil" -> "melaleuca alternifolia leaf oil"
 */
export function stripParentheticals(raw: string | null | undefined): string {
  const canonical = canonicalizeInci(raw);
  if (!canonical) return "";
  return canonical
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mengekstrak seluruh isi tanda kurung (...) yang bermakna (bukan angka/persentase).
 * Contoh: "Butyrospermum Parkii (Shea) Butter" -> ["shea"]
 */
export function extractParentheticalContents(raw: string | null | undefined): string[] {
  const canonical = canonicalizeInci(raw);
  if (!canonical || !canonical.includes("(")) return [];

  const results: string[] = [];
  const regex = /\(([^()]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(canonical)) !== null) {
    const inner = canonicalizeInci(match[1]);
    if (!inner || inner.length < 2) continue;
    // Abaikan jika murni angka/persentase seperti "10%" atau "0.5"
    if (/^\d+(?:[.,]\d+)?\s*%?$/.test(inner)) continue;
    if (!results.includes(inner)) results.push(inner);
  }
  return results;
}

/**
 * Kunci kompak (menghapus spasi, tanda hubung, underscore, titik, koma, dan kurung)
 * TETAPI tetap mempertahankan tanda "/" agar senyawa majemuk tetap terstruktur.
 * Contoh: "Sodium Acryloyldimethyl Taurate" -> "sodiumacryloyldimethyltaurate"
 *         "Acrylamide / Sodium Acryloyldimethyltaurate Copolymer" -> "acrylamide/sodiumacryloyldimethyltauratecopolymer"
 */
export function toCompactInciKey(raw: string | null | undefined): string {
  const canonical = canonicalizeInci(raw);
  if (!canonical) return "";
  return canonical.replace(/[\s\-_\.,\(\)\[\]]+/g, "");
}

/**
 * Kunci kompak setelah membuang isi tanda kurung.
 * Contoh: "Melaleuca Alternifolia (Tea Tree) Leaf Oil" -> "melaleucaalternifolialeaf oil" -> "melaleucaalternifolialeafoil"
 */
export function toStrippedCompactKey(raw: string | null | undefined): string {
  const stripped = stripParentheticals(raw);
  if (!stripped) return "";
  return stripped.replace(/[\s\-_\.,\(\)\[\]]+/g, "");
}

export function isGenericAliasDescriptor(raw: string | null | undefined): boolean {
  const canonical = canonicalizeInci(raw);
  if (!canonical || canonical.length < 2) return true;
  if (GENERIC_ALIAS_DESCRIPTORS.has(canonical)) return true;
  if (GENERIC_ALIAS_DESCRIPTORS.has(toCompactInciKey(canonical))) return true;
  return false;
}

/**
 * CHEMICAL COMPOUND GUARD:
 * Menentukan apakah tanda "/" di dalam nama INCI menandakan SATU senyawa kimia majemuk
 * (polimer, ester, kopolimer, fermentasi, multi-bagian tumbuhan) yang DILARANG DIPECAH,
 * ataukah hanya penulisan sinonim multi-nama/multi-bahasa (seperti "Aqua/Water/Eau",
 * "Parfum/Fragrance", "Paraffinum Liquidum/Mineral Oil/Huile Minerale", "CI 77891/Titanium Dioxide").
 *
 * Contoh HARUS true (JANGAN DIPECAH):
 * - "Acrylamide/Sodium Acryloyldimethyltaurate Copolymer" (aman, BUKAN Acrylamide TOXIC!)
 * - "PEG-6 Caprylic/Capric Glycerides"
 * - "Caprylic/Capric Triglyceride"
 * - "Acrylates/C10-30 Alkyl Acrylate Crosspolymer"
 * - "Lactobacillus/Soymilk Ferment Filtrate"
 * - "Styrax Japonicus Branch/Fruit/Leaf Extract"
 * - "Caprylyl/Capryl Glucoside"
 * - "Bis-PEG/PPG-20/5 PEG/PPG-20/5 Dimethicone"
 *
 * Contoh HARUS false (BOLEH dicek sebagai sinonim multi-nama):
 * - "Aqua/Water/Eau"
 * - "Water / Aqua"
 * - "Fragrance / Parfum"
 * - "Paraffinum Liquidum/Mineral Oil/Huile Minerale"
 * - "CI 77891 / Titanium Dioxide"
 * - "Tocopherol / Vitamin E"
 */
const COMPOUND_SLASH_KEYWORDS =
  /\b(copolymers?|crosspolymers?|polymers?|glycerides?|triglycerides?|dicaprylate|dicaprate|caprylate|caprate|caprylic|capric|acrylates?|methacrylates?|taurates?|acrylamide|dimethicones?|siloxanes?|silicates?|glucosides?|glucamides?|ferments?|filtrates?|lysates?|esters?|alkyl|alkanes?|stearates?|oleates?|palmitates?|myristates?|laurates?|lauryl|myristoyl|lauroyl|capryloyl|caproyl|caprylyl|capryl|glutamates?|gluconates?|isostearates?|lactates?|citrates?|acetates?|benzoates?|salicylates?|sulfates?|phosphates?|chlorides?|hydroxides?|carbonates?|vp|pvm|ma|c\d{1,2}-\d{1,2})\b/i;

const COMPOUND_PEG_PPG = /(?:^|[\s\-\/])(?:peg|ppg)(?:[\-\/\s\d]|$)/i;

const PLANT_PART_SLASH =
  /\b(leaf|stem|root|fruit|flower|branch|bark|seed|peel|bud|kernel|hull|shell|shoot|twig|resin|sap|juice|bulb)\/(leaf|stem|root|fruit|flower|branch|bark|seed|peel|bud|kernel|hull|shell|shoot|twig|resin|sap|juice|bulb)\b/i;

const SHARED_TAIL_HEADS =
  /\b(extracts?|oils?|butters?|waxes?|acids?|alcohols?|waters?|powders?|juices?|complex(?:es)?|blends?|peptides?|proteins?|ceramides?)$/i;

export function isCompoundSlashInci(raw: string | null | undefined): boolean {
  const canonical = canonicalizeInci(raw);
  if (!canonical.includes("/")) return false;

  // Pengecualian eksplisit untuk kode pewarna/pigmen CI (mis. "CI 77891/Titanium Dioxide")
  if (/^ci\s*\d{5}\//.test(canonical) || /\/ci\s*\d{5}$/.test(canonical)) {
    return false;
  }

  // 1. Mengandung kata kunci polimer/ester/ferment/kimia majemuk
  if (COMPOUND_SLASH_KEYWORDS.test(canonical)) return true;
  if (COMPOUND_PEG_PPG.test(canonical)) return true;
  if (PLANT_PART_SLASH.test(canonical)) return true;
  if (/\boil\/extract\b/i.test(canonical) || /\bextract\/oil\b/i.test(canonical)) return true;

  // 2. Cek apakah hanya segmen terakhir yang memiliki kata benda kepala ("A/B Extract", "A/B Oil")
  //    Jika segmen pertama tidak memiliki kepala dan hanya segmen terakhir yg punya -> senyawa gabungan!
  const segments = canonical.split("/").map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 2) {
    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];
    const lastTailMatch = lastSeg.match(SHARED_TAIL_HEADS);
    if (lastTailMatch) {
      const tailWord = lastTailMatch[1].toLowerCase().replace(/s$/, "");
      // Contoh compound: "rosa canina/rosa rubiginosa seed oil" (segmen 1 tidak punya "oil", segmen akhir punya "oil")
      // Contoh sinonim: "paraffinum liquidum/mineral oil/huile minerale" (segmen akhir "huile minerale", bukan kepala sama)
      // Contoh sinonim: "butyrospermum parkii butter/shea butter" (kedua segmen punya "butter")
      const otherSegHasSameHead = segments
        .slice(0, -1)
        .some((s) => s.includes(tailWord));
      if (!otherSegHasSameHead && !firstSeg.includes(" ")) {
        // Satu kata sebelum "/" diikuti frasa berakhiran extract/oil/acid/dll -> besar kemungkinan senyawa gabungan
        return true;
      }
      // Jika semua segmen kecuali terakhir hanya kata sifat/prefix pendek tanpa sinonim bahasa lain
      if (
        !otherSegHasSameHead &&
        /\b(extract|filtrate|ferment|acid|butter|wax|powder|juice|complex|blend)s?$/i.test(lastSeg)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Memecah tanda "/" menjadi daftar segmen sinonim HANYA JIKA aman (bukan senyawa majemuk).
 * Contoh: "Aqua/Water/Eau" -> ["aqua", "water", "eau"]
 * Contoh: "Acrylamide/Sodium Acryloyldimethyltaurate Copolymer" -> []
 */
export function extractSafeSlashSynonyms(raw: string | null | undefined): string[] {
  const canonical = canonicalizeInci(raw);
  if (!canonical.includes("/") || isCompoundSlashInci(canonical)) {
    return [];
  }

  return canonical
    .split("/")
    .map((seg) => canonicalizeInci(seg))
    .filter((seg) => seg.length >= 2);
}

const PLURALIZABLE_TAILS = [
  "triglyceride",
  "glyceride",
  "peptide",
  "ceramide",
  "extract",
  "oil",
  "acid",
  "ester",
  "alcohol",
  "lipid",
  "butter",
  "wax",
  "seed",
  "leaf",
  "root",
  "flower",
  "fruit",
];

/**
 * Menghasilkan variasi tunggal/jamak aman untuk akhiran kosmetik yang umum.
 * Contoh: "caprylic/capric triglycerides" -> ["caprylic/capric triglyceride"]
 */
export function buildSingularPluralVariants(term: string): string[] {
  const canonical = canonicalizeInci(term);
  if (!canonical || canonical.length < 8) return [];

  const variants: string[] = [];
  for (const tail of PLURALIZABLE_TAILS) {
    if (canonical.endsWith(`${tail}s`)) {
      variants.push(canonical.slice(0, -1));
    } else if (canonical.endsWith(tail)) {
      variants.push(`${canonical}s`);
    }
  }
  return variants;
}

/**
 * Menghasilkan daftar terurut kandidat pencarian untuk 1 token bahan INCI:
 * 1. Canonical utuh
 * 2. Versi tanpa tanda kurung (...)
 * 3. Variasi tunggal/jamak aman dari (1) & (2)
 * 4. Segmen sinonim "/" (HANYA jika lolos Chemical Compound Guard)
 * 5. Isi tanda kurung (...) yang bukan angka (sebagai fallback)
 */
export function buildInciSearchTerms(rawInput: string): string[] {
  const canonical = canonicalizeInci(rawInput);
  if (!canonical) return [];

  const terms: string[] = [];
  const pushUnique = (val: string) => {
    const cleaned = canonicalizeInci(val);
    if (cleaned && !terms.includes(cleaned)) {
      terms.push(cleaned);
    }
  };

  pushUnique(canonical);

  const stripped = stripParentheticals(canonical);
  if (stripped && stripped !== canonical) {
    pushUnique(stripped);
  }

  for (const variant of buildSingularPluralVariants(canonical)) {
    pushUnique(variant);
  }
  if (stripped && stripped !== canonical) {
    for (const variant of buildSingularPluralVariants(stripped)) {
      pushUnique(variant);
    }
  }

  // Sinonim multi-bahasa/multi-nama berbasis "/" (dilindungi Chemical Compound Guard)
  for (const seg of extractSafeSlashSynonyms(canonical)) {
    pushUnique(seg);
    const segStripped = stripParentheticals(seg);
    if (segStripped && segStripped !== seg) {
      pushUnique(segStripped);
    }
  }

  // Isi tanda kurung sebagai prioritas terakhir (mis. "Water (Aqua)" -> "aqua")
  for (const inside of extractParentheticalContents(canonical)) {
    pushUnique(inside);
  }

  return terms;
}

/**
 * Levenshtein distance standar untuk perbandingan ejaan & saran kemiripan.
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Skor kemiripan 0..1 berbasis Levenshtein + kesamaan token angka.
 */
export function calculateInciSimilarity(aRaw: string, bRaw: string): number {
  const a = stripParentheticals(aRaw);
  const b = stripParentheticals(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const aCompact = toCompactInciKey(a);
  const bCompact = toCompactInciKey(b);
  if (aCompact === bCompact) return 0.99;

  // Angka berbeda (mis. PEG-6 vs PEG-8, Polyquaternium-7 vs Polyquaternium-10) -> penalti keras
  const aNums = a.match(/\d+/g)?.join("-") || "";
  const bNums = b.match(/\d+/g)?.join("-") || "";
  if ((aNums || bNums) && aNums !== bNums) {
    return 0;
  }

  const maxLen = Math.max(aCompact.length, bCompact.length);
  if (maxLen === 0) return 0;
  const dist = levenshteinDistance(aCompact, bCompact);
  return Math.max(0, 1 - dist / maxLen);
}

// =========================================================================
// ANTI-DUPLIKASI & PENCARIAN KANDIDAT TERDEKAT (UNTUK ADMIN PANEL & API)
// =========================================================================

export interface MinimalDictionaryRow {
  id: string;
  name: string;
  aliases: string | null;
  type?: string;
}

export interface DuplicateConflict {
  field: "name" | "alias";
  inputValue: string;
  existingId: string;
  existingName: string;
  reason:
    | "EXACT_NAME"
    | "CANONICAL_NAME"
    | "PARENTHETICAL_EQUIVALENT"
    | "COMPACT_NAME"
    | "NAME_MATCHES_ALIAS"
    | "ALIAS_MATCHES_NAME"
    | "ALIAS_COLLISION";
  message: string;
}

export interface NearMatchWarning {
  field: "name" | "alias";
  inputValue: string;
  existingId: string;
  existingName: string;
  similarity: number;
  reason: string;
}

export interface DuplicateCheckResult {
  hardConflicts: DuplicateConflict[];
  softWarnings: NearMatchWarning[];
}

/**
 * Mengecek potensi duplikasi keras (Hard Block) & kemiripan dekat (Soft Warning)
 * terhadap seluruh kamus eksisting. Dipakai seragam oleh:
 * - POST /api/ingredients/check-duplicate (live form create & edit)
 * - POST /api/ingredients & PUT /api/ingredients/[id] (guard server-side)
 */
export function evaluateIngredientDuplicates(
  input: { name: string; aliases?: string | null; excludeId?: string },
  dictionary: MinimalDictionaryRow[]
): DuplicateCheckResult {
  const hardConflicts: DuplicateConflict[] = [];
  const softWarnings: NearMatchWarning[] = [];

  const cleanInputName = canonicalizeInci(input.name);
  const strippedInputName = stripParentheticals(cleanInputName);
  const compactInputName = toCompactInciKey(cleanInputName);
  const strippedCompactInputName = toStrippedCompactKey(cleanInputName);

  // Bangun indeks cepat dari dictionary (kecuali excludeId)
  const nameExactMap = new Map<string, MinimalDictionaryRow>();
  const nameStrippedMap = new Map<string, MinimalDictionaryRow>();
  const nameCompactMap = new Map<string, MinimalDictionaryRow>();
  const aliasCompactMap = new Map<string, { row: MinimalDictionaryRow; alias: string }>();

  const rowsToCheck: MinimalDictionaryRow[] = [];

  for (const row of dictionary) {
    if (input.excludeId && row.id === input.excludeId) continue;
    rowsToCheck.push(row);

    const rowCanon = canonicalizeInci(row.name);
    const rowStripped = stripParentheticals(rowCanon);
    const rowCompact = toCompactInciKey(rowCanon);
    const rowStrippedCompact = toStrippedCompactKey(rowCanon);

    if (rowCanon && !nameExactMap.has(rowCanon)) nameExactMap.set(rowCanon, row);
    if (rowStripped && !nameStrippedMap.has(rowStripped)) nameStrippedMap.set(rowStripped, row);
    if (rowCompact && !nameCompactMap.has(rowCompact)) nameCompactMap.set(rowCompact, row);
    if (rowStrippedCompact && !nameCompactMap.has(rowStrippedCompact)) {
      nameCompactMap.set(rowStrippedCompact, row);
    }

    if (row.aliases) {
      for (const alias of splitAliases(row.aliases)) {
        if (isGenericAliasDescriptor(alias)) continue;
        const aliasCompact = toCompactInciKey(alias);
        if (aliasCompact && !aliasCompactMap.has(aliasCompact)) {
          aliasCompactMap.set(aliasCompact, { row, alias });
        }
        const aliasStrippedCompact = toStrippedCompactKey(alias);
        if (aliasStrippedCompact && !aliasCompactMap.has(aliasStrippedCompact)) {
          aliasCompactMap.set(aliasStrippedCompact, { row, alias });
        }
      }
    }
  }

  // 1. Evaluasi Nama INCI Utama
  if (cleanInputName) {
    const exactHit = nameExactMap.get(cleanInputName);
    const strippedHit = !exactHit && strippedInputName ? nameStrippedMap.get(strippedInputName) : undefined;
    const compactHit =
      !exactHit && !strippedHit
        ? nameCompactMap.get(compactInputName) || nameCompactMap.get(strippedCompactInputName)
        : undefined;
    const aliasHit =
      !exactHit && !strippedHit && !compactHit
        ? aliasCompactMap.get(compactInputName) || aliasCompactMap.get(strippedCompactInputName)
        : undefined;

    if (exactHit) {
      hardConflicts.push({
        field: "name",
        inputValue: input.name.trim(),
        existingId: exactHit.id,
        existingName: exactHit.name,
        reason: exactHit.name.toLowerCase().trim() === input.name.toLowerCase().trim()
          ? "EXACT_NAME"
          : "CANONICAL_NAME",
        message: `Nama "${input.name.trim()}" sudah terdaftar sebagai bahan INCI "${exactHit.name}".`,
      });
    } else if (strippedHit) {
      hardConflicts.push({
        field: "name",
        inputValue: input.name.trim(),
        existingId: strippedHit.id,
        existingName: strippedHit.name,
        reason: "PARENTHETICAL_EQUIVALENT",
        message: `Nama "${input.name.trim()}" setara (variasi tanda kurung) dengan bahan eksisting "${strippedHit.name}". Tambahkan saja sebagai alias, jangan buat baris baru.`,
      });
    } else if (compactHit) {
      hardConflicts.push({
        field: "name",
        inputValue: input.name.trim(),
        existingId: compactHit.id,
        existingName: compactHit.name,
        reason: "COMPACT_NAME",
        message: `Nama "${input.name.trim()}" hanya berbeda spasi/tanda baca dengan bahan eksisting "${compactHit.name}".`,
      });
    } else if (aliasHit) {
      hardConflicts.push({
        field: "name",
        inputValue: input.name.trim(),
        existingId: aliasHit.row.id,
        existingName: aliasHit.row.name,
        reason: "NAME_MATCHES_ALIAS",
        message: `Nama "${input.name.trim()}" sudah terdaftar sebagai alias ("${aliasHit.alias}") dari bahan INCI "${aliasHit.row.name}".`,
      });
    } else {
      // Soft warning: cek kemiripan ejaan/plural atau slash sinonim
      const seenWarnIds = new Set<string>();
      const pluralVariants = buildSingularPluralVariants(cleanInputName);

      for (const row of rowsToCheck) {
        if (seenWarnIds.has(row.id)) continue;
        const rowCanon = canonicalizeInci(row.name);
        if (pluralVariants.includes(rowCanon) || pluralVariants.includes(stripParentheticals(rowCanon))) {
          seenWarnIds.add(row.id);
          softWarnings.push({
            field: "name",
            inputValue: input.name.trim(),
            existingId: row.id,
            existingName: row.name,
            similarity: 0.96,
            reason: "Variasi tunggal/jamak",
          });
          continue;
        }

        const sim = calculateInciSimilarity(cleanInputName, rowCanon);
        if (sim >= 0.85 && cleanInputName.length >= 6) {
          seenWarnIds.add(row.id);
          softWarnings.push({
            field: "name",
            inputValue: input.name.trim(),
            existingId: row.id,
            existingName: row.name,
            similarity: Number(sim.toFixed(2)),
            reason: `Kemiripan nama ${Math.round(sim * 100)}%`,
          });
        }
      }
      softWarnings.sort((a, b) => b.similarity - a.similarity);
      if (softWarnings.length > 3) softWarnings.length = 3;
    }
  }

  // 2. Evaluasi Daftar Alias
  if (input.aliases && input.aliases.trim()) {
    const parsedAliases = splitAliases(input.aliases);
    const seenAliasConflictKeys = new Set<string>();

    for (const alias of parsedAliases) {
      if (isGenericAliasDescriptor(alias)) continue;
      const aliasCompact = toCompactInciKey(alias);
      const aliasStrippedCompact = toStrippedCompactKey(alias);
      if (!aliasCompact || seenAliasConflictKeys.has(aliasCompact)) continue;

      // Abaikan jika alias sama dengan nama bahan sendiri yang sedang diketik
      if (aliasCompact === compactInputName || aliasStrippedCompact === strippedCompactInputName) {
        continue;
      }

      const nameHit = nameCompactMap.get(aliasCompact) || nameCompactMap.get(aliasStrippedCompact);
      if (nameHit) {
        seenAliasConflictKeys.add(aliasCompact);
        hardConflicts.push({
          field: "alias",
          inputValue: alias,
          existingId: nameHit.id,
          existingName: nameHit.name,
          reason: "ALIAS_MATCHES_NAME",
          message: `Alias "${alias}" bentrok dengan nama bahan utama "${nameHit.name}".`,
        });
        continue;
      }

      const existingAliasHit =
        aliasCompactMap.get(aliasCompact) || aliasCompactMap.get(aliasStrippedCompact);
      if (existingAliasHit) {
        seenAliasConflictKeys.add(aliasCompact);
        hardConflicts.push({
          field: "alias",
          inputValue: alias,
          existingId: existingAliasHit.row.id,
          existingName: existingAliasHit.row.name,
          reason: "ALIAS_COLLISION",
          message: `Alias "${alias}" sudah dipakai oleh bahan INCI "${existingAliasHit.row.name}".`,
        });
      }
    }
  }

  return { hardConflicts, softWarnings };
}

export interface SuggestedExistingIngredient {
  id: string;
  name: string;
  score: number;
  reason: string;
}

/**
 * Mencari 1 kandidat bahan eksisting paling relevan untuk tombol "Jadikan Alias"
 * di halaman Pusat Tinjauan (/admin/reportbahan).
 */
export function findBestExistingCandidate(
  unknownName: string,
  dictionary: MinimalDictionaryRow[]
): SuggestedExistingIngredient | null {
  const clean = canonicalizeInci(unknownName);
  if (!clean || clean.length < 3) return null;

  const stripped = stripParentheticals(clean);
  const compact = toCompactInciKey(clean);
  const strippedCompact = toStrippedCompactKey(clean);
  const plurals = buildSingularPluralVariants(clean);
  const safeSlashSegments = extractSafeSlashSynonyms(clean);
  const parenContents = extractParentheticalContents(clean);

  let best: SuggestedExistingIngredient | null = null;

  const consider = (candidate: SuggestedExistingIngredient) => {
    if (!best || candidate.score > best.score) {
      best = candidate;
    }
  };

  for (const row of dictionary) {
    const rowCanon = canonicalizeInci(row.name);
    const rowStripped = stripParentheticals(rowCanon);
    const rowCompact = toCompactInciKey(rowCanon);
    const rowStrippedCompact = toStrippedCompactKey(rowCanon);

    if (clean === rowCanon || compact === rowCompact) {
      return { id: row.id, name: row.name, score: 1, reason: "Cocok langsung" };
    }

    if (stripped && (stripped === rowStripped || strippedCompact === rowStrippedCompact)) {
      consider({
        id: row.id,
        name: row.name,
        score: 0.98,
        reason: "Variasi tanda kurung",
      });
      continue;
    }

    if (plurals.includes(rowCanon) || plurals.includes(rowStripped)) {
      consider({
        id: row.id,
        name: row.name,
        score: 0.96,
        reason: "Variasi tunggal/jamak",
      });
      continue;
    }

    if (safeSlashSegments.length > 0) {
      const rowAliases = row.aliases ? splitAliases(row.aliases) : [];
      for (const seg of safeSlashSegments) {
        if (seg === rowCanon || seg === rowStripped || rowAliases.includes(seg)) {
          consider({
            id: row.id,
            name: row.name,
            score: 0.95,
            reason: `Sinonim segmen "${seg}"`,
          });
        }
      }
    }

    if (parenContents.length > 0) {
      for (const inner of parenContents) {
        if (inner.length >= 4 && (inner === rowCanon || inner === rowStripped)) {
          consider({
            id: row.id,
            name: row.name,
            score: 0.9,
            reason: `Isi kurung "${inner}"`,
          });
        }
      }
    }

    // Cek kemiripan string pada nama utama (harus cukup tinggi agar saran akurat)
    const sim = calculateInciSimilarity(clean, rowCanon);
    if (sim >= 0.82) {
      consider({
        id: row.id,
        name: row.name,
        score: Number(sim.toFixed(2)),
        reason: `Kemiripan ejaan ${Math.round(sim * 100)}%`,
      });
    }
  }

  return best;
}
