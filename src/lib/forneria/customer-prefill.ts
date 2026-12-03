/**
 * Mémorisation des coordonnées client dans le navigateur pour préremplir le
 * formulaire de commande au retour. localStorage plutôt que cookie : pas
 * d'expiration (Chrome plafonne les cookies JS à 400 jours) et rien d'envoyé
 * au serveur. Clé volontairement globale, non namespacée par slug : sur
 * forneria.fr, le client retrouve ses coordonnées d'une pizzeria à l'autre ;
 * sur un domaine custom, il les re-saisit une fois puis est mémorisé là aussi.
 */

export type CustomerPrefill = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  savedAt: string;
};

const KEY = "forneria.customer";

export function loadCustomerPrefill(): CustomerPrefill | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<CustomerPrefill> | null;
    if (!p || typeof p !== "object") return null;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    const out: CustomerPrefill = {
      firstName: str(p.firstName),
      lastName: str(p.lastName),
      phone: str(p.phone),
      email: str(p.email),
      address: str(p.address),
      savedAt: str(p.savedAt),
    };
    if (!out.firstName && !out.lastName && !out.phone && !out.email) return null;
    return out;
  } catch {
    return null;
  }
}

export function saveCustomerPrefill(p: Omit<CustomerPrefill, "savedAt">): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...p, savedAt: new Date().toISOString() }));
  } catch {
    /* ignore (navigation privée, quota…) */
  }
}
