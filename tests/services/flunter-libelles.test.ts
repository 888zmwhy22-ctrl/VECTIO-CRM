/**
 * Flunter — les vrais libellés des résultats et des statuts de lead
 * (décision de Louis du 10/12/2026). Le CRM montre « Pas de réponse », jamais
 * « Issue n° 9 » ; un résultat inconnu fait relire Flunter avant de s'afficher
 * « Résultat Flunter » ; et le statut CRM du contact suit la correspondance.
 * Un faux Flunter, aucun appel réseau. Chaque garantie dans les deux sens.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { RESULTAT_FLUNTER_INCONNU, libelleIssueFlunter, libelleResultatFlunter } from "@/lib/flunter/issues";
import { libelleStatutFlunter } from "@/lib/flunter/statuts";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { lireFlunterDuContact } from "@/lib/services/flunter-retour";
import { GENRE_ISSUE, lireLibellesFlunter, rafraichirReferentielsFlunter } from "@/lib/services/flunter-referentiels";
import { decrireLignesAppel } from "@/lib/services/liste-appel";
import { attendreReussite, contexteDUn, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 10, 10, 0);
let n = 0;
const unique = () => `${Date.now()}-${++n}`;
/** Un numéro de résultat que personne d'autre n'a mis dans le cache partagé. */
const unResultat = () => 100_000 + Math.floor(Math.random() * 800_000);
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;
const e164 = (numeroFr: string) => `+33${numeroFr.replace(/\D/g, "").slice(1)}`;

function fauxFlunter(email: string, outcomes: Record<string, { label: string; value: number }>, appels: unknown[] = [], contacts: Record<string, unknown> = {}) {
  let lecturesPreferences = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    const { pathname } = new URL(adresse);
    const json = async () => {
      if (pathname.endsWith("/users")) return { data: [{ uuid: "u-1", email }], errors: [] };
      if (pathname.endsWith("/organization/preferences")) {
        lecturesPreferences += 1;
        return {
          data: {
            outcomes: Object.fromEntries(Object.entries(outcomes).map(([k, v]) => [k, { ...v, enabled: true }])),
            contactStatuses: { in_progress: { label: "in_progress", enabled: true }, rdv_a_caler: { label: "RDV à caler", enabled: true, custom: true } },
          },
          errors: [],
        };
      }
      if ((init.method ?? "GET") === "GET" && pathname.endsWith("/calls")) return { data: { results: appels, totalPages: 1, currentPage: 1 }, errors: [] };
      if (pathname.includes("/contacts/")) return { data: contacts[pathname.split("/").pop() ?? ""] ?? null, errors: [] };
      return { data: {}, errors: [] };
    };
    return { ok: true, status: 200, json };
  };
  return { lire, lectures: () => lecturesPreferences };
}

function appel(numero: string, callOutcome: number, uuid = "fc-lead") {
  return {
    uuid: `appel-${unique()}`,
    from: "+33100000000",
    to: numero,
    isIncoming: false,
    callStatus: 7,
    callOutcome,
    callDuration: 60,
    createdAt: "2026-12-10T08:00:00Z",
    contact: { uuid, email: null, name: "Lead" },
    campaign: null,
    user: { uuid: "u-1", email: "x", name: "x" },
  };
}

