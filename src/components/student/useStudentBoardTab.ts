"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  resolveStudentExamBoardTab,
  sortStudentExamBoardTabs,
  studentExamBoardSlug,
  toStudentExamBoardTab,
  type StudentExamBoardTab,
} from "@/lib/exam-boards/student-tabs";

type BoardRow = { id: string; code: string; name: string };
type WindowRow = {
  examBoard?: { id?: string; code?: string; name?: string } | null;
};

export function useStudentBoardTab() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedSlug = searchParams.get("board");

  const [tabs, setTabs] = useState<StudentExamBoardTab[]>([]);
  const [openBoardSlugs, setOpenBoardSlugs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [boardsRes, windowsRes] = await Promise.all([
        fetch("/api/exam-boards"),
        fetch("/api/registration-windows?scope=student&allYears=true"),
      ]);
      const boardsJson = boardsRes.ok ? await boardsRes.json() : [];
      const windowsJson = windowsRes.ok ? await windowsRes.json() : [];
      const boards = Array.isArray(boardsJson) ? (boardsJson as BoardRow[]) : [];
      const windows = Array.isArray(windowsJson) ? (windowsJson as WindowRow[]) : [];

      const nextTabs = sortStudentExamBoardTabs(
        boards
          .filter((board) => board?.id && board?.code)
          .map((board) => toStudentExamBoardTab(board)),
      );
      const open = [
        ...new Set(
          windows
            .map((window) =>
              window.examBoard?.code
                ? studentExamBoardSlug(window.examBoard.code, window.examBoard.name)
                : "",
            )
            .filter(Boolean),
        ),
      ];
      setTabs(nextTabs);
      setOpenBoardSlugs(open);
    } catch {
      setTabs([]);
      setOpenBoardSlugs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () =>
      resolveStudentExamBoardTab({
        tabs,
        requestedSlug,
        openBoardSlugs,
      }),
    [openBoardSlugs, requestedSlug, tabs],
  );

  useEffect(() => {
    if (loading || !selected) return;
    if (requestedSlug === selected.slug) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("board", selected.slug);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [loading, pathname, requestedSlug, router, searchParams, selected]);

  const selectBoard = useCallback(
    (slug: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("board", slug);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  return {
    tabs,
    selected,
    loading,
    openBoardSlugs,
    selectBoard,
    reloadBoards: load,
  };
}
