/**
 * Lot « Flunter » (décisions de Louis du 08/12/2026) — ce que le CRM écrit
 * chez Flunter, et la relecture automatique, sur un faux Flunter (aucun appel
 * réseau). Formes : spécification publique `api.flunter.com/v1/doc.json`,
 * relue le 08/12/2026.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import {
  envoyerListeAFlunter,
  relireAppelsFlunterSiDu,
  signalerOppositionsAFlunter,
} from "@/lib/services/flunter-envoi";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";


const MAINTENANT = new Date(2026, 11, 8, 10, 0);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;

type Requete = { methode: string; chemin: string; corps: Record<string, unknown> | null };

/** Un faux Flunter qui garde chaque requête, et répond ce que la spécification annonce. */
function fauxFlunter(email: string, options: { echoue?: (r: Requete) => number | null } = {}) {
  const requetes: Requete[] = [];
  let contacts = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    expect(init.headers["x-api-key"]).toBe("cle-de-test");
    const url = new URL(adresse);
    const requete: Requete = { methode: init.method ?? "GET", chemin: url.pathname, corps: init.body ? JSON.parse(init.body) : null };
    requetes.push(requete);
    const statut = options.echoue?.(requete) ?? 200;
    const json = async () => {
      if (requete.chemin.endsWith("/users")) return { data: [{ uuid: "u-1", email }], errors: [] };
      if (requete.methode === "GET" && requete.chemin.endsWith("/calls")) {
        return { data: { results: [], totalPages: 1, currentPage: 1 }, errors: [] };
      }
      if (requete.methode === "POST" && requete.chemin.endsWith("/campaigns")) {
        return { data: { campaign: { uuid: "campagne-1", name: requete.corps?.name }, importSummary: { createdCount: 0 } }, errors: [] };
      }
      if (requete.methode === "POST" && requete.chemin.endsWith("/contacts")) return { data: { uuid: `fc-${++contacts}` }, errors: [] };
      return { data: [], errors: [] };
    };
    return { ok: statut >= 200 && statut < 300, status: statut, json };
  };
  const ecritures = () => requetes.filter((r) => r.methode !== "GET");
  return { lire, requetes, ecritures };
}

async function listeAvec(contacts: { id: string }[]) {
  const liste = await db.liste.create({ data: { nom: `Liste ${unique()}` } });
  for (const contact of contacts) await db.contactDansListe.create({ data: { listeId: liste.id, contactId: contact.id } });
  return liste;
}

afterEach(() => vi.unstubAllEnvs());

