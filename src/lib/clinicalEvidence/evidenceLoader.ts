// src/lib/clinicalEvidence/evidenceLoader.ts
// Loader bukti klinis & 61 aturan ter-resolusi dari PostgreSQL dengan in-memory cache (TTL 5 menit)

import type {
  ClinicalReference,
  ClinicalRuleRecord,
  ClinicalConflictLog,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type LoadedClinicalReference = ClinicalReference;
export type LoadedClinicalRule = ClinicalRuleRecord;
export type LoadedConflictLog = ClinicalConflictLog;

export interface ClinicalEvidenceBundle {
  references: LoadedClinicalReference[];
  referenceMap: Record<string, LoadedClinicalReference>;
  rules: LoadedClinicalRule[];
  ruleMap: Record<string, LoadedClinicalRule>;
  conflicts: LoadedConflictLog[];
  loadedAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit

const globalForEvidence = globalThis as unknown as {
  __clinicalEvidenceCache?: ClinicalEvidenceBundle | null;
};

export function buildEvidenceBundleFromData(
  references: LoadedClinicalReference[],
  rules: LoadedClinicalRule[],
  conflicts: LoadedConflictLog[]
): ClinicalEvidenceBundle {
  const referenceMap: Record<string, LoadedClinicalReference> = {};
  for (const ref of references) {
    referenceMap[ref.code] = ref;
  }

  const ruleMap: Record<string, LoadedClinicalRule> = {};
  for (const rule of rules) {
    ruleMap[rule.ruleId] = rule;
  }

  return {
    references,
    referenceMap,
    rules,
    ruleMap,
    conflicts,
    loadedAt: Date.now(),
  };
}

export function invalidateEvidenceCache(): void {
  globalForEvidence.__clinicalEvidenceCache = null;
}

export async function getClinicalEvidenceBundle(
  forceRefresh = false
): Promise<ClinicalEvidenceBundle> {
  const cached = globalForEvidence.__clinicalEvidenceCache;
  if (!forceRefresh && cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) {
    return cached;
  }

  const [references, rules, conflicts] = await Promise.all([
    prisma.clinicalReference.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
    }),
    prisma.clinicalRuleRecord.findMany({
      where: { isActive: true },
      orderBy: { ruleId: "asc" },
    }),
    prisma.clinicalConflictLog.findMany({
      orderBy: { conflictId: "asc" },
    }),
  ]);

  const bundle = buildEvidenceBundleFromData(references, rules, conflicts);
  globalForEvidence.__clinicalEvidenceCache = bundle;
  return bundle;
}
