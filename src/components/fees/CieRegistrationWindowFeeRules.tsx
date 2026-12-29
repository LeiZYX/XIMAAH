"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { ListPagination } from "@/components/ui/ListPagination";
import { RegistrationWindowFeeToolbar } from "@/components/fees/RegistrationWindowFeeToolbar";
import { formatMoney, roundMoney, toNumber } from "@/lib/fees/money";
import { FEE_RULES_PAGE_SIZES } from "@/lib/pagination";
import { STAGE_CODE_OPTIONS } from "@/lib/registrations/stage-labels";

interface FeeRuleRow {
  id: string;
  entryType: string;
  costAmount?: number | string;
  salesAmount?: number | string | null;
  isActive: boolean;
  cieSyllabusCode?: string | null;
  cieOptionCode?: string | null;
  subject: { id?: string; code: string; name: string } | null;
}

interface ExchangeRateRow {
  id: string;
  baseCurrency: string;
  targetCurrency: string;
  rate: number | string;
  effectiveDate: string;
}

interface WindowInfo {
  id: string;
  title: string;
  examBoard: { id: string; code: string; name: string };
  examSeries: { id: string; name: string; year: number };
}

interface StageDraft {
  ruleId: string | null;
  costAmount: string;
  salesAmount: string;
  isActive: boolean;
}

interface OptionRowDraft {
  key: string;
  syllabusCode: string;
  optionCode: string;
  subjectName: string;
  stages: Record<string, StageDraft>;
  dirty: boolean;
  saving: boolean;
}

interface FormulaSettings {
  lateMultiplier: string;
  highLateMultiplier: string;
  salesMarkupPercent: string;
}

interface PrefillDraft {
  syllabusCode: string;
  normalCost: string;
  normalSales: string;
  lateCost: string;
  lateSales: string;
  highLateCost: string;
  highLateSales: string;
}

const DEFAULT_FORMULA: FormulaSettings = {
  lateMultiplier: "2",
  highLateMultiplier: "3",
  salesMarkupPercent: "20",
};

function salesFromCost(cost: number, markupPercent: number): number {
  return roundMoney(cost * (1 + markupPercent / 100));
}

function applyFormulaToStages(
  normalCost: number,
  settings: FormulaSettings,
): Record<string, { costAmount: string; salesAmount: string }> {
  const lateMult = Number(settings.lateMultiplier) || 0;
  const highMult = Number(settings.highLateMultiplier) || 0;
  const markup = Number(settings.salesMarkupPercent) || 0;
  const normal = roundMoney(normalCost);
  const late = roundMoney(normal * lateMult);
  const high = roundMoney(normal * highMult);
  return {
    NORMAL: { costAmount: String(normal), salesAmount: String(salesFromCost(normal, markup)) },
    LATE: { costAmount: String(late), salesAmount: String(salesFromCost(late, markup)) },
    HIGH_LATE: { costAmount: String(high), salesAmount: String(salesFromCost(high, markup)) },
  };
}

function emptyStages(): Record<string, StageDraft> {
  return Object.fromEntries(
    STAGE_CODE_OPTIONS.map((stage) => [
      stage.value,
      { ruleId: null, costAmount: "0", salesAmount: "0", isActive: true },
    ]),
  );
}

function buildRowsFromRules(rules: FeeRuleRow[]): OptionRowDraft[] {
  const groups = new Map<string, OptionRowDraft>();
  for (const rule of rules) {
    const syllabusCode = rule.cieSyllabusCode?.trim();
    const optionCode = rule.cieOptionCode?.trim();
    if (!syllabusCode || !optionCode) continue;
    const key = `${syllabusCode}:${optionCode}`;
    const existing = groups.get(key) ?? {
      key,
      syllabusCode,
      optionCode,
      subjectName: rule.subject?.name ?? syllabusCode,
      stages: emptyStages(),
      dirty: false,
      saving: false,
    };
    existing.stages[rule.entryType] = {
      ruleId: rule.id,
      costAmount: String(toNumber(rule.costAmount)),
      salesAmount: String(toNumber(rule.salesAmount)),
      isActive: rule.isActive,
    };
    groups.set(key, existing);
  }
  return [...groups.values()].sort((a, b) =>
    `${a.syllabusCode}${a.optionCode}`.localeCompare(`${b.syllabusCode}${b.optionCode}`),
  );
}

