/**
 * Flunter enrichi (10/12/2026) — envoi avec contexte CRM, retour des issues
 * et des statuts de lead, et jamais d'enregistrement. Depuis le 15/12/2026
 * (décision de Louis), la transcription et son résumé SONT gardés sur
 * l'échange ; l'audio (enregistrement, messagerie) ne l'est toujours pas.
 * Un faux Flunter (aucun appel réseau) ; formes : spécification publique
 * `api.flunter.com/v1/doc.json`, relue le 10/12/2026. Chaque garantie est
 * éprouvée dans les deux sens.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { lireStatutDuContact } from "@/lib/flunter/appels";
import { accrocheSure, champsContexte, texteSociete } from "@/lib/flunter/contexte";
import { CHAMPS_CRM, type CleChampCrm } from "@/lib/flunter/preferences";
import { statutDuLead, statutParDefaut } from "@/lib/flunter/statuts";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { envoyerListeAFlunter } from "@/lib/services/flunter-envoi";
import { lireFlunterDuContact } from "@/lib/services/flunter-retour";
import { enregistrerReglageStatutsFlunter, lireReglageStatutsFlunter } from "@/lib/services/flunter-statuts";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 10, 10, 0);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;
const e164 = (numeroFr: string) => `+33${numeroFr.replace(/\D/g, "").slice(1)}`;
const TOUS = new Set<CleChampCrm>(CHAMPS_CRM.map((c) => c.cle));

type Requete = { methode: string; chemin: string; corps: Record<string, unknown> | null };

/** Un faux Flunter configurable : préférences, contacts, appels. */
function fauxFlunter(
  email: string,
  options: {
    champs?: Record<string, unknown> | null;
    statuts?: Record<string, unknown>;
    contacts?: Record<string, Record<string, unknown>>;
    appels?: unknown[];
    echoue?: (r: Requete) => number | null;
  } = {},
) {
  const requetes: Requete[] = [];
  let crees = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    expect(init.headers["x-api-key"]).toBe("cle-de-test");
    const url = new URL(adresse);
    const requete: Requete = { methode: init.method ?? "GET", chemin: url.pathname, corps: init.body ? JSON.parse(init.body) : null };
    requetes.push(requete);
    const statut = options.echoue?.(requete) ?? 200;
    const json = async () => {
      const { chemin, methode } = requete;
      if (chemin.endsWith("/users")) return { data: [{ uuid: "u-1", email }], errors: [] };
      if (chemin.endsWith("/organization/preferences")) {
        return {
          data: {
            ...(options.champs === null ? {} : { contactFields: options.champs ?? { firstName: { label: "Prénom", enabled: true, visible: true, required: true, custom: false } } }),
            outcomes: { "11": { label: "outcome.not_interested", value: 11, enabled: true }, "12": { label: "outcome.callback", value: 12, enabled: true } },
            contactStatuses: options.statuts ?? { new: { label: "new", enabled: true }, warm_lead: { label: "Warm lead", enabled: true, custom: true } },
          },
          errors: [],
        };
      }
      if (methode === "GET" && chemin.endsWith("/calls")) {
        return { data: { results: options.appels ?? [], totalPages: 1, currentPage: 1 }, errors: [] };
      }
      if (methode === "GET" && chemin.includes("/contacts/")) return { data: options.contacts?.[chemin.split("/").pop() ?? ""] ?? null, errors: [] };
      if (methode === "POST" && chemin.endsWith("/campaigns")) return { data: { campaign: { uuid: "campagne-1" } }, errors: [] };
      if (methode === "POST" && chemin.endsWith("/contacts")) return { data: { uuid: `fc-${++crees}` }, errors: [] };
      return { data: {}, errors: [] };
    };
    return { ok: statut >= 200 && statut < 300, status: statut, json };
  };
  return { lire, requetes, ecritures: () => requetes.filter((r) => r.methode !== "GET") };
}

async function listeAvec(contacts: { id: string }[]) {
  const liste = await db.liste.create({ data: { nom: `Liste ${unique()}` } });
  for (const contact of contacts) await db.contactDansListe.create({ data: { listeId: liste.id, contactId: contact.id } });
  return liste;
}

afterEach(() => vi.unstubAllEnvs());

// -----------------------------------------------------------------------------
//  Fonctions pures
// -----------------------------------------------------------------------------

