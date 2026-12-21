/**
 * Exclusivité des campagnes Flunter + aucun contact déjà rencontré appelé par
 * erreur (décision de Louis du 21/12/2026) :
 *
 *   · un contact n'est JAMAIS dans deux campagnes Flunter à la fois : le
 *     premier envoi le garde, le second l'écarte et le NOMME ;
 *   · un contact « déjà rencontré » (membre d'une liste de rôle
 *     `DEJA_RENCONTRE`) n'entre ni dans une campagne froide ni dans une
 *     sélection de cold-call — mais reste ouvert et appelable sur sa fiche ;
 *   · envoyer la liste « Déjà rencontré » d'un BM crée SA campagne de relance,
 *     où ses contacts entrent ; ils restent écartés de tout le reste ;
 *   · le filtre région restreint l'onglet Contacts de Comptes & contacts.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { grouperEcartes } from "@/lib/flunter/lots";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { FILTRES_PAR_DEFAUT, type FiltresBase } from "@/lib/filtres-prospection";
import { filtresContactsDeLAdresse } from "@/lib/filtres-contacts";
import { creerActivite } from "@/lib/services/activites";
import { envoyerListeAFlunter } from "@/lib/services/flunter-envoi";
import { reserverPlaceDansLaCampagne } from "@/lib/services/campagnes-exclusives";
import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { lireContactsARecontacter, selectionnerProspects } from "@/lib/services/prospection";
import { filtresARecontacter, lireFiltresBase } from "@/lib/filtres-prospection";
import { membresASortir } from "@/lib/services/flunter-sorties";
import { basculerContactDansListe } from "@/lib/services/listes";
import { listerContacts, lireFicheContact } from "@/lib/services/contacts";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 21, 10, 0);
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const unMobile = () => `06${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Un faux Flunter qui se souvient des membres de chaque campagne. */
function fauxFlunter(utilisateurs: { uuid: string; email: string }[]) {
  const campagnes = new Map<string, { owner: string | null; membres: Set<string> }>();
  let n = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    const url = new URL(adresse);
    const methode = init.method ?? "GET";
    const corps = init.body ? JSON.parse(init.body) : null;
    const chemin = url.pathname.replace(/^\/v1/, "");
    const reponse = (statut: number, json: unknown) => ({ ok: statut < 300, status: statut, json: async () => json });
    if (chemin === "/users") return reponse(200, { data: utilisateurs, errors: [] });
    if (methode === "POST" && chemin === "/campaigns") {
      const uuid = `campagne-${++n}`;
      campagnes.set(uuid, { owner: corps.owner?.uuid ?? null, membres: new Set() });
      return reponse(200, { data: { campaign: { uuid } }, errors: [] });
    }
    const campagne = chemin.match(/^\/campaigns\/([^/]+)$/);
    if (campagne) {
      const c = campagnes.get(campagne[1]);
      if (!c) return reponse(404, { errors: ["introuvable"] });
      if (methode === "PUT" && corps.owner?.uuid) c.owner = corps.owner.uuid;
      return reponse(200, { data: { uuid: campagne[1], owner: c.owner ? { uuid: c.owner } : null, contacts: [] }, errors: [] });
    }
    const membre = chemin.match(/^\/campaigns\/([^/]+)\/contacts\/([^/]+)$/);
    if (membre) {
      const c = campagnes.get(membre[1]);
      if (methode === "DELETE") c?.membres.delete(membre[2]);
      else c?.membres.add(membre[2]);
      return reponse(200, { data: [], errors: [] });
    }
    if (methode === "POST" && chemin === "/contacts") return reponse(200, { data: { uuid: `fc-${++n}` }, errors: [] });
    if (chemin.startsWith("/contacts/")) return reponse(200, { data: { uuid: chemin.split("/").pop(), customFields: {} }, errors: [] });
    return reponse(200, { data: [], errors: [] });
  };
  return { lire, campagnes };
}