describe("envoyer une liste de prospection à Flunter", () => {
  it("sans clé : refus, et rien ne part", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "");
    const moi = await creerUtilisateur("MANAGER");
    const liste = await listeAvec([]);
    const { lire, requetes } = fauxFlunter(moi.email);
    expect(attendreEchec(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire, pause: 0 })).message).toContain("n'est pas configuré");
    expect(requetes).toEqual([]);
  });

  it("crée la campagne, n'envoie que les contacts appelables, nomme les autres, et laisse une trace", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Prospect ${unique()}`);
    const appelable = await creerContact({ prenom: "Ada", nom: `Lovelace ${unique()}`, mobile: unNumero(), compteId: compte.id, proprietaireId: moi.id });
    const oppose = await creerContact({ prenom: "Opp", nom: `Osé ${unique()}`, mobile: unNumero(), optOut: true, compteId: compte.id, proprietaireId: moi.id });
    const sansNumero = await creerContact({ prenom: "Sans", nom: `Numéro ${unique()}`, compteId: compte.id, proprietaireId: moi.id });
    const liste = await listeAvec([appelable, oppose, sansNumero]);
    const { lire, ecritures } = fauxFlunter(moi.email);

    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire, pause: 0, maintenant: MAINTENANT }));
    expect(bilan).toMatchObject({ campagneCreee: true, ajoutes: 1, dejaPresents: 0, retires: 0, interrompu: false });
    // L'ordre des contacts de la liste n'est pas garanti : on compare les motifs triés.
    expect(bilan.ecartes.map((e) => e.motif).sort()).toEqual(["Aucun numéro de téléphone lisible.", "Opposé(e) au démarchage."]);

    const ecrits = ecritures();
    expect(ecrits[0]).toMatchObject({ methode: "POST", chemin: "/v1/campaigns", corps: { owner: { uuid: "u-1" } } });
    const contactCree = ecrits.find((r) => r.chemin === "/v1/contacts");
    expect(contactCree?.corps?.firstName).toBe("Ada");
    expect(String(contactCree?.corps?.phone)).toMatch(/^\+336\d{8}$/);
    // Rien de l'opposé ne part, pas même son nom.
    expect(JSON.stringify(ecrits)).not.toContain(oppose.nom);
    expect(ecrits.some((r) => r.methode === "POST" && r.chemin === "/v1/campaigns/campagne-1/contacts/fc-1")).toBe(true);

    const trace = await db.journalModification.findMany({ where: { objet: "FLUNTER", objetId: liste.id } });
    expect(trace.map((t) => [t.action, t.champ, t.nouvelleValeur])).toContainEqual(["EXPORT", "lignes", "1"]);
  });

  it("renvoyer n'ajoute que les nouveaux et retire ceux qui ont quitté la liste", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const premier = await creerContact({ nom: `Premier ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const second = await creerContact({ nom: `Second ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const liste = await listeAvec([premier, second]);
    attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: fauxFlunter(moi.email).lire, pause: 0 }));

    const nouveau = await creerContact({ nom: `Nouveau ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    await db.contactDansListe.create({ data: { listeId: liste.id, contactId: nouveau.id } });
    await db.contactDansListe.delete({ where: { contactId_listeId: { contactId: second.id, listeId: liste.id } } });

    const flunter = fauxFlunter(moi.email);
    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: flunter.lire, pause: 0 }));
    expect(bilan).toMatchObject({ campagneCreee: false, ajoutes: 1, dejaPresents: 1 });
    expect(flunter.ecritures().filter((r) => r.chemin === "/v1/campaigns")).toEqual([]);
    // Le sortant quitte la campagne une fois. Depuis le 18/12/2026 (« Listes
    // par BM » partout), c'est le rattrapage des sorties (`flunter-sorties.ts`)
    // qui le retire, au début de l'envoi — pas le décompte de l'envoi lui-même.
    expect(flunter.ecritures().filter((r) => r.methode === "DELETE")).toHaveLength(1);
    const membre = await db.membreCampagneFlunter.findFirstOrThrow({ where: { contactId: second.id } });
    expect(membre.retireLe).not.toBeNull();
  });

  it("une limite de Flunter arrête l'envoi sans rien perdre : le renvoi reprend", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const a = await creerContact({ nom: `A ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const b = await creerContact({ nom: `B ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const liste = await listeAvec([a, b]);
    let contactsCrees = 0;
    const limite = fauxFlunter(moi.email, {
      echoue: (r) => (r.methode === "POST" && r.chemin === "/v1/contacts" && ++contactsCrees === 2 ? 429 : null),
    });
    const bilan = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: limite.lire, pause: 0 }));
    expect(bilan).toMatchObject({ interrompu: true, ajoutes: 1 });

    const reprise = attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: fauxFlunter(moi.email).lire, pause: 0 }));
    expect(reprise).toMatchObject({ interrompu: false, ajoutes: 1, dejaPresents: 1 });
  });

  it("en « voir comme », rien ne part", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const regarde = await creerUtilisateur("MANAGER");
    const liste = await listeAvec([]);
    const { lire, requetes } = fauxFlunter(regarde.email);
    const contexte = contexteDUn(regarde, { observateur: { utilisateurId: moi.id, prenom: moi.prenom, nom: moi.nom, depuisLe: MAINTENANT } });
    attendreEchec(await envoyerListeAFlunter(liste.id, contexte, { lire, pause: 0 }));
    expect(requetes).toEqual([]);
  });
});

