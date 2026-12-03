import { describe, it, expect } from "vitest";
import { buildDemoSeed, DEMO_ORDER_REF_PREFIX, DEMO_RESERVATION_REF_PREFIX, type DemoSeedInput } from "./demo-seed";
import { aggregateCustomers, revenueByWeekday, type InsightOrder } from "./customers";
import { upsellStats } from "./upsell";
import { dateKeyInTz } from "./time";
import { ovenLoadDays } from "./availability";
import { DEFAULT_SCHEDULE } from "./defaults";
import type { MenuItem } from "./types";

const item = (id: string, name: string, type: MenuItem["type"], price: number, position: number): MenuItem => ({
  id,
  name,
  type,
  ingredients: "",
  price,
  dispo: true,
  position,
});

const MENU: MenuItem[] = [
  item("11111111-1111-4111-8111-111111111111", "Margherita", "pizza", 11.5, 1),
  item("22222222-2222-4222-8222-222222222222", "Reine", "pizza", 13, 2),
  item("33333333-3333-4333-8333-333333333333", "Diavola", "pizza", 13.5, 3),
  item("44444444-4444-4444-8444-444444444444", "Tartufo", "pizza", 16.5, 4),
  item("55555555-5555-4555-8555-555555555555", "Bruschetta", "entree", 7.5, 5),
  item("66666666-6666-4666-8666-666666666666", "Tiramisu", "dessert", 6.5, 6),
  item("77777777-7777-4777-8777-777777777777", "Limonata", "boisson", 4, 7),
];

const TZ = "Europe/Paris";

/** Un mardi (jour ouvert du schedule par défaut), en plein service du soir. */
const NOW = new Date("2026-08-25T18:00:00Z");

const INPUT: DemoSeedInput = {
  pizzeriaId: "00000000-0000-0000-0000-0000000000aa",
  menu: MENU,
  schedule: DEFAULT_SCHEDULE,
  timezone: TZ,
  deliveryFee: 2.5,
  now: NOW,
};

const plan = buildDemoSeed(INPUT);

/** Les commandes générées, vues comme le carnet clients et les stats les lisent. */
const asInsight = (): InsightOrder[] =>
  plan.orders.map((o, i) => ({
    id: String(i),
    public_ref: o.public_ref,
    client_name: o.client_name,
    first_name: o.first_name,
    last_name: o.last_name,
    phone: o.phone,
    email: o.email,
    items: o.items,
    total: o.total,
    mode: o.mode,
    status: o.status,
    source: o.source,
    marketing_consent: o.marketing_consent,
    created_at: o.created_at,
  }));

describe("buildDemoSeed — respect des horaires", () => {
  it("ne produit aucune commande un jour de fermeture", () => {
    // Le schedule par défaut ferme le lundi. Une commande ce jour-là ferait
    // apparaître du chiffre d'affaires un jour fermé dans « Meilleurs jours ».
    const closedDays = plan.orders.filter((o) => {
      const [y, m, d] = o.slot_date.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 1;
    });
    expect(closedDays).toEqual([]);
  });

  it("ne date aucune commande d'un jour de fermeture", () => {
    // created_at pilote le graphe « 7 derniers jours », « Meilleurs jours » et
    // l'heure de pointe : du chiffre d'affaires un lundi contredirait la fiche
    // horaires affichée juste à côté. Vaut aussi un jour fermé, où les
    // commandes actives sont datées du dernier service ouvert.
    const closedDay = buildDemoSeed({ ...INPUT, now: new Date("2026-08-24T10:00:00Z") });
    for (const plan of [buildDemoSeed(INPUT), closedDay]) {
      const mondays = plan.orders.filter(
        (o) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date(o.created_at)) === "Mon",
      );
      expect(mondays).toEqual([]);
    }
  });

  it("place chaque créneau dans une plage de service du jour", () => {
    const DOW = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
    const outside = plan.orders.filter((o) => {
      const [y, m, d] = o.slot_date.split("-").map(Number);
      const day = DEFAULT_SCHEDULE[DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]];
      return !(day.slots || []).some(([from, to]) => {
        const min = Number(from.split(":")[0]) * 60 + Number(from.split(":")[1]);
        const max = Number(to.split(":")[0]) * 60 + Number(to.split(":")[1]);
        return o.slot_mins >= min && o.slot_mins < max;
      });
    });
    expect(outside).toEqual([]);
  });

  it("écrit slot_date sans zéro de tête, comme dateKeyInTz", () => {
    // Le dashboard compare des CHAÎNES : un "2026-08-25" au lieu de "2026-8-25"
    // sortirait toutes les commandes du regroupement par jour.
    for (const o of plan.orders) expect(o.slot_date).toMatch(/^\d{4}-\d{1,2}-\d{1,2}$/);
    expect(plan.orders.some((o) => o.slot_date === dateKeyInTz(NOW, TZ))).toBe(true);
  });
});

