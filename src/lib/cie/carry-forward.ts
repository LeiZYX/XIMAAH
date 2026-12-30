import {
  CieCarryForwardSourceType,
  CieCarryForwardVerificationStatus,
  RegistrationAuditAction,
  RegistrationStatus,
} from "@/generated/prisma/enums";
import {
  carryForwardRecordLimits,
  optionRequiresCarryForward,
  parseComponentCodeList,
} from "@/lib/cie/component-kind";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { prisma } from "@/lib/prisma";
import { createRegistrationAuditLog } from "@/lib/registrations/audit";
import { RegistrationError } from "@/lib/registrations/errors";
import { canStudentEditRegistrationList } from "@/lib/registrations/window";

export type CarryForwardInputRecord = {
  sourceType: "INTERNAL" | "EXTERNAL";
  previousCentreNumber?: string | null;
  previousCandidateNumber?: string | null;
};

function normalizeId(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function schoolCarryForwardMissingMessage(params: {
  centreNumber: string;
  candidateNumber: string;
}): string | null {
  const missingCentre = !params.centreNumber;
  const missingCandidate = !params.candidateNumber;
  if (!missingCentre && !missingCandidate) return null;
  if (missingCentre && missingCandidate) {
    return "This school carry forward needs the Cambridge centre number and this student's CIE candidate number. The Exams Office must fill in the CIE board centre number and the student's CIE candidate number. Students do not enter these for This school.";
  }
  if (missingCentre) {
    return "This school carry forward needs the Cambridge centre number. The Exams Office must fill in the CIE board centre number. Students do not enter this for This school.";
  }
  return "This school carry forward needs this student's CIE candidate number. The Exams Office must fill in the student's CIE candidate number. Students do not enter this for This school.";
}

export async function resolveSchoolCarryForwardIdentity(params: {
  candidateId: string;
  examBoardId: string;
}): Promise<{ centreNumber: string; candidateNumber: string }> {
  const [board, identity, cieIdentities] = await Promise.all([
    prisma.examBoard.findUnique({
      where: { id: params.examBoardId },
      select: { centreNumber: true },
    }),
    prisma.candidateExamIdentity.findUnique({
      where: {
        candidateId_examBoardId: {
          candidateId: params.candidateId,
          examBoardId: params.examBoardId,
        },
      },
      select: { centreNumber: true, candidateNumber: true, status: true },
    }),
    prisma.candidateExamIdentity.findMany({
      where: {
        candidateId: params.candidateId,
        status: { not: "ARCHIVED" },
      },
      select: {
        centreNumber: true,
        candidateNumber: true,
        examBoard: { select: { code: true, name: true, centreNumber: true } },
      },
    }),
  ]);

  const usableIdentity = identity && identity.status !== "ARCHIVED" ? identity : null;
  const cieRows = cieIdentities.filter((row) =>
    isCieExamBoard(row.examBoard.code, row.examBoard.name),
  );

  const centreNumber =
    normalizeId(usableIdentity?.centreNumber) ||
    normalizeId(board?.centreNumber) ||
    cieRows.map((row) => normalizeId(row.centreNumber)).find(Boolean) ||
    cieRows.map((row) => normalizeId(row.examBoard.centreNumber)).find(Boolean) ||
    "";
  const candidateNumber =
    normalizeId(usableIdentity?.candidateNumber) ||
    cieRows.map((row) => normalizeId(row.candidateNumber)).find(Boolean) ||
    "";

  const missingMessage = schoolCarryForwardMissingMessage({ centreNumber, candidateNumber });
  if (missingMessage) {
    throw new RegistrationError(missingMessage, 400);
  }
  return { centreNumber, candidateNumber };
}

export async function resolveCarryForwardRecordsForSave(params: {
  candidateId: string;
  examBoardId: string;
  option: {
    carryForwardComponentCodes?: unknown;
    carryForwardMinRecords?: number | null;
    carryForwardMaxRecords?: number | null;
  };
  records: CarryForwardInputRecord[] | undefined;
}): Promise<
  Array<{
    sourceType: CieCarryForwardSourceType;
    previousCentreNumber: string;
    previousCandidateNumber: string;
  }>
> {
  if (!optionRequiresCarryForward(params.option)) {
    if (params.records && params.records.length > 0) {
      throw new RegistrationError("This option does not use carry forward.", 400);
    }
    return [];
  }

  const limits = carryForwardRecordLimits(params.option);
  const input = params.records ?? [];
  if (input.length < limits.min) {
    throw new RegistrationError(
      "This option needs previous results. If you do not have previous results, choose an option that does not carry forward.",
      400,
    );
  }
  if (input.length > limits.max) {
    throw new RegistrationError(
      `This option allows at most ${limits.max} carry-forward record(s).`,
      400,
    );
  }

  const school = input.some((row) => row.sourceType === "INTERNAL")
    ? await resolveSchoolCarryForwardIdentity({
        candidateId: params.candidateId,
        examBoardId: params.examBoardId,
      })
    : null;

  const resolved = input.map((row) => {
    if (row.sourceType === "INTERNAL") {
      if (!school) {
        throw new RegistrationError("School carry-forward identity is missing.", 400);
      }
      return {
        sourceType: CieCarryForwardSourceType.INTERNAL,
        previousCentreNumber: school.centreNumber,
        previousCandidateNumber: school.candidateNumber,
      };
    }
    const centre = normalizeId(row.previousCentreNumber);
    const candidate = normalizeId(row.previousCandidateNumber);
    if (!centre || !candidate) {
      throw new RegistrationError(
        "External carry-forward records need centre number and candidate number.",
        400,
      );
    }
    return {
      sourceType: CieCarryForwardSourceType.EXTERNAL,
      previousCentreNumber: centre,
      previousCandidateNumber: candidate,
    };
  });

  const seen = new Set<string>();
  for (const row of resolved) {
    const key = `${row.sourceType}:${row.previousCentreNumber}:${row.previousCandidateNumber}`;
    if (seen.has(key)) {
      throw new RegistrationError("Duplicate carry-forward records are not allowed.", 400);
    }
    seen.add(key);
  }

  return resolved;
}

export async function replaceAssignmentCarryForwardRecords(params: {
  assignmentId: string;
  records: Array<{
    sourceType: CieCarryForwardSourceType;
    previousCentreNumber: string;
    previousCandidateNumber: string;
  }>;
  performedById: string;
  performedByRole?: string | null;
  registrationWindowId: string;
  candidateId: string;
  studentId?: string | null;
  registrationWorkspaceId?: string | null;
  updated?: boolean;
}) {
  await prisma.cieStudentCarryForwardRecord.deleteMany({
    where: { cieEntryAssignmentId: params.assignmentId },
  });
  if (params.records.length === 0) return [];

  await prisma.cieStudentCarryForwardRecord.createMany({
    data: params.records.map((row) => ({
      cieEntryAssignmentId: params.assignmentId,
      previousCentreNumber: row.previousCentreNumber,
      previousCandidateNumber: row.previousCandidateNumber,
      sourceType: row.sourceType,
      verificationStatus: CieCarryForwardVerificationStatus.PENDING,
    })),
  });

  await createRegistrationAuditLog({
    registrationWorkspaceId: params.registrationWorkspaceId,
    registrationWindowId: params.registrationWindowId,
    candidateId: params.candidateId,
    studentId: params.studentId,
    examSessionId: null,
    action: params.updated
      ? RegistrationAuditAction.CIE_CARRY_FORWARD_UPDATED
      : RegistrationAuditAction.CIE_CARRY_FORWARD_SUBMITTED,
    performedById: params.performedById,
    performedByRole: params.performedByRole,
    afterValue: params.records,
    note: "CIE carry-forward records saved",
  });

  return prisma.cieStudentCarryForwardRecord.findMany({
    where: { cieEntryAssignmentId: params.assignmentId },
    orderBy: { createdAt: "asc" },
  });
}

export async function assignmentCarryForwardReady(assignmentId: string): Promise<boolean> {
  const assignment = await prisma.cieEntryAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      carryForwardRecords: true,
      registrationWindow: { select: { examSeriesId: true } },
    },
  });
  if (!assignment) return false;

  const option = await prisma.cieSyllabusOption.findUnique({
    where: {
      examSeriesId_syllabusCode_optionCode: {
        examSeriesId: assignment.registrationWindow.examSeriesId,
        syllabusCode: assignment.syllabusCode,
        optionCode: assignment.optionCode,
      },
    },
  });
  if (!option || !optionRequiresCarryForward(option)) return true;

  const limits = carryForwardRecordLimits(option);
  const verified = assignment.carryForwardRecords.filter(
    (row) => row.verificationStatus === CieCarryForwardVerificationStatus.VERIFIED,
  );
  return verified.length >= limits.min;
}

