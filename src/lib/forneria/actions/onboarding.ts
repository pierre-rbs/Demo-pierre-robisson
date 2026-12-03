"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { setActivePizzeriaCookie } from "../active-pizzeria";
import { isPlatformAdminEmail } from "../platform-admin";
import { createPizzeriaFromForm } from "../create-pizzeria";
import { listMemberPizzeriaIds } from "../staff";
import { startTour } from "../onboarding-tour-server";
import { getPostHogClient } from "@/lib/posthog-server";
import { ensureSubscription } from "../subscription-store";

export async function createPizzeria(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // 1 pizzeria par compte (l'admin plateforme crée des démos en plus).
  if (!isPlatformAdminEmail(user.email)) {
    const { data: existing } = await supabase.from("pizzeria").select("id").eq("owner_id", user.id).limit(1).maybeSingle();
    if (existing) redirect("/dashboard");
    // Et un salarié n'en crée pas non plus : il travaille chez quelqu'un, son
    // dashboard existe déjà. Sans ce garde, un serveur qui atterrirait sur
    // /onboarding se fabriquerait un établissement fantôme qui prendrait
    // ensuite le pas sur celui de son patron (getActivePizzeriaRow sert la
    // propriété avant l'appartenance).
    if ((await listMemberPizzeriaIds()).length > 0) redirect("/dashboard");
  }

  // Un site créé par l'admin plateforme est une démo (toggleable ensuite sur
  // /dashboard/sites) — un vrai pizzaiolo crée toujours un site client.
  const pz = await createPizzeriaFromForm(supabase, user.id, formData, {
    isDemo: isPlatformAdminEmail(user.email),
  });
  if (!pz) {
    redirect("/onboarding?error=1");
  }

  // Pizzaiolo self-serve : tuto « Bien démarrer » sur sa carte vide. Les démos
  // de l'admin plateforme n'en déclenchent pas (il sera posé au transfert).
  if (!isPlatformAdminEmail(user.email)) {
    await startTour(createServiceClient(), pz.id, "self_serve", user.id);
    // L'essai commence maintenant : 14 jours, puis le mur sans carte.
    await ensureSubscription(pz.id);
  }

  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: user.id,
    event: "pizzeria_created",
    properties: {
      pizzeria_id: pz.id,
      pizzeria_slug: pz.slug,
    },
  });
  await posthog.flush();

  // Pizzeria fraîche = pizzeria active : garantit que l'admin multi-démos
  // atterrit sur celle qu'il vient de créer (inoffensif pour un compte normal).
  await setActivePizzeriaCookie(pz.id);

  redirect("/dashboard");
}
