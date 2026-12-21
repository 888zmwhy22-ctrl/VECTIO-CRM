/**
 * Lot « Listes par BM », lots 2 et 3 (16/12/2026) — interrupteur ALLUMÉ.
 *
 *   · la campagne d'une liste appartient au BM de la liste, quel que soit qui
 *     l'envoie ; quand Flunter ignore le changement de propriétaire (clé qui
 *     n'est pas celle d'un manager), l'écran reçoit la consigne à suivre ;
 *   · sortir d'une liste (retirer, déplacer, P+, terminer, supprimer) retire
 *     de la campagne Flunter tout de suite ; un refus de Flunter reste « à
 *     faire » et se rattrape au passage suivant ;
 *   · « Relire les appels de l'équipe » : l'auteur réel, jamais par défaut ;
 *     un auteur inconnu met l'appel de côté sans échange ; une opposition
 *     s'applique tout de suite ; confirmer l'auteur crée l'échange, une seule
 *     fois.
 *
 * Le faux Flunter garde son ÉTAT (propriétaires, membres), pour juger sur ce
 * que Flunter « contient », pas seulement sur les requêtes.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { libelleDitOpposition } from "@/lib/flunter/opposition";
import { envoyerListeAFlunter } from "@/lib/services/flunter-envoi";
import { basculerContactDansListe, sortirContactsDeListe, supprimerListe } from "@/lib/services/listes";
import { changerBmDeLaListe, terminerListe } from "@/lib/services/listes-par-bm";
import { compterSortiesAFaire, retirerLesSortisDesCampagnes } from "@/lib/services/flunter-sorties";
import { creerActivite } from "@/lib/services/activites";
import { confirmerAuteurAppel, listerAppelsSansAuteur, relireAppelsEquipe } from "@/lib/services/flunter-equipe";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 16, 10, 0);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Appel = Record<string, unknown>;

/** Un faux Flunter qui se souvient. `ignorerProprietaire` : la clé n'est pas celle d'un manager. */
function fauxFlunter(utilisateurs: { uuid: string; email: string; name?: string }[], options: { ignorerProprietaire?: boolean; appels?: Appel[] } = {}) {
  const campagnes = new Map<string, { nom: string; owner: string | null; membres: Set<string> }>();
  const requetes: { methode: string; chemin: string; corps: unknown }[] = [];
  let refuserLesRetraits = false;
  let n = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    const url = new URL(adresse);
    const methode = init.method ?? "GET";
    const corps = init.body ? JSON.parse(init.body) : null;
    requetes.push({ methode, chemin: url.pathname, corps });
    const chemin = url.pathname.replace(/^\/v1/, "");
    const reponse = (statut: number, json: unknown) => ({ ok: statut < 300, status: statut, json: async () => json });
    if (chemin === "/users") return reponse(200, { data: utilisateurs, errors: [] });
    if (chemin === "/calls") return reponse(200, { data: { results: options.appels ?? [], totalPages: 1, currentPage: 1 }, errors: [] });
    if (methode === "POST" && chemin === "/campaigns") {
      const uuid = `campagne-${++n}`;
      campagnes.set(uuid, { nom: corps.name, owner: corps.owner?.uuid ?? null, membres: new Set() });
      return reponse(200, { data: { campaign: { uuid } }, errors: [] });
    }
    const campagne = chemin.match(/^\/campaigns\/([^/]+)$/);
    if (campagne) {
      const c = campagnes.get(campagne[1]);
      if (!c) return reponse(404, { errors: ["introuvable"] });
      if (methode === "PUT") {
        if (!options.ignorerProprietaire && corps.owner?.uuid) c.owner = corps.owner.uuid;
        if (corps.name) c.nom = corps.name;
      }
      return reponse(200, { data: { uuid: campagne[1], name: c.nom, owner: c.owner ? { uuid: c.owner } : null, contacts: [] }, errors: [] });
    }
    const membre = chemin.match(/^\/campaigns\/([^/]+)\/contacts\/([^/]+)$/);
    if (membre) {
      const c = campagnes.get(membre[1]);
      if (methode === "DELETE") {
        if (refuserLesRetraits) return reponse(500, { errors: ["panne"] });
        c?.membres.delete(membre[2]);
      } else c?.membres.add(membre[2]);
      return reponse(200, { data: [], errors: [] });
    }
    if (methode === "POST" && chemin === "/contacts") return reponse(200, { data: { uuid: `fc-${++n}` }, errors: [] });
    if (chemin.startsWith("/contacts/")) return reponse(200, { data: { uuid: chemin.split("/").pop(), customFields: {} }, errors: [] });
    return reponse(200, { data: [], errors: [] });
  };
  return {
    lire,
    requetes,
    campagnes,
    refuserLesRetraits: (oui: boolean) => {
      refuserLesRetraits = oui;
    },
  };
}

