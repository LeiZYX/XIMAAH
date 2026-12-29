import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { parseComponentCodeList } from "@/lib/cie/component-kind";
import { normalizeComponentCode } from "@/lib/cie/option-match";
import { prisma } from "@/lib/prisma";

export async function excludeCieCarryForwardRegistrations<
  T extends {
    candidateId: string | null;
    registrationWindowId: string;
    examSeriesId: string;
    subject: { code: string };
    paper: { code: string };
    examBoard: { code: string; name: string };
  },
>(rows: T[]): Promise<T[]> {
  const cieRows = rows.filter((row) => isCieExamBoard(row.examBoard.code, row.examBoard.name));
  if (cieRows.length === 0) return rows;

  const windowIds = [...new Set(cieRows.map((row) => row.registrationWindowId))];
  const assignments = await prisma.cieEntryAssignment.findMany({
    where: { registrationWindowId: { in: windowIds } },
    select: {
      candidateId: true,
      registrationWindowId: true,
      syllabusCode: true,
      optionCode: true,
      registrationWindow: { select: { examSeriesId: true } },
    },
  });
  if (assignments.length === 0) return rows;

  const seriesIds = [...new Set(assignments.map((row) => row.registrationWindow.examSeriesId))];
  const options = await prisma.cieSyllabusOption.findMany({
    where: { examSeriesId: { in: seriesIds } },
    select: {
      examSeriesId: true,
      syllabusCode: true,
      optionCode: true,
      carryForwardComponentCodes: true,
    },
  });
  const optionKey = (seriesId: string, syllabus: string, option: string) =>
    `${seriesId}:${syllabus.trim().toUpperCase()}:${option.trim().toUpperCase()}`;
  const carryByOption = new Map(
    options.map((row) => [
      optionKey(row.examSeriesId, row.syllabusCode, row.optionCode),
      new Set(parseComponentCodeList(row.carryForwardComponentCodes)),
    ]),
  );
  const assignmentByCandidateWindowSyllabus = new Map(
    assignments.map((row) => [
      `${row.candidateId}:${row.registrationWindowId}:${row.syllabusCode.trim().toUpperCase()}`,
      row,
    ]),
  );

  return rows.filter((row) => {
    if (!isCieExamBoard(row.examBoard.code, row.examBoard.name)) return true;
    if (!row.candidateId) return true;
    const assignment = assignmentByCandidateWindowSyllabus.get(
      `${row.candidateId}:${row.registrationWindowId}:${row.subject.code.trim().toUpperCase()}`,
    );
    if (!assignment) return true;
    const carry = carryByOption.get(
      optionKey(
        assignment.registrationWindow.examSeriesId,
        assignment.syllabusCode,
        assignment.optionCode,
      ),
    );
    if (!carry || carry.size === 0) return true;
    return !carry.has(normalizeComponentCode(row.paper.code));
  });
}