export function CieRegistrationWindowFeeRules({
  windowId,
  basePath,
  canConfigure = true,
  showCosts = true,
}: {
  windowId: string;
  basePath: "/admin/registration-windows" | "/exam-office/registration-windows";
  canConfigure?: boolean;
  showCosts?: boolean;
}) {
  const [windowInfo, setWindowInfo] = useState<WindowInfo | null>(null);
  const [rates, setRates] = useState<ExchangeRateRow[]>([]);
  const [rows, setRows] = useState<OptionRowDraft[]>([]);
  const [formula, setFormula] = useState<FormulaSettings>(DEFAULT_FORMULA);
  const [prefill, setPrefill] = useState<PrefillDraft>({
    syllabusCode: "",
    normalCost: "",
    normalSales: "",
    lateCost: "",
    lateSales: "",
    highLateCost: "",
    highLateSales: "",
  });
  const [rateForm, setRateForm] = useState({
    rate: "9.25",
    effectiveDate: new Date().toISOString().slice(0, 10),
  });
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [prefilling, setPrefilling] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(FEE_RULES_PAGE_SIZES[0]);
  const [initialSyncDone, setInitialSyncDone] = useState(false);

  const apiBase = `/api/registration-windows/${windowId}`;

  const load = useCallback(async () => {
    const [windowRes, rulesRes, ratesRes] = await Promise.all([
      fetch(`/api/registration-windows/${windowId}`),
      fetch(`${apiBase}/fee-rules`),
      fetch(`${apiBase}/exchange-rates`),
    ]);
    if (windowRes.ok) setWindowInfo(await windowRes.json());
    if (rulesRes.ok) setRows(buildRowsFromRules(await rulesRes.json()));
    if (ratesRes.ok) setRates(await ratesRes.json());
  }, [apiBase, windowId]);

  const syncSeriesOptions = useCallback(
    async (quiet = false) => {
      if (!canConfigure) return;
      setSyncing(true);
      if (!quiet) {
        setFeedback(null);
        setError(null);
      }
      try {
        const response = await fetch(`${apiBase}/fee-rules/sync-series-options`, { method: "POST" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Sync failed");
        await load();
        if (!quiet || data.created > 0) {
          setFeedback(
            data.created > 0
              ? `Synced series options: added ${data.created} fee rule(s) across ${data.options} option(s) (cost/sales default £0).`
              : `Series options already synced (${data.options} option(s)).`,
          );
        }
      } catch (syncError) {
        setError(syncError instanceof Error ? syncError.message : "Sync failed");
      } finally {
        setSyncing(false);
      }
    },
    [apiBase, canConfigure, load],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canConfigure || initialSyncDone) return;
    setInitialSyncDone(true);
    void syncSeriesOptions(true);
  }, [canConfigure, initialSyncDone, syncSeriesOptions]);

  const latestGbpToCny = rates.find((r) => r.baseCurrency === "GBP" && r.targetCurrency === "CNY");
  const syllabusCodes = useMemo(
    () => [...new Set(rows.map((row) => row.syllabusCode))].sort(),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      `${row.syllabusCode} ${row.optionCode} ${row.subjectName}`.toLowerCase().includes(q),
    );
  }, [rows, searchQuery]);

  const totalPages = filteredRows.length === 0 ? 0 : Math.ceil(filteredRows.length / pageSize);
  const paginatedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  function updateStage(rowKey: string, entryType: string, patch: Partial<StageDraft>) {
    setRows((current) =>
      current.map((row) =>
        row.key === rowKey
          ? {
              ...row,
              dirty: true,
              stages: { ...row.stages, [entryType]: { ...row.stages[entryType]!, ...patch } },
            }
          : row,
      ),
    );
  }

  async function persistRow(row: OptionRowDraft) {
    for (const stage of STAGE_CODE_OPTIONS) {
      const draft = row.stages[stage.value];
      if (!draft?.ruleId) continue;
      const response = await fetch(`${apiBase}/fee-rules/${draft.ruleId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          costCurrency: "GBP",
          costAmount: draft.costAmount || "0",
          markupType: "MANUAL",
          markupValue: null,
          salesCurrency: "GBP",
          salesAmount: draft.salesAmount || "0",
          isActive: draft.isActive,
          exchangeRateToCny: null,
        }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Failed to save ${stage.label}`);
      }
    }
  }

  async function saveRow(rowKey: string) {
    const row = rows.find((item) => item.key === rowKey);
    if (!row) return;
    setRows((current) =>
      current.map((item) => (item.key === rowKey ? { ...item, saving: true } : item)),
    );
    try {
      await persistRow(row);
      setRows((current) =>
        current.map((item) =>
          item.key === rowKey ? { ...item, saving: false, dirty: false } : item,
        ),
      );
      setFeedback(`Saved fees for ${row.syllabusCode} ${row.optionCode}.`);
    } catch (saveError) {
      setRows((current) =>
        current.map((item) => (item.key === rowKey ? { ...item, saving: false } : item)),
      );
      setError(saveError instanceof Error ? saveError.message : "Save failed");
    }
  }

  async function applyFormulaAndSaveRow(rowKey: string) {
    const current = rows.find((item) => item.key === rowKey);
    if (!current) return;
    const filled = applyFormulaToStages(toNumber(current.stages.NORMAL?.costAmount), formula);
    const applied: OptionRowDraft = {
      ...current,
      dirty: true,
      stages: Object.fromEntries(
        STAGE_CODE_OPTIONS.map((stage) => [
          stage.value,
          { ...current.stages[stage.value]!, ...filled[stage.value]! },
        ]),
      ),
    };
    try {
      await persistRow(applied);
      await load();
      setFeedback(`Applied formula and saved ${applied.syllabusCode} ${applied.optionCode}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Save failed");
    }
  }

  async function handlePrefill(event: FormEvent) {
    event.preventDefault();
    if (!canConfigure) return;
    setPrefilling(true);
    setError(null);
    try {
      const response = await fetch(`${apiBase}/fee-rules/prefill-cie-options`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          syllabusCode: prefill.syllabusCode || null,
          normalCost: prefill.normalCost || "0",
          normalSales: prefill.normalSales || "0",
          lateCost: prefill.lateCost || "0",
          lateSales: prefill.lateSales || "0",
          highLateCost: prefill.highLateCost || "0",
          highLateSales: prefill.highLateSales || "0",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Prefill failed");
      await load();
      setFeedback(
        `Prefill saved on ${data.options} option(s). Each option keeps its own copy and can still be edited.`,
      );
    } catch (prefillError) {
      setError(prefillError instanceof Error ? prefillError.message : "Prefill failed");
    } finally {
      setPrefilling(false);
    }
  }

  async function handleAddRate(event: FormEvent) {
    event.preventDefault();
    if (!canConfigure) return;
    const response = await fetch(`${apiBase}/exchange-rates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseCurrency: "GBP",
        targetCurrency: "CNY",
        rate: rateForm.rate,
        effectiveDate: rateForm.effectiveDate,
      }),
    });
    if (!response.ok) {
      setError("Failed to save exchange rate");
      return;
    }
    void load();
  }

  return (
    <div className="space-y-6">
      <RegistrationWindowFeeToolbar
        windowId={windowId}
        basePath={basePath.startsWith("/admin") ? "/admin" : "/exam-office"}
        feeRulesHref={`${basePath}/${windowId}/fees`}
      />

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Exchange rate (GBP → CNY)</h2>
            <p className="text-sm text-slate-600">
              Current:{" "}
              {latestGbpToCny
                ? `${latestGbpToCny.rate} (from ${latestGbpToCny.effectiveDate.slice(0, 10)})`
                : "Not configured"}
            </p>
          </div>
          {canConfigure ? (
            <form onSubmit={handleAddRate} className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Rate</span>
                <input
                  required
                  type="number"
                  step="0.0001"
                  value={rateForm.rate}
                  onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })}
                  className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Effective date</span>
                <input
                  required
                  type="date"
                  value={rateForm.effectiveDate}
                  onChange={(e) => setRateForm({ ...rateForm, effectiveDate: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
              >
                Save rate
              </button>
            </form>
          ) : null}
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">CIE option fee rules</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              One row per Cambridge syllabus option. Examination, carry forward, and other assessment
              are included in the option price. £0 means unconfigured and cannot be billed.
            </p>
          </div>
          {canConfigure ? (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncSeriesOptions(false)}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {syncing ? "Syncing…" : "Sync series options"}
            </button>
          ) : null}
        </div>

        {feedback ? <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{feedback}</p> : null}
        {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}

        {canConfigure ? (
          <form onSubmit={handlePrefill} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Prefill option prices</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Enter one set of Normal / Late / High Late cost and sales. Apply copies those amounts
                onto each matching option. Leave syllabus blank to prefill the whole series.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Syllabus</span>
                <select
                  value={prefill.syllabusCode}
                  onChange={(e) => setPrefill({ ...prefill, syllabusCode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Whole series</option>
                  {syllabusCodes.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ["normalCost", "Normal cost"],
                  ["normalSales", "Normal sales"],
                  ["lateCost", "Late cost"],
                  ["lateSales", "Late sales"],
                  ["highLateCost", "High Late cost"],
                  ["highLateSales", "High Late sales"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="text-sm">
                  <span className="mb-1 block text-slate-600">{label} (£)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={prefill[key]}
                    onChange={(e) => setPrefill({ ...prefill, [key]: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={prefilling || rows.length === 0}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {prefilling ? "Applying…" : "Apply prefill"}
            </button>
          </form>
        ) : null}

        {canConfigure ? (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Pricing formula</h3>
            <p className="text-xs text-slate-600">
              Optional: Late / High Late cost from Normal × multipliers; each stage’s sales = cost + %.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Late = Normal ×</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formula.lateMultiplier}
                  onChange={(e) => setFormula({ ...formula, lateMultiplier: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">High Late = Normal ×</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formula.highLateMultiplier}
                  onChange={(e) => setFormula({ ...formula, highLateMultiplier: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Sales = Cost + %</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formula.salesMarkupPercent}
                  onChange={(e) => setFormula({ ...formula, salesMarkupPercent: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
          </div>
        ) : null}

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search syllabus or option…"
          className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          {rows.length === 0 ? (
            <div className="space-y-2 px-4 py-10 text-center text-sm text-slate-600">
              <p>No CIE option fee rules yet.</p>
              <p className="text-slate-500">Import CIE options for this series, then click Sync series options.</p>
            </div>
          ) : (
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-3">Option</th>
                  {STAGE_CODE_OPTIONS.map((stage) => (
                    <th key={stage.value} className="px-3 py-3">
                      {stage.label.replace(" Entry", "")}
                      {showCosts ? " cost / sales" : " sales"}
                    </th>
                  ))}
                  {canConfigure ? <th className="px-3 py-3">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {paginatedRows.map((row) => (
                  <tr key={row.key} className={`border-t border-slate-100 ${row.dirty ? "bg-amber-50/40" : ""}`}>
                    <td className="px-3 py-3 align-top">
                      <p className="font-semibold text-slate-900">
                        {row.syllabusCode} {row.optionCode}
                      </p>
                      <p className="text-slate-700">{row.subjectName}</p>
                    </td>
                    {STAGE_CODE_OPTIONS.map((stage) => {
                      const draft = row.stages[stage.value]!;
                      return (
                        <td key={stage.value} className="px-3 py-3 align-top">
                          {canConfigure ? (
                            <div className="space-y-1">
                              {showCosts ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={draft.costAmount}
                                  onChange={(e) =>
                                    updateStage(row.key, stage.value, { costAmount: e.target.value })
                                  }
                                  className="w-24 rounded border border-slate-300 px-2 py-1 text-sm"
                                />
                              ) : null}
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={draft.salesAmount}
                                onChange={(e) =>
                                  updateStage(row.key, stage.value, { salesAmount: e.target.value })
                                }
                                className="w-24 rounded border border-slate-300 px-2 py-1 text-sm font-medium"
                              />
                            </div>
                          ) : (
                            <p className="font-semibold text-slate-900">
                              {formatMoney(toNumber(draft.salesAmount), "GBP")}
                            </p>
                          )}
                        </td>
                      );
                    })}
                    {canConfigure ? (
                      <td className="px-3 py-3 align-top">
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => void applyFormulaAndSaveRow(row.key)}
                            className="text-left text-sm text-indigo-600 hover:underline"
                          >
                            Apply & save
                          </button>
                          <button
                            type="button"
                            disabled={!row.dirty || row.saving}
                            onClick={() => void saveRow(row.key)}
                            className="rounded bg-indigo-600 px-2 py-1 text-left text-xs font-medium text-white disabled:opacity-40"
                          >
                            {row.saving ? "Saving…" : row.dirty ? "Save row" : "Saved"}
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {filteredRows.length > 0 ? (
          <ListPagination
            page={page}
            pageSize={pageSize}
            total={filteredRows.length}
            totalPages={totalPages}
            itemLabel="options"
            pageSizes={FEE_RULES_PAGE_SIZES}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </Card>
    </div>
  );
}
