// src/lib/clinicalEvidence/overallScore.ts
// Single Source of Truth untuk Skor Utama (0–100) — Safety-First Weighted (65% Keamanan, 35% Kecocokan) + Clinical Safety Ceiling.
// Fungsi murni (deterministic) yang dapat dipakai di server (scoringEngine, ai-hybrid) maupun client (Compact, Detail, Riwayat).

export type OverallCapReason =
  | "NONE"
  | "HARD_GATE"
  | "LOW_SAFETY"
  | "MODERATE_SAFETY"
  | "ADAPTATION_SAFETY"
  | "LOW_MATCH";

export interface OverallScoreInput {
  safetyScore: number;
  matchScore: number;
  hasBlockingHardGate?: boolean;
}

export interface OverallScoreResult {
  overallScore: number;
  overallLabel: string;
  capApplied: OverallCapReason;
  baseScore: number;
  weights: { safety: number; match: number };
  /** Penjelasan singkat dan awam untuk tooltip icon "?" */
  explanation: string;
  /** Catatan alasan bila pagar keamanan klinis ikut membatasi skor */
  capNote: string | null;
}

export const OVERALL_WEIGHTS = {
  safety: 0.65,
  match: 0.35,
} as const;

export function getOverallScoreLabel(score: number): string {
  if (score === 100) return "Sempurna";
  if (score >= 85) return "Sangat Layak";
  if (score >= 70) return "Layak Dicoba";
  if (score >= 55) return "Perlu Pertimbangan";
  if (score >= 40) return "Kurang Disarankan";
  if (score > 0) return "Sebaiknya Hindari";
  return "Hindari Mutlak";
}

export function computeOverallScore(
  input: OverallScoreInput
): OverallScoreResult {
  const s = Math.max(0, Math.min(100, Math.round(Number(input.safetyScore) || 0)));
  const m = Math.max(0, Math.min(100, Math.round(Number(input.matchScore) || 0)));

  const baseScore = Math.round(
    OVERALL_WEIGHTS.safety * s + OVERALL_WEIGHTS.match * m
  );

  let overallScore = baseScore;
  let capApplied: OverallCapReason = "NONE";

  if (input.hasBlockingHardGate || s === 0) {
    overallScore = 0;
    capApplied = "HARD_GATE";
  } else if (s < 40) {
    if (baseScore > s) {
      overallScore = s;
      capApplied = "LOW_SAFETY";
    }
  } else if (s < 60) {
    const cap = s + 8;
    if (baseScore > cap) {
      overallScore = cap;
      capApplied = "MODERATE_SAFETY";
    }
  } else if (s < 80) {
    const cap = s + 10;
    if (baseScore > cap) {
      overallScore = cap;
      capApplied = "ADAPTATION_SAFETY";
    }
  } else if (m < 40) {
    const cap = 65;
    if (baseScore > cap) {
      overallScore = cap;
      capApplied = "LOW_MATCH";
    }
  }

  overallScore = Math.max(0, Math.min(100, overallScore));
  const overallLabel = getOverallScoreLabel(overallScore);

  let capNote: string | null = null;
  switch (capApplied) {
    case "HARD_GATE":
      capNote =
        "Skor dikunci 0 karena terdeteksi bahan larangan mutlak (BPOM/hamil) atau pemicu alergi di profilmu.";
      break;
    case "LOW_SAFETY":
      capNote =
        "Keamanan produk ini rendah (<40%), sehingga skor utama dibatasi agar tidak melebihi skor keamanannya.";
      break;
    case "MODERATE_SAFETY":
      capNote =
        "Skor utama ditahan mendekati skor keamanan karena ada risiko iritasi/batasan pakai yang perlu diwaspadai.";
      break;
    case "ADAPTATION_SAFETY":
      capNote =
        "Skor utama disesuaikan dengan tingkat keamanan agar kebutuhan adaptasi kulit tetap terlihat jelas.";
      break;
    case "LOW_MATCH":
      capNote =
        "Meski produknya tergolong aman, skor utama dibatasi karena formulasinya kurang sesuai dengan tipe atau fokus kulitmu.";
      break;
    default:
      capNote = null;
  }

  const baseExplanation =
    "Skor Utama (0–100) dihitung dari 65% Keamanan dan 35% Kecocokan agar keselamatan kulit selalu menjadi prioritas utama.";

  const explanation = capNote
    ? `${baseExplanation} ${capNote}`
    : `${baseExplanation} Makin tinggi angkanya, makin aman dan cocok produk ini untuk profil kulitmu.`;

  return {
    overallScore,
    overallLabel,
    capApplied,
    baseScore,
    weights: { safety: 65, match: 35 },
    explanation,
    capNote,
  };
}
