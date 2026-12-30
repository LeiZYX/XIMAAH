import { cieComponentKindLabel, type CieComponentKind } from "@/lib/cie/component-kind";
import {
  cieEntryRouteLabel,
  type CieEntryRoute,
  type CiePreviousSeries,
} from "@/lib/cie/entry-classification";

export type CieOptionGuideComponent = {
  code: string;
  title: string | null;
  kind: CieComponentKind | "UNKNOWN";
};

export type CieOptionGuide = {
  route: CieEntryRoute | string;
  routeLabel: string;
  satThisSeries: string[];
  previousResultsNeeded: boolean;
  carryForwardTitles: string[];
  allowedPreviousSeries: CiePreviousSeries[] | string[];
  lines: string[];
};

export function buildCieOptionGuide(params: {
  route?: string | null;
  components: CieOptionGuideComponent[];
  allowedPreviousSeries?: string[] | null;
}): CieOptionGuide {
  const route = (params.route ?? "UNKNOWN") as CieEntryRoute;
  const sitting = params.components.filter(
    (row) => row.kind === "EXAMINATION" || row.kind === "OTHER",
  );
  const carry = params.components.filter((row) => row.kind === "CARRY_FORWARD");
  const previousResultsNeeded = carry.length > 0;
  const satThisSeries = sitting.map((row) =>
    row.title ? `${row.code} — ${row.title}` : row.code,
  );
  const carryForwardTitles = carry.map((row) =>
    row.title ? `${row.code} — ${row.title}` : row.code,
  );
  const allowedPreviousSeries = params.allowedPreviousSeries ?? [];

  const lines = [
    `Route: ${cieEntryRouteLabel(route)}. This is the option's own route.`,
    satThisSeries.length > 0
      ? `Sat this series: ${satThisSeries.join("; ")}.`
      : "No examination or other assessment components are listed for this series.",
    previousResultsNeeded
      ? "Previous results are needed for the carry-forward components."
      : "Previous results are not needed.",
  ];

  if (carryForwardTitles.length > 0) {
    lines.push(`Carry forward: ${carryForwardTitles.join("; ")}.`);
  }
  if (allowedPreviousSeries.length > 0) {
    lines.push(`Allowed previous series: ${allowedPreviousSeries.join(" or ")}.`);
  }
  if (route === "BEST_OF_BOTH") {
    lines.push(
      "Best of Both needs at least one valid previous AS result. Every previous series is not required.",
    );
  }
  if (route === "STAGED" && allowedPreviousSeries.length > 0) {
    lines.push(
      `This staged option carries forward a previous ${allowedPreviousSeries.join(" or ")} result.`,
    );
  }

  return {
    route,
    routeLabel: cieEntryRouteLabel(route),
    satThisSeries,
    previousResultsNeeded,
    carryForwardTitles,
    allowedPreviousSeries,
    lines,
  };
}

export function componentKindDisplayLabel(kind: CieComponentKind | "UNKNOWN"): string {
  if (kind === "UNKNOWN") return "Unclassified";
  return cieComponentKindLabel(kind);
}
