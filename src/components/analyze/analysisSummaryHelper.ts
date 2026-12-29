// src/components/analyze/analysisSummaryHelper.ts
// Helper murni (100% client-side) untuk meringkas FullAnalysisResponse V6.2 menjadi bahasa awam:
// Verdict, Kelebihan (maks 3), Kekurangan (maks 3), Saran Singkat, Privilege AI-Hybrid, & Alert Darurat.

import type { AppIconName } from "@/components/ui/AppIcon";
import {
  computeOverallScore,
  type OverallScoreResult,
} from "@/lib/clinicalEvidence/overallScore";
import type {
  FlagDetail,
  FullAnalysisResponse,
  UsageTiming,
  UserProfileSummary,
} from "./types";

const CLIENT_FALSE_SAFETY_CLAIM_REGEX =
  /\b(ramah\s*sensitif|sangat\s*aman|aman\s*(digunakan|dipakai|harian|untuk\s*(kulit|semua|harian|ibu\s*hamil))|minim\s*risiko\s*iritasi|bebas\s*(iritasi|alergi|risiko)|tidak\s*(menimbulkan\s*iritasi|berisiko)|cocok\s*untuk\s*(kulit\s*sensitif|rutinitas\s*harian))\b/i;

const VALID_USAGE_TIMINGS = new Set<UsageTiming>([
  "PAGI",
  "MALAM",
  "PAGI_MALAM",
  "HINDARI",
]);

export interface CompactVerdictMeta {
  statusKey: string;
  label: string;
  shortDesc: string;
  icon: AppIconName;
  badgeClass: string;
  accentBorderClass: string;
}

export interface CompactCriticalAlert {
  id: string;
  title: string;
  summary: string;
  severity: "URGENT" | "HARD_GATE";
}

export interface CompactAiPrivilege {
  summaryText: string;
  fullText: string;
  isTruncated: boolean;
  neutralizedCount: number;
  restoredPoints: number;
  alternativeSkinType: string | null;
  clashesCount: number;
  synergiesCount: number;
  modelLabel: string | null;
  usagePlan: {
    timing: UsageTiming;
    frequency: string;
    shortTip: string;
  } | null;
  formulationNotes: string[];
  alternativeSearchCue: string | null;
  usedAiCraftedBullets: boolean;
}

export interface CompactAnalysisSummary {
  overall: OverallScoreResult;
  verdict: CompactVerdictMeta;
  profileLine: string;
  pros: string[];
  cons: string[];
  quickTip: string;
  aiPrivilege: CompactAiPrivilege | null;
  criticalAlerts: CompactCriticalAlert[];
  citationsCount: number;
  totalIngredientsCount: number;
  attentionCount: number;
  beneficialCount: number;
}