async function decor() {
  vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
  vi.stubGlobal("fetch", async () => {
    throw new Error("réseau interdit dans ce test");
  });
  const suffixe = unique();
  const alexis = await creerUtilisateur("MANAGER", { prenom: `Alexis${suffixe}` });
  const bruno = await creerUtilisateur("MANAGER", { prenom: `Bruno${suffixe}` });
  const founder = await creerUtilisateur("FOUNDER", { prenom: `Founder${suffixe}` });
  const compte = await creerCompte(`Prospect ${suffixe}`);
  const flunter = fauxFlunter([
    { uuid: "u-alexis", email: alexis.email! },
    { uuid: "u-bruno", email: bruno.email! },
    { uuid: "u-founder", email: founder.email! },
  ]);
  const liste = async (nom: string, bm: { id: string }, contacts: { id: string }[], role: string | null = null) => {
    const creee = await db.liste.create({ data: { nom: `${nom} ${suffixe}`, creeParId: bm.id, proprietaireId: bm.id, role } });
    for (const c of contacts) await db.contactDansListe.create({ data: { listeId: creee.id, contactId: c.id } });
    return creee;
  };
  const contact = (prenom: string, porteur: { id: string } | null = null) =>
    creerContact({ prenom, nom: `${prenom} ${suffixe}`, mobile: unMobile(), compteId: compte.id, proprietaireId: porteur?.id ?? null });
  const envoyer = (listeId: string, qui: { id: string; code: string }) =>
    envoyerListeAFlunter(listeId, contexteDUn(qui), { lire: flunter.lire, pause: 0, maintenant: MAINTENANT });
  return { suffixe, alexis, bruno, founder, compte, flunter, liste, contact, envoyer };
}

const actif = (campagneListeId: string, contactId: string) =>
  db.membreCampagneFlunter.findFirst({ where: { contactId, retireLe: null, campagne: { is: { listeId: campagneListeId } } } });

describe("1 — jamais deux campagnes Flunter à la fois", () => {
  it("la liste A puis la liste B partagent un contact : le 2ᵉ envoi l'écarte et le nomme, il reste dans A", async () => {
    const d = await decor();
    const partage = await d.contact("Partagé");
    const seulB = await d.contact("SeulB");
    const a = await d.liste("Occitanie", d.alexis, [partage]);
    const b = await d.liste("Bretagne", d.bruno, [partage, seulB]);

    const bilanA = attendreReussite(await d.envoyer(a.id, d.alexis));
    expect(bilanA.ajoutes).toBe(1);
    const bilanB = attendreReussite(await d.envoyer(b.id, d.bruno));
    expect(bilanB.ajoutes).toBe(1);
    expect(bilanB.ecartes).toEqual([
      {
        repere: expect.stringContaining(partage.nom),
        motif: expect.stringContaining(`Déjà dans la campagne de ${d.alexis.prenom}`),
        code: "CAMPAGNE_AILLEURS",
      },
    ]);
    expect(bilanB.ecartes[0].motif).toContain(`liste « ${a.nom} »`);
    // Il reste dans A, n'est pas dans B — en base comme chez Flunter.
    expect(await actif(a.id, partage.id)).not.toBeNull();
    expect(await actif(b.id, partage.id)).toBeNull();
    const membresFlunter = [...d.flunter.campagnes.values()].map((c) => c.membres.size);
    expect(membresFlunter).toEqual([1, 1]);

    // Le bilan les GROUPE : « déjà dans une autre campagne » en tête.
    expect(grouperEcartes(bilanB.ecartes).map((g) => [g.code, g.ecartes.length])).toEqual([["CAMPAGNE_AILLEURS", 1]]);

    // Un renvoi de B ne l'ajoute toujours pas ; un renvoi de A ne double rien.
    expect(attendreReussite(await d.envoyer(b.id, d.bruno)).ecartes.map((e) => e.code)).toEqual(["CAMPAGNE_AILLEURS"]);
    expect(attendreReussite(await d.envoyer(a.id, d.alexis))).toMatchObject({ ajoutes: 0, dejaPresents: 1, ecartes: [] });
  });

  it("deux envois quasi simultanés : une seule campagne obtient la place", async () => {
    const d = await decor();
    const c = await d.contact("Disputé");
    const a = await d.liste("A", d.alexis, [c]);
    const b = await d.liste("B", d.bruno, [c]);
    const ca = await db.campagneFlunter.create({ data: { listeId: a.id, utilisateurId: d.alexis.id, campagneUuid: `x-${unique()}` } });
    const cb = await db.campagneFlunter.create({ data: { listeId: b.id, utilisateurId: d.bruno.id, campagneUuid: `y-${unique()}` } });
    const places = await Promise.all([
      reserverPlaceDansLaCampagne(c.id, ca.id, MAINTENANT),
      reserverPlaceDansLaCampagne(c.id, cb.id, MAINTENANT),
    ]);
    expect(places.filter((p) => p.reservee)).toHaveLength(1);
    expect(await db.membreCampagneFlunter.count({ where: { contactId: c.id, retireLe: null } })).toBe(1);
  });

  it("retiré de A, il redevient libre pour B (l'état se lit, il ne se stocke pas)", async () => {
    const d = await decor();
    const c = await d.contact("Déplacé");
    const a = await d.liste("A", d.alexis, [c]);
    const b = await d.liste("B", d.bruno, [c]);
    attendreReussite(await d.envoyer(a.id, d.alexis));
    await db.membreCampagneFlunter.updateMany({ where: { contactId: c.id }, data: { retireLe: MAINTENANT } });
    const bilan = attendreReussite(await d.envoyer(b.id, d.bruno));
    expect(bilan).toMatchObject({ ajoutes: 1, ecartes: [] });
  });
});

