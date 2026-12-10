/**
 * Lot « Flunter » (décisions de Louis du 08/12/2026) — la correspondance des
 * issues d'appel, et les appels vers des contacts inconnus. Sur un faux
 * Flunter, formes de la spécification publique relue le 08/12/2026.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { issueDeLAppel, issueParDefaut, libelleIssueFlunter } from "@/lib/flunter/issues";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { enregistrerReglageIssuesFlunter, lireReglageIssuesFlunter } from "@/lib/services/flunter-issues";
import {
  creerContactDepuisAppel,
  ignorerAppelInconnu,
  lireAppelInconnuPourContact,
  listerAppelsInconnus,
} from "@/lib/services/flunter-inconnus";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 8, 18, 0);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;
const unMobile = () => `+336${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

function appel(extra: Record<string, unknown>) {
  return {
    uuid: `appel-${unique()}`,
    to: unMobile(),
    isIncoming: false,
    callStatus: 7,
    callOutcome: null,
    callDuration: 95,
    voiceMailMessageUrl: null,
    createdAt: "2026-12-08T09:30:00Z",
    contact: { uuid: `c-${unique()}`, email: null, name: "Inconnu" },
    ...extra,
  };
}

const ISSUES = {
  "0": { label: "outcome.not_interested", value: 0, enabled: true },
  "3": { label: "outcome.call_back", value: 3, enabled: true },
  "4": { label: "outcome.wrong_contact.custom.1", value: 4, enabled: false },
};

function fauxFlunter(email: string, appels: unknown[], contacts: Record<string, unknown> = {}) {
  const chemins: string[] = [];
  const lire: LecteurFlunter = async (adresse) => {
    const chemin = new URL(adresse).pathname;
    chemins.push(chemin);
    const corps = chemin.endsWith("/users")
      ? { data: [{ uuid: "u-1", email }] }
      : chemin.endsWith("/outcomes")
        ? { data: ISSUES }
        : chemin.includes("/contacts/")
          ? { data: contacts[chemin.split("/").pop() ?? ""] ?? {} }
          : { data: { results: appels, totalPages: 1, currentPage: 1 } };
    return { ok: true, status: 200, json: async () => corps };
  };
  return { lire, chemins };
}

afterEach(() => vi.unstubAllEnvs());

describe("les issues Flunter (fonctions pures)", () => {
  it("se traduisent et se déduisent prudemment", () => {
    expect(libelleIssueFlunter("outcome.not_interested")).toBe("Pas intéressé");
    expect(libelleIssueFlunter("outcome.wrong_contact.custom.1")).toBe("Mauvais contact (personnalisée 1)");
    expect(issueParDefaut("outcome.not_interested")).toBe("PAS_INTERESSE");
    expect(issueParDefaut("Pas intéressé")).toBe("PAS_INTERESSE");
    expect(issueParDefaut("outcome.call_back")).toBe("RAPPELER");
    expect(issueParDefaut("Messagerie")).toBe("REPONDEUR");
    // Ni rendez-vous, ni intéressé, ni mauvais contact : rien n'est inventé.
    expect(issueParDefaut("outcome.meeting_booked")).toBeNull();
    expect(issueParDefaut("outcome.interested")).toBeNull();
    expect(issueParDefaut("outcome.wrong_contact")).toBeNull();
  });

  it("les faits de l'appel passent avant l'issue choisie, et le réglage avant le défaut", () => {
    const libelles = new Map([[0, "outcome.not_interested"]]);
    expect(issueDeLAppel({ messagerie: true, statut: 7, issue: 0 }, new Map(), libelles)).toBe("REPONDEUR");
    expect(issueDeLAppel({ messagerie: false, statut: 4, issue: 0 }, new Map(), libelles)).toBe("NRP");
    expect(issueDeLAppel({ messagerie: false, statut: 7, issue: 0 }, new Map(), libelles)).toBe("PAS_INTERESSE");
    expect(issueDeLAppel({ messagerie: false, statut: 7, issue: 0 }, new Map([[0, "RAPPELER"]]), libelles)).toBe("RAPPELER");
    // Réglée à « aucune » : le réglage gagne, même sur un libellé reconnu.
    expect(issueDeLAppel({ messagerie: false, statut: 7, issue: 0 }, new Map([[0, null]]), libelles)).toBeNull();
    // Une valeur hors liste en base n'est jamais recopiée.
    expect(issueDeLAppel({ messagerie: false, statut: 7, issue: 0 }, new Map([[0, "RDV_PRIS"]]), libelles)).toBeNull();
  });
});

describe("la correspondance des issues, dans Administration", () => {
  it("se lit avec la liste de Flunter, s'enregistre au journal, et s'applique à l'import", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ telephone: "06 11 22 33 44", proprietaireId: moi.id });
    const appels = [appel({ to: "+33611223344", callOutcome: 3 })];
    const { lire } = fauxFlunter(moi.email, appels);

    const reglage = attendreReussite(await lireReglageIssuesFlunter(contexteDUn(admin), { lire }));
    expect(reglage.lignes.map((l) => [l.valeur, l.libelle, l.issue, l.parDefaut, l.active])).toEqual([
      [0, "Pas intéressé", "PAS_INTERESSE", true, true],
      [3, "À rappeler", "RAPPELER", true, true],
      [4, "Mauvais contact (personnalisée 1)", null, true, false],
    ]);
    // Un Business Manager ne règle rien.
    attendreEchec(await lireReglageIssuesFlunter(contexteDUn(moi), { lire }));
    attendreEchec(await enregistrerReglageIssuesFlunter({ lignes: [{ valeur: 3, cle: "outcome.call_back", issue: "NRP" }] }, contexteDUn(moi)));
    // 10/12/2026 : « RDV pris » se RÈGLE (il signale un P+ à confirmer dans
    // Ma journée), mais l'import n'en déduit toujours rien (voir plus haut).
    attendreReussite(await enregistrerReglageIssuesFlunter({ lignes: [{ valeur: 0, cle: "outcome.not_interested", issue: "RDV_PRIS" }] }, contexteDUn(admin)));
    // Une valeur hors liste reste refusée par le schéma.
    attendreEchec(await enregistrerReglageIssuesFlunter({ lignes: [{ valeur: 3, cle: "outcome.call_back", issue: "BESOIN_DETECTE" }] }, contexteDUn(admin)));

    const enregistre = attendreReussite(
      await enregistrerReglageIssuesFlunter({ lignes: [{ valeur: 3, cle: "outcome.call_back", issue: "PAS_INTERESSE" }] }, contexteDUn(admin)),
    );
    expect(enregistre.modifiees).toBe(1);
    expect(await db.journalModification.count({ where: { objet: "ISSUE_FLUNTER", objetId: "3" } })).toBe(1);

    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire, maintenant: MAINTENANT }));
    const consigne = await db.activite.findFirstOrThrow({ where: { contactId: contact.id } });
    expect(consigne.issueAppel).toBe("PAS_INTERESSE");
  });
});

describe("les appels vers des contacts inconnus", () => {
  async function importerUnInconnu(extraContact: Record<string, unknown> = {}) {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Méridien Tech ${unique()}`);
    const numeroAppele = unMobile();
    const contactUuid = `c-${unique()}`;
    const { lire, chemins } = fauxFlunter(
      moi.email,
      [appel({ to: numeroAppele, callOutcome: 0, contact: { uuid: contactUuid, email: null, name: "Ada Lovelace" } })],
      {
        [contactUuid]: { firstName: "Ada", lastName: `Lovelace ${unique()}`, email: `ada-${unique()}@meridien.fr`, company: compte.nom, jobTitle: "DSI", ...extraContact },
      },
    );
    const bilan = attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire, maintenant: MAINTENANT }));
    return { moi, compte, numeroAppele, lire, chemins, bilan };
  }

  it("sont gardés une fois, pré-remplissent la fiche, et la création y consigne l'appel", async () => {
    const { moi, compte, numeroAppele, lire, bilan } = await importerUnInconnu();
    expect(bilan.ecartes[0].motif).toContain("Contact inconnu");
    // Un second import ne le garde pas deux fois.
    await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire, maintenant: MAINTENANT });

    const liste = attendreReussite(await listerAppelsInconnus(contexteDUn(moi)));
    expect(liste.total).toBe(1);
    expect(liste.lignes[0]).toMatchObject({ telephone: numeroAppele, entreprise: compte.nom, issue: "Pas intéressé" });
    // Un collègue ne voit pas MES appels.
    const collegue = await creerUtilisateur("MANAGER");
    expect(attendreReussite(await listerAppelsInconnus(contexteDUn(collegue))).total).toBe(0);
    attendreEchec(await lireAppelInconnuPourContact(liste.lignes[0].id, contexteDUn(collegue)));

    const { lecture } = attendreReussite(await lireAppelInconnuPourContact(liste.lignes[0].id, contexteDUn(moi)));
    expect(lecture.champs).toMatchObject({ prenom: "Ada", telephone: numeroAppele, intitulePoste: "DSI" });
    expect(lecture.compte).toMatchObject({ genre: "RETENU", compteId: compte.id });

    const cree = attendreReussite(
      await creerContactDepuisAppel(
        liste.lignes[0].id,
        { prenom: "Ada", nom: lecture.champs.nom, email: lecture.champs.email, mobile: numeroAppele, compteId: compte.id, source: "APPEL_FLUNTER", statut: "A_CONTACTER" },
        null,
        contexteDUn(moi),
        MAINTENANT,
      ),
    );
    expect(cree).toMatchObject({ compteId: compte.id, proprietaireId: moi.id, source: "APPEL_FLUNTER" });
    const activite = await db.activite.findFirstOrThrow({ where: { contactId: cree.id } });
    expect(activite).toMatchObject({ sourceExterne: "FLUNTER_APPEL", issueAppel: "PAS_INTERESSE", auteurId: moi.id });

    // L'identité gardée est effacée ; un import suivant ne doublonne pas l'appel.
    const ligne = await db.appelFlunterInconnu.findUniqueOrThrow({ where: { id: liste.lignes[0].id } });
    expect(ligne).toMatchObject({ prenom: null, nom: null, email: null, telephone: null, entreprise: null, contactId: cree.id });
    const encore = attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire, maintenant: MAINTENANT }));
    expect(encore).toMatchObject({ consignes: 0, dejaConnus: 1 });
    expect(await db.activite.count({ where: { contactId: cree.id } })).toBe(1);
  });

  it("un numéro déjà au CRM est refusé, en disant qui le suit", async () => {
    const { moi, numeroAppele } = await importerUnInconnu();
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    await creerContact({ nom: `Déjà là ${unique()}`, mobile: numeroAppele.replace("+33", "0"), proprietaireId: collegue.id });
    const [ligne] = attendreReussite(await listerAppelsInconnus(contexteDUn(moi))).lignes;
    const refus = attendreEchec(
      await creerContactDepuisAppel(ligne.id, { prenom: "Ada", nom: "Lovelace", mobile: numeroAppele, source: "APPEL_FLUNTER", statut: "A_CONTACTER" }, null, contexteDUn(moi)),
    );
    expect(refus.message).toContain("porte déjà ce numéro, suivi par Inès");
  });

  it("une adresse déjà au CRM est refusée par la création ordinaire", async () => {
    const email = `deja-${unique()}@meridien.fr`;
    const { moi } = await importerUnInconnu({ email });
    await creerContact({ nom: `Doublon ${unique()}`, email, proprietaireId: moi.id });
    const [ligne] = attendreReussite(await listerAppelsInconnus(contexteDUn(moi))).lignes;
    const { lecture } = attendreReussite(await lireAppelInconnuPourContact(ligne.id, contexteDUn(moi)));
    expect(lecture.doublon).toBeTruthy();
    attendreEchec(await creerContactDepuisAppel(ligne.id, { prenom: "Ada", nom: "Lovelace", email, source: "APPEL_FLUNTER", statut: "A_CONTACTER" }, null, contexteDUn(moi)));
    // Refusé : l'appel reste à traiter.
    expect(attendreReussite(await listerAppelsInconnus(contexteDUn(moi))).total).toBe(1);
  });

  it("« Ignorer » le retire et efface ce qu'on savait de la personne", async () => {
    const { moi } = await importerUnInconnu();
    const [ligne] = attendreReussite(await listerAppelsInconnus(contexteDUn(moi))).lignes;
    attendreReussite(await ignorerAppelInconnu(ligne.id, contexteDUn(moi), MAINTENANT));
    expect(attendreReussite(await listerAppelsInconnus(contexteDUn(moi))).total).toBe(0);
    expect(await db.appelFlunterInconnu.findUniqueOrThrow({ where: { id: ligne.id } })).toMatchObject({ nom: null, telephone: null, traiteLe: MAINTENANT });
    attendreEchec(await ignorerAppelInconnu(ligne.id, contexteDUn(moi)));
  });
});
