/**
 * =============================================================================
 *  Compétences : bilans annuels, entretiens de parcours, formations (Q3b)
 * =============================================================================
 *  Ce qui compte ici, et que le conseil RH relira : les échéances R2 à R11,
 *  la double validation d'un bilan (et ce qui l'annule), et la visibilité —
 *  la personne, sa ligne hiérarchique, les RH ; JAMAIS un pair.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { bilanAttendu, DELAIS_ENTRETIEN_PAR_DEFAUT, prochainEntretien } from "@/lib/entretiens-parcours";
import * as rh from "@/lib/services/competences";
import { lireDocument } from "@/lib/services/documents";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-10T10:00:00");
const delais = DELAIS_ENTRETIEN_PAR_DEFAUT;

/** Un directeur, son responsable, deux collaborateurs (pairs) sous ce dernier. */
async function equipe() {
  const directeur = await creerUtilisateur("DIRECTEUR");
  const responsable = await creerUtilisateur("RESPONSABLE", { responsableId: directeur.id });
  const alice = await creerUtilisateur("MANAGER", { responsableId: responsable.id, prenom: "Alice" });
  const bruno = await creerUtilisateur("MANAGER", { responsableId: responsable.id, prenom: "Bruno" });
  await db.utilisateur.update({ where: { id: alice.id }, data: { entreeLe: new Date("2022-03-01T00:00:00") } });
  return { directeur, responsable, alice, bruno };
}

const ALICE = (id: string) => ({ genre: "UTILISATEUR" as const, id });

describe("les échéances, sans base (R2 à R11)", () => {
  it("sans date d'entrée, aucun calcul (R2)", () => {
    expect(prochainEntretien(null, [], [], delais, MAINTENANT)).toEqual({ manque: "DATE_ENTREE" });
  });

  it("premier entretien un an après l'entrée, puis quatre ans après le dernier tenu (R3, R4, R6)", () => {
    const premier = prochainEntretien(new Date("2026-05-01T00:00:00"), [], [], delais, MAINTENANT);
    expect(premier).toMatchObject({ type: "PARCOURS", dueLe: new Date("2027-05-01T00:00:00"), enRetard: false, alerte: false });

    const apresReprise = prochainEntretien(
      new Date("2023-01-06T00:00:00"),
      [{ type: "PARCOURS", tenuLe: new Date("2021-01-10") }, { type: "REPRISE", tenuLe: new Date("2024-03-01T00:00:00") }],
      [],
      delais,
      MAINTENANT,
    );
    expect(apresReprise).toMatchObject({ type: "PARCOURS", dueLe: new Date("2028-03-01T00:00:00") });
  });

  it("l'état des lieux tombe à huit ans et l'emporte s'il est dû avant ; sans formation, il le signale (R5, R11)", () => {
    const echeance = prochainEntretien(
      new Date("2019-02-01T00:00:00"),
      [{ type: "PARCOURS", tenuLe: new Date("2024-01-15T00:00:00") }],
      [{ debutLe: new Date("2023-05-01"), obligatoire: true }],
      delais,
      MAINTENANT,
    );
    // Dû le 1er février 2027 : à moins de trois mois, l'alerte est ouverte.
    expect(echeance).toMatchObject({ type: "ETAT_DES_LIEUX", dueLe: new Date("2027-02-01T00:00:00"), alerte: true, sansFormation: true });

    const formee = prochainEntretien(
      new Date("2019-02-01T00:00:00"),
      [{ type: "PARCOURS", tenuLe: new Date("2024-01-15T00:00:00") }],
      [{ debutLe: new Date("2023-05-01"), obligatoire: false }],
      delais,
      new Date("2026-12-01T10:00:00"),
    );
    expect(formee).toMatchObject({ type: "ETAT_DES_LIEUX", sansFormation: false });
  });

  it("l'alerte s'ouvre trois mois avant l'échéance (R9), et les délais sont des réglages", () => {
    const dans2Mois = prochainEntretien(new Date("2026-02-01T00:00:00"), [], [], delais, MAINTENANT);
    expect(dans2Mois).toMatchObject({ alerte: true, enRetard: false });
    const ancienRegime = prochainEntretien(
      new Date("2020-01-06T00:00:00"),
      [{ type: "PARCOURS", tenuLe: new Date("2024-06-01T00:00:00") }],
      [],
      { ...delais, periodiciteEntretienMois: 24 },
      MAINTENANT,
    );
    expect(ancienRegime).toMatchObject({ dueLe: new Date("2026-06-01T00:00:00"), enRetard: true });
  });

  it("la campagne de bilans : décembre et janvier, en retard ensuite ; pas pour qui est entré après octobre", () => {
    expect(bilanAttendu(new Date("2024-01-01"), [], MAINTENANT)).toMatchObject({ annee: 2026, enRetard: false });
    expect(bilanAttendu(new Date("2024-01-01"), [], new Date("2027-03-01T10:00:00"))).toMatchObject({ annee: 2026, enRetard: true });
    expect(bilanAttendu(new Date("2026-11-02"), [], MAINTENANT)).toBeNull();
    expect(bilanAttendu(new Date("2024-01-01"), [2026], MAINTENANT)).toBeNull();
    // Avant la première campagne tenue dans le CRM, rien n'est réclamé.
    expect(bilanAttendu(new Date("2024-01-01"), [], new Date("2026-11-19T10:00:00"))).toBeNull();
  });
});

