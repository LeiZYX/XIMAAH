import { resolveExamBoardBranch } from "@/lib/exam-boards/branch";

export type StudentExamBoardTab = {
  id: string;
  code: string;
  name: string;
  slug: string;
  displayName: string;
};

const PREFERRED_SLUG_ORDER = ["edexcel", "cie", "aqa"];

export function studentExamBoardSlug(boardCode: string, boardName?: string | null): string {
  const branch = resolveExamBoardBranch(boardCode, boardName);
  if (branch === "EDEXCEL") return "edexcel";
  if (branch === "CIE") return "cie";
  if (branch === "AQA") return "aqa";
  return boardCode.trim().toLowerCase() || "board";
}

export function studentExamBoardDisplayName(
  boardCode: string,
  boardName?: string | null,
): string {
  const branch = resolveExamBoardBranch(boardCode, boardName);
  if (branch === "EDEXCEL") return "Pearson Edexcel";
  if (branch === "CIE") return "Cambridge (CIE)";
  if (branch === "AQA") return "Oxford AQA";
  return boardName?.trim() || boardCode.trim() || "Exam board";
}

export function toStudentExamBoardTab(board: {
  id: string;
  code: string;
  name: string;
}): StudentExamBoardTab {
  return {
    id: board.id,
    code: board.code,
    name: board.name,
    slug: studentExamBoardSlug(board.code, board.name),
    displayName: studentExamBoardDisplayName(board.code, board.name),
  };
}

export function sortStudentExamBoardTabs(tabs: StudentExamBoardTab[]): StudentExamBoardTab[] {
  return [...tabs].sort((left, right) => {
    const leftRank = PREFERRED_SLUG_ORDER.indexOf(left.slug);
    const rightRank = PREFERRED_SLUG_ORDER.indexOf(right.slug);
    const leftOrder = leftRank === -1 ? PREFERRED_SLUG_ORDER.length : leftRank;
    const rightOrder = rightRank === -1 ? PREFERRED_SLUG_ORDER.length : rightRank;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.displayName.localeCompare(right.displayName);
  });
}

export function resolveStudentExamBoardTab(params: {
  tabs: StudentExamBoardTab[];
  requestedSlug?: string | null;
  openBoardSlugs?: Iterable<string>;
}): StudentExamBoardTab | null {
  const tabs = sortStudentExamBoardTabs(params.tabs);
  if (tabs.length === 0) return null;

  const requested = params.requestedSlug?.trim().toLowerCase() ?? "";
  if (requested) {
    const match = tabs.find((tab) => tab.slug === requested);
    if (match) return match;
  }

  const open = new Set(
    [...(params.openBoardSlugs ?? [])].map((slug) => slug.trim().toLowerCase()).filter(Boolean),
  );
  return tabs.find((tab) => open.has(tab.slug)) ?? tabs[0] ?? null;
}

export function boardMatchesTab(
  board: { code?: string | null; name?: string | null } | null | undefined,
  tab: StudentExamBoardTab | null,
): boolean {
  if (!board || !tab) return false;
  return studentExamBoardSlug(board.code ?? "", board.name) === tab.slug;
}