describe("2 — déjà rencontré : hors des campagnes froides et du cold-call", () => {
  async function rencontre(d: Awaited<ReturnType<typeof decor>>, qui: { id: string; code: string }, contact: { id: string }) {
    attendreReussite(
      await creerActivite(
        { type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: "2026-12-29T10:00", contactId: contact.id, compteId: d.compte.id },
        contexteDUn(qui),
      ),
    );
    return db.liste.findFirstOrThrow({ where: { proprietaireId: qui.id, role: ROLE_DEJA_RENCONTRE } });
  }

  it("n'entre jamais dans une campagne froide, ni dans la sélection du Mode appel ; reste ouvert sur sa fiche", async () => {
    const d = await decor();
    const rencontreY = await d.contact("Rencontré", d.alexis);
    const froid = await d.contact("Froid", d.alexis);
    await rencontre(d, d.alexis, rencontreY);
    const liste = await d.liste("Froide", d.alexis, [rencontreY, froid]);

    const bilan = attendreReussite(await d.envoyer(liste.id, d.alexis));
    expect(bilan.ajoutes).toBe(1);
    expect(bilan.ecartes).toEqual([{ repere: expect.stringContaining(rencontreY.nom), motif: expect.stringMatching(/^Déjà rencontré/), code: "DEJA_RENCONTRE" }]);
    expect(await actif(liste.id, rencontreY.id)).toBeNull();

    // Le Mode appel le montre, mais ne le fait pas appeler.
    const filtres: FiltresBase = { ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: d.suffixe };
    const selection = await selectionnerProspects(filtres, contexteDUn(d.alexis), { maintenant: MAINTENANT });
    expect(selection.ordre).toEqual([froid.id]);
    expect(selection.exclus.dejaRencontres).toBe(1);

    // Sa fiche reste ouverte, sans blocage : il s'appelle de là.
    attendreReussite(await lireFicheContact(rencontreY.id, {}, contexteDUn(d.alexis)));
    expect((await blocagesDeDemarchage([rencontreY.id], contexteDUn(d.alexis), MAINTENANT)).get(rencontreY.id)).toBeUndefined();
  });

  it("une liste ordinaire le refuse (toujours exclu) ; sa liste « Déjà rencontré » le reçoit", async () => {
    const d = await decor();
    const y = await d.contact("Rencontré", d.alexis);
    const dejaRencontre = await rencontre(d, d.alexis, y);
    const ordinaire = await d.liste("Ordinaire", d.alexis, []);
    const refus = await basculerContactDansListe({ contactId: y.id, listeId: ordinaire.id, present: true }, contexteDUn(d.alexis), MAINTENANT);
    expect(refus.succes).toBe(false);
    if (!refus.succes) {
      expect(refus.message).toMatch(/Déjà rencontré/);
      expect((refus as { filtre?: unknown }).filtre).toBeNull();
    }
    expect(await db.contactDansListe.count({ where: { contactId: y.id, listeId: dejaRencontre.id } })).toBe(1);
  });

  it("envoyer la liste « Déjà rencontré » : ses contacts entrent, la campagne est à son BM, et restent exclus du reste", async () => {
    const d = await decor();
    const y = await d.contact("Rencontré", d.alexis);
    const dejaRencontre = await rencontre(d, d.alexis, y);

    // Un Founder l'envoie : la campagne reste celle du BM qui a rencontré.
    const bilan = attendreReussite(await d.envoyer(dejaRencontre.id, d.founder));
    expect(bilan).toMatchObject({ ajoutes: 1, ecartes: [] });
    const campagne = await db.campagneFlunter.findFirstOrThrow({ where: { listeId: dejaRencontre.id } });
    expect(campagne.utilisateurId).toBe(d.alexis.id);
    expect(await actif(dejaRencontre.id, y.id)).not.toBeNull();

    // Le Mode appel sur cette liste-là le fait appeler ; sans elle, non.
    const base: FiltresBase = { ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: d.suffixe };
    expect((await selectionnerProspects({ ...base, listeId: dejaRencontre.id }, contexteDUn(d.alexis), { maintenant: MAINTENANT })).ordre).toEqual([y.id]);
    expect((await selectionnerProspects(base, contexteDUn(d.alexis), { maintenant: MAINTENANT })).ordre).toEqual([]);

    // Une campagne froide l'écarte toujours.
    const froide = await db.liste.create({ data: { nom: `Froide ${d.suffixe}`, creeParId: d.bruno.id, proprietaireId: d.bruno.id } });
    await db.contactDansListe.create({ data: { listeId: froide.id, contactId: y.id } });
    expect(attendreReussite(await d.envoyer(froide.id, d.founder)).ecartes.map((e) => e.code)).toEqual(["DEJA_RENCONTRE"]);

    // Bruno l'a rencontré aussi : sa propre relance ne le double pas — « jamais deux à la fois ».
    const sienne = await rencontre(d, d.bruno, y);
    const bilanBruno = attendreReussite(await d.envoyer(sienne.id, d.founder));
    expect(bilanBruno.ajoutes).toBe(0);
    expect(bilanBruno.ecartes).toEqual([
      { repere: expect.stringContaining(y.nom), motif: expect.stringContaining(`Déjà dans la campagne de ${d.alexis.prenom}`), code: "CAMPAGNE_AILLEURS" },
    ]);
  });
});

