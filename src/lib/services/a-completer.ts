/**
 * =============================================================================
 *  Service — « À compléter » : ce qui manque sans avoir bloqué personne
 *  (chantier « Simplification », lot S3, docs/PLAN-SIMPLIFICATION.md)
 * =============================================================================
 *  BUSINESS FIRST : un passage d'étape, un D+, un RDV réalisé ne s'arrêtent
 *  plus sur ce qui n'est ni la loi ni une vraie sécurité. Ce qui manque
 *  devient un RAPPEL, et c'est ici qu'il revient, dans Ma journée, jusqu'à
 *  ce qu'il soit fait.
 *
 *  RIEN N'EST STOCKÉ (règles 16 et 20) : la liste se CALCULE à l'affichage
 *  depuis les fiches, avec les MÊMES règles que le passage (`manquesPourEtape`
 *  pour un candidat). Un rappel ne peut donc pas être périmé : la donnée
 *  saisie, il disparaît. Aucune tâche n'est posée.
 *
 *  CE QUI EST À MOI, ET RIEN D'AUTRE : les candidats que je suis, les
 *  missions que je porte, mes rendez-vous. Le tableau de bord d'un manager
 *  n'est pas une liste de reproches.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { manquesEnRappel } from "@/lib/manques";
import { ETAPES_RECRUTEMENT_EN_USAGE, remunerationDe, type EtapeRecrutement } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import { referenceDeFiche } from "@/lib/plan-classement";
import type { Contexte } from "@/lib/services/contexte";
import { rappelsActifs } from "@/lib/services/manques";
import { manquesPourEtape } from "@/lib/services/recrutement";

export type ACompleter = {
  /** Clé stable : la fiche et ce qui y manque. */
  cle: string;
  /** Ce qui manque, en clair : « la prétention salariale ». */
  quoi: string;
  /** Sur quelle fiche : « Léa Martin », « mission M-0031 ». */
  ou: string;
  /** Où le compléter. */
  href: string;
};

/** Au-delà, la liste ne sert plus : on dit combien, on en montre autant. */
export const A_COMPLETER_MAX = 30;

/** Un RDV réalisé sans compte rendu se rappelle pendant deux mois, pas plus. */
const JOURS_COMPTE_RENDU = 60;

/** Les étapes où ce qui a été franchi peut avoir laissé un rappel. */
const ETAPES_A_RELIRE: EtapeRecrutement[] = ["EC1", "PROPAL", "RH_PLUS"];

function rang(etape: string): number {
  return ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === etape);
}

/**
 * Ce qui reste à compléter pour qui regarde. Vide quand la règle « business
 * first » est éteinte : tout manque bloque alors, rien n'a pu passer.
 */
