import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

type GuideBase = "/admin" | "/exam-office";

function Step({
  n,
  title,
  href,
  children,
}: {
  n: number;
  title: string;
  href?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-white">
        {n}
      </span>
      <div>
        {href ? (
          <Link href={href} className="font-semibold text-indigo-700 hover:underline">
            {title}
          </Link>
        ) : (
          <p className="font-semibold text-slate-900">{title}</p>
        )}
        <p className="mt-0.5 text-sm text-slate-600">{children}</p>
      </div>
    </li>
  );
}

export function SetupGuideContent({ basePath = "/admin" }: { basePath?: GuideBase }) {
  const isAdmin = basePath === "/admin";
  const a = (path: string) => (isAdmin ? `/admin${path}` : null);
  const shared = (path: string) => `${basePath}${path}`;

  return (
    <div className="space-y-6">
      <Card className="border-indigo-100 bg-indigo-50/50">
        <p className="text-sm font-medium text-indigo-950">One-line setup order</p>
        <p className="mt-2 space-y-1 text-base leading-relaxed text-slate-800">
          <span className="block">
            <span className="font-semibold">Structure:</span> Board → Qualification → Subject → Paper
          </span>
          <span className="block">
            <span className="font-semibold">Time:</span> Series → Sessions
            <span className="text-slate-600"> (CIE: also import syllabus options)</span>
          </span>
          <span className="block">
            <span className="font-semibold">Operations:</span> Calendar Subjects → Registration
            Window → Fees → Board Submissions
          </span>
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">1. Structure</h2>
          <p className="mt-1 text-sm text-slate-600">What can be examined — stable catalogue.</p>
          <ol className="mt-4 space-y-3">
            <Step n={1} title="Exam Board" href={shared("/exam-boards")}>
              Exam board master data (Edexcel, AQA, CIE…).
            </Step>
            <Step n={2} title="Qualification" href={a("/qualifications") ?? undefined}>
              Belongs to a board (e.g. IAL Mathematics, Cambridge IGCSE).
            </Step>
            <Step n={3} title="Subject" href={a("/subjects") ?? undefined}>
              Belongs to a qualification. For CIE, subject code should match the syllabus code (e.g.
              0452).
            </Step>
            <Step n={4} title="Paper" href={a("/papers") ?? undefined}>
              Belongs to a subject — paper code/title stays stable across seasons. For CIE, paper
              codes map to Direct component numbers (e.g. 12, 02).
            </Step>
          </ol>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-slate-900">2. Time</h2>
          <p className="mt-1 text-sm text-slate-600">When each paper is sat — changes every season.</p>
          <ol className="mt-4 space-y-3">
            <Step n={1} title="Exam Series" href={a("/exam-series") ?? undefined}>
              An exam season for a board (e.g. Summer 2026 / Nov 2026).
            </Step>
            <Step n={2} title="Exam Sessions" href={a("/exam-sessions") ?? undefined}>
              Paper + Series + date/time. Same paper, different dates each season.
            </Step>
            <Step n={3} title="CIE syllabus options" href={shared("/cie-options")}>
              Cambridge only: for each series, maintain the Direct option catalogue (syllabus + option
              code + component list). Import the official June 2027 China Guide for a May 2027
              series so titles and option codes match that sitting, and old option codes from
              another series are deactivated. Expand an option to see each component’s title, type,
              duration, examination date, and AM/PM session. Carry forward and other assessment
              components do not show an examination date. If an examination component has no exam
              session, the page shows Timetable Missing. Syllabi with more than one Practical Test
              variant list those papers side by side. Edit an option, or set an option, a whole
              syllabus, or every option that includes a chosen component to Inactive if students
              should not register it. Component enable or disable only changes Active. Mark
              carry-forward and other assessment components on each option. Required before students
              can register by option.
            </Step>
          </ol>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-slate-900">3. Operations</h2>
          <p className="mt-1 text-sm text-slate-600">
            Calendar, registration, pricing, and board file submission.
          </p>
          <ol className="mt-4 space-y-3">
            {isAdmin ? (
              <Step n={1} title="Calendar Subjects" href="/admin/calendar-subjects">
                Choose which subjects/papers appear on the Assessment Calendar.
              </Step>
            ) : null}
            <Step
              n={isAdmin ? 2 : 1}
              title="Registration Window"
              href={shared("/registration-windows")}
            >
              Open registration for a series (optional included series). For CIE windows you can
              turn on subject-teacher confirmation (default off).
            </Step>
            <Step n={isAdmin ? 3 : 2} title="Fees" href={shared("/registration-windows")}>
              On the window Fees tab: one row per series subject; Normal / Late / High Late cost
              &amp; sales. Fees still follow paper registrations (CIE options expand to papers).
            </Step>
            <Step n={isAdmin ? 4 : 3} title="Board Submissions" href={shared("/board-submissions")}>
              Edexcel: Bulk Entries + Amendment. CIE: CIE Entries (preview, CSV, mark submitted) —
              not Pearson Bulk.
            </Step>
          </ol>
        </Card>
      </div>

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">How the pieces connect</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-700">
          <li>
            <span className="font-medium">Paper</span> is what is examined;{" "}
            <span className="font-medium">Exam Session</span> is that paper on a Series date/time.
          </li>
          <li>
            Students use <span className="font-medium">My Exam Registrations</span> with one tab per
            configured exam board. A board with no open window still shows its tab. Each tab has
            Quick Register and My Registration shortcuts that stay on screen while the page
            scrolls.
          </li>
          <li>
            <span className="font-medium">Edexcel / AQA:</span> students register for{" "}
            <span className="font-medium">Sessions</span> (papers) inside a Registration Window.
            On My Exam Registrations they can search by an open window, series, and subject, then
            Register one session at a time. Search results appear under Quick register, and Register
            opens that board&apos;s registration list. Calendar Add to list remains available.
          </li>
          <li>
            <span className="font-medium">CIE:</span> Quick register lets students search a{" "}
            <span className="font-medium">syllabus</span>, choose an Entry Option, then Register.
            Registration Guide on the right of Cambridge Quick register opens a centre dialog that
            asks what the student is taking, one question at a time, selects the matching option,
            and adds it to the open list after Register. A Level students choose how they will
            complete the qualification; previous AS series are shown with year and month.
            Practical paper variants are not chosen by the student. If more than one option still
            matches, the guide shows Pending EO Confirmation. Confirmation shows Matched Entry Option
            with the option code, then Entry Route, Examination Components, and Carry Forward. The
            student page shows that option’s components, with Examination
            and Carry forward listed separately. My Registration lists each syllabus separately, so
            two syllabi with the same subject name, such as 0478 and 9618 Computer Science, stay as
            separate entries. Carry-forward options collect this school or
            another centre’s centre number and candidate number. The Exams Office reviews those
            records before lock and billing. Sitting papers still expand to sessions for fees and
            timetables; carry-forward components do not appear on exam documents.
          </li>
          <li>
            Students open <span className="font-medium">My fee statements</span>, choose the same
            exam board tabs, then use Filter for All, Unpaid, or Paid within that board.
          </li>
          <li>
            <span className="font-medium">Fee rules</span> follow subjects that have Sessions in the
            window’s series. Sync after sessions exist; calendar subject ticks alone do not create
            fees.
          </li>
          <li>
            Board identity readiness differs by board: CIE needs centre + candidate number; Edexcel
            Bulk also needs UCI.
          </li>
        </ul>
      </Card>
    </div>
  );
}