async function decor(etiquette: string) {
  vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
  vi.stubGlobal("fetch", async () => {
    throw new Error("réseau interdit dans ce test");
  });
  const suffixe = `${etiquette}${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const founder = await creerUtilisateur("FOUNDER", { prenom: `Founder${suffixe}` });
  const bm = await creerUtilisateur("MANAGER", { prenom: `Bm${suffixe}` });
  const autreBm = await creerUtilisateur("MANAGER", { prenom: `Autre${suffixe}` });
  const compte = await creerCompte(`Compte ${suffixe}`);
  const base = 10_000_000 + (Date.now() % 80_000_000) + Math.floor(Math.random() * 1000) * 10;
  const contacts = await Promise.all(
    ["Ada", "Bob", "Cleo", "Dan"].map((prenom, i) =>
      creerContact({
        prenom,
        nom: `${prenom} ${suffixe}`,
        mobile: `06${String(base + i).padStart(8, "0")}`,
        email: `${prenom.toLowerCase()}.${suffixe}@exemple.fr`.toLowerCase(),
        compteId: compte.id,
      }),
    ),
  );
  const liste = await db.liste.create({ data: { nom: `Liste ${suffixe}`, creeParId: founder.id, proprietaireId: bm.id } });
  for (const c of contacts) await db.contactDansListe.create({ data: { listeId: liste.id, contactId: c.id } });
  return { suffixe, founder, bm, autreBm, compte, contacts, liste };
}

describe("lot 2 — la campagne d'une liste appartient à son BM", () => {
  it("un Founder envoie la liste d'un BM : la campagne est créée au nom du BM", async () => {
    const d = await decor("Envoi");
    const flunter = fauxFlunter([
      { uuid: "u-founder", email: d.founder.email },
      { uuid: "u-bm", email: d.bm.email },
    ]);
    const bilan = attendreReussite(await envoyerListeAFlunter(d.liste.id, contexteDUn(d.founder), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    const creation = flunter.requetes.find((r) => r.methode === "POST" && r.chemin.endsWith("/campaigns"));
    expect(creation?.corps).toMatchObject({ owner: { uuid: "u-bm" } });
    const enBase = await db.campagneFlunter.findMany({ where: { listeId: d.liste.id } });
    expect(enBase.map((c) => c.utilisateurId)).toEqual([d.bm.id]);
    expect(enBase[0].proprietaireAligneLe).not.toBeNull();
    expect(bilan.campagneDuBm?.consigne ?? null).toBeNull();
  });

  it("changer le BM : la campagne le suit ; une clé qui n'est pas de manager donne la consigne", async () => {
    const d = await decor("Bm");
    const flunter = fauxFlunter(
      [
        { uuid: "u-founder", email: d.founder.email },
        { uuid: "u-bm", email: d.bm.email },
        { uuid: "u-autre", email: d.autreBm.email },
      ],
      { ignorerProprietaire: true },
    );
    attendreReussite(await envoyerListeAFlunter(d.liste.id, contexteDUn(d.founder), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    vi.stubGlobal("fetch", flunter.lire as unknown as typeof fetch);
    const change = attendreReussite(await changerBmDeLaListe(d.liste.id, d.autreBm.id, contexteDUn(d.founder)));
    expect(change.consigneFlunter).toContain("Propriétaire");
    expect(change.consigneFlunter).toContain(d.autreBm.prenom);
    const campagne = await db.campagneFlunter.findFirstOrThrow({ where: { listeId: d.liste.id } });
    // Une seule campagne, confiée au nouveau BM dans le CRM, pas encore confirmée chez Flunter.
    expect(campagne.utilisateurId).toBe(d.autreBm.id);
    expect(campagne.proprietaireAligneLe).toBeNull();
  });
});

describe("lot 2 — sortir d'une liste retire de sa campagne Flunter", () => {
  it("retirer, déplacer, P+ : retirés tout de suite de la campagne ; un refus de Flunter se rattrape", async () => {
    const d = await decor("Sortie");
    const flunter = fauxFlunter([
      { uuid: "u-founder", email: d.founder.email },
      { uuid: "u-bm", email: d.bm.email },
    ]);
    const contexte = contexteDUn(d.founder);
    attendreReussite(await envoyerListeAFlunter(d.liste.id, contexte, { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    const [ada, bob, cleo, dan] = d.contacts;
    const campagne = [...flunter.campagnes.values()][0];
    expect(campagne.membres.size).toBe(4);
    // Les retraits « tout de suite » passent par le `fetch` global.
    vi.stubGlobal("fetch", flunter.lire as unknown as typeof fetch);

    attendreReussite(await basculerContactDansListe({ contactId: ada.id, listeId: d.liste.id, present: false }, contexte, MAINTENANT));
    const autre = await db.liste.create({ data: { nom: `Autre ${d.suffixe}`, creeParId: d.founder.id, proprietaireId: d.bm.id } });
    attendreReussite(await sortirContactsDeListe({ depuisListeId: d.liste.id, versListeId: autre.id, contactIds: [bob.id] }, contexte, MAINTENANT));
    attendreReussite(
      await creerActivite({ type: "RDV", sens: "SORTANT", sujet: "RDV", dateActivite: "2026-12-20T09:00:00.000Z", contactId: cleo.id, compteId: d.compte.id }, contexte),
    );
    // Le P+ de Cléo la range dans « Déjà rencontré » SANS la sortir de la
    // liste (18/12/2026) — mais elle quitte la campagne FROIDE tout de suite
    // (règle 94, 21/12/2026) : Flunter ne la rappellera pas à froid.
    expect(campagne.membres.size).toBe(1);
    expect(await db.contactDansListe.count({ where: { contactId: cleo.id, listeId: d.liste.id } })).toBe(1);
    expect(await compterSortiesAFaire(d.liste.id)).toBe(0);

    // Flunter refuse : le retrait reste « à faire », puis se rattrape.
    flunter.refuserLesRetraits(true);
    attendreReussite(await basculerContactDansListe({ contactId: dan.id, listeId: d.liste.id, present: false }, contexte, MAINTENANT));
    expect(await compterSortiesAFaire(d.liste.id)).toBe(1);
    flunter.refuserLesRetraits(false);
    const rattrapage = await retirerLesSortisDesCampagnes({ listeId: d.liste.id, lire: flunter.lire, pause: 0 });
    expect(rattrapage.retires).toBe(1);
    expect(campagne.membres.size).toBe(0);
    expect(await compterSortiesAFaire(d.liste.id)).toBe(0);
  });

  it("terminer la liste vide sa campagne ; supprimer refuse tant que Flunter n'a pas répondu", async () => {
    const d = await decor("Fin");
    const flunter = fauxFlunter([
      { uuid: "u-founder", email: d.founder.email },
      { uuid: "u-bm", email: d.bm.email },
    ]);
    const contexte = contexteDUn(d.founder);
    attendreReussite(await envoyerListeAFlunter(d.liste.id, contexte, { lire: flunter.lire, pause: 0, maintenant: MAINTENANT }));
    vi.stubGlobal("fetch", flunter.lire as unknown as typeof fetch);
    const campagne = [...flunter.campagnes.values()][0];
    attendreReussite(await terminerListe(d.liste.id, contexte, MAINTENANT));
    expect(campagne.membres.size).toBe(0);

    // Une autre liste, envoyée, que l'on supprime pendant une panne de Flunter.
    const d2 = await decor("Suppr");
    const f2 = fauxFlunter([
      { uuid: "u-founder", email: d2.founder.email },
      { uuid: "u-bm", email: d2.bm.email },
    ]);
    attendreReussite(await envoyerListeAFlunter(d2.liste.id, contexteDUn(d2.founder), { lire: f2.lire, pause: 0, maintenant: MAINTENANT }));
    vi.stubGlobal("fetch", f2.lire as unknown as typeof fetch);
    f2.refuserLesRetraits(true);
    const refus = await supprimerListe(d2.liste.id, contexteDUn(d2.founder));
    expect(refus.succes).toBe(false);
    expect(await db.liste.findUnique({ where: { id: d2.liste.id } })).not.toBeNull();
    f2.refuserLesRetraits(false);
    attendreReussite(await supprimerListe(d2.liste.id, contexteDUn(d2.founder)));
    expect([...f2.campagnes.values()][0].membres.size).toBe(0);
  });
});

describe("lot 3 — relire les appels de l'équipe", () => {
  it("auteur réel par l'adresse, auteur inconnu mis de côté, opposition tout de suite, jamais en double", async () => {
    const d = await decor("Equipe");
    const [ada, bob, cleo] = d.contacts;
    const appel = (uuid: string, contact: { email: string | null }, user: { uuid: string; email?: string }, issue: number | null = null) => ({
      uuid,
      createdAt: "2026-12-16T08:00:00Z",
      isIncoming: false,
      callStatus: 7,
      callDuration: 45,
      callOutcome: issue,
      to: null,
      contact: { uuid: `fc-${uuid}`, email: contact.email, name: "x" },
      user,
      campaign: null,
    });
    // L'issue 900 dit « Ne plus appeler » (libellé gardé dans le cache).
    await db.referentielFlunter.upsert({
      where: { genre_cle: { genre: "ISSUE", cle: "900" } },
      create: { genre: "ISSUE", cle: "900", libelle: "Ne plus appeler", luLe: MAINTENANT },
      update: { libelle: "Ne plus appeler" },
    });
    const flunter = fauxFlunter(
      [
        { uuid: "u-bm", email: d.bm.email },
        { uuid: "u-stagiaire", email: "stagiaire@ailleurs.fr", name: "Stagiaire" },
      ],
      {
        appels: [
          appel("a-1", { email: ada.email }, { uuid: "u-bm" }),
          appel("a-2", { email: bob.email }, { uuid: "u-stagiaire" }),
          appel("a-3", { email: cleo.email }, { uuid: "u-stagiaire" }, 900),
        ],
      },
    );
    const contexte = contexteDUn(d.founder);
    const options = { lire: flunter.lire, pause: 0, maintenant: MAINTENANT };
    const bilan = attendreReussite(await relireAppelsEquipe({ jours: 2 }, contexte, options));
    expect(bilan.consignes).toBe(1);
    expect(bilan.sansAuteur).toBe(2);
    expect(bilan.oppositionsPosees).toBe(1);

    // a-1 : à son auteur réel, jamais à qui relit.
    const consigne = await db.activite.findUniqueOrThrow({ where: { sourceExterneId: "flunter:a-1" } });
    expect(consigne.auteurId).toBe(d.bm.id);
    // a-2 et a-3 : aucun échange, mis de côté.
    expect(await db.activite.count({ where: { sourceExterneId: { in: ["flunter:a-2", "flunter:a-3"] } } })).toBe(0);
    // a-3 : l'opposition est déjà posée.
    expect((await db.contact.findUniqueOrThrow({ where: { id: cleo.id } })).optOut).toBe(true);
    const aConfirmer = attendreReussite(await listerAppelsSansAuteur(contexte));
    const ligneBob = aConfirmer.appels.find((a) => a.contact?.id === bob.id);
    expect(ligneBob).toBeDefined();

    // Confirmer l'auteur : l'échange naît, à son nom, une seule fois.
    attendreReussite(await confirmerAuteurAppel({ id: ligneBob!.id, auteurId: d.autreBm.id, memoriser: true }, contexte));
    const confirme = await db.activite.findUniqueOrThrow({ where: { sourceExterneId: "flunter:a-2" } });
    expect(confirme.auteurId).toBe(d.autreBm.id);
    expect(await db.correspondanceFlunter.findUnique({ where: { flunterUuid: "u-stagiaire" } })).toMatchObject({ utilisateurId: d.autreBm.id });

    // Relire de nouveau : rien en double.
    const encore = attendreReussite(await relireAppelsEquipe({ jours: 2 }, contexte, options));
    expect(encore.consignes).toBe(0);
    expect(encore.dejaConnus).toBe(3);
    expect(await db.activite.count({ where: { sourceExterneId: { in: ["flunter:a-1", "flunter:a-2"] } } })).toBe(2);
  });

  it("réservé aux Founders, jamais en « voir comme »", async () => {
    const d = await decor("Droit");
    const refus = await relireAppelsEquipe({}, contexteDUn(d.bm), { lire: fauxFlunter([]).lire });
    expect(refus.succes).toBe(false);
    const observe = { ...contexteDUn(d.founder), observateur: { utilisateurId: d.founder.id } } as never;
    expect((await relireAppelsEquipe({}, observe, { lire: fauxFlunter([]).lire })).succes).toBe(false);
  });

  it("une opposition ne se déduit que d'un libellé qui la dit", () => {
    for (const oui of ["Ne plus appeler", "NE PLUS M'APPELER", "Do not call", "Opposé au démarchage", "Bloctel"]) expect(libelleDitOpposition(oui)).toBe(true);
    for (const non of ["Pas intéressé", "Ne pas rappeler", "Rappeler", "Messagerie", null]) expect(libelleDitOpposition(non)).toBe(false);
  });
});