describe("buildDemoSeed — visibilité dans le dashboard", () => {
  it("n'émet jamais de paiement pending ou failed", () => {
    // getOrders() et getOrdersForInsights() les excluent : la commande
    // existerait en base et nulle part à l'écran.
    expect(plan.orders.every((o) => o.payment_status === "paid" || o.payment_status === "unpaid")).toBe(true);
  });

  it("laisse des commandes actives aujourd'hui, sinon l'écran Commandes est vide", () => {
    // OrdersClient masque les terminées par défaut.
    const todayKey = dateKeyInTz(NOW, TZ);
    const active = plan.orders.filter((o) => o.slot_date === todayKey && o.status !== "remise" && o.status !== "annulee");
    expect(active.length).toBeGreaterThanOrEqual(3);
    expect(active.some((o) => o.status === "nouvelle")).toBe(true);
  });

  it("remplit le plan de charge du four sur les quatre jours affichés", () => {
    // Workload affiche J → J+3. Un four à 1/8 partout, ou trois onglets vides,
    // ne montrent rien de l'outil — le pic du service doit se voir.
    const config = { schedule: DEFAULT_SCHEDULE, slots: { interval: 15, capacity: 8, lead: 20 }, timezone: TZ };
    const booked = new Map<string, number>();
    for (const o of plan.orders) {
      const k = `${o.slot_date}_${o.slot_mins}`;
      booked.set(k, (booked.get(k) ?? 0) + o.pizza_count);
    }
    const days = ovenLoadDays(config, (dk, mins) => booked.get(`${dk}_${mins}`) ?? 0, NOW);
    const open = days.filter((d) => d.slots.length > 0);
    // Chaque jour ouvert de l'horizon a des pizzas au four…
    for (const d of open) {
      expect(d.slots.reduce((s, x) => s + (x.capacity - x.remaining), 0)).toBeGreaterThan(0);
    }
    // …et au moins un créneau approche la saturation : c'est le coup de feu.
    const peak = Math.max(...open.flatMap((d) => d.slots.map((x) => x.capacity - x.remaining)));
    expect(peak).toBeGreaterThanOrEqual(5);
  });

  it("bascule les commandes actives sur le prochain service quand le jour est fermé", () => {
    // Un lundi, Bella Napoli est fermée : sans ce report, l'écran Commandes
    // n'aurait rien à montrer le jour où Pierre fait ses captures.
    const monday = new Date("2026-08-24T10:00:00Z");
    const closedDay = buildDemoSeed({ ...INPUT, now: monday });
    const todayKey = dateKeyInTz(monday, TZ);
    const active = closedDay.orders.filter((o) => o.status === "nouvelle");
    expect(active.length).toBeGreaterThanOrEqual(3);
    // Reportées à demain, et jamais « en préparation » : rien n'a démarré.
    expect(active.every((o) => o.slot_date !== todayKey)).toBe(true);
    expect(closedDay.orders.some((o) => o.status === "en-cours")).toBe(false);
  });

  it("couvre les six derniers mois et les huit dernières semaines", () => {
    const months = new Set(plan.orders.map((o) => o.created_at.slice(0, 7)));
    expect(months.size).toBeGreaterThanOrEqual(6);
    const weeks = new Set(
      plan.orders.map((o) => Math.floor((NOW.getTime() - new Date(o.created_at).getTime()) / (7 * 86400000))),
    );
    for (let w = 0; w < 8; w++) expect(weeks.has(w)).toBe(true);
  });

  it("préfixe les références générées, seul critère de purge", () => {
    expect(plan.orders.every((o) => o.public_ref.startsWith(DEMO_ORDER_REF_PREFIX))).toBe(true);
    expect(plan.reservations.every((r) => r.public_ref.startsWith(DEMO_RESERVATION_REF_PREFIX))).toBe(true);
  });
});

