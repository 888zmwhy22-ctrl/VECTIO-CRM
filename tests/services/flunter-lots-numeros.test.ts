/**
 * =============================================================================
 *  Incident WJ4N3DHG (14/12/2026) — l'envoi à Flunter par lots, les numéros
 *  étrangers, et les numéros illisibles qu'un import peut corriger
 * =============================================================================
 *  Chaque règle est éprouvée dans les deux sens : ce qui part, et ce qui ne
 *  part pas ; ce qui se corrige, et ce qui reste intouchable.
 * =============================================================================
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { cumulerLots, contactsTraites, type BilanDeLot } from "@/lib/flunter/lots";
import { MOTIF_NUMERO_NON_VALIDE, MOTIF_SANS_NUMERO, numeroPourFlunter } from "@/lib/flunter/numero";
import { executerImport } from "@/lib/import/moteur-import";
import { champsACompleter } from "@/lib/import/noyau-import";
import { CONTACTS_PAR_LOT, envoyerListeAFlunter } from "@/lib/services/flunter-envoi";
import { attendreReussite, contexteDe, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

afterEach(() => vi.unstubAllEnvs());

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

type Requete = { methode: string; chemin: string; corps: Record<string, unknown> | null };

/** Un faux Flunter : garde chaque requête ; `echoue` choisit un statut par requête. */
function fauxFlunter(email: string, echoue: (r: Requete) => number | null = () => null) {
  const requetes: Requete[] = [];
  let contacts = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    const url = new URL(adresse);
    const requete: Requete = { methode: init.method ?? "GET", chemin: url.pathname, corps: init.body ? JSON.parse(init.body) : null };
    requetes.push(requete);
    const statut = echoue(requete) ?? 200;
    const json = async () => {
      if (requete.chemin.endsWith("/users")) return { data: [{ uuid: "u-1", email }], errors: [] };
      if (requete.methode === "POST" && requete.chemin.endsWith("/campaigns")) return { data: { campaign: { uuid: "campagne-1" } }, errors: [] };
      if (requete.methode === "POST" && requete.chemin.endsWith("/contacts")) return { data: { uuid: `fc-${++contacts}` }, errors: [] };
      return { data: [], errors: [] };
    };
    return { ok: statut >= 200 && statut < 300, status: statut, json };
  };
  const creations = () => requetes.filter((r) => r.methode === "POST" && r.chemin === "/v1/contacts");
  return { lire, requetes, creations };
}

/** Un numéro mobile français distinct pour chaque rang. */
const mobileFrancais = (rang: number) => `06${String(10_000_000 + rang).slice(-8)}`;

/**
 * Une liste de `n` contacts, créée en masse. `numeroDe(rang)` choisit le
 * mobile de chacun (null : aucun numéro).
 */
async function grandeListe(n: number, numeroDe: (rang: number) => string | null) {
  const moi = await creerUtilisateur("COSMIC_FOUNDER");
  const compte = await creerCompte(`Panel ${unique()}`);
  const marque = `Lot${unique()}`;
  await db.contact.createMany({
    data: Array.from({ length: n }, (_, rang) => ({
      prenom: "P",
      nom: `${marque}-${String(rang).padStart(5, "0")}`,
      mobile: numeroDe(rang),
      compteId: compte.id,
      proprietaireId: moi.id,
      entite: "mistral",
    })),
  });
  const contacts = await db.contact.findMany({ where: { nom: { startsWith: marque } }, select: { id: true, nom: true, mobile: true } });
  await db.contactSociete.createMany({ data: contacts.map((c) => ({ contactId: c.id, societeCode: "mistral" })) });
  const liste = await db.liste.create({ data: { nom: `Liste ${unique()}`, creeParId: moi.id } });
  await db.contactDansListe.createMany({ data: contacts.map((c) => ({ listeId: liste.id, contactId: c.id })) });
  return { moi, liste, contacts };
}

/** Enchaîne les lots comme l'écran, jusqu'au bout ou jusqu'à une interruption. */
async function envoyerTout(listeId: string, contexte: ReturnType<typeof contexteDUn>, lire: LecteurFlunter, depuis = 0, cumul: BilanDeLot | null = null) {
  let rang = depuis;
  let lots = 0;
  for (;;) {
    const lot = attendreReussite(await envoyerListeAFlunter(listeId, contexte, { lire, pause: 0, depuis: rang }));
    cumul = cumulerLots(cumul, lot);
    lots += 1;
    if (lot.suivant === null || lot.interrompu) return { bilan: cumul, lots };
    rang = lot.suivant;
  }
}