describe("le contexte CRM, composé sans rien de sensible", () => {
  it("dit le dernier échange, la société, les tentatives et l'accroche", () => {
    const champs = champsContexte(
      {
        tentatives: { nombre: 3, derniereLe: new Date(2026, 11, 8) },
        dernier: { le: new Date(2026, 11, 8), resultat: "Ne répond pas", qui: "Paul" },
        societe: { le: new Date(2026, 11, 2), resultat: "RDV pris", rendezVous: true, interlocuteur: "Marie Durand", par: "Paul" },
        accroche: "Vous recrutez des data engineers ?",
      },
      TOUS,
    );
    expect(champs.crmContexte).toContain("RDV pris avec Marie Durand le 02/12/2026 par Paul");
    expect(champs.crmDernierEchange).toBe("08/12/2026 · Ne répond pas · par Paul");
    expect(champs.crmTentatives).toBe("3 tentatives, dernière le 08/12/2026");
    expect(champs.crmAccroche).toBe("Vous recrutez des data engineers ?");
  });

  it("n'écrit que les champs que Flunter porte", () => {
    const vide = { tentatives: { nombre: 0, derniereLe: null }, dernier: null, societe: null, accroche: null };
    expect(champsContexte(vide, new Set<CleChampCrm>(["crmTentatives"]))).toEqual({ crmTentatives: "Aucune tentative" });
    expect(champsContexte(vide, new Set())).toEqual({});
  });

  it("un interlocuteur qu'on ne lit pas reste anonyme", () => {
    expect(texteSociete({ le: new Date(2026, 11, 2), resultat: "Répondeur", rendezVous: false, interlocuteur: null, par: "Paul" })).toBe(
      "Échange avec un autre interlocuteur le 02/12/2026 par Paul (répondeur)",
    );
  });

  it("l'accroche ne cite jamais un consultant ni une note, et garde le reste", () => {
    expect(
      accrocheSure([
        { texte: "Léa est en mission chez vous", appui: "La mission en cours chez eux" },
        { texte: "À reprendre : salaire 60 k€", appui: "Ce que vous aviez noté" },
      ]),
    ).toBeNull();
    expect(accrocheSure([{ texte: "Léa est en mission", appui: "La mission en cours chez eux" }, { texte: "Vu votre levée", appui: "Le signal du 01/12" }])).toBe(
      "Vu votre levée",
    );
  });
});

describe("les statuts de lead Flunter", () => {
  it("se déduisent prudemment du libellé", () => {
    // 22/12/2026 : un lead chaud fait « Contacté » ; « Intéressé » ne se pose plus.
    expect(statutParDefaut("warm_lead", "Warm lead")).toBe("CONTACTE");
    expect(statutParDefaut("hot_lead")).toBe("CONTACTE");
    expect(statutParDefaut("in_progress")).toBe("CONTACTE");
    expect(statutParDefaut("not_interested")).toBe("PAS_INTERESSE");
    expect(statutParDefaut("custom_1", "Mauvais numéro")).toBe("INJOIGNABLE");
    expect(statutParDefaut("custom_2", "Follow up")).toBe("CONTACTE");
    // Ce qu'on ne reconnaît pas, et « new », ne changent rien.
    expect(statutParDefaut("new")).toBeNull();
    expect(statutParDefaut("custom_3", "Do not call")).toBeNull();
    expect(statutParDefaut("custom_4", "Bidule")).toBeNull();
  });

  it("une correspondance réglée prime, y compris « ne rien changer »", () => {
    expect(statutDuLead("warm_lead", new Map([["warm_lead", "PAS_INTERESSE"]]))).toBe("PAS_INTERESSE");
    // 22/12/2026 : un ancien réglage « Intéressé » se lit « Contacté ».
    expect(statutDuLead("warm_lead", new Map([["warm_lead", "INTERESSE"]]))).toBe("CONTACTE");
    // Un ancien réglage « À relancer » (retiré le 18/12/2026) ne pose plus rien.
    expect(statutDuLead("warm_lead", new Map([["warm_lead", "EN_DISCUSSION"]]))).toBeNull();
    expect(statutDuLead("warm_lead", new Map([["warm_lead", null]]))).toBeNull();
    expect(statutDuLead(null, new Map())).toBeNull();
  });

  it("se lit sur le contact sous ses formes plausibles", () => {
    expect(lireStatutDuContact({ contactStatus: "warm_lead" })).toBe("warm_lead");
    expect(lireStatutDuContact({ status: { key: "in_progress", label: "En cours" } })).toBe("in_progress");
    expect(lireStatutDuContact({ firstName: "Ada" })).toBeNull();
  });
});

