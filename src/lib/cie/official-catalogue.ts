import type { CieOfficialDataSourceKind } from "@/generated/prisma/enums";
import {
  CIE_ENTRY_RULE_VERSION,
  classifyCieOption,
  classifyOfficialComponent,
  type OfficialComponentInput,
} from "@/lib/cie/entry-classification";
import { parseComponentCodeList } from "@/lib/cie/component-kind";
import {
  componentList,
  type OfficialCataloguePayload,
} from "@/lib/cie/official-catalogue-parse";
import {
  normalizeComponentCode,
  parseJsonStringArray,
  sortComponentCodes,
} from "@/lib/cie/option-match";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { prisma } from "@/lib/prisma";
import { RegistrationError } from "@/lib/registrations/errors";

export {
  parseOfficialCatalogueCsv,
  parseOfficialCatalogueJson,
  type OfficialCataloguePayload,
} from "@/lib/cie/official-catalogue-parse";

function asSourceKind(value: string | null | undefined): CieOfficialDataSourceKind {
  if (value === "REFERENCE") return "REFERENCE";
  if (value === "FALLBACK_OTHER_SERIES") return "FALLBACK_OTHER_SERIES";
  if (value === "SCHOOL_CUSTOM") return "SCHOOL_CUSTOM";
  return "OFFICIAL_SERIES";
}

