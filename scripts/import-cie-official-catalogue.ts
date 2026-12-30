/**
 * Import structured official CIE option/component data (JSON or CSV) and classify routes.
 *
 * Dry-run by default. Does not treat November 2026 China JSON as a May 2027 catalogue.
 *
 * Local:
 *   npx tsx scripts/import-cie-official-catalogue.ts --series-id=<id> --file=./src/lib/cie/data/june-2027-china-options.json
 *   npx tsx scripts/import-cie-official-catalogue.ts --series-id=<id> --file=./src/lib/cie/data/june-2027-china-options.json --apply
 *
 * Production:
 *   docker compose exec app npx tsx scripts/import-cie-official-catalogue.ts --series-id=<id> --file=/tmp/june-2027-china-options.json
 *   docker compose exec app npx tsx scripts/import-cie-official-catalogue.ts --series-id=<id> --file=/tmp/june-2027-china-options.json --apply
 *
 * Options:
 *   --apply
 *   --series-id=<id>
 *   --file=<path>
 *   --source-kind=OFFICIAL_SERIES|REFERENCE|FALLBACK_OTHER_SERIES
 *   --source-label=<text>
 *   --source-version=<text>
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import {
  importOfficialCieCatalogue,
  parseOfficialCatalogueCsv,
  parseOfficialCatalogueJson,
  previewOfficialCieCatalogue,
} from "@/lib/cie/official-catalogue";
import { disconnectPrismaClient, exitAfterPrismaScript, prisma } from "@/lib/prisma";

function parseArgs(argv: string[]) {
  let apply = false;
  let seriesId: string | null = null;
  let file: string | null = null;
  let sourceKind = "OFFICIAL_SERIES";
  let sourceLabel: string | null = null;
  let sourceVersion: string | null = null;

  for (const arg of argv) {
    if (arg === "--apply") apply = true;
    else if (arg.startsWith("--series-id=")) seriesId = arg.slice("--series-id=".length);
    else if (arg.startsWith("--file=")) file = arg.slice("--file=".length);
    else if (arg.startsWith("--source-kind=")) sourceKind = arg.slice("--source-kind=".length);
    else if (arg.startsWith("--source-label=")) sourceLabel = arg.slice("--source-label=".length);
    else if (arg.startsWith("--source-version=")) sourceVersion = arg.slice("--source-version=".length);
    else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: tsx scripts/import-cie-official-catalogue.ts --series-id=<id> --file=<path> [--apply]`);
      process.exit(0);
    }
  }

  return { apply, seriesId, file, sourceKind, sourceLabel, sourceVersion };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.seriesId || !args.file) {
    throw new Error("Pass --series-id=<id> and --file=<json-or-csv>.");
  }

  const series = await prisma.examSeries.findUnique({
    where: { id: args.seriesId },
    select: { id: true, name: true, year: true, examBoardId: true },
  });
  if (!series) throw new Error("Exam series not found.");

  const raw = readFileSync(args.file, "utf8");
  const payload = args.file.toLowerCase().endsWith(".csv")
    ? parseOfficialCatalogueCsv(raw)
    : parseOfficialCatalogueJson(JSON.parse(raw));

  console.log(
    `${args.apply ? "Importing" : "Dry-run"} ${payload.syllabuses.length} syllabus record(s) into ${series.name} ${series.year}.`,
  );
  console.log(`Source kind: ${args.sourceKind}`);
  if (args.sourceKind !== "OFFICIAL_SERIES") {
    console.log("This import is not the official catalogue for the target series and will stay NEEDS_REVIEW.");
  }
  if (!args.apply) {
    const preview = await previewOfficialCieCatalogue({
      examSeriesId: series.id,
      payload,
      sourceKind: args.sourceKind,
    });
    console.log(JSON.stringify(preview, null, 2));
    console.log("Dry-run only. Re-run with --apply to write titles, classify options, and deactivate stale option codes.");
    return;
  }

  const result = await importOfficialCieCatalogue({
    examBoardId: series.examBoardId,
    examSeriesId: series.id,
    payload,
    sourceKind: args.sourceKind,
    sourceLabel: args.sourceLabel ?? payload.sourceLabel,
    sourceVersion: args.sourceVersion ?? payload.sourceVersion,
  });
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch(async (error) => {
    console.error(error);
    await exitAfterPrismaScript(prisma, 1);
  })
  .finally(async () => {
    await disconnectPrismaClient(prisma);
  });