// -----------------------------------------------------------------------------
//  Envoi avec contexte
// -----------------------------------------------------------------------------

describe("envoyer une liste avec le contexte du CRM", () => {
  it("crée les champs qui manquent, remplit le contexte, et ne fait sortir aucun texte libre", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Prospect ${unique()}`);
    const appele = await creerContact({ prenom: "Ada", nom: `Lovelace ${unique()}`, mobile: unNumero(), compteId: compte.id, proprietaireId: moi.id });
    const collegue = await creerContact({ prenom: "Marie", nom: `Durand ${unique()}`, compteId: compte.id, proprietaireId: moi.id });
    const SECRET = `COMPTE-RENDU-SECRET-${unique()}`;
    await db.activite.create({
      data: { type: "APPEL", sujet: "Appel", issueAppel: "NRP", dateActivite: new Date(2026, 11, 8, 9), contactId: appele.id, compteId: compte.id, auteurId: moi.id, compteRendu: SECRET },
    });
    await db.activite.create({
      data: { type: "RDV", sujet: "RDV", etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: new Date(2026, 11, 2, 14), contactId: collegue.id, compteId: compte.id, auteurId: moi.id, compteRendu: SECRET },
    });
    const liste = await listeAvec([appele]);
    const flunter = fauxFlunter(moi.email);

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan).toMatchObject({ ajoutes: 1, contextesEcrits: 1, messageContexte: null });
    expect(bilan.champsCrees).toEqual(CHAMPS_CRM.map((c) => c.libelle));

    // Les champs : tous ceux de Louis renvoyés tels quels, plus les nôtres, en custom non requis.
    const reglage = flunter.ecritures().find((r) => r.chemin === "/v1/organization/preferences");
    const champs = reglage?.corps?.contactFields as Record<string, Record<string, unknown>>;
    expect(champs.firstName).toMatchObject({ label: "Prénom", custom: false });
    for (const champ of CHAMPS_CRM) expect(champs[champ.cle]).toEqual({ label: champ.libelle, enabled: true, visible: true, required: false, custom: true });

    const cree = flunter.ecritures().find((r) => r.methode === "POST" && r.chemin === "/v1/contacts");
    const contexteEcrit = cree?.corps?.customFields as Record<string, string>;
    expect(contexteEcrit.crmDernierEchange).toContain("Ne répond pas");
    expect(contexteEcrit.crmTentatives).toBe("1 tentative, dernière le 08/12/2026");
    expect(contexteEcrit.crmContexte).toContain(`avec Marie ${collegue.nom} le 02/12/2026 par ${moi.prenom}`);
    // Dans l'autre sens : aucun compte rendu, aucune donnée de paie ne sort.
    expect(JSON.stringify(flunter.requetes)).not.toContain(SECRET);
    expect(JSON.stringify(flunter.requetes)).not.toMatch(/salaire|tjm|rémunération/i);
  });

  it("« LinkedIn (CRM) » : créé s'il manque seul, rempli avec l'adresse du profil, vide sans profil (10/12/2026)", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const profil = `https://www.linkedin.com/in/ada-${unique()}`;
    const avec = await creerContact({ prenom: "Ada", nom: `Profil ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    await db.contact.update({ where: { id: avec.id }, data: { linkedinUrl: profil } });
    const sans = await creerContact({ prenom: "Bob", nom: `Sans profil ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const liste = await listeAvec([avec, sans]);
    // Les quatre champs d'avant existent déjà chez Flunter : seul le LinkedIn manque.
    const anciens = Object.fromEntries(
      CHAMPS_CRM.filter((c) => c.cle !== "crmLinkedin").map((c) => [c.cle, { label: c.libelle, enabled: true, visible: true, required: false, custom: true }]),
    );
    const flunter = fauxFlunter(moi.email, { champs: { ...anciens, secteurLouis: { label: "Secteur", enabled: true, visible: true, required: false, custom: true } } });

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan.champsCrees).toEqual(["LinkedIn (CRM)"]);
    const reglage = flunter.ecritures().find((r) => r.chemin === "/v1/organization/preferences");
    const champs = reglage?.corps?.contactFields as Record<string, Record<string, unknown>>;
    expect(champs.crmLinkedin).toEqual({ label: "LinkedIn (CRM)", enabled: true, visible: true, required: false, custom: true });
    // Dans l'autre sens : le champ de Louis est renvoyé tel quel, jamais perdu.
    expect(champs.secteurLouis).toMatchObject({ label: "Secteur" });

    const crees = flunter.ecritures().filter((r) => r.methode === "POST" && r.chemin === "/v1/contacts");
    const champsDe = (prenom: string) => crees.find((r) => r.corps?.firstName === prenom)?.corps?.customFields as Record<string, string>;
    expect(champsDe("Ada").crmLinkedin).toBe(profil);
    expect(champsDe("Bob").crmLinkedin).toBe("");
  });

  it("réutilise les champs existants, et rafraîchit un contact connu sans effacer ses autres champs", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Connu ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    await db.contactFlunter.create({ data: { contactId: contact.id, flunterUuid: "fc-connu" } });
    const liste = await listeAvec([contact]);
    const tousLesChamps = Object.fromEntries(CHAMPS_CRM.map((c) => [c.cle, { label: c.libelle, enabled: true, visible: true, required: false, custom: true }]));
    const flunter = fauxFlunter(moi.email, {
      champs: tousLesChamps,
      contacts: { "fc-connu": { uuid: "fc-connu", firstName: "X", customFields: { secteurLouis: "Banque", crmTentatives: "ancien" } } },
    });

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan.champsCrees).toEqual([]);
    expect(flunter.ecritures().some((r) => r.chemin === "/v1/organization/preferences")).toBe(false);
    const misAJour = flunter.ecritures().find((r) => r.methode === "PUT" && r.chemin === "/v1/contacts/fc-connu");
    expect(misAJour?.corps?.customFields).toMatchObject({ secteurLouis: "Banque", crmTentatives: "Aucune tentative" });
    expect(bilan.contextesEcrits).toBe(1);
  });

  it("sans table de champs lisible, rien n'est réglé chez Flunter et la campagne part sans contexte", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Sans contexte ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const liste = await listeAvec([contact]);
    const flunter = fauxFlunter(moi.email, { champs: null });

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan).toMatchObject({ ajoutes: 1, contextesEcrits: 0 });
    expect(bilan.messageContexte).toContain("Contexte non envoyé");
    expect(flunter.ecritures().some((r) => r.methode === "PUT")).toBe(false);
    expect(flunter.ecritures().find((r) => r.chemin === "/v1/contacts")?.corps?.customFields).toBeUndefined();
  });

  it("sans clé, rien ne part (ni champs, ni contexte)", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "");
    const moi = await creerUtilisateur("MANAGER");
    const liste = await listeAvec([]);
    const flunter = fauxFlunter(moi.email);
    attendreEchec(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0 }));
    expect(flunter.requetes).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
