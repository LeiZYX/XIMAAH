"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { isCieExamBoard } from "@/lib/exam-boards/branch";

type ExamBoard = { id: string; code: string; name: string };
type ExamSeries = { id: string; name: string; year: number; examBoardId: string };
type OptionRow = {
  id: string;
  syllabusCode: string;
  syllabusTitle: string | null;
  optionCode: string;
  componentCodes: string[];
  carryForwardComponentCodes: string[];
  otherComponentCodes: string[];
  officialDescription: string | null;
  carryForwardMinRecords: number;
  carryForwardMaxRecords: number;
  disallowedSyllabusCodes: string[];
  subjectId: string | null;
  notes: string | null;
  active: boolean;
  asLevelOnly?: boolean;
  derivedRoute?: string;
  reviewStatus?: string;
  classificationSource?: string | null;
  classificationSourceVersion?: string | null;
  classificationSourceKind?: string | null;
  allowedPreviousSeries?: string[];
  reviewReasons?: string[];
  components?: Array<{
    code: string;
    title: string | null;
    kind: string;
    duration?: string | null;
    date?: string | null;
    session?: "AM" | "PM" | null;
    timetableStatus?: "OK" | "MISSING" | "NOT_SITTING";
  }>;
};

type PracticalVariantGroup = {
  syllabusCode: string;
  syllabusTitle: string | null;
  variants: Array<{
    code: string;
    title: string | null;
    duration: string | null;
    date: string | null;
    session: "AM" | "PM" | null;
    timetableStatus: "OK" | "MISSING" | "NOT_SITTING";
  }>;
};

function componentTypeLabel(kind: string) {
  if (kind === "CARRY_FORWARD") return "Carry Forward";
  if (kind === "OTHER") return "Other assessment";
  if (kind === "UNKNOWN") return "Unknown";
  return "Examination";
}

function examinationDateLabel(component: NonNullable<OptionRow["components"]>[number]) {
  if (component.kind !== "EXAMINATION") return "—";
  if (component.timetableStatus === "MISSING") return "Timetable Missing";
  return component.date ?? "—";
}

function optionHasMissingTimetable(row: OptionRow) {
  return Boolean(row.components?.some((component) => component.timetableStatus === "MISSING"));
}

