"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { CieOptionRegistrationForm } from "@/components/registrations/CieOptionRegistrationForm";
import { CieRegistrationGuideModal } from "@/components/registrations/CieRegistrationGuideModal";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { isStudentQuickRegisterWindowOpen } from "@/lib/registrations/student-groups";

type OpenWindow = {
  id: string;
  title: string;
  status?: string;
  studentState?: string;
  studentSelfRegistrationEnabled?: boolean;
  studentRegistrationOpenAt?: string;
  studentRegistrationCloseAt?: string;
  examBoard: { code: string; name: string };
};

interface StudentCieRegistrationPanelProps {
  onChanged?: () => void;
  onRegistered?: () => void;
  active?: boolean;
}

export function StudentCieRegistrationPanel({
  onChanged,
  onRegistered,
  active = true,
}: StudentCieRegistrationPanelProps) {
  const [windows, setWindows] = useState<OpenWindow[]>([]);
  const [windowId, setWindowId] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const loadWindows = useCallback(async () => {
    const res = await fetch("/api/registration-windows?scope=student&allYears=true");
    if (!res.ok) {
      setWindows([]);
      setLoaded(true);
      return;
    }
    const data = (await res.json()) as OpenWindow[];
    const list = Array.isArray(data) ? data : [];
    const cie = list.filter(
      (w) =>
        isCieExamBoard(w.examBoard?.code ?? "", w.examBoard?.name) &&
        isStudentQuickRegisterWindowOpen(w),
    );
    setWindows(cie);
    setWindowId((current) =>
      cie.some((window) => window.id === current) ? current : (cie[0]?.id ?? ""),
    );
    setLoaded(true);
  }, []);

  useEffect(() => {
    void loadWindows();
  }, [loadWindows]);

  useEffect(() => {
    if (active) void loadWindows();
  }, [active, loadWindows]);

  if (!loaded) {
    return (
      <Card>
        <p className="text-sm text-slate-600">Loading Cambridge registration...</p>
      </Card>
    );
  }

  if (windows.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-600">No registration window is currently available.</p>
      </Card>
    );
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Quick register</h2>
          <p className="text-sm text-slate-600">
            Choose a registration window, search a syllabus, choose an entry option, then Register.
            Carry-forward options ask whether you have previous results. Registration Guide asks
            what you are taking and selects the matching option.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="shrink-0 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-100"
        >
          Registration Guide
        </button>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Registration window</span>
        <select
          value={windowId}
          onChange={(e) => setWindowId(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {windows.map((w) => (
            <option key={w.id} value={w.id}>
              {w.title}
            </option>
          ))}
        </select>
      </label>

      {windowId ? (
        <CieOptionRegistrationForm
          registrationWindowId={windowId}
          variant="student"
          onSuccess={() => {
            onChanged?.();
            onRegistered?.();
          }}
        />
      ) : null}

      {guideOpen ? (
        <CieRegistrationGuideModal
          windows={windows}
          initialWindowId={windowId}
          onClose={() => setGuideOpen(false)}
          onRegistered={() => {
            setGuideOpen(false);
            onChanged?.();
            onRegistered?.();
          }}
        />
      ) : null}
    </Card>
  );
}