//  Retour : issues, statuts, tentatives — la transcription gardée, jamais l'audio
// -----------------------------------------------------------------------------

function appel(numeroAppele: string, extra: Record<string, unknown>) {
  return {
    uuid: `appel-${unique()}`,
    from: "+33100000000",
    to: numeroAppele,
    isIncoming: false,
    callStatus: 7,
    callOutcome: null,
    callDuration: 95,
    transcript: "TRANSCRIPTION-GARDEE",
    transcriptResume: "RESUME-GARDE",
    recordingUrl: "https://flunter.example/ENREGISTREMENT-INTERDIT.mp3",
    voiceMailMessageUrl: "https://flunter.example/MESSAGERIE-INTERDITE.mp3",
    createdAt: "2026-12-10T08:00:00Z",
    contact: { uuid: "fc-lead", email: null, name: "Lead" },
    campaign: null,
    user: { uuid: "u-1", email: "x", name: "x" },
    ...extra,
  };
}

describe("le retour de Flunter sur la fiche", () => {
  it("reprend le statut du lead, l'issue et le nombre d'appels, journalisé", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
    const flunter = fauxFlunter(moi.email, {
      appels: [
        appel(e164(telephone), { createdAt: "2026-12-10T07:00:00Z", callOutcome: 12 }),
        appel(e164(telephone), { createdAt: "2026-12-10T08:00:00Z", callOutcome: 11 }),
      ],
      contacts: { "fc-lead": { uuid: "fc-lead", firstName: "Lead", contactStatus: "warm_lead" } },
    });

    const bilan = attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan.consignes).toBe(2);
    // 22/12/2026 : l'appel consigné l'a déjà fait « Contacté » ; le lead (« Warm
    // lead » → Contacté) n'a plus rien à changer, mais il PRIME toujours sur
    // l'issue du dernier appel (« Pas intéressé ») : le statut ne bouge pas.
    expect(bilan.retour).toMatchObject({ statutsMisAJour: 0, statutsRefuses: 0 });

    // Le statut du lead (« Warm lead » → Contacté depuis le 22/12/2026) prime
    // toujours sur l'issue du dernier appel : il dit de l'intérêt.
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("CONTACTE");
    const miroir = await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } });
    expect(miroir).toMatchObject({ statutFlunter: "warm_lead", issueFlunter: 11, appelsFlunter: 2, flunterUuid: "fc-lead" });
    expect(miroir.dernierAppelFlunterLe).toEqual(new Date("2026-12-10T08:00:00Z"));
    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: contact.id, champ: "statut" } });
    expect(journal.map((l) => l.nouvelleValeur)).toContain("CONTACTE");

    const vue = await lireFlunterDuContact(contact.id, contexteDUn(moi));
    expect(vue).toMatchObject({ statut: "Warm lead", appels: 2 });

    // Réimporter la même fenêtre ne gonfle rien.
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect((await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).appelsFlunter).toBe(2);
  });

  it("sans statut de lead, l'issue du dernier appel fait le statut ; « ne rien changer » est respecté", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Lead ${unique()}`, telephone, proprietaireId: moi.id });
    const lead = `fc-${unique()}`;
    const flunter = fauxFlunter(moi.email, {
      appels: [appel(e164(telephone), { callOutcome: 11, contact: { uuid: lead, email: null, name: "Lead" } })],
      contacts: { [lead]: { uuid: lead, firstName: "Lead" } },
    });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("PAS_INTERESSE");
  });

  it("un contact opposé au démarchage ne bouge jamais : son appel n'est pas consigné, son statut reste", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Opposé ${unique()}`, telephone, optOut: true, proprietaireId: moi.id });
    const flunter = fauxFlunter(moi.email, {
      appels: [appel(e164(telephone), { callOutcome: 11 })],
      contacts: { "fc-lead": { uuid: "fc-lead", contactStatus: "warm_lead" } },
    });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("A_CONTACTER");
  });

  // 15/12/2026 — DÉCISION DE LOUIS, qui revient sur « ni transcription, ni
  // résumé » de la règle 25 : la transcription d'un appel Flunter et son
  // résumé sont désormais GARDÉS sur l'échange importé (vidés à
  // l'anonymisation, rendus par l'export RGPD, jamais envoyés à Claude).
  // Ce test interdisait de les lire ; il vérifie maintenant qu'ils SONT
  // gardés, au bon endroit seulement, et que l'AUDIO reste dehors.
  it("la transcription et son résumé sont gardés sur l'échange ; l'enregistrement et la messagerie, jamais", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Parlant ${unique()}`, telephone, proprietaireId: moi.id });
    const inconnu = unNumero();
    const flunter = fauxFlunter(moi.email, {
      appels: [appel(e164(telephone), {}), appel(e164(inconnu), { contact: { uuid: "fc-inconnu", email: null, name: "Inconnu Total" } })],
      contacts: { "fc-lead": { uuid: "fc-lead", contactStatus: "new" } },
    });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));

    const [echange] = await db.activite.findMany({ where: { contactId: contact.id } });
    expect(echange).toMatchObject({ transcriptFlunter: "TRANSCRIPTION-GARDEE", resumeTranscriptFlunter: "RESUME-GARDE" });

    // Nulle part ailleurs : ni au miroir, ni chez l'inconnu gardé, ni au journal.
    const ailleurs = JSON.stringify([
      await db.contactFlunter.findMany({ where: { contactId: contact.id } }),
      await db.appelFlunterInconnu.findMany({ where: { utilisateurId: moi.id } }),
      await db.journalModification.findMany({ where: { objetId: { in: [contact.id, echange.id] } } }),
    ]);
    expect(ailleurs).not.toMatch(/TRANSCRIPTION-GARDEE|RESUME-GARDE/);
    // L'audio, jamais : ni sur l'échange, ni ailleurs.
    const tout = JSON.stringify([echange, ailleurs]);
    for (const interdit of ["ENREGISTREMENT-INTERDIT", "MESSAGERIE-INTERDITE"]) expect(tout).not.toContain(interdit);

  });

  it("au réimport d'un appel déjà connu, la transcription n'est pas réécrite", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Relu ${unique()}`, telephone, proprietaireId: moi.id });
    const uuid = `appel-${unique()}`;
    const premier = fauxFlunter(moi.email, { appels: [appel(e164(telephone), { uuid })], contacts: { "fc-lead": { uuid: "fc-lead" } } });
    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: premier.lire, pause: 0, maintenant: MAINTENANT }));
    const second = fauxFlunter(moi.email, {
      appels: [appel(e164(telephone), { uuid, transcript: "AUTRE-TEXTE", transcriptResume: "AUTRE-RESUME" })],
      contacts: { "fc-lead": { uuid: "fc-lead" } },
    });
    const bilan = attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: second.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan.dejaConnus).toBe(1);
    const echanges = await db.activite.findMany({ where: { contactId: contact.id } });
    expect(echanges).toHaveLength(1);
    expect(echanges[0]).toMatchObject({ transcriptFlunter: "TRANSCRIPTION-GARDEE", resumeTranscriptFlunter: "RESUME-GARDE" });
  });

  // 15/12/2026 : la transcription se lit désormais (décision de Louis) ;
  // l'AUDIO, non. Le contrôle ne refuse plus que l'enregistrement et la
  // messagerie vocale, qui restent hors du CRM.
  it("le code qui lit Flunter ne nomme jamais l'enregistrement ni la messagerie", () => {
    const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const fichiers = [
      ...readdirSync("src/lib/flunter").map((f) => join("src/lib/flunter", f)),
      ...readdirSync("src/lib/services").filter((f) => f.startsWith("flunter")).map((f) => join("src/lib/services", f)),
    ];
    expect(fichiers.length).toBeGreaterThan(5);
    for (const fichier of fichiers) {
      expect(sansCommentaires(readFileSync(fichier, "utf8")), fichier).not.toMatch(/recordingUrl|voiceMailMessageUrl/i);
    }
    // Dans l'autre sens : le contrôle voit bien un nom écrit dans le code.
    expect(sansCommentaires("const x = appel.recordingUrl; // ok")).toMatch(/recordingUrl/);
  });
});