describe("« ne pas appeler » chez Flunter", () => {
  it("un contact devenu opposé reçoit doNotCall et quitte la campagne, une seule fois", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Bientôt opposé ${unique()}`, mobile: unNumero(), proprietaireId: moi.id });
    const liste = await listeAvec([contact]);
    attendreReussite(await envoyerListeAFlunter(liste.id, contexteDUn(moi), { lire: fauxFlunter(moi.email).lire, pause: 0 }));
    const connu = await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } });

    await db.contact.update({ where: { id: contact.id }, data: { optOut: true } });
    const flunter = fauxFlunter(moi.email);
    expect(await signalerOppositionsAFlunter({ lire: flunter.lire, pause: 0, maintenant: MAINTENANT })).toBeGreaterThanOrEqual(1);
    const ecrits = flunter.ecritures().filter((r) => r.chemin.endsWith(connu.flunterUuid));
    expect(ecrits).toContainEqual({ methode: "PUT", chemin: `/v1/contacts/${connu.flunterUuid}`, corps: { doNotCall: true } });
    expect(ecrits.some((r) => r.methode === "DELETE" && r.chemin === `/v1/campaigns/campagne-1/contacts/${connu.flunterUuid}`)).toBe(true);
    expect((await db.contactFlunter.findUniqueOrThrow({ where: { contactId: contact.id } })).nePasAppelerLe).toEqual(MAINTENANT);

    const encore = fauxFlunter(moi.email);
    await signalerOppositionsAFlunter({ lire: encore.lire, pause: 0 });
    expect(encore.ecritures().filter((r) => r.chemin.endsWith(connu.flunterUuid))).toEqual([]);
  });
});

describe("relire ses appels à l'ouverture de l'écran", () => {
  it("une lecture au plus toutes les cinq minutes, par personne, et jamais en « voir comme »", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const { lire, requetes } = fauxFlunter(moi.email);
    const lectures = () => requetes.filter((r) => r.chemin.endsWith("/calls")).length;

    expect(await relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: MAINTENANT })).toBe(true);
    expect(lectures()).toBe(1);
    // Trop tôt : personne ne relit.
    expect(await relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: new Date(MAINTENANT.getTime() + 60_000) })).toBe(false);
    // Deux écrans ouverts au même instant, délai passé : un seul lit.
    const plusTard = new Date(MAINTENANT.getTime() + 6 * 60_000);
    const deux = await Promise.all([
      relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: plusTard }),
      relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: plusTard }),
    ]);
    expect(deux.filter(Boolean)).toHaveLength(1);
    expect(lectures()).toBe(2);

    const autre = await creerUtilisateur("MANAGER");
    const observe = contexteDUn(moi, { observateur: { utilisateurId: autre.id, prenom: autre.prenom, nom: autre.nom, depuisLe: MAINTENANT } });
    expect(await relireAppelsFlunterSiDu(observe, { lire, maintenant: new Date(MAINTENANT.getTime() + 60 * 60_000) })).toBe(false);
  });

  it("la toute première lecture remonte 90 jours, une fois ; les suivantes, 2 jours (18/12/2026)", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const debuts: string[] = [];
    const { lire: lireBase } = fauxFlunter(moi.email);
    const lire: LecteurFlunter = async (adresse, init) => {
      const url = new URL(adresse);
      if (url.pathname.endsWith("/calls")) debuts.push(url.searchParams.get("search[dateRange][from]") ?? "");
      return lireBase(adresse, init);
    };
    const jour = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    expect(await relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: MAINTENANT })).toBe(true);
    expect(debuts).toEqual([jour(new Date(2026, 11, 8 - 89))]);

    const plusTard = new Date(MAINTENANT.getTime() + 6 * 60_000);
    expect(await relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: plusTard })).toBe(true);
    expect(debuts[1]).toBe(jour(new Date(2026, 11, 7)));

    // Une première lecture EN ÉCHEC ne compte pas : la suivante refait 90 jours.
    const tiers = await creerUtilisateur("MANAGER");
    const panne: LecteurFlunter = async () => {
      throw new Error("réseau coupé");
    };
    await relireAppelsFlunterSiDu(contexteDUn(tiers), { lire: panne, maintenant: MAINTENANT });
    expect(await db.lectureFlunter.count({ where: { utilisateurId: tiers.id } })).toBe(0);
    const reprise: string[] = [];
    const { lire: lireTiers } = fauxFlunter(tiers.email);
    await relireAppelsFlunterSiDu(contexteDUn(tiers), {
      lire: async (adresse, init) => {
        const url = new URL(adresse);
        if (url.pathname.endsWith("/calls")) reprise.push(url.searchParams.get("search[dateRange][from]") ?? "");
        return lireTiers(adresse, init);
      },
      maintenant: plusTard,
    });
    expect(reprise).toEqual([jour(new Date(2026, 11, 8 - 89))]);

    // « Voir comme » : ni la première lecture ni rien d'autre (règle 15).
    const autre = await creerUtilisateur("MANAGER");
    const observe = contexteDUn(autre, { observateur: { utilisateurId: moi.id, prenom: moi.prenom, nom: moi.nom, depuisLe: MAINTENANT } });
    expect(await relireAppelsFlunterSiDu(observe, { lire, maintenant: MAINTENANT })).toBe(false);
    expect(await db.lectureFlunter.count({ where: { utilisateurId: autre.id } })).toBe(0);
  });

  it("sans clé, rien ne se lit et la page ne voit rien", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "");
    const moi = await creerUtilisateur("MANAGER");
    const { lire, requetes } = fauxFlunter(moi.email);
    expect(await relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: MAINTENANT })).toBe(false);
    expect(requetes).toEqual([]);
  });

  it("une panne de Flunter se tait", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const lire: LecteurFlunter = async () => {
      throw new Error("réseau coupé");
    };
    await expect(relireAppelsFlunterSiDu(contexteDUn(moi), { lire, maintenant: MAINTENANT })).resolves.toBe(true);
  });
});
