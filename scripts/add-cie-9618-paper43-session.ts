/**
 * Add a missing CIE Exam Session for 9618 component 43 (Paper 4 Practical).
 *
 * 9618 Paper 4 is a timed examination, not carry-forward. Registration matches
 * sitting components to Exam Sessions in the registration window's series.
 * This script never marks 43 as carry-forward and never changes Edexcel/AQA.
 *
 * Dry-run by default. Does not invent an exam date: --apply requires --date.
 *
 * Local:
 *   npx tsx scripts/add-cie-9618-paper43-session.ts
 *   npx tsx scripts/add-cie-9618-paper43-session.ts --date=YYYY-MM-DD --start-time=HH:mm
 *   npx tsx scripts/add-cie-9618-paper43-session.ts --date=YYYY-MM-DD --start-time=HH:mm --apply
 *
 * Production:
 *   docker compose exec app npx tsx scripts/add-cie-9618-paper43-session.ts
 *   docker compose exec app npx tsx scripts/add-cie-9618-paper43-session.ts --date=YYYY-MM-DD --start-time=HH:mm
 *   docker compose exec app npx tsx scripts/add-cie-9618-paper43-session.ts --date=YYYY-MM-DD --start-time=HH:mm --apply
 *
 * Options:
 *   --apply                 Write the Paper 43 session (and Paper 43 if missing)
 *   --date=YYYY-MM-DD       Official sitting date for 9618/43 (required with --apply)
 *   --start-time=HH:mm      Sitting start time (required with --apply unless 13/23/33 share one)
 *   --end-time=HH:mm        Optional end time; otherwise derived from Paper duration
 *   --series-id=<id>        Limit to one exam series
 *   --series-name=<name>    Default: CX374 Cambridge Exam May 2027
 *   --year=<year>           Default: 2027
 *   --json                  Print JSON report
 */
import "dotenv/config";
import { parseComponentCodeList, sittingComponentCodes } from "@/lib/cie/component-kind";
import { normalizeComponentCode, parseJsonStringArray } from "@/lib/cie/option-match";
import { disconnectPrismaClient, exitAfterPrismaScript, prisma } from "@/lib/prisma";

const DEFAULT_SERIES_NAME = "CX374 Cambridge Exam May 2027";
const DEFAULT_YEAR = 2027;
const SYLLABUS_CODE = "9618";
const COMPONENT_CODE = "43";
const SIBLING_COMPONENTS = ["13", "23", "33"] as const;
const PAPER_43_TITLE = "Practical 43";
/** 9618 Paper 4 Practical is 2h 30m on the official component list (Practical 42 in November 2026). */
const PAPER_43_DURATION_MINUTES = 150;

type Args = {
  apply: boolean;
  json: boolean;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  seriesId: string | null;
  seriesName: string;
  year: number;
};

