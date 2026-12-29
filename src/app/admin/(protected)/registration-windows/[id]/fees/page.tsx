import { RegistrationWindowFeeRulesSwitch } from "@/components/fees/RegistrationWindowFeeRulesSwitch";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminRegistrationWindowFeesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <RegistrationWindowFeeRulesSwitch
      windowId={id}
      basePath="/admin/registration-windows"
      canConfigure
      showCosts
    />
  );
}
