"use client";

import { useCallback, useEffect, useState } from "react";
import { ExamBoardTabs } from "@/components/student/ExamBoardTabs";
import { useStudentBoardTab } from "@/components/student/useStudentBoardTab";
import { Card } from "@/components/ui/Card";
import { boardMatchesTab } from "@/lib/exam-boards/student-tabs";
import {
  StudentFeePaymentPanel,
  type StudentPaymentOrder,
} from "@/components/fees/StudentFeePaymentPanel";
import { feeStatementStatusClass, feeStatementStatusLabel } from "@/lib/fees/workspace-status";
import { formatMoney } from "@/lib/fees/money";

interface WindowContext {
  title?: string;
  examBoard: { code: string; name?: string };
  examSeries: { name: string; year: number };
}

interface CashInContext {
  cashInCode: string;
  examBoard: { code: string; name?: string };
  examSeries: { name: string; year: number };
  subject: { name: string; code: string };
  qualification?: { name: string; level: string };
}

interface FeeStatementItemSummary {
  id: string;
  serviceNameSnapshot?: string | null;
  examBoardSnapshot?: string | null;
  subjectSnapshot?: string | null;
  paperCodeSnapshot?: string | null;
  paperTitleSnapshot?: string | null;
  cieSyllabusCodeSnapshot?: string | null;
  cieOptionCodeSnapshot?: string | null;
  cieComponentListSnapshot?: string | null;
  entryTypeSnapshot?: string | null;
  quantity?: number | null;
  lineTotalGbp: number | string;
  lineTotalCny?: number | string | null;
}

interface FeeStatementSummary {
  id: string;
  statementNo: string;
  status: string;
  businessType?: string;
  totalGbpAmount: number | string;
  totalCnyAmount: number | string;
  previouslyPaidGbpAmount?: number | string | null;
  amountDueGbpAmount?: number | string | null;
  paymentNotes?: string | null;
  issuedAt: string | null;
  items?: FeeStatementItemSummary[];
  paymentOrders?: StudentPaymentOrder[];
  registrationWindow: WindowContext | null;
  cashInRequests?: CashInContext[];
}

interface UpdatingEntry {
  status: "UPDATING";
  message: string;
  registrationWindow: WindowContext & { id?: string };
}

function statementContextLabel(statement: FeeStatementSummary): {
  heading: string;
  title: string;
  detail: string;
} {
  const cashIn = statement.cashInRequests?.[0];
  if (cashIn || statement.businessType === "POST_RESULTS") {
    if (cashIn) {
      return {
        heading: "Cash-in",
        title: `${cashIn.subject.code} · ${cashIn.cashInCode}`,
        detail: `${cashIn.examBoard.code} · ${cashIn.examSeries.name} (${cashIn.examSeries.year})`,
      };
    }
    return {
      heading: "Post-results",
      title: "Post-results fee",
      detail: "Cash-in / review service",
    };
  }

  const window = statement.registrationWindow;
  return {
    heading: "Registration window",
    title: window?.title ?? "Registration",
    detail: window
      ? `${window.examBoard.code} · ${window.examSeries.name} (${window.examSeries.year})`
      : "—",
  };
}

function UpdatingCard({ entry }: { entry: UpdatingEntry }) {
  return (
    <article className="rounded-lg border border-amber-200 bg-amber-50 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-amber-700">Fee statement</p>
          <p className="font-semibold text-amber-950">Updating</p>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
          Updating
        </span>
      </div>
      <p className="mt-3 text-sm text-amber-950">{entry.message}</p>
      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="text-amber-800">Registration window</dt>
          <dd className="font-medium text-amber-950">{entry.registrationWindow.title}</dd>
          <dd className="text-xs text-amber-800">
            {entry.registrationWindow.examBoard.code} · {entry.registrationWindow.examSeries.name} (
            {entry.registrationWindow.examSeries.year})
          </dd>
        </div>
      </dl>
    </article>
  );
}

function itemLabel(item: FeeStatementItemSummary): string {
  if (item.serviceNameSnapshot?.trim()) {
    return item.serviceNameSnapshot.trim();
  }
  if (item.cieOptionCodeSnapshot?.trim() || item.cieSyllabusCodeSnapshot?.trim()) {
    const subject = item.subjectSnapshot?.trim() || item.cieSyllabusCodeSnapshot?.trim() || "—";
    const option = item.cieOptionCodeSnapshot?.trim();
    const components = item.cieComponentListSnapshot?.trim();
    const stage =
      item.entryTypeSnapshot && item.entryTypeSnapshot !== "NORMAL"
        ? item.entryTypeSnapshot
        : null;
    return [subject, option, components, stage].filter(Boolean).join(" · ");
  }
  const subject = item.subjectSnapshot?.trim() || "—";
  const paper = item.paperCodeSnapshot?.trim();
  const title = item.paperTitleSnapshot?.trim();
  if (paper && title) return `${subject} · ${paper} — ${title}`;
  if (paper) return `${subject} · ${paper}`;
  if (title) return `${subject} · ${title}`;
  return subject;
}

function formatIssuedDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function FeeStatementCard({
  statement,
  onPaid,
}: {
  statement: FeeStatementSummary;
  onPaid: () => void;
}) {
  const context = statementContextLabel(statement);
  const items = statement.items ?? [];

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Statement</p>
          <p className="font-semibold text-slate-900">{statement.statementNo}</p>
        </div>
        <div className="text-right">
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${feeStatementStatusClass(statement.status)}`}
          >
            {feeStatementStatusLabel(statement.status)}
          </span>
          <p className="mt-1 text-xs tabular-nums text-slate-500">
            {formatIssuedDateTime(statement.issuedAt)}
          </p>
        </div>
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="text-slate-500">{context.heading}</dt>
          <dd className="font-medium text-slate-900">{context.title}</dd>
          <dd className="text-xs text-slate-500">{context.detail}</dd>
        </div>
        <div>
          <dt className="mb-1.5 text-slate-500">Fee breakdown</dt>
          {items.length === 0 ? (
            <dd className="text-slate-600">No line items on this statement.</dd>
          ) : (
            <dd>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {items.map((item) => {
                  const qty = item.quantity && item.quantity > 1 ? item.quantity : null;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-start justify-between gap-2 bg-white px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">{itemLabel(item)}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {[item.examBoardSnapshot, item.entryTypeSnapshot, qty ? `Qty ${qty}` : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </p>
                      </div>
                      <p className="shrink-0 font-medium tabular-nums text-slate-900">
                        {formatMoney(Number(item.lineTotalGbp), "GBP")}
                      </p>
                    </li>
                  );
                })}
                <li className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2.5">
                  <p className="font-semibold text-slate-900">Fee total (GBP)</p>
                  <p className="font-semibold tabular-nums text-slate-900">
                    {formatMoney(Number(statement.totalGbpAmount), "GBP")}
                  </p>
                </li>
              </ul>
            </dd>
          )}
        </div>
        {items.length === 0 ? (
          <div>
            <dt className="text-slate-500">Fee total (GBP)</dt>
            <dd className="font-medium text-slate-900">
              {formatMoney(Number(statement.totalGbpAmount), "GBP")}
            </dd>
          </div>
        ) : null}
        {Number(statement.previouslyPaidGbpAmount ?? 0) > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-slate-500">Already paid</dt>
              <dd className="font-medium text-slate-900">
                {formatMoney(Number(statement.previouslyPaidGbpAmount), "GBP")}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Amount due</dt>
              <dd className="font-medium text-slate-900">
                {formatMoney(
                  Number(statement.amountDueGbpAmount ?? statement.totalGbpAmount),
                  "GBP",
                )}
              </dd>
            </div>
          </div>
        ) : null}
        {statement.paymentNotes ? (
          <p className="text-xs text-slate-600">{statement.paymentNotes}</p>
        ) : null}
      </dl>
      <div className="mt-4">
        <StudentFeePaymentPanel
          feeStatementId={statement.id}
          statementStatus={statement.status}
          totalGbpAmount={statement.totalGbpAmount}
          amountDueGbpAmount={statement.amountDueGbpAmount}
          previouslyPaidGbpAmount={statement.previouslyPaidGbpAmount}
          existingOrders={statement.paymentOrders ?? []}
          onPaid={onPaid}
        />
      </div>
    </article>
  );
}

function statementBoard(statement: FeeStatementSummary) {
  return statement.cashInRequests?.[0]?.examBoard ?? statement.registrationWindow?.examBoard ?? null;
}

function updatingBoard(entry: UpdatingEntry) {
  return entry.registrationWindow.examBoard ?? null;
}

export function StudentFeeStatementsClient() {
  const { tabs, selected, loading: boardsLoading, selectBoard } = useStudentBoardTab();
  const [statements, setStatements] = useState<FeeStatementSummary[]>([]);
  const [updating, setUpdating] = useState<UpdatingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "UNPAID" | "PAID">("ALL");

  const load = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const response = await fetch("/api/student/fee-statements");
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Could not load fee statements");
      }
      const data = await response.json();
      if (Array.isArray(data)) {
        setStatements(data);
        setUpdating([]);
      } else {
        setStatements(Array.isArray(data.statements) ? data.statements : []);
        setUpdating(Array.isArray(data.updating) ? data.updating : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load fee statements");
      if (!options?.silent) {
        setStatements([]);
        setUpdating([]);
      }
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const boardStatements = statements.filter((statement) =>
    selected ? boardMatchesTab(statementBoard(statement), selected) : true,
  );
  const boardUpdating = updating.filter((entry) =>
    selected ? boardMatchesTab(updatingBoard(entry), selected) : true,
  );

  const filteredStatements = boardStatements.filter((statement) => {
    if (statusFilter === "PAID") return statement.status === "PAID";
    if (statusFilter === "UNPAID") return statement.status === "ISSUED";
    return true;
  });

  const hasContent =
    filteredStatements.length > 0 || boardUpdating.length > 0 || boardStatements.length > 0;

  return (
    <div className="space-y-4">
      {boardsLoading ? (
        <p className="text-sm text-slate-600">Loading exam boards...</p>
      ) : (
        <ExamBoardTabs
          tabs={tabs}
          selectedSlug={selected?.slug ?? ""}
          onSelect={selectBoard}
          ariaLabel="Exam boards for fee statements"
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-slate-600" htmlFor="student-fee-status-filter">
          Filter
        </label>
        <select
          id="student-fee-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "ALL" | "UNPAID" | "PAID")}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800"
        >
          <option value="ALL">All</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PAID">Paid</option>
        </select>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-600">Loading...</p>
      ) : !hasContent ? (
        <Card>
          <p className="text-sm text-slate-600">
            {selected
              ? `No issued fee statements yet for ${selected.displayName}.`
              : "No issued fee statements yet."}
          </p>
        </Card>
      ) : filteredStatements.length === 0 && boardUpdating.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600">No statements match this filter.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {boardUpdating.map((entry, index) => (
            <UpdatingCard key={`updating-${index}`} entry={entry} />
          ))}
          {filteredStatements.map((statement) => (
            <FeeStatementCard
              key={statement.id}
              statement={statement}
              onPaid={() => void load({ silent: true })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