beforeEach(() => {
  (globalThis as { derniereRelectureFlunter?: number }).derniereRelectureFlunter = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("le libellé d'un résultat, jamais un numéro (pur)", () => {
  it("traduit une clé, garde un libellé, et ne rend jamais « Issue n° »", () => {
    const libelles = new Map([
      [4, "outcome.no_answer"],
      [9, "Pas de réponse"],
      [13, "invalid_number"],
      [21, "Relance J+7 (perso)"],
    ]);
    expect(libelleResultatFlunter(4, libelles)).toBe("Pas de réponse");
    expect(libelleResultatFlunter(9, libelles)).toBe("Pas de réponse");
    expect(libelleResultatFlunter(13, libelles)).toBe("Numéro invalide");
    expect(libelleResultatFlunter(21, libelles)).toBe("Relance J+7 (perso)");
    expect(libelleResultatFlunter(99, libelles)).toBe(RESULTAT_FLUNTER_INCONNU);
    expect(libelleResultatFlunter(99, libelles)).not.toMatch(/n°|\d/);
    expect(libelleResultatFlunter(null, libelles)).toBeNull();
    expect(libelleIssueFlunter("outcome.interested")).toBe("Intéressé");
  });

  it("un statut de lead : le libellé de Flunter tel quel, une clé traduite", () => {
    expect(libelleStatutFlunter("rdv_a_caler", "RDV à caler")).toBe("RDV à caler");
    expect(libelleStatutFlunter("warm_lead", "Warm lead")).toBe("Warm lead");
    expect(libelleStatutFlunter("in_progress", "in_progress")).toBe("En cours");
    expect(libelleStatutFlunter("new", "status.new")).toBe("Nouveau");
  });
});

describe("le cache des libellés", () => {
  it("relit Flunter quand un résultat est inconnu, puis le garde ; sans clé ni réponse, « Résultat Flunter »", async () => {
    const valeur = unResultat();
    const flunter = fauxFlunter("x@vectio.test", { [valeur]: { label: "Numéro invalide", value: valeur } });

    // Sans clé : rien n'est relu, le résultat reste inconnu.
    const sansCle = await lireLibellesFlunter({ issues: [valeur] }, { lire: flunter.lire, cle: null, maintenant: MAINTENANT });
    expect(sansCle.issues.has(valeur)).toBe(false);
    expect(flunter.lectures()).toBe(0);

    // Avec la clé : relu AVANT d'afficher.
    const lus = await lireLibellesFlunter({ issues: [valeur] }, { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(lus.issues.get(valeur)).toBe("Numéro invalide");
    expect(lus.statuts.get("rdv_a_caler")).toBe("RDV à caler");
    expect(await db.referentielFlunter.count({ where: { genre: GENRE_ISSUE, cle: String(valeur) } })).toBe(1);

    // Connu et frais : plus aucune lecture.
    (globalThis as { derniereRelectureFlunter?: number }).derniereRelectureFlunter = 0;
    await lireLibellesFlunter({ issues: [valeur] }, { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(flunter.lectures()).toBe(1);
  });

  it("ne relit pas Flunter deux fois en cinq minutes, même pour un inconnu", async () => {
    const flunter = fauxFlunter("x@vectio.test", {});
    expect(await rafraichirReferentielsFlunter({ lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT })).toBe(true);
    const deuxMinutesApres = new Date(MAINTENANT.getTime() + 2 * 60_000);
    await lireLibellesFlunter({ issues: [unResultat()] }, { lire: flunter.lire, cle: "cle-de-test", maintenant: deuxMinutesApres });
    expect(flunter.lectures()).toBe(1);
  });
});

describe("à l'écran : la carte Flunter et la liste du Mode appel", () => {
  it("après un import, la carte et la liste disent le libellé exact ; le statut CRM a suivi", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
    const valeur = unResultat();
    const flunter = fauxFlunter(moi.email, { [valeur]: { label: "Pas de réponse", value: valeur } }, [appel(e164(telephone), valeur)], {
      "fc-lead": { uuid: "fc-lead", firstName: "Lead", contactStatus: "in_progress" },
    });

    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));

    // « Pas de réponse » → « Ne répond pas », même avec un lead « En cours » chez Flunter.
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("NRP");

    const vue = await lireFlunterDuContact(contact.id, contexteDUn(moi), { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(vue).toMatchObject({ dernierResultat: "Pas de réponse", statut: "En cours" });

    const { lignes } = await decrireLignesAppel([contact.id], new Map());
    expect(lignes[0].dernierResultatFlunter).toBe("Pas de réponse");
  });

  it("« Pas intéressé » et « Numéro invalide » rangent le contact ; un résultat réglé « aucune » ne change rien", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const cas = [
      { label: "outcome.not_interested", attendu: "PAS_INTERESSE" },
      { label: "Numéro invalide", attendu: "INJOIGNABLE" },
      // 22/12/2026 : « Intéressé » ne se pose plus ; le résultat fait « Contacté ».
      { label: "Intéressé", attendu: "CONTACTE" },
    ];
    for (const { label, attendu } of cas) {
      const telephone = unNumero();
      const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
      const valeur = unResultat();
      const lead = `fc-${unique()}`;
      const flunter = fauxFlunter(moi.email, { [valeur]: { label, value: valeur } }, [appel(e164(telephone), valeur, lead)], {
        [lead]: { uuid: lead, contactStatus: "in_progress" },
      });
      attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
      expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut, label).toBe(attendu);
    }

    // Réglé « aucune » dans Administration : le contact ne bouge pas, mais le libellé s'affiche.
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
    const valeur = unResultat();
    await db.issueFlunter.create({ data: { valeurFlunter: valeur, libelleFlunter: "Numéro invalide", issueAppel: null } });
    const lead = `fc-${unique()}`;
    const flunter = fauxFlunter(moi.email, { [valeur]: { label: "Numéro invalide", value: valeur } }, [appel(e164(telephone), valeur, lead)], {
      [lead]: { uuid: lead },
    });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    // Seul l'effet ordinaire d'un appel consigné (« Contacté ») : pas « Injoignable ».
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("CONTACTE");
    const vue = await lireFlunterDuContact(contact.id, contexteDUn(moi), { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(vue?.dernierResultat).toBe("Numéro invalide");
  });

  it("un statut de lead parlant prime toujours sur le résultat de l'appel", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
    const valeur = unResultat();
    const lead = `fc-${unique()}`;
    await db.statutFlunter.upsert({
      where: { cleFlunter: "rdv_a_caler" },
      create: { cleFlunter: "rdv_a_caler", libelleFlunter: "RDV à caler", statutContact: "INTERESSE" },
      update: { statutContact: "INTERESSE" },
    });
    const flunter = fauxFlunter(moi.email, { [valeur]: { label: "Pas de réponse", value: valeur } }, [appel(e164(telephone), valeur, lead)], {
      [lead]: { uuid: lead, contactStatus: "rdv_a_caler" },
    });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    // 22/12/2026 : un ancien réglage « Intéressé » se lit « Contacté », et
    // garde la main sur « Pas de réponse » (sinon on lirait « Ne répond pas »).
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("CONTACTE");
    const vue = await lireFlunterDuContact(contact.id, contexteDUn(moi), { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(vue).toMatchObject({ statut: "RDV à caler", dernierResultat: "Pas de réponse" });
  });

  it("inconnu de Flunter comme du cache : « Résultat Flunter », jamais un numéro", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone: unNumero(), proprietaireId: moi.id });
    const valeur = unResultat();
    await db.contactFlunter.create({ data: { contactId: contact.id, flunterUuid: `fc-${unique()}`, issueFlunter: valeur, appelsFlunter: 1, reluLe: MAINTENANT } });
    const flunter = fauxFlunter(moi.email, {});
    const vue = await lireFlunterDuContact(contact.id, contexteDUn(moi), { lire: flunter.lire, cle: "cle-de-test", maintenant: MAINTENANT });
    expect(flunter.lectures()).toBe(1);
    expect(vue?.dernierResultat).toBe(RESULTAT_FLUNTER_INCONNU);
    expect(vue?.dernierResultat).not.toContain(String(valeur));
  });
});
