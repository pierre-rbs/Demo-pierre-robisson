import { requireSection } from "@/lib/forneria/section-gate";
import { StandardClient } from "@/components/forneria/dashboard/StandardClient";
import { getMenu } from "@/lib/forneria/queries";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { smsConfigured } from "@/lib/forneria/integrations/sms";
import { getPhoneCalls } from "@/lib/forneria/standard/queries";
import { standardConfigured } from "@/lib/forneria/standard/provisioning";
import { getStandardMonthCost, usageWindows } from "@/lib/forneria/standard/usage";
import { createServiceClient } from "@/lib/supabase/service";

export default async function DashStandardPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const { config, membership } = await requireSection("standard");
  const { setup } = await searchParams;
  const [calls, menu, admin] = await Promise.all([config.standardEnabled ? getPhoneCalls(config.id) : Promise.resolve([]), getMenu(config.id), isPlatformAdmin()]);
  // Le coût du mois n'est montré qu'à l'admin plateforme (pilote) : il se lit
  // en service role, hors de la page du pizzaiolo.
  const usage = admin && config.standardEnabled ? await getStandardMonthCost(createServiceClient(), config.id, usageWindows(new Date(), config.timezone).month, !!config.standardNumber) : null;
  return (
    <StandardClient
      config={config}
      calls={calls}
      menu={menu}
      role={membership.role}
      isPlatformAdmin={admin}
      standardConfigured={standardConfigured()}
      smsConfigured={smsConfigured()}
      usage={usage}
      initialSetup={setup === "1"}
    />
  );
}