export async function lireACompleter(
  contexte: Contexte,
  maintenant: Date,
): Promise<{ total: number; lignes: ACompleter[] }> {
  const moi = contexte.utilisateurId;
  if (!moi || !rappelsActifs()) return { total: 0, lignes: [] };

  const depuis = new Date(maintenant);
  depuis.setDate(depuis.getDate() - JOURS_COMPTE_RENDU);

  const [candidats, missions, rendezVous] = await Promise.all([
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        proprietaireId: moi,
        statut: { in: ["EN_PROCESS", "CONSULTANT"] },
        etape: { in: ETAPES_RECRUTEMENT_EN_USAGE.filter((e) => rang(e.valeur) >= rang("EC1")).map((e) => e.valeur) },
      },
      include: {
        leviers: { select: { levier: true } },
        documents: { where: { ...ACTIF, fichierEffaceLe: null, modeleVersionId: null }, select: { type: true } },
        entretiens: { where: ACTIF, orderBy: { dateEntretien: "asc" }, select: { niveau: true, avis: true } },
      },
      orderBy: { modifieLe: "desc" },
      take: 200,
    }),
    db.mission.findMany({
      where: { ...ACTIF, proprietaireId: moi, statut: "EN_COURS" },
      select: {
        id: true,
        numero: true,
        compte: { select: { id: true, nom: true, siret: true } },
        candidat: {
          select: {
            prenom: true,
            nom: true,
            typeContrat: true,
            entretiens: { where: { ...ACTIF, niveau: 1, avis: "GO" }, select: { id: true } },
          },
        },
        documents: {
          where: { ...ACTIF, type: "ORDRE_MISSION", fichierEffaceLe: null, modeleVersionId: null },
          select: { id: true },
        },
      },
      orderBy: { demarrageReelLe: "desc" },
    }),
    db.activite.findMany({
      where: {
        ...ACTIF,
        auteurId: moi,
        etatRendezVous: "REALISE",
        dateActivite: { gte: depuis, lte: maintenant },
        OR: [{ compteRendu: null }, { compteRendu: "" }],
      },
      select: { id: true, dateActivite: true, compte: { select: { id: true, nom: true } }, contactId: true },
      orderBy: { dateActivite: "desc" },
    }),
  ]);

  const lignes: ACompleter[] = [];
  const vus = new Set<string>();
  const ajouter = (ligne: ACompleter) => {
    if (vus.has(ligne.cle)) return;
    vus.add(ligne.cle);
    lignes.push(ligne);
  };

  // LES CANDIDATS : les mêmes règles que le passage, relues étape par étape
  // pour ce qui a été franchi. Seuls les RAPPELS comptent : un blocage, par
  // définition, n'a pas pu être franchi.
  for (const fiche of candidats) {
    const { leviers, documents, entretiens, ...candidat } = fiche;
    const avisParNiveau = new Map<number, string>();
    for (const entretien of entretiens) avisParNiveau.set(entretien.niveau, entretien.avis);
    const etat = {
      candidat,
      leviers: leviers.map((ligne) => ligne.levier),
      documents: new Set(documents.map((document) => document.type)),
      avisParNiveau,
    };
    const ou = nomComplet(candidat.prenom, candidat.nom);
    for (const etape of ETAPES_A_RELIRE) {
      if (rang(candidat.etape) < rang(etape)) continue;
      for (const entree of manquesEnRappel(manquesPourEtape(etat, etape, maintenant, { rappels: true }))) {
        ajouter({ cle: `${candidat.id}:${entree.code}`, quoi: entree.libelle, ou, href: `/candidats/${candidat.id}` });
      }
    }
  }

  // LES MISSIONS DÉMARRÉES : ce que le D+ a laissé passer (décisions de
  // Louis du 07/12/2026) — l'ordre de mission reste ici jusqu'au dépôt.
  for (const mission of missions) {
    const ou = `mission ${referenceDeFiche("M", mission.numero)} · ${mission.compte.nom}`;
    if (mission.documents.length === 0) {
      ajouter({
        cle: `${mission.id}:ORDRE_MISSION`,
        quoi: "l'ordre de mission en pièce jointe",
        ou,
        href: `/missions/${mission.id}`,
      });
    }
    if (!mission.compte.siret) {
      ajouter({
        cle: `${mission.compte.id}:SIRET`,
        quoi: "le SIRET du client (Annuaire des entreprises en un clic)",
        ou: mission.compte.nom,
        href: `/comptes/${mission.compte.id}`,
      });
    }
    if (remunerationDe(mission.candidat.typeContrat) === "TJM" && mission.candidat.entretiens.length === 0) {
      ajouter({
        cle: `${mission.id}:EC1`,
        quoi: "l'EC1 « go » du freelance (traçabilité de la sélection, ISO 9001)",
        ou: `${nomComplet(mission.candidat.prenom, mission.candidat.nom)} · ${ou}`,
        href: `/missions/${mission.id}`,
      });
    }
  }

  // LES RDV RÉALISÉS SANS COMPTE RENDU : « Réalisé » se fait en un clic, le
  // compte rendu se rattrape ici.
  for (const rdv of rendezVous) {
    ajouter({
      cle: `${rdv.id}:COMPTE_RENDU`,
      quoi: "le compte rendu du rendez-vous",
      ou: `${rdv.compte?.nom ?? "RDV"} · ${formaterDate(rdv.dateActivite)}`,
      href: rdv.compte ? `/comptes/${rdv.compte.id}` : rdv.contactId ? `/contacts/${rdv.contactId}` : "/",
    });
  }

  return { total: lignes.length, lignes: lignes.slice(0, A_COMPLETER_MAX) };
}
