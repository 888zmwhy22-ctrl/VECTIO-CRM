/**
 * Un résultat d'appel CORRIGÉ dans Flunter après l'import (décision de Louis
 * du 11/12/2026) : « Ne répond pas » devenu « Rendez-vous pris » se reporte
 * sur le miroir du contact — donc sur l'alerte « RDV pris via Flunter à
 * confirmer » —, sans jamais recréer l'appel. Un appel inchangé reste « déjà
 * connu », rien n'est réécrit. Sur un faux Flunter, aucun appel réseau.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { lireRdvFlunterAConfirmer } from "@/lib/services/rdv-flunter";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 11, 18, 0);
const PLUS_TARD = new Date(2026, 11, 11, 18, 30);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;
// Des valeurs propres à ce fichier : le référentiel des résultats est commun à la base.
const base = 900_000 + Math.floor(Math.random() * 90_000) * 3;
const NE_REPOND_PAS = base;
const RDV_PRIS = base + 1;
const PAS_INTERESSE = base + 2;
const ISSUES = {
  [NE_REPOND_PAS]: { label: "outcome.no_answer", value: NE_REPOND_PAS, enabled: true },
  [RDV_PRIS]: { label: "outcome.meeting_booked", value: RDV_PRIS, enabled: true },
  [PAS_INTERESSE]: { label: "outcome.not_interested", value: PAS_INTERESSE, enabled: true },
};

/** Un faux Flunter dont on peut changer le résultat d'un appel entre deux lectures. */
function fauxFlunter(email: string, appels: Record<string, unknown>[]) {
  const lire: LecteurFlunter = async (adresse) => {
    const chemin = new URL(adresse).pathname;
    const corps = chemin.endsWith("/users")
      ? { data: [{ uuid: "u-1", email }] }
      : chemin.endsWith("/outcomes")
        ? { data: ISSUES }
        : chemin.includes("/contacts/")
          ? { data: {} }
          : { data: { results: appels, totalPages: 1, currentPage: 1 } };
    return { ok: true, status: 200, json: async () => corps };
  };
  return lire;
}

/** Un contact à moi, un appel Flunter vers lui (« Ne répond pas »), importé une première fois. */
async function unAppelImporte() {
  vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
  const moi = await creerUtilisateur("MANAGER");
  const compte = await db.compte.update({ where: { id: (await creerCompte(`Prospect ${unique()}`)).id }, data: { proprietaireId: moi.id } });
  const chiffres = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  const contact = await creerContact({ telephone: `06${chiffres}`, compteId: compte.id, proprietaireId: moi.id });
  const appel: Record<string, unknown> = {
    uuid: `appel-${unique()}`,
    to: `+336${chiffres}`,
    isIncoming: false,
    callStatus: 7,
    callOutcome: NE_REPOND_PAS,
    callDuration: 40,
    voiceMailMessageUrl: null,
    createdAt: "2026-12-11T09:30:00Z",
    contact: { uuid: `fc-${unique()}`, email: null, name: "Lead" },
  };
  const lire = fauxFlunter(moi.email, [appel]);
  const contexte = contexteDUn(moi);
  const importer = (maintenant = MAINTENANT) => importerAppelsFlunter({ jours: 2 }, contexte, { lire, maintenant, pause: 0 });

  const premier = attendreReussite(await importer());
  expect(premier).toMatchObject({ consignes: 1, dejaConnus: 0, resultatsMisAJour: 0 });
  return { moi, contact, appel, importer, contexte };
}

const appelsDe = (contactId: string) => db.activite.findMany({ where: { contactId, sourceExterne: "FLUNTER_APPEL" } });
const alertes = async (moi: { id: string; code: string }) =>
  (await lireRdvFlunterAConfirmer(contexteDUn(moi), PLUS_TARD)).lignes.map((ligne) => ligne.contactId);

afterEach(() => vi.unstubAllEnvs());

