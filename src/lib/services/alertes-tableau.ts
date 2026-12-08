/**
 * =============================================================================
 *  L'onglet « Alertes » du tableau de bord (lot D, décisions de Louis du
 *  08/12/2026)
 * =============================================================================
 *  Ce qui demande un geste dans le PÉRIMÈTRE de qui regarde, rangé par
 *  famille, chaque alerte avec son bouton vers l'action. Rien n'est stocké,
 *  rien ne se réveille (règle 20) : tout se calcule à l'affichage, et chaque
 *  famille RELIT le service qui fait foi — `lireAlertes` pour les missions,
 *  `lireActionsDocumentsDuPerimetre` pour la vigilance et les contrats
 *  clients, `listerDossiersRh` pour les bilans, `lireRelancesQualite` pour la
 *  qualité. Une seconde expression de ces règles finirait par diverger.
 *
 *  Un Founder (périmètre total) voit tout ; un Business Manager, son
 *  périmètre. La qualité et ses indicateurs ISO 9001 s'ajoutent pour qui les
 *  lit (`voitLesIndicateursQualite`).
 * =============================================================================
 */

import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { PORTEE_GROUPE } from "@/lib/entite";
import { adresseDossierRh } from "@/lib/entretiens-parcours";
import { fonctionActive } from "@/lib/interrupteurs";
import { filtreMissions, filtrePyramide } from "@/lib/perimetre";
import { remunerationDe } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { lireAlertes } from "@/lib/services/alertes";
import { listerRendezVousAConclure } from "@/lib/services/activites";
import { listerDossiersRh } from "@/lib/services/competences";
import { reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { lireActionsDocumentsDuPerimetre } from "@/lib/services/contrats";
import { voitLesIndicateursQualite } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { listerClientsSansNouvelles } from "@/lib/services/prospection";
import { lireRelancesQualite } from "@/lib/services/reclamations";

/** Les familles, dans l'ordre où l'écran les montre. */
export const FAMILLES_ALERTES = [
  { valeur: "DOCUMENTS", libelle: "Documents manquants" },
  { valeur: "MISSIONS", libelle: "Missions" },
  { valeur: "RH", libelle: "Bilans et entretiens" },
  { valeur: "CONTRATS_CLIENTS", libelle: "Contrats clients à renouveler" },
  { valeur: "TITRES_SEJOUR", libelle: "Titres de séjour" },
  { valeur: "COMMERCE", libelle: "Commerce" },
  { valeur: "QUALITE", libelle: "Qualité" },
] as const;

export type FamilleAlerte = (typeof FAMILLES_ALERTES)[number]["valeur"];

export type AlerteTableau = {
  famille: FamilleAlerte;
  /** Unique dans la liste : sert de clé à l'écran. */
  cle: string;
  titre: string;
  detail: string;
  /** Vrai : l'échéance est passée, ou la pièce manque déjà. */
  enRetard: boolean;
  /** Le bouton : où il mène, et ce qu'il dit — toujours un verbe. */
  href: string;
  action: string;
};

/** On prévient ce nombre de jours avant la fin d'un titre de séjour (comme le tableau du recrutement). */
const PREAVIS_TITRE_SEJOUR_JOURS = 60;

const jour = (date: Date) => date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });

export async function lireAlertesDuTableau(
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ alertes: AlerteTableau[]; indicateursQualite: boolean }>> {
  // Sans les accès partagés (règle 32) : une alerte appelle un geste, et la
  // fiche d'une autre société reste à sa société.
  const perimetre = await perimetreDe(contexte, { partages: false });
  const qualite = voitLesIndicateursQualite(contexte);

  const [missionsActives, placement, documents, dossiers, titres, rendezVous, clients, relances] = await Promise.all([
    db.mission.findMany({
      where: { ...ACTIF, ...filtreMissions(perimetre), statut: { in: ["A_DEMARRER", "EN_COURS"] } },
      orderBy: [{ demarragePrevuLe: "asc" }, { id: "asc" }],
      select: {
        id: true,
        statut: true,
        candidatId: true,
        compte: { select: { nom: true } },
        candidat: { select: { id: true, prenom: true, nom: true, typeContrat: true, propositionContrat: true, anonymiseLe: true } },
      },
    }),
    lireAlertes({ portee: PORTEE_GROUPE }, contexte, maintenant),
    lireActionsDocumentsDuPerimetre(perimetre, maintenant),
    fonctionActive("BILANS_RH") ? listerDossiersRh(contexte, maintenant) : null,
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        autorisationTravail: "TITRE_SEJOUR",
        titreSejourJusquau: { lte: addDays(maintenant, PREAVIS_TITRE_SEJOUR_JOURS) },
        statut: { notIn: ["ECARTE", "DESISTE"] },
        // Ceux qu'on suit, ou qui sont en mission dans le périmètre.
        ...(perimetre.total
          ? {}
          : {
              OR: [
                filtrePyramide(perimetre),
                { missions: { some: { ...ACTIF, ...filtreMissions(perimetre), statut: { in: ["A_DEMARRER", "EN_COURS"] } } } },
              ],
            }),
      },
      orderBy: [{ titreSejourJusquau: "asc" }, { id: "asc" }],
      select: { id: true, prenom: true, nom: true, titreSejourJusquau: true },
    }),
    listerRendezVousAConclure(contexte, maintenant),
    listerClientsSansNouvelles(contexte, maintenant),
    qualite ? lireRelancesQualite(contexte, maintenant) : Promise.resolve([]),
  ]);

  const alertes: AlerteTableau[] = [];

  // --- DOCUMENTS : le contrat signé, l'ordre de mission, la vigilance ------
  const avecContrat = new Set(
    (
      await db.document.findMany({
        where: {
          ...ACTIF,
          fichierEffaceLe: null,
          type: "CONTRAT",
          // Un brouillon généré n'est pas le contrat (règle 47).
          modeleVersionId: null,
          candidatId: { in: missionsActives.map((m) => m.candidatId) },
        },
        orderBy: { id: "asc" },
        select: { candidatId: true },
      })
    ).map((d) => d.candidatId),
  );
  const avecOrdre = new Set(
    (
      await db.document.findMany({
        where: { ...ACTIF, fichierEffaceLe: null, type: "ORDRE_MISSION", modeleVersionId: null, missionId: { in: missionsActives.map((m) => m.id) } },
        orderBy: { id: "asc" },
        select: { missionId: true },
      })
    ).map((d) => d.missionId),
  );
  for (const mission of missionsActives) {
    if (mission.candidat.anonymiseLe) continue;
    const nom = nomComplet(mission.candidat.prenom, mission.candidat.nom);
    if (!avecContrat.has(mission.candidatId)) {
      alertes.push({
        famille: "DOCUMENTS",
        cle: `contrat-${mission.id}`,
        titre: `Contrat signé de ${nom}`,
        detail:
          mission.statut === "EN_COURS"
            ? `Mission en cours chez ${mission.compte.nom}, sans contrat signé déposé.`
            : `Mission à démarrer chez ${mission.compte.nom} : le D+ ne se fait pas sans lui.`,
        enRetard: mission.statut === "EN_COURS",
        href: `/candidats/${mission.candidatId}#documents`,
        action: "Déposer le contrat",
      });
    }
    // Lot A : l'ordre de mission ne vaut que pour un salarié.
    if (remunerationDe(mission.candidat.propositionContrat ?? mission.candidat.typeContrat) === "SALAIRE" && !avecOrdre.has(mission.id)) {
      alertes.push({
        famille: "DOCUMENTS",
        cle: `ordre-${mission.id}`,
        titre: `Ordre de mission de ${nom}`,
        detail: `Mission chez ${mission.compte.nom} : l'ordre de mission signé n'est pas déposé.`,
        enRetard: mission.statut === "EN_COURS",
        href: `/missions/${mission.id}#documents`,
        action: "Déposer l'ordre de mission",
      });
    }
  }
  for (const action of documents) {
    if (action.quoi === "VIGILANCE") {
      alertes.push({
        famille: "DOCUMENTS",
        cle: `vigilance-${action.missionId}`,
        titre: `Vigilance URSSAF · ${action.reference}`,
        detail: `Chez ${action.client} : ${action.pieces.join(", ")}.`,
        enRetard: action.echue,
        href: `/missions/${action.missionId}#vigilance`,
        action: "Déposer les pièces",
      });
    } else {
      alertes.push({
        famille: "CONTRATS_CLIENTS",
        cle: `contrat-client-${action.compteId}`,
        titre: `Contrat de ${action.compte}`,
        detail: action.echu ? `Échu le ${action.echeanceLe.split("-").reverse().join("/")}.` : `Échéance le ${action.echeanceLe.split("-").reverse().join("/")}.`,
        enRetard: action.echu,
        href: `/comptes/${action.compteId}?onglet=informations#contrats-client`,
        action: "Renouveler le contrat",
      });
    }
  }

  // --- MISSIONS : démarrages en retard, fins qui approchent, intercontrats -
  for (const mission of placement.demarragesEnRetard) {
    alertes.push({
      famille: "MISSIONS",
      cle: `demarrage-${mission.id}`,
      titre: `Démarrage en retard · ${nomComplet(mission.candidat.prenom, mission.candidat.nom)}`,
      detail: `Prévu le ${jour(mission.demarragePrevuLe)} chez ${mission.compte.nom}, ${mission.joursDeRetard} jour(s) de retard.`,
      enRetard: true,
      href: `/missions/${mission.id}`,
      action: "Faire le D+",
    });
  }
  for (const mission of placement.finsProches) {
    alertes.push({
      famille: "MISSIONS",
      cle: `fin-${mission.id}`,
      titre: `${mission.depassee ? "Fin dépassée" : "Fin de mission"} · ${nomComplet(mission.candidat.prenom, mission.candidat.nom)}`,
      detail: mission.depassee
        ? `Finie le ${jour(mission.fin)} chez ${mission.compte.nom}, toujours « en cours ».`
        : `Le ${jour(mission.fin)} chez ${mission.compte.nom}, dans ${mission.joursRestants} jour(s).`,
      enRetard: mission.depassee,
      href: `/missions/${mission.id}`,
      action: mission.depassee ? "Clore la mission" : "Préparer le renouvellement",
    });
  }
  for (const consultant of placement.intercontrats) {
    alertes.push({
      famille: "MISSIONS",
      cle: `intercontrat-${consultant.id}`,
      titre: `Intercontrat · ${nomComplet(consultant.prenom, consultant.nom)}`,
      detail: consultant.depuis ? `Depuis le ${jour(consultant.depuis)}${consultant.jours ? `, ${consultant.jours} jour(s)` : ""}.` : "Sans mission en cours.",
      enRetard: (consultant.jours ?? 0) > 30,
      href: `/consultants/${consultant.id}`,
      action: "Trouver une mission",
    });
  }

  // --- RH : entretiens de parcours et bilans en retard ou proches ----------
  if (dossiers?.succes) {
    for (const ligne of dossiers.donnees) {
      const echeance = ligne.echeance && !ligne.echeance.manque && ligne.echeance.alerte ? ligne.echeance : null;
      if (echeance) {
        alertes.push({
          famille: "RH",
          cle: `entretien-${ligne.personne.genre}-${ligne.personne.id}`,
          titre: `${echeance.type === "ETAT_DES_LIEUX" ? "État des lieux" : "Entretien de parcours"} · ${ligne.nom}`,
          detail: `${echeance.enRetard ? "Dû depuis le" : "Dû le"} ${jour(echeance.dueLe)}.`,
          enRetard: echeance.enRetard,
          href: adresseDossierRh(ligne.personne),
          action: "Planifier l'entretien",
        });
      }
      if (ligne.bilan?.enRetard) {
        alertes.push({
          famille: "RH",
          cle: `bilan-${ligne.personne.genre}-${ligne.personne.id}`,
          titre: `Bilan ${ligne.bilan.annee} · ${ligne.nom}`,
          detail: "Le bilan annuel n'est pas fait.",
          enRetard: true,
          href: adresseDossierRh(ligne.personne),
          action: "Faire le bilan",
        });
      }
    }
  }

  // --- TITRES DE SÉJOUR -----------------------------------------------------
  for (const candidat of titres) {
    const fin = candidat.titreSejourJusquau!;
    alertes.push({
      famille: "TITRES_SEJOUR",
      cle: `titre-${candidat.id}`,
      titre: `Titre de séjour · ${nomComplet(candidat.prenom, candidat.nom)}`,
      detail: fin < maintenant ? `Expiré le ${jour(fin)}.` : `Expire le ${jour(fin)}.`,
      enRetard: fin < maintenant,
      href: `/candidats/${candidat.id}#documents`,
      action: "Déposer le nouveau titre",
    });
  }

  // --- COMMERCE : rendez-vous à conclure, clients sans nouvelles -----------
  for (const rdv of rendezVous) {
    alertes.push({
      famille: "COMMERCE",
      cle: `rdv-${rdv.id}`,
      titre: `Rendez-vous à conclure${rdv.compte ? ` · ${rdv.compte.nom}` : ""}`,
      detail: `Du ${jour(rdv.dateActivite)} : a-t-il eu lieu ?`,
      enRetard: true,
      href: "/tableau-de-bord?onglet=journee",
      action: "Conclure le rendez-vous",
    });
  }
  for (const contact of clients?.lignes ?? []) {
    alertes.push({
      famille: "COMMERCE",
      cle: `client-${contact.id}`,
      titre: `Client sans nouvelles · ${contact.nom}${contact.compte ? ` (${contact.compte})` : ""}`,
      detail: contact.dernierContactLe ? `Dernier échange le ${jour(contact.dernierContactLe)}.` : "Aucun échange consigné.",
      enRetard: false,
      href: `/contacts/${contact.id}`,
      action: "Appeler",
    });
  }

  // --- QUALITÉ : les relances de qui pilote --------------------------------
  for (const relance of relances) {
    alertes.push({
      famille: "QUALITE",
      cle: `qualite-${relance.reclamationId}-${relance.quoi}`,
      titre: `Réclamation ${relance.numero} · ${relance.titre}`,
      detail: relance.echeanceLe ? `Échéance le ${jour(relance.echeanceLe)}.` : "À traiter.",
      enRetard: relance.enRetard,
      href: `/qualite/reclamations/${relance.reclamationId}`,
      action: "Traiter la réclamation",
    });
  }

  return reussite({ alertes, indicateursQualite: qualite });
}