export async function windowHasUnverifiedCarryForward(registrationWindowId: string) {
  const assignments = await prisma.cieEntryAssignment.findMany({
    where: {
      registrationWindowId,
      status: {
        in: [
          RegistrationStatus.ACTIVE,
          RegistrationStatus.PENDING_SUBJECT_TEACHER,
          RegistrationStatus.LOCKED,
        ],
      },
    },
    include: {
      carryForwardRecords: true,
      registrationWindow: { select: { examSeriesId: true } },
    },
  });

  for (const assignment of assignments) {
    if (assignment.status === RegistrationStatus.PENDING_SUBJECT_TEACHER) continue;
    const ready = await assignmentCarryForwardReady(assignment.id);
    if (!ready) return true;
  }
  return false;
}

export async function assertWorkspaceCarryForwardReadyForBilling(workspaceId: string) {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      registrationWindowId: true,
      candidateId: true,
      registrationWindow: {
        select: { examBoard: { select: { code: true, name: true } } },
      },
    },
  });
  if (!workspace?.candidateId) return;

  const { isCieExamBoard } = await import("@/lib/exam-boards/branch");
  if (
    !isCieExamBoard(
      workspace.registrationWindow.examBoard.code,
      workspace.registrationWindow.examBoard.name,
    )
  ) {
    return;
  }

  const assignments = await prisma.cieEntryAssignment.findMany({
    where: {
      registrationWindowId: workspace.registrationWindowId,
      candidateId: workspace.candidateId,
      status: { in: [RegistrationStatus.ACTIVE, RegistrationStatus.LOCKED] },
    },
  });
  for (const assignment of assignments) {
    const ready = await assignmentCarryForwardReady(assignment.id);
    if (!ready) {
      throw new RegistrationError(
        "CIE carry-forward records must be verified by the Exams Office before fee statements can be generated.",
        400,
      );
    }
  }
}