describe("buildDemoSeed — pare-cron emails", () => {
  it("renseigne confirmation_sent_at sur toutes les commandes", () => {
    // Sans quoi la passe 5 du cron enverrait une vraie confirmation.
    expect(plan.orders.every((o) => !!o.confirmation_sent_at)).toBe(true);
  });

  it("renseigne les deux dates d'envoi des réservations", () => {
    expect(plan.reservations.every((r) => !!r.confirmation_sent_at && !!r.reminder_sent_at)).toBe(true);
  });

  it("renseigne sent_at sur tous les avis", () => {
    // Sans quoi la passe 4a relancerait la demande d'avis pour de vrai.
    expect(plan.reviews.every((r) => !!r.sent_at)).toBe(true);
  });

  it("couvre d'un avis toutes les commandes de la fenêtre du cron", () => {
    // La passe 1 balaie created_at > J-5 et s'arrête sur order_id UNIQUE.
    const covered = new Set(plan.reviews.map((r) => r.orderIndex));
    const uncovered = plan.orders
      .map((o, i) => ({ o, i }))
      .filter(({ o, i }) => o.status !== "annulee" && new Date(o.created_at).getTime() > NOW.getTime() - 5 * 86400000 && !covered.has(i));
    expect(uncovered).toEqual([]);
  });

  it("n'utilise que des coordonnées réservées à la fiction", () => {
    // Ces captures partent sur Instagram : aucune ne doit désigner un vrai
    // abonné ni une vraie boîte mail.
    expect(plan.orders.every((o) => /^063998\d{4}$/.test(o.phone))).toBe(true);
    expect(plan.orders.every((o) => o.email.endsWith("@example.com"))).toBe(true);
  });
});

describe("buildDemoSeed — cohérence des paniers", () => {
  it("ne commande que des articles de la carte fournie", () => {
    const ids = new Set(MENU.map((m) => m.id));
    for (const o of plan.orders) for (const it of o.items) if (it.id) expect(ids.has(it.id)).toBe(true);
  });

  it("calcule le total comme la somme des lignes, frais de livraison inclus", () => {
    for (const o of plan.orders.slice(0, 50)) {
      const lines = o.items.reduce((s, it) => s + (it.unit_price ?? 0) * it.qty, 0);
      const expected = lines + (o.mode === "livraison" ? INPUT.deliveryFee : 0);
      expect(o.total).toBeCloseTo(expected, 2);
    }
  });

  it("répartit les canaux : moitié en ligne, quart en salle, huitième par tel et comptoir", () => {
    // L'historique fait l'écrasante majorité du volume ; le carnet à venir
    // (quelques dizaines de lignes, sans « salle ») ne déplace pas la mesure.
    const share = (src: string) => plan.orders.filter((o) => o.source === src).length / plan.orders.length;
    expect(share("ligne")).toBeCloseTo(0.5, 1);
    expect(share("salle")).toBeCloseTo(0.25, 1);
    expect(share("tel")).toBeCloseTo(0.125, 1);
    expect(share("comptoir")).toBeCloseTo(0.125, 1);
  });

  it("n'envoie jamais en livraison une commande prise à table ou au comptoir", () => {
    // Le mode est DÉRIVÉ du canal : une commande prise en salle se mange sur
    // place, un client au comptoir emporte (ou s'installe).
    expect(plan.orders.filter((o) => o.source === "salle").every((o) => o.mode === "salle")).toBe(true);
    expect(plan.orders.filter((o) => o.source === "comptoir").every((o) => o.mode !== "livraison")).toBe(true);
  });

  it("ne renseigne une adresse qu'en livraison", () => {
    expect(plan.orders.every((o) => (o.mode === "livraison" ? !!o.address : o.address === null))).toBe(true);
  });
});

