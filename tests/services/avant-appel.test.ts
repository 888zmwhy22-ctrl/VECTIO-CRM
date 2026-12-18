/**
 * MODE APPEL — « tout savoir avant de composer » (décision de Louis du
 * 08/12/2026) : tentatives, trois derniers échanges, dernier échange avec le
 * compte. Calculé des échanges consignés, rien à saisir en plus.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { compterTentatives, phraseTentatives, premiereLigne, resultatDe } from "@/lib/avant-appel";
import { lireAvantAppel } from "@/lib/services/avant-appel";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-08T10:00:00");
const le = (jour: string) => new Date(`${jour}T10:00:00`);

async function echange(donnees: {
  contactId: string;
  auteurId: string;
  jour: string;
  type?: string;
  issueAppel?: string | null;
  compteRendu?: string | null;
  etapeBusiness?: string | null;
  etatRendezVous?: string | null;
}) {
  return db.activite.create({
    data: {
      type: donnees.type ?? "APPEL",
      sujet: "Échange",
      contactId: donnees.contactId,
      auteurId: donnees.auteurId,
      issueAppel: donnees.issueAppel ?? null,
      compteRendu: donnees.compteRendu ?? null,
      etapeBusiness: donnees.etapeBusiness ?? null,
      etatRendezVous: donnees.etatRendezVous ?? null,
      dateActivite: le(donnees.jour),
    },
  });
}

describe("les règles pures", () => {
  it("la première ligne non vide d'une note, coupée proprement", () => {
    expect(premiereLigne("\n  a déjà une ESN pour le cloud\nrappeler en mars")).toBe("a déjà une ESN pour le cloud");
    expect(premiereLigne("   \n ")).toBeNull();
    expect(premiereLigne(null)).toBeNull();
    expect(premiereLigne("x".repeat(200))).toHaveLength(120);
  });

  it("le résultat : l'issue d'appel, sinon l'état du RDV, sinon le type", () => {
    expect(resultatDe({ type: "APPEL", issueAppel: "PAS_INTERESSE", etapeBusiness: null, etatRendezVous: null })).toEqual({ libelle: "Pas intéressé", ton: "danger" });
    expect(resultatDe({ type: "RDV", issueAppel: null, etapeBusiness: "P_PLUS", etatRendezVous: "PRIS" }).libelle).toBe("RDV planifié");
    expect(resultatDe({ type: "EMAIL", issueAppel: null, etapeBusiness: null, etatRendezVous: null }).libelle).toBe("Email");
  });

  it("les tentatives : chaque appel compte, la dernière est la plus récente", () => {
    const tentatives = compterTentatives([
      { type: "APPEL", dateActivite: le("2026-11-20") },
      { type: "EMAIL", dateActivite: le("2026-12-05") },
      { type: "APPEL", dateActivite: le("2026-12-03") },
      { type: "APPEL", dateActivite: le("2026-11-01") },
    ]);
    expect(tentatives).toEqual({ nombre: 3, derniereLe: le("2026-12-03") });
    const jour = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    expect(phraseTentatives(tentatives, jour)).toBe("3 tentatives, dernière le 03/12");
    expect(phraseTentatives({ nombre: 1, derniereLe: le("2026-12-03") }, jour)).toBe("1 tentative, dernière le 03/12");
    expect(phraseTentatives({ nombre: 0, derniereLe: null }, jour)).toBe("Aucune tentative d'appel");
  });
});

describe("ce que la carte du mode appel lit", () => {
  it("tentatives, trois derniers échanges (date, qui, résultat, note) et le dernier échange du compte", async () => {
    const louis = await creerUtilisateur("MANAGER", { prenom: "Louis" });
    const paul = await creerUtilisateur("MANAGER", { prenom: "Paul" });
    const compte = await creerCompte("Nova Retail");
    const appele = await creerContact({ compteId: compte.id, proprietaireId: louis.id, nom: "Appelé" });
    // Un autre contact du compte, suivi par un collègue d'une autre branche.
    const claire = await creerContact({ compteId: compte.id, proprietaireId: paul.id, prenom: "Claire", nom: "Fontaine" });

    for (const jour of ["2026-11-01", "2026-11-15", "2026-11-28"]) {
      await echange({ contactId: appele.id, auteurId: louis.id, jour, issueAppel: "NRP" });
    }
    await echange({ contactId: appele.id, auteurId: louis.id, jour: "2026-12-03", issueAppel: "PAS_INTERESSE", compteRendu: "a déjà une ESN pour le cloud\nà revoir" });
    await echange({ contactId: appele.id, auteurId: louis.id, jour: "2026-12-04", type: "NOTE", compteRendu: "une note n'est pas un échange" });
    await echange({ contactId: appele.id, auteurId: louis.id, jour: "2026-12-20", issueAppel: "RAPPELER" });
    await echange({ contactId: claire.id, auteurId: paul.id, jour: "2026-11-28", type: "RDV", etapeBusiness: "P_PLUS", etatRendezVous: "PRIS" });

    const avant = attendreReussite(await lireAvantAppel(appele.id, contexteDUn(louis), MAINTENANT));
    expect(avant.tentatives).toEqual({ nombre: 4, derniereLe: le("2026-12-03") });
    expect(avant.echanges).toHaveLength(3);
    expect(avant.echanges[0]).toMatchObject({ le: le("2026-12-03"), qui: "Louis", resultat: { libelle: "Pas intéressé" }, note: "a déjà une ESN pour le cloud" });
    expect(avant.autresEchanges).toBe(1);
    // Claire est suivie par Paul, hors du périmètre de Louis : on dit qu'un
    // collègue y est passé, sans la nommer.
    expect(avant.compte).toMatchObject({ nom: "Nova Retail", interlocuteur: null, par: "Paul", echange: { rendezVous: true, le: le("2026-11-28") } });

    // Dans l'autre sens : Claire visible (suivie par Louis), elle est nommée.
    await db.contact.update({ where: { id: claire.id }, data: { proprietaireId: louis.id } });
    const nomme = attendreReussite(await lireAvantAppel(appele.id, contexteDUn(louis), MAINTENANT));
    expect(nomme.compte?.interlocuteur).toBe("Claire Fontaine");
  });

  it("jamais contacté : zéro tentative, aucun échange, rien sur le compte", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: bm.id });
    const avant = attendreReussite(await lireAvantAppel(contact.id, contexteDUn(bm), MAINTENANT));
    expect(avant).toEqual({ tentatives: { nombre: 0, derniereLe: null }, echanges: [], autresEchanges: 0, compte: null });
  });

  it("un contact qu'on ne voit pas : « introuvable », rien de son historique", async () => {
    const [moi, autre] = await Promise.all([creerUtilisateur("MANAGER"), creerUtilisateur("MANAGER")]);
    const compte = await creerCompte("Compte d'un autre");
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: autre.id } });
    const contact = await creerContact({ compteId: compte.id, proprietaireId: autre.id });
    await echange({ contactId: contact.id, auteurId: autre.id, jour: "2026-12-01", compteRendu: "secret" });
    attendreEchec(await lireAvantAppel(contact.id, contexteDUn(moi), MAINTENANT));
  });
});
