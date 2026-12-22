// src/lib/clinicalEvidence/inciPositionModel.ts
// Single Source of Truth untuk Model Posisi INCI & Garis Batas 1% (The 1% Line)
// Merujuk EU Regulation 1223/2009 Pasal 19(1)(g), PerBPOM RI 25/2025, EU 2023/1545, ESSCA 2026, & CR-12.

import {
  ESSENTIAL_OIL_ALLERGEN_TOKENS,
  EU_FRAGRANCE_ALLERGEN_TOKENS,
  FORMALDEHYDE_RELEASER_TOKENS,
  MCI_MI_TOKENS,
  normalizeInciToken,
} from "./ruleTokenMap";

export type InciZone = "DOMINANT" | "MID" | "LOW" | "BELOW_1_PERCENT";

export interface InciPositionInputItem {
  positionIndex: number; // 1-based (#1 .. #N)
  displayName: string;
  canonicalName: string;
  normalizedTokens: string[];
  dbIsLowDosePotent?: boolean;
  dbIsOnePercentMarker?: boolean;
}

export interface InciPositionItemResult {
  positionIndex: number;
  inciZone: InciZone;
  positionWeight: number; // 1.00 | 0.75 | 0.45 | 0.25
  isLowDosePotent: boolean;
  isOnePercentMarker: boolean;
  isContactAllergen: boolean;
  isPositionExempt: boolean; // True jika alergen kontak atau potent <1%
}

export interface InciPositionSummary {
  totalIngredients: number;
  onePercentLineIndex: number | null;
  onePercentMarkerName: string | null;
  zoneCounts: {
    dominant: number;
    mid: number;
    low: number;
    belowOnePercent: number;
  };
}

// =========================================================================
// 1. PENANDA KETAT GARIS BATAS 1% (BPOM 25/2025 & EU 1223/2009)
//    Catatan ilmiah: mengecualikan TiO2 (CI 77891), ZnO (CI 77947),
//    Iron Oxides (CI 77491/77492/77499 pada tinted sunscreen), Tocopherol,
//    dan Caprylyl Glycol karena bisa hadir >1%.
// =========================================================================
const STRICT_ONE_PERCENT_MARKER_TOKENS = new Set<string>([
  // Pengawet berbatas hukum <=1.0% di BPOM / EU
  "phenoxyethanol",
  "chlorphenesin",
  "methylparaben",
  "ethylparaben",
  "propylparaben",
  "butylparaben",
  "sodium methylparaben",
  "sodium ethylparaben",
  "sodium propylparaben",
  "sodium benzoate",
  "benzoic acid",
  "potassium sorbate",
  "sorbic acid",
  "dehydroacetic acid",
  "sodium dehydroacetate",
  "ethylhexylglycerin",
  "iodopropynyl butylcarbamate",
  "piroctone olamine",
  "climbazole",
  "methylisothiazolinone",
  "methylchloroisothiazolinone",
  "dmdm hydantoin",
  "imidazolidinyl urea",
  "diazolidinyl urea",
  "2-bromo-2-nitropropane-1,3-diol",
  "bronopol",
  // Pengental polimer & chelator (secara formulasi hampir selalu <=0.5-1%)
  "carbomer",
  "xanthan gum",
  "disodium edta",
  "tetrasodium edta",
  "trisodium edta",
  "acrylates/c10-30 alkyl acrylate crosspolymer",
  "sodium polyacrylate",
  // Pewangi (hampir selalu <=1% pada facial skincare)
  "fragrance",
  "parfum",
  "aroma",
]);

// CI mineral/pigmen tabir surya yang boleh >1% (BUKAN penanda 1%!)
const NON_MARKER_CI_CODES = new Set<string>([
  "ci 77891", // Titanium Dioxide
  "ci 77947", // Zinc Oxide
  "ci 77491", // Iron Oxides Red
  "ci 77492", // Iron Oxides Yellow
  "ci 77499", // Iron Oxides Black
  "ci 77019", // Mica
]);

