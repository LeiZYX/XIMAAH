import { RegistrationAuditAction, RegistrationStatus } from "@/generated/prisma/enums";
import type { UserRole } from "@/generated/prisma/enums";
import {
  assertCieWindow,
  attachCieOptionQualifications,
  filterCieOptionsForStudents,
  listCieOptionsForSeries,
  listCieOptionsForSyllabus,
  resolveSubjectForSyllabus,
  toSittingOptionDefs,
  type CieSyllabusOptionRecord,
} from "@/lib/cie/catalog";
import {
  matchOptionForComponents,
  normalizeComponentCode,
  parseJsonStringArray,
} from "@/lib/cie/option-match";
import { optionRequiresCarryForward, sittingComponentCodes } from "@/lib/cie/component-kind";
import { optionVisibleToStudents } from "@/lib/cie/entry-classification";
import {
  assertStudentCanEditCarryForward,
  resolveCarryForwardRecordsForSave,
  type CarryForwardInputRecord,
} from "@/lib/cie/carry-forward";
import { syncCandidateFromStudentUser } from "@/lib/candidates/service";
import { prisma } from "@/lib/prisma";
import {
  createRegistrationAuditLog,
  registrationAuditSnapshot,
} from "@/lib/registrations/audit";
import { RegistrationError } from "@/lib/registrations/errors";
import { registrationInclude } from "@/lib/registrations/include";
import { flagsForRegistrationType } from "@/lib/registrations/metadata";
import {
  resolveEntryTypeForRegistration,
  type RegistrationFeeStageRecord,
} from "@/lib/registrations/fee-stages";
import { ensureExpiredWindowsLocked } from "@/lib/registrations/lock";
import { canStudentEditRegistrationList, canStudentRegisterInWindow } from "@/lib/registrations/window";
import { ensureRegistrationWorkspaceForCandidate } from "@/lib/registrations/workspace";
import { assertStudentCanRegister } from "@/lib/students/archive";
import { candidateRegistrationSnapshots } from "@/lib/candidates/service";
import { windowIncludesSeries } from "@/lib/registrations/included-series";

type SessionForCie = {
  id: string;
  examSeriesId: string;
  paper: {
    id: string;
    code: string;
    subjectId: string;
    subject: {
      id: string;
      code: string;
      name: string;
      qualification: { examBoardId: string };
    };
  };
};

function paperComponentCode(paperCode: string): string {
  return normalizeComponentCode(paperCode);
}

async function loadWindowSessionsForSubject(params: {
  registrationWindowId: string;
  examBoardId: string;
  subjectId: string;
  includedSeriesIds: string[];
  primarySeriesId: string;
}) {
  const seriesIds = [...new Set([params.primarySeriesId, ...params.includedSeriesIds])];
  const sessions = await prisma.examSession.findMany({
    where: {
      examSeriesId: { in: seriesIds },
      paper: { subjectId: params.subjectId },
    },
    include: {
      paper: {
        include: {
          subject: { include: { qualification: true } },
        },
      },
    },
  });

  return sessions.filter((session) =>
    windowIncludesSeries(
      {
        examBoardId: params.examBoardId,
        examSeriesId: params.primarySeriesId,
        includedSeries: params.includedSeriesIds.map((examSeriesId) => ({
          examSeriesId,
          examSeries: { examBoardId: params.examBoardId },
        })),
      },
      session.examSeriesId,
      params.examBoardId,
    ),
  ) as SessionForCie[];
}

function findSessionsForOption(
  sessions: SessionForCie[],
  option: CieSyllabusOptionRecord,
): SessionForCie[] {
  const needed = new Set(sittingComponentCodes(option));
  const matched: SessionForCie[] = [];
  const found = new Set<string>();

  for (const session of sessions) {
    const code = paperComponentCode(session.paper.code);
    if (needed.has(code) && !found.has(code)) {
      matched.push(session);
      found.add(code);
    }
  }

  if (found.size !== needed.size) {
    const missing = [...needed].filter((c) => !found.has(c));
    throw new RegistrationError(
      `No exam sessions in this window for examination components: ${missing.join(", ")}. Add Exam Sessions for these papers in the applicable series, or mark them as carry-forward or other assessment on the CIE option if they do not need a sitting.`,
      400,
    );
  }

  return matched;
}

