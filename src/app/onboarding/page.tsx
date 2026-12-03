import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createPizzeria } from "@/lib/forneria/actions/onboarding";
import { claimPendingInvitesByEmail } from "@/lib/forneria/prospect-invite";
import { claimPendingOwnerTransfers } from "@/lib/forneria/owner-transfer";
import { claimPendingStaffInvites, listMemberPizzeriaIds } from "@/lib/forneria/staff";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { MenuFileField } from "@/components/forneria/onboarding/MenuFileField";
import { CUISINES, CUISINE_META, isCuisine } from "@/lib/forneria/cuisines";

export const metadata = { title: "Configure ton resto" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ cuisine?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Cuisine pré-choisie sur une landing verticale : query param (session
  // immédiate) ou user_metadata (posé au signUp, survit à la confirmation email).
  const { cuisine: queryCuisine } = await searchParams;
  const metaCuisine = user.user_metadata?.cuisine;
  const preselected =
    (queryCuisine && isCuisine(queryCuisine) && queryCuisine) ||
    (typeof metaCuisine === "string" && isCuisine(metaCuisine) && metaCuisine) ||
    "pizzeria";

  // Prospect invité (bandeau de la vitrine ou transfert admin) puis repreneur
  // d'un fonds de commerce, arrivés ici sans passer par le dashboard (le
  // signup et le callback de confirmation envoient à /onboarding) : leur
  // transfert se réclame AVANT le formulaire — sinon ils créeraient un
  // établissement qui bloquerait le claim. Même ordre que le layout dashboard.
  await claimPendingInvitesByEmail();
  await claimPendingOwnerTransfers();
  // Salarié invité arrivé ici par le chemin normal (signup, puis /onboarding) :
  // son rattachement se fait AVANT le formulaire, sinon il se créerait un
  // établissement à lui au lieu de rejoindre celui de son patron.
  await claimPendingStaffInvites();

  const { data: existing } = await supabase.from("pizzeria").select("slug").eq("owner_id", user.id).limit(1).maybeSingle();
  const isAdmin = isPlatformAdminEmail(user.email);
  if (existing && !isAdmin) redirect("/dashboard");
  if (!existing && (await listMemberPizzeriaIds()).length > 0) redirect("/dashboard");
  // Admin plateforme avec pizzeria(s) : le formulaire sert à créer une démo de plus.
  const isExtra = Boolean(existing && isAdmin);

  return (
    <main style={{ minHeight: "100vh", background: "var(--cream-100)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "min(480px,100%)" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.18em", fontSize: 13, color: "var(--tomato-500)", fontWeight: 500 }}>Buongiorno</div>
          <h1 style={{ margin: "8px 0 0", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,5vw,40px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
            {isExtra ? "Nouveau resto" : "On lance ton resto"}
          </h1>
          <p style={{ margin: "10px auto 0", maxWidth: 380, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-muted)" }}>
            Uploade ta carte : on la lit et on crée tes articles automatiquement. Tu pourras tout changer ensuite.
          </p>
        </div>
        <form
          action={createPizzeria}
          style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)", display: "flex", flexDirection: "column", gap: 18 }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>Type de resto</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8 }}>
              {CUISINES.map((c) => (
                <label
                  key={c}
                  style={{ display: "flex", alignItems: "flex-start", gap: 8, border: "1.5px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "10px 12px", cursor: "pointer", background: "var(--surface-card)" }}
                >
                  <input type="radio" name="cuisine" value={c} defaultChecked={c === preselected} style={{ marginTop: 3, accentColor: CUISINE_META[c].brand.primary }} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 700, color: "var(--ink-900)" }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: CUISINE_META[c].brand.primary, flex: "none" }} />
                      {CUISINE_META[c].label}
                    </span>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, lineHeight: 1.4, color: "var(--text-muted)" }}>{CUISINE_META[c].description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>Nom du restaurant</span>
            <input
              name="name"
              required
              placeholder="Bella Napoli"
              style={{ border: "1.5px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)", padding: "12px 14px", outline: "none" }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>Adresse du site (optionnel)</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>forneria.app/</span>
              <input
                name="slug"
                placeholder="bella-napoli"
                style={{ flex: 1, border: "1.5px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)", padding: "12px 14px", outline: "none" }}
              />
            </div>
          </label>
          <MenuFileField />
          <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>Lien de ta fiche Google Maps (optionnel)</span>
            <input
              name="google_maps_url"
              type="url"
              placeholder="https://maps.app.goo.gl/…"
              style={{ border: "1.5px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)", padding: "12px 14px", outline: "none" }}
            />
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12, lineHeight: 1.5, color: "var(--text-muted)" }}>
              On y reprend tes horaires d&apos;ouverture et on y récupérera les photos de tes plats pour illustrer ta carte.
            </span>
          </label>
          <button
            type="submit"
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              fontSize: 17,
              background: "var(--tomato-500)",
              color: "var(--cream-50)",
              border: "none",
              padding: "16px 30px",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
            }}
          >
            Créer mon site
          </button>
        </form>
        {isExtra && (
          <p style={{ textAlign: "center", marginTop: 16 }}>
            <Link href="/dashboard" style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
              ← Retour au dashboard
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
