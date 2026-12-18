// src/lib/clinicalEvidence/uvFilterCatalog.ts
// Klasifikasi deterministik 35 UV Filter resmi Lampiran IV PerBPOM 25/2025 + Matta JAMA 2020 + SCCS NoG 12th Rev

import { normalizeInciToken } from "./ruleTokenMap";

export type UvFilterCategory =
  | "MINERAL"
  | "CHEMICAL_MODERN"
  | "CHEMICAL_LEGACY_ABSORBED";

export type UvSpectrum = "UVA" | "UVB" | "BROAD";

export interface UvFilterDefinition {
  canonicalName: string;
  aliases: string[];
  category: UvFilterCategory;
  spectrum: UvSpectrum;
  bpomMaxLimit: string;
  isEasListA?: boolean;
  isInhalationRisk?: boolean;
  requiresBp3Label?: boolean;
  note?: string;
}

export interface DetectedUvFilter {
  matchedName: string;
  canonicalName: string;
  category: UvFilterCategory;
  spectrum: UvSpectrum;
  bpomMaxLimit: string;
  isEasListA: boolean;
  isInhalationRisk: boolean;
}

export interface UvFilterSummary {
  totalDetected: number;
  profileType:
    | "NONE"
    | "MINERAL_ONLY"
    | "MODERN_CHEMICAL"
    | "LEGACY_CHEMICAL"
    | "HYBRID";
  mineralFilters: DetectedUvFilter[];
  modernChemicalFilters: DetectedUvFilter[];
  legacyChemicalFilters: DetectedUvFilter[];
  hasUvaCoverage: boolean;
  hasUvbCoverage: boolean;
  isBroadSpectrum: boolean;
  hasOxybenzone: boolean;
  easListAFilters: string[];
  inhalationRiskFilters: string[];
}

export interface TokenCandidate {
  displayName: string;
  normalizedTokens: string[];
}

