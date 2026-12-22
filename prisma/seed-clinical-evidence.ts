// prisma/seed-clinical-evidence.ts
// Seed idempoten untuk 30 ClinicalReference, 61 ClinicalRuleRecord, dan 15 ClinicalConflictLog
// dari prisma/data/clinical-evidence/ + sinkronisasi pregnancyStatus pada profil lama.
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { getMatchTokensForRule } from "../src/lib/clinicalEvidence/ruleTokenMap";

const prisma = new PrismaClient();
const EVIDENCE_DIR = path.join(process.cwd(), "prisma", "data", "clinical-evidence");

interface Layer1Card {
  code: string;
  documentType: string;
  jurisdiction: string;
  pillars: string[];
  profileParamsAffected: string[];
  evidenceTier: string;
  title: string;
  authors: string;
  year: number | null;
  journalName: string;
  indexing: string;
  doiOrUrl: string | null;
  clinicalTakeaway: string;
  aiPromptSnippet: string;
  limitationNote: string;
}

interface SourceRegistryEntry {
  code: string;
  sourceFile: string;
  documentType: string;
  jurisdiction: string;
  year: number | null;
  evidenceTier: string;
  maxAllowedEnforcementTier: string;
  coiRisk: string;
  status: string;
  supersededBy: string[];
  technicalNotes?: string;
}

interface ResolvedRuleEntry {
  ruleId: string;
  enforcementTier: string;
  jurisdictionScope: string;
  pillars: string[];
  profileParamsAffected: string[];
  productScope: string[];
  ruleType: string;
  target: string;
  threshold?: string | null;
  condition: string;
  aiPromptDirective: string;
  authoritativeSources: string[];
  supportingSources: string[];
  conflictIds: string[];
}

interface ConflictLogEntry {
  conflictId: string;
  topic: string;
  pillars: string[];
  conflictingSources: { code: string; position: string }[];
  resolutionDecision: string;
  appliedRuleIds: string[];
  aiCommunicationNote: string;
}

interface MasterResolvedRulesFile {
  sourceRegistry: SourceRegistryEntry[];
  conflictResolutionLog: ConflictLogEntry[];
  resolvedRules: ResolvedRuleEntry[];
}