describe("le numéro qui part à Flunter (fonction pure)", () => {
  it("un mobile français part au format E.164 ; à défaut de mobile, le téléphone français", () => {
    expect(numeroPourFlunter({ mobile: "06 12 34 56 78", telephone: null, mobilePerso: null })).toEqual({ numero: "+33612345678" });
    expect(numeroPourFlunter({ mobile: "+1 415 555 0101", telephone: "01 44 55 66 77", mobilePerso: null })).toEqual({ numero: "+33144556677" });
  });

  it("un numéro étranger ne part pas et est nommé par son indicatif ; un illisible ou un absent aussi", () => {
    const americain = numeroPourFlunter({ mobile: "+1 415 555 0101", telephone: null, mobilePerso: null });
    expect(americain).toEqual({ motif: expect.stringContaining("Numéro étranger (+1)") });
    const allemand = numeroPourFlunter({ mobile: "+49 151 23456789", telephone: null, mobilePerso: null });
    expect(allemand).toEqual({ motif: expect.stringContaining("Numéro étranger (+49)") });
    expect(numeroPourFlunter({ mobile: "x", telephone: null, mobilePerso: null })).toEqual({ motif: MOTIF_NUMERO_NON_VALIDE });
    expect(numeroPourFlunter({ mobile: "06 12 34", telephone: null, mobilePerso: null })).toEqual({ motif: MOTIF_NUMERO_NON_VALIDE });
    // Des chiffres sans indicatif clair (ni +33, ni format national) : non valide.
    expect(numeroPourFlunter({ mobile: "123456789012", telephone: null, mobilePerso: null })).toEqual({ motif: MOTIF_NUMERO_NON_VALIDE });
    // +33 de mauvaise longueur : non valide, jamais composé.
    expect(numeroPourFlunter({ mobile: "+33 6 12 34 56 78 9", telephone: null, mobilePerso: null })).toEqual({ motif: MOTIF_NUMERO_NON_VALIDE });
    expect(numeroPourFlunter({ mobile: null, telephone: "  ", mobilePerso: null })).toEqual({ motif: MOTIF_SANS_NUMERO });
  });
});

describe("l'envoi par lots couvre TOUTE la liste", () => {
  it("1 430 contacts, dont des sans numéro et des étrangers : tous les appelables partent, une seule fois chacun", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    // Un sur dix sans numéro, un sur vingt-trois étranger : le reste appelable.
    const numeroDe = (rang: number) => (rang % 10 === 0 ? null : rang % 23 === 0 ? `+49 151 ${String(10_000_000 + rang).slice(-8)}` : mobileFrancais(rang));
    const { moi, liste, contacts } = await grandeListe(1430, numeroDe);
    const appelables = contacts.filter((c) => !("motif" in numeroPourFlunter({ mobile: c.mobile, telephone: null, mobilePerso: null })));
    expect(appelables.length).toBeGreaterThan(1200);

    const flunter = fauxFlunter(moi.email!);
    const { bilan, lots } = await envoyerTout(liste.id, contexteDUn(moi), flunter.lire);

    expect(bilan.suivant).toBeNull();
    expect(bilan.interrompu).toBe(false);
    expect(bilan.total).toBe(appelables.length);
    expect(bilan.ajoutes).toBe(appelables.length);
    expect(lots).toBe(Math.ceil(appelables.length / CONTACTS_PAR_LOT));
    // Chaque appelable est dans la campagne, et créé une seule fois chez Flunter.
    const membres = await db.membreCampagneFlunter.count({ where: { campagne: { listeId: liste.id }, retireLe: null } });
    expect(membres).toBe(appelables.length);
    const telephones = flunter.creations().map((r) => String(r.corps?.phone));
    expect(new Set(telephones).size).toBe(telephones.length);
    expect(telephones.length).toBe(appelables.length);
    // Les écartés sont NOMMÉS, une seule fois chacun, avec leur raison.
    const sansNumero = contacts.filter((c) => c.mobile === null).length;
    const etrangers = contacts.length - appelables.length - sansNumero;
    expect(bilan.ecartes.filter((e) => e.motif === MOTIF_SANS_NUMERO)).toHaveLength(sansNumero);
    expect(bilan.ecartes.filter((e) => e.motif.startsWith("Numéro étranger (+49)"))).toHaveLength(etrangers);
    expect(contactsTraites(bilan)).toBe(appelables.length);
    // Une seule trace EXPORT pour tout l'envoi, qui compte toute la liste.
    const traces = await db.journalModification.findMany({ where: { objet: "FLUNTER", objetId: liste.id, action: "EXPORT", champ: "lignes" } });
    expect(traces.map((t) => t.nouvelleValeur)).toEqual([String(appelables.length)]);
  }, 120_000);

  it("un numéro étranger n'est jamais composé et reste sur la fiche", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { moi, liste, contacts } = await grandeListe(3, (rang) => (rang === 1 ? "+1 415 555 0101" : mobileFrancais(rang)));
    const flunter = fauxFlunter(moi.email!);
    const { bilan } = await envoyerTout(liste.id, contexteDUn(moi), flunter.lire);
    expect(bilan.ajoutes).toBe(2);
    expect(bilan.ecartes).toEqual([{ repere: expect.stringContaining(contacts.find((c) => c.mobile?.startsWith("+1"))!.nom), motif: expect.stringContaining("Numéro étranger (+1)"), code: "NUMERO" }]);
    expect(JSON.stringify(flunter.requetes)).not.toContain("415");
    const fiche = await db.contact.findFirstOrThrow({ where: { mobile: "+1 415 555 0101", nom: { in: contacts.map((c) => c.nom) } } });
    expect(fiche.mobile).toBe("+1 415 555 0101");
  });

  it("un contact que Flunter refuse est écarté et nommé, et l'envoi va au bout", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { moi, liste, contacts } = await grandeListe(250, mobileFrancais);
    const refuse = contacts[137];
    const flunter = fauxFlunter(moi.email!, (r) => (r.methode === "POST" && r.chemin === "/v1/contacts" && r.corps?.lastName === refuse.nom ? 400 : null));
    const { bilan } = await envoyerTout(liste.id, contexteDUn(moi), flunter.lire);
    expect(bilan).toMatchObject({ suivant: null, interrompu: false, ajoutes: 249, total: 250 });
    expect(bilan.ecartes).toEqual([{ repere: expect.stringContaining(refuse.nom), motif: "Flunter a répondu 400.", code: "REFUS_FLUNTER" }]);
  });
});