describe("la visibilité : la personne, sa ligne, les RH — jamais un pair", () => {
  it("chacun voit le sien, la ligne voit sa descendance, un pair ne voit rien et chaque lecture est tracée", async () => {
    const { directeur, responsable, alice, bruno } = await equipe();
    attendreReussite(await rh.lireDossierRh(ALICE(alice.id), contexteDUn(alice), MAINTENANT));
    attendreReussite(await rh.lireDossierRh(ALICE(alice.id), contexteDUn(responsable), MAINTENANT));
    attendreReussite(await rh.lireDossierRh(ALICE(alice.id), contexteDUn(directeur), MAINTENANT));
    expect(attendreEchec(await rh.lireDossierRh(ALICE(alice.id), contexteDUn(bruno), MAINTENANT)).code).toBe("INTROUVABLE");

    // Une portée « groupe » ne suffit pas : un Founder hors de la ligne, sans
    // `RH_ENTRETIENS`, ne voit rien.
    const founder = await creerUtilisateur("FOUNDER");
    const sansRh = contexteDUn(founder);
    sansRh.habilitation = { ...sansRh.habilitation, permissions: new Set([...sansRh.habilitation.permissions].filter((p) => p !== "RH_ENTRETIENS")) };
    expect(attendreEchec(await rh.lireDossierRh(ALICE(alice.id), sansRh, MAINTENANT)).code).toBe("INTROUVABLE");

    // Deux lectures du même jour par le responsable : une seule trace.
    await rh.lireDossierRh(ALICE(alice.id), contexteDUn(responsable), MAINTENANT);
    expect(await db.journalModification.count({ where: { action: "CONSULTATION_BILAN", objetId: alice.id, auteurId: responsable.id } })).toBe(1);
    expect(await db.journalModification.count({ where: { action: "CONSULTATION_BILAN", objetId: alice.id, auteurId: alice.id } })).toBe(0);
  });
});