describe("une liste s'envoie en entier (décision du 10/12/2026)", () => {
  async function compteClient() {
    const compte = await creerCompte(`Client ${unique()}`);
    return db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true } });
  }

  // 18/12/2026 (décision de Louis, règle 25) : la liste part EN ENTIER — le
  // client ET le contact réservé par un collègue ; seuls l'opposé et le
  // sans-numéro sont écartés, nommés.
  it("un contact chez un client et un réservé par un collègue partent ; l'opposé et le sans-numéro sont nommés", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Hugo" });
    const client = await compteClient();
    const decideur = await creerContact({ prenom: "Dora", nom: `Décideuse ${unique()}`, mobile: unNumero(), compteId: client.id, proprietaireId: moi.id });
    const suiviAilleurs = await creerContact({ prenom: "Rémi", nom: `Suivi ${unique()}`, mobile: unNumero(), compteId: client.id, proprietaireId: moi.id });
    // Un vrai échange d'un collègue il y a deux jours : il le « réserve » (règle 54).
    await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", issueAppel: "PAS_INTERESSE", dateActivite: new Date(2026, 11, 8, 9), contactId: suiviAilleurs.id, compteId: client.id, auteurId: collegue.id },
    });
    const oppose = await creerContact({ prenom: "Opp", nom: `Osé ${unique()}`, mobile: unNumero(), optOut: true, compteId: client.id, proprietaireId: moi.id });
    const sansNumero = await creerContact({ prenom: "Sans", nom: `Numéro ${unique()}`, compteId: client.id, proprietaireId: moi.id });
    const liste = await listeAvec([decideur, suiviAilleurs, oppose, sansNumero]);
    const flunter = fauxFlunter(moi.email);

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan).toMatchObject({ ajoutes: 2, contextesEcrits: 2, interrompu: false });
    expect(bilan.ecartes.map((e) => e.motif).sort()).toEqual(["Aucun numéro de téléphone lisible.", "Opposé(e) au démarchage."]);

    const crees = flunter.ecritures().filter((r) => r.methode === "POST" && r.chemin === "/v1/contacts");
    expect(crees.map((r) => r.corps?.firstName).sort()).toEqual(["Dora", "Rémi"]);
    for (const cree of crees) {
      const champs = cree.corps?.customFields as Record<string, string>;
      expect(Object.keys(champs).sort()).toEqual(CHAMPS_CRM.map((c) => c.cle).sort());
    }
    expect(JSON.stringify(flunter.ecritures())).not.toContain(oppose.nom);

    // Renvoyer ne retire ni le client ni le réservé.
    const renvoi = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(renvoi).toMatchObject({ ajoutes: 0, dejaPresents: 2, retires: 0 });
  });

  it("le retour (statut, résultat, nombre d'appels, carte) vaut pour un contact chez un client", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const client = await compteClient();
    const telephone = unNumero();
    const contact = await creerContact({ nom: `Chez client ${unique()}`, telephone, compteId: client.id, proprietaireId: moi.id });
    const flunter = fauxFlunter(moi.email, {
      appels: [appel(e164(telephone), { createdAt: "2026-12-10T08:00:00Z", callOutcome: 11, contact: { uuid: "fc-client" } })],
      contacts: { "fc-client": { uuid: "fc-client", firstName: "Client", contactStatus: "warm_lead" } },
    });

    const bilan = attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan.consignes).toBe(1);
    expect(bilan.retour).toMatchObject({ statutsMisAJour: 0 });
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("CONTACTE");
    expect(await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).toMatchObject({ statutFlunter: "warm_lead", issueFlunter: 11, appelsFlunter: 1 });
    expect(await lireFlunterDuContact(contact.id, contexteDUn(moi))).toMatchObject({ statut: "Warm lead", appels: 1 });
  });
});

