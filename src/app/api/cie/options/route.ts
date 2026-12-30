import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseJsonBody } from "@/lib/api";
import { requireAuth } from "@/lib/auth/require-auth";
import { canManageRegistrationWindows } from "@/lib/auth/permissions";
import {
  setCieOptionActive,
  setCieSyllabusActive,
  updateCieOptionById,
  upsertCieOptionsForSeries,
  type CieOptionImportRow,
} from "@/lib/cie/catalog";
import { assertCieWindow, listCieOptionsForSeries } from "@/lib/cie/catalog";
import {
  confirmCieOptionClassification,
  importOfficialCieCatalogue,
  parseOfficialCatalogueCsv,
  parseOfficialCatalogueJson,
  reclassifyCieOptionsForSeries,
} from "@/lib/cie/official-catalogue";
import { RegistrationError } from "@/lib/registrations/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "EXAM_OFFICER"]);
  if (auth.error) return auth.error;

  const examSeriesId = request.nextUrl.searchParams.get("examSeriesId");
  const registrationWindowId = request.nextUrl.searchParams.get("registrationWindowId");

  try {
    if (registrationWindowId) {
      const window = await assertCieWindow(registrationWindowId);
      const options = await listCieOptionsForSeries(window.examSeriesId, false);
      return NextResponse.json({ examSeriesId: window.examSeriesId, options });
    }
    if (!examSeriesId) return jsonError("examSeriesId or registrationWindowId is required");
    const options = await listCieOptionsForSeries(examSeriesId, false);
    return NextResponse.json({ examSeriesId, options });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return jsonError(error.message, error.status);
    }
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "EXAM_OFFICER"]);
  if (auth.error) return auth.error;
  if (!canManageRegistrationWindows(auth.user.role)) {
    return jsonError("Forbidden", 403);
  }

  const body = await request.json();
  const data = parseJsonBody<{
    action?:
      | "save"
      | "import-official"
      | "confirm"
      | "reclassify"
      | "set-active"
      | "set-syllabus-active";
    examBoardId?: string;
    examSeriesId?: string;
    optionId?: string;
    syllabusCode?: string;
    active?: boolean;
    rows?: CieOptionImportRow[];
    catalogue?: unknown;
    csv?: string;
    sourceKind?: string;
    sourceLabel?: string;
    sourceVersion?: string;
  }>(body, []);

  if (!data) return jsonError("Invalid body");

  try {
    const action = data.action ?? "save";

    if (action === "confirm") {
      if (!data.optionId) return jsonError("optionId is required");
      const option = await confirmCieOptionClassification({
        optionId: data.optionId,
        actorUserId: auth.user.id,
      });
      return NextResponse.json({ option });
    }

    if (!data.examSeriesId) return jsonError("examSeriesId is required");

    let examBoardId = data.examBoardId;
    if (!examBoardId) {
      const series = await prisma.examSeries.findUnique({
        where: { id: data.examSeriesId },
        select: { examBoardId: true },
      });
      if (!series) return jsonError("Exam series not found", 404);
      examBoardId = series.examBoardId;
    }

    if (action === "reclassify") {
      const result = await reclassifyCieOptionsForSeries({ examSeriesId: data.examSeriesId });
      return NextResponse.json(result);
    }

    if (action === "set-active") {
      if (!data.optionId || typeof data.active !== "boolean") {
        return jsonError("optionId and active are required");
      }
      const option = await setCieOptionActive({
        optionId: data.optionId,
        examSeriesId: data.examSeriesId,
        active: data.active,
      });
      return NextResponse.json({ option });
    }

    if (action === "set-syllabus-active") {
      if (!data.syllabusCode || typeof data.active !== "boolean") {
        return jsonError("syllabusCode and active are required");
      }
      const result = await setCieSyllabusActive({
        examSeriesId: data.examSeriesId,
        syllabusCode: data.syllabusCode,
        active: data.active,
      });
      return NextResponse.json(result);
    }

    if (action === "import-official") {
      const payload = data.csv
        ? parseOfficialCatalogueCsv(data.csv)
        : parseOfficialCatalogueJson(data.catalogue);
      const result = await importOfficialCieCatalogue({
        examBoardId,
        examSeriesId: data.examSeriesId,
        payload,
        sourceKind: data.sourceKind ?? payload.sourceKind,
        sourceLabel: data.sourceLabel ?? payload.sourceLabel,
        sourceVersion: data.sourceVersion ?? payload.sourceVersion,
      });
      return NextResponse.json(result, { status: 201 });
    }

    if (data.optionId && Array.isArray(data.rows) && data.rows[0]) {
      const option = await updateCieOptionById({
        optionId: data.optionId,
        examSeriesId: data.examSeriesId,
        row: data.rows[0],
      });
      return NextResponse.json({ option, upserted: 1 });
    }

    if (!Array.isArray(data.rows)) {
      return jsonError("examSeriesId and rows[] are required");
    }

    const result = await upsertCieOptionsForSeries({
      examBoardId,
      examSeriesId: data.examSeriesId,
      rows: data.rows,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return jsonError(error.message, error.status);
    }
    throw error;
  }
}
