export const PRODUCT_NAME = "XIMA Assessment Hub";

export interface ReleaseNote {
  version: string;
  releaseDate: string;
  summary: string;
  changes: string[];
  bugFixes?: string[];
  knownIssues?: string[];
}

export const CURRENT_VERSION = "1.8.10";

export const releaseNotes: ReleaseNote[] = [
  {
    version: "1.8.10",
    releaseDate: "2026-12-31",
    summary:
      "CIE Options now shows each option's component timetable details and lets staff enable or disable options by component.",
    changes: [
      "CIE Options groups entries by syllabus, and each option can expand to show component code, title, type, duration, examination date, and AM/PM session",
      "Carry forward and other assessment components are marked as such and do not show an examination date",
      "Examination components without a matching exam session show Timetable Missing",
      "Syllabi with more than one Practical Test variant list those papers side by side with their dates and sessions",
      "Staff can enable or disable every option in a syllabus that includes a chosen component; this only changes Active",
    ],
  },
  {
    version: "1.8.9",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge Registration Guide confirmation now shows the matched Entry Option code at the top of the confirmation card.",
    changes: [
      "Registration Guide confirmation shows Matched Entry Option with the large option code, then Entry Route, Examination Components, and Carry Forward",
      "The matched option code appears at the top of the confirmation card",
      "Registration Guide confirmation lists the matched option details for review before Register",
    ],
  },
  {
    version: "1.8.8",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge Registration Guide now asks how the student will complete A Level, then confirms previous-result eligibility separately.",
    changes: [
      "Registration Guide asks how the student would like to complete A Level, and only shows entry routes that remaining options actually support",
      "Best of Both asks which eligible previous AS series the student has, using the full year and month, and Staged shows the same dated series labels",
      "Students are no longer asked to choose a practical paper variant; if more than one option still matches, the guide shows Pending EO Confirmation and does not submit a registration",
      "If no option matches, the guide asks the student to review answers or start again. The confirmation page shows qualification, route, components, dates, carry-forward details, and Fee to be confirmed when CIE fees are not configured",
    ],
  },
  {
    version: "1.8.7",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge My Registration lists each syllabus separately, even when two syllabi share a subject name.",
    changes: [
      "Cambridge My Registration groups papers by syllabus code, so 0478 Computer Science and 9618 Computer Science appear as separate entries",
      "Each Cambridge syllabus keeps its own option label and Withdraw action",
    ],
  },
  {
    version: "1.8.6",
    releaseDate: "2026-12-30",
    summary:
      "CIE Options can edit an option and set an option or a whole syllabus to Active or Inactive.",
    changes: [
      "On CIE Options, staff can edit an existing option, including component codes, carry-forward marks, and whether it is Active",
      "Staff can deactivate or activate one option, or every option for a syllabus, so subjects the school does not offer stay hidden from students",
      "Official catalogue import keeps existing Active or Inactive settings, and imports a syllabus that is not already offered as Inactive",
    ],
  },
  {
    version: "1.8.5",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge May 2027 option catalogues can be repaired from the official June 2027 China Guide, including titles and current option codes.",
    changes: [
      "The official June 2027 China Zone 5 option and component catalogue is available for import into a Cambridge series",
      "Importing that official catalogue writes component titles, updates option combinations, and deactivates option codes that are not in the guide",
      "CIE Options import describes that a May 2027 series uses the June 2027 China catalogue",
    ],
  },
  {
    version: "1.8.4",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge Registration Guide now asks step-by-step questions such as AS Level or A Level, and whether previous AS results will be used.",
    changes: [
      "After a syllabus is chosen, Registration Guide asks Question 1, Question 2, and later questions in order, instead of listing option combinations first",
      "The guide can still choose the matching option when official component titles or stored entry routes are missing",
    ],
    bugFixes: [
      "Registration Guide no longer skips the AS / A Level and previous-result questions for syllabi such as 9618",
    ],
  },
  {
    version: "1.8.3",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge Quick register adds Registration Guide, which asks what the student is taking and registers the matching entry option.",
    changes: [
      "On the Cambridge tab, Quick register has a Registration Guide button on the right; it opens a dialog in the centre of the screen",
      "Registration Guide asks student questions such as AS or A Level, Core or Extended, and previous AS series, then shows the matching option's components for checking",
      "After a successful Register, the option is added to the open Cambridge registration list and the dialog closes",
    ],
  },
  {
    version: "1.8.2",
    releaseDate: "2026-12-30",
    summary:
      "Quick Register and My Registration shortcuts on My Exam Registrations stay visible while the page scrolls.",
    changes: [
      "On each exam board tab, Quick Register and My Registration stay on screen while students scroll, so they can jump back after opening My Registration",
      "The shortcut for the section currently in view is highlighted",
    ],
  },
  {
    version: "1.8.1",
    releaseDate: "2026-12-30",
    summary:
      "My Exam Registrations adds Quick Register and My Registration shortcuts on each exam board tab, and Cambridge uses the same Quick register layout.",
    changes: [
      "Each exam board tab on My Exam Registrations has Quick Register and My Registration shortcuts that jump to the quick register form or the latest registration list",
      "Quick register lists only currently open registration windows; search results appear under the form, and Register opens that board's open registration list",
      "Switching exam board tabs clears the current search and results",
      "Cambridge student registration uses the Quick register heading and the same layout as Edexcel and AQA; registration cards no longer show Edit Registration",
    ],
  },
  {
    version: "1.8.0",
    releaseDate: "2026-12-30",
    summary:
      "My Exam Registrations and My fee statements now use exam board tabs, with subject-search quick registration for Pearson Edexcel and Oxford AQA.",
    changes: [
      "My Exam Registrations keeps that title and shows a tab for each configured exam board, including Pearson Edexcel, Cambridge (CIE), and Oxford AQA",
      "Each board tab lists that board's Open, Closed, and Locked registrations; a board with no open window still has a tab and an empty registration area",
      "Pearson Edexcel and Oxford AQA students can search by registration window, series, and subject, then register one exam session at a time from My Exam Registrations",
      "Edexcel and AQA registration cards keep View My Calendar, Remove, lock, print, and adjustment actions; Edit Registration is no longer shown on those cards",
      "Cambridge registration on the student page uses Entry Option, shows only that option's components by default, and lists Examination and Carry forward separately",
      "Cambridge student dates show the exam day and start time when known, and IGCSE options no longer show Unclassified or A Level routes",
      "My fee statements keeps that title, adds the same exam board tabs above Filter, and still filters All, Unpaid, and Paid within the current board",
    ],
  },
  {
    version: "1.7.0",
    releaseDate: "2026-12-30",
    summary:
      "Cambridge registration now follows each option's own Linear, Staged, Best of Both, or AS Level route, with previous-result checks for carry forward.",
    changes: [
      "Students choose a syllabus and one option; the route is identified from that option and shown in a guide with papers sat this series and any carry-forward titles",
      "Each Cambridge component lists the same code, official title when known, and Examination, Carry forward, or Other assessment label on every option",
      "Carry-forward options ask whether the student has previous results; No means they must choose an option that does not carry forward",
      "This school carry forward uses the CIE board centre number and the student's CIE candidate number, without asking the student to type them",
      "If those numbers are missing, registration explains that the Exams Office must fill in the CIE board centre number and/or the student's CIE candidate number",
      "Best of Both needs at least one valid previous AS result; first phase still stores one previous centre and candidate record",
      "CIE Option Management shows the auto-classified route first, and options that need Exams Office confirmation stay hidden from students until confirmed",
      "CIE entries export includes Previous Centre Number and Previous Candidate Number for carry-forward entries",
    ],
  },
  {
    version: "1.6.0",
    releaseDate: "2026-12-29",
    summary:
      "Cambridge fees are charged once per registered syllabus option, with Normal, Late, and High Late prices on each option.",
    changes: [
      "Cambridge registration windows list fee rules by syllabus option instead of by paper",
      "Staff can sync series options at £0, prefill one set of prices by syllabus or the whole series, then edit any option",
      "Fee statements, previews, summaries, and exports show one Cambridge line per option, including the option code, component list, and fee stage",
      "Carry forward and other assessment are included in the option price; Candidate Registration Fee is not added to Cambridge statements",
      "Cambridge withdrawal refunds use the option statement amount and the window stage refund percent",
    ],
  },
  {
    version: "1.5.8",
    releaseDate: "2026-12-29",
    summary:
      "Registered CIE options now show the option code and its component numbers, with Withdraw as the only drop action.",
    changes: [
      "A registered Cambridge syllabus lists the chosen option code under the subject name",
      "The option code is followed by every component number that belongs to that option, including carry-forward and other assessment components",
      "CIE paper rows no longer show Selected or a per-paper Remove button; Withdraw remains on the option header",
    ],
  },
  {
    version: "1.5.7",
    releaseDate: "2026-12-29",
    summary: "CIE syllabus options can be marked from the official Cambridge carry-forward component lists.",
    changes: [
      "CIE option catalogue carry-forward and other assessment marks follow the official November 2026 China option list",
      "Timed papers, including 9618 Paper 4 Practical, stay examination components and still need Exam Sessions",
    ],
  },
  {
    version: "1.5.6",
    releaseDate: "2026-12-29",
    summary: "CIE registration only requires exam sessions for examination components.",
    changes: [
      "CIE option registration no longer looks for Exam Sessions on carry-forward or other assessment components",
      "If examination papers are still missing sessions, registration explains that those papers need sessions in the series",
    ],
  },
  {
    version: "1.5.5",
    releaseDate: "2026-12-29",
    summary:
      "CIE options can mark carry-forward components; registration records centre and candidate numbers for Exams Office review.",
    changes: [
      "CIE option catalogue can mark examination, carry-forward, and other assessment components",
      "CIE registration no longer offers Register with Cash-In",
      "Carry-forward options collect this school automatically, or another centre’s centre number and candidate number",
      "The Exams Office reviews carry-forward records; lock and fee statements wait until review is complete",
      "Carry-forward components are left off exam documents and sitting lists",
    ],
  },
  {
    version: "1.5.4",
    releaseDate: "2026-12-29",
    summary: "CIE registration shows option combinations as tabs.",
    changes: [
      "CIE registration shows syllabus combinations as tabs instead of a radio list",
      "Combination tabs show the option name only; hover to see the paper numbers",
    ],
  },
  {
    version: "1.5.3",
    releaseDate: "2026-12-29",
    summary:
      "CIE registration uses a searchable syllabus and option combinations; students can register with a cash-in record.",
    changes: [
      "CIE registration lets students search a syllabus, pick an option combination, and see which components belong to that combination",
      "Students can Register or Register with Cash-In; cash-in is recorded on the syllabus and is not billed at registration",
      "Registered CIE syllabuses show Cash In when cash-in was selected, and Withdraw on the syllabus row",
      "Withdraw and paper Remove both withdraw the whole CIE syllabus, and only while the registration window still allows changes",
      "Setup guide describes the new CIE syllabus and combination registration flow",
    ],
  },
  {
    version: "1.5.2",
    releaseDate: "2026-09-24",
    summary:
      "CIE registration can compose options, use the calendar, and staff can assist; option catalogue has an admin page.",
    changes: [
      "Students can select a CIE option or compose components until they match a valid option",
      "Calendar opens CIE option registration for Cambridge sessions; remove withdraws the whole syllabus",
      "Staff assisted registration for CIE windows uses the same option flow",
      "Admin and Exam Office can maintain CIE syllabus options per exam series",
      "Cambridge late adjustments and teacher single-paper change requests are blocked in favour of complete options",
    ],
  },
  {
    version: "1.5.1",
    releaseDate: "2026-09-23",
    summary: "Setup guide covers Cambridge option catalogue and CIE Entries submission.",
    changes: [
      "Setup guide adds CIE syllabus options after Exam Sessions, and Board Submissions with CIE vs Edexcel channels",
    ],
  },
  {
    version: "1.5.0",
    releaseDate: "2026-09-22",
    summary:
      "Cambridge (CIE) registration by syllabus option, optional subject-teacher confirmation, and CIE Entries export.",
    changes: [
      "Students can register CIE by choosing a syllabus option (components are added together)",
      "CIE registration windows can require subject-teacher confirmation before an entry is active",
      "Board Submissions shows CIE Entries (preview, CSV export, mark submitted) instead of Pearson Bulk for Cambridge windows",
      "Board Submissions missing-identity count for CIE checks candidate number only (not UCI)",
      "Exams Office can import CIE syllabus option catalogues per exam series",
    ],
  },
  {
    version: "1.4.7",
    releaseDate: "2026-09-20",
    summary: "Fee Summary class tabs show how many students in each class have paid.",
    changes: [
      "Class filters show candidate count and paid count, for example Class 1 33 (12)",
    ],
  },
  {
    version: "1.4.6",
    releaseDate: "2026-09-20",
    summary: "Admin can turn student login off from Feature switches.",
    changes: [
      "Settings → Feature switches adds Allow student login (Admin only)",
      "When off, students cannot sign in or reset passwords, and open student sessions end on the next visit",
    ],
  },
  {
    version: "1.4.5",
    releaseDate: "2026-09-20",
    summary:
      "Fee statement regenerate and reprice can save as draft first; discard draft without changing the issued bill.",
    changes: [
      "Regenerate and Reprice ask whether to Issue now or Save as draft; drafts stay office-only while the current issued statement remains for students",
      "Reprice draft previews the new stage prices; Normal / Late / High Late on the registration update only when you Issue",
      "Batch reprice splits into draft and issue. Discard draft removes the draft only",
    ],
  },
  {
    version: "1.4.4",
    releaseDate: "2026-09-20",
    summary: "Fee Summary shows total to collect and splits paid into online and offline.",
    changes: [
      "Total to collect is the sum of current fee totals, not the remaining balance",
      "Paid is split into Paid online and Paid offline, each with the share of the total. Unpaid is total minus paid",
    ],
  },
  {
    version: "1.4.3",
    releaseDate: "2026-09-20",
    summary:
      "Unpaid subject removals no longer create cash refunds, and fee statements show removals in history and print.",
    changes: [
      "If nothing has been collected, removing a subject sets Refund due to £0. Amount due is only the subjects still on the statement",
      "Statement History shows subject removals, including on the regenerated statement. Print and preview list removed subjects as cash refund due or not charged",
      "Offline Refunds can filter “Not charged — nothing collected”. Fee Statements only pins the statement number and name on the left while scrolling",
    ],
  },
  {
    version: "1.4.2",
    releaseDate: "2026-09-19",
    summary: "Fee statement rows keep the name and actions in view while you scroll sideways.",
    changes: [
      "On Fee Statements, the statement number and candidate stay pinned on the left, and the row actions stay pinned on the right",
    ],
  },
  {
    version: "1.4.1",
    releaseDate: "2026-09-19",
    summary: "Change password says why Save failed.",
    changes: [
      "A failed password change now says the actual reason, such as the current password is wrong, the two new passwords do not match, or the new password is missing a letter or a number",
    ],
  },
  {
    version: "1.4.0",
    releaseDate: "2026-09-19",
    summary: "Finance is its own role, and All Users shows what Admin, Exam Officer, and Finance can do.",
    changes: [
      "Finance signs in to /finance. The sidebar is fee statements, offline refunds, fee summary, fee details, exports, and fee reports",
      "Admin and Finance record refunds. Exam Officer can view refund due, but cannot record a refund or open the Offline Refunds form",
      "Admin and Exam Officer can reprice by the current fee stage. Finance cannot, and cannot open fee rules",
      "All Users can create an Admin, Exam Officer, or Finance account. The permission table sits next to the role selector",
    ],
  },
  {
    version: "1.3.10",
    releaseDate: "2026-09-19",
    summary: "Login Logs for Admin and Exam Officer, separate from fee audit logs.",
    changes: [
      "Audit Logs sidebar adds Login Logs for successful sign-in, failed sign-in, and logout",
      "Search matches English, Chinese, pinyin, and email. Failed tries from the same IP and login name within one minute stay one row",
      "Success and logout are kept for two years. Failures are kept for 90 days",
    ],
  },
  {
    version: "1.3.9",
    releaseDate: "2026-09-19",
    summary: "Refund status says No refund, and Regenerate asks before it runs.",
    changes: [
      "Fee statement refund status “无需退费” is now “No refund”",
      "Regenerate on a fee statement row asks for confirmation before issuing a revised statement",
    ],
  },
  {
    version: "1.3.8",
    releaseDate: "2026-09-19",
    summary: "Record exam refunds by hand, without changing the fee statement status.",
    changes: [
      "Fee Statements list shows Refund due and a refund status (待退, 部分已退, 已退完, 无需退费). Statement Status and Payment stay as they are",
      "Record refund stores an original-channel or offline refund, with date, external reference, and a cap against money already collected",
      "Withdrawal credit is reduced as refunds are recorded. History shows Refund recorded, and the action is audited",
    ],
  },
  {
    version: "1.3.7",
    releaseDate: "2026-09-19",
    summary: "Fee statement history: generated, payment orders, online pay, and who marked paid.",
    changes: [
      "Each fee statement keeps an activity timeline: generated, issued, payment orders, paid online, marked paid offline, and revisions",
      "Fee Statements batch table History icon opens that timeline, including who acted and when",
      "Existing statements, orders, and offline-paid audit rows are backfilled into the timeline",
    ],
  },
  {
    version: "1.3.6",
    releaseDate: "2026-09-18",
    summary:
      "Fee Statements: icon row actions, Paid Online/Offline/Covered column, and audited mark-paid offline.",
    changes: [
      "Fee Statements batch table Actions use icon buttons with hover tooltips (Regenerate, Reprice, Mark as paid, Preview, Print)",
      "New Payment column shows Unpaid or Paid · Online / Offline / Covered via paymentSettlement (auto-set on pay, mark-paid, or zero-due generate)",
      "Mark as paid (offline) for Issued statements: closes open QR orders, writes FeeAuditLog, and sends the Fee statement paid email",
    ],
  },
  {
    version: "1.3.5",
    releaseDate: "2026-09-18",
    summary:
      "Fee Statements row actions with tooltips; batch feedback as bottom toast; Fee Summary expand/export; board-confirmed UCI fee removal.",
    changes: [
      "Fee Statements batch table: each row has Regenerate, Reprice by current fee stage, Preview, and Print with hover tooltips",
      "Fee Statements batch/row success and error tips use Registration Window-style floating bottom toast with Dismiss",
      "Fee Summary: expand a student row for fee line items; export Summary and Details as separate CSV/XLSX",
      "Registration Adjustment: Candidate Registration Fee can be removed when UCI is board-confirmed (trailing letter)",
    ],
  },
  {
    version: "1.3.4",
    releaseDate: "2026-09-18",
    summary:
      "Student fee statements with line items and UCI identity; Fee Summary student view; simpler registration-fee adjustment reason.",
    changes: [
      "My Exam Registrations and My fee statements show the Student portal Signed-in-as block, including UCI Center no. and UCI no.",
      "My fee statements list each fee line (name and GBP) plus Fee total; issued time sits under the status badge as YYYY-MM-DD HH:mm:ss",
      "Fee Summary: Overview-style Internal/External filters, grade dropdown and class pills, per-student rows without CNY",
      "Fee statement batch table shows Generated time",
      "Registration Adjustment Panel: one Adjustment reason covers exam changes and Candidate Registration Fee add/remove (no second reason box)",
      "Registration workspace success/error tips use Fee rules-style green/red dismissible banners",
    ],
  },
  {
    version: "1.3.3",
    releaseDate: "2026-09-09",
    summary:
      "Edexcel Candidate Registration Fee: External included; provisional UCI (no trailing letter) can still add the fee.",
    changes: [
      "Staff create/register modals auto-include Candidate Registration Fee in the preview when UCI is empty or has no trailing letter",
      "Billing Preview shows exam entries only (Candidate Registration Fee stays in its own section to avoid a duplicate card)",
      "External Edexcel registrations auto-add Candidate Registration Fee when UCI is empty or has no trailing letter (empty External UCI is not auto-allocated yet)",
      "Removing all subjects auto-removes the registration fee; imported/pre-existing UCI is kept; system-allocated Internal provisional UCI is cleared",
      "Staff UI blocks Add Candidate Registration Fee only for board-confirmed UCI (trailing letter), not for provisional numbers",
    ],
  },
  {
    version: "1.3.2",
    releaseDate: "2026-09-06",
    summary: "Exam Documents: Desk Labels preview and print for exam room seating.",
    changes: [
      "Exam Room Documents → Desk Labels: printable seat cards with name, Cand No, UCI, paper, room, and time (seat order matches Seating Plan)",
      "Candidate Labels print is enabled (removed from coming-soon block)",
    ],
  },
  {
    version: "1.3.1",
    releaseDate: "2026-09-06",
    summary:
      "One-shot External candidate CSV import with profile fields plus UCI and board Candidate Number.",
    changes: [
      "Candidates → Import / Export: External rows (candidateType=EXTERNAL) create or update the person and Board identity in one CSV",
      "Supports chineseName, surname/given pinyin (or first/last name), gender, DOB, ID, examBoard, centreNumber, uci, boardCandidateNumber, and friendly header aliases",
      "Download External sample CSV from the import page; re-import matches by externalId, Assessment Hub number, or ID/passport",
    ],
  },
  {
    version: "1.3.0",
    releaseDate: "2026-09-05",
    summary:
      "Edexcel Internal: auto provisional UCI on registration, Candidate Registration Fee rules, and UCI on My Exam Registrations cards.",
    changes: [
      "Internal Edexcel registration: if UCI is empty, allocate Centre + B + school student number last 6 digits",
      "Candidate Registration Fee is required when UCI is empty or does not end with a letter (imported provisional numbers keep their UCI and still incur the fee)",
      "Fee (and system-allocated UCI) can be cleared only after all subjects are removed, UCI started empty, and Bulk Entries baseline has not been submitted",
      "My Exam Registrations cards show UCI Number and Registration item when the fee applies",
    ],
  },
  {
    version: "1.2.9",
    releaseDate: "2026-09-05",
    summary:
      "Student late exam adjustments with form-teacher routing, same-grade assist review, and staff email notifications.",
    changes: [
      "Registration window General: enable student late adjustment requests and set a request deadline between student close and final close",
      "My Exam Registrations: locked cards offer Request adjustment (fee warning, draft add/remove with reasons, one-time submit). Submit requires at least one form teacher (班主任) in the student's grade; exact class is preferred when configured",
      "Class form teachers (Admin Users / Exam Office): assign form teachers by grade+class; same-grade form teachers may receive and review late adjustment requests",
      "Teacher Class Registrations and EO/Admin Registrations: approve or reject with a required reason (form teacher → EO; EO apply reuses post-lock adjustment and fee statement regeneration)",
      "After teacher review: optional email To student, Cc EO and other same-grade form teachers (Password & Email Settings → Staff notifications)",
      "Locked registration confirmation print includes student and parent/guardian signature lines",
    ],
  },
  {
    version: "1.2.8",
    releaseDate: "2026-09-04",
    summary:
      "Student Overview by type and grade, safer Active registration windows, and editable Normal fee-stage end.",
    changes: [
      "Candidates → Student Overview (Admin and Exam Office): Internal/External switch, total and per-grade counts, drill-down list with school number, name, DOB, gender, UCI, and school",
      "Calendar prefers an Active registration window when the same board/series also appears on a Closed window; staff alert when two Active windows share a series",
      "Fee Stages: Normal Entry end date is editable and must be on or after Student registration close (start still follows Student registration open)",
      "Exam series delete is blocked when sessions, registration windows, or other linked records still use the series",
    ],
  },
  {
    version: "1.2.7",
    releaseDate: "2026-09-04",
    summary:
      "Clearer fee-rule setup by series subject, setup guide, and searchable paper picker.",
    changes: [
      "Registration window Fees: one row per series subject with editable Normal / Late / High Late cost and sales; defaults sync from exam sessions (cost/sales £0)",
      "Pricing formula defaults (Late = Normal × 2, High Late × 3, sales = cost + 20%) with Apply formula per row or all rows; each row remains freely editable",
      "Fee rules Excel export/import uses the same one-subject-per-row layout (Normal/Late/High Late cost & sales); legacy entryType sheets still import",
      "Setup guide page (Admin and Exam Office): Structure Board → Qualification → Subject → Paper; Time Series → Sessions; Operations Calendar Subjects → Registration Window → Fees",
      "Admin Dashboard links to the setup guide; Exam Sessions Add/Edit Paper field supports fuzzy search by code, title, or subject",
      "IAL bulk-entries UCI import script writes Pearson Edexcel board identities as REGISTERED with registeredAt = now",
    ],
  },
  {
    version: "1.2.6",
    releaseDate: "2026-09-03",
    summary:
      "Email students when locked registrations change and when fee statements are paid.",
    changes: [
      "After post-lock add/remove/replace, internal students receive a Registration updated email with change summary, current exam list, and a link to My Exam Registrations",
      "After a successful online payment marks a normal fee statement Paid, students receive a Fee statement paid email with a link to My Fee Statements",
      "Password & Email Settings: Registration updated and Fee statement paid toggles are now active (still behind the master student-notifications switch)",
      "Issue-as-paid fee statements still send only the issued email; a separate paid email is not duplicated",
    ],
    knownIssues: [
      "Run Prisma migration 20260903080000_student_notification_updated_paid after pulling this release.",
    ],
  },
  {
    version: "1.2.5",
    releaseDate: "2026-09-03",
    summary:
      "Admin can enable or disable internal-student email notifications without affecting password reset.",
    changes: [
      "Password & Email Settings: new Student email notifications section with master switch plus Registration locked / Fee statement issued toggles",
      "Student notification emails only send when the master switch and the matching type toggle are on; password reset and SMTP test email are unchanged",
      "Default master switch is off so production must explicitly enable notifications after SMTP is configured",
    ],
    knownIssues: [
      "Run Prisma migration 20260903070000_student_notification_toggles after pulling this release.",
    ],
  },
  {
    version: "1.2.4",
    releaseDate: "2026-09-03",
    summary:
      "Email internal students when registrations lock and when fee statements are issued.",
    changes: [
      "When a registration window locks, internal students receive a noreply email listing their confirmed exams (subject, paper, date/time) with a link to My Exam Registrations",
      "When Exam Office or Admin issues a normal fee statement, the student receives a noreply email with fee line items and a link to My Fee Statements",
      "Uses the existing Aliyun Mail / SMTP settings (Password & Email Settings); restricted and external registrations are not emailed",
      "Delivery is logged for idempotency so lock and issue emails are not re-sent repeatedly",
    ],
    knownIssues: [
      "Run Prisma migration 20260903060000_student_notification_log after pulling this release.",
      "SMTP must be configured (host, from, user, password) or emails are skipped and recorded as SKIPPED.",
      "Post-lock add/remove emails and payment-received emails are planned for a later release.",
    ],
  },
  {
    version: "1.2.3",
    releaseDate: "2026-08-30",
    summary:
      "Choose fee stage when adding exams after a closed window; fix regenerate statement FK error.",
    changes: [
      "Help student register after deadline and post-lock add: select Normal, Late, or High Late when the window is closed (required) or override automatically timed stages",
      "Fix Regenerate Revised Statement foreign-key error after add-then-remove exam changes",
    ],
  },
  {
    version: "1.2.2",
    releaseDate: "2026-08-30",
    summary: "Student fee payment page auto-refreshes after online pay.",
    changes: [
      "While a WeChat/Alipay QR is awaiting payment, the page polls GlobePay so status flips to Paid without tapping Refresh",
    ],
  },
  {
    version: "1.2.1",
    releaseDate: "2026-08-30",
    summary:
      "Staff can help students who never registered after a window closes.",
    changes: [
      "Add Registration menu: Help student register after deadline (Admin and Exam Office)—select any student for Open or Closed windows when post-lock is enabled",
    ],
  },
  {
    version: "1.2.0",
    releaseDate: "2026-08-29",
    summary:
      "Online fee payment (GlobePay GBP QR), balance due after revised statements, and clearer Help on registration and payment timing.",
    changes: [
      "Students can pay issued fee statements online in GBP via WeChat Pay or Alipay QR (GlobePay)",
      "Exam Officers can view payment status, cancel unpaid orders, and filter unpaid/paid statements",
      "Revised fee statements after a successful payment charge only the balance due; unpaid revisions still charge the full total; zero balance marks Paid automatically",
      "Fee statement and print views show already paid and amount due when a top-up applies",
      "Help page: registration timeline (student / teacher / Exams Office) and fees, statements & payment guidance",
    ],
    bugFixes: [
      "Fixed fee-statements include typing that blocked the production Docker build",
      "Simplified student payment UI labels (Refresh; no CNY reference on online pay)",
    ],
    knownIssues: [
      "Run Prisma migration 20260829113000_fee_statement_amount_due after pulling this release (if not already applied).",
      "GlobePay credentials (GLOBEPAY_*) must be set in the production .env; notify URL must be reachable over HTTPS.",
    ],
  },
  {
    version: "1.1.2",
    releaseDate: "2026-07-04",
    summary: "Release notes type fix for production build.",
    changes: [],
    bugFixes: [
      "Fixed ReleaseNote TypeScript error blocking production build",
    ],
  },
  {
    version: "1.1.1",
    releaseDate: "2026-07-04",
    summary: "Production build fix for external candidate registration modal.",
    changes: [],
    bugFixes: [
      "Fixed TypeScript build error in ExternalCandidateRegistrationModal after exam-board identity refactor",
    ],
  },
  {
    version: "1.1.0",
    releaseDate: "2026-07-04",
    summary:
      "Teacher late-registration adjustments without subject assignment, optional exam-board identity for staff registration, and audit-log fixes.",
    changes: [
      "Teachers can request late registration adds and removals in one flow; all changes require Exams Office approval",
      "Removed teacher subject-assignment gate from class registrations, change requests, and late registration",
      "Staff-assisted registration no longer blocks when exam-board identity is missing; UI shows a warning instead",
    ],
    bugFixes: [
      "Fixed registration audit log foreign-key error when a registration window auto-closes on teacher page load",
    ],
  },
  {
    version: "1.0.0",
    releaseDate: "2026-07-03",
    summary:
      "Candidate Board Registration, exam-board identity checks during registration, separated student identifiers, Excel import/export, and a user-oriented Help guide.",
    changes: [
      "Added Candidate Board Registration to manage per-board identities (Centre Number, Candidate Number, UCI) for Pearson / Edexcel, AQA, and Cambridge",
      "Exam registrations now load board identity automatically; staff cannot enter board numbers manually during registration",
      "Excel (.xlsx) import with template download, drag-and-drop upload, preview, and commit for board registration data",
      "Separated system Student ID (auto-generated) from School Student Number (school-assigned)",
      "Updated internal student import/export to use Excel templates with preview and validation",
      "Added Exam Board Identities tab on candidate profiles for viewing and editing board records",
      "Rewrote Help page for students, teachers, and administrators without internal billing workflows",
    ],
    knownIssues: [
      "Run pending Prisma migrations through 20260718120000_candidate_exam_identity_redesign after pulling this release.",
    ],
  },
  {
    version: "0.5.0",
    releaseDate: "2026-06-26",
    summary:
      "Restricted and external registration workflows, visibility rules, fee schedules, post-results modules, and calendar board label refinements.",
    changes: [
      "Fixed restricted internal and external candidate registration submit flows with audit log compatibility",
      "Enforced student, teacher, and exam office visibility rules across registration lists and calendars",
      "Added candidate registration fee selection, billing preview, and fee schedule management",
      "Added post-results review windows, cash-in, access-to-script, and certificate request modules",
      "Calendar event cards and board filters now use compact board codes (EDEXCEL, CIE, AQA)",
      "Registration numbering (REG-IN/RI/EX) and enriched registration audit payloads",
    ],
    knownIssues: [
      "Run pending Prisma migrations through 20260713120000_audit_log_billing_scope after pulling this release.",
    ],
  },
  {
    version: "0.4.0",
    releaseDate: "2026-07-05",
    summary:
      "Academic year registration window selector, mobile-friendly student and teacher UI, and About/Help documentation.",
    changes: [
      "Added academic year field and RegistrationWindowSelector across registrations, fees, and exam documents",
      "Registration windows filter by academic year with historical year selection",
      "Mobile-responsive layout for public, student, and teacher pages with collapsible navigation",
      "Calendar defaults to list/agenda view on mobile; exam board filters use short codes (AQA, CIE, Edexcel)",
      "Student fee statements and teacher class registrations use card layouts on small screens",
      "Added About and Help pages for all authenticated roles",
    ],
    knownIssues: [
      "Run Prisma migration 20260705120000_registration_window_academic_year after pulling this release.",
    ],
  },
  {
    version: "0.3.0",
    releaseDate: "2026-06-30",
    summary:
      "Candidate identity profiles, fee statement batch actions, exam documents, and registration workflow enhancements.",
    changes: [
      "Added full internal and external candidate identity fields with photo upload",
      "Added candidate import/export and audit logging for identity changes",
      "Added Exam Documents module (Statement of Entry, Admission Ticket, Attendance Register, Candidate Labels)",
      "Refactored Fee Statements page with batch generate, issue, and print actions",
      "Split registration workspaces by type (Normal, Restricted, External)",
      "Added user management for students and teachers with import/export",
      "Added exam board centre settings and registration window included series",
      "Improved registration window workflow and teacher late registration rules",
      "Added MySQL deployment support and Docker build optimisations",
    ],
    bugFixes: [
      "Fixed fee statement batch issue for existing drafts",
      "Fixed Late Entry fee rule fallback to Normal Entry pricing",
      "Fixed workspace lock backfill for fee statement generation",
    ],
    knownIssues: [
      "Existing candidates may need identity fields completed before saving profile updates.",
      "Run pending Prisma migrations after pulling this release.",
    ],
  },
  {
    version: "0.2.0",
    releaseDate: "2026-06-15",
    summary: "Initial Assessment Hub with registration workflow and fee management foundations.",
    changes: [
      "Registration windows with student and staff registration periods",
      "Internal student self-registration and staff-assisted registration",
      "Fee rules, exchange rates, and fee statement generation",
      "Assessment calendar and key dates",
    ],
  },
];

export function getSystemInfo() {
  const latest = releaseNotes[0];
  return {
    productName: PRODUCT_NAME,
    version: CURRENT_VERSION,
    releaseDate: latest?.releaseDate ?? "—",
    environment:
      process.env.APP_ENV ??
      process.env.VERCEL_ENV ??
      process.env.NODE_ENV ??
      "development",
    buildCommit: (
      process.env.VERCEL_GIT_COMMIT_SHA ??
      process.env.NEXT_PUBLIC_BUILD_COMMIT ??
      "local"
    ).slice(0, 7),
  };
}