describe("3 — le filtre région de l'onglet Contacts", () => {
  it("restreint la liste au compte de la région, par la règle du Mode appel", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const suffixe = unique();
    const toulouse = await creerCompte(`Toulouse ${suffixe}`);
    const paris = await creerCompte(`Paris ${suffixe}`);
    await db.compte.update({ where: { id: toulouse.id }, data: { codePostal: "31000" } });
    await db.compte.update({ where: { id: paris.id }, data: { codePostal: "75001" } });
    const occ = await creerContact({ nom: `Occ ${suffixe}`, compteId: toulouse.id, proprietaireId: manager.id });
    const idf = await creerContact({ nom: `Idf ${suffixe}`, compteId: paris.id, proprietaireId: manager.id });
    const ctx = contexteDUn(manager);

    const lire = async (requete: Record<string, string>) =>
      (await listerContacts({ ...filtresContactsDeLAdresse({ q: suffixe, societe: "toutes", ...requete }) }, ctx)).lignes.map((l) => l.id).sort();
    expect(await lire({})).toEqual([occ.id, idf.id].sort());
    expect(await lire({ region: "OCC" })).toEqual([occ.id]);
    expect(await lire({ region: "IDF" })).toEqual([idf.id]);
    // Une valeur inconnue est ignorée.
    expect(filtresContactsDeLAdresse({ region: "XYZ" }).region).toBeUndefined();
    expect(await lire({ region: "XYZ" })).toEqual([occ.id, idf.id].sort());
  });
});

