// src/app/api/admin/clinical-references/route.ts
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateEvidenceCache } from "@/lib/clinicalEvidence/evidenceLoader";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get("tab") || "references").toLowerCase();
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit")) || 10));
    const search = (searchParams.get("search") || "").trim();
    const pillar = (searchParams.get("pillar") || "").trim();
    const tier = (searchParams.get("tier") || "").trim();
    const skip = (page - 1) * limit;

    const [
      totalReferences,
      activeReferences,
      totalRules,
      activeRules,
      totalConflicts,
    ] = await Promise.all([
      prisma.clinicalReference.count(),
      prisma.clinicalReference.count({ where: { isActive: true } }),
      prisma.clinicalRuleRecord.count(),
      prisma.clinicalRuleRecord.count({ where: { isActive: true } }),
      prisma.clinicalConflictLog.count(),
    ]);

    const stats = {
      totalReferences,
      activeReferences,
      totalRules,
      activeRules,
      totalConflicts,
    };

    if (tab === "rules") {
      const where: Prisma.ClinicalRuleRecordWhereInput = {};
      if (search) {
        where.OR = [
          { ruleId: { contains: search, mode: "insensitive" } },
          { target: { contains: search, mode: "insensitive" } },
          { condition: { contains: search, mode: "insensitive" } },
          { aiPromptDirective: { contains: search, mode: "insensitive" } },
          { ruleType: { contains: search, mode: "insensitive" } },
        ];
      }
      if (pillar) {
        where.pillars = { has: pillar };
      }
      if (tier) {
        where.enforcementTier = tier;
      }

      const [items, total] = await Promise.all([
        prisma.clinicalRuleRecord.findMany({
          where,
          orderBy: { ruleId: "asc" },
          skip,
          take: limit,
        }),
        prisma.clinicalRuleRecord.count({ where }),
      ]);

      return NextResponse.json({
        tab: "rules",
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        stats,
      });
    }

    if (tab === "conflicts") {
      const where: Prisma.ClinicalConflictLogWhereInput = {};
      if (search) {
        where.OR = [
          { conflictId: { contains: search, mode: "insensitive" } },
          { topic: { contains: search, mode: "insensitive" } },
          { resolutionDecision: { contains: search, mode: "insensitive" } },
          { aiCommunicationNote: { contains: search, mode: "insensitive" } },
        ];
      }
      if (pillar) {
        where.pillars = { has: pillar };
      }

      const [items, total] = await Promise.all([
        prisma.clinicalConflictLog.findMany({
          where,
          orderBy: { conflictId: "asc" },
          skip,
          take: limit,
        }),
        prisma.clinicalConflictLog.count({ where }),
      ]);

      return NextResponse.json({
        tab: "conflicts",
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        stats,
      });
    }

    // Default tab: references
    const where: Prisma.ClinicalReferenceWhereInput = {};
    if (search) {
      where.OR = [
        { code: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { authors: { contains: search, mode: "insensitive" } },
        { journalName: { contains: search, mode: "insensitive" } },
        { clinicalTakeaway: { contains: search, mode: "insensitive" } },
      ];
    }
    if (pillar) {
      where.pillars = { has: pillar };
    }
    if (tier) {
      where.evidenceTier = tier;
    }

    const [items, total] = await Promise.all([
      prisma.clinicalReference.findMany({
        where,
        orderBy: [{ evidenceTier: "asc" }, { code: "asc" }],
        skip,
        take: limit,
      }),
      prisma.clinicalReference.count({ where }),
    ]);

    return NextResponse.json({
      tab: "references",
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      stats,
    });
  } catch (error) {
    console.error("[API clinical-references GET] Error:", error);
    return NextResponse.json(
      { message: "Gagal memuat data referensi klinis." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      code,
      documentType,
      jurisdiction,
      pillars,
      profileParamsAffected,
      evidenceTier,
      maxAllowedEnforcementTier,
      coiRisk,
      title,
      authors,
      year,
      journalName,
      indexing,
      doiOrUrl,
      clinicalTakeaway,
      aiPromptSnippet,
      limitationNote,
    } = body;

    if (!code || !title || !authors || !journalName || !clinicalTakeaway || !aiPromptSnippet) {
      return NextResponse.json(
        { message: "Field wajib (code, title, authors, journalName, clinicalTakeaway, aiPromptSnippet) harus diisi." },
        { status: 400 }
      );
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/\s+/g, "-");
    const created = await prisma.clinicalReference.create({
      data: {
        code: cleanCode,
        documentType: String(documentType || "CLINICAL_GUIDELINE"),
        jurisdiction: String(jurisdiction || "GLOBAL"),
        pillars: Array.isArray(pillars) ? pillars.map(String) : [],
        profileParamsAffected: Array.isArray(profileParamsAffected)
          ? profileParamsAffected.map(String)
          : [],
        evidenceTier: String(evidenceTier || "PRIMARY"),
        maxAllowedEnforcementTier: String(
          maxAllowedEnforcementTier || "CLINICAL_GUIDANCE"
        ),
        coiRisk: String(coiRisk || "LOW"),
        registryStatus: "ACTIVE",
        supersededBy: [],
        title: String(title).trim(),
        authors: String(authors).trim(),
        year: year ? Number(year) : null,
        journalName: String(journalName).trim(),
        indexing: String(indexing || "Scopus / PubMed").trim(),
        doiOrUrl: doiOrUrl ? String(doiOrUrl).trim() : null,
        clinicalTakeaway: String(clinicalTakeaway).trim(),
        aiPromptSnippet: String(aiPromptSnippet).trim(),
        limitationNote: String(limitationNote || "Tidak ada catatan keterbatasan khusus.").trim(),
        isActive: true,
      },
    });

    invalidateEvidenceCache();
    return NextResponse.json({ message: "Referensi klinis berhasil ditambahkan.", data: created }, { status: 201 });
  } catch (error: unknown) {
    const errObj = error as { code?: string };
    if (errObj?.code === "P2002") {
      return NextResponse.json(
        { message: "Kode referensi sudah terdaftar di database." },
        { status: 409 }
      );
    }
    console.error("[API clinical-references POST] Error:", error);
    return NextResponse.json(
      { message: "Gagal menambahkan referensi klinis." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { entity, id } = body;

    if (!id || !entity) {
      return NextResponse.json(
        { message: "Parameter entity dan id wajib diisi." },
        { status: 400 }
      );
    }

    if (entity === "rule") {
      const updateData: Prisma.ClinicalRuleRecordUpdateInput = {};
      if (typeof body.isActive === "boolean") updateData.isActive = body.isActive;
      if (typeof body.aiPromptDirective === "string") {
        updateData.aiPromptDirective = body.aiPromptDirective.trim();
      }
      if (typeof body.condition === "string") {
        updateData.condition = body.condition.trim();
      }

      const updated = await prisma.clinicalRuleRecord.update({
        where: { id: String(id) },
        data: updateData,
      });

      invalidateEvidenceCache();
      return NextResponse.json({ message: "Aturan klinis diperbarui.", data: updated });
    }

    if (entity === "reference") {
      const updateData: Prisma.ClinicalReferenceUpdateInput = {};
      if (typeof body.isActive === "boolean") updateData.isActive = body.isActive;
      if (typeof body.title === "string") updateData.title = body.title.trim();
      if (typeof body.authors === "string") updateData.authors = body.authors.trim();
      if (body.year !== undefined) updateData.year = body.year ? Number(body.year) : null;
      if (typeof body.journalName === "string") updateData.journalName = body.journalName.trim();
      if (typeof body.evidenceTier === "string") updateData.evidenceTier = body.evidenceTier;
      if (typeof body.jurisdiction === "string") updateData.jurisdiction = body.jurisdiction;
      if (typeof body.doiOrUrl === "string") updateData.doiOrUrl = body.doiOrUrl.trim() || null;
      if (typeof body.clinicalTakeaway === "string") updateData.clinicalTakeaway = body.clinicalTakeaway.trim();
      if (typeof body.aiPromptSnippet === "string") updateData.aiPromptSnippet = body.aiPromptSnippet.trim();
      if (typeof body.limitationNote === "string") updateData.limitationNote = body.limitationNote.trim();
      if (Array.isArray(body.pillars)) updateData.pillars = body.pillars.map(String);

      const updated = await prisma.clinicalReference.update({
        where: { id: String(id) },
        data: updateData,
      });

      invalidateEvidenceCache();
      return NextResponse.json({ message: "Referensi klinis diperbarui.", data: updated });
    }

    return NextResponse.json({ message: "Entity tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("[API clinical-references PATCH] Error:", error);
    return NextResponse.json(
      { message: "Gagal memperbarui data klinis." },
      { status: 500 }
    );
  }
}
