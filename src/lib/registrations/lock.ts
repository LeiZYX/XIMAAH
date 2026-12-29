import type { RegistrationWindowStatus } from "@/generated/prisma/enums";
import { RegistrationAuditAction, RegistrationStatus } from "@/generated/prisma/enums";
import type { RegistrationType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  createRegistrationAuditLog,
  registrationAuditSnapshot,
} from "@/lib/registrations/audit";
import {
  canStudentEditRegistrationList,
  isRegistrationWindowOpenForStaff,
  isStudentRegistrationPeriodClosed,
} from "@/lib/registrations/window";
import { hasWorkspaceSchema } from "@/lib/registrations/schema-capabilities";
import { RegistrationError } from "@/lib/registrations/errors";
import { ensureRegistrationWorkspaceForCandidate } from "@/lib/registrations/workspace";
import { generateConfirmationNumber } from "@/lib/registrations/numbering";
import { queueRegistrationLockedNotifications } from "@/lib/notifications/registration-locked";

async function resolveLockPerformer(windowId: string): Promise<string> {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: windowId },
    select: { createdById: true },
  });
  if (window?.createdById) return window.createdById;

  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  if (admin) return admin.id;

  throw new RegistrationError("Cannot resolve audit performer for lock operation", 500);
}

export async function lockRegistrationsForWindow(
  windowId: string,
  performedById?: string,
  note = "Registration window closed",
  auditAction: RegistrationAuditAction = RegistrationAuditAction.SYSTEM_LOCK,
) {
  const performerId = performedById ?? (await resolveLockPerformer(windowId));
  const actives = await prisma.studentExamRegistration.findMany({
    where: {
      registrationWindowId: windowId,
      status: RegistrationStatus.ACTIVE,
    },
  });

  const { assignmentCarryForwardReady } = await import("@/lib/cie/carry-forward");
  const lockable: typeof actives = [];
  for (const registration of actives) {
    if (!registration.candidateId) {
      lockable.push(registration);
      continue;
    }
    const assignment = await prisma.cieEntryAssignment.findFirst({
      where: {
        candidateId: registration.candidateId,
        registrationWindowId: windowId,
        subjectId: registration.subjectId,
        status: { in: [RegistrationStatus.ACTIVE, RegistrationStatus.LOCKED] },
      },
      select: { id: true },
    });
    if (!assignment) {
      lockable.push(registration);
      continue;
    }
    if (await assignmentCarryForwardReady(assignment.id)) {
      lockable.push(registration);
    }
  }

  const now = new Date();
  if (lockable.length === 0) {
    await lockReadyCieAssignmentsForWindow(windowId, now);
    return 0;
  }
  const lockedStudentUserIds = new Set<string>();
  const lockedCandidateIds = new Set<string>();

  for (const registration of lockable) {
    if (registration.studentId) lockedStudentUserIds.add(registration.studentId);
    if (registration.candidateId) lockedCandidateIds.add(registration.candidateId);

    await prisma.$transaction(async (tx) => {
      const workspaceReady = await hasWorkspaceSchema();
      let workspaceId: string | null = null;

      if (workspaceReady) {
        const registrationType: RegistrationType = registration.registrationType ?? "INTERNAL_NORMAL";
        if (!registration.candidateId) {
          throw new RegistrationError("Registration missing candidate", 500);
        }

        const workspace = await ensureRegistrationWorkspaceForCandidate(
          registration.candidateId,
          windowId,
          registration.studentId,
          registrationType,
          tx,
        );
        const confirmationNumber =
          workspace.confirmationNumber ??
          (await generateConfirmationNumber(registrationType, now.getFullYear(), tx));
        await tx.registrationWorkspace.update({
          where: { id: workspace.id },
          data: { lockedAt: now, confirmationNumber },
        });
        workspaceId = workspace.id;
      }

      const updated = await tx.studentExamRegistration.update({
        where: { id: registration.id },
        data: {
          status: RegistrationStatus.LOCKED,
          lockedAt: now,
          ...(workspaceId ? { registrationWorkspaceId: workspaceId } : {}),
        },
      });

      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspaceId,
          registrationWindowId: windowId,
          candidateId: registration.candidateId,
          studentId: registration.studentId,
          registrationId: registration.id,
          examSessionId: registration.examSessionId,
          action: workspaceReady ? auditAction : RegistrationAuditAction.LOCK,
          performedById: performerId,
          performedByRole: workspaceReady ? "ADMIN" : undefined,
          assessmentHubCandidateNumberSnapshot:
            registration.assessmentHubCandidateNumberSnapshot,
          candidateTypeSnapshot: registration.candidateTypeSnapshot,
          beforeValue: registrationAuditSnapshot(registration),
          afterValue: registrationAuditSnapshot(updated),
          note,
        },
        tx,
      );
    });
  }

  if (lockable.length > 0) {
    queueRegistrationLockedNotifications(windowId, {
      studentUserIds: [...lockedStudentUserIds],
      candidateIds: [...lockedCandidateIds],
    });
  }

  await lockReadyCieAssignmentsForWindow(windowId, now);

  return lockable.length;
}