describe("4 — la relance TIÈDE garde les déjà rencontrés (correction du 21/12/2026)", () => {
  it("un contact rencontré reste dans « À recontacter » ET est écarté du cold-call, les deux à la fois", async () => {
    const d = await decor();
    const rencontreY = await d.contact("Chaud", d.alexis);
    const froid = await d.contact("Froid", d.alexis);
    // Un RDV RÉALISÉ (passé), puis une relance datée convenue.
    attendreReussite(
      await creerActivite(
        { type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: "2026-12-15T10:00", contactId: rencontreY.id, compteId: d.compte.id },
        contexteDUn(d.alexis),
      ),
    );
    await db.contact.updateMany({ where: { id: { in: [rencontreY.id, froid.id] } }, data: { statut: "CONTACTE" } });
    for (const c of [rencontreY, froid]) await db.tache.create({ data: { titre: "Relancer", echeanceLe: new Date(2026, 11, 22, 9), contactId: c.id } });

    const recontacter = await lireContactsARecontacter(contexteDUn(d.alexis), MAINTENANT);
    expect(recontacter.lignes.map((l) => l.contactId)).toContain(rencontreY.id);
    // « Appeler » rouvre une session de RELANCE, qui le garde aussi.
    const ligne = recontacter.lignes.find((l) => l.contactId === rencontreY.id)!;
    const filtresDuLien = lireFiltresBase(Object.fromEntries(new URL(ligne.adresseAppel, "http://x").searchParams));
    expect(filtresDuLien.relance).toBe(true);
    expect((await selectionnerProspects({ ...filtresDuLien, recherche: d.suffixe }, contexteDUn(d.alexis), { maintenant: MAINTENANT })).ordre).toContain(rencontreY.id);
    expect(filtresARecontacter(d.alexis.id).relance).toBe(true);

    // Le cold-call (Mode appel ordinaire) l'écarte, toujours.
    const froide = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: d.suffixe }, contexteDUn(d.alexis), { maintenant: MAINTENANT });
    expect(froide.ordre).toContain(froid.id);
    expect(froide.ordre).not.toContain(rencontreY.id);
  });
});

describe("5 — rencontré après le lancement : il quitte TOUT DE SUITE la campagne froide", () => {
  it("le P+ le retire de la campagne Flunter de sa liste froide, sans le sortir de la liste du CRM", async () => {
    const d = await decor();
    const y = await d.contact("Lance", d.alexis);
    const autre = await d.contact("Reste", d.alexis);
    const liste = await d.liste("Froide", d.alexis, [y, autre]);
    attendreReussite(await d.envoyer(liste.id, d.alexis));
    expect(await actif(liste.id, y.id)).not.toBeNull();
    // Les retraits « tout de suite » passent par le `fetch` global.
    vi.stubGlobal("fetch", d.flunter.lire as unknown as typeof fetch);

    attendreReussite(
      await creerActivite(
        { type: "RDV", sens: "SORTANT", sujet: "Rendez-vous", dateActivite: "2026-12-29T10:00", contactId: y.id, compteId: d.compte.id },
        contexteDUn(d.alexis),
      ),
    );
    expect(await actif(liste.id, y.id)).toBeNull();
    expect(await actif(liste.id, autre.id)).not.toBeNull();
    expect([...d.flunter.campagnes.values()][0].membres.size).toBe(1);
    // Il reste dans la liste du CRM (règle 79).
    expect(await db.contactDansListe.count({ where: { listeId: liste.id, contactId: y.id } })).toBe(1);
    // Une liste « Déjà rencontré » envoyée, elle, le garde.
    const dejaRencontre = await db.liste.findFirstOrThrow({ where: { proprietaireId: d.alexis.id, role: ROLE_DEJA_RENCONTRE } });
    attendreReussite(await d.envoyer(dejaRencontre.id, d.alexis));
    expect(await actif(dejaRencontre.id, y.id)).not.toBeNull();
    expect(await membresASortir({ contactIds: [y.id] })).toEqual([]);
  });
});

describe("6 — seules les campagnes ACTIVES retiennent un contact", () => {
  it("encore membre de la campagne d'une liste TERMINÉE : il en sort, puis entre dans la nouvelle", async () => {
    const d = await decor();
    const c = await d.contact("Libéré");
    const ancienne = await d.liste("Ancienne", d.alexis, [c]);
    const nouvelle = await d.liste("Nouvelle", d.bruno, [c]);
    attendreReussite(await d.envoyer(ancienne.id, d.alexis));
    // Terminée sans que le retrait ait encore eu lieu (panne, ou pas encore de passage).
    await db.liste.update({ where: { id: ancienne.id }, data: { termineeLe: MAINTENANT } });
    expect(await actif(ancienne.id, c.id)).not.toBeNull();

    const bilan = attendreReussite(await d.envoyer(nouvelle.id, d.bruno));
    expect(bilan).toMatchObject({ ajoutes: 1, ecartes: [] });
    expect(await actif(ancienne.id, c.id)).toBeNull();
    expect(await actif(nouvelle.id, c.id)).not.toBeNull();
    expect(await db.membreCampagneFlunter.count({ where: { contactId: c.id, retireLe: null } })).toBe(1);
  });
});