export async function importOfficialCieCatalogue(params: {
  examBoardId: string;
  examSeriesId: string;
  payload: OfficialCataloguePayload;
  sourceKind?: CieOfficialDataSourceKind | string | null;
  sourceLabel?: string | null;
  sourceVersion?: string | null;
}) {
  const series = await prisma.examSeries.findUnique({
    where: { id: params.examSeriesId },
    include: { examBoard: { select: { id: true, code: true, name: true } } },
  });
  if (!series) throw new RegistrationError("Exam series not found", 404);
  if (series.examBoardId !== params.examBoardId) {
    throw new RegistrationError("Exam series does not belong to this exam board", 400);
  }
  if (!isCieExamBoard(series.examBoard.code, series.examBoard.name)) {
    throw new RegistrationError("Official CIE catalogue import is only for Cambridge (CIE)", 400);
  }

  const sourceKind = asSourceKind(params.sourceKind ?? params.payload.sourceKind ?? null);
  const sourceLabel = params.sourceLabel ?? params.payload.sourceLabel ?? null;
  const sourceVersion = params.sourceVersion ?? params.payload.sourceVersion ?? params.payload.series ?? null;
  const fallbackNeedsReview = sourceKind !== "OFFICIAL_SERIES";

  let componentsUpserted = 0;
  let optionsUpserted = 0;
  let optionsDeactivated = 0;
  const deactivateStale = sourceKind === "OFFICIAL_SERIES";

  for (const syllabus of params.payload.syllabuses) {
    const syllabusCode = syllabus.syllabusCode.trim().toUpperCase();
    if (!syllabusCode) continue;
    const components = componentList(syllabus.components);
    const officialOptionCodes: string[] = [];
    const existingSyllabusOptions = await prisma.cieSyllabusOption.findMany({
      where: { examSeriesId: params.examSeriesId, syllabusCode },
      select: { optionCode: true, active: true },
    });
    const syllabusHasActiveOption = existingSyllabusOptions.some((row) => row.active);
    const createActive = existingSyllabusOptions.length === 0 ? false : syllabusHasActiveOption;

    for (const component of components) {
      const classified = classifyOfficialComponent(component);
      if (!classified.componentCode) continue;
      await prisma.cieSyllabusComponent.upsert({
        where: {
          examSeriesId_syllabusCode_componentCode: {
            examSeriesId: params.examSeriesId,
            syllabusCode,
            componentCode: classified.componentCode,
          },
        },
        create: {
          examBoardId: params.examBoardId,
          examSeriesId: params.examSeriesId,
          syllabusCode,
          syllabusTitle: syllabus.syllabusTitle?.trim() || null,
          componentCode: classified.componentCode,
          officialTitle: classified.title,
          officialDuration: classified.duration,
          officialWeighting: classified.weighting,
          derivedKind: classified.kind,
          allowedPreviousSeries: classified.allowedPreviousSeries,
          sourceKind,
          sourceLabel,
          sourceVersion,
          ruleVersion: CIE_ENTRY_RULE_VERSION,
          needsReview: classified.missingTitle || classified.courseworkLikeCarryForward || fallbackNeedsReview,
        },
        update: {
          syllabusTitle: syllabus.syllabusTitle?.trim() || null,
          officialTitle: classified.title,
          officialDuration: classified.duration,
          officialWeighting: classified.weighting,
          derivedKind: classified.kind,
          allowedPreviousSeries: classified.allowedPreviousSeries,
          sourceKind,
          sourceLabel,
          sourceVersion,
          ruleVersion: CIE_ENTRY_RULE_VERSION,
          needsReview: classified.missingTitle || classified.courseworkLikeCarryForward || fallbackNeedsReview,
        },
      });
      componentsUpserted += 1;
    }

    for (const option of syllabus.options) {
      const optionCode = option.optionCode.trim().toUpperCase();
      const componentCodes = sortComponentCodes(option.componentCodes);
      if (!optionCode || componentCodes.length === 0) continue;
      officialOptionCodes.push(optionCode);
      await prisma.cieSyllabusOption.upsert({
        where: {
          examSeriesId_syllabusCode_optionCode: {
            examSeriesId: params.examSeriesId,
            syllabusCode,
            optionCode,
          },
        },
        create: {
          examBoardId: params.examBoardId,
          examSeriesId: params.examSeriesId,
          syllabusCode,
          syllabusTitle: syllabus.syllabusTitle?.trim() || null,
          optionCode,
          componentCodes,
          asLevelOnly: Boolean(option.asLevelOnly),
          disallowedSyllabusCodes: (syllabus.disallowedSyllabusCodes ?? []).map((code) =>
            code.trim().toUpperCase(),
          ),
          active: createActive,
        },
        update: {
          syllabusTitle: syllabus.syllabusTitle?.trim() || null,
          componentCodes,
          asLevelOnly: Boolean(option.asLevelOnly),
          disallowedSyllabusCodes: (syllabus.disallowedSyllabusCodes ?? []).map((code) =>
            code.trim().toUpperCase(),
          ),
        },
      });
      optionsUpserted += 1;
    }

    if (deactivateStale && officialOptionCodes.length > 0) {
      const stale = await prisma.cieSyllabusOption.updateMany({
        where: {
          examSeriesId: params.examSeriesId,
          syllabusCode,
          optionCode: { notIn: officialOptionCodes },
          active: true,
        },
        data: { active: false },
      });
      optionsDeactivated += stale.count;
    }
  }

  const classified = await reclassifyCieOptionsForSeries({
    examSeriesId: params.examSeriesId,
    sourceKind,
    sourceLabel,
    sourceVersion,
    forceReview: fallbackNeedsReview,
  });

  return { componentsUpserted, optionsUpserted, optionsDeactivated, classified };
}