async function main() {
  if (!fs.existsSync(EVIDENCE_DIR)) {
    throw new Error(`Direktori tidak ditemukan: ${EVIDENCE_DIR}`);
  }

  const masterPath = path.join(EVIDENCE_DIR, "master_resolved_rules.json");
  const master: MasterResolvedRulesFile = JSON.parse(fs.readFileSync(masterPath, "utf8"));

  // 1. Muat seluruh 12 file Lapisan 1 (Micro-Evidence Cards)
  const layer1Files = fs
    .readdirSync(EVIDENCE_DIR)
    .filter((f) => f.endsWith(".json") && f !== "master_resolved_rules.json")
    .sort();

  const cardMap = new Map<string, { card: Layer1Card; fileName: string }>();
  for (const fileName of layer1Files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, fileName), "utf8"));
    const cards: Layer1Card[] = Array.isArray(parsed) ? parsed : [parsed];
    for (const card of cards) {
      cardMap.set(card.code, { card, fileName });
    }
  }

  console.log(`📚 Memuat ${cardMap.size} kartu Lapisan 1 dari ${layer1Files.length} file...`);

  // 2. Upsert 30 ClinicalReference (gabungan Lapisan 1 + metadata governance Lapisan 2)
  let refCount = 0;
  for (const reg of master.sourceRegistry) {
    const found = cardMap.get(reg.code);
    if (!found) {
      throw new Error(`Kode sumber "${reg.code}" ada di sourceRegistry tetapi tidak ditemukan di Lapisan 1!`);
    }
    const { card, fileName } = found;

    await prisma.clinicalReference.upsert({
      where: { code: card.code },
      update: {
        documentType: card.documentType,
        jurisdiction: card.jurisdiction,
        pillars: card.pillars || [],
        profileParamsAffected: card.profileParamsAffected || [],
        evidenceTier: reg.evidenceTier || card.evidenceTier,
        maxAllowedEnforcementTier: reg.maxAllowedEnforcementTier || "CLINICAL_GUIDANCE",
        coiRisk: reg.coiRisk || "NONE",
        registryStatus: reg.status || "ACTIVE",
        supersededBy: reg.supersededBy || [],
        title: card.title,
        authors: card.authors,
        year: typeof card.year === "number" ? card.year : null,
        journalName: card.journalName,
        indexing: card.indexing,
        doiOrUrl: card.doiOrUrl ?? null,
        clinicalTakeaway: card.clinicalTakeaway,
        aiPromptSnippet: card.aiPromptSnippet,
        limitationNote: card.limitationNote,
        technicalNotes: reg.technicalNotes ?? null,
        sourceFile: fileName,
      },
      create: {
        code: card.code,
        documentType: card.documentType,
        jurisdiction: card.jurisdiction,
        pillars: card.pillars || [],
        profileParamsAffected: card.profileParamsAffected || [],
        evidenceTier: reg.evidenceTier || card.evidenceTier,
        maxAllowedEnforcementTier: reg.maxAllowedEnforcementTier || "CLINICAL_GUIDANCE",
        coiRisk: reg.coiRisk || "NONE",
        registryStatus: reg.status || "ACTIVE",
        supersededBy: reg.supersededBy || [],
        title: card.title,
        authors: card.authors,
        year: typeof card.year === "number" ? card.year : null,
        journalName: card.journalName,
        indexing: card.indexing,
        doiOrUrl: card.doiOrUrl ?? null,
        clinicalTakeaway: card.clinicalTakeaway,
        aiPromptSnippet: card.aiPromptSnippet,
        limitationNote: card.limitationNote,
        technicalNotes: reg.technicalNotes ?? null,
        sourceFile: fileName,
        isActive: true,
      },
    });
    refCount++;
  }
  console.log(`✅ ClinicalReference: ${refCount} sumber berhasil di-upsert.`);

  // 3. Upsert 61 ClinicalRuleRecord (dengan matchTokens terstandar)
  let ruleCount = 0;
  for (const rule of master.resolvedRules) {
    const matchTokens = getMatchTokensForRule(rule.ruleId);

    await prisma.clinicalRuleRecord.upsert({
      where: { ruleId: rule.ruleId },
      update: {
        enforcementTier: rule.enforcementTier,
        jurisdictionScope: rule.jurisdictionScope,
        pillars: rule.pillars || [],
        profileParamsAffected: rule.profileParamsAffected || [],
        productScope: rule.productScope || [],
        ruleType: rule.ruleType,
        target: rule.target,
        matchTokens,
        threshold: rule.threshold ?? null,
        condition: rule.condition,
        aiPromptDirective: rule.aiPromptDirective,
        authoritativeSources: rule.authoritativeSources || [],
        supportingSources: rule.supportingSources || [],
        conflictIds: rule.conflictIds || [],
      },
      create: {
        ruleId: rule.ruleId,
        enforcementTier: rule.enforcementTier,
        jurisdictionScope: rule.jurisdictionScope,
        pillars: rule.pillars || [],
        profileParamsAffected: rule.profileParamsAffected || [],
        productScope: rule.productScope || [],
        ruleType: rule.ruleType,
        target: rule.target,
        matchTokens,
        threshold: rule.threshold ?? null,
        condition: rule.condition,
        aiPromptDirective: rule.aiPromptDirective,
        authoritativeSources: rule.authoritativeSources || [],
        supportingSources: rule.supportingSources || [],
        conflictIds: rule.conflictIds || [],
        isActive: true,
      },
    });
    ruleCount++;
  }
  console.log(`✅ ClinicalRuleRecord: ${ruleCount} aturan berhasil di-upsert.`);

  // 4. Upsert 15 ClinicalConflictLog
  let conflictCount = 0;
  for (const c of master.conflictResolutionLog) {
    await prisma.clinicalConflictLog.upsert({
      where: { conflictId: c.conflictId },
      update: {
        topic: c.topic,
        pillars: c.pillars || [],
        conflictingSources: c.conflictingSources,
        resolutionDecision: c.resolutionDecision,
        appliedRuleIds: c.appliedRuleIds || [],
        aiCommunicationNote: c.aiCommunicationNote,
      },
      create: {
        conflictId: c.conflictId,
        topic: c.topic,
        pillars: c.pillars || [],
        conflictingSources: c.conflictingSources,
        resolutionDecision: c.resolutionDecision,
        appliedRuleIds: c.appliedRuleIds || [],
        aiCommunicationNote: c.aiCommunicationNote,
      },
    });
    conflictCount++;
  }
  console.log(`✅ ClinicalConflictLog: ${conflictCount} log konflik berhasil di-upsert.`);

  // 5. Sinkronisasi backward-compatible untuk profil lama (isPregnantOrNursing === true -> pregnancyStatus = "PREGNANT")
  const syncedProfiles = await prisma.profile.updateMany({
    where: {
      isPregnantOrNursing: true,
      pregnancyStatus: "NONE",
    },
    data: {
      pregnancyStatus: "PREGNANT",
    },
  });
  console.log(`🔄 Sinkronisasi profil lama: ${syncedProfiles.count} profil diperbarui ke pregnancyStatus="PREGNANT".`);

  // Ringkasan akhir langsung dari database
  const [dbRefs, dbRules, dbConflicts] = await Promise.all([
    prisma.clinicalReference.count(),
    prisma.clinicalRuleRecord.count(),
    prisma.clinicalConflictLog.count(),
  ]);
  console.log(`\n📊 Total di PostgreSQL: ${dbRefs} ClinicalReference | ${dbRules} ClinicalRuleRecord | ${dbConflicts} ClinicalConflictLog`);
}

main()
  .catch((err) => {
    console.error("❌ Gagal melakukan seed clinical evidence:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