async function assertNoDisallowedConflict(params: {
  candidateId: string;
  registrationWindowId: string;
  option: CieSyllabusOptionRecord;
}) {
  if (params.option.disallowedSyllabusCodes.length === 0) return;

  const existing = await prisma.cieEntryAssignment.findMany({
    where: {
      candidateId: params.candidateId,
      registrationWindowId: params.registrationWindowId,
      status: { in: [RegistrationStatus.ACTIVE, RegistrationStatus.PENDING_SUBJECT_TEACHER, RegistrationStatus.LOCKED] },
    },
    select: { syllabusCode: true },
  });

  const taken = new Set(existing.map((row) => row.syllabusCode.toUpperCase()));
  for (const code of params.option.disallowedSyllabusCodes) {
    if (taken.has(code)) {
      throw new RegistrationError(
        `Cannot register ${params.option.syllabusCode} while ${code} is already registered. Withdraw ${code} first.`,
        400,
      );
    }
  }

  // Reverse: if another syllabus disallows this one
  const others = await prisma.cieSyllabusOption.findMany({
    where: {
      examSeriesId: params.option.examSeriesId,
      syllabusCode: { in: [...taken] },
      active: true,
    },
  });
  for (const other of others) {
    const blocked = parseJsonStringArray(other.disallowedSyllabusCodes).map((c) =>
      c.trim().toUpperCase(),
    );
    if (blocked.includes(params.option.syllabusCode)) {
      throw new RegistrationError(
        `Cannot register ${params.option.syllabusCode} while ${other.syllabusCode} is already registered.`,
        400,
      );
    }
  }
}

export async function previewCieOptionMatch(params: {
  registrationWindowId: string;
  subjectId: string;
  examSessionIds: string[];
}) {
  const window = await assertCieWindow(params.registrationWindowId);
  const subject = await prisma.subject.findUnique({
    where: { id: params.subjectId },
    select: { id: true, code: true, name: true },
  });
  if (!subject) throw new RegistrationError("Subject not found", 404);

  const options = await listCieOptionsForSyllabus({
    examSeriesId: window.examSeriesId,
    syllabusCode: subject.code,
  });
  if (options.length === 0) {
    throw new RegistrationError(
      `No CIE options configured for syllabus ${subject.code} in this series`,
      400,
    );
  }

  const sessions = await prisma.examSession.findMany({
    where: { id: { in: params.examSessionIds } },
    include: { paper: { select: { code: true, subjectId: true } } },
  });
  if (sessions.some((s) => s.paper.subjectId !== params.subjectId)) {
    throw new RegistrationError("All sessions must belong to the same subject", 400);
  }

  const components = sessions.map((s) => paperComponentCode(s.paper.code));
  const match = matchOptionForComponents(toSittingOptionDefs(options), components);
  return { subject, options, match, components };
}

