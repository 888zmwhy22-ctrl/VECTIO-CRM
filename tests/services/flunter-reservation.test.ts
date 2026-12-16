/**
 * =============================================================================
 *  Pas de double appel par Flunter (décision de Louis du 14/12/2026)
 * =============================================================================
 *  A. L'envoi d'une liste écarte, et NOMME, un contact réservé par un
 *     COLLÈGUE ; réservé par soi-même, il part.
 *  B. Un contact travaillé APRÈS l'envoi sort des campagnes des autres et
 *     RESTE dans celle de qui l'a réservé — par campagne, jamais un « ne pas
 *     appeler » global.
 *  Les deux sont idempotents : un renvoi ne double rien.
 * =============================================================================
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { envoyerListeAFlunter, retirerLesReservesDesCampagnes } from "@/lib/services/flunter-envoi";
import { eteindrePendantCeFichier, attendreReussite, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

// Le comportement de PRODUCTION, où « Listes par BM » est éteint : le mode
// allumé a ses propres tests (`listes-par-bm-flunter.test.ts`).
eteindrePendantCeFichier("LISTES_PAR_BM");

afterEach(() => vi.unstubAllEnvs());

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

type Requete = { methode: string; chemin: string };

/** Un faux Flunter qui connaît plusieurs appelants et donne un identifiant par campagne. */
function fauxFlunter(appelants: { email: string | null }[]) {
  const requetes: Requete[] = [];
  let contacts = 0;
  let campagnes = 0;
  const lire: LecteurFlunter = async (adresse, init) => {
    const url = new URL(adresse);
    const requete = { methode: init.method ?? "GET", chemin: url.pathname };
    requetes.push(requete);
    const json = async () => {
      if (requete.chemin.endsWith("/users")) return { data: appelants.map((a, i) => ({ uuid: `u-${i}`, email: a.email })), errors: [] };
      if (requete.methode === "POST" && requete.chemin.endsWith("/campaigns")) return { data: { campaign: { uuid: `campagne-${++campagnes}` } }, errors: [] };
      if (requete.methode === "POST" && requete.chemin.endsWith("/contacts")) return { data: { uuid: `fc-${++contacts}` }, errors: [] };
      return { data: [], errors: [] };
    };
    return { ok: true, status: 200, json };
  };
  const retraits = () => requetes.filter((r) => r.methode === "DELETE" && r.chemin.includes("/campaigns/"));
  const ajouts = () => requetes.filter((r) => r.methode === "POST" && /\/campaigns\/[^/]+\/contacts\//.test(r.chemin));
  return { lire, requetes, retraits, ajouts };
}

/** Deux personnes, une liste de contacts libres (sans porteur), visibles des deux. */
async function deuxPersonnesEtUneListe(n: number) {
  const a = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Alice" });
  const b = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Bruno" });
  const compte = await creerCompte(`Cible ${unique()}`);
  const marque = `Resa${unique()}`;
  await db.contact.createMany({
    data: Array.from({ length: n }, (_, rang) => ({
      prenom: "P",
      nom: `${marque}-${rang}`,
      mobile: `07${String(20_000_000 + numero * 10 + rang).slice(-8)}`,
      compteId: compte.id,
      entite: "mistral",
    })),
  });
  const contacts = await db.contact.findMany({ where: { nom: { startsWith: marque } }, orderBy: { nom: "asc" }, select: { id: true, nom: true } });
  await db.contactSociete.createMany({ data: contacts.map((c) => ({ contactId: c.id, societeCode: "mistral" })) });
  const liste = await db.liste.create({ data: { nom: `Liste ${unique()}`, creeParId: a.id } });
  await db.contactDansListe.createMany({ data: contacts.map((c) => ({ listeId: liste.id, contactId: c.id })) });
  return { a, b, liste, contacts };
}

/** Un vrai échange (un appel décroché) : il réserve le contact à son auteur pour 90 jours. */
async function travaille(contactId: string, auteurId: string) {
  await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: "Appel", dateActivite: new Date(Date.now() - 3_600_000), contactId, auteurId },
  });
}

async function envoyer(listeId: string, qui: { id: string; code: string }, lire: LecteurFlunter) {
  return attendreReussite(await envoyerListeAFlunter(listeId, contexteDUn(qui), { lire, pause: 0 }));
}

const membre = (listeId: string, utilisateurId: string, contactId: string) =>
  db.membreCampagneFlunter.findFirst({ where: { contactId, campagne: { listeId, utilisateurId } }, select: { retireLe: true } });