describe("buildDemoSeed — ce que les écrans en font", () => {
  it("produit des clients fidèles dans le carnet", () => {
    const customers = aggregateCustomers(asInsight());
    expect(customers.length).toBeGreaterThan(30);
    expect(customers.filter((c) => c.orderCount >= 5).length).toBeGreaterThanOrEqual(10);
  });

  it("fait du vendredi ou du samedi le meilleur jour", () => {
    const byDay = revenueByWeekday(asInsight(), TZ).filter((d) => d.days > 0);
    const best = [...byDay].sort((a, b) => b.avg - a.avg)[0];
    expect(["Vendredi", "Samedi"]).toContain(best.label);
  });

  it("mesure un taux de vente additionnelle non nul", () => {
    const stats = upsellStats(asInsight());
    expect(stats.onlineOrderCount).toBeGreaterThan(0);
    expect(stats.ordersWithUpsell).toBeGreaterThan(0);
    expect(stats.top.length).toBeGreaterThan(0);
  });

  it("garde une note moyenne haute mais pas parfaite, et des avis à modérer", () => {
    const submitted = plan.reviews.filter((r) => r.submitted_at && r.rating != null);
    expect(submitted.length).toBeGreaterThan(10);
    const avg = submitted.reduce((s, r) => s + (r.rating ?? 0), 0) / submitted.length;
    expect(avg).toBeGreaterThan(4.2);
    expect(avg).toBeLessThan(5);
    expect(submitted.some((r) => r.comment_status === "pending")).toBe(true);
  });

  it("ne note que des articles réellement commandés", () => {
    for (const r of plan.reviews) {
      const ordered = new Set(plan.orders[r.orderIndex].items.map((it) => it.id));
      for (const id of r.itemIds) expect(ordered.has(id)).toBe(true);
    }
  });

  it("ne note jamais deux fois le même article dans un avis", () => {
    // review_item porte UNIQUE(review_id, menu_item_id) : un panier avec deux
    // lignes du même article (nature + supplément) ferait échouer l'insert.
    for (const r of plan.reviews) expect(new Set(r.itemIds).size).toBe(r.itemIds.length);
  });

  it("rattache chaque avis à une commande distincte (order_id est UNIQUE)", () => {
    const indexes = plan.reviews.map((r) => r.orderIndex);
    expect(new Set(indexes).size).toBe(indexes.length);
  });
});

describe("buildDemoSeed — déterminisme", () => {
  it("rend exactement le même plan à graine et instant égaux", () => {
    expect(buildDemoSeed(INPUT)).toEqual(buildDemoSeed(INPUT));
  });

  it("rend des plans différents pour deux pizzerias", () => {
    const other = buildDemoSeed({ ...INPUT, pizzeriaId: "00000000-0000-0000-0000-0000000000ab" });
    expect(other.orders[0].client_name).not.toBe(plan.orders[0].client_name);
  });

  it("ne produit aucune commande sur une carte vide", () => {
    const empty = buildDemoSeed({ ...INPUT, menu: [] });
    expect(empty.orders).toEqual([]);
    expect(empty.reviews).toEqual([]);
  });
});
