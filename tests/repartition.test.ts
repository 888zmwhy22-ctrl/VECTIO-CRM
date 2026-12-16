/**
 * Répartir des prospects entre BM — le calcul pur (lot « Listes par BM »,
 * décisions de Louis du 16/12/2026). On ne coupe jamais un compte entre deux
 * BM ; un compte attribué va à son BM ; un compte déjà en liste reste chez ce
 * BM ; une réservation entraîne le compte, sauf conflit, alors écartée.
 */
import { describe, expect, it } from "vitest";
import { planifierRepartition, type CompteARepartir, type ContactARepartir } from "@/lib/repartition";

const A = { id: "a", libelle: "Aline" };
const B = { id: "b", libelle: "Basile" };
const C = { id: "c", libelle: "Cyril" };

const contact = (id: string, surcharge: Partial<ContactARepartir> = {}): ContactARepartir => ({
  id,
  nom: `Contact ${id}`,
  oppose: false,
  demarchable: true,
  telephone: true,
  liste: null,
  reservePar: null,
  campagneFlunterEnAttente: null,
  ...surcharge,
});
const compte = (cle: string, contacts: ContactARepartir[], surcharge: Partial<CompteARepartir> = {}): CompteARepartir => ({
  cle,
  nom: `Compte ${cle}`,
  porteur: null,
  contacts,
  bmHorsSelection: [],
  ...surcharge,
});
const bmDe = (plan: ReturnType<typeof planifierRepartition>, contactId: string) =>
  plan.parBm.find((p) => p.contacts.some((c) => c.contactId === contactId))?.bm.id ?? null;
const raisonDe = (plan: ReturnType<typeof planifierRepartition>, contactId: string) =>
  plan.ecartes.find((e) => e.contactId === contactId)?.raison ?? null;

describe("répartir : un compte n'est jamais coupé", () => {
  it("tous les contacts d'un compte vont au même BM ; aucun contact en double", () => {
    const plan = planifierRepartition(
      [compte("1", [contact("1a"), contact("1b"), contact("1c")]), compte("2", [contact("2a")]), compte("3", [contact("3a"), contact("3b")])],
      [A, B],
      { type: "EGAL" },
    );
    expect(new Set(["1a", "1b", "1c"].map((id) => bmDe(plan, id))).size).toBe(1);
    expect(new Set(["3a", "3b"].map((id) => bmDe(plan, id))).size).toBe(1);
    const tous = plan.parBm.flatMap((p) => p.contacts.map((c) => c.contactId));
    expect(tous.length).toBe(new Set(tous).size);
    expect(tous.length).toBe(6);
    // Parts égales : 3 et 3 (le gros compte d'un côté, les deux autres de l'autre).
    expect(plan.parBm.map((p) => p.contacts.length).sort()).toEqual([3, 3]);
  });

  it("un compte attribué va à son BM, ou ses contacts sont écartés et nommés", () => {
    const plan = planifierRepartition(
      [compte("1", [contact("1a")], { porteur: B }), compte("2", [contact("2a")], { porteur: C })],
      [A, B],
      { type: "EGAL" },
    );
    expect(bmDe(plan, "1a")).toBe("b");
    expect(raisonDe(plan, "2a")).toMatch(/attribué à Cyril/);
  });

  it("un compte dont un contact est déjà dans une liste active de B va à B ; un compte partagé est écarté", () => {
    const plan = planifierRepartition(
      [
        compte("1", [contact("1a")], { bmHorsSelection: [{ id: "b", libelle: "Basile", liste: "Q4" }] }),
        compte("2", [contact("2a")], {
          bmHorsSelection: [
            { id: "a", libelle: "Aline", liste: "L1" },
            { id: "b", libelle: "Basile", liste: "L2" },
          ],
        }),
      ],
      [A, B],
      { type: "EGAL" },
    );
    expect(bmDe(plan, "1a")).toBe("b");
    expect(raisonDe(plan, "2a")).toMatch(/partagé entre Aline et Basile/);
  });

  it("un contact réservé par B entraîne son compte chez B ; en conflit avec un compte attribué à A, il est écarté", () => {
    const plan = planifierRepartition(
      [
        compte("1", [contact("1a", { reservePar: B }), contact("1b")]),
        compte("2", [contact("2a", { reservePar: B }), contact("2b")], { porteur: A }),
      ],
      [A, B],
      { type: "EGAL" },
    );
    expect(bmDe(plan, "1a")).toBe("b");
    expect(bmDe(plan, "1b")).toBe("b");
    expect(bmDe(plan, "2b")).toBe("a");
    expect(raisonDe(plan, "2a")).toMatch(/réservé par Basile/);
  });

  it("opposés, sans téléphone, encore dans une campagne Flunter : écartés et nommés, sans couper le compte", () => {
    const plan = planifierRepartition(
      [compte("1", [contact("1a", { oppose: true }), contact("1b", { telephone: false }), contact("1c", { campagneFlunterEnAttente: "Q3" }), contact("1d")])],
      [A],
      { type: "EGAL" },
    );
    expect(raisonDe(plan, "1a")).toMatch(/opposé/);
    expect(raisonDe(plan, "1b")).toMatch(/sans téléphone/);
    expect(raisonDe(plan, "1c")).toMatch(/campagne Flunter de la liste « Q3 »/);
    expect(bmDe(plan, "1d")).toBe("a");
  });
});