describe("une coupure ne perd que le lot en cours, et le renvoi ne recrée rien", () => {
  it("le budget d'un lot l'arrête entre deux contacts ; la suite reprend au bon rang", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { moi, liste } = await grandeListe(30, mobileFrancais);
    // Un chronomètre qui avance d'une minute à chaque lecture : le lot s'arrête vite.
    let temps = 0;
    const lot = attendreReussite(
      await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: fauxFlunter(moi.email!).lire, pause: 0, chrono: () => (temps += 30_000) }),
    );
    expect(lot.suivant).not.toBeNull();
    expect(lot.suivant).toBe(lot.ajoutes);
    expect(lot.ajoutes).toBeGreaterThan(0);
    expect(lot.ajoutes).toBeLessThan(30);
  });

  it("envoi coupé après un lot, puis renvoyé depuis le début : aucun doublon chez Flunter", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { moi, liste } = await grandeListe(250, mobileFrancais);
    const premier = fauxFlunter(moi.email!);
    const lot = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: premier.lire, pause: 0 }));
    expect(lot.ajoutes).toBe(CONTACTS_PAR_LOT);
    expect(lot.suivant).toBe(CONTACTS_PAR_LOT);
    // La page s'est fermée (coupure) : on renvoie TOUTE la liste.
    const second = fauxFlunter(moi.email!);
    const { bilan } = await envoyerTout(liste.id, contexteDUn(moi), second.lire);
    expect(bilan).toMatchObject({ suivant: null, ajoutes: 150, dejaPresents: CONTACTS_PAR_LOT, campagneCreee: false });
    // Ni contact recréé, ni second ajout à la campagne pour les 100 premiers.
    expect(second.creations()).toHaveLength(150);
    const ajoutsCampagne = second.requetes.filter((r) => r.methode === "POST" && r.chemin.startsWith("/v1/campaigns/campagne-1/contacts/"));
    expect(ajoutsCampagne).toHaveLength(150);
    expect(await db.contactFlunter.count({ where: { contact: { listes: { some: { listeId: liste.id } } } } })).toBe(250);
  });

  it("une limite de Flunter (429) arrête l'envoi avec sa raison ; « Reprendre » finit sans doublon", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { moi, liste } = await grandeListe(150, mobileFrancais);
    let creations = 0;
    const limite = fauxFlunter(moi.email!, (r) => (r.methode === "POST" && r.chemin === "/v1/contacts" && ++creations === 121 ? 429 : null));
    const coupe = await envoyerTout(liste.id, contexteDUn(moi), limite.lire);
    expect(coupe.bilan).toMatchObject({ interrompu: true, ajoutes: 120, suivant: 120 });
    expect(coupe.bilan.arret).toContain("limite");
    // Le contact du 429 n'est pas « écarté » : il repartira.
    expect(coupe.bilan.ecartes).toEqual([]);

    const reprise = fauxFlunter(moi.email!);
    const { bilan } = await envoyerTout(liste.id, contexteDUn(moi), reprise.lire, coupe.bilan.suivant!, coupe.bilan);
    expect(bilan).toMatchObject({ suivant: null, interrompu: false, ajoutes: 150 });
    expect(reprise.creations()).toHaveLength(30);
  });
});