export function isStrictOnePercentMarker(
  canonicalName: string,
  dbFlag?: boolean
): boolean {
  if (dbFlag === true) return true;
  const norm = normalizeInciToken(canonicalName);
  if (!norm) return false;
  if (STRICT_ONE_PERCENT_MARKER_TOKENS.has(norm)) return true;

  // Pewarna sintetik FD&C / D&C (CI xxxxx) kecuali mineral/pigmen tinggi di atas
  const ciMatch = norm.match(/^ci\s*(\d{5})$/i);
  if (ciMatch) {
    const normalizedCi = `ci ${ciMatch[1]}`;
    return !NON_MARKER_CI_CODES.has(normalizedCi);
  }
  return false;
}

// =========================================================================
// 2. KATALOG BAHAN AKTIF POTENT DOSIS RENDAH (<1% TETAP AKTIF/BEREFEK!)
//    Bahan berikut tidak boleh diturunkan bobot fokus/aktif/iritasinya
//    hanya karena muncul di Zona Rendah atau setelah Phenoxyethanol.
// =========================================================================
const LOW_DOSE_POTENT_EXACT = new Set<string>([
  "retinol",
  "retinal",
  "retinaldehyde",
  "retinyl palmitate",
  "retinyl propionate",
  "retinyl acetate",
  "retinyl linoleate",
  "retinyl retinoate",
  "hydroxypinacolone retinoate",
  "adapalene",
  "tretinoin",
  "tazarotene",
  "trifarotene",
  "bakuchiol",
  "madecassoside",
  "asiaticoside",
  "madecassic acid",
  "asiatic acid",
  "allantoin",
  "bisabolol",
  "alpha-bisabolol",
  "adenosine",
  "dipotassium glycyrrhizate",
  "glabridin",
  "ferulic acid",
  "resveratrol",
  "hydroxyresveratrol",
  "astaxanthin",
  "glutathione",
  "coenzyme q10",
  "ubiquinone",
  "idebenone",
  "ceramide np",
  "ceramide ap",
  "ceramide eop",
  "ceramide ns",
  "ceramide eos",
  "ceramide ng",
  "ceramide 1",
  "ceramide 2",
  "ceramide 3",
  "ceramides",
  "phytosphingosine",
  "sphingosine",
  "hyaluronic acid",
  "sodium hyaluronate",
  "hydrolyzed hyaluronic acid",
  "sodium acetylated hyaluronate",
  "sodium hyaluronate crosspolymer",
  "potassium hyaluronate",
  "hydroxypropyltrimonium hyaluronate",
  "ectoin",
  "alpha-arbutin",
  "beta-glucan",
]);

const LOW_DOSE_POTENT_PATTERNS: RegExp[] = [
  /\b(tripeptide|tetrapeptide|pentapeptide|hexapeptide|heptapeptide|octapeptide|nonapeptide|decapeptide|oligopeptide|polypeptide|dipeptide)\b/i,
  /\b(sh-oligopeptide|sh-polypeptide|copper tripeptide|palmitoyl\s+\w*peptide|acetyl\s+\w*peptide)\b/i,
  /\bceramide\b/i,
  /\bretin(ol|al|yl|oate)\b/i,
];

export function isPotentAtLowDose(
  canonicalName: string,
  dbFlag?: boolean
): boolean {
  if (dbFlag === true) return true;
  const norm = normalizeInciToken(canonicalName);
  if (!norm) return false;
  if (LOW_DOSE_POTENT_EXACT.has(norm)) return true;
  return LOW_DOSE_POTENT_PATTERNS.some((rx) => rx.test(norm));
}

// =========================================================================
// 3. KEBAL POSISI: ALERGEN KONTAK EU 2023/1545 & ESSCA 2026
//    Memicu sensitisasi sejak 0,001% (10 ppm) -> TIDAK BOLEH diringankan!
// =========================================================================
const CONTACT_ALLERGEN_SET = new Set<string>([
  ...EU_FRAGRANCE_ALLERGEN_TOKENS.map(normalizeInciToken),
  ...ESSENTIAL_OIL_ALLERGEN_TOKENS.map(normalizeInciToken),
  ...FORMALDEHYDE_RELEASER_TOKENS.map(normalizeInciToken),
  ...MCI_MI_TOKENS.map(normalizeInciToken),
  "propolis",
  "propolis extract",
  "propolis cera",
  "colophonium",
  "rosin",
  "lanolin",
  "lanolin alcohol",
  "wool alcohols",
  "methyldibromo glutaronitrile",
  "mdbgn",
]);