describe("répartir : déjà en liste, redistribuer, nombre par BM", () => {
  const enListe = (id: string, bm: typeof A, listeId = `liste-${bm.id}`) =>
    contact(id, { liste: { id: listeId, nom: `Liste ${bm.libelle}`, bmId: bm.id, bmLibelle: bm.libelle } });

  it("par défaut, un contact déjà dans une liste active ne bouge pas (et son compte reste chez son BM)", () => {
    const plan = planifierRepartition([compte("1", [enListe("1a", A), contact("1b")])], [A, B], { type: "EGAL" });
    expect(bmDe(plan, "1a")).toBeNull();
    expect(plan.dejaPresents).toBe(1);
    expect(bmDe(plan, "1b")).toBe("a");
  });

  it("« redistribuer » déplace un compte, de préférence chez un autre BM", () => {
    const plan = planifierRepartition([compte("1", [enListe("1a", A), enListe("1b", A)])], [A, B], { type: "EGAL" }, { redistribuer: true });
    expect(bmDe(plan, "1a")).toBe("b");
    expect(plan.parBm.find((p) => p.bm.id === "b")?.contacts.map((c) => c.depuis?.id)).toEqual(["liste-a", "liste-a"]);
  });

  it("relancer la répartition : ceux déjà dans la liste de leur BM ne comptent pas, seuls les nouveaux partent", () => {
    const listeDeRepartition = new Map([["a", "rep-a"]]);
    const plan = planifierRepartition(
      [compte("1", [enListe("1a", A, "rep-a"), contact("1b")])],
      [A, B],
      { type: "EGAL" },
      { listeDeRepartition },
    );
    expect(plan.dejaPresents).toBe(1);
    expect(plan.parBm.find((p) => p.bm.id === "a")?.contacts.map((c) => c.contactId)).toEqual(["1b"]);
  });

  it("nombre par BM : au-delà, les comptes restants sont écartés et nommés", () => {
    const plan = planifierRepartition(
      [compte("1", [contact("1a"), contact("1b")]), compte("2", [contact("2a")]), compte("3", [contact("3a")])],
      [A, B],
      { type: "NOMBRE", parBm: { a: 2, b: 1 } },
    );
    expect(plan.parBm.find((p) => p.bm.id === "a")?.contacts.length).toBe(2);
    expect(plan.parBm.find((p) => p.bm.id === "b")?.contacts.length).toBe(1);
    expect(plan.ecartes.map((e) => e.raison)).toEqual(["les nombres demandés par BM sont atteints"]);
  });
});