export async function registerCieOptionForStudent(params: {
  studentId: string;
  registrationWindowId: string;
  subjectId?: string;
  syllabusCode?: string;
  optionCode: string;
  /** Record-only cash-in flag; does not create billing. */
  cashInRequested?: boolean;
  carryForwardRecords?: CarryForwardInputRecord[];
  /** When true and window requires confirmation, skip pending (teacher/EO self-confirm). */
  autoConfirm?: boolean;
  performedByRole?: UserRole;
  performedById?: string;
  /** Staff assisted: allow when student self-registration is closed but staff window still open. */
  asStaff?: boolean;
}) {
  await ensureExpiredWindowsLocked();
  if (!params.asStaff) {
    await assertStudentCanRegister(params.studentId);
  }
  const now = new Date();

  const window = await assertCieWindow(params.registrationWindowId);
  if (params.asStaff) {
    const { isRegistrationWindowOpenForStaff } = await import("@/lib/registrations/window");
    if (!isRegistrationWindowOpenForStaff(window, now)) {
      throw new RegistrationError("Registration window is not open for staff registration", 400);
    }
  } else if (
    !canStudentRegisterInWindow(
      {
        ...window,
        studentSelfRegistrationEnabled: window.studentSelfRegistrationEnabled ?? true,
      },
      [],
      now,
    )
  ) {
    throw new RegistrationError("Student registration is not open for this window", 400);
  }

  const student = await prisma.user.findUnique({
    where: { id: params.studentId },
    include: { studentProfile: true },
  });
  if (!student?.studentProfile || student.role !== "STUDENT") {
    throw new RegistrationError("Student account required", 403);
  }

  const candidate = await syncCandidateFromStudentUser(params.studentId);
  if (!candidate) {
    throw new RegistrationError("Could not resolve candidate profile", 400);
  }

  const syllabusCode = (
    params.syllabusCode ??
    (
      await prisma.subject.findUnique({
        where: { id: params.subjectId ?? "" },
        select: { code: true },
      })
    )?.code
  )
    ?.trim()
    .toUpperCase();
  if (!syllabusCode) {
    throw new RegistrationError("Subject or syllabus code is required", 400);
  }

  const options = await listCieOptionsForSyllabus({
    examSeriesId: window.examSeriesId,
    syllabusCode,
  });
  const option = options.find(
    (row) => row.optionCode === params.optionCode.trim().toUpperCase(),
  );
  if (!option) {
    throw new RegistrationError(
      `Option ${params.optionCode} is not available for syllabus ${syllabusCode}`,
      400,
    );
  }
  if (!params.asStaff && !optionVisibleToStudents(option)) {
    throw new RegistrationError(
      "The Exams Office must confirm this option before students can register it.",
      400,
    );
  }
  if (option.examSeriesId !== window.examSeriesId) {
    throw new RegistrationError("This option is not part of the current exam series.", 400);
  }
  if (!option.active) {
    throw new RegistrationError("This option is not open in the current registration window.", 400);
  }
  if (
    !params.asStaff &&
    (option.components ?? []).some((component) => !component.title?.trim() || component.kind === "UNKNOWN")
  ) {
    throw new RegistrationError(
      "This option needs Exams Office confirmation before it can be registered.",
      400,
    );
  }
  if (!params.asStaff && optionRequiresCarryForward(option)) {
    await assertStudentCanEditCarryForward(window.id);
  }

  const subject =
    (await resolveSubjectForSyllabus({
      examBoardId: window.examBoardId,
      syllabusCode,
      preferredSubjectId: params.subjectId ?? option.subjectId,
    })) ??
    (params.subjectId
      ? await prisma.subject.findUnique({
          where: { id: params.subjectId },
          include: { papers: { select: { id: true, code: true } } },
        })
      : null);

  if (!subject) {
    throw new RegistrationError(
      `No Hub subject found for syllabus ${syllabusCode}. Map the option to a subject or create the subject.`,
      400,
    );
  }

  await assertNoDisallowedConflict({
    candidateId: candidate.id,
    registrationWindowId: window.id,
    option,
  });

  const sittingCodes = sittingComponentCodes(option);
  const sessions =
    sittingCodes.length === 0
      ? []
      : findSessionsForOption(
          await loadWindowSessionsForSubject({
            registrationWindowId: window.id,
            examBoardId: window.examBoardId,
            subjectId: subject.id,
            includedSeriesIds: window.includedSeries.map((row) => row.examSeriesId),
            primarySeriesId: window.examSeriesId,
          }),
          option,
        );

  const resolvedCarryForward = await resolveCarryForwardRecordsForSave({
    candidateId: candidate.id,
    examBoardId: window.examBoardId,
    option,
    records: params.carryForwardRecords,
  });

  const feeStages = await prisma.registrationFeeStage.findMany({
    where: { registrationWindowId: window.id },
  });
  const entry = resolveEntryTypeForRegistration({
    feeStages: feeStages as RegistrationFeeStageRecord[],
    now,
  });

  const requireConfirm =
    window.requireSubjectTeacherConfirmation && !params.autoConfirm;
  const status = requireConfirm
    ? RegistrationStatus.PENDING_SUBJECT_TEACHER
    : RegistrationStatus.ACTIVE;
  const actorId = params.performedById ?? params.studentId;
  const actorRole = params.performedByRole ?? "STUDENT";
  const registrationSource =
    params.asStaff && params.performedByRole === "ADMIN"
      ? ("ADMIN_ASSISTED" as const)
      : params.asStaff
        ? ("EO_ASSISTED" as const)
        : ("STUDENT_SUBMITTED" as const);

  const snapshots = candidateRegistrationSnapshots({
    englishName: student.name,
    studentNumber: student.studentProfile.studentNo,
    grade: student.studentProfile.currentGrade,
    className: student.studentProfile.currentClassName,
    email: student.studentProfile.email ?? student.email,
    phone: student.studentProfile.phone ?? student.phone,
    assessmentHubCandidateNumber: candidate.assessmentHubCandidateNumber,
    candidateType: candidate.candidateType,
  });

  return prisma.$transaction(async (tx) => {
    const workspace = await ensureRegistrationWorkspaceForCandidate(
      candidate.id,
      window.id,
      params.studentId,
      "INTERNAL_NORMAL",
      tx,
    );

    // Replace any existing assignment + papers for this syllabus
    const existingAssignment = await tx.cieEntryAssignment.findUnique({
      where: {
        candidateId_registrationWindowId_syllabusCode: {
          candidateId: candidate.id,
          registrationWindowId: window.id,
          syllabusCode,
        },
      },
    });

    if (existingAssignment) {
      await tx.studentExamRegistration.updateMany({
        where: {
          candidateId: candidate.id,
          registrationWindowId: window.id,
          subjectId: subject.id,
          status: {
            in: [
              RegistrationStatus.ACTIVE,
              RegistrationStatus.PENDING_SUBJECT_TEACHER,
            ],
          },
        },
        data: {
          status: RegistrationStatus.CANCELLED,
          cancelledAt: now,
        },
      });
      await tx.cieEntryAssignment.delete({ where: { id: existingAssignment.id } });
    }

    const createdRegs = [];
    for (const session of sessions) {
      const existing = await tx.studentExamRegistration.findUnique({
        where: {
          studentId_examSessionId: {
            studentId: params.studentId,
            examSessionId: session.id,
          },
        },
      });

      const data = {
        candidateId: candidate.id,
        studentId: params.studentId,
        examSessionId: session.id,
        registrationWindowId: window.id,
        registrationWorkspaceId: workspace.id,
        examBoardId: window.examBoardId,
        examSeriesId: session.examSeriesId,
        subjectId: subject.id,
        paperId: session.paper.id,
        ...snapshots,
        status,
        lockedAt: null,
        cancelledAt: null,
        registrationSource,
        visibility: "STUDENT_AND_TEACHER" as const,
        billingScope: "NORMAL_BILLING" as const,
        registrationType: "INTERNAL_NORMAL" as const,
        ...flagsForRegistrationType("INTERNAL_NORMAL"),
        entryType: entry.entryType,
        feeStageId: entry.feeStageId,
        entryTypeOverridden: entry.entryTypeOverridden,
        ...(params.asStaff
          ? { addedByUserId: actorId, addedByRole: actorRole, addedAt: now }
          : {}),
      };

      const row = existing
        ? await tx.studentExamRegistration.update({
            where: { id: existing.id },
            data,
            include: registrationInclude,
          })
        : await tx.studentExamRegistration.create({
            data,
            include: registrationInclude,
          });

      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspace.id,
          candidateId: candidate.id,
          studentId: params.studentId,
          registrationId: row.id,
          examSessionId: session.id,
          action: params.asStaff
            ? RegistrationAuditAction.EO_ASSISTED_REGISTRATION_CREATED
            : RegistrationAuditAction.STUDENT_ADD,
          performedById: actorId,
          performedByRole: actorRole,
          registrationSource,
          registrationType: "INTERNAL_NORMAL",
          visibility: "STUDENT_AND_TEACHER",
          billingScope: "NORMAL_BILLING",
          assessmentHubCandidateNumberSnapshot: candidate.assessmentHubCandidateNumber,
          candidateTypeSnapshot: candidate.candidateType,
          afterValue: registrationAuditSnapshot(row),
          note: `CIE option ${syllabusCode}/${option.optionCode}`,
        },
        tx,
      );
      createdRegs.push(row);
    }

    const assignment = await tx.cieEntryAssignment.create({
      data: {
        registrationWindowId: window.id,
        registrationWorkspaceId: workspace.id,
        candidateId: candidate.id,
        studentId: params.studentId,
        subjectId: subject.id,
        syllabusCode,
        optionCode: option.optionCode,
        cashInRequested: false,
        entryType: entry.entryType,
        feeStageId: entry.feeStageId,
        status,
        confirmedByUserId: requireConfirm ? null : actorId,
        confirmedAt: requireConfirm ? null : now,
      },
    });

    if (resolvedCarryForward.length > 0) {
      await tx.cieStudentCarryForwardRecord.createMany({
        data: resolvedCarryForward.map((row) => ({
          cieEntryAssignmentId: assignment.id,
          previousCentreNumber: row.previousCentreNumber,
          previousCandidateNumber: row.previousCandidateNumber,
          sourceType: row.sourceType,
          verificationStatus: "PENDING",
        })),
      });
      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspace.id,
          registrationWindowId: window.id,
          candidateId: candidate.id,
          studentId: params.studentId,
          examSessionId: null,
          action: existingAssignment
            ? RegistrationAuditAction.CIE_CARRY_FORWARD_UPDATED
            : RegistrationAuditAction.CIE_CARRY_FORWARD_SUBMITTED,
          performedById: actorId,
          performedByRole: actorRole,
          afterValue: resolvedCarryForward,
          note: `CIE carry-forward ${syllabusCode}/${option.optionCode}`,
        },
        tx,
      );
    }

    return { assignment, registrations: createdRegs, pendingConfirmation: requireConfirm };
  });
}

