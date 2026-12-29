import { CieRegistrationWindowFeeRules } from "@/components/fees/CieRegistrationWindowFeeRules";
import { RegistrationWindowFeeRules } from "@/components/fees/RegistrationWindowFeeRules";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { prisma } from "@/lib/prisma";

export async function RegistrationWindowFeeRulesSwitch({
  windowId,
  basePath,
  canConfigure,
  showCosts,
}: {
  windowId: string;
  basePath: "/admin/registration-windows" | "/exam-office/registration-windows";
  canConfigure?: boolean;
  showCosts?: boolean;
}) {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: windowId },
    select: { examBoard: { select: { code: true, name: true } } },
  });
  const cie = window
    ? isCieExamBoard(window.examBoard.code, window.examBoard.name)
    : false;

  if (cie) {
    return (
      <CieRegistrationWindowFeeRules
        windowId={windowId}
        basePath={basePath}
        canConfigure={canConfigure}
        showCosts={showCosts}
      />
    );
  }

  return (
    <RegistrationWindowFeeRules
      windowId={windowId}
      basePath={basePath}
      canConfigure={canConfigure}
      showCosts={showCosts}
    />
  );
}
