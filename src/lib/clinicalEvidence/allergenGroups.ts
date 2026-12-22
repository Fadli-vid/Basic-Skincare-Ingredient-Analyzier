// src/lib/clinicalEvidence/allergenGroups.ts
// Ekspansi grup 80+ alergen wewangian EU 2023/1545 + prevalensi sensitisasi ESSCA 2026

import {
  EU_FRAGRANCE_ALLERGEN_TOKENS,
  ESSENTIAL_OIL_ALLERGEN_TOKENS,
  FORMALDEHYDE_RELEASER_TOKENS,
  MCI_MI_TOKENS,
  QUICK_ALLERGY_CHIPS,
  normalizeInciToken,
} from "./ruleTokenMap";
import type { TokenCandidate } from "./uvFilterCatalog";

const FRAGRANCE_SET = new Set(EU_FRAGRANCE_ALLERGEN_TOKENS.map(normalizeInciToken));
const ESSENTIAL_OIL_SET = new Set(ESSENTIAL_OIL_ALLERGEN_TOKENS.map(normalizeInciToken));
const FORMALDEHYDE_SET = new Set([
  "formaldehyde",
  ...FORMALDEHYDE_RELEASER_TOKENS.map(normalizeInciToken),
]);
const MCI_MI_SET = new Set(MCI_MI_TOKENS.map(normalizeInciToken));

export const HIGH_RISK_PRESERVATIVE_SET = new Set([
  ...MCI_MI_SET,
  "methyldibromo glutaronitrile",
  "mdbgn",
  ...FORMALDEHYDE_SET,
]);

export const LOW_RISK_PARABEN_SET = new Set([
  "methylparaben",
  "ethylparaben",
  "propylparaben",
  "butylparaben",
  "sodium methylparaben",
  "sodium ethylparaben",
  "sodium propylparaben",
]);

export const BOTANICAL_ALLERGEN_SET = new Set([
  "propolis",
  "propolis extract",
  "propolis cera",
  "colophonium",
  "rosin",
  "arnica montana flower extract",
  "arnica montana extract",
  "melaleuca alternifolia leaf oil",
  "tea tree oil",
  "chamomilla recutita flower extract",
  "anthemis nobilis flower oil",
]);

export const SECONDARY_ALLERGEN_SET = new Set([
  "lanolin",
  "lanolin alcohol",
  "wool alcohols",
  "lanolin oil",
  "propylene glycol",
  "kojic acid",
  "snail secretion filtrate",
  "snail mucin",
  "decyl glucoside",
  "cocamidopropyl betaine",
]);

export interface ExpandedUserAllergies {
  rawTerms: string[];
  expandedTerms: Set<string>;
  matchedChipLabels: string[];
}

// Sinonim tambahan agar input bebas user (mis. "parfum", "pewangi", "minyak atsiri") ikut mengekspansi grup EU
const EXTRA_CHIP_TRIGGERS: Record<string, string[]> = {
  fragrance: ["fragrance", "parfum", "pewangi", "perfume", "aroma"],
  essential_oil: ["essential oil", "essential oils", "minyak esensial", "minyak atsiri"],
  mci_mi: ["mci/mi", "mci", "methylisothiazolinone", "methylchloroisothiazolinone"],
  formaldehyde: ["formaldehyde", "formaldehyde releaser", "formaldehyde releasers", "dmdm hydantoin"],
  propolis: ["propolis", "beeswax"],
  lanolin: ["lanolin", "wool alcohol", "wool alcohols"],
  chemical_uv: ["chemical uv", "chemical uv filter", "uv filter kimia", "oxybenzone"],
  alcohol_denat: ["alcohol denat", "alcohol denat.", "alkohol denat", "denatured alcohol", "ethanol"],
};

export function expandUserAllergyTokens(allergiesRaw?: string | null): ExpandedUserAllergies {
  if (!allergiesRaw || typeof allergiesRaw !== "string") {
    return { rawTerms: [], expandedTerms: new Set(), matchedChipLabels: [] };
  }

  const rawTerms = allergiesRaw
    .split(",")
    .map((item) => normalizeInciToken(item))
    .filter((item) => item.length >= 2);

  const expandedTerms = new Set<string>(rawTerms);
  const matchedChipLabels: string[] = [];

  for (const chip of QUICK_ALLERGY_CHIPS) {
    const triggers = [
      normalizeInciToken(chip.tokenValue),
      ...(EXTRA_CHIP_TRIGGERS[chip.id] || []),
    ];

    const isTriggered = rawTerms.some((term) =>
      triggers.some((trig) => term === trig || term.includes(trig))
    );

    if (isTriggered) {
      matchedChipLabels.push(chip.label);
      for (const tok of chip.expandedTokens) {
        expandedTerms.add(normalizeInciToken(tok));
      }
    }
  }

  return { rawTerms, expandedTerms, matchedChipLabels };
}

export interface AllergenSummary {
  fragranceAllergens: string[];
  essentialOilAllergens: string[];
  highRiskPreservatives: string[];
  botanicalAllergens: string[];
  secondaryAllergens: string[];
  parabensDetected: string[];
  parabenFactNote: string | null;
  totalHighSensitizerCount: number;
  hasHighSensitizer: boolean;
}

export function analyzeAllergens(candidates: TokenCandidate[]): AllergenSummary {
  const fragranceAllergens: string[] = [];
  const essentialOilAllergens: string[] = [];
  const highRiskPreservatives: string[] = [];
  const botanicalAllergens: string[] = [];
  const secondaryAllergens: string[] = [];
  const parabensDetected: string[] = [];

  const pushUnique = (arr: string[], val: string) => {
    if (!arr.includes(val)) arr.push(val);
  };

  for (const candidate of candidates) {
    for (const tok of candidate.normalizedTokens) {
      if (FRAGRANCE_SET.has(tok)) {
        pushUnique(fragranceAllergens, candidate.displayName);
      }
      if (ESSENTIAL_OIL_SET.has(tok)) {
        pushUnique(essentialOilAllergens, candidate.displayName);
      }
      if (HIGH_RISK_PRESERVATIVE_SET.has(tok)) {
        pushUnique(highRiskPreservatives, candidate.displayName);
      }
      if (BOTANICAL_ALLERGEN_SET.has(tok)) {
        pushUnique(botanicalAllergens, candidate.displayName);
      }
      if (SECONDARY_ALLERGEN_SET.has(tok)) {
        pushUnique(secondaryAllergens, candidate.displayName);
      }
      if (LOW_RISK_PARABEN_SET.has(tok)) {
        pushUnique(parabensDetected, candidate.displayName);
      }
    }
  }

  const totalHighSensitizerCount =
    fragranceAllergens.length +
    essentialOilAllergens.length +
    highRiskPreservatives.length +
    botanicalAllergens.length;

  const parabenFactNote =
    parabensDetected.length > 0
      ? "Fakta Klinis Pengawet: Paraben terdaftar resmi BPOM dengan prevalensi alergi kontak sangat rendah (0,81% menurut studi multisenter ESSCA 2026), jauh lebih rendah dibanding pewangi (13,8%) atau MCI/MI (5,52%)."
      : null;

  return {
    fragranceAllergens,
    essentialOilAllergens,
    highRiskPreservatives,
    botanicalAllergens,
    secondaryAllergens,
    parabensDetected,
    parabenFactNote,
    totalHighSensitizerCount,
    hasHighSensitizer: totalHighSensitizerCount > 0,
  };
}