describe("le bilan annuel : rédaction, double validation, réouverture", () => {
  async function rubriques() {
    const modele = await rh.lireModeleEnVigueur(MAINTENANT);
    const de = (redacteur: string) => modele!.rubriques.filter((r) => r.redigeePar === redacteur);
    return { responsable: de("RESPONSABLE"), collaborateur: de("COLLABORATEUR") };
  }

  it("le responsable rédige et soumet, la personne écrit les siennes et valide, puis le responsable : figé", async () => {
    const { responsable, alice } = await equipe();
    const lui = contexteDUn(responsable);
    const elle = contexteDUn(alice);
    const { id } = attendreReussite(await rh.ouvrirBilan(ALICE(alice.id), { annee: 2026 }, lui, MAINTENANT));
    const { responsable: rubriquesR, collaborateur: rubriquesC } = await rubriques();

    expect(attendreEchec(await rh.soumettreBilan(id, lui, MAINTENANT)).message).toMatch(/remplissez/);
    // La personne n'écrit pas les rubriques du responsable, et lui pas les siennes.
    expect(attendreEchec(await rh.ecrireRubrique(id, { rubriqueId: rubriquesR[0].id, texte: "x" }, elle)).code).toBe("DROIT");
    expect(attendreEchec(await rh.ecrireRubrique(id, { rubriqueId: rubriquesC[0].id, texte: "x" }, lui)).code).toBe("DROIT");

    for (const rubrique of rubriquesR) {
      attendreReussite(await rh.ecrireRubrique(id, { rubriqueId: rubrique.id, texte: `Texte de ${rubrique.titre}` }, lui));
    }
    attendreReussite(await rh.soumettreBilan(id, lui, MAINTENANT));
    // Le responsable ne valide pas à la place de la personne.
    expect(attendreEchec(await rh.validerParLeCollaborateur(id, lui, MAINTENANT)).code).toBe("DROIT");
    attendreReussite(await rh.ecrireRubrique(id, { rubriqueId: rubriquesC[0].id, texte: "Je souhaite évoluer." }, elle));
    attendreReussite(await rh.validerParLeCollaborateur(id, elle, MAINTENANT));

    // Une écriture après la validation de la personne l'ANNULE.
    attendreReussite(await rh.ecrireRubrique(id, { rubriqueId: rubriquesR[0].id, texte: "Texte corrigé après coup." }, lui));
    let bilan = await db.bilanAnnuel.findUniqueOrThrow({ where: { id } });
    expect(bilan).toMatchObject({ statut: "SOUMIS", valideCollaborateurLe: null });
    attendreReussite(await rh.validerParLeCollaborateur(id, elle, MAINTENANT));
    // Elle ne se valide pas comme responsable.
    expect(attendreEchec(await rh.validerParLeResponsable(id, elle, MAINTENANT)).code).toBe("DROIT");
    attendreReussite(await rh.validerParLeResponsable(id, lui, MAINTENANT));
    expect(attendreEchec(await rh.ecrireRubrique(id, { rubriqueId: rubriquesR[0].id, texte: "Encore." }, lui)).message).toMatch(/rouvrez/);

    // Rouvrir efface les deux validations, avec un motif, au journal.
    attendreEchec(await rh.rouvrirBilan(id, { motif: "" }, lui, MAINTENANT));
    attendreReussite(await rh.rouvrirBilan(id, { motif: "Erreur sur les objectifs." }, lui, MAINTENANT));
    bilan = await db.bilanAnnuel.findUniqueOrThrow({ where: { id } });
    expect(bilan).toMatchObject({ statut: "BROUILLON", valideCollaborateurLe: null, valideResponsableLe: null, motifReouverture: "Erreur sur les objectifs." });
    expect(await db.journalModification.count({ where: { objet: "BILAN_ANNUEL", objetId: id, champ: "statut" } })).toBeGreaterThanOrEqual(5);
  });

  it("un pair ne rédige rien, et le mode « voir comme » n'écrit rien", async () => {
    const { responsable, alice, bruno } = await equipe();
    expect(attendreEchec(await rh.ouvrirBilan(ALICE(alice.id), { annee: 2026 }, contexteDUn(bruno), MAINTENANT)).code).toBe("INTROUVABLE");
    const observe = contexteDUn(responsable, { observateur: { traceId: "t", utilisateurId: "x", prenom: "X", nom: "Y" } as never });
    expect(attendreEchec(await rh.ouvrirBilan(ALICE(alice.id), { annee: 2026 }, observe, MAINTENANT)).code).toBe("DROIT");
  });
});

