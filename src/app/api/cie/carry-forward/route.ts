import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseJsonBody } from "@/lib/api";
import { requireAuth } from "@/lib/auth/require-auth";
import { assertCieWindow } from "@/lib/cie/catalog";
import {
  listPendingCarryForwardReviews,
  resolveSchoolCarryForwardIdentity,
  reviewCarryForwardRecord,
} from "@/lib/cie/carry-forward";
import { RegistrationError } from "@/lib/registrations/errors";
import { prisma } from "@/lib/prisma";
import { syncCandidateFromStudentUser } from "@/lib/candidates/service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["STUDENT", "SUBJECT_TEACHER", "EXAM_OFFICER", "ADMIN"]);
  if (auth.error) return auth.error;

  const registrationWindowId = request.nextUrl.searchParams.get("registrationWindowId");
  const pending = request.nextUrl.searchParams.get("pending");

  try {
    if (pending === "1") {
      if (auth.user.role !== "ADMIN" && auth.user.role !== "EXAM_OFFICER") {
        return jsonError("Forbidden", 403);
      }
      const rows = await listPendingCarryForwardReviews(registrationWindowId ?? undefined);
      return NextResponse.json({ pending: rows });
    }

    if (!registrationWindowId) {
      return jsonError("registrationWindowId is required");
    }
    const window = await assertCieWindow(registrationWindowId);
    const candidateIdParam = request.nextUrl.searchParams.get("candidateId");

    let candidateId = candidateIdParam;
    if (auth.user.role === "STUDENT") {
      const candidate = await syncCandidateFromStudentUser(auth.user.id);
      if (!candidate) return jsonError("Candidate profile not found", 400);
      candidateId = candidate.id;
    }
    if (!candidateId) return jsonError("candidateId is required");

    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true },
    });
    if (!candidate) return jsonError("Candidate not found", 404);

    try {
      const identity = await resolveSchoolCarryForwardIdentity({
        candidateId,
        examBoardId: window.examBoardId,
      });
      return NextResponse.json({
        school: identity,
        schoolReady: true,
      });
    } catch (error) {
      if (error instanceof RegistrationError) {
        return NextResponse.json({
          school: null,
          schoolReady: false,
          schoolError: error.message,
        });
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof RegistrationError) {
      return jsonError(error.message, error.status);
    }
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["EXAM_OFFICER", "ADMIN"]);
  if (auth.error) return auth.error;

  const body = await request.json();
  const data = parseJsonBody<{
    recordId: string;
    approve: boolean;
    remarks?: string;
  }>(body, ["recordId"]);

  if (!data || typeof data.approve !== "boolean") {
    return jsonError("recordId and approve are required");
  }

  try {
    const result = await reviewCarryForwardRecord({
      recordId: data.recordId,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      approve: data.approve,
      remarks: data.remarks,
    });
    return NextResponse.json({ record: result });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return jsonError(error.message, error.status);
    }
    throw error;
  }
}
