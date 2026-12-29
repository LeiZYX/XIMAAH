import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseJsonBody } from "@/lib/api";
import { requireAuth } from "@/lib/auth/require-auth";
import { canConfigureFeeRules } from "@/lib/auth/permissions";
import { prefillCieOptionFeeRules } from "@/lib/fees/fee-rules-cie-option-sync";
import { toNumber } from "@/lib/fees/money";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(["ADMIN", "EXAM_OFFICER"]);
  if (auth.error) return auth.error;
  if (!canConfigureFeeRules(auth.user.role)) {
    return jsonError("Forbidden", 403);
  }

  const { id: registrationWindowId } = await params;
  const body = await request.json();
  const data = parseJsonBody<{
    syllabusCode?: string | null;
    normalCost: string | number;
    normalSales: string | number;
    lateCost: string | number;
    lateSales: string | number;
    highLateCost: string | number;
    highLateSales: string | number;
  }>(body, [
    "normalCost",
    "normalSales",
    "lateCost",
    "lateSales",
    "highLateCost",
    "highLateSales",
  ]);
  if (!data) return jsonError("Missing required fields");

  try {
    const result = await prefillCieOptionFeeRules({
      registrationWindowId,
      syllabusCode: data.syllabusCode,
      stages: {
        NORMAL: { costAmount: toNumber(data.normalCost), salesAmount: toNumber(data.normalSales) },
        LATE: { costAmount: toNumber(data.lateCost), salesAmount: toNumber(data.lateSales) },
        HIGH_LATE: {
          costAmount: toNumber(data.highLateCost),
          salesAmount: toNumber(data.highLateSales),
        },
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Prefill failed", 500);
  }
}
