/**
 * Retours de Sophie (19/12/2026) — parties B et D.
 *
 * B : l'autorisation de travail (UE / Titre de séjour / À vérifier / Non) se
 *     saisit dans la case, se journalise et se filtre ; la nationalité se
 *     cherche ; un titre de séjour n'exige plus rien.
 * D : le suivi des candidats montre l'étape et le dernier entretien, se trie,
 *     et suit le vivier (règle 17).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  AUTORISATION_NON_RENSEIGNEE,
  issueDuCandidat,
  listerCandidats,
  listerSuiviCandidats,
  modifierChampCandidat,
} from "@/lib/services/candidats";
import { ligneDeSuivi, pretentionDeSuivi } from "@/lib/suivi-candidats";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  unique,
} from "../outils";

describe("l'autorisation de travail et la nationalité (partie B)", () => {
  it("se saisit dans la case, se journalise et se filtre", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const marque = `Aut${unique()}`;
    const candidat = await creerCandidatEnBase({ nom: marque, proprietaireId: bm.id });
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "autorisationTravail", valeur: "NON" }, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).autorisationTravail).toBe("NON");
    const trace = await db.journalModification.findFirst({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "autorisationTravail" } });
    expect(trace?.nouvelleValeur).toBe("NON");

    const filtre = async (autorisationTravail: string) =>
      (await listerCandidats({ recherche: marque, autorisationTravail }, contexteDUn(bm))).lignes.map((ligne) => ligne.id);
    expect(await filtre("NON")).toEqual([candidat.id]);
    expect(await filtre("UE")).toEqual([]);

    const sansAutorisation = await creerCandidatEnBase({ nom: marque, proprietaireId: bm.id });
    expect(await filtre(AUTORISATION_NON_RENSEIGNEE)).toEqual([sansAutorisation.id]);
  });

  it("un titre de séjour s'enregistre sans date de validité", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "autorisationTravail", valeur: "TITRE_SEJOUR" }, contexteDUn(bm)));
  });

  it("la nationalité se filtre par son choix ; l'ancien texte reste cherchable", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const nationalite = `Vectorienne${unique()}`;
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    await db.candidat.update({ where: { id: candidat.id }, data: { nationalite } });
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "HORS_UE" }, contexteDUn(bm)));
    const { lignes } = await listerCandidats({ recherche: nationalite }, contexteDUn(bm));
    expect(lignes.map((ligne) => ligne.id)).toEqual([candidat.id]);
    const parChoix = await listerCandidats({ recherche: nationalite, nationalite: "HORS_UE" }, contexteDUn(bm));
    expect(parChoix.lignes.map((ligne) => ligne.id)).toEqual([candidat.id]);
    expect((await listerCandidats({ recherche: nationalite, nationalite: "UE" }, contexteDUn(bm))).lignes).toEqual([]);
  });
});

describe("le suivi des candidats (partie D)", () => {
  it("montre l'étape, le dernier entretien et qui l'a mené, trié du plus récent", async () => {
    const bm = await creerUtilisateur("MANAGER", { prenom: "Sophie" });
    const marque = `Suivi${unique()}`;
    const ancien = await creerCandidatEnBase({ nom: `${marque}A`, proprietaireId: bm.id, etape: "EC1" });
    const recent = await creerCandidatEnBase({ nom: `${marque}B`, proprietaireId: bm.id, etape: "EC2" });
    const jamais = await creerCandidatEnBase({ nom: `${marque}C`, proprietaireId: bm.id });
    const entretien = (candidatId: string, niveau: number, le: string) =>
      db.entretien.create({ data: { candidatId, niveau, dateEntretien: new Date(le), compteRendu: "Vu", avis: "GO", intervieweurId: bm.id } });
    await entretien(ancien.id, 1, "2026-11-02T10:00:00");
    await entretien(recent.id, 1, "2026-11-20T10:00:00");
    await entretien(recent.id, 2, "2026-12-10T10:00:00");

    const suivi = await listerSuiviCandidats({ recherche: marque }, contexteDUn(bm));
    expect(suivi.lignes.map((ligne) => ligne.id)).toEqual([recent.id, ancien.id, jamais.id]);
    expect(suivi.lignes[0].dernierEntretien?.niveau).toBe(2);
    expect(suivi.lignes[0].dernierEntretien?.par).toContain("Sophie");
    const affichee = ligneDeSuivi(suivi.lignes[0], (code) => code);
    expect(affichee.etape.libelle).toBe("EC2");

    const parNom = await listerSuiviCandidats({ recherche: marque, tri: "nom" }, contexteDUn(bm));
    expect(parNom.lignes.map((ligne) => ligne.id)).toEqual([ancien.id, recent.id, jamais.id]);
    const parEtape = await listerSuiviCandidats({ recherche: marque, tri: "etape", sens: "desc" }, contexteDUn(bm));
    expect(parEtape.lignes[0].id).toBe(recent.id);
  });

  it("dit l'issue : recruté, no go, désisté", () => {
    expect(issueDuCandidat({ statut: "CONSULTANT", etape: "RH_PLUS" })).toBe("RECRUTE");
    expect(issueDuCandidat({ statut: "EN_PROCESS", etape: "RH_PLUS" })).toBe("RECRUTE");
    expect(issueDuCandidat({ statut: "ECARTE", etape: "EC1" })).toBe("NO_GO");
    expect(issueDuCandidat({ statut: "DESISTE", etape: "EC2" })).toBe("DESISTE");
    expect(issueDuCandidat({ statut: "EN_PROCESS", etape: "EC1" })).toBeNull();
  });

  it("suit le vivier : un consultant en mission ailleurs n'y est pas", async () => {
    const bmA = await creerUtilisateur("MANAGER");
    const bmB = await creerUtilisateur("MANAGER");
    const marque = `Vivier${unique()}`;
    const consultant = await creerCandidatEnBase({ nom: marque, proprietaireId: bmA.id, statut: "CONSULTANT", typeContrat: "CDI" });
    const compte = await creerCompte(`Client ${marque}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bmA.id });
    await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: bmA.id,
      statut: "EN_COURS",
      demarragePrevuLe: new Date("2026-11-02T00:00:00"),
      finPrevueLe: new Date("2027-11-02T00:00:00"),
    });
    const vus = async (utilisateur: { id: string; code: string }) =>
      (await listerSuiviCandidats({ recherche: marque }, contexteDUn(utilisateur))).lignes.map((ligne) => ligne.id);
    expect(await vus(bmA)).toEqual([consultant.id]);
    expect(await vus(bmB)).toEqual([]);
  });

  it("pagine au-delà de la page demandée, et annonce le total", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const marque = `Page${unique()}`;
    for (let i = 0; i < 3; i += 1) await creerCandidatEnBase({ nom: `${marque}${i}`, proprietaireId: bm.id });
    const page2 = await listerSuiviCandidats({ recherche: marque, parPage: 2, page: 2 }, contexteDUn(bm));
    expect([page2.total, page2.nombrePages, page2.lignes.length]).toEqual([3, 2, 1]);
  });
});

describe("le suivi des candidats : Poste et Prétention (21/12/2026)", () => {
  it("le poste et la prétention selon le contrat : salaire pour un CDI, TJM pour un freelance", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const marque = `Pre${unique()}`;
    const cdi = await creerCandidatEnBase({
      nom: `${marque}a`, proprietaireId: bm.id, statut: "EN_PROCESS",
      typeContrat: "SALARIE", pretentionSalaireCentimes: 4_500_000, pretentionTjm: 400,
    });
    const freelance = await creerCandidatEnBase({
      nom: `${marque}b`, proprietaireId: bm.id, statut: "EN_PROCESS", typeContrat: "FREELANCE", pretentionTjm: 550,
    });
    const sansPretention = await creerCandidatEnBase({ nom: `${marque}c`, proprietaireId: bm.id, statut: "EN_PROCESS", typeContrat: "PORTAGE" });
    await db.candidat.update({ where: { id: cdi.id }, data: { titre: "Développeur Java" } });

    const suivi = await listerSuiviCandidats({ recherche: marque }, contexteDUn(bm));
    const lignes = new Map(suivi.lignes.map((ligne) => [ligne.id, ligneDeSuivi(ligne, (code) => code)]));
    expect(lignes.get(cdi.id)).toMatchObject({ poste: "Développeur Java", pretention: { etat: "VISIBLE", etiquette: "CDI", texte: "45 k€/an" } });
    expect(lignes.get(freelance.id)).toMatchObject({ poste: null, pretention: { etat: "VISIBLE", etiquette: "Freelance", texte: "550 €/j" } });
    expect(lignes.get(sansPretention.id)!.pretention).toEqual({ etat: "ABSENTE", etiquette: "Porté" });
  });

  it("la prétention est « réservée » à qui n'a pas le droit, visible pour un Founder (les deux sens)", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const marque = `Res${unique()}`;
    // Un candidat HORS recrutement (écarté), suivi par le Founder : la case
    // « rémunérations du recrutement » du BM ne l'ouvre pas (règle 55).
    const ecarte = await creerCandidatEnBase({
      nom: marque, proprietaireId: founder.id, statut: "ECARTE", typeContrat: "SALARIE", pretentionSalaireCentimes: 6_000_000,
    });
    const lire = async (qui: { id: string; code: string }) => {
      const suivi = await listerSuiviCandidats({ recherche: marque }, contexteDUn(qui));
      const ligne = suivi.lignes.find((l) => l.id === ecarte.id)!;
      return ligneDeSuivi(ligne, (code) => code).pretention;
    };
    expect(await lire(bm)).toEqual({ etat: "RESERVEE", etiquette: "CDI" });
    expect(await lire(founder)).toEqual({ etat: "VISIBLE", etiquette: "CDI", texte: "60 k€/an" });
  });

  it("pretentionDeSuivi ne montre jamais un montant que le service a déclaré masqué", () => {
    const base = { typeContrat: "SALARIE", propositionContrat: null, contratTravail: "CDD", pretentionSalaireCentimes: 5_000_000, pretentionTjm: null };
    expect(pretentionDeSuivi({ ...base, remunerationRecrutementVisible: false })).toEqual({ etat: "RESERVEE", etiquette: "CDD" });
    expect(pretentionDeSuivi({ ...base, remunerationRecrutementVisible: true })).toMatchObject({ texte: "50 k€/an" });
    expect(
      pretentionDeSuivi({ ...base, typeContrat: "LES_DEUX", contratTravail: null, pretentionTjm: 600, remunerationRecrutementVisible: true }),
    ).toEqual({ etat: "VISIBLE", etiquette: null, texte: "50 k€/an · 600 €/j" });
  });
});