export const UV_FILTER_CATALOG: UvFilterDefinition[] = [
  // === 1. MINERAL / ANORGANIK (BPOM Lampiran IV + MR-UV-001) ===
  {
    canonicalName: "Zinc Oxide",
    aliases: ["zinc oxide", "zinc oxide (nano)", "ci 77947"],
    category: "MINERAL",
    spectrum: "BROAD",
    bpomMaxLimit: "≤25% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
    note: "Spektrum luas UVA+UVB; ramah kulit sensitif, hamil, & anak >6 bulan.",
  },
  {
    canonicalName: "Titanium Dioxide",
    aliases: ["titanium dioxide", "titanium dioxide (nano)"],
    category: "MINERAL",
    spectrum: "UVB",
    bpomMaxLimit: "≤25% (bentuk nano dilarang inhalasi/spray)",
    isInhalationRisk: true,
    note: "Perlindungan UVB & UVA2 baik; ramah kulit sensitif dan hamil.",
  },

  // === 2. CHEMICAL MODERN (Photostable / Generasi Baru Lampiran IV BPOM — MR-UV-004) ===
  {
    canonicalName: "Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine",
    aliases: [
      "bis-ethylhexyloxyphenol methoxyphenyl triazine",
      "bemotrizinol",
      "tinosorb s",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "BROAD",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Methylene Bis-Benzotriazolyl Tetramethylbutylphenol",
    aliases: [
      "methylene bis-benzotriazolyl tetramethylbutylphenol",
      "methylene bis-benzotriazolyl tetramethylbutylphenol (nano)",
      "bisoctrizole",
      "tinosorb m",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "BROAD",
    bpomMaxLimit: "≤10% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
    note: "Sering distabilkan dengan Decyl Glucoside (perhatikan bila alergi APG).",
  },
  {
    canonicalName: "Diethylamino Hydroxybenzoyl Hexyl Benzoate",
    aliases: [
      "diethylamino hydroxybenzoyl hexyl benzoate",
      "uvinul a plus",
      "dhhb",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVA",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Ethylhexyl Triazone",
    aliases: ["ethylhexyl triazone", "octyl triazone", "uvinul t 150"],
    category: "CHEMICAL_MODERN",
    spectrum: "UVB",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "Diethylhexyl Butamido Triazone",
    aliases: [
      "diethylhexyl butamido triazone",
      "iscotrizinol",
      "uvasorb heb",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVB",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Drometrizole Trisiloxane",
    aliases: ["drometrizole trisiloxane", "mexoryl xl"],
    category: "CHEMICAL_MODERN",
    spectrum: "BROAD",
    bpomMaxLimit: "≤15%",
  },
  {
    canonicalName: "Terephthalylidene Dicamphor Sulfonic Acid",
    aliases: [
      "terephthalylidene dicamphor sulfonic acid",
      "ecamsule",
      "mexoryl sx",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVA",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Disodium Phenyl Dibenzimidazole Tetrasulfonate",
    aliases: [
      "disodium phenyl dibenzimidazole tetrasulfonate",
      "bisdisulizole disodium",
      "neo heliopan ap",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVA",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Polysilicone-15",
    aliases: ["polysilicone-15", "parsol slx"],
    category: "CHEMICAL_MODERN",
    spectrum: "UVB",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Tris-Biphenyl Triazine",
    aliases: [
      "tris-biphenyl triazine",
      "tris-biphenyl triazine (nano)",
      "tinosorb a2b",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "BROAD",
    bpomMaxLimit: "≤10% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
  },
  {
    canonicalName: "Phenylene Bis-Diphenyltriazine",
    aliases: ["phenylene bis-diphenyltriazine", "triasorb"],
    category: "CHEMICAL_MODERN",
    spectrum: "BROAD",
    bpomMaxLimit: "≤5% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
  },
  {
    canonicalName: "Methoxypropylamino Cyclohexenylidene Ethoxyethylcyanoacetate",
    aliases: [
      "methoxypropylamino cyclohexenylidene ethoxyethylcyanoacetate",
      "mexoryl 400",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVA",
    bpomMaxLimit: "≤3% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
  },
  {
    canonicalName: "Bis-(Diethylaminohydroxybenzoyl Benzoyl) Piperazine",
    aliases: [
      "bis-(diethylaminohydroxybenzoyl benzoyl) piperazine",
      "bis-(diethylaminohydroxybenzoyl benzoyl) piperazine (nano)",
    ],
    category: "CHEMICAL_MODERN",
    spectrum: "UVA",
    bpomMaxLimit: "≤10% (dilarang inhalasi/spray)",
    isInhalationRisk: true,
  },

  // === 3. CHEMICAL LEGACY / ABSORBED (Lampiran IV BPOM + Matta JAMA 2020 — MR-UV-002 & MR-UV-003) ===
  {
    canonicalName: "Benzophenone-3",
    aliases: ["benzophenone-3", "oxybenzone"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "BROAD",
    bpomMaxLimit: "≤6% wajah non-spray / ≤2,2% badan & spray (label >0,5%)",
    isEasListA: true,
    requiresBp3Label: true,
    note: "Absorpsi plasma tertinggi (Matta 2020) & masuk List A EAS SCCS.",
  },
  {
    canonicalName: "Octocrylene",
    aliases: ["octocrylene"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤10% (≤9% propellant spray)",
    isEasListA: true,
  },
  {
    canonicalName: "Homosalate",
    aliases: ["homosalate"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤10% wajah non-propellant",
    isEasListA: true,
  },
  {
    canonicalName: "Ethylhexyl Methoxycinnamate",
    aliases: [
      "ethylhexyl methoxycinnamate",
      "octinoxate",
      "octyl methoxycinnamate",
    ],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Butyl Methoxydibenzoylmethane",
    aliases: ["butyl methoxydibenzoylmethane", "avobenzone"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVA",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "Ethylhexyl Salicylate",
    aliases: ["ethylhexyl salicylate", "octisalate", "octyl salicylate"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "Benzophenone-4",
    aliases: ["benzophenone-4", "sulisobenzone"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "BROAD",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "Benzophenone-5",
    aliases: ["benzophenone-5", "sulisobenzone sodium"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "BROAD",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "4-Methylbenzylidene Camphor",
    aliases: ["4-methylbenzylidene camphor", "enzacamene", "4-mbc"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤4%",
    isEasListA: true,
  },
  {
    canonicalName: "Phenylbenzimidazole Sulfonic Acid",
    aliases: ["phenylbenzimidazole sulfonic acid", "ensulizole"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤8%",
  },
  {
    canonicalName: "Ethylhexyl Dimethyl PABA",
    aliases: [
      "ethylhexyl dimethyl paba",
      "octyl dimethyl paba",
      "padimate o",
    ],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤8%",
  },
  {
    canonicalName: "PEG-25 PABA",
    aliases: ["peg-25 paba"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Isoamyl p-Methoxycinnamate",
    aliases: ["isoamyl p-methoxycinnamate", "amiloxate"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤10%",
  },
  {
    canonicalName: "Menthyl Anthranilate",
    aliases: ["menthyl anthranilate", "meradimate"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVA",
    bpomMaxLimit: "≤5%",
  },
  {
    canonicalName: "Camphor Benzalkonium Methosulfate",
    aliases: ["camphor benzalkonium methosulfate"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤6%",
  },
  {
    canonicalName: "Benzylidene Camphor Sulfonic Acid",
    aliases: ["benzylidene camphor sulfonic acid"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤6%",
  },
  {
    canonicalName: "Polyacrylamidomethyl Benzylidene Camphor",
    aliases: ["polyacrylamidomethyl benzylidene camphor"],
    category: "CHEMICAL_LEGACY_ABSORBED",
    spectrum: "UVB",
    bpomMaxLimit: "≤6%",
  },
];

// Indeks lookup cepat O(1)
const UV_ALIAS_INDEX = new Map<string, UvFilterDefinition>();
for (const entry of UV_FILTER_CATALOG) {
  UV_ALIAS_INDEX.set(normalizeInciToken(entry.canonicalName), entry);
  for (const alias of entry.aliases) {
    UV_ALIAS_INDEX.set(normalizeInciToken(alias), entry);
  }
}

export function lookupUvFilter(token: string): UvFilterDefinition | undefined {
  return UV_ALIAS_INDEX.get(normalizeInciToken(token));
}

export function analyzeUvFilters(candidates: TokenCandidate[]): UvFilterSummary {
  const seen = new Set<string>();
  const mineralFilters: DetectedUvFilter[] = [];
  const modernChemicalFilters: DetectedUvFilter[] = [];
  const legacyChemicalFilters: DetectedUvFilter[] = [];
  const easListAFilters: string[] = [];
  const inhalationRiskFilters: string[] = [];

  let hasUvaCoverage = false;
  let hasUvbCoverage = false;
  let hasOxybenzone = false;

  for (const candidate of candidates) {
    let matchedDef: UvFilterDefinition | undefined;
    for (const tok of candidate.normalizedTokens) {
      matchedDef = UV_ALIAS_INDEX.get(tok);
      if (matchedDef) break;
    }

    if (!matchedDef || seen.has(matchedDef.canonicalName)) continue;
    seen.add(matchedDef.canonicalName);

    const detected: DetectedUvFilter = {
      matchedName: candidate.displayName,
      canonicalName: matchedDef.canonicalName,
      category: matchedDef.category,
      spectrum: matchedDef.spectrum,
      bpomMaxLimit: matchedDef.bpomMaxLimit,
      isEasListA: Boolean(matchedDef.isEasListA),
      isInhalationRisk: Boolean(matchedDef.isInhalationRisk),
    };

    if (matchedDef.category === "MINERAL") {
      mineralFilters.push(detected);
    } else if (matchedDef.category === "CHEMICAL_MODERN") {
      modernChemicalFilters.push(detected);
    } else {
      legacyChemicalFilters.push(detected);
    }

    if (matchedDef.spectrum === "UVA" || matchedDef.spectrum === "BROAD") {
      hasUvaCoverage = true;
    }
    if (matchedDef.spectrum === "UVB" || matchedDef.spectrum === "BROAD") {
      hasUvbCoverage = true;
    }
    if (matchedDef.requiresBp3Label) {
      hasOxybenzone = true;
    }
    if (matchedDef.isEasListA) {
      easListAFilters.push(candidate.displayName);
    }
    if (matchedDef.isInhalationRisk) {
      inhalationRiskFilters.push(candidate.displayName);
    }
  }

  const totalDetected =
    mineralFilters.length +
    modernChemicalFilters.length +
    legacyChemicalFilters.length;

  let profileType: UvFilterSummary["profileType"] = "NONE";
  const hasMineral = mineralFilters.length > 0;
  const hasChemical =
    modernChemicalFilters.length > 0 || legacyChemicalFilters.length > 0;

  if (hasMineral && hasChemical) {
    profileType = "HYBRID";
  } else if (hasMineral) {
    profileType = "MINERAL_ONLY";
  } else if (modernChemicalFilters.length > 0 && legacyChemicalFilters.length === 0) {
    profileType = "MODERN_CHEMICAL";
  } else if (legacyChemicalFilters.length > 0) {
    profileType = "LEGACY_CHEMICAL";
  }

  return {
    totalDetected,
    profileType,
    mineralFilters,
    modernChemicalFilters,
    legacyChemicalFilters,
    hasUvaCoverage,
    hasUvbCoverage,
    isBroadSpectrum: hasUvaCoverage && hasUvbCoverage,
    hasOxybenzone,
    easListAFilters,
    inhalationRiskFilters,
  };
}
