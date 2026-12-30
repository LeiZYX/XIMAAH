"use client";

import { useId, useRef } from "react";
import type { StudentExamBoardTab } from "@/lib/exam-boards/student-tabs";

export function ExamBoardTabs({
  tabs,
  selectedSlug,
  onSelect,
  ariaLabel = "Exam boards",
}: {
  tabs: StudentExamBoardTab[];
  selectedSlug: string;
  onSelect: (slug: string) => void;
  ariaLabel?: string;
}) {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (tabs.length === 0) return null;

  function focusTab(index: number) {
    const next = (index + tabs.length) % tabs.length;
    tabRefs.current[next]?.focus();
    const slug = tabs[next]?.slug;
    if (slug) onSelect(slug);
  }

  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-max gap-1 border-b border-slate-200"
      >
        {tabs.map((tab, index) => {
          const selected = tab.slug === selectedSlug;
          return (
            <button
              key={tab.slug}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.slug}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.slug}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(tab.slug)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  focusTab(index + 1);
                } else if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  focusTab(index - 1);
                } else if (event.key === "Home") {
                  event.preventDefault();
                  focusTab(0);
                } else if (event.key === "End") {
                  event.preventDefault();
                  focusTab(tabs.length - 1);
                }
              }}
              className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium sm:px-4 ${
                selected
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.displayName}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function examBoardTabPanelId(baseId: string, slug: string): string {
  return `${baseId}-panel-${slug}`;
}
