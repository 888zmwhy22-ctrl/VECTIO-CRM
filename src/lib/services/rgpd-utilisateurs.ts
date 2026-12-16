/**
 * =============================================================================
 *  Service — Anonymiser un utilisateur parti (RGPD)
 * =============================================================================
 *  Le pendant de `rgpd-candidats.ts` pour les collaborateurs du groupe, et le
 *  SECOND des deux seuls fichiers qui anonymisent (règle 16). Même principes :
 *  une décision humaine, jamais un traitement automatique ; aucune ligne
 *  effacée ; l'identité vidée, l'historique gardé.
 *
 *  POURQUOI PRESQUE RIEN N'EST À RÉÉCRIRE. Le journal, les fiches et les
 *  missions désignent les gens par leur IDENTIFIANT ; le nom n'est retrouvé
 *  qu'à l'affichage, sur la fiche utilisateur. Changer cette fiche en
 *  « Ancien utilisateur n°X » le change donc partout d'un coup, et
 *  l'historique reste cohérent : chaque geste a toujours un auteur, le même,
 *  qui n'a simplement plus de nom.
 *
 *  Seules exceptions : les lignes qui retracent les changements de SA fiche
 *  — son ancien e-mail, son ancien nom — dont on vide les valeurs. Les textes
 *  libres écrits par d'autres (un compte rendu qui le cite) ne sont pas
 *  touchés : on ne relit pas des milliers de comptes rendus à la recherche
 *  d'un prénom, et l'écran de confirmation le dit.
 *
 *  Hors du catalogue d'API, comme le départ (`depart-utilisateur.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { nomComplet, normaliser } from "@/lib/utils";
import { schemaConfirmationNom } from "@/lib/validations";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserAnonymisation } from "@/lib/services/journal";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";
import { refusSurAdminCrm } from "@/lib/services/habilitations";

/** Le nom que porte une fiche anonymisée : « Ancien utilisateur n°3 ». */
export const PRENOM_ANONYME = "Ancien utilisateur";
export const nomAnonyme = (numero: number) => `n°${numero}`;

/**
 * Une adresse INERTE et unique : le domaine `.invalid` est réservé et ne
 * reçoit jamais de courrier (RFC 2606). Elle ne rattachera donc personne à la
 * connexion, et libère l'ancienne adresse si la personne revient un jour.
 */
const emailAnonyme = (numero: number) => `ancien-utilisateur-${numero}@anonyme.invalid`;

/** Les champs de SA fiche dont le journal garde les anciennes valeurs. */
const CHAMPS_PERSONNELS = ["email", "prenom", "nom", "intitulePoste", "telephone", "entraOid"];

/** Ce que l'anonymisation fait, en mots : l'écran le montre avant de confirmer. */
export const CE_QUE_FAIT_L_ANONYMISATION = [
  "le prénom et le nom deviennent « Ancien utilisateur n°X », partout où ils s'affichaient",
  "l'adresse e-mail, l'intitulé de poste et le lien au compte Microsoft sont effacés : personne ne pourra plus se connecter sur cette fiche",
  "les anciennes valeurs de sa fiche sont vidées dans le journal",
  "l'historique reste entier : chaque geste garde son auteur, qui n'a simplement plus de nom",
  "les textes libres écrits par d'autres (un compte rendu qui le cite) ne sont pas modifiés",
] as const;

/**
 * Anonymise une fiche DÉSACTIVÉE. Irréversible, et idempotente : anonymiser
 * deux fois ne fait rien de plus.
 *
 * Désactivée d'abord, et ce n'est pas une formalité : anonymiser une personne
 * en poste lui couperait l'accès sans que son départ ait été organisé — ses
 * comptes, ses tâches, son équipe resteraient à « Ancien utilisateur n°X ».
 */