describe("un résultat corrigé dans Flunter après l'import", () => {
  it("« Ne répond pas » → « Rendez-vous pris » : le miroir suit, l'alerte paraît, aucun appel en double", async () => {
    const { moi, contact, appel, importer } = await unAppelImporte();
    const [importe] = await appelsDe(contact.id);
    expect(importe.issueAppel).toBe("NRP");
    expect((await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).issueFlunter).toBe(NE_REPOND_PAS);
    expect(await alertes(moi)).not.toContain(contact.id);

    appel.callOutcome = RDV_PRIS;
    const second = attendreReussite(await importer());
    expect(second).toMatchObject({ consignes: 0, dejaConnus: 0, resultatsMisAJour: 1 });

    const apres = await appelsDe(contact.id);
    expect(apres).toHaveLength(1);
    // La date de l'appel ne bouge pas, et « RDV pris » ne fabrique aucune issue (règle 25).
    expect(apres[0]).toMatchObject({ id: importe.id, dateActivite: importe.dateActivite, issueAppel: "NRP" });
    expect((await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).issueFlunter).toBe(RDV_PRIS);
    expect(await alertes(moi)).toContain(contact.id);
  });

  it("un P+ déjà consigné depuis cet appel : pas de fausse alerte, rien d'écrasé", async () => {
    const { moi, contact, appel, importer } = await unAppelImporte();
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sens: "SORTANT",
        sujet: "Rendez-vous déjà pris",
        dateActivite: new Date(2026, 11, 15, 10, 0),
        etapeBusiness: "P_PLUS",
        rendezVousPrisLe: new Date(2026, 11, 11, 12, 0),
        contactId: contact.id,
        compteId: contact.compteId,
        auteurId: moi.id,
      },
    });

    appel.callOutcome = RDV_PRIS;
    expect(attendreReussite(await importer()).resultatsMisAJour).toBe(1);
    expect(await alertes(moi)).not.toContain(contact.id);
    expect(await db.activite.findUniqueOrThrow({ where: { id: rdv.id } })).toEqual(rdv);
  });

  it("un appel connu INCHANGÉ est sauté, compté « déjà connu », et rien n'est réécrit", async () => {
    const { contact, importer } = await unAppelImporte();
    const miroirAvant = await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } });
    const [avant] = await appelsDe(contact.id);
    const journalAvant = await db.journalModification.count({ where: { objetId: avant.id } });

    const encore = attendreReussite(await importer(PLUS_TARD));
    expect(encore).toMatchObject({ consignes: 0, dejaConnus: 1, resultatsMisAJour: 0 });
    // Ni le miroir (`reluLe` aurait pris PLUS_TARD), ni l'appel, ni son journal.
    expect(await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).toEqual(miroirAvant);
    expect(await appelsDe(contact.id)).toEqual([avant]);
    expect(await db.journalModification.count({ where: { objetId: avant.id } })).toBe(journalAvant);
  });

  it("une issue DÉDUCTIBLE qui change suit sur l'appel, au journal", async () => {
    const { contact, appel, importer } = await unAppelImporte();
    appel.callOutcome = PAS_INTERESSE;
    expect(attendreReussite(await importer()).resultatsMisAJour).toBe(1);

    const [apres] = await appelsDe(contact.id);
    expect(apres.issueAppel).toBe("PAS_INTERESSE");
    expect(await db.journalModification.count({ where: { objetId: apres.id, champ: "issueAppel" } })).toBe(1);
    expect((await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).issueFlunter).toBe(PAS_INTERESSE);
  });

  it("un contact opposé ou archivé ne bouge pas", async () => {
    for (const geste of [{ optOut: true }, { archiveLe: new Date(2026, 11, 11, 12, 0) }]) {
      const { contact, appel, importer } = await unAppelImporte();
      await db.contact.update({ where: { id: contact.id }, data: geste });
      const miroirAvant = await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } });

      appel.callOutcome = PAS_INTERESSE;
      expect(attendreReussite(await importer())).toMatchObject({ dejaConnus: 1, resultatsMisAJour: 0 });
      expect((await appelsDe(contact.id))[0].issueAppel).toBe("NRP");
      expect(await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).toEqual(miroirAvant);
    }
  });
});