describe("le consultant salarié : manager, bilan signé, entretien", () => {
  async function consultantSalarie() {
    const { responsable, alice, bruno } = await equipe();
    const consultant = await creerCandidatEnBase({ proprietaireId: alice.id, statut: "CONSULTANT", typeContrat: "SALARIE" });
    await db.candidat.update({ where: { id: consultant.id }, data: { consultantDepuisLe: new Date("2025-01-06"), entreeLe: new Date("2025-01-06T00:00:00") } });
    return { responsable, alice, bruno, consultant, personne: { genre: "CANDIDAT" as const, id: consultant.id } };
  }

  it("sans manager, personne ne voit son dossier hors RH ; le manager fixé, sa ligne le voit et un pair non", async () => {
    const { responsable, alice, bruno, personne, consultant } = await consultantSalarie();
    attendreEchec(await rh.lireDossierRh(personne, contexteDUn(responsable), MAINTENANT));
    // Bruno n'est pas de la ligne, ni RH : il ne choisit pas le manager.
    attendreEchec(await rh.definirManager(consultant.id, { managerId: alice.id }, contexteDUn(bruno)));
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await rh.definirManager(consultant.id, { managerId: alice.id }, contexteDUn(fondateur)));
    attendreReussite(await rh.lireDossierRh(personne, contexteDUn(alice), MAINTENANT));
    attendreReussite(await rh.lireDossierRh(personne, contexteDUn(responsable), MAINTENANT));
    attendreEchec(await rh.lireDossierRh(personne, contexteDUn(bruno), MAINTENANT));
    expect(await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: consultant.id, champ: "managerId" } })).toBe(1);
  });

  it("son manager enregistre sa validation en déposant le bilan signé ; le document ne s'ouvre qu'à la ligne et aux RH", async () => {
    const { alice, bruno, personne, consultant } = await consultantSalarie();
    await db.candidat.update({ where: { id: consultant.id }, data: { managerId: alice.id } });
    const manager = contexteDUn(alice);
    const { id } = attendreReussite(await rh.ouvrirBilan(personne, { annee: 2026 }, manager, MAINTENANT));
    const modele = await rh.lireModeleEnVigueur(MAINTENANT);
    for (const rubrique of modele!.rubriques) {
      attendreReussite(await rh.ecrireRubrique(id, { rubriqueId: rubrique.id, texte: `Texte ${rubrique.ordre}` }, manager));
    }
    attendreReussite(await rh.soumettreBilan(id, manager, MAINTENANT));
    const pdf = { nom: "bilan-signe.pdf", tailleOctets: 9, contenu: new TextEncoder().encode("%PDF-1.7\n") };
    attendreReussite(await rh.validerPourLeConsultant(id, pdf, manager, MAINTENANT));
    const bilan = await db.bilanAnnuel.findUniqueOrThrow({ where: { id } });
    expect(bilan.statut).toBe("VALIDE_COLLABORATEUR");
    expect(bilan.documentSigneId).not.toBeNull();

    attendreReussite(await lireDocument(bilan.documentSigneId!, manager));
    // Bruno voit le consultant (il est son porteur… non : Alice) — en tout cas pas son bilan.
    expect(attendreEchec(await lireDocument(bilan.documentSigneId!, contexteDUn(bruno))).code).toBe("INTROUVABLE");
  });

  it("un entretien de parcours de consultant exige le compte rendu signé ; un collaborateur, sa date de remise", async () => {
    const { alice, personne, consultant, responsable } = await consultantSalarie();
    await db.candidat.update({ where: { id: consultant.id }, data: { managerId: alice.id } });
    const entree = { type: "PARCOURS", tenuLe: "2026-12-01" };
    attendreEchec(await rh.enregistrerEntretienParcours(personne, entree, null, contexteDUn(alice), MAINTENANT));
    const pdf = { nom: "cr.pdf", tailleOctets: 9, contenu: new TextEncoder().encode("%PDF-1.7\n") };
    attendreReussite(await rh.enregistrerEntretienParcours(personne, entree, pdf, contexteDUn(alice), MAINTENANT));

    const collaboratrice = ALICE(alice.id);
    attendreEchec(await rh.enregistrerEntretienParcours(collaboratrice, entree, null, contexteDUn(responsable), MAINTENANT));
    attendreReussite(
      await rh.enregistrerEntretienParcours(collaboratrice, { ...entree, compteRenduRemisLe: "2026-12-02" }, null, contexteDUn(responsable), MAINTENANT),
    );
    const dossier = attendreReussite(await rh.lireDossierRh(collaboratrice, contexteDUn(responsable), MAINTENANT));
    // Entrée le 1er mars 2022 : l'état des lieux (mars 2030) tombe avant le
    // prochain entretien de parcours (décembre 2030), c'est donc lui qui est dû.
    expect(dossier.echeance).toMatchObject({ manque: null, type: "ETAT_DES_LIEUX", dueLe: new Date("2030-03-01T00:00:00") });
  });

  it("un freelance n'a ni bilan ni entretien de parcours", async () => {
    const { alice } = await equipe();
    const freelance = await creerCandidatEnBase({ statut: "CONSULTANT", typeContrat: "FREELANCE" });
    await db.candidat.update({ where: { id: freelance.id }, data: { managerId: alice.id, consultantDepuisLe: new Date("2025-01-06") } });
    expect(
      attendreEchec(await rh.ouvrirBilan({ genre: "CANDIDAT", id: freelance.id }, { annee: 2026 }, contexteDUn(alice), MAINTENANT)).message,
    ).toMatch(/prestataire/);
  });
});