export async function registerCieComposeForStudent(params: {
  studentId: string;
  registrationWindowId: string;
  subjectId: string;
  examSessionIds: string[];
  autoConfirm?: boolean;
  asStaff?: boolean;
  performedById?: string;
  performedByRole?: UserRole;
}) {
  const preview = await previewCieOptionMatch({
    registrationWindowId: params.registrationWindowId,
    subjectId: params.subjectId,
    examSessionIds: params.examSessionIds,
  });
  if (preview.match.status !== "exact") {
    const detail =
      preview.match.status === "partial"
        ? `Missing components: ${preview.match.missing.join(", ")}`
        : preview.match.status === "extra"
          ? `Extra components: ${preview.match.extra.join(", ")}`
          : "Combination does not match a valid option";
    throw new RegistrationError(
      `${detail}. Adjust papers or pick an option directly.`,
      400,
    );
  }

  const matchedOptionCode = preview.match.option.optionCode;
  const matched = preview.options.find((row) => row.optionCode === matchedOptionCode);
  if (matched && optionRequiresCarryForward(matched)) {
    throw new RegistrationError(
      "This option uses carry forward. Register by syllabus option and enter centre and candidate numbers.",
      400,
    );
  }

  return registerCieOptionForStudent({
    studentId: params.studentId,
    registrationWindowId: params.registrationWindowId,
    subjectId: params.subjectId,
    optionCode: matchedOptionCode,
    autoConfirm: params.autoConfirm,
    asStaff: params.asStaff,
    performedById: params.performedById,
    performedByRole: params.performedByRole,
  });
}

