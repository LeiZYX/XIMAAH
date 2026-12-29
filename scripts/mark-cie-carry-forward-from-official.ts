/**
 * Mark existing CIE syllabus option rows from official Cambridge component lists.
 *
 * Dry-run by default. Does not change registration logic.
 *
 * Local:
 *   npx tsx scripts/mark-cie-carry-forward-from-official.ts
 *   npx tsx scripts/mark-cie-carry-forward-from-official.ts --apply
 *
 * Production:
 *   docker compose exec app npx tsx scripts/mark-cie-carry-forward-from-official.ts
 *   docker compose exec app npx tsx scripts/mark-cie-carry-forward-from-official.ts --apply
 *
 * Options:
 *   --apply              Write carry-forward / other assessment marks
 *   --force              Overwrite existing non-empty marks
 *   --series-id=<id>     Limit to one exam series
 *   --json               Print JSON report
 */
import "dotenv/config";
import { parseComponentCodeList } from "@/lib/cie/component-kind";
import {
  OFFICIAL_MAPPING_SOURCES,
  planOfficialOptionMarks,
  seriesLooksLikeJune,
  seriesLooksLikeNovember,
} from "@/lib/cie/official-option-mapping";
import { parseJsonStringArray } from "@/lib/cie/option-match";
import { disconnectPrismaClient, exitAfterPrismaScript, prisma } from "@/lib/prisma";

function parseArgs(argv: string[]) {
  let apply = false;
  let force = false;
  let json = false;
  let seriesId: string | null = null;

  for (const arg of argv) {
    if (arg === "--apply") apply = true;
    else if (arg === "--force") force = true;
    else if (arg === "--json") json = true;
    else if (arg.startsWith("--series-id=")) seriesId = arg.slice("--series-id=".length);
    else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: tsx scripts/mark-cie-carry-forward-from-official.ts [options]

Mark existing CIE option catalogue rows from official Cambridge component lists.
Default is dry-run.

Options:
  --apply              Write changes
  --force              Overwrite existing carry-forward / other marks
  --series-id=<id>     Limit to one exam series
  --json               Print JSON
  --help               Show help
`);
      process.exit(0);
    }
  }

  return { apply, force, json, seriesId };
}

function sameCodes(a: string[], b: string[]) {
  return a.join(",") === b.join(",");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rows = await prisma.cieSyllabusOption.findMany({
    where: args.seriesId ? { examSeriesId: args.seriesId } : undefined,
    include: { examSeries: { select: { id: true, name: true, year: true } } },
    orderBy: [{ examSeriesId: "asc" }, { syllabusCode: "asc" }, { optionCode: "asc" }],
  });

  const report = {
    apply: args.apply,
    force: args.force,
    sources: OFFICIAL_MAPPING_SOURCES,
    total: rows.length,
    updated: 0,
    unchanged: 0,
    skippedConflict: 0,
    review: [] as Array<Record<string, unknown>>,
    changes: [] as Array<Record<string, unknown>>,
  };

  for (const row of rows) {
    const componentCodes = parseJsonStringArray(row.componentCodes);
    const currentCarry = parseComponentCodeList(row.carryForwardComponentCodes);
    const currentOther = parseComponentCodeList(row.otherComponentCodes);
    const plan = planOfficialOptionMarks({
      syllabusCode: row.syllabusCode,
      optionCode: row.optionCode,
      componentCodes,
    });

    const seriesNote = seriesLooksLikeNovember(row.examSeries.name, row.examSeries.year)
      ? null
      : seriesLooksLikeJune(row.examSeries.name)
        ? "This series looks like a June/Summer series. Official option codes and paper variants can differ from the November 2026 China list."
        : "This series is not identified as November 2026. Confirm option codes against the Making Entries guide for that series.";

    const reviewReasons = [...plan.reviewReasons];
    if (seriesNote) reviewReasons.push(seriesNote);

    const nextCarry = plan.carryForwardComponentCodes;
    const nextOther = plan.otherComponentCodes;
    const nextMin = nextCarry.length > 0 ? Math.max(1, row.carryForwardMinRecords || 1) : 0;
    const nextMax =
      nextCarry.length > 0
        ? Math.max(nextMin, row.carryForwardMaxRecords || nextCarry.length || 1)
        : 0;

    const wouldChange =
      !sameCodes(currentCarry, nextCarry) ||
      !sameCodes(currentOther, nextOther) ||
      row.carryForwardMinRecords !== nextMin ||
      row.carryForwardMaxRecords !== nextMax;

    const hasExistingMarks = currentCarry.length > 0 || currentOther.length > 0;
    const conflict =
      hasExistingMarks &&
      (!sameCodes(currentCarry, nextCarry) || !sameCodes(currentOther, nextOther));

    const item = {
      series: `${row.examSeries.name} ${row.examSeries.year}`,
      syllabusCode: row.syllabusCode,
      optionCode: row.optionCode,
      componentCodes,
      currentCarryForward: currentCarry,
      currentOther,
      nextCarryForward: nextCarry,
      nextOther,
      examination: plan.examinationComponentCodes,
      unknown: plan.unknownComponentCodes,
      reviewReasons,
    };

    if (reviewReasons.length > 0) report.review.push(item);

    if (!wouldChange) {
      report.unchanged += 1;
      continue;
    }

    if (conflict && !args.force) {
      report.skippedConflict += 1;
      report.review.push({
        ...item,
        reviewReasons: [
          ...reviewReasons,
          "Existing carry-forward or other assessment marks differ from the official plan. Re-run with --force to overwrite.",
        ],
      });
      continue;
    }

    report.changes.push(item);
    if (args.apply) {
      await prisma.cieSyllabusOption.update({
        where: { id: row.id },
        data: {
          carryForwardComponentCodes: nextCarry,
          otherComponentCodes: nextOther,
          carryForwardMinRecords: nextMin,
          carryForwardMaxRecords: nextMax,
        },
      });
    }
    report.updated += 1;
  }

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(args.apply ? "Applied official CIE component marks." : "Dry-run only. Re-run with --apply to write.");
    console.log(`Rows: ${report.total}; change: ${report.updated}; unchanged: ${report.unchanged}; skipped conflicts: ${report.skippedConflict}`);
    console.log("Sources:");
    for (const source of OFFICIAL_MAPPING_SOURCES) console.log(`- ${source}`);
    if (report.changes.length > 0) {
      console.log("\nPlanned updates:");
      for (const change of report.changes) {
        console.log(
          `- ${change.series} ${change.syllabusCode}/${change.optionCode}: CF [${(change.nextCarryForward as string[]).join(", ") || "—"}]; other [${(change.nextOther as string[]).join(", ") || "—"}]`,
        );
      }
    }
    if (report.review.length > 0) {
      console.log("\nNeeds review:");
      for (const item of report.review) {
        console.log(`- ${item.series} ${item.syllabusCode}/${item.optionCode}`);
        for (const reason of item.reviewReasons as string[]) console.log(`    ${reason}`);
      }
    }
  }
}

main()
  .catch(async (error) => {
    console.error(error);
    await exitAfterPrismaScript(prisma, 1);
  })
  .finally(async () => {
    await disconnectPrismaClient(prisma);
  });
