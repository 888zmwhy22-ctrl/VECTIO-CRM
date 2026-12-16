/**
 * Lot « Listes par BM », lots 2 et 3 (16/12/2026) — LA PREUVE QUE RIEN NE
 * CHANGE INTERRUPTEUR ÉTEINT (exigence de Louis : Flunter tourne en
 * production, interdiction de casser l'existant).
 *
 * Un parcours complet sur un faux Flunter — envoyer une liste, en retirer et
 * en déplacer des contacts, prendre un P+ sur un contact de la liste,
 * renvoyer, signaler un opposé, importer ses appels, relecture automatique,
 * supprimer la liste — avec `LISTES_PAR_BM` ÉTEINT. On enregistre :
 *   · chaque requête envoyée à l'API Flunter (méthode, chemin, corps) ;
 *   · ce que le CRM a écrit dans ses tables Flunter et ses échanges ;
 *   · tout appel réseau qui passerait À CÔTÉ du faux Flunter (il n'y en a pas).
 * Le relevé est comparé à l'INSTANTANÉ (`__snapshots__`), pris sur le code
 * d'AVANT les lots 2 et 3. Un écart = un comportement changé interrupteur
 * éteint : c'est le code qu'il faut corriger, pas l'instantané.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { envoyerListeAFlunter, relireAppelsFlunterSiDu, signalerOppositionsAFlunter } from "@/lib/services/flunter-envoi";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { basculerContactDansListe, sortirContactsDeListe, supprimerListe } from "@/lib/services/listes";
import { creerActivite } from "@/lib/services/activites";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 16, 10, 0);

// L'interrupteur ÉTEINT pendant ce fichier (comme en production).
const catalogue = INTERRUPTEURS as Record<string, { misDeCote?: true }>;
let avant: true | undefined;
beforeAll(() => {
  avant = catalogue.LISTES_PAR_BM.misDeCote;
  catalogue.LISTES_PAR_BM.misDeCote = true;
});
afterAll(() => {
  if (avant) catalogue.LISTES_PAR_BM.misDeCote = avant;
  else delete catalogue.LISTES_PAR_BM.misDeCote;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Requete = { methode: string; chemin: string; corps: unknown };

describe("Flunter, interrupteur LISTES_PAR_BM éteint : strictement comme avant les lots 2 et 3", () => {
  it("mêmes requêtes à l'API Flunter, mêmes écritures en base", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    // Aucun appel réseau ne doit passer à côté du faux Flunter.
    const horsFaux: string[] = [];
    vi.stubGlobal("fetch", async (adresse: unknown) => {
      horsFaux.push(String(adresse));
      throw new Error("réseau interdit dans ce test");
    });

    const suffixe = `NR${Date.now()}`;
    const moi = await creerUtilisateur("MANAGER", { prenom: `Moi${suffixe}` });
    const compte = await creerCompte(`Compte ${suffixe}`);
    // Des numéros propres à ce test (aucun autre contact ne les porte).
    const base = 10_000_000 + (Date.now() % 80_000_000);
    const tel = (i: number) => `06${String(base + i).padStart(8, "0")}`;
    const fabriquer = (nom: string, i: number, extra: Record<string, unknown> = {}) =>
      creerContact({ prenom: nom, nom: `${nom} ${suffixe}`, mobile: tel(i), email: `${nom.toLowerCase()}.${suffixe}@exemple.fr`, compteId: compte.id, proprietaireId: moi.id, ...extra });
    const ada = await fabriquer("Ada", 1);
    const bob = await fabriquer("Bob", 2);
    const cleo = await fabriquer("Cleo", 3);
    const dan = await fabriquer("Dan", 4);
    const eve = await fabriquer("Eve", 5);
    const opp = await fabriquer("Opp", 6, { optOut: true });
    const noms = new Map<string, string>(
      [ada, bob, cleo, dan, eve, opp].map((c) => [c.id, c.prenom ?? c.id]),
    );

    const liste = await db.liste.create({ data: { nom: `Liste ${suffixe}`, creeParId: moi.id } });
    const autre = await db.liste.create({ data: { nom: `Autre ${suffixe}`, creeParId: moi.id } });
    for (const c of [ada, bob, cleo, dan, eve, opp]) await db.contactDansListe.create({ data: { listeId: liste.id, contactId: c.id } });

    // Le faux Flunter : réponses déterministes, chaque requête gardée.
    const requetes: Requete[] = [];
    let contactsCrees = 0;
    const appels = [
      // Un appel à Ada (reconnue par son email), un à un inconnu, un en cours.
      { uuid: "appel-1", createdAt: "2026-12-16T08:00:00Z", isIncoming: false, callStatus: 7, callDuration: 61, callOutcome: null, to: "+33100000001", contact: { uuid: "fc-1", email: ada.email, name: "Ada" }, user: { uuid: "u-1", email: "x" }, campaign: { uuid: "campagne-1", name: "x" } },
      { uuid: "appel-2", createdAt: "2026-12-16T08:30:00Z", isIncoming: false, callStatus: 7, callDuration: 12, callOutcome: null, to: "+33199999999", contact: { uuid: "fc-x", email: null, name: "Inconnu Total" }, user: { uuid: "u-1", email: "x" }, campaign: null },
      { uuid: "appel-3", createdAt: "2026-12-16T09:00:00Z", isIncoming: false, callStatus: 2, callDuration: 0, callOutcome: null, to: "+33100000002", contact: { uuid: "fc-2", email: null, name: "Bob" }, user: { uuid: "u-1", email: "x" }, campaign: null },
    ];
    const lire: LecteurFlunter = async (adresse, init) => {
      const url = new URL(adresse);
      const methode = init.method ?? "GET";
      const corps = init.body ? JSON.parse(init.body) : null;
      requetes.push({ methode, chemin: url.pathname, corps });
      const json = async (): Promise<unknown> => {
        if (url.pathname.endsWith("/users")) return { data: [{ uuid: "u-1", email: moi.email }], errors: [] };
        if (methode === "GET" && url.pathname.endsWith("/calls")) return { data: { results: appels, totalPages: 1, currentPage: 1 }, errors: [] };
        if (methode === "POST" && url.pathname.endsWith("/campaigns")) return { data: { campaign: { uuid: "campagne-1" } }, errors: [] };
        if (methode === "POST" && url.pathname.endsWith("/contacts")) return { data: { uuid: `fc-${++contactsCrees}` }, errors: [] };
        if (methode === "GET" && url.pathname.includes("/contacts/")) return { data: { uuid: url.pathname.split("/").pop(), customFields: {} }, errors: [] };
        return { data: [], errors: [] };
      };
      return { ok: true, status: 200, json };
    };
    const contexte = contexteDUn(moi);
    const options = { lire, pause: 0, maintenant: MAINTENANT };

    // 1. Envoyer la liste.
    attendreReussite(await envoyerListeAFlunter(liste.id, contexte, options));
    // 2. Retirer Bob, déplacer Cleo vers une autre liste, prendre un P+ sur Dan.
    attendreReussite(await basculerContactDansListe({ contactId: bob.id, listeId: liste.id, present: false }, contexte, MAINTENANT));
    attendreReussite(await sortirContactsDeListe({ depuisListeId: liste.id, versListeId: autre.id, contactIds: [cleo.id] }, contexte, MAINTENANT));
    attendreReussite(
      await creerActivite({ type: "RDV", sens: "SORTANT", sujet: "RDV", dateActivite: "2026-12-20T09:00:00.000Z", contactId: dan.id, compteId: compte.id }, contexte),
    );
    // 3. Renvoyer : Bob, Cleo et Dan sortent de la campagne.
    attendreReussite(await envoyerListeAFlunter(liste.id, contexte, options));
    // 4. Eve devient opposée : « ne pas appeler » et retrait au rattrapage.
    await db.contact.update({ where: { id: eve.id }, data: { optOut: true } });
    await signalerOppositionsAFlunter(options);
    // 5. Importer ses appels, puis la relecture automatique.
    attendreReussite(await importerAppelsFlunter({ jours: 2 }, contexte, options));
    await db.lectureFlunter.deleteMany({ where: { utilisateurId: moi.id } });
    await relireAppelsFlunterSiDu(contexte, options);
    // 6. Supprimer la liste.
    attendreReussite(await supprimerListe(liste.id, contexte));

    // ---- Le relevé, rendu lisible et stable (identifiants remplacés) ----
    const ids = new Map<string, string>([[liste.id, "<liste>"], [autre.id, "<autre>"], [moi.id, "<moi>"], [compte.id, "<compte>"]]);
    for (const [id, nom] of noms) ids.set(id, `<${nom}>`);
    const stable = (valeur: unknown): unknown =>
      JSON.parse(
        [...ids].reduce((texte, [id, etiquette]) => texte.split(id).join(etiquette), JSON.stringify(valeur))
          .split(suffixe).join("<s>")
          .split(moi.email).join("<email-moi>")
          .replace(/\+336\d{8}/g, "<mobile>")
          .replace(/06\d{8}/g, "<mobile>"),
      );

    const contactIds = [...noms.keys()];
    const campagnes = await db.campagneFlunter.findMany({ where: { utilisateurId: moi.id }, select: { campagneUuid: true, listeId: true } });
    const membres = await db.membreCampagneFlunter.findMany({
      where: { contactId: { in: contactIds } },
      orderBy: { contactId: "asc" },
      select: { contactId: true, retireLe: true },
    });
    const miroirs = await db.contactFlunter.findMany({
      where: { contactId: { in: contactIds } },
      select: { contactId: true, flunterUuid: true, nePasAppelerLe: true, appelsFlunter: true },
    });
    const echanges = await db.activite.findMany({
      where: { contactId: { in: contactIds } },
      select: { contactId: true, type: true, sujet: true, sourceExterne: true, sourceExterneId: true, issueAppel: true, auteurId: true },
    });
    const inconnus = await db.appelFlunterInconnu.findMany({ where: { utilisateurId: moi.id }, select: { appelUuid: true, nom: true } });
    const dansLesListes = await db.contactDansListe.findMany({ where: { contactId: { in: contactIds } }, select: { contactId: true, liste: { select: { nom: true, role: true } } } });

    const tri = <T,>(lignes: T[]) => [...lignes].sort((a, b) => JSON.stringify(stable(a)).localeCompare(JSON.stringify(stable(b))));
    expect(horsFaux).toEqual([]);
    expect(
      stable({
        requetes,
        campagnes,
        membres: tri(membres.map((m) => ({ contact: m.contactId, retire: m.retireLe !== null }))),
        miroirs: tri(miroirs.map((m) => ({ contact: m.contactId, uuid: m.flunterUuid, nePasAppeler: m.nePasAppelerLe !== null, appels: m.appelsFlunter }))),
        echanges: tri(echanges),
        inconnus: tri(inconnus),
        dansLesListes: tri(dansLesListes),
      }),
    ).toMatchSnapshot();
    // Rien dans les tables des lots 2 et 3.
    expect(await db.appelFlunterSansAuteur.count({ where: { contactId: { in: contactIds } } })).toBe(0);
    expect(await db.provenanceAppelFlunter.count({ where: { activite: { is: { contactId: { in: contactIds } } } } })).toBe(0);
  });
});