export async function registerCieOptionForCandidate(params: {
  candidateId: string;
  registrationWindowId: string;
  subjectId?: string;
  syllabusCode?: string;
  optionCode: string;
  actorUserId: string;
  actorRole: UserRole;
  examSessionIds?: string[];
  cashInRequested?: boolean;
  carryForwardRecords?: CarryForwardInputRecord[];
}) {
  const candidate = await prisma.candidate.findUnique({
    where: { id: params.candidateId },
    select: { id: true, userId: true },
  });
  if (!candidate?.userId) {
    throw new RegistrationError(
      "CIE option registration currently requires an internal candidate linked to a student account",
      400,
    );
  }

  let autoConfirm = params.actorRole === "ADMIN" || params.actorRole === "EXAM_OFFICER";
  if (params.actorRole === "SUBJECT_TEACHER" && params.subjectId) {
    const assignment = await prisma.teacherAssignment.findFirst({
      where: { teacherId: params.actorUserId, subjectId: params.subjectId },
    });
    autoConfirm = Boolean(assignment);
  }

  if (params.examSessionIds?.length) {
    if (!params.subjectId) {
      throw new RegistrationError("subjectId is required for compose registration", 400);
    }
    return registerCieComposeForStudent({
      studentId: candidate.userId,
      registrationWindowId: params.registrationWindowId,
      subjectId: params.subjectId,
      examSessionIds: params.examSessionIds,
      autoConfirm,
      asStaff: true,
      performedById: params.actorUserId,
      performedByRole: params.actorRole,
    });
  }

  return registerCieOptionForStudent({
    studentId: candidate.userId,
    registrationWindowId: params.registrationWindowId,
    subjectId: params.subjectId,
    syllabusCode: params.syllabusCode,
    optionCode: params.optionCode,
    cashInRequested: false,
    carryForwardRecords: params.carryForwardRecords,
    autoConfirm,
    asStaff: true,
    performedById: params.actorUserId,
    performedByRole: params.actorRole,
  });
}