export async function previewOfficialCieCatalogue(params: {
  examSeriesId: string;
  payload: OfficialCataloguePayload;
  sourceKind?: CieOfficialDataSourceKind | string | null;
}) {
  const sourceKind = asSourceKind(params.sourceKind ?? params.payload.sourceKind ?? null);
  const deactivateStale = sourceKind === "OFFICIAL_SERIES";
  const existingOptions = await prisma.cieSyllabusOption.findMany({
    where: { examSeriesId: params.examSeriesId },
    select: {
      syllabusCode: true,
      optionCode: true,
      componentCodes: true,
      active: true,
      asLevelOnly: true,
    },
  });
  const existingComponents = await prisma.cieSyllabusComponent.findMany({
    where: { examSeriesId: params.examSeriesId },
    select: {
      syllabusCode: true,
      componentCode: true,
      officialTitle: true,
    },
  });

  const optionsBySyllabus = new Map<string, typeof existingOptions>();
  for (const row of existingOptions) {
    const key = row.syllabusCode.trim().toUpperCase();
    const list = optionsBySyllabus.get(key) ?? [];
    list.push(row);
    optionsBySyllabus.set(key, list);
  }
  const titlesBySyllabus = new Map<string, Map<string, string | null>>();
  for (const row of existingComponents) {
    const syllabus = row.syllabusCode.trim().toUpperCase();
    const lookup = titlesBySyllabus.get(syllabus) ?? new Map<string, string | null>();
    lookup.set(normalizeComponentCode(row.componentCode), row.officialTitle);
    titlesBySyllabus.set(syllabus, lookup);
  }

  const syllabuses = [];
  for (const syllabus of params.payload.syllabuses) {
    const syllabusCode = syllabus.syllabusCode.trim().toUpperCase();
    if (!syllabusCode) continue;
    const officialOptions = syllabus.options
      .map((option) => ({
        optionCode: option.optionCode.trim().toUpperCase(),
        componentCodes: sortComponentCodes(option.componentCodes),
        asLevelOnly: Boolean(option.asLevelOnly),
      }))
      .filter((option) => option.optionCode && option.componentCodes.length > 0);
    const officialCodes = officialOptions.map((option) => option.optionCode);
    const current = optionsBySyllabus.get(syllabusCode) ?? [];
    const currentByCode = new Map(current.map((row) => [row.optionCode.trim().toUpperCase(), row]));
    const titles = titlesBySyllabus.get(syllabusCode) ?? new Map<string, string | null>();
    const components = componentList(syllabus.components);

    syllabuses.push({
      syllabusCode,
      syllabusTitle: syllabus.syllabusTitle ?? null,
      optionsToAdd: officialOptions
        .filter((option) => !currentByCode.has(option.optionCode))
        .map((option) => option.optionCode),
      newOptionsActive:
        current.length === 0 ? false : current.some((row) => row.active),
      optionsToUpdate: officialOptions
        .filter((option) => {
          const row = currentByCode.get(option.optionCode);
          if (!row) return false;
          const currentCodes = sortComponentCodes(parseJsonStringArray(row.componentCodes));
          return (
            currentCodes.join(",") !== option.componentCodes.join(",") ||
            Boolean(row.asLevelOnly) !== option.asLevelOnly
          );
        })
        .map((option) => option.optionCode),
      optionsToDeactivate:
        deactivateStale && officialCodes.length > 0
          ? current
              .filter(
                (row) =>
                  row.active && !officialCodes.includes(row.optionCode.trim().toUpperCase()),
              )
              .map((row) => row.optionCode)
          : [],
      missingTitlesNow: components
        .filter((component) => !titles.get(normalizeComponentCode(component.componentCode)))
        .map((component) => component.componentCode),
      skippedBlankOptionCodes: syllabus.options.filter(
        (option) => !option.optionCode.trim() && option.componentCodes.length > 0,
      ).length,
    });
  }

  return {
    sourceKind,
    syllabusCount: syllabuses.length,
    optionsToAdd: syllabuses.reduce((sum, row) => sum + row.optionsToAdd.length, 0),
    optionsToUpdate: syllabuses.reduce((sum, row) => sum + row.optionsToUpdate.length, 0),
    optionsToDeactivate: syllabuses.reduce((sum, row) => sum + row.optionsToDeactivate.length, 0),
    syllabuses,
  };
}

