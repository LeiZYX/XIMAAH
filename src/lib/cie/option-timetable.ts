import { prisma } from "@/lib/prisma";
import { examSessionCalendarDateKey } from "@/lib/calendar/session-datetime";
import type { CieOptionComponentMeta, CieSyllabusOptionRecord } from "@/lib/cie/catalog";
import { normalizeComponentCode } from "@/lib/cie/option-match";

export type CieTimetableStatus = "OK" | "MISSING" | "NOT_SITTING";
export type CieSessionAmPm = "AM" | "PM";

export type CieOptionComponentTimetable = CieOptionComponentMeta & {
  date: string | null;
  session: CieSessionAmPm | null;
  timetableStatus: CieTimetableStatus;
};

export type CiePracticalVariant = {
  code: string;
  title: string | null;
  duration: string | null;
  date: string | null;
  session: CieSessionAmPm | null;
  timetableStatus: CieTimetableStatus;
};

export type CieSyllabusPracticalVariants = {
  syllabusCode: string;
  syllabusTitle: string | null;
  variants: CiePracticalVariant[];
};

export type CieTimetableSession = {
  syllabusCode: string;
  subjectId: string;
  componentCode: string;
  date: Date;
  startTime: string | null;
  updatedAt: Date;
};

export function cieSessionAmPm(startTime?: string | null): CieSessionAmPm | null {
  const time = startTime?.trim();
  if (!time) return null;
  const hour = Number.parseInt(time.split(":")[0] ?? "", 10);
  if (Number.isNaN(hour)) return null;
  return hour < 12 ? "AM" : "PM";
}

export function isCiePracticalTestTitle(title?: string | null): boolean {
  return /\bpractical\s+test\b/i.test(title ?? "");
}

function sessionKey(syllabusOrSubject: string, componentCode: string): string {
  return `${syllabusOrSubject.trim().toUpperCase()}:${normalizeComponentCode(componentCode)}`;
}

export function indexCieTimetableSessions(sessions: CieTimetableSession[]) {
  const bySyllabus = new Map<string, CieTimetableSession>();
  const bySubject = new Map<string, CieTimetableSession>();
  const ordered = [...sessions].sort((left, right) => {
    const updated = right.updatedAt.getTime() - left.updatedAt.getTime();
    if (updated !== 0) return updated;
    return right.date.getTime() - left.date.getTime();
  });
  for (const session of ordered) {
    const componentCode = normalizeComponentCode(session.componentCode);
    if (!componentCode) continue;
    const syllabusKey = sessionKey(session.syllabusCode, componentCode);
    const subjectKey = sessionKey(session.subjectId, componentCode);
    if (!bySyllabus.has(syllabusKey)) bySyllabus.set(syllabusKey, session);
    if (!bySubject.has(subjectKey)) bySubject.set(subjectKey, session);
  }
  return { bySyllabus, bySubject };
}

function findSessionForComponent(
  option: Pick<CieSyllabusOptionRecord, "syllabusCode" | "subjectId">,
  componentCode: string,
  index: ReturnType<typeof indexCieTimetableSessions>,
): CieTimetableSession | null {
  if (option.subjectId) {
    const bySubject = index.bySubject.get(sessionKey(option.subjectId, componentCode));
    if (bySubject) return bySubject;
  }
  return index.bySyllabus.get(sessionKey(option.syllabusCode, componentCode)) ?? null;
}

export function enrichCieOptionComponentTimetable(
  option: Pick<CieSyllabusOptionRecord, "syllabusCode" | "subjectId" | "components">,
  index: ReturnType<typeof indexCieTimetableSessions>,
): CieOptionComponentTimetable[] {
  return option.components.map((component) => {
    if (component.kind !== "EXAMINATION") {
      return {
        ...component,
        date: null,
        session: null,
        timetableStatus: "NOT_SITTING",
      };
    }
    const match = findSessionForComponent(option, component.code, index);
    if (!match) {
      return {
        ...component,
        date: null,
        session: null,
        timetableStatus: "MISSING",
      };
    }
    return {
      ...component,
      date: examSessionCalendarDateKey(match.date),
      session: cieSessionAmPm(match.startTime),
      timetableStatus: "OK",
    };
  });
}

export function collectCiePracticalVariants(
  options: Array<
    Pick<CieSyllabusOptionRecord, "syllabusCode" | "syllabusTitle"> & {
      components: CieOptionComponentTimetable[];
    }
  >,
): CieSyllabusPracticalVariants[] {
  const bySyllabus = new Map<
    string,
    { syllabusTitle: string | null; variants: Map<string, CiePracticalVariant> }
  >();

  for (const option of options) {
    const syllabusCode = option.syllabusCode.trim().toUpperCase();
    const group = bySyllabus.get(syllabusCode) ?? {
      syllabusTitle: option.syllabusTitle,
      variants: new Map<string, CiePracticalVariant>(),
    };
    if (!group.syllabusTitle && option.syllabusTitle) group.syllabusTitle = option.syllabusTitle;
    for (const component of option.components) {
      if (component.kind !== "EXAMINATION") continue;
      if (!isCiePracticalTestTitle(component.title)) continue;
      if (group.variants.has(component.code)) continue;
      group.variants.set(component.code, {
        code: component.code,
        title: component.title,
        duration: component.duration,
        date: component.date,
        session: component.session,
        timetableStatus: component.timetableStatus,
      });
    }
    bySyllabus.set(syllabusCode, group);
  }

  return [...bySyllabus.entries()]
    .map(([syllabusCode, group]) => ({
      syllabusCode,
      syllabusTitle: group.syllabusTitle,
      variants: [...group.variants.values()].sort((left, right) =>
        left.code.localeCompare(right.code, undefined, { numeric: true }),
      ),
    }))
    .filter((group) => group.variants.length >= 2)
    .sort((left, right) => left.syllabusCode.localeCompare(right.syllabusCode));
}

export function countMissingCieExaminationComponents(
  options: Array<{ syllabusCode: string; components: CieOptionComponentTimetable[] }>,
): number {
  const missing = new Set<string>();
  for (const option of options) {
    for (const component of option.components) {
      if (component.timetableStatus === "MISSING") {
        missing.add(`${option.syllabusCode}:${component.code}`);
      }
    }
  }
  return missing.size;
}

export async function attachCieOptionTimetable(params: {
  examBoardId: string;
  examSeriesId: string;
  options: CieSyllabusOptionRecord[];
}): Promise<{
  options: Array<CieSyllabusOptionRecord & { components: CieOptionComponentTimetable[] }>;
  practicalVariants: CieSyllabusPracticalVariants[];
}> {
  const sessions = await prisma.examSession.findMany({
    where: {
      examSeriesId: params.examSeriesId,
      paper: { subject: { qualification: { examBoardId: params.examBoardId } } },
    },
    select: {
      date: true,
      startTime: true,
      updatedAt: true,
      paper: {
        select: {
          code: true,
          subjectId: true,
          subject: { select: { code: true } },
        },
      },
    },
  });

  const index = indexCieTimetableSessions(
    sessions.map((session) => ({
      syllabusCode: session.paper.subject.code,
      subjectId: session.paper.subjectId,
      componentCode: session.paper.code,
      date: session.date,
      startTime: session.startTime,
      updatedAt: session.updatedAt,
    })),
  );

  const options = params.options.map((option) => ({
    ...option,
    components: enrichCieOptionComponentTimetable(option, index),
  }));

  return {
    options,
    practicalVariants: collectCiePracticalVariants(options),
  };
}