export async function assertStudentCanEditCarryForward(registrationWindowId: string) {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: registrationWindowId },
  });
  if (!window) throw new RegistrationError("Registration window not found", 404);
  if (!canStudentEditRegistrationList(window, [])) {
    throw new RegistrationError(
      "Student registration has closed — carry-forward information cannot be changed.",
      400,
    );
  }
}

export async function listPendingCarryForwardReviews(registrationWindowId?: string) {
  return prisma.cieStudentCarryForwardRecord.findMany({
    where: {
      verificationStatus: {
        in: [
          CieCarryForwardVerificationStatus.PENDING,
          CieCarryForwardVerificationStatus.NEEDS_CORRECTION,
        ],
      },
      cieEntryAssignment: {
        status: {
          in: [RegistrationStatus.ACTIVE, RegistrationStatus.LOCKED],
        },
        ...(registrationWindowId ? { registrationWindowId } : {}),
      },
    },
    include: {
      cieEntryAssignment: {
        include: {
          candidate: {
            select: {
              id: true,
              englishName: true,
              studentNumber: true,
              grade: true,
              className: true,
            },
          },
          subject: { select: { code: true, name: true } },
          registrationWindow: { select: { id: true, title: true, examSeriesId: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function reviewCarryForwardRecord(params: {
  recordId: string;
  actorUserId: string;
  actorRole: string;
  approve: boolean;
  remarks?: string | null;
}) {
  if (params.actorRole !== "ADMIN" && params.actorRole !== "EXAM_OFFICER") {
    throw new RegistrationError("Only the Exams Office can review carry-forward records.", 403);
  }

  const record = await prisma.cieStudentCarryForwardRecord.findUnique({
    where: { id: params.recordId },
    include: {
      cieEntryAssignment: true,
    },
  });
  if (!record) throw new RegistrationError("Carry-forward record not found", 404);

  const now = new Date();
  const updated = await prisma.cieStudentCarryForwardRecord.update({
    where: { id: record.id },
    data: {
      verificationStatus: params.approve
        ? CieCarryForwardVerificationStatus.VERIFIED
        : CieCarryForwardVerificationStatus.REJECTED,
      verifiedByUserId: params.actorUserId,
      verifiedAt: now,
      verificationRemarks: params.remarks?.trim() || null,
    },
  });

  await createRegistrationAuditLog({
    registrationWorkspaceId: record.cieEntryAssignment.registrationWorkspaceId,
    registrationWindowId: record.cieEntryAssignment.registrationWindowId,
    candidateId: record.cieEntryAssignment.candidateId,
    studentId: record.cieEntryAssignment.studentId,
    examSessionId: null,
    action: params.approve
      ? RegistrationAuditAction.CIE_CARRY_FORWARD_VERIFIED
      : RegistrationAuditAction.CIE_CARRY_FORWARD_REJECTED,
    performedById: params.actorUserId,
    performedByRole: params.actorRole,
    afterValue: updated,
    note: params.remarks?.trim() || "CIE carry-forward review",
  });

  if (params.approve) {
    const { ensureExpiredWindowsLocked } = await import("@/lib/registrations/lock");
    await ensureExpiredWindowsLocked();
  }

  return updated;
}

export function carryForwardCodesFromOption(option: {
  carryForwardComponentCodes?: unknown;
}): string[] {
  return parseComponentCodeList(option.carryForwardComponentCodes);
}