export function isContactAllergenInci(normalizedTokens: string[]): boolean {
  return normalizedTokens.some((tok) => CONTACT_ALLERGEN_SET.has(tok));
}

export const INCI_ZONE_WEIGHT: Record<InciZone, number> = {
  DOMINANT: 1.0,
  MID: 0.75,
  LOW: 0.45,
  BELOW_1_PERCENT: 0.25,
};

export const INCI_ZONE_LABELS: Record<InciZone, string> = {
  DOMINANT: "Zona Dominan (>5%)",
  MID: "Zona Menengah (1–5%)",
  LOW: "Zona Rendah",
  BELOW_1_PERCENT: "Bawah Garis 1% (≤1%)",
};

/**
 * Menghitung profil posisi INCI dan Garis Batas 1% secara deterministik
 * untuk seluruh daftar bahan input (#1..#N).
 */
export function computeInciPositionProfile(
  items: InciPositionInputItem[]
): {
  byPosition: Map<number, InciPositionItemResult>;
  summary: InciPositionSummary;
} {
  const total = items.length;
  let onePercentLineIndex: number | null = null;
  let onePercentMarkerName: string | null = null;

  // 1. Cari penanda 1% pertama yang muncul pada posisi >= 3
  for (const item of items) {
    const isMarker =
      isStrictOnePercentMarker(item.canonicalName, item.dbIsOnePercentMarker) ||
      item.normalizedTokens.some((t) => isStrictOnePercentMarker(t, false));

    if (isMarker && item.positionIndex >= 3 && onePercentLineIndex === null) {
      onePercentLineIndex = item.positionIndex;
      onePercentMarkerName = item.displayName;
      break;
    }
  }

  // 2. Tentukan batas zona dinamis (dengan Short Formula Guard untuk N <= 5)
  const isShortFormula = total <= 5;
  const dominantEnd = isShortFormula
    ? Math.min(2, total)
    : Math.max(2, Math.ceil(total * 0.33));
  const midEnd = isShortFormula
    ? total
    : Math.max(dominantEnd + 1, Math.ceil(total * 0.67));

  const byPosition = new Map<number, InciPositionItemResult>();
  const zoneCounts = { dominant: 0, mid: 0, low: 0, belowOnePercent: 0 };

  for (const item of items) {
    const pos = item.positionIndex;
    const isMarker =
      isStrictOnePercentMarker(item.canonicalName, item.dbIsOnePercentMarker) ||
      item.normalizedTokens.some((t) => isStrictOnePercentMarker(t, false));
    const isPotent =
      isPotentAtLowDose(item.canonicalName, item.dbIsLowDosePotent) ||
      item.normalizedTokens.some((t) => isPotentAtLowDose(t, false));
    const isAllergen = isContactAllergenInci(item.normalizedTokens);

    let zone: InciZone;
    if (onePercentLineIndex !== null && pos >= onePercentLineIndex) {
      zone = "BELOW_1_PERCENT";
      zoneCounts.belowOnePercent++;
    } else if (pos <= dominantEnd) {
      zone = "DOMINANT";
      zoneCounts.dominant++;
    } else if (pos <= midEnd) {
      zone = "MID";
      zoneCounts.mid++;
    } else {
      zone = "LOW";
      zoneCounts.low++;
    }

    byPosition.set(pos, {
      positionIndex: pos,
      inciZone: zone,
      positionWeight: INCI_ZONE_WEIGHT[zone],
      isLowDosePotent: isPotent,
      isOnePercentMarker: isMarker,
      isContactAllergen: isAllergen,
      isPositionExempt: isPotent || isAllergen,
    });
  }

  return {
    byPosition,
    summary: {
      totalIngredients: total,
      onePercentLineIndex,
      onePercentMarkerName,
      zoneCounts,
    },
  };
}