export async function reclassifyCieOptionsForSeries(params: {
  examSeriesId: string;
  sourceKind?: CieOfficialDataSourceKind | string | null;
  sourceLabel?: string | null;
  sourceVersion?: string | null;
  forceReview?: boolean;
}) {
  const [options, components] = await Promise.all([
    prisma.cieSyllabusOption.findMany({ where: { examSeriesId: params.examSeriesId } }),
    prisma.cieSyllabusComponent.findMany({ where: { examSeriesId: params.examSeriesId } }),
  ]);

  const bySyllabus = new Map<string, typeof components>();
  for (const component of components) {
    const key = component.syllabusCode.trim().toUpperCase();
    const list = bySyllabus.get(key) ?? [];
    list.push(component);
    bySyllabus.set(key, list);
  }

  let updated = 0;
  for (const option of options) {
    const syllabusComponents = bySyllabus.get(option.syllabusCode.trim().toUpperCase()) ?? [];
    const officialInputs: OfficialComponentInput[] = syllabusComponents.map((row) => ({
      componentCode: row.componentCode,
      title: row.officialTitle,
      duration: row.officialDuration,
      weighting: row.officialWeighting,
    }));
    const componentCodes = parseJsonStringArray(option.componentCodes).map(normalizeComponentCode);
    const classification = classifyCieOption({
      componentCodes,
      components: officialInputs,
      asLevelOnly: option.asLevelOnly,
    });

    const snapshot: Record<string, OfficialComponentInput> = {};
    for (const row of classification.components) {
      snapshot[row.componentCode] = {
        componentCode: row.componentCode,
        title: row.title,
        duration: row.duration,
        weighting: row.weighting,
      };
    }

    const storedSourceKind =
      (params.sourceKind as CieOfficialDataSourceKind | undefined) ??
      syllabusComponents[0]?.sourceKind ??
      option.classificationSourceKind ??
      null;
    const sourceKind = storedSourceKind ? asSourceKind(storedSourceKind) : null;
    const hasTitles = classification.components.some((row) => Boolean(row.title));
    const keepExistingMarks = classification.unknownComponentCodes.length === componentCodes.length;
    const carryForwardComponentCodes = keepExistingMarks
      ? parseComponentCodeList(option.carryForwardComponentCodes)
      : classification.carryForwardComponentCodes;
    const otherComponentCodes = keepExistingMarks
      ? parseComponentCodeList(option.otherComponentCodes)
      : classification.otherComponentCodes;
    const cfCount = carryForwardComponentCodes.length;
    const needsReview =
      Boolean(params.forceReview) ||
      classification.needsReview ||
      (sourceKind != null && sourceKind !== "OFFICIAL_SERIES") ||
      !hasTitles;
    const reviewReasons = [...classification.reviewReasons];
    if (!hasTitles) {
      reviewReasons.push("Official titles are not stored for this series yet.");
    }
    if (sourceKind === "FALLBACK_OTHER_SERIES") {
      reviewReasons.push(
        "Titles come from another series and are not the official catalogue for this series.",
      );
    }
    if (sourceKind === "REFERENCE") {
      reviewReasons.push("Titles come from a labelled reference dataset, not this series official guide.");
    }

    const alreadyConfirmed = option.reviewStatus === "EO_CONFIRMED";
    const previousSnapshot = JSON.stringify(option.officialComponentSnapshot ?? null);
    const nextSnapshot = JSON.stringify(snapshot);
    const titlesChanged = previousSnapshot !== nextSnapshot && hasTitles;
    const keepConfirmation = alreadyConfirmed && !titlesChanged;
    await prisma.cieSyllabusOption.update({
      where: { id: option.id },
      data: {
        carryForwardComponentCodes,
        otherComponentCodes,
        carryForwardMinRecords: cfCount > 0 ? 1 : 0,
        carryForwardMaxRecords: cfCount > 0 ? 1 : 0,
        derivedRoute: classification.route,
        reviewStatus: keepConfirmation ? "EO_CONFIRMED" : needsReview ? "NEEDS_REVIEW" : "AUTO",
        classificationRuleVersion: CIE_ENTRY_RULE_VERSION,
        classificationSource: params.sourceLabel ?? syllabusComponents[0]?.sourceLabel ?? option.classificationSource,
        classificationSourceVersion:
          params.sourceVersion ?? syllabusComponents[0]?.sourceVersion ?? option.classificationSourceVersion,
        classificationSourceKind: sourceKind,
        officialComponentSnapshot: snapshot,
        allowedPreviousSeries: classification.allowedPreviousSeries,
        reviewReasons: [...new Set(reviewReasons)],
        ...(keepConfirmation
          ? {}
          : alreadyConfirmed
            ? { eoConfirmedAt: null, eoConfirmedByUserId: null }
            : {}),
      },
    });
    updated += 1;
  }

  return { updated };
}

export async function confirmCieOptionClassification(params: {
  optionId: string;
  actorUserId: string;
}) {
  const option = await prisma.cieSyllabusOption.findUnique({ where: { id: params.optionId } });
  if (!option) throw new RegistrationError("CIE option not found", 404);
  return prisma.cieSyllabusOption.update({
    where: { id: option.id },
    data: {
      reviewStatus: "EO_CONFIRMED",
      eoConfirmedAt: new Date(),
      eoConfirmedByUserId: params.actorUserId,
    },
  });
}