describe("A — l'envoi écarte un contact réservé par un collègue", () => {
  it("réservé par un collègue : écarté et nommé ; réservé par soi : il part ; un renvoi ne double rien", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(3);
    const [parBruno, parAlice, libre] = contacts;
    await travaille(parBruno.id, b.id);
    await travaille(parAlice.id, a.id);
    const flunter = fauxFlunter([a, b]);

    const bilan = await envoyer(liste.id, a, flunter.lire);
    expect(bilan.ajoutes).toBe(2);
    expect(bilan.ecartes).toEqual([{ repere: expect.stringContaining(parBruno.nom), motif: expect.stringMatching(/^Réservé par Bruno .* jusqu'au \d{2}\/\d{2}\.$/) }]);
    expect(await membre(liste.id, a.id, parBruno.id)).toBeNull();
    expect((await membre(liste.id, a.id, parAlice.id))?.retireLe).toBeNull();
    expect((await membre(liste.id, a.id, libre.id))?.retireLe).toBeNull();

    // Renvoi : rien de nouveau chez Flunter, le réservé toujours nommé.
    const ajoutsAvant = flunter.ajouts().length;
    const renvoi = await envoyer(liste.id, a, flunter.lire);
    expect(renvoi.ajoutes).toBe(0);
    expect(renvoi.dejaPresents).toBe(2);
    expect(renvoi.ecartes).toHaveLength(1);
    expect(flunter.ajouts().length).toBe(ajoutsAvant);
  });

  it("un contact déjà dans ma campagne, réservé ensuite par un collègue, en sort à mon renvoi", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(2);
    const flunter = fauxFlunter([a, b]);
    await envoyer(liste.id, a, flunter.lire);
    await travaille(contacts[0].id, b.id);

    await envoyer(liste.id, a, flunter.lire);
    expect((await membre(liste.id, a.id, contacts[0].id))?.retireLe).not.toBeNull();
    expect((await membre(liste.id, a.id, contacts[1].id))?.retireLe).toBeNull();
  });
});

describe("B — la synchro vivante, par campagne", () => {
  it("travaillé après l'envoi : il sort de la campagne de l'autre, reste dans celle du réserveur ; rejouer ne refait rien", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(2);
    const flunter = fauxFlunter([a, b]);
    await envoyer(liste.id, a, flunter.lire);
    await envoyer(liste.id, b, flunter.lire);
    const [cible, autre] = contacts;
    expect((await membre(liste.id, a.id, cible.id))?.retireLe).toBeNull();
    expect((await membre(liste.id, b.id, cible.id))?.retireLe).toBeNull();

    // Bruno appelle la cible APRÈS les deux envois.
    await travaille(cible.id, b.id);
    const campagneAlice = await db.campagneFlunter.findFirstOrThrow({ where: { listeId: liste.id, utilisateurId: a.id } });
    const campagneBruno = await db.campagneFlunter.findFirstOrThrow({ where: { listeId: liste.id, utilisateurId: b.id } });
    const avant = flunter.requetes.length;

    expect(await retirerLesReservesDesCampagnes({ lire: flunter.lire, pause: 0 })).toBeGreaterThanOrEqual(1);
    const nouvelles = flunter.requetes.slice(avant);
    // Un retrait PAR CAMPAGNE (celle d'Alice), jamais dans celle de Bruno, et
    // jamais un « ne pas appeler » global (un PUT sur le contact).
    expect(nouvelles.some((r) => r.methode === "DELETE" && r.chemin.includes(`/campaigns/${campagneAlice.campagneUuid}/`))).toBe(true);
    expect(nouvelles.some((r) => r.chemin.includes(`/campaigns/${campagneBruno.campagneUuid}/`))).toBe(false);
    expect(nouvelles.some((r) => r.methode === "PUT")).toBe(false);
    expect((await membre(liste.id, a.id, cible.id))?.retireLe).not.toBeNull();
    expect((await membre(liste.id, b.id, cible.id))?.retireLe).toBeNull();
    expect((await membre(liste.id, a.id, autre.id))?.retireLe).toBeNull();

    // Idempotent : un second passage ne retire plus rien de cette liste.
    const apres = flunter.retraits().length;
    await retirerLesReservesDesCampagnes({ lire: flunter.lire, pause: 0 });
    expect(flunter.retraits().slice(apres).some((r) => r.chemin.includes(`/campaigns/${campagneAlice.campagneUuid}/`))).toBe(false);
  });
});