describe("la correspondance des statuts, dans Administration", () => {
  it("se lit pré-remplie sans clé, s'enregistre, se journalise, et seul qui gère l'aide à l'appel y touche", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await creerUtilisateur("MANAGER");
    const lu = attendreReussite(await lireReglageStatutsFlunter(contexteDUn(fondateur)));
    expect(lu.configure).toBe(false);
    expect(lu.lignes.find((l) => l.cle === "in_progress")).toMatchObject({ statut: "CONTACTE", parDefaut: true });

    const cle = `custom_${unique()}`;
    attendreReussite(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "Warm lead", statut: "NRP" }] }, contexteDUn(fondateur)));
    expect((await db.statutFlunter.findUniqueOrThrow({ where: { cleFlunter: cle } })).statutContact).toBe("NRP");
    // 22/12/2026 : « Intéressé » ne se règle plus.
    attendreEchec(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "Warm lead", statut: "INTERESSE" }] }, contexteDUn(fondateur)));
    // L'ancien « À relancer » (retiré le 18/12/2026) et « Rencontré » (réservé au RDV effectué) ne se règlent pas.
    attendreEchec(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "Warm lead", statut: "EN_DISCUSSION" }] }, contexteDUn(fondateur)));
    attendreEchec(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "Warm lead", statut: "RENCONTRE" }] }, contexteDUn(fondateur)));
    expect(await db.journalModification.count({ where: { objet: "STATUT_FLUNTER", objetId: cle } })).toBeGreaterThan(0);

    attendreEchec(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "Warm lead", statut: "AUCUN" }] }, contexteDUn(manager)));
    attendreEchec(await lireReglageStatutsFlunter(contexteDUn(manager)));
    // L'opposition ne se règle pas ici : « À contacter » non plus.
    attendreEchec(await enregistrerReglageStatutsFlunter({ lignes: [{ cle, libelle: "x", statut: "A_CONTACTER" }] }, contexteDUn(fondateur)));
  });
});