function parseArgs(argv: string[]): Args {
  let apply = false;
  let json = false;
  let date: string | null = null;
  let startTime: string | null = null;
  let endTime: string | null = null;
  let seriesId: string | null = null;
  let seriesName = DEFAULT_SERIES_NAME;
  let year = DEFAULT_YEAR;

  for (const arg of argv) {
    if (arg === "--apply") apply = true;
    else if (arg === "--json") json = true;
    else if (arg.startsWith("--date=")) date = arg.slice("--date=".length);
    else if (arg.startsWith("--start-time=")) startTime = arg.slice("--start-time=".length);
    else if (arg.startsWith("--end-time=")) endTime = arg.slice("--end-time=".length);
    else if (arg.startsWith("--series-id=")) seriesId = arg.slice("--series-id=".length);
    else if (arg.startsWith("--series-name=")) seriesName = arg.slice("--series-name=".length);
    else if (arg.startsWith("--year=")) year = Number(arg.slice("--year=".length));
    else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: tsx scripts/add-cie-9618-paper43-session.ts [options]

Add a CIE Exam Session for 9618 component 43 if it is missing.
Default is dry-run. Does not mark 43 as carry-forward.

Options:
  --apply                 Write the session
  --date=YYYY-MM-DD       Official 9618/43 sitting date (required with --apply)
  --start-time=HH:mm      Start time (required with --apply unless 13/23/33 share one)
  --end-time=HH:mm        Optional end time
  --series-id=<id>        Limit to one exam series
  --series-name=<name>    Default: ${DEFAULT_SERIES_NAME}
  --year=<year>           Default: ${DEFAULT_YEAR}
  --json                  Print JSON
  --help                  Show help
`);
      process.exit(0);
    }
  }

  return { apply, json, date, startTime, endTime, seriesId, seriesName, year };
}

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function parseHm(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function dateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function endTimeFromDuration(startTime: string, durationMinutes: number | null): string | null {
  if (!durationMinutes) return null;
  const [hours, minutes] = startTime.split(":").map(Number);
  const total = hours * 60 + minutes + durationMinutes;
  const endHours = Math.floor(total / 60) % 24;
  const endMinutes = total % 60;
  return `${String(endHours).padStart(2, "0")}:${String(endMinutes).padStart(2, "0")}`;
}

function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => (value ?? "").trim()).filter(Boolean))];
}

function paperCodeForComponent(siblingCodes: string[], component: string): string {
  const sample = siblingCodes.find((code) => normalizeComponentCode(code) !== "");
  if (!sample) return component;
  const normalized = normalizeComponentCode(sample);
  if (sample.trim() === normalized) return component;
  const replaced = sample.replace(new RegExp(`${normalized}$`), component);
  return replaced === sample ? component : replaced;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const blockers: string[] = [];
  const notes: string[] = [];

  if (args.date && !parseIsoDate(args.date)) {
    blockers.push(`Invalid --date=${args.date}. Use YYYY-MM-DD.`);
  }
  if (args.startTime && !parseHm(args.startTime)) {
    blockers.push(`Invalid --start-time=${args.startTime}. Use HH:mm.`);
  }
  if (args.endTime && !parseHm(args.endTime)) {
    blockers.push(`Invalid --end-time=${args.endTime}. Use HH:mm.`);
  }
  if (!Number.isInteger(args.year) || args.year < 2000) {
    blockers.push(`Invalid --year=${args.year}.`);
  }

  const cieBoard = await prisma.examBoard.findUnique({
    where: { code: "CIE" },
    select: { id: true, code: true, name: true },
  });
  if (!cieBoard) {
    throw new Error("CIE exam board not found.");
  }

  const series = args.seriesId
    ? await prisma.examSeries.findUnique({
        where: { id: args.seriesId },
        include: { examBoard: { select: { id: true, code: true, name: true } } },
      })
    : await prisma.examSeries.findFirst({
        where: {
          examBoardId: cieBoard.id,
          year: args.year,
          name: args.seriesName,
        },
        include: { examBoard: { select: { id: true, code: true, name: true } } },
      });

  if (!series) {
    const nearby = await prisma.examSeries.findMany({
      where: { examBoardId: cieBoard.id, year: args.year },
      select: { id: true, name: true, year: true },
      orderBy: { name: "asc" },
    });
    throw new Error(
      `CIE series not found: ${args.seriesName} (${args.year}). Nearby CIE ${args.year} series: ${
        nearby.map((row) => `${row.name} [${row.id}]`).join("; ") || "none"
      }`,
    );
  }

  if (series.examBoardId !== cieBoard.id) {
    throw new Error(
      `Series ${series.name} belongs to ${series.examBoard.code}, not CIE. This script only changes CIE sessions.`,
    );
  }

  const options = await prisma.cieSyllabusOption.findMany({
    where: { examSeriesId: series.id, active: true },
    orderBy: [{ syllabusCode: "asc" }, { optionCode: "asc" }],
  });

  const option43 = options.filter(
    (row) =>
      row.syllabusCode.trim().toUpperCase() === SYLLABUS_CODE &&
      parseJsonStringArray(row.componentCodes).map(normalizeComponentCode).includes(COMPONENT_CODE),
  );
  const markedCarryForward = option43.filter((row) =>
    parseComponentCodeList(row.carryForwardComponentCodes).includes(COMPONENT_CODE),
  );
  const markedOther = option43.filter((row) =>
    parseComponentCodeList(row.otherComponentCodes).includes(COMPONENT_CODE),
  );

  if (markedCarryForward.length > 0) {
    blockers.push(
      `9618 component 43 is currently marked carry-forward on option(s) ${markedCarryForward
        .map((row) => row.optionCode)
        .join(", ")}. Paper 4 Practical is a timed examination. Unmark 43 as carry-forward before adding a session. This script will not change carry-forward marks.`,
    );
  }
  if (markedOther.length > 0) {
    blockers.push(
      `9618 component 43 is currently marked other assessment on option(s) ${markedOther
        .map((row) => row.optionCode)
        .join(", ")}. This script will not change those marks.`,
    );
  }

  const subjects = await prisma.subject.findMany({
    where: { qualification: { examBoardId: cieBoard.id } },
    include: { papers: true, qualification: { select: { code: true, name: true } } },
  });
  const subject9618 = subjects.find((row) => row.code.trim().toUpperCase() === SYLLABUS_CODE) ?? null;
  if (!subject9618) {
    blockers.push(
      "No CIE subject with code 9618. Registration resolves the syllabus by Subject.code. Create or rename the Computer Science subject first.",
    );
  }

  const papers9618 = subject9618?.papers ?? [];
  const papersByComponent = new Map<string, typeof papers9618>();
  for (const paper of papers9618) {
    const code = normalizeComponentCode(paper.code);
    if (!code) continue;
    const list = papersByComponent.get(code) ?? [];
    list.push(paper);
    papersByComponent.set(code, list);
  }

  const sessions9618 = subject9618
    ? await prisma.examSession.findMany({
        where: {
          examSeriesId: series.id,
          paper: { subjectId: subject9618.id },
        },
        include: { paper: { select: { id: true, code: true, title: true, duration: true } } },
        orderBy: [{ date: "asc" }, { startTime: "asc" }],
      })
    : [];

  const sessionsByComponent = new Map<string, typeof sessions9618>();
  for (const session of sessions9618) {
    const code = normalizeComponentCode(session.paper.code);
    if (!code) continue;
    const list = sessionsByComponent.get(code) ?? [];
    list.push(session);
    sessionsByComponent.set(code, list);
  }

  const siblingSessions = SIBLING_COMPONENTS.flatMap((code) => sessionsByComponent.get(code) ?? []);
  const existing43 = sessionsByComponent.get(COMPONENT_CODE) ?? [];
  const papers43 = papersByComponent.get(COMPONENT_CODE) ?? [];

  if (papers43.length > 1) {
    blockers.push(
      `Multiple 9618 papers normalize to component 43: ${papers43
        .map((paper) => `${paper.code} [${paper.id}]`)
        .join(", ")}. Resolve the duplicate papers before adding a session.`,
    );
  }

  const siblingStartTimes = uniqueNonEmpty(siblingSessions.map((session) => session.startTime));
  const siblingTimezones = uniqueNonEmpty(siblingSessions.map((session) => session.timezone));
  const siblingVenues = uniqueNonEmpty(siblingSessions.map((session) => session.venue));
  const siblingDateHours = [
    ...new Set(
      siblingSessions.map(
        (session) =>
          `${session.date.getUTCHours()}:${session.date.getUTCMinutes()}:${session.date.getUTCSeconds()}`,
      ),
    ),
  ];

  const resolvedStartTime =
    (args.startTime ? parseHm(args.startTime) : null) ??
    (siblingStartTimes.length === 1 ? parseHm(siblingStartTimes[0]!) : null);
  const resolvedEndTimeArg = args.endTime ? parseHm(args.endTime) : null;

  if (args.apply && !args.date) {
    blockers.push(
      "Official June 2027 9618 Paper 4 date is not in this repository. Re-run with --date=YYYY-MM-DD from the official timetable. This script will not guess a date.",
    );
  }
  if (args.apply && !resolvedStartTime) {
    blockers.push(
      siblingStartTimes.length > 1
        ? `Existing 9618 13/23/33 sessions use different start times (${siblingStartTimes.join(", ")}). Pass --start-time=HH:mm.`
        : "Pass --start-time=HH:mm. Existing 9618 13/23/33 sessions have no shared start time to copy.",
    );
  }

  const templateDate = siblingSessions[0]?.date ?? null;
  const parsedDate = args.date ? parseIsoDate(args.date) : null;
  const plannedDate =
    parsedDate && templateDate
      ? new Date(
          Date.UTC(
            parsedDate.year,
            parsedDate.month - 1,
            parsedDate.day,
            templateDate.getUTCHours(),
            templateDate.getUTCMinutes(),
            templateDate.getUTCSeconds(),
          ),
        )
      : parsedDate
        ? new Date(Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day))
        : null;

  const siblingPaperCodes = papers9618
    .filter((paper) => SIBLING_COMPONENTS.includes(normalizeComponentCode(paper.code) as (typeof SIBLING_COMPONENTS)[number]))
    .map((paper) => paper.code);
  const plannedPaperCode = papers43[0]?.code ?? paperCodeForComponent(siblingPaperCodes, COMPONENT_CODE);
  const existingPaper43 = papers43[0] ?? null;
  const plannedDuration = existingPaper43?.duration ?? PAPER_43_DURATION_MINUTES;
  const plannedEndTime =
    resolvedEndTimeArg ??
    (resolvedStartTime ? endTimeFromDuration(resolvedStartTime, plannedDuration) : null);
  const plannedTimezone = siblingTimezones.length === 1 ? siblingTimezones[0]! : siblingTimezones[0] ?? null;
  const plannedVenue = siblingVenues.length === 1 ? siblingVenues[0]! : null;

  if (siblingTimezones.length > 1) {
    notes.push(`Sibling 9618 sessions use mixed timezones (${siblingTimezones.join(", ")}). Paper 43 will copy ${plannedTimezone ?? "null"}.`);
  }
  if (siblingVenues.length > 1) {
    notes.push(`Sibling 9618 sessions use mixed venues (${siblingVenues.join(", ")}). Paper 43 venue will be left empty.`);
  }
  if (siblingDateHours.length > 1) {
    notes.push(
      `Sibling 9618 session dates are stored with mixed UTC times (${siblingDateHours.join(", ")}). Paper 43 will copy the first sibling convention.`,
    );
  }
  if (!args.date) {
    notes.push(
      "No --date given. Dry-run lists existing 9618 sessions. Confirm the official 9618 Paper 4 date, then re-run with --date=YYYY-MM-DD.",
    );
  }
  if (!resolvedStartTime && siblingStartTimes.length === 0) {
    notes.push(
      "Existing 9618 13/23/33 sessions have no startTime. CIE registration currently displays session.date with toLocaleString(); China browsers show UTC midnight as 8:00:00 AM. Pass --start-time from the official timetable if Exam Sessions should store a sitting time.",
    );
  }

  const missingSitting: Array<{
    syllabusCode: string;
    optionCode: string;
    missing: string[];
    sitting: string[];
  }> = [];
  const unmappedSyllabuses: string[] = [];

  for (const option of options) {
    const syllabusCode = option.syllabusCode.trim().toUpperCase();
    const sitting = sittingComponentCodes({
      componentCodes: parseJsonStringArray(option.componentCodes).map(normalizeComponentCode),
      carryForwardComponentCodes: option.carryForwardComponentCodes,
      otherComponentCodes: option.otherComponentCodes,
    });
    const subject =
      (option.subjectId ? subjects.find((row) => row.id === option.subjectId) : null) ??
      subjects.find((row) => row.code.trim().toUpperCase() === syllabusCode) ??
      null;
    if (!subject) {
      if (!unmappedSyllabuses.includes(syllabusCode)) unmappedSyllabuses.push(syllabusCode);
      missingSitting.push({
        syllabusCode,
        optionCode: option.optionCode,
        missing: sitting,
        sitting,
      });
      continue;
    }

    const subjectSessions = await prisma.examSession.findMany({
      where: { examSeriesId: series.id, paper: { subjectId: subject.id } },
      include: { paper: { select: { code: true } } },
    });
    const found = new Set(
      subjectSessions.map((session) => normalizeComponentCode(session.paper.code)).filter(Boolean),
    );
    const missing = sitting.filter((code) => !found.has(code));
    if (missing.length > 0) {
      missingSitting.push({
        syllabusCode,
        optionCode: option.optionCode,
        missing,
        sitting,
      });
    }
  }

  const alreadyPresent = existing43.length > 0;
  const canWrite = args.apply && blockers.length === 0 && !alreadyPresent && Boolean(plannedDate && resolvedStartTime);

  const report = {
    apply: args.apply,
    series: { id: series.id, name: series.name, year: series.year, board: series.examBoard.code },
    subject9618: subject9618
      ? { id: subject9618.id, code: subject9618.code, name: subject9618.name }
      : null,
    papers9618: papers9618.map((paper) => ({
      id: paper.id,
      code: paper.code,
      title: paper.title,
      duration: paper.duration,
      component: normalizeComponentCode(paper.code),
    })),
    sessions9618: sessions9618.map((session) => ({
      id: session.id,
      paperCode: session.paper.code,
      component: normalizeComponentCode(session.paper.code),
      title: session.paper.title,
      date: dateKey(session.date),
      dateIso: session.date.toISOString(),
      startTime: session.startTime,
      endTime: session.endTime,
      timezone: session.timezone,
      venue: session.venue,
      duration: session.paper.duration,
    })),
    component43: {
      markedCarryForward: markedCarryForward.map((row) => row.optionCode),
      markedOther: markedOther.map((row) => row.optionCode),
      optionsIncluding43: option43.map((row) => row.optionCode),
      papers: papers43.map((paper) => ({ id: paper.id, code: paper.code, title: paper.title })),
      sessions: existing43.map((session) => session.id),
    },
    planned: alreadyPresent
      ? { action: "none", reason: "A 9618 component 43 session already exists in this series." }
      : {
          action: existingPaper43 ? "create-session" : "create-paper-and-session",
          paperCode: plannedPaperCode,
          paperTitle: existingPaper43?.title ?? PAPER_43_TITLE,
          durationMinutes: plannedDuration,
          date: plannedDate ? dateKey(plannedDate) : null,
          dateIso: plannedDate?.toISOString() ?? null,
          startTime: resolvedStartTime,
          endTime: plannedEndTime,
          timezone: plannedTimezone,
          venue: plannedVenue,
        },
    missingSitting,
    unmappedSyllabuses,
    notes,
    blockers,
    wrote: false as boolean,
  };

  if (canWrite && plannedDate && resolvedStartTime && subject9618) {
    let paperId = existingPaper43?.id ?? null;
    if (!paperId) {
      const createdPaper = await prisma.paper.create({
        data: {
          subjectId: subject9618.id,
          code: plannedPaperCode,
          title: PAPER_43_TITLE,
          duration: PAPER_43_DURATION_MINUTES,
        },
      });
      paperId = createdPaper.id;
    }

    const duplicate = await prisma.examSession.findFirst({
      where: {
        paperId,
        examSeriesId: series.id,
      },
      select: { id: true },
    });
    if (duplicate) {
      report.planned = {
        action: "none",
        reason: `A session for this 9618/43 paper already exists [${duplicate.id}].`,
      };
    } else {
      await prisma.examSession.create({
        data: {
          paperId,
          examSeriesId: series.id,
          date: plannedDate,
          startTime: resolvedStartTime,
          endTime: plannedEndTime,
          timezone: plannedTimezone,
          venue: plannedVenue,
          notes: "9618 Paper 4 Practical (component 43). Timed examination, not carry-forward.",
        },
      });
      report.wrote = true;
    }
  }

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(args.apply ? "Apply requested." : "Dry-run only. Re-run with --apply to write.");
    console.log(`Series: ${series.name} ${series.year} [${series.id}] (${series.examBoard.code})`);
    if (subject9618) {
      console.log(`Subject: ${subject9618.code} — ${subject9618.name} [${subject9618.id}]`);
    } else {
      console.log("Subject: 9618 not found");
    }

    console.log("\nExisting 9618 papers:");
    if (papers9618.length === 0) console.log("- none");
    for (const paper of papers9618) {
      console.log(
        `- ${paper.code} → ${normalizeComponentCode(paper.code) || "?"} | ${paper.title} | duration ${paper.duration ?? "—"} min`,
      );
    }

    console.log("\nExisting 9618 sessions in this series:");
    if (sessions9618.length === 0) console.log("- none");
    for (const session of sessions9618) {
      console.log(
        `- ${normalizeComponentCode(session.paper.code) || session.paper.code} ${session.paper.title} | ${dateKey(session.date)} ${session.startTime ?? "no start"}–${session.endTime ?? "no end"} | tz ${session.timezone ?? "—"} | ${session.date.toISOString()}`,
      );
    }

    console.log("\n9618 component 43:");
    console.log(`- Options including 43: ${option43.map((row) => row.optionCode).join(", ") || "none"}`);
    console.log(`- Carry-forward marks: ${markedCarryForward.map((row) => row.optionCode).join(", ") || "none"}`);
    console.log(`- Papers: ${papers43.map((paper) => paper.code).join(", ") || "none"}`);
    console.log(`- Sessions: ${existing43.length}`);

    if (alreadyPresent) {
      console.log("\nNo write needed: 9618/43 already has a session in this series.");
    } else {
      console.log("\nPlanned 9618/43 session:");
      console.log(`- Paper: ${plannedPaperCode} (${existingPaper43 ? "existing" : "will create"})`);
      console.log(`- Date: ${plannedDate ? dateKey(plannedDate) : "REQUIRED — pass --date=YYYY-MM-DD"}`);
      console.log(`- Start: ${resolvedStartTime ?? "REQUIRED — pass --start-time=HH:mm"}`);
      console.log(`- End: ${plannedEndTime ?? "—"}`);
      console.log(`- Timezone: ${plannedTimezone ?? "—"}`);
      console.log(`- Venue: ${plannedVenue ?? "—"}`);
      console.log("- Carry-forward: will not mark 43 as carry-forward");
    }

    console.log("\nOther CIE sitting components missing sessions in this series:");
    if (missingSitting.length === 0) console.log("- none");
    for (const row of missingSitting) {
      console.log(
        `- ${row.syllabusCode}/${row.optionCode}: missing ${row.missing.join(", ")} (sitting ${row.sitting.join(", ") || "—"})`,
      );
    }
    if (unmappedSyllabuses.length > 0) {
      console.log(`\nUnmapped syllabus codes (no Subject.code match): ${unmappedSyllabuses.join(", ")}`);
    }

    if (notes.length > 0) {
      console.log("\nNotes:");
      for (const note of notes) console.log(`- ${note}`);
    }
    if (blockers.length > 0) {
      console.log("\nBlocked:");
      for (const blocker of blockers) console.log(`- ${blocker}`);
    }
    if (report.wrote) {
      console.log("\nWrote 9618 component 43 Exam Session.");
    } else if (args.apply && blockers.length > 0) {
      console.log("\nNo changes written.");
    }
  }

  if (args.apply && blockers.length > 0) {
    await exitAfterPrismaScript(prisma, 1);
  }
}

main()
  .catch(async (error) => {
    console.error(error);
    await exitAfterPrismaScript(prisma, 1);
  })
  .finally(async () => {
    await disconnectPrismaClient(prisma);
  });