export async function withdrawCieSyllabusForCandidate(params: {
  candidateId: string;
  registrationWindowId: string;
  syllabusCode: string;
  asStaff?: boolean;
}) {
  const candidate = await prisma.candidate.findUnique({
    where: { id: params.candidateId },
    select: { id: true, userId: true },
  });
  if (!candidate?.userId) {
    throw new RegistrationError("Candidate has no linked student account", 400);
  }
  if (params.asStaff) {
    await ensureExpiredWindowsLocked();
    const window = await assertCieWindow(params.registrationWindowId);
    const { isRegistrationWindowOpenForStaff } = await import("@/lib/registrations/window");
    if (!isRegistrationWindowOpenForStaff(window, new Date())) {
      throw new RegistrationError("Registration window is not open for staff changes", 400);
    }
    // reuse student withdraw after bypassing student edit check by temporarily calling transaction path
    const syllabusCode = params.syllabusCode.trim().toUpperCase();
    const assignment = await prisma.cieEntryAssignment.findUnique({
      where: {
        candidateId_registrationWindowId_syllabusCode: {
          candidateId: candidate.id,
          registrationWindowId: window.id,
          syllabusCode,
        },
      },
    });
    if (!assignment) throw new RegistrationError("CIE assignment not found", 404);
    if (assignment.status === RegistrationStatus.LOCKED) {
      throw new RegistrationError("Locked CIE entries cannot be withdrawn here", 400);
    }
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      await tx.studentExamRegistration.updateMany({
        where: {
          candidateId: candidate.id,
          registrationWindowId: window.id,
          subjectId: assignment.subjectId,
          status: {
            in: [RegistrationStatus.ACTIVE, RegistrationStatus.PENDING_SUBJECT_TEACHER],
          },
        },
        data: { status: RegistrationStatus.CANCELLED, cancelledAt: now },
      });
      await tx.cieEntryAssignment.delete({ where: { id: assignment.id } });
      return { ok: true as const, syllabusCode };
    });
  }
  return withdrawCieSyllabusForStudent({
    studentId: candidate.userId,
    registrationWindowId: params.registrationWindowId,
    syllabusCode: params.syllabusCode,
  });
}

export async function withdrawCieSyllabusForStudent(params: {
  studentId: string;
  registrationWindowId: string;
  syllabusCode: string;
}) {
  await ensureExpiredWindowsLocked();
  const window = await assertCieWindow(params.registrationWindowId);
  if (!canStudentEditRegistrationList(window, [])) {
    throw new RegistrationError(
      "Student registration has closed — contact your subject teacher or the Exams Office.",
      400,
    );
  }

  const candidate = await syncCandidateFromStudentUser(params.studentId);
  if (!candidate) throw new RegistrationError("Could not resolve candidate profile", 400);

  const syllabusCode = params.syllabusCode.trim().toUpperCase();
  const assignment = await prisma.cieEntryAssignment.findUnique({
    where: {
      candidateId_registrationWindowId_syllabusCode: {
        candidateId: candidate.id,
        registrationWindowId: window.id,
        syllabusCode,
      },
    },
  });
  if (!assignment) {
    throw new RegistrationError("CIE assignment not found", 404);
  }
  if (assignment.status === RegistrationStatus.LOCKED) {
    throw new RegistrationError("Locked CIE entries cannot be withdrawn here", 400);
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.studentExamRegistration.updateMany({
      where: {
        candidateId: candidate.id,
        registrationWindowId: window.id,
        subjectId: assignment.subjectId,
        status: {
          in: [RegistrationStatus.ACTIVE, RegistrationStatus.PENDING_SUBJECT_TEACHER],
        },
      },
      data: { status: RegistrationStatus.CANCELLED, cancelledAt: now },
    });
    await tx.cieEntryAssignment.delete({ where: { id: assignment.id } });
    return { ok: true as const, syllabusCode };
  });
}

export async function listCieOptionsForWindow(
  registrationWindowId: string,
  forStudents = false,
) {
  const window = await assertCieWindow(registrationWindowId);
  const options = await listCieOptionsForSeries(window.examSeriesId, true);
  const visible = forStudents ? filterCieOptionsForStudents(options) : options;
  return attachCieOptionQualifications(window.examBoardId, visible);
}

export async function cancelPendingCieOnStudentLock(windowId: string) {
  const now = new Date();
  const pending = await prisma.cieEntryAssignment.findMany({
    where: {
      registrationWindowId: windowId,
      status: RegistrationStatus.PENDING_SUBJECT_TEACHER,
    },
  });
  if (pending.length === 0) return 0;

  await prisma.$transaction(async (tx) => {
    for (const assignment of pending) {
      await tx.studentExamRegistration.updateMany({
        where: {
          candidateId: assignment.candidateId,
          registrationWindowId: windowId,
          subjectId: assignment.subjectId,
          status: RegistrationStatus.PENDING_SUBJECT_TEACHER,
        },
        data: { status: RegistrationStatus.CANCELLED, cancelledAt: now },
      });
      await tx.cieEntryAssignment.delete({ where: { id: assignment.id } });
    }
  });

  return pending.length;
}