function cleanInciDisplay(raw: string): string {
  const stripped = raw.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const base = stripped || raw.trim();
  return base
    .split(" ")
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/**
 * Pangkas jargon teknis (kode regulasi, kurung siku posisi INCI, dsb.) & batasi 1 kalimat padat untuk pengguna awam.
 */
function simplifyFlagMessage(raw: string): string {
  let cleaned = raw
    .replace(/\[[^\]]*\]/g, "") // hapus [Posisi #...] / [Klarifikasi AI]
    .replace(/\([^)]*(?:BPOM|EU|CIR|AAD|SCCS|ESSCA|CR-12|IFSI|20\d{2})[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Ambil kalimat pertama jika cukup informatif (>30 karakter)
  const firstSentenceMatch = cleaned.match(/^[^.!?]+[.!?]?/);
  if (firstSentenceMatch && firstSentenceMatch[0].length >= 30 && firstSentenceMatch[0].length <= 145) {
    cleaned = firstSentenceMatch[0].trim();
  }

  if (cleaned.length > 140) {
    cleaned = cleaned.slice(0, 136).replace(/\s+\S*$/, "") + "…";
  }

  return cleaned;
}

export function resolveCompactVerdict(
  result: FullAnalysisResponse,
  userProfile: UserProfileSummary | null
): CompactVerdictMeta {
  const STATUS_ORDER = [
    "TIDAK_DIREKOMENDASIKAN",
    "KURANG_DISARANKAN",
    "BOLEH_DICOBA",
    "DIREKOMENDASIKAN",
    "SANGAT_DIREKOMENDASIKAN",
  ];

  const activeProf = result.engineResult.activeProfileSummary;
  const isSensitiveOrBarrier = Boolean(
    activeProf?.isSensitive ||
      activeProf?.hasBarrierCondition ||
      userProfile?.hasBarrierCondition
  );
  const ms = result.engineResult.matchScore;
  const ss = result.engineResult.safetyScore;

  let engineMax = "TIDAK_DIREKOMENDASIKAN";
  if (ms >= 90 && ss >= 90) {
    engineMax = isSensitiveOrBarrier ? "BOLEH_DICOBA" : "SANGAT_DIREKOMENDASIKAN";
  } else if (ms >= 85 && ss >= 85) {
    engineMax = isSensitiveOrBarrier ? "BOLEH_DICOBA" : "DIREKOMENDASIKAN";
  } else if (ms >= 70 && ss >= 70) {
    engineMax = "BOLEH_DICOBA";
  } else if (ms >= 50 && ss >= 50) {
    engineMax = "KURANG_DISARANKAN";
  }

  const rawAi = result.aiHybridData?.overallSummary?.recommendationStatus
    ?.trim()
    .toUpperCase()
    .replace(/[-\s]/g, "_");

  let finalStatus = engineMax;
  if (rawAi) {
    const aiIdx = STATUS_ORDER.indexOf(rawAi);
    const maxIdx = STATUS_ORDER.indexOf(engineMax);
    if (aiIdx !== -1) {
      finalStatus = aiIdx > maxIdx ? engineMax : rawAi;
    }
  }

  const map: Record<string, CompactVerdictMeta> = {
    SANGAT_DIREKOMENDASIKAN: {
      statusKey: "SANGAT_DIREKOMENDASIKAN",
      label: "Sangat Direkomendasikan",
      shortDesc: "Aman & sangat selaras dengan kebutuhan kulitmu.",
      icon: "sparkles",
      badgeClass:
        "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      accentBorderClass: "border-emerald-200/90 dark:border-emerald-800/70",
    },
    DIREKOMENDASIKAN: {
      statusKey: "DIREKOMENDASIKAN",
      label: "Cocok Digunakan",
      shortDesc: "Profil aman dan relevan untuk rutinitas kulitmu.",
      icon: "check",
      badgeClass:
        "bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800",
      accentBorderClass: "border-teal-200/90 dark:border-teal-800/70",
    },
    BOLEH_DICOBA: {
      statusKey: "BOLEH_DICOBA",
      label: "Boleh Dicoba · Patch Test",
      shortDesc: "Cukup layak dipakai dengan pemantauan reaksi awal.",
      icon: "warning",
      badgeClass:
        "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      accentBorderClass: "border-amber-200/90 dark:border-amber-800/70",
    },
    KURANG_DISARANKAN: {
      statusKey: "KURANG_DISARANKAN",
      label: "Kurang Disarankan",
      shortDesc: "Ada beberapa catatan risiko atau kurang sesuai fokusmu.",
      icon: "crossMark",
      badgeClass:
        "bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800",
      accentBorderClass: "border-orange-200/90 dark:border-orange-800/70",
    },
    TIDAK_DIREKOMENDASIKAN: {
      statusKey: "TIDAK_DIREKOMENDASIKAN",
      label: "Sebaiknya Hindari",
      shortDesc: "Berisiko tinggi bagi kondisi kulitmu saat ini.",
      icon: "prohibited",
      badgeClass:
        "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      accentBorderClass: "border-rose-300/90 dark:border-rose-800/70",
    },
  };

  return map[finalStatus] || map.BOLEH_DICOBA;
}

export function buildCompactAnalysisSummary(
  result: FullAnalysisResponse,
  userProfile: UserProfileSummary | null
): CompactAnalysisSummary {
  const eng = result.engineResult;
  const verdict = resolveCompactVerdict(result, userProfile);

  // 1. Baris profil uji super ringkas (1 baris teks, bukan 8 chip)
  const activeProf = eng.activeProfileSummary;
  const profileParts: string[] = [];
  if (userProfile?.skinType) profileParts.push(userProfile.skinType);
  const age = activeProf?.age ?? userProfile?.age;
  if (age) profileParts.push(`${age} thn`);
  if (userProfile?.severity) {
    profileParts.push(`Jerawat ${userProfile.severity.toLowerCase()}`);
  }
  const pregStatus =
    activeProf?.pregnancyStatus ||
    userProfile?.pregnancyStatus ||
    (userProfile?.isPregnantOrNursing ? "PREGNANT" : "NONE");
  if (pregStatus === "PREGNANT") profileParts.push("Hamil");
  else if (pregStatus === "NURSING") profileParts.push("Menyusui");
  else if (pregStatus === "BOTH") profileParts.push("Hamil & Menyusui");
  if (activeProf?.hasBarrierCondition || userProfile?.hasBarrierCondition) {
    profileParts.push("Eksim/Barrier Rentan");
  }
  if (activeProf?.usingPrescriptionAcneMed || userProfile?.usingPrescriptionAcneMed) {
    profileParts.push("Obat Jerawat Resep");
  }
  const profileLine = profileParts.join(" · ") || "Profil standar";

  // 2. Alert Darurat Kritis (HANYA larangan/bahaya nyata — KECUALIKAN BPOM_LIMIT_INFO & BPOM_LABEL_REQUIRED!)
  const BLOCKING_REGULATORY_CATEGORIES = new Set([
    "BPOM_BANNED",
    "BPOM_DRUG_STATUS",
    "BPOM_RINSE_OFF_VIOLATION",
    "PREGNANCY_LACTATION",
    "AGE_RESTRICTION",
  ]);
  const criticalAlerts: CompactCriticalAlert[] = [];
  if (eng.redFlagReferral?.triggered && eng.redFlagReferral.level === "URGENT") {
    criticalAlerts.push({
      id: "redflag-urgent",
      title: "Saran Konsultasi Dokter Kulit (SpKK)",
      summary: simplifyFlagMessage(
        eng.redFlagReferral.reasons[0] ||
          "Kondisi kulit atau paparan bahan memerlukan evaluasi dokter."
      ),
      severity: "URGENT",
    });
  }
  for (const alert of eng.regulatoryAlerts || []) {
    if (
      alert.enforcementTier === "HARD_GATE" &&
      BLOCKING_REGULATORY_CATEGORIES.has(alert.category)
    ) {
      criticalAlerts.push({
        id: `reg-${alert.ruleId}`,
        title: alert.title,
        summary: simplifyFlagMessage(alert.message),
        severity: "HARD_GATE",
      });
    }
  }
  const allergyFlag = (eng.safetyFlags || []).find(
    (f) =>
      f.enforcementTier === "HARD_GATE" &&
      f.message.toLowerCase().includes("alergi mutlak")
  );
  if (allergyFlag) {
    const culprits = (allergyFlag.culprits || [])
      .slice(0, 3)
      .map(cleanInciDisplay)
      .join(", ");
    criticalAlerts.push({
      id: "allergy-hardgate",
      title: "Terdeteksi Pemicu Alergi Profilmu",
      summary: culprits
        ? `Mengandung ${culprits} yang tercatat dalam daftar alergi kulitmu.`
        : simplifyFlagMessage(allergyFlag.message),
      severity: "HARD_GATE",
    });
  }

  // 3. Pisahkan bahan BENEFICIAL & ATTENTION dari V6.2
  const detected = eng.detectedIngredients || [];
  const hasHighlights = detected.some((i) => Boolean(i.profileHighlight));

  const beneficialList = hasHighlights
    ? detected
        .filter((i) => i.profileHighlight?.role === "BENEFICIAL")
        .sort(
          (a, b) =>
            (b.profileHighlight?.priorityScore ?? 0) -
            (a.profileHighlight?.priorityScore ?? 0)
        )
    : detected.filter(
        (i) =>
          (i.isKeyActive || i.type === "BUFFER") &&
          i.type !== "TOXIC" &&
          i.type !== "HARSH"
      );

  const attentionList = hasHighlights
    ? detected
        .filter((i) => i.profileHighlight?.role === "ATTENTION")
        .sort(
          (a, b) =>
            (b.profileHighlight?.priorityScore ?? 0) -
            (a.profileHighlight?.priorityScore ?? 0)
        )
    : detected.filter((i) => i.type === "TOXIC" || i.type === "HARSH");

  // 4. Susun KELEBIHAN / MANFAAT UTAMA (maks 3 poin singkat bahasa awam, konsisten dengan skor keamanan!)
  const hasBlockingHardGate = criticalAlerts.some((a) => a.severity === "HARD_GATE");
  const isSevereSafetyRisk =
    eng.safetyScore < 40 || (hasBlockingHardGate && eng.safetyScore < 70);
  const pros: string[] = [];
  const addPro = (line: string) => {
    const clean = line.trim();
    if (!clean || pros.length >= 3) return;
    if (!pros.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      pros.push(clean);
    }
  };

  // a) Keselarasan fokus utama (kontekstual jika keamanan sangat rendah / alergi mutlak)
  const focusSuccess = (eng.matchFlags || []).find((f) => f.type === "SUCCESS");
  if (focusSuccess && eng.primaryProductFocus) {
    addPro(
      isSevereSafetyRisk
        ? `Fokus formulasi sebenarnya selaras (${eng.primaryProductFocus}), namun tidak aman dipakai karena risiko di samping.`
        : `Selaras dengan tujuan perawatanmu (${eng.primaryProductFocus}).`
    );
  } else if (eng.primaryProductFocus) {
    addPro(`Fokus utama formulasi: ${eng.primaryProductFocus}.`);
  }

  // b) Flag positif klinis utama — JANGAN tampilkan klaim aman/ramah sensitif bila produk berisiko!
  if (!isSevereSafetyRisk) {
    const positiveSafetyFlags = (eng.safetyFlags || []).filter(
      (f) => f.type === "SUCCESS"
    );
    for (const sf of positiveSafetyFlags) {
      if (pros.length >= 2) break;
      const lowerMsg = sf.message.toLowerCase();
      if (lowerMsg.includes("ramah sensitif") && eng.safetyScore < 75) {
        continue;
      }
      addPro(simplifyFlagMessage(sf.message));
    }
  }

  // c) Bahan unggulan/penenang teratas (1 kalimat ringkas, jujur jika ada pemicu alergi/iritan)
  if (beneficialList.length > 0 && pros.length < 3) {
    const topNames = beneficialList
      .slice(0, 3)
      .map((i) => cleanInciDisplay(i.canonicalName || i.name));
    const hasBuffer = beneficialList.some((i) => i.type === "BUFFER");
    if (isSevereSafetyRisk) {
      addPro(
        `Mengandung ${topNames.join(", ")}, namun tidak cukup menetralkan pemicu alergi/iritan di produk ini.`
      );
    } else {
      addPro(
        `Didukung ${topNames.join(", ")}${
          hasBuffer
            ? " untuk membantu menenangkan & menjaga barrier."
            : " sebagai bahan aktif utama."
        }`
      );
    }
  }

  // d) Fallback bila masih kurang dan keamanan tinggi
  if (pros.length === 0 && !isSevereSafetyRisk && eng.safetyScore >= 80) {
    addPro("Formulasi tergolong lembut dan minim risiko iritasi untuk profil kulitmu.");
  }

  // 5. Susun KEKURANGAN / PERLU DIWASPADAI (maks 3 poin singkat bahasa awam, anti-duplikasi culprit!)
  const cons: string[] = [];
  const mentionedCulprits = new Set<string>();
  const addCon = (line: string) => {
    const clean = line.trim();
    if (!clean || cons.length >= 3) return;
    if (!cons.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      cons.push(clean);
    }
  };

  const allRiskFlags: FlagDetail[] = [
    ...(eng.safetyFlags || []),
    ...(eng.matchFlags || []),
  ]
    .filter((f) => f.type === "CRITICAL" || f.type === "WARNING")
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "CRITICAL" ? -1 : 1;
      return (b.pointsDeducted || 0) - (a.pointsDeducted || 0);
    });

  for (const rf of allRiskFlags) {
    if (cons.length >= 2) break;
    const msg = simplifyFlagMessage(rf.message);
    if (rf.culprits && rf.culprits.length > 0) {
      rf.culprits.forEach((c) => {
        mentionedCulprits.add(c.toLowerCase().trim());
        mentionedCulprits.add(cleanInciDisplay(c).toLowerCase());
      });
    }
    if (rf.culprits && rf.culprits.length > 0 && msg.length < 95) {
      const culpritNames = rf.culprits
        .slice(0, 2)
        .map(cleanInciDisplay)
        .join(" & ");
      addCon(`${msg.replace(/\.$/, "")} (${culpritNames}).`);
    } else {
      addCon(msg);
    }
  }

  // Tambah ringkasan bahan ATTENTION teratas yang BELUM disebut di poin risiko sebelumnya (anti-duplikasi!)
  for (const att of attentionList) {
    if (cons.length >= 3) break;
    const rawName = (att.canonicalName || att.name).toLowerCase().trim();
    const displayName = cleanInciDisplay(att.canonicalName || att.name);
    if (
      mentionedCulprits.has(rawName) ||
      mentionedCulprits.has(displayName.toLowerCase()) ||
      mentionedCulprits.has(att.name.toLowerCase().trim())
    ) {
      continue;
    }
    mentionedCulprits.add(rawName);
    mentionedCulprits.add(displayName.toLowerCase());
    const attReason = att.profileHighlight?.reasons?.[0];
    if (attReason) {
      addCon(`${displayName}: ${attReason}.`);
    } else {
      addCon(`Perlu perhatian pada ${displayName} (aktif kuat/berisiko untuk profilmu).`);
    }
  }

  if ((eng.unknownIngredients || []).length > 3 && cons.length < 3) {
    addCon(
      `Ada ${eng.unknownIngredients.length} bahan belum tercatat di kamus — pastikan tidak memicu alergi.`
    );
  }

  // 6. Saran Singkat Praktis (untuk Sistem Cepat)
  let quickTip =
    "Lakukan patch test di area rahang/belakang telinga selama 2–3 hari sebelum pemakaian penuh.";
  if (isSevereSafetyRisk) {
    quickTip =
      "Sebaiknya hentikan atau hindari pemakaian produk ini, lalu pilih alternatif SkinTech Approved di bawah.";
  } else if (eng.matchedRuleIds?.includes("MR-BPOM-007")) {
    quickTip =
      "Mulai perlahan 2–3x seminggu di malam hari dan wajib gunakan tabir surya setiap pagi.";
  } else if (eng.safetyScore >= 90 && eng.matchScore >= 85) {
    quickTip =
      "Aman untuk rutinitas harian sesuai aturan pakai. Lengkapi dengan tabir surya di pagi hari untuk hasil optimal.";
  } else if (eng.safetyScore < 75) {
    quickTip =
      "Batasi frekuensi pemakaian, lapisi pelembap penenang barrier, atau cek alternatif lebih aman di bawah.";
  }

  // 7. Privilege Khusus AI-Hybrid (ringkas, elegan, tidak memadatkan kartu!)
  let aiPrivilege: CompactAiPrivilege | null = null;
  let finalPros = pros;
  let finalCons = cons;

  if (result.aiHybridData) {
    const ai = result.aiHybridData;
    const rawFull =
      ai.overallSummary?.suitabilitySummary?.trim() ||
      ai.rekomendasiAkhir?.trim() ||
      "";
    const fullText = rawFull || quickTip;
    const MAX_PREVIEW = 210;
    const isTruncated = fullText.length > MAX_PREVIEW;
    const summaryText = isTruncated
      ? fullText.slice(0, MAX_PREVIEW).replace(/\s+\S*$/, "") + "…"
      : fullText;

    const adjustments = ai.adjustmentsSummary || [];
    const neutralizedCount = adjustments.filter((a) => a.restored > 0).length;
    const restoredPoints = adjustments.reduce(
      (sum, a) => sum + Math.max(0, a.restored || 0),
      0
    );

    const showAltSkin =
      (eng.safetyScore < 80 || eng.matchScore < 80) &&
      Boolean(ai.overallSummary?.alternativeSkinType?.trim());

    // Defense-in-depth client guard untuk compactInsights AI-Hybrid V2
    const ci = ai.compactInsights;
    let usagePlan: CompactAiPrivilege["usagePlan"] = null;
    let formulationNotes: string[] = [];
    let alternativeSearchCue: string | null = null;
    let usedAiCraftedBullets = false;

    if (ci) {
      const guardedAiPros: string[] = [];
      for (const item of ci.pros || []) {
        if (guardedAiPros.length >= 3) break;
        const clean = typeof item === "string" ? item.replace(/\s+/g, " ").trim() : "";
        if (!clean) continue;
        if (isSevereSafetyRisk && CLIENT_FALSE_SAFETY_CLAIM_REGEX.test(clean)) {
          continue;
        }
        if (!guardedAiPros.some((p) => p.toLowerCase() === clean.toLowerCase())) {
          guardedAiPros.push(clean);
        }
      }

      const guardedAiCons: string[] = [];
      for (const item of ci.cons || []) {
        const clean = typeof item === "string" ? item.replace(/\s+/g, " ").trim() : "";
        if (!clean) continue;
        if (!guardedAiCons.some((c) => c.toLowerCase() === clean.toLowerCase())) {
          guardedAiCons.push(clean);
        }
      }

      if (isSevereSafetyRisk) {
        const blockingAlert =
          criticalAlerts.find((a) => a.id === "allergy-hardgate") ||
          criticalAlerts.find((a) => a.severity === "HARD_GATE");
        if (blockingAlert) {
          const priorityLine = `${blockingAlert.title}: ${blockingAlert.summary}`;
          const firstLower = (guardedAiCons[0] || "").toLowerCase();
          const alreadyMentionsHazard =
            firstLower.includes("alergi") ||
            firstLower.includes("dilarang") ||
            firstLower.includes("terlarang") ||
            firstLower.includes("hamil") ||
            firstLower.includes(blockingAlert.title.toLowerCase().slice(0, 14));
          if (!alreadyMentionsHazard) {
            guardedAiCons.unshift(priorityLine);
          }
        }
      }
      const trimmedAiCons = guardedAiCons.slice(0, 3);

      if (guardedAiPros.length > 0) {
        finalPros = guardedAiPros;
        usedAiCraftedBullets = true;
      }
      if (trimmedAiCons.length > 0) {
        finalCons = trimmedAiCons;
        usedAiCraftedBullets = true;
      }

      if (isSevereSafetyRisk) {
        usagePlan = {
          timing: "HINDARI",
          frequency: "Tidak disarankan",
          shortTip:
            "Hindari pemakaian produk ini karena risiko keamanan tinggi bagi profilmu; pertimbangkan alternatif SkinTech Approved di bawah.",
        };
      } else if (ci.usagePlan) {
        const rawTiming = String(ci.usagePlan.timing || "")
          .trim()
          .toUpperCase()
          .replace(/[\s-]+/g, "_") as UsageTiming;
        const timing: UsageTiming = VALID_USAGE_TIMINGS.has(rawTiming)
          ? rawTiming
          : "PAGI_MALAM";
        usagePlan = {
          timing,
          frequency:
            ci.usagePlan.frequency?.trim() ||
            (eng.safetyScore >= 80 ? "Harian" : "2–3x/minggu"),
          shortTip: ci.usagePlan.shortTip?.trim() || quickTip,
        };
      }

      formulationNotes = (ci.formulationNotes || [])
        .map((n) => (typeof n === "string" ? n.replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .slice(0, 2);

      if (
        (eng.safetyScore < 80 || eng.matchScore < 80) &&
        typeof ci.alternativeSearchCue === "string" &&
        ci.alternativeSearchCue.trim().length > 0
      ) {
        alternativeSearchCue = ci.alternativeSearchCue.trim();
      }
    } else if (isSevereSafetyRisk) {
      // Fallback aman untuk riwayat AI-Hybrid lama bila produk berstatus Hindari
      usagePlan = {
        timing: "HINDARI",
        frequency: "Tidak disarankan",
        shortTip:
          "Hindari pemakaian produk ini karena risiko keamanan tinggi bagi profilmu; pertimbangkan alternatif SkinTech Approved di bawah.",
      };
    }

    aiPrivilege = {
      summaryText,
      fullText,
      isTruncated,
      neutralizedCount,
      restoredPoints,
      alternativeSkinType: showAltSkin
        ? ai.overallSummary?.alternativeSkinType?.trim() || null
        : null,
      clashesCount: ai.warningsAndAdvice?.clashes?.length ?? 0,
      synergiesCount: ai.synergyAnalysis?.length ?? 0,
      modelLabel: ai.modelUsed ? ai.modelUsed.replace("openrouter/", "") : null,
      usagePlan,
      formulationNotes,
      alternativeSearchCue,
      usedAiCraftedBullets,
    };
  }

  const overall = computeOverallScore({
    safetyScore: eng.safetyScore,
    matchScore: eng.matchScore,
    hasBlockingHardGate:
      eng.safetyScore === 0 || (hasBlockingHardGate && eng.safetyScore < 70),
  });

  return {
    overall,
    verdict,
    profileLine,
    pros: finalPros,
    cons: finalCons,
    quickTip,
    aiPrivilege,
    criticalAlerts: criticalAlerts.slice(0, 2),
    citationsCount: eng.citations?.length ?? 0,
    totalIngredientsCount:
      detected.length + (eng.unknownIngredients?.length ?? 0),
    attentionCount: attentionList.length,
    beneficialCount: beneficialList.length,
  };
}