describe("cumuler les comptes rendus des lots (fonction pure)", () => {
  it("additionne, garde le dernier total et le dernier rang", () => {
    const lot = (partiel: Partial<BilanDeLot>): BilanDeLot => ({
      campagneCreee: false, ajoutes: 0, dejaPresents: 0, retires: 0, ecartes: [], interrompu: false, arret: null,
      total: 0, suivant: null, contextesEcrits: 0, champsCrees: [], messageContexte: null, ...partiel,
    });
    const un = lot({ campagneCreee: true, ajoutes: 100, total: 220, suivant: 100, ecartes: [{ repere: "A", motif: "x" }], champsCrees: ["Contexte (CRM)"] });
    const deux = cumulerLots(un, lot({ ajoutes: 90, dejaPresents: 10, total: 220, suivant: 200, champsCrees: ["Contexte (CRM)"] }));
    expect(deux).toMatchObject({ campagneCreee: true, ajoutes: 190, dejaPresents: 10, suivant: 200, champsCrees: ["Contexte (CRM)"] });
    expect(contactsTraites(deux)).toBe(200);
    const fin = cumulerLots(deux, lot({ ajoutes: 20, total: 220, suivant: null, ecartes: [{ repere: "B", motif: "y" }] }));
    expect(fin.ecartes.map((e) => e.repere)).toEqual(["A", "B"]);
    expect(contactsTraites(fin)).toBe(220);
  });
});

describe("un numéro stocké illisible se laisse remplacer par l'import (règle 5)", () => {
  it("champsACompleter : un illisible se remplace par un lisible ; un valide jamais ; un illisible pas par un illisible", () => {
    expect(champsACompleter({ mobile: "x" }, { mobile: "06 12 34 56 78" })).toEqual({ mobile: "06 12 34 56 78" });
    expect(champsACompleter({ mobile: "06 12 34" }, { mobile: "06 12 34 56 78" })).toEqual({ mobile: "06 12 34 56 78" });
    expect(champsACompleter({ mobile: "07 98 76 54 32" }, { mobile: "06 12 34 56 78" })).toEqual({});
    expect(champsACompleter({ mobile: "x" }, { mobile: "y" })).toEqual({});
    // Un champ qui n'est pas un numéro garde la règle 5 stricte.
    expect(champsACompleter({ intitulePoste: "x" }, { intitulePoste: "DSI" })).toEqual({});
  });

  it("au réimport, le « x » d'une fiche devient le bon numéro, journalisé ; un numéro valide ne bouge pas", async () => {
    const compte = await creerCompte(`Panel ${unique()}`);
    const casse = await db.contact.create({
      data: { prenom: "Ana", nom: `Casse ${unique()}`, email: `casse-${unique()}@exemple.test`, mobile: "x", telephone: "01 23", compteId: compte.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
    });
    const valide = await db.contact.create({
      data: { prenom: "Bob", nom: `Valide ${unique()}`, email: `valide-${unique()}@exemple.test`, mobile: "07 98 76 54 32", compteId: compte.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
    });

    const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
    const resultat = await executerImport({
      batchId: lot.id,
      lignes: [
        [casse.prenom, casse.nom, casse.email!, compte.nom, "06 11 22 33 44", "01 44 55 66 77"],
        [valide.prenom, valide.nom, valide.email!, compte.nom, "06 55 44 33 22", ""],
      ],
      correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "compte.nom", 4: "mobile", 5: "telephone" },
      contexte: contexteDe(null, { origine: "IMPORT" }),
    });

    const corrigee = await db.contact.findUniqueOrThrow({ where: { id: casse.id } });
    expect(corrigee.mobile).toBe("06 11 22 33 44");
    expect(corrigee.telephone).toBe("01 44 55 66 77");
    expect((await db.contact.findUniqueOrThrow({ where: { id: valide.id } })).mobile).toBe("07 98 76 54 32");

    const journal = await db.journalModification.findMany({ where: { objet: "CONTACT", objetId: casse.id, champ: { in: ["mobile", "telephone"] } } });
    expect(journal.map((l) => [l.champ, l.ancienneValeur, l.nouvelleValeur]).sort()).toEqual([
      ["mobile", "x", "06 11 22 33 44"],
      ["telephone", "01 23", "01 44 55 66 77"],
    ]);
    const rapport = JSON.stringify(resultat);
    expect(rapport).toContain("Numéros illisibles remplacés par ceux du fichier");
  });
});