export async function anonymiserUtilisateur(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string; numero: number; dejaAnonymise: boolean }>> {
  const analyse = schemaConfirmationNom.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  if (id === contexte.utilisateurId) {
    return echec("Vous ne pouvez pas anonymiser votre propre fiche.");
  }

  const fiche = await db.utilisateur.findUnique({
    where: { id },
    select: { prenom: true, nom: true, actif: true, anonymiseLe: true, numeroAnonyme: true, habilitationId: true },
  });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (fiche.anonymiseLe && fiche.numeroAnonyme !== null) {
    return reussite({ id, numero: fiche.numeroAnonyme, dejaAnonymise: true });
  }

  // Le compte créateur ne s'anonymise que par lui-même — donc jamais, puisque
  // personne n'anonymise sa propre fiche ; une personne qui porte Admin CRM,
  // par le créateur seul (09/12/2026).
  const refusCreateur = await refusSurLeCreateur(id, contexte);
  if (refusCreateur) return refusCreateur;
  const refusAdmin = await refusSurAdminCrm([fiche.habilitationId], contexte);
  if (refusAdmin) return refusAdmin;
  if (fiche.actif) {
    return avecManques(
      echecEtat(`${nomComplet(fiche.prenom, fiche.nom)} est encore actif : organisez d'abord son départ, puis anonymisez.`),
      await resoudreManques([manque("UTILISATEUR_ACTIF", `le départ de ${nomComplet(fiche.prenom, fiche.nom)}`, { ficheId: id })], contexte),
    );
  }

  if (normaliser(analyse.data.confirmation) !== normaliser(nomComplet(fiche.prenom, fiche.nom))) {
    return echec(
      `Le nom retapé ne correspond pas : tapez « ${nomComplet(fiche.prenom, fiche.nom)} » pour confirmer.`,
      { confirmation: ["Le nom ne correspond pas."] },
    );
  }

  const numero = await db.$transaction(async (transaction) => {
    // Le numéro suivant, lu DANS la transaction ; l'unicité en base tranche
    // si deux anonymisations se croisaient.
    const dernier = await transaction.utilisateur.aggregate({ _max: { numeroAnonyme: true } });
    const suivant = (dernier._max.numeroAnonyme ?? 0) + 1;

    await transaction.utilisateur.update({
      where: { id },
      data: {
        prenom: PRENOM_ANONYME,
        nom: nomAnonyme(suivant),
        email: emailAnonyme(suivant),
        intitulePoste: null,
        telephone: null,
        entraOid: null,
        accueilPrefere: null,
        anonymiseLe: maintenant,
        anonymiseParId: contexte.utilisateurId,
        numeroAnonyme: suivant,
      },
    });

    // Les lignes restent — on sait toujours QUI a changé QUOI et QUAND —,
    // mais plus ce que c'était.
    await transaction.journalModification.updateMany({
      where: { objet: "UTILISATEUR", objetId: id, champ: { in: CHAMPS_PERSONNELS } },
      data: { ancienneValeur: null, nouvelleValeur: null },
    });

    // Lot 10f : SES points hebdo. Ce qu'il a écrit de lui-même — réussites,
    // blocages, priorités — et ce que sa ligne lui a répondu sont des textes
    // libres sur une personne : on les vide, au point comme au journal. Les
    // chiffres figés, les statuts et les dates restent : ils comptent dans
    // l'historique de l'équipe, et ne disent plus de qui il s'agit.
    const sesPoints = await transaction.pointHebdo.findMany({ where: { utilisateurId: id }, select: { id: true } });
    await transaction.pointHebdo.updateMany({
      where: { utilisateurId: id },
      data: { reussites: null, blocages: null, priorites: null, commentaire: null, nonConcernePrecision: null, motifReouverture: null },
    });
    await transaction.journalModification.updateMany({
      where: {
        objet: "POINT_HEBDO",
        objetId: { in: sesPoints.map((point) => point.id) },
        champ: { in: ["reussites", "blocages", "priorites", "commentaire", "nonConcernePrecision", "motifReouverture"] },
      },
      data: { ancienneValeur: null, nouvelleValeur: null },
    });

    // Lot 3b : ses signalements sont un texte libre qu'il a écrit. Le message
    // est vidé ; la date, la page et la version restent pour les statistiques.
    await transaction.signalement.updateMany({
      where: { auteurId: id },
      data: { message: "(message effacé à l'anonymisation de son auteur)" },
    });

    // Q3b : ses bilans annuels. Les rubriques le décrivent : elles sont
    // vidées, au bilan comme au journal ; les statuts et dates restent.
    const sesReponses = await transaction.reponseBilan.findMany({
      where: { bilan: { is: { utilisateurId: id } } },
      select: { id: true },
    });
    await transaction.reponseBilan.updateMany({
      where: { id: { in: sesReponses.map((reponse) => reponse.id) } },
      data: { texte: "Texte anonymisé" },
    });
    await transaction.journalModification.updateMany({
      where: { objet: "REPONSE_BILAN", objetId: { in: sesReponses.map((reponse) => reponse.id) } },
      data: { ancienneValeur: null, nouvelleValeur: null },
    });

    await transaction.connexionMicrosoft.deleteMany({ where: { utilisateurId: id } });
    // Lot « Listes par BM » 3 : la correspondance Flunter garde son adresse et
    // son nom tels que Flunter les donnait — vidés, la ligne (technique) reste.
    await transaction.correspondanceFlunter.updateMany({ where: { utilisateurId: id }, data: { email: null, nom: null } });
    await journaliserAnonymisation(transaction, "UTILISATEUR", id, contexte);
    return suivant;
  });

  return reussite({ id, numero, dejaAnonymise: false });
}