async function lockReadyCieAssignmentsForWindow(windowId: string, now: Date) {
  const { assignmentCarryForwardReady } = await import("@/lib/cie/carry-forward");
  const assignments = await prisma.cieEntryAssignment.findMany({
    where: {
      registrationWindowId: windowId,
      status: RegistrationStatus.ACTIVE,
    },
    select: {
      id: true,
      candidateId: true,
      subjectId: true,
      registrationWorkspaceId: true,
      studentId: true,
    },
  });

  for (const assignment of assignments) {
    if (!(await assignmentCarryForwardReady(assignment.id))) continue;

    const unlockedPapers = await prisma.studentExamRegistration.count({
      where: {
        candidateId: assignment.candidateId,
        registrationWindowId: windowId,
        subjectId: assignment.subjectId,
        status: RegistrationStatus.ACTIVE,
      },
    });
    if (unlockedPapers > 0) continue;

    let workspaceId = assignment.registrationWorkspaceId;
    if (!workspaceId && assignment.candidateId) {
      const workspace = await prisma.registrationWorkspace.findFirst({
        where: {
          candidateId: assignment.candidateId,
          registrationWindowId: windowId,
          registrationType: "INTERNAL_NORMAL",
        },
        select: { id: true, lockedAt: true, confirmationNumber: true },
      });
      if (workspace) {
        workspaceId = workspace.id;
        if (!workspace.lockedAt) {
          const confirmationNumber =
            workspace.confirmationNumber ??
            (await generateConfirmationNumber("INTERNAL_NORMAL", now.getFullYear()));
          await prisma.registrationWorkspace.update({
            where: { id: workspace.id },
            data: { lockedAt: now, confirmationNumber },
          });
        }
      }
    }

    await prisma.cieEntryAssignment.update({
      where: { id: assignment.id },
      data: {
        status: RegistrationStatus.LOCKED,
        lockedAt: now,
        ...(workspaceId ? { registrationWorkspaceId: workspaceId } : {}),
      },
    });
  }
}

/** Lock student lists once student self-registration closes. */
export async function ensurePostStudentRegistrationCloseLocks(now = new Date()) {
  const windows = await prisma.registrationWindow.findMany({
    where: { status: "OPEN" },
  });

  let lockedCount = 0;
  for (const window of windows) {
    if (!isStudentRegistrationPeriodClosed(window, now)) continue;
    if (now <= window.studentRegistrationCloseAt) continue;
    const { cancelPendingCieOnStudentLock } = await import("@/lib/cie/registration");
    await cancelPendingCieOnStudentLock(window.id);
    lockedCount += await lockRegistrationsForWindow(
      window.id,
      undefined,
      "Student registration closed — student registration list locked",
      RegistrationAuditAction.STUDENT_REGISTRATION_CLOSED,
    );
  }
  return lockedCount;
}

/** @deprecated Use ensurePostStudentRegistrationCloseLocks */
export const ensurePostNormalEntryLocks = ensurePostStudentRegistrationCloseLocks;

export async function ensureExpiredWindowsLocked() {
  const now = new Date();

  let lockedCount = await ensurePostStudentRegistrationCloseLocks(now);

  const windows = await prisma.registrationWindow.findMany({
    where: {
      OR: [{ status: "CLOSED" }, { status: "OPEN", registrationCloseAt: { lt: now } }],
    },
  });

  for (const window of windows) {
    if (window.status === "OPEN" && window.registrationCloseAt < now) {
      await prisma.registrationWindow.update({
        where: { id: window.id },
        data: { status: "CLOSED" },
      });

      await createRegistrationAuditLog({
        registrationWindowId: window.id,
        performedById: window.createdById ?? (await resolveLockPerformer(window.id)),
        performedByRole: "ADMIN",
        action: RegistrationAuditAction.REGISTRATION_WINDOW_CLOSED,
        examSessionId: null,
        note: "Registration window reached registration close time",
      });
    }

    lockedCount += await lockRegistrationsForWindow(
      window.id,
      undefined,
      "Registration window closed",
      RegistrationAuditAction.REGISTRATION_WINDOW_CLOSED,
    );
  }

  return lockedCount;
}

export function isStudentEditableRegistration(
  registration: { status: string },
  window: {
    status: RegistrationWindowStatus;
    studentRegistrationOpenAt: Date;
    studentRegistrationCloseAt: Date;
    registrationCloseAt: Date;
    studentSelfRegistrationEnabled?: boolean;
  },
  now = new Date(),
): boolean {
  return (
    registration.status === RegistrationStatus.ACTIVE &&
    canStudentEditRegistrationList(window, [], now)
  );
}

export function isStaffRegistrationAllowed(
  window: {
    status: RegistrationWindowStatus;
    studentRegistrationOpenAt: Date;
    studentRegistrationCloseAt: Date;
    registrationCloseAt: Date;
  },
  now = new Date(),
): boolean {
  return isRegistrationWindowOpenForStaff(window, now);
}
