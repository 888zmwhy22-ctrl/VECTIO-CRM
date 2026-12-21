/**
 * =============================================================================
 *  Le CRM ne retire plus un contact d'une campagne Flunter pour une
 *  réservation (décision de Louis du 18/12/2026, qui remplace celle du
 *  14/12/2026 : c'est elle qui a vidé une campagne de 457 contacts)
 * =============================================================================
 *  A. L'envoi d'une liste la fait partir EN ENTIER, réservés par un collègue
 *     compris ; seuls l'opposé (et le numéro non français) sont écartés, nommés.
 *  B. La relecture (le rattrapage des opposés) ne retire PAS un contact
 *     réservé après l'envoi ; un opposé, lui, reçoit « ne pas appeler » et
 *     quitte la campagne (règle 4).
 *  C. Un contact réellement SORTI de la liste quitte toujours la campagne.
 * =============================================================================
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { envoyerListeAFlunter, signalerOppositionsAFlunter } from "@/lib/services/flunter-envoi";
import { retirerLesSortisDesCampagnes } from "@/lib/services/flunter-sorties";
import { attendreReussite, contexteDUn, creerCompte, creerUtilisateur } from "../outils";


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

describe("A — l'envoi part en entier, réservés par un collègue compris", () => {
  it("réservé par un collègue : il PART ; seul l'opposé est écarté et nommé ; un renvoi ne double rien", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(4);
    const [parBruno, parAlice, libre, oppose] = contacts;
    await travaille(parBruno.id, b.id);
    await travaille(parAlice.id, a.id);
    await db.contact.update({ where: { id: oppose.id }, data: { optOut: true } });
    const flunter = fauxFlunter([a, b]);

    const bilan = await envoyer(liste.id, a, flunter.lire);
    expect(bilan.ajoutes).toBe(3);
    expect(bilan.ecartes).toEqual([{ repere: expect.stringContaining(oppose.nom), motif: expect.stringMatching(/opposé/i), code: "OPPOSE" }]);
    for (const contact of [parBruno, parAlice, libre]) expect((await membre(liste.id, a.id, contact.id))?.retireLe).toBeNull();
    expect(await membre(liste.id, a.id, oppose.id)).toBeNull();

    // Renvoi : rien de nouveau chez Flunter, rien de retiré.
    const ajoutsAvant = flunter.ajouts().length;
    const renvoi = await envoyer(liste.id, a, flunter.lire);
    expect(renvoi.ajoutes).toBe(0);
    expect(renvoi.dejaPresents).toBe(3);
    expect(renvoi.retires).toBe(0);
    expect(flunter.ajouts().length).toBe(ajoutsAvant);
  });

  it("un contact déjà dans ma campagne, réservé ensuite par un collègue, y RESTE à mon renvoi", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(2);
    const flunter = fauxFlunter([a, b]);
    await envoyer(liste.id, a, flunter.lire);
    await travaille(contacts[0].id, b.id);

    const renvoi = await envoyer(liste.id, a, flunter.lire);
    expect(renvoi.retires).toBe(0);
    expect(flunter.retraits()).toHaveLength(0);
    for (const contact of contacts) expect((await membre(liste.id, a.id, contact.id))?.retireLe).toBeNull();
  });
});

describe("B — la relecture ne retire plus un réservé, mais toujours un opposé", () => {
  it("travaillé après l'envoi par un collègue : il reste ; devenu opposé : « ne pas appeler » et retiré", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(2);
    const flunter = fauxFlunter([a, b]);
    await envoyer(liste.id, a, flunter.lire);
    const [reserve, oppose] = contacts;
    const campagne = await db.campagneFlunter.findFirstOrThrow({ where: { listeId: liste.id, utilisateurId: a.id } });

    // Bruno appelle l'un APRÈS l'envoi ; l'autre s'oppose au démarchage.
    await travaille(reserve.id, b.id);
    await db.contact.update({ where: { id: oppose.id }, data: { optOut: true } });
    const avant = flunter.requetes.length;

    expect(await signalerOppositionsAFlunter({ lire: flunter.lire, pause: 0 })).toBeGreaterThanOrEqual(1);
    const nouvelles = flunter.requetes.slice(avant);
    const uuidOppose = (await db.contactFlunter.findUniqueOrThrow({ where: { contactId: oppose.id } })).flunterUuid;
    const uuidReserve = (await db.contactFlunter.findUniqueOrThrow({ where: { contactId: reserve.id } })).flunterUuid;
    // L'opposé : « ne pas appeler » (PUT) et retiré de la campagne.
    expect(nouvelles.some((r) => r.methode === "PUT" && r.chemin.endsWith(`/contacts/${uuidOppose}`))).toBe(true);
    expect(nouvelles.some((r) => r.methode === "DELETE" && r.chemin.includes(`/campaigns/${campagne.campagneUuid}/contacts/${uuidOppose}`))).toBe(true);
    expect((await membre(liste.id, a.id, oppose.id))?.retireLe).not.toBeNull();
    // Le réservé : aucune requête ne le touche, il reste dans la campagne.
    expect(nouvelles.some((r) => r.chemin.includes(uuidReserve))).toBe(false);
    expect((await membre(liste.id, a.id, reserve.id))?.retireLe).toBeNull();
  });
});

describe("C — un contact sorti de la liste quitte toujours la campagne", () => {
  it("retiré de la liste : retiré de la campagne ; les autres restent", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const { a, b, liste, contacts } = await deuxPersonnesEtUneListe(2);
    const flunter = fauxFlunter([a, b]);
    await envoyer(liste.id, a, flunter.lire);
    const [sorti, reste] = contacts;
    await db.contactDansListe.delete({ where: { contactId_listeId: { contactId: sorti.id, listeId: liste.id } } });

    expect((await retirerLesSortisDesCampagnes({ listeId: liste.id, lire: flunter.lire, pause: 0 })).retires).toBe(1);
    expect((await membre(liste.id, a.id, sorti.id))?.retireLe).not.toBeNull();
    expect((await membre(liste.id, a.id, reste.id))?.retireLe).toBeNull();
  });
});