describe("Ma journée et réglages", () => {
  it("le responsable direct reçoit le bilan à faire et l'entretien qui approche ; la personne, son bilan à valider", async () => {
    const { responsable, alice, bruno } = await equipe();
    let relances = await rh.lireRelancesRh(contexteDUn(responsable), MAINTENANT);
    expect(relances.filter((r) => r.personne.id === alice.id).map((r) => r.quoi)).toContain("BILAN_A_OUVRIR");
    // Bruno n'a pas de date d'entrée : elle est demandée.
    expect(relances.filter((r) => r.personne.id === bruno.id).map((r) => r.quoi)).toContain("DATE_ENTREE");
    // Le directeur n'est pas le responsable DIRECT : rien pour lui sur Alice.
    const { directeur } = { directeur: (await db.utilisateur.findUniqueOrThrow({ where: { id: responsable.id } })).responsableId! };
    relances = await rh.lireRelancesRh(contexteDUn({ id: directeur, code: "DIRECTEUR" }), MAINTENANT);
    expect(relances.filter((r) => r.personne.id === alice.id)).toEqual([]);
  });

  it("seul qui porte `RH_ENTRETIENS` règle les délais, saisit une date d'entrée ou publie un modèle", async () => {
    const { responsable, bruno } = await equipe();
    attendreEchec(await rh.modifierDelaisEntretien({ delaiPremierEntretienMois: 12, periodiciteEntretienMois: 24, periodiciteEtatDesLieuxMois: 72, alerteEntretienAvantMois: 3 }, contexteDUn(responsable)));
    attendreEchec(await rh.definirDateEntree(ALICE(bruno.id), { entreeLe: "2024-01-01" }, contexteDUn(responsable)));
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    attendreReussite(await rh.modifierDelaisEntretien({ delaiPremierEntretienMois: 12, periodiciteEntretienMois: 24, periodiciteEtatDesLieuxMois: 72, alerteEntretienAvantMois: 3 }, fondateur));
    expect((await rh.lireDelaisEntretien()).periodiciteEntretienMois).toBe(24);
    attendreReussite(await rh.definirDateEntree(ALICE(bruno.id), { entreeLe: "2024-01-01" }, fondateur));
    attendreEchec(await rh.publierModeleBilan({ rubriques: "Une seule ligne sans crochet" }, fondateur));
    const publie = attendreReussite(await rh.publierModeleBilan({ rubriques: "[R] Bilan de l'année : les faits\n[C*] Commentaire" }, fondateur));
    expect(publie.version).toBeGreaterThan(1);
  });
});