function FragmentOptionRows({
  row,
  expanded,
  onToggle,
  onEdit,
  onToggleActive,
  onToggleComponent,
  onConfirm,
}: {
  row: OptionRow;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onToggleComponent: (componentCode: string, nextActive: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <tr className="border-b border-slate-100">
        <td className="px-2 py-2">
          <button
            type="button"
            className="rounded-md border border-slate-300 px-2 py-1 text-xs"
            onClick={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? "▾" : "▸"}
          </button>
        </td>
        <td className="px-2 py-2">{row.optionCode}</td>
        <td className="px-2 py-2">
          {row.componentCodes.join(", ")}
          {optionHasMissingTimetable(row) ? (
            <span className="mt-1 block text-xs text-amber-800">Timetable Missing</span>
          ) : null}
        </td>
        <td className="px-2 py-2">{row.derivedRoute ?? "UNKNOWN"}</td>
        <td className="px-2 py-2">
          {row.reviewStatus ?? "NEEDS_REVIEW"}
          {row.reviewReasons?.length ? (
            <span className="mt-1 block text-xs text-amber-800">{row.reviewReasons.join(" ")}</span>
          ) : null}
          {row.classificationSource ? (
            <span className="mt-1 block text-xs text-slate-500">
              {row.classificationSource}
              {row.classificationSourceVersion ? ` · ${row.classificationSourceVersion}` : ""}
            </span>
          ) : null}
        </td>
        <td className="px-2 py-2">{row.carryForwardComponentCodes?.join(", ") || "—"}</td>
        <td className="px-2 py-2">{row.otherComponentCodes?.join(", ") || "—"}</td>
        <td className="px-2 py-2">{row.disallowedSyllabusCodes.join(", ") || "—"}</td>
        <td className="px-2 py-2">{row.active ? "Yes" : "No"}</td>
        <td className="px-2 py-2">
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="rounded-md border border-slate-300 px-2 py-1 text-xs"
              onClick={onEdit}
            >
              Edit
            </button>
            <button
              type="button"
              className="rounded-md border border-slate-300 px-2 py-1 text-xs"
              onClick={onToggleActive}
            >
              {row.active ? "Deactivate" : "Activate"}
            </button>
          </div>
        </td>
        <td className="px-2 py-2">
          {row.reviewStatus === "NEEDS_REVIEW" ? (
            <button
              type="button"
              className="rounded-md border border-slate-300 px-2 py-1 text-xs"
              onClick={onConfirm}
            >
              Confirm
            </button>
          ) : (
            "—"
          )}
        </td>
      </tr>
      {expanded ? (
        <tr className="border-b border-slate-100 bg-slate-50">
          <td className="px-2 py-3" colSpan={11}>
            <table className="min-w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="px-2 py-1 font-medium">Code</th>
                  <th className="px-2 py-1 font-medium">Title</th>
                  <th className="px-2 py-1 font-medium">Type</th>
                  <th className="px-2 py-1 font-medium">Date</th>
                  <th className="px-2 py-1 font-medium">Session</th>
                  <th className="px-2 py-1 font-medium">Duration</th>
                  <th className="px-2 py-1 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {(row.components ?? []).map((component) => (
                  <tr key={component.code}>
                    <td className="px-2 py-1">{component.code}</td>
                    <td className="px-2 py-1">{component.title ?? "—"}</td>
                    <td className="px-2 py-1">{componentTypeLabel(component.kind)}</td>
                    <td className="px-2 py-1">{examinationDateLabel(component)}</td>
                    <td className="px-2 py-1">
                      {component.kind === "EXAMINATION" ? component.session ?? "—" : "—"}
                    </td>
                    <td className="px-2 py-1">{component.duration ?? "—"}</td>
                    <td className="px-2 py-1">
                      {component.kind === "EXAMINATION" ? (
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 px-2 py-1"
                            onClick={() => onToggleComponent(component.code, true)}
                          >
                            Enable options with this component
                          </button>
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 px-2 py-1"
                            onClick={() => onToggleComponent(component.code, false)}
                          >
                            Disable
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function splitCodes(value: string) {
  return value
    .split(/[,;\s]+/)
    .map((c) => c.trim())
    .filter(Boolean);
}

export function CieOptionsManager() {
  const [boards, setBoards] = useState<ExamBoard[]>([]);
  const [series, setSeries] = useState<ExamSeries[]>([]);
  const [examBoardId, setExamBoardId] = useState("");
  const [examSeriesId, setExamSeriesId] = useState("");
  const [options, setOptions] = useState<OptionRow[]>([]);
  const [practicalVariants, setPracticalVariants] = useState<PracticalVariantGroup[]>([]);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [syllabusCode, setSyllabusCode] = useState("");
  const [syllabusTitle, setSyllabusTitle] = useState("");
  const [optionCode, setOptionCode] = useState("");
  const [componentCodes, setComponentCodes] = useState("");
  const [carryForwardComponentCodes, setCarryForwardComponentCodes] = useState("");
  const [otherComponentCodes, setOtherComponentCodes] = useState("");
  const [officialDescription, setOfficialDescription] = useState("");
  const [carryForwardMinRecords, setCarryForwardMinRecords] = useState("");
  const [carryForwardMaxRecords, setCarryForwardMaxRecords] = useState("");
  const [disallowed, setDisallowed] = useState("");
  const [notes, setNotes] = useState("");
  const [active, setActive] = useState(true);
  const [asLevelOnly, setAsLevelOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [sourceKind, setSourceKind] = useState("OFFICIAL_SERIES");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceVersion, setSourceVersion] = useState("");

  useEffect(() => {
    fetch("/api/exam-boards")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: ExamBoard[]) => {
        const list = Array.isArray(data) ? data : [];
        const cie = list.filter((b) => isCieExamBoard(b.code, b.name));
        setBoards(cie);
        if (cie[0]) setExamBoardId(cie[0].id);
      })
      .catch(() => setBoards([]));
  }, []);

  useEffect(() => {
    if (!examBoardId) {
      setSeries([]);
      return;
    }
    fetch(`/api/exam-series?examBoardId=${encodeURIComponent(examBoardId)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: ExamSeries[]) => {
        const list = Array.isArray(data) ? data : [];
        setSeries(list);
        if (list[0]) setExamSeriesId(list[0].id);
        else setExamSeriesId("");
      })
      .catch(() => setSeries([]));
  }, [examBoardId]);

  const loadOptions = useCallback(async () => {
    if (!examSeriesId) {
      setOptions([]);
      setPracticalVariants([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/cie/options?examSeriesId=${encodeURIComponent(examSeriesId)}`,
      );
      const data = (await res.json()) as {
        options?: OptionRow[];
        practicalVariants?: PracticalVariantGroup[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Failed to load options");
      setOptions(data.options ?? []);
      setPracticalVariants(data.practicalVariants ?? []);
    } catch (err) {
      setOptions([]);
      setPracticalVariants([]);
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [examSeriesId]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  function resetForm() {
    setEditingId(null);
    setSyllabusCode("");
    setSyllabusTitle("");
    setOptionCode("");
    setComponentCodes("");
    setCarryForwardComponentCodes("");
    setOtherComponentCodes("");
    setOfficialDescription("");
    setCarryForwardMinRecords("");
    setCarryForwardMaxRecords("");
    setDisallowed("");
    setNotes("");
    setActive(true);
    setAsLevelOnly(false);
  }

  function startEdit(row: OptionRow) {
    setEditingId(row.id);
    setSyllabusCode(row.syllabusCode);
    setSyllabusTitle(row.syllabusTitle ?? "");
    setOptionCode(row.optionCode);
    setComponentCodes(row.componentCodes.join(", "));
    setCarryForwardComponentCodes(row.carryForwardComponentCodes.join(", "));
    setOtherComponentCodes(row.otherComponentCodes.join(", "));
    setOfficialDescription(row.officialDescription ?? "");
    setCarryForwardMinRecords(String(row.carryForwardMinRecords ?? ""));
    setCarryForwardMaxRecords(String(row.carryForwardMaxRecords ?? ""));
    setDisallowed(row.disallowedSyllabusCodes.join(", "));
    setNotes(row.notes ?? "");
    setActive(row.active);
    setAsLevelOnly(Boolean(row.asLevelOnly));
    setMessage(null);
    setError(null);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!examBoardId || !examSeriesId) return;
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/cie/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examBoardId,
          examSeriesId,
          optionId: editingId,
          rows: [
            {
              syllabusCode,
              syllabusTitle: syllabusTitle || null,
              optionCode,
              componentCodes: splitCodes(componentCodes),
              carryForwardComponentCodes: splitCodes(carryForwardComponentCodes),
              otherComponentCodes: splitCodes(otherComponentCodes),
              officialDescription: officialDescription || null,
              carryForwardMinRecords: carryForwardMinRecords
                ? Number(carryForwardMinRecords)
                : undefined,
              carryForwardMaxRecords: carryForwardMaxRecords
                ? Number(carryForwardMaxRecords)
                : undefined,
              disallowedSyllabusCodes: splitCodes(disallowed),
              notes: notes || null,
              active,
              asLevelOnly,
            },
          ],
        }),
      });
      const data = (await res.json()) as { error?: string; upserted?: number };
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      setMessage(
        editingId
          ? `Updated ${syllabusCode.trim().toUpperCase()}/${optionCode.trim().toUpperCase()}.`
          : `Saved ${data.upserted ?? 1} option(s).`,
      );
      resetForm();
      await loadOptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    }
  }

  async function setOptionActive(row: OptionRow, nextActive: boolean) {
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/cie/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-active",
          examSeriesId,
          optionId: row.id,
          active: nextActive,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not update option");
      setMessage(
        `${nextActive ? "Activated" : "Deactivated"} ${row.syllabusCode}/${row.optionCode}.`,
      );
      await loadOptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update option");
    }
  }

  async function setComponentActive(syllabus: string, componentCode: string, nextActive: boolean) {
    const verb = nextActive ? "Enable" : "Disable";
    const confirmed = window.confirm(
      `${verb} all ${syllabus} options that include component ${componentCode}?\nThis only changes Active. Review status and other option rules stay the same.`,
    );
    if (!confirmed) return;
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/cie/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-component-active",
          examSeriesId,
          syllabusCode: syllabus,
          componentCode,
          active: nextActive,
        }),
      });
      const data = (await res.json()) as { error?: string; updated?: number };
      if (!res.ok) throw new Error(data.error ?? "Could not update component options");
      setMessage(
        `${nextActive ? "Activated" : "Deactivated"} ${data.updated ?? 0} option(s) for ${syllabus} component ${componentCode}.`,
      );
      await loadOptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update component options");
    }
  }

  function toggleExpanded(optionId: string) {
    setExpandedIds((current) =>
      current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId],
    );
  }

  const syllabusGroups = useMemo(() => {
    const groups = new Map<string, OptionRow[]>();
    for (const row of options) {
      const list = groups.get(row.syllabusCode) ?? [];
      list.push(row);
      groups.set(row.syllabusCode, list);
    }
    return [...groups.entries()];
  }, [options]);

  const missingTimetableCount = useMemo(() => {
    const missing = new Set<string>();
    for (const row of options) {
      for (const component of row.components ?? []) {
        if (component.timetableStatus === "MISSING") {
          missing.add(`${row.syllabusCode}:${component.code}`);
        }
      }
    }
    return missing.size;
  }, [options]);

  const practicalVariantsBySyllabus = useMemo(() => {
    return new Map(practicalVariants.map((group) => [group.syllabusCode, group]));
  }, [practicalVariants]);

  async function setSyllabusActive(syllabus: string, nextActive: boolean) {
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/cie/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-syllabus-active",
          examSeriesId,
          syllabusCode: syllabus,
          active: nextActive,
        }),
      });
      const data = (await res.json()) as { error?: string; updated?: number };
      if (!res.ok) throw new Error(data.error ?? "Could not update syllabus");
      setMessage(
        `${nextActive ? "Activated" : "Deactivated"} ${data.updated ?? 0} option(s) for ${syllabus}.`,
      );
      await loadOptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update syllabus");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="CIE syllabus options"
        description="Maintain Cambridge Direct option catalogues per exam series. Students can only register options listed here."
      />

      <Card className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Exam board</span>
            <select
              value={examBoardId}
              onChange={(e) => setExamBoardId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Exam series</span>
            <select
              value={examSeriesId}
              onChange={(e) => setExamSeriesId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {series.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.year})
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          {editingId ? "Edit option" : "Add / update option"}
        </h2>
        <form onSubmit={handleSave} className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Syllabus code *</span>
            <input
              required
              value={syllabusCode}
              onChange={(e) => setSyllabusCode(e.target.value)}
              placeholder="0452"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Syllabus title</span>
            <input
              value={syllabusTitle}
              onChange={(e) => setSyllabusTitle(e.target.value)}
              placeholder="Accounting"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Option code *</span>
            <input
              required
              value={optionCode}
              onChange={(e) => setOptionCode(e.target.value)}
              placeholder="AY"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Component codes * (comma-separated)</span>
            <input
              required
              value={componentCodes}
              onChange={(e) => setComponentCodes(e.target.value)}
              placeholder="12, 02"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Carry-forward components</span>
            <input
              value={carryForwardComponentCodes}
              onChange={(e) => setCarryForwardComponentCodes(e.target.value)}
              placeholder="02"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Other assessment components</span>
            <input
              value={otherComponentCodes}
              onChange={(e) => setOtherComponentCodes(e.target.value)}
              placeholder="03"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Carry-forward min records</span>
            <input
              value={carryForwardMinRecords}
              onChange={(e) => setCarryForwardMinRecords(e.target.value)}
              placeholder="1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Carry-forward max records</span>
            <input
              value={carryForwardMaxRecords}
              onChange={(e) => setCarryForwardMaxRecords(e.target.value)}
              placeholder="1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-slate-600">Official description</span>
            <input
              value={officialDescription}
              onChange={(e) => setOfficialDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-slate-600">Disallowed syllabus codes</span>
            <input
              value={disallowed}
              onChange={(e) => setDisallowed(e.target.value)}
              placeholder="0510"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-slate-600">Notes</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <span className="text-slate-600">Active — students can register this option</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={asLevelOnly}
              onChange={(e) => setAsLevelOnly(e.target.checked)}
            />
            <span className="text-slate-600">AS Level only</span>
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
            >
              {editingId ? "Save changes" : "Save option"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
        {message ? <p className="mt-3 text-sm text-emerald-800">{message}</p> : null}
        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Import official option data</h2>
        <p className="text-sm text-slate-600">
          Paste JSON or CSV with syllabus, option, component code, official title, duration, and
          weighting. Classification uses those titles. A May 2027 series uses the June 2027 China
          Guide catalogue. Importing that official series file also deactivates option codes that
          are not in the guide. Existing Active / Inactive settings are kept. A syllabus that is
          not already offered in this series is imported as Inactive. November 2026 China data is
          not treated as the May 2027 catalogue.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Source kind</span>
            <select
              value={sourceKind}
              onChange={(e) => setSourceKind(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="OFFICIAL_SERIES">Official series guide</option>
              <option value="REFERENCE">Labelled reference dataset</option>
              <option value="FALLBACK_OTHER_SERIES">Fallback from another series</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Source label</span>
            <input
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="Guide to Making Entries"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Source version</span>
            <input
              value={sourceVersion}
              onChange={(e) => setSourceVersion(e.target.value)}
              placeholder="May 2027"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          rows={8}
          placeholder='{"syllabuses":[...]} or CSV with syllabusCode,optionCode,componentCode,title,duration,weighting'
          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
            onClick={() => {
              void (async () => {
                if (!examSeriesId || !importText.trim()) return;
                setMessage(null);
                setError(null);
                try {
                  const trimmed = importText.trim();
                  const body =
                    trimmed.startsWith("{") || trimmed.startsWith("[")
                      ? {
                          action: "import-official",
                          examBoardId,
                          examSeriesId,
                          catalogue: JSON.parse(trimmed),
                          sourceKind,
                          sourceLabel: sourceLabel || null,
                          sourceVersion: sourceVersion || null,
                        }
                      : {
                          action: "import-official",
                          examBoardId,
                          examSeriesId,
                          csv: trimmed,
                          sourceKind,
                          sourceLabel: sourceLabel || null,
                          sourceVersion: sourceVersion || null,
                        };
                  const res = await fetch("/api/cie/options", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                  });
                  const data = (await res.json()) as {
                    error?: string;
                    optionsUpserted?: number;
                    componentsUpserted?: number;
                    optionsDeactivated?: number;
                  };
                  if (!res.ok) throw new Error(data.error ?? "Import failed");
                  setMessage(
                    `Imported ${data.optionsUpserted ?? 0} option(s) and ${data.componentsUpserted ?? 0} component(s). Deactivated ${data.optionsDeactivated ?? 0} stale option(s).`,
                  );
                  await loadOptions();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Import failed");
                }
              })();
            }}
          >
            Import and classify
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            onClick={() => {
              void (async () => {
                if (!examSeriesId) return;
                setMessage(null);
                setError(null);
                try {
                  const res = await fetch("/api/cie/options", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "reclassify", examBoardId, examSeriesId }),
                  });
                  const data = (await res.json()) as { error?: string; updated?: number };
                  if (!res.ok) throw new Error(data.error ?? "Reclassify failed");
                  setMessage(`Reclassified ${data.updated ?? 0} option(s).`);
                  await loadOptions();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Reclassify failed");
                }
              })();
            }}
          >
            Reclassify from stored titles
          </button>
        </div>
      </Card>

      <Card className="space-y-4 overflow-x-auto">
        <h2 className="text-base font-semibold text-slate-900">
          Options in series {loading ? "(loading…)" : `(${options.length})`}
          {!loading && missingTimetableCount > 0
            ? ` · ${missingTimetableCount} examination component${missingTimetableCount === 1 ? "" : "s"} missing timetable`
            : ""}
        </h2>
        {syllabusGroups.map(([syllabusCode, rows]) => {
          const syllabusTitle = rows.find((row) => row.syllabusTitle)?.syllabusTitle;
          const syllabusActive = rows.some((row) => row.active);
          const variants = practicalVariantsBySyllabus.get(syllabusCode)?.variants ?? [];
          return (
            <div key={syllabusCode} className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {syllabusCode}
                    {syllabusTitle ? ` — ${syllabusTitle}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {rows.length} option{rows.length === 1 ? "" : "s"} ·{" "}
                    {rows.filter((row) => row.active).length} active
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                  onClick={() => void setSyllabusActive(syllabusCode, !syllabusActive)}
                >
                  {syllabusActive ? "Deactivate syllabus" : "Activate syllabus"}
                </button>
              </div>

              {variants.length >= 2 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                    Practical variants
                  </p>
                  <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                    {variants.map((variant) => (
                      <div key={variant.code} className="rounded-md border border-slate-200 bg-white p-2">
                        <p className="text-sm font-medium text-slate-900">
                          {variant.code}
                          {variant.title ? `  ${variant.title}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {variant.timetableStatus === "MISSING"
                            ? "Timetable Missing"
                            : [variant.date, variant.session].filter(Boolean).join("  ") || "—"}
                        </p>
                        {variant.duration ? (
                          <p className="text-xs text-slate-500">{variant.duration}</p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                            onClick={() => void setComponentActive(syllabusCode, variant.code, true)}
                          >
                            Enable options with {variant.code}
                          </button>
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                            onClick={() => void setComponentActive(syllabusCode, variant.code, false)}
                          >
                            Disable
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-medium"> </th>
                    <th className="px-2 py-2 font-medium">Option</th>
                    <th className="px-2 py-2 font-medium">Components</th>
                    <th className="px-2 py-2 font-medium">Route</th>
                    <th className="px-2 py-2 font-medium">Review</th>
                    <th className="px-2 py-2 font-medium">Carry forward</th>
                    <th className="px-2 py-2 font-medium">Other</th>
                    <th className="px-2 py-2 font-medium">Disallowed</th>
                    <th className="px-2 py-2 font-medium">Active</th>
                    <th className="px-2 py-2 font-medium">Actions</th>
                    <th className="px-2 py-2 font-medium">Confirm</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const expanded = expandedIds.includes(row.id);
                    return (
                      <FragmentOptionRows
                        key={row.id}
                        row={row}
                        expanded={expanded}
                        onToggle={() => toggleExpanded(row.id)}
                        onEdit={() => startEdit(row)}
                        onToggleActive={() => void setOptionActive(row, !row.active)}
                        onToggleComponent={(componentCode, nextActive) =>
                          void setComponentActive(row.syllabusCode, componentCode, nextActive)
                        }
                        onConfirm={() => {
                          void (async () => {
                            setMessage(null);
                            setError(null);
                            try {
                              const res = await fetch("/api/cie/options", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "confirm", optionId: row.id }),
                              });
                              const data = (await res.json()) as { error?: string };
                              if (!res.ok) throw new Error(data.error ?? "Confirm failed");
                              setMessage(`Confirmed ${row.syllabusCode}/${row.optionCode}.`);
                              await loadOptions();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Confirm failed");
                            }
                          })();
                        }}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
