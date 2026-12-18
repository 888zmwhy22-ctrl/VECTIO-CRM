/**
 * =============================================================================
 *  Lot « Listes par BM » (décisions de Louis du 16/12/2026)
 * =============================================================================
 *  Un BM par liste ; une seule liste ACTIVE par contact ; un compte chez un
 *  seul BM ; « Terminer / Rouvrir » ; changer le BM d'une liste ; répartir
 *  entre BM, puis compléter le mois suivant ; les chevauchements d'avant lus,
 *  jamais corrigés. Partout, production comprise, depuis le 18/12/2026.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as listes from "@/lib/services/listes";
import * as parBm from "@/lib/services/listes-par-bm";
import * as repartition from "@/lib/services/repartition";
import * as reattribution from "@/lib/services/reattribution-comptes";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur, enProduction, unique } from "../outils";

let numero = 600_000;
const telephone = () => `06 ${String((numero += 1)).padStart(8, "0").replace(/(\d{2})(?=\d)/g, "$1 ")}`;

async function trio() {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Fanny" });
  const aline = await creerUtilisateur("MANAGER", { prenom: "Aline" });
  const basile = await creerUtilisateur("MANAGER", { prenom: "Basile" });
  return { fondateur, aline, basile, f: contexteDUn(fondateur) };
}

const listeDe = (bm: { id: string }, nom = `Liste ${unique()}`) => db.liste.create({ data: { nom, creeParId: bm.id, proprietaireId: bm.id } });
const prospect = (compteId: string | null, surcharge: Parameters<typeof creerContact>[0] = {}) =>
  creerContact({ compteId, telephone: telephone(), nom: `P${unique()}`, ...surcharge });
const mettre = (contactId: string, listeId: string, contexte: ReturnType<typeof contexteDUn>) =>
  listes.basculerContactDansListe({ contactId, listeId, present: true }, contexte);
const membres = async (listeId: string) =>
  (await db.contactDansListe.findMany({ where: { listeId }, select: { contactId: true } })).map((m) => m.contactId).sort();

describe("une seule liste active par contact, un compte chez un seul BM", () => {
  it("un contact déjà dans la liste d'un autre BM est refusé, et le message dit pourquoi", async () => {
    const { aline, basile, f } = await trio();
    const [la, lb] = [await listeDe(aline, "Q1 Aline"), await listeDe(basile)];
    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    attendreReussite(await mettre(c.id, la.id, f));
    const refus = await mettre(c.id, lb.id, f);
    expect(refus.succes).toBe(false);
    expect(!refus.succes && refus.message).toMatch(/^Déjà dans la liste « Q1 Aline » de Aline Martin/);
    expect(!refus.succes && refus.message).toMatch(/une seule société le prospecte/);
    expect(await membres(lb.id)).toEqual([]);
  });

  it("compte attribué à A : ses contacts ne vont que dans des listes de A", async () => {
    const { aline, basile, f } = await trio();
    const compte = await creerCompte(`Attribué ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: aline.id } });
    const c = await prospect(compte.id);
    const refus = await mettre(c.id, (await listeDe(basile)).id, f);
    expect(!refus.succes && refus.message).toMatch(/est attribué à Aline Martin/);
    attendreReussite(await mettre(c.id, (await listeDe(aline)).id, f));
  });

  it("compte non attribué : tous ses contacts vont chez le BM qui en a déjà un en liste", async () => {
    const { aline, basile, f } = await trio();
    const compte = await creerCompte(`Libre ${unique()}`);
    const [c1, c2] = [await prospect(compte.id), await prospect(compte.id)];
    attendreReussite(await mettre(c1.id, (await listeDe(aline)).id, f));
    const refus = await mettre(c2.id, (await listeDe(basile)).id, f);
    expect(!refus.succes && refus.message).toMatch(/Un autre contact du compte .* tous les contacts d'un compte vont chez le même BM/);
    attendreReussite(await mettre(c2.id, (await listeDe(aline)).id, f));
  });

  it("« Déplacer » : la liste qu'on quitte ne compte pas", async () => {
    const { aline, f } = await trio();
    const [l1, l2] = [await listeDe(aline), await listeDe(aline)];
    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    attendreReussite(await mettre(c.id, l1.id, f));
    const bilan = attendreReussite(await listes.sortirContactsDeListe({ depuisListeId: l1.id, versListeId: l2.id, contactIds: [c.id] }, f));
    expect(bilan.traites).toBe(1);
    expect(await membres(l2.id)).toEqual([c.id]);
  });

  it("« Déjà rencontré » et une liste terminée ne sont pas actives ; rouvrir sort et nomme le contact devenu double", async () => {
    const { aline, basile, f } = await trio();
    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    const rencontre = await db.liste.create({ data: { nom: "Déjà rencontré", role: "DEJA_RENCONTRE", creeParId: aline.id, proprietaireId: aline.id } });
    await db.contactDansListe.create({ data: { contactId: c.id, listeId: rencontre.id } });
    const la = await listeDe(aline);
    attendreReussite(await mettre(c.id, la.id, f));

    attendreReussite(await parBm.terminerListe(la.id, f));
    const lb = await listeDe(basile);
    attendreReussite(await mettre(c.id, lb.id, f));
    const rouvrir = attendreReussite(await parBm.rouvrirListe(la.id, f));
    expect(rouvrir.ecartes.map((e) => e.contactId)).toEqual([c.id]);
    expect(rouvrir.ecartes[0].raison).toMatch(/^Déjà dans la liste/);
    // La liste est rouverte, le contact en est sorti, il reste dans celle de Basile.
    expect((await db.liste.findUniqueOrThrow({ where: { id: la.id } })).termineeLe).toBeNull();
    expect(await membres(la.id)).toEqual([]);
    expect(await membres(lb.id)).toEqual([c.id]);
    expect(await db.journalModification.count({ where: { objet: "LISTE", objetId: la.id, champ: "termineeLe" } })).toBe(2);
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: c.id, champ: "listes" } })).toBeGreaterThan(0);
  });

  it("encore dans la campagne Flunter d'une liste terminée : pas redistribuable tant qu'il n'en est pas sorti", async () => {
    const { aline, basile, f } = await trio();
    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    const la = await listeDe(aline);
    attendreReussite(await mettre(c.id, la.id, f));
    const campagne = await db.campagneFlunter.create({ data: { listeId: la.id, utilisateurId: aline.id, campagneUuid: unique() } });
    await db.membreCampagneFlunter.create({ data: { campagneId: campagne.id, contactId: c.id } });
    attendreReussite(await parBm.terminerListe(la.id, f));
    const refus = await mettre(c.id, (await listeDe(basile)).id, f);
    expect(!refus.succes && refus.message).toMatch(/Encore dans la campagne Flunter de la liste/);
    await db.membreCampagneFlunter.updateMany({ where: { contactId: c.id }, data: { retireLe: new Date() } });
    attendreReussite(await mettre(c.id, (await listeDe(basile)).id, f));
  });

  // 18/12/2026 : l'interrupteur `LISTES_PAR_BM` est retiré — la règle vaut
  // AUSSI en production (avant : « éteint, le double passe comme avant »).
  it("en production aussi : le double est refusé, et une liste se termine", async () => {
    const { aline, basile, f } = await trio();
    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    attendreReussite(await mettre(c.id, (await listeDe(aline)).id, f));
    await enProduction(async () => {
      expect((await mettre(c.id, (await listeDe(basile)).id, f)).succes).toBe(false);
      attendreReussite(await parBm.terminerListe((await listeDe(aline)).id, f));
    });
  });
});

describe("le BM d'une liste", () => {
  it("se change d'un clic, avec l'aperçu des comptes attribués ailleurs, et se journalise", async () => {
    const { aline, basile, f } = await trio();
    const la = await listeDe(aline);
    const compte = await creerCompte(`Attribué ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: aline.id } });
    const c = await prospect(compte.id);
    attendreReussite(await mettre(c.id, la.id, f));

    const apercu = attendreReussite(await parBm.apercuChangementDeBm(la.id, basile.id, f));
    expect(apercu.comptesAttribuesAilleurs.map((x) => x.contactId)).toEqual([c.id]);
    expect(apercu.comptesAttribuesAilleurs[0].porteur).toBe("Aline Martin");
    attendreReussite(await parBm.changerBmDeLaListe(la.id, basile.id, f));
    expect((await db.liste.findUniqueOrThrow({ where: { id: la.id } })).proprietaireId).toBe(basile.id);
    expect(await db.journalModification.count({ where: { objet: "LISTE", objetId: la.id, champ: "proprietaireId" } })).toBe(1);
  });

  it("réservé aux Founders, et jamais en « voir comme »", async () => {
    const { fondateur, aline, basile } = await trio();
    const la = await listeDe(aline);
    expect((await parBm.changerBmDeLaListe(la.id, basile.id, contexteDUn(aline))).succes).toBe(false);
    const vu = contexteDUn(fondateur, { observateur: { utilisateurId: aline.id, prenom: "A", nom: "M", depuisLe: new Date() } });
    expect((await parBm.changerBmDeLaListe(la.id, basile.id, vu)).succes).toBe(false);
    expect((await db.liste.findUniqueOrThrow({ where: { id: la.id } })).proprietaireId).toBe(aline.id);
  });
});

describe("répartir entre BM, puis compléter le mois suivant", () => {
  it("« À contacter » + « Ne répond pas » entre deux BM : aucun double, comptes attribués respectés, même compte même BM, opposés écartés", async () => {
    const { aline, basile, f } = await trio();
    const marque = `Rep${unique()}`;
    const gros = await creerCompte(`${marque} Gros`);
    const attribue = await creerCompte(`${marque} Attribué`);
    await db.compte.update({ where: { id: attribue.id }, data: { proprietaireId: basile.id } });
    const petit = await creerCompte(`${marque} Petit`);
    const g = [await prospect(gros.id, { nom: `${marque} G1` }), await prospect(gros.id, { nom: `${marque} G2`, statut: "NRP" }), await prospect(gros.id, { nom: `${marque} G3` })];
    const a = await prospect(attribue.id, { nom: `${marque} A1` });
    const p = await prospect(petit.id, { nom: `${marque} P1` });
    const oppose = await prospect(petit.id, { nom: `${marque} Opposé`, optOut: true });
    const horsStatut = await prospect(petit.id, { nom: `${marque} Hors`, statut: "PAS_INTERESSE" });
    const entree = {
      nom: `Prospection ${marque}`,
      requete: `societe=mistral&q=${marque}&statut=A_CONTACTER&statut=NRP`,
      bmIds: [aline.id, basile.id],
      mode: "EGAL",
    };

    const apercu = attendreReussite(await repartition.apercuRepartition(entree, f));
    const ou = (id: string) => apercu.parBm.find((x) => x.contacts.some((c) => c.contactId === id))?.bm.id;
    expect(new Set(g.map((c) => ou(c.id))).size).toBe(1);
    expect(ou(a.id)).toBe(basile.id);
    expect(ou(horsStatut.id)).toBeUndefined();
    expect(apercu.ecartes.find((e) => e.contactId === oppose.id)?.raison).toMatch(/opposé/);
    expect(await db.liste.count({ where: { repartition: entree.nom } })).toBe(0);

    const bilan = attendreReussite(await repartition.executerRepartition(entree, f));
    expect(bilan.listes.map((l) => l.nom).sort()).toEqual([`Prospection ${marque} – Aline Martin`, `Prospection ${marque} – Basile Martin`].sort());
    const tous = (await Promise.all(bilan.listes.map((l) => membres(l.listeId)))).flat();
    expect(tous.length).toBe(new Set(tous).size);
    expect(tous.sort()).toEqual([...g.map((c) => c.id), a.id, p.id].sort());
    // Le porteur des comptes n'a pas bougé.
    expect((await db.compte.findUniqueOrThrow({ where: { id: gros.id } })).proprietaireId).toBeNull();

    // Le mois suivant : de nouveaux leads ; les listes sont COMPLÉTÉES, seuls les nouveaux entrent.
    const nouveau = await prospect((await creerCompte(`${marque} Nouveau`)).id, { nom: `${marque} N1` });
    const g4 = await prospect(gros.id, { nom: `${marque} G4` });
    const suite = attendreReussite(await repartition.executerRepartition(entree, f));
    expect(suite.listes.every((l) => !l.creee)).toBe(true);
    expect(suite.parBm.flatMap((x) => x.contacts.map((c) => c.contactId)).sort()).toEqual([nouveau.id, g4.id].sort());
    expect(suite.dejaPresents).toBe(5);
    // G4 rejoint le BM de son compte.
    const listeDuGros = bilan.listes.find((l) => l.bmId === ou(g[0].id))?.listeId as string;
    expect(await membres(listeDuGros)).toContain(g4.id);
    expect(await db.liste.count({ where: { repartition: entree.nom } })).toBe(2);
  });

  it("réservé aux Founders ; et les chevauchements d'avant sont lus, jamais corrigés", async () => {
    const { aline, basile, f } = await trio();
    expect((await repartition.apercuRepartition({ nom: "X", requete: "", bmIds: [aline.id] }, contexteDUn(aline))).succes).toBe(false);

    const c = await prospect((await creerCompte(`Libre ${unique()}`)).id);
    const [la, lb] = [await listeDe(aline), await listeDe(basile)];
    // Un chevauchement d'AVANT la règle, écrit à la main.
    await db.contactDansListe.createMany({ data: [{ contactId: c.id, listeId: la.id }, { contactId: c.id, listeId: lb.id }] });
    const lus = attendreReussite(await parBm.lireChevauchements(f, 10_000));
    const ligne = lus.lignes.find((l) => l.contactId === c.id);
    expect(ligne?.listes.map((l) => l.id).sort()).toEqual([la.id, lb.id].sort());
    expect(await membres(la.id)).toEqual([c.id]);
    expect((await parBm.lireChevauchements(contexteDUn(aline))).succes).toBe(false);
  });
});

describe("une répartition ne rouvre jamais une liste terminée", () => {
  it("la liste terminée du BM reste terminée ; une NOUVELLE liste naît pour lui", async () => {
    const { aline, f } = await trio();
    const marque = `Neuve${unique()}`;
    const compte = await creerCompte(`${marque} Un`);
    await prospect(compte.id, { nom: `${marque} A` });
    const entree = { nom: `Rep ${marque}`, requete: `societe=mistral&q=${marque}`, statuts: ["A_CONTACTER"], bmIds: [aline.id] };
    const premiere = attendreReussite(await repartition.executerRepartition(entree, f));
    const ancienne = premiere.listes[0].listeId;
    attendreReussite(await parBm.terminerListe(ancienne, f));

    await prospect((await creerCompte(`${marque} Deux`)).id, { nom: `${marque} B` });
    const seconde = attendreReussite(await repartition.executerRepartition(entree, f));
    expect(seconde.listes[0].creee).toBe(true);
    expect(seconde.listes[0].listeId).not.toBe(ancienne);
    expect(seconde.listes[0].nom).toBe(`Rep ${marque} – Aline Martin (2)`);
    expect((await db.liste.findUniqueOrThrow({ where: { id: ancienne } })).termineeLe).not.toBeNull();
    // Les contacts de la liste terminée sont libres : ils entrent dans la nouvelle.
    expect((await membres(seconde.listes[0].listeId)).length).toBe(2);
    // Rouvrir l'ancienne à la main : refusé, la répartition a déjà une liste active pour Aline.
    const rouvrir = await parBm.rouvrirListe(ancienne, f);
    expect(!rouvrir.succes && rouvrir.message).toMatch(/a déjà une liste active pour ce BM/);
  });
});

describe("terminer plusieurs listes", () => {
  it("l'aperçu compte les contacts libérés sans rien écrire ; la confirmation termine et journalise", async () => {
    const { aline, basile, f } = await trio();
    const [l1, l2, l3] = [await listeDe(aline), await listeDe(aline), await listeDe(basile)];
    const [c1, c2, c3] = [
      await prospect((await creerCompte(`Libre ${unique()}`)).id),
      await prospect((await creerCompte(`Libre ${unique()}`)).id),
      await prospect((await creerCompte(`Libre ${unique()}`)).id),
    ];
    await db.contactDansListe.createMany({
      data: [
        { contactId: c1.id, listeId: l1.id },
        { contactId: c2.id, listeId: l2.id },
        // c3 : dans l1 ET dans l3 (chevauchement d'avant) — pas libéré si l3 reste active.
        { contactId: c3.id, listeId: l1.id },
        { contactId: c3.id, listeId: l3.id },
      ],
    });
    const apercu = attendreReussite(await parBm.terminerListesEnMasse([l1.id, l2.id], f, { ecrire: false }));
    expect(apercu.liberes).toBe(2);
    expect(apercu.listes.map((l) => l.contacts).sort()).toEqual([1, 2]);
    expect((await db.liste.findUniqueOrThrow({ where: { id: l1.id } })).termineeLe).toBeNull();

    const fait = attendreReussite(await parBm.terminerListesEnMasse([l1.id, l2.id, l1.id], f, { ecrire: true }));
    expect(fait.ecrit).toBe(true);
    expect(await db.liste.count({ where: { id: { in: [l1.id, l2.id] }, termineeLe: { not: null } } })).toBe(2);
    expect(await db.journalModification.count({ where: { objet: "LISTE", objetId: { in: [l1.id, l2.id] }, champ: "termineeLe" } })).toBe(2);
    // Refaire : déjà terminées, nommées et ignorées.
    const encore = attendreReussite(await parBm.terminerListesEnMasse([l1.id], f, { ecrire: true }));
    expect(encore.ignorees.map((l) => l.raison)).toEqual(["déjà terminée"]);
    // Réservé aux Founders.
    expect((await parBm.terminerListesEnMasse([l3.id], contexteDUn(aline), { ecrire: true })).succes).toBe(false);
  });
});

describe("porteurs des comptes et réattribution en masse", () => {
  it("compte par porteur ; réattribue les prospects entre BM, jamais les clients, journalisé ; Founders seulement", async () => {
    const { fondateur, aline, basile, f } = await trio();
    // Les deux BM rattachés à MISTRAL, comme les comptes.
    for (const bm of [aline, basile]) {
      await db.utilisateurSociete.upsert({
        where: { utilisateurId_societeCode: { utilisateurId: bm.id, societeCode: "mistral" } },
        create: { utilisateurId: bm.id, societeCode: "mistral" },
        update: {},
      });
    }
    const marque = `Porte${unique()}`;
    const comptes = [];
    for (let i = 0; i < 4; i++) {
      const compte = await db.compte.create({ data: { nom: `${marque} ${i}`, entite: "mistral", proprietaireId: fondateur.id } });
      await prospect(compte.id, { nom: `${marque} c${i}`, proprietaireId: fondateur.id });
      comptes.push(compte);
    }
    const client = await db.compte.create({ data: { nom: `${marque} Client`, entite: "mistral", proprietaireId: fondateur.id, dejaClientAvantCrm: true } });

    const porteurs = attendreReussite(await reattribution.lirePorteursDesComptes("mistral", f));
    const ligne = porteurs.lignes.find((l) => l.porteurId === fondateur.id);
    expect(ligne?.comptes).toBeGreaterThanOrEqual(5);
    expect(ligne?.clients).toBeGreaterThanOrEqual(1);

    const entree = { requete: `q=${marque}`, societe: "mistral", depuis: fondateur.id, bmIds: [aline.id, basile.id] };
    const apercu = attendreReussite(await reattribution.apercuReattribution(entree, f));
    expect(apercu.parBm.map((p) => p.comptes.length)).toEqual([2, 2]);
    expect(apercu.clients.map((c) => c.compteId)).toEqual([client.id]);
    expect((await db.compte.findUniqueOrThrow({ where: { id: comptes[0].id } })).proprietaireId).toBe(fondateur.id);

    const bilan = attendreReussite(await reattribution.executerReattribution(entree, f));
    expect(bilan.refus).toEqual([]);
    const apres = await db.compte.findMany({ where: { id: { in: comptes.map((c) => c.id) } }, select: { proprietaireId: true } });
    expect(apres.filter((c) => c.proprietaireId === aline.id).length).toBe(2);
    expect(apres.filter((c) => c.proprietaireId === basile.id).length).toBe(2);
    expect((await db.compte.findUniqueOrThrow({ where: { id: client.id } })).proprietaireId).toBe(fondateur.id);
    expect(await db.journalModification.count({ where: { objet: "COMPTE", objetId: { in: comptes.map((c) => c.id) }, champ: "proprietaireId" } })).toBe(4);
    // Les contacts ont suivi.
    expect(await db.contact.count({ where: { compteId: { in: comptes.map((c) => c.id) }, proprietaireId: fondateur.id } })).toBe(0);

    expect((await reattribution.apercuReattribution(entree, contexteDUn(aline))).succes).toBe(false);
    expect((await reattribution.lirePorteursDesComptes("mistral", contexteDUn(aline))).succes).toBe(false);
  });
});
