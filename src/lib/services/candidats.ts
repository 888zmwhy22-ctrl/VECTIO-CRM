/**
 * =============================================================================
 *  Service — Candidats
 * =============================================================================
 *  Un candidat ne se supprime jamais : il s'archive (voir `archivage.ts`), et
 *  ses données personnelles ne disparaissent que par l'anonymisation que
 *  décide un administrateur (voir `rgpd-candidats.ts`).
 *
 *  DÉDOUBLONNAGE — la règle choisie avec le propriétaire du projet :
 *    - même email, même téléphone ou même profil LinkedIn : la saisie est
 *      REFUSÉE, car ces clés n'appartiennent qu'à une personne ;
 *    - même prénom et nom seulement : simple AVERTISSEMENT, deux homonymes
 *      existent.
 *  Le formulaire interroge `chercherDoublonsCandidat` pendant la saisie, pour
 *  que l'alerte arrive AVANT l'enregistrement ; le refus ci-dessous est le
 *  filet de sécurité qui vaut aussi pour l'API et l'assistant IA.
 * =============================================================================
 */

import { estDocumentRh } from "@/lib/referentiels";
import { db } from "@/lib/db";
import { preparerExperiencesDuNouveauCandidat } from "@/lib/services/experiences";
import { addDays } from "date-fns";
import { MESSAGE_NATIONALITE_A_PRECISER, nationaliteAPreciserRefusee } from "@/lib/nationalite";
import { CHAMPS_DISPONIBILITE, clauseDisponibleAvant, disponibiliteDe } from "@/lib/disponibilite";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreEcheanceAvant, PREAVIS_CONSERVATION_JOURS } from "@/lib/conservation";
import {
  etiquetteBesoin,
  filtreMissions,
  filtrePerimetrePositionnement,
  filtreVivier,
} from "@/lib/perimetre";
import {
  cleEmail,
  cleNom,
  clesDeDedoublonnage,
  cleTelephone,
  cleLinkedin,
  messageChampEnDouble,
  messageDoublon,
  motifBloquant,
  type CorrespondanceCandidat,
  type MotifRapprochement,
} from "@/lib/dedoublonnage";
import { contientTexte, nomComplet, rechercheMultiMots, SANS_ACCENTS, sansAccents } from "@/lib/utils";
import { ETAPES_RECRUTEMENT, LEVIERS, STATUTS_CANDIDAT_NON_SAISISSABLES, libelle, type VueArchives } from "@/lib/referentiels";
import {
  schemaCandidat,
  schemaChampCandidatSurPlace,
  schemaCompletionCandidat,
  schemaRechercheDoublons,
  schemaStatutCandidat,
  schemaStatutPersonne,
} from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { changerArchivage, echecFicheArchivee } from "@/lib/services/archivage";
import { calculerDateOptOut } from "@/lib/services/contacts";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { exigerDroit } from "@/lib/services/droits";
import { dernieresMissions, origines, QUI_PORTE } from "@/lib/services/consultants";
import {
  MISSION_PARENTE,
  MISSIONS_QUI_OCCUPENT,
  refusSurDocument,
  refusSurPersonne,
  visibiliteFinanciere,
  masquerRemunerationRecrutement,
  remunerationRecrutementVisible,
  ficheFinanciereDe,
  porteursDesMissionsActives,
} from "@/lib/services/visibilite";
import { bornesPage, liste } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { lireMontantCentimes } from "@/lib/finance/valeurs";
import { preparerSourceEtSourcePar } from "@/lib/services/sources-candidat";
import { choisirSocieteDuCandidat } from "@/lib/services/societes";
import { journaliserCreation, journaliserModification, tracerConsultationSalaire, voitLeJournal } from "@/lib/services/journal";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  reserverNumeroCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
} from "@/lib/services/documents";
import { randomUUID } from "node:crypto";
import { Prisma, type Candidat } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresCandidats = {
  vue?: VueArchives;
  recherche?: string | null;
  etape?: string | null;
  statut?: string | null;
  seniorite?: string | null;
  typeContrat?: string | null;
  source?: string | null;
  /** 09/12/2026 : qui a sourcé (`sourceParId`), distinct du porteur. */
  sourceParId?: string | null;
  /** Disponible sous N jours (30 ou 90 à l'écran). */
  disponibleSousJours?: number | null;
  /** Échéance de conservation RGPD : déjà passée, ou qui approche. */
  conservation?: "echue" | "bientot" | null;
  /**
   * Lot 10h : l'agence de la personne qui SUIT le candidat. Un candidat n'a
   * pas d'agence à lui : il en hérite par son porteur (règle 21).
   */
  agenceId?: string | null;
  /** 11/12/2026 : la société qui porte le candidat (son code) ; restreint l'affichage seulement. */
  societe?: string | null;
  /** 29/12/2026 : la nationalité choisie (`NATIONALITES`), une valeur exacte. */
  nationalite?: string | null;
  /** 19/12/2026 : l'autorisation de travail en France (`AUTORISATIONS_TRAVAIL`), ou `VIDE`. */
  autorisationTravail?: string | null;
  /** 22/12/2026 : la mobilité déclarée (`MOBILITES`), une valeur exacte. */
  mobilite?: string | null;
  /** Une page de la vue « Suivi », déjà triée : seulement ces fiches. */
  ids?: string[] | null;
  /** Le tableau de bord : les candidats SUIVIS par les personnes qu'il montre. */
  proprietaireIds?: string[] | null;
  page?: number | null;
  parPage?: number | null;
};

/** Le filtre « Autorisation de travail : non renseignée ». */
export const AUTORISATION_NON_RENSEIGNEE = "VIDE";

function clauseCandidats(
  filtres: FiltresCandidats,
  maintenant: Date,
): Prisma.CandidatWhereInput {
  const conditions: Prisma.CandidatWhereInput[] = [filtreArchives(filtres.vue ?? "actifs")];

  // PAR MOTS (21/12/2026) : « Prénom Nom » comme « Nom Prénom » trouvent la
  // fiche — chaque mot dans au moins un champ (`rechercheMultiMots`).
  // SANS ACCENTS (22/12/2026) : prénom, nom, email, titre, compétences et
  // nationalité (19/12/2026 : « marocaine ») sont rangés par PostgreSQL dans
  // `rechercheSansAccents` — « metrologie » trouve « Métrologie ».
  conditions.push(
    rechercheMultiMots(filtres.recherche, (mot): Prisma.CandidatWhereInput[] => [
      { rechercheSansAccents: contientTexte(mot, SANS_ACCENTS) },
    ]),
  );
  if (filtres.etape) conditions.push({ etape: filtres.etape });
  if (filtres.statut) conditions.push({ statut: filtres.statut });
  if (filtres.seniorite) conditions.push({ seniorite: filtres.seniorite });
  if (filtres.typeContrat) conditions.push({ typeContrat: filtres.typeContrat });
  if (filtres.source) conditions.push({ source: filtres.source });
  if (filtres.sourceParId) conditions.push({ sourceParId: filtres.sourceParId });
  if (filtres.agenceId) conditions.push({ proprietaire: { is: { agenceId: filtres.agenceId } } });
  // 11/12/2026 : la société, FACULTATIVE — le vivier reste ouvert (règle 17).
  if (filtres.societe) conditions.push({ entite: filtres.societe });
  // 29/12/2026 : la nationalité est un CHOIX — une valeur exacte de
  // `NATIONALITES`. (Le texte d'origine reste cherchable par la recherche
  // libre, `rechercheSansAccents`.)
  if (filtres.nationalite) conditions.push({ nationaliteCategorie: filtres.nationalite });
  // 22/12/2026 : une clause DE PLUS, sous le vivier (règle 17) — jamais un
  // élargissement.
  if (filtres.mobilite) conditions.push({ mobilite: filtres.mobilite });
  if (filtres.autorisationTravail === AUTORISATION_NON_RENSEIGNEE) conditions.push({ autorisationTravail: null });
  else if (filtres.autorisationTravail) conditions.push({ autorisationTravail: filtres.autorisationTravail });
  if (filtres.ids) conditions.push({ id: { in: filtres.ids } });
  if (filtres.proprietaireIds) conditions.push({ proprietaireId: { in: filtres.proprietaireIds } });
  if (filtres.disponibleSousJours) {
    // Un candidat opposé au démarchage n'est pas une piste : il n'a pas à
    // remonter dans une recherche de disponibilités (règle 4).
    // 29/12/2026 : la date précise, ou la date INDICATIVE d'un délai
    // (`clauseDisponibleAvant`, le jumeau SQL de `disponibiliteDe`).
    conditions.push({
      AND: [clauseDisponibleAvant(addDays(maintenant, filtres.disponibleSousJours))],
      optOut: false,
    });
  }
  if (filtres.conservation === "echue") conditions.push(filtreEcheanceAvant(maintenant));
  if (filtres.conservation === "bientot") {
    conditions.push(filtreEcheanceAvant(addDays(maintenant, PREAVIS_CONSERVATION_JOURS)));
  }

  return { AND: conditions };
}

/**
 * La liste du vivier.
 *
 * LE VIVIER DES DISPONIBLES EST COMMUN (lot 8, règle 17) : qui n'est pas en
 * mission est visible de tous, et c'est ce qui permet de signaler « déjà
 * contacté le 12/09 par un collègue » au lieu de laisser appeler deux fois la
 * même personne. Dès qu'une personne est EN MISSION, en revanche, son dossier
 * appartient à l'affaire, et l'affaire a un périmètre : `filtreVivier` le dit
 * en une clause, et `personneVisible` dit la même chose sur la fiche.
 *
 * LA RÉMUNÉRATION, ELLE, EST MASQUÉE ICI. `salaireAnnuel` est la seule donnée
 * réservée du CRM (règle 19) : le masque est posé dans le service, pas dans
 * l'écran, sans quoi l'API et l'assistant IA du lot 6 la liraient en clair.
 */
export async function listerCandidats(
  filtres: FiltresCandidats,
  contexte: Contexte,
  maintenant: Date = new Date(),
) {
  const bornes = bornesPage(filtres);
  const perimetre = await perimetreDe(contexte);
  // LES DEUX CLAUSES PORTENT UN `AND` : étalées l'une sur l'autre, celle du
  // vivier ÉCRASAIT les filtres (statut, recherche, archives…) de qui n'a pas
  // le périmètre total — défaut trouvé le 11/12/2026. On les additionne.
  const clause: Prisma.CandidatWhereInput = { AND: [clauseCandidats(filtres, maintenant), filtreVivier(perimetre)] };
  // LE PÉRIMÈTRE COMPTE AUTANT QUE LA PERMISSION (lot 8) : dans une LISTE, on
  // ne connaît pas encore chaque porteur — le masque se décide donc ligne par
  // ligne, plus bas, et ce drapeau ne dit que la permission.
  const visibilite = visibiliteFinanciere(contexte, perimetre);
  const salaireVisible = visibilite.permise;

  const [total, candidats] = await Promise.all([
    db.candidat.count({ where: clause }),
    db.candidat.findMany({
      where: clause,
      orderBy: [{ modifieLe: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      include: {
        proprietaire: { select: { prenom: true, nom: true } },
        sourcePar: { select: { prenom: true, nom: true } },
        societe: { select: { nom: true } },
        // Ses missions en cours, réduites à QUI les porte et dans quelle
        // société : le vivier dit d'où vient chacun (règle 32).
        missions: { where: { statut: { in: [...STATUTS_MISSION_ACTIFS] } }, select: QUI_PORTE },
      },
    }),
  ]);
  const dernieres = await dernieresMissions(candidats.map((candidat) => candidat.id));
  // Les porteurs des missions en cours ouvrent aussi le salaire (point 5).
  const porteurs = salaireVisible ? await porteursDesMissionsActives(candidats.map((candidat) => candidat.id)) : new Map();

  return {
    ...liste(
      candidats.map(({ missions, ...candidat }) => ({
        // Lot 15 : prétention et Propal suivent leur propre case.
        ...masquerRemunerationRecrutement(
          candidat,
          remunerationRecrutementVisible(contexte, visibilite, candidat, {
            proprietaireId: candidat.proprietaireId,
            porteursDeMissions: porteurs.get(candidat.id) ?? [],
          }),
        ),
        // LIGNE PAR LIGNE, comme le dit le commentaire du haut : la permission
        // ET le périmètre (règle 19). La liste montrait le salaire de tout le
        // vivier à qui portait la permission, périmètre ignoré.
        salaireAnnuelCentimes: visibilite.pour({
          proprietaireId: candidat.proprietaireId,
          porteursDeMissions: porteurs.get(candidat.id) ?? [],
        })
          ? candidat.salaireAnnuelCentimes
          : null,
        // L'ancienne colonne en k€ ne sort plus, pour personne.
        salaireAnnuel: null,
        ...origines(candidat.proprietaire, missions, dernieres.get(candidat.id) ?? null, candidat.sourcePar),
      })),
      total,
      bornes,
    ),
    salaireVisible,
  };
}

export type CandidatListe = Awaited<ReturnType<typeof listerCandidats>>["lignes"][number];

// -----------------------------------------------------------------------------
//  Le « Suivi des candidats » (19/12/2026, retours de Sophie)
// -----------------------------------------------------------------------------

/** Les tris de la vue « Suivi » ; le premier est celui par défaut. */
export const TRIS_SUIVI = ["entretien", "nom", "etape", "dispo", "source"] as const;
export type TriSuivi = (typeof TRIS_SUIVI)[number];

/** Une page de la vue « Suivi » : au-delà, la pagination et le total le disent. */
export const LIGNES_SUIVI_PAR_PAGE = 200;

/**
 * Au-delà, le tri en mémoire refuse plutôt que de trier une partie en silence :
 * l'écran demande d'affiner les filtres.
 */
export const SUIVI_TRI_MAX = 5_000;

/** L'issue d'un recrutement, lue sur la fiche : rien n'est stocké. */
export function issueDuCandidat(candidat: { statut: string; etape: string }): "RECRUTE" | "NO_GO" | "DESISTE" | null {
  if (candidat.statut === "CONSULTANT" || candidat.etape === "RH_PLUS") return "RECRUTE";
  if (candidat.statut === "ECARTE") return "NO_GO";
  if (candidat.statut === "DESISTE") return "DESISTE";
  return null;
}

/**
 * LA VUE « SUIVI DES CANDIDATS » : la même liste que `listerCandidats` — mêmes
 * filtres, même vivier (règle 17), même masque des rémunérations (règle 55) —,
 * triée sur l'étape, le dernier entretien, la disponibilité, le nom ou la
 * source. Le tri se fait en mémoire sur des champs LÉGERS (le dernier
 * entretien n'est pas une colonne), puis la page se relit par `listerCandidats`
 * : aucun masque n'est écrit une seconde fois.
 */
export async function listerSuiviCandidats(
  filtres: Omit<FiltresCandidats, "ids"> & { tri?: string | null; sens?: string | null },
  contexte: Contexte,
  maintenant: Date = new Date(),
) {
  const perimetre = await perimetreDe(contexte);
  const clause: Prisma.CandidatWhereInput = { AND: [clauseCandidats(filtres, maintenant), filtreVivier(perimetre)] };
  const total = await db.candidat.count({ where: clause });
  const tri: TriSuivi = (TRIS_SUIVI as readonly string[]).includes(filtres.tri ?? "") ? (filtres.tri as TriSuivi) : "entretien";
  // Par défaut, le plus récent d'abord pour les dates, A → Z pour le reste.
  const croissant = filtres.sens ? filtres.sens === "asc" : !(tri === "entretien");
  if (total > SUIVI_TRI_MAX) return { lignes: [], total, page: 1, nombrePages: 1, tri, croissant, tropNombreux: true as const };

  const legers = await db.candidat.findMany({
    where: clause,
    select: { id: true, prenom: true, nom: true, etape: true, ...CHAMPS_DISPONIBILITE, source: true },
  });
  const ids = legers.map((candidat) => candidat.id);
  const derniersEntretiens = new Map(
    (
      await db.entretien.groupBy({
        by: ["candidatId"],
        where: { candidatId: { in: ids }, ...ACTIF },
        _max: { dateEntretien: true },
      })
    ).map((ligne) => [ligne.candidatId, ligne._max.dateEntretien]),
  );
  const rangEtape = (etape: string) => ETAPES_RECRUTEMENT.findIndex((entree) => entree.valeur === etape);
  const cle = (candidat: (typeof legers)[number]): string | number | null => {
    switch (tri) {
      case "nom":
        return sansAccents(`${candidat.nom} ${candidat.prenom}`).toLowerCase();
      case "etape":
        return rangEtape(candidat.etape);
      case "dispo":
        // La date précise, sinon la date indicative du délai (≈).
        return disponibiliteDe(candidat).date?.getTime() ?? null;
      case "source":
        return candidat.source ?? null;
      case "entretien":
        return derniersEntretiens.get(candidat.id)?.getTime() ?? null;
    }
  };
  // Une valeur absente va TOUJOURS à la fin, dans les deux sens.
  const tries = [...legers].sort((a, b) => {
    const [ca, cb] = [cle(a), cle(b)];
    if (ca === null && cb === null) return a.id < b.id ? -1 : 1;
    if (ca === null) return 1;
    if (cb === null) return -1;
    if (ca === cb) return a.id < b.id ? -1 : 1;
    return (ca < cb ? -1 : 1) * (croissant ? 1 : -1);
  });

  // Le tableau de bord n'en montre que quelques-unes ; la page, 200.
  const parPage = Math.min(LIGNES_SUIVI_PAR_PAGE, Math.max(1, Math.floor(filtres.parPage ?? LIGNES_SUIVI_PAR_PAGE)));
  const nombrePages = Math.max(1, Math.ceil(total / parPage));
  const page = Math.min(nombrePages, Math.max(1, Math.floor(filtres.page ?? 1) || 1));
  const idsPage = tries.slice((page - 1) * parPage, page * parPage).map((candidat) => candidat.id);
  if (idsPage.length === 0) return { lignes: [], total, page, nombrePages, tri, croissant, tropNombreux: false as const };

  const [{ lignes }, entretiens] = await Promise.all([
    listerCandidats({ vue: filtres.vue, ids: idsPage, parPage: LIGNES_SUIVI_PAR_PAGE }, contexte, maintenant),
    db.entretien.findMany({
      where: { candidatId: { in: idsPage }, ...ACTIF },
      orderBy: { dateEntretien: "desc" },
      select: { candidatId: true, dateEntretien: true, niveau: true, intervieweurId: true, intervieweur: { select: { prenom: true, nom: true } } },
    }),
  ]);
  const dernierEntretien = new Map<string, (typeof entretiens)[number]>();
  for (const entretien of entretiens) if (!dernierEntretien.has(entretien.candidatId)) dernierEntretien.set(entretien.candidatId, entretien);
  const parId = new Map(lignes.map((ligne) => [ligne.id, ligne]));
  return {
    lignes: idsPage.flatMap((id) => {
      const ligne = parId.get(id);
      if (!ligne) return [];
      const entretien = dernierEntretien.get(id) ?? null;
      return [
        {
          ...ligne,
          dernierEntretien: entretien
            ? {
                le: entretien.dateEntretien,
                niveau: entretien.niveau,
                parId: entretien.intervieweurId,
                par: entretien.intervieweur ? nomComplet(entretien.intervieweur.prenom, entretien.intervieweur.nom) : null,
              }
            : null,
          issue: issueDuCandidat(ligne),
        },
      ];
    }),
    total,
    page,
    nombrePages,
    tri,
    croissant,
    tropNombreux: false as const,
  };
}

export type LigneSuiviCandidat = Awaited<ReturnType<typeof listerSuiviCandidats>>["lignes"][number];

/**
 * La fiche complète d'un candidat.
 *
 * DEUX CLOISONNEMENTS, QUI NE SE RESSEMBLENT PAS (règle 19) :
 *
 *   - le CANDIDAT est partagé : tout le monde peut ouvrir sa fiche, voir où il
 *     en est du recrutement, ses entretiens, ses documents. Sans cela, deux
 *     recruteurs appelleraient la même personne la même semaine.
 *   - ses POSITIONNEMENTS sont cloisonnés : savoir qu'il est présenté chez tel
 *     client sur tel besoin est une information commerciale. Lus par la
 *     relation `candidat.positionnements`, ils remontaient TOUS. Ils sont donc
 *     lus à part, et ceux qu'on ne montre pas sont annoncés en nombre.
 *
 * Et `salaireAnnuel`, seule donnée réservée du CRM, est masqué ici — dans le
 * service, pas dans l'écran, pour que l'API et l'assistant IA soient tenus par
 * la même règle.
 */
export async function lireFicheCandidat(
  id: string,
  { archives = false }: { archives?: boolean },
  contexte: Contexte,
) {
  const historique = filtreArchives(archives ? "tous" : "actifs");
  const ARCHIVES = { archiveLe: { not: null } } as const;

  const [candidat, perimetre] = await Promise.all([
    db.candidat.findUnique({
      where: { id, supprimeLe: null },
      include: {
        archivePar: { select: { prenom: true, nom: true } },
        anonymisePar: { select: { prenom: true, nom: true } },
        proprietaire: { select: { prenom: true, nom: true } },
        // 09/12/2026 : qui a sourcé, et qui a coopté.
        sourcePar: { select: { prenom: true, nom: true } },
        coopteParUtilisateur: { select: { prenom: true, nom: true } },
        coopteParCandidat: { select: { id: true, prenom: true, nom: true } },
        leviers: { select: { levier: true } },
        // Les porteurs des missions EN COURS, et rien d'autre : c'est tout ce
        // dont `personneVisible` a besoin, et on ne lit pas le détail d'une
        // affaire pour décider si l'on a le droit de la voir.
        missions: MISSIONS_QUI_OCCUPENT,
        _count: { select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } } },
        entretiens: {
          where: ACTIF,
          orderBy: { dateEntretien: "desc" },
          include: { intervieweur: { select: { prenom: true, nom: true } } },
        },
        // Avec la mission parente : une pièce de mission ne s'affiche qu'à qui
        // voit la mission, exactement comme son téléchargement (`lireDocument`).
        documents: { where: ACTIF, orderBy: { creeLe: "desc" }, include: { mission: MISSION_PARENTE } },
        activites: {
          where: historique,
          orderBy: { dateActivite: "desc" },
          include: {
            auteur: { select: { prenom: true, nom: true } },
            contact: { select: { id: true, prenom: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
          },
        },
        taches: {
          where: historique,
          orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
          include: {
            contact: { select: { id: true, prenom: true, nom: true } },
            compte: { select: { id: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
            assigneA: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    perimetreDe(contexte),
  ]);

  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");

  // LE MÊME VERDICT QUE LA LISTE, sur une fiche cette fois. Sans ce contrôle,
  // il suffirait de taper l'adresse d'un consultant en mission chez quelqu'un
  // d'autre pour lire son dossier : une liste filtrée ne protège rien quand
  // les identifiants circulent dans des liens.
  const refusFiche = refusSurPersonne(contexte, perimetre, candidat);
  if (refusFiche) return refusFiche;

  // Le périmètre est déjà calculé juste au-dessus : on le réutilise plutôt que
  // de le recalculer, et la règle financière reste celle de `visibilite.ts`.
  const visibilite = visibiliteFinanciere(contexte, perimetre);

  // Comme pour les besoins d'un compte : le nombre caché se déduit du total,
  // jamais d'une négation, qui perdrait les fiches sans porteur (règle 17).
  const [positionnements, positionnementsDuCandidat, missionsADemarrer] = await Promise.all([
    db.positionnement.findMany({
      where: { candidatId: id, ...ACTIF, ...filtrePerimetrePositionnement(perimetre) },
      orderBy: { creeLe: "desc" },
      include: {
        besoin: { select: { id: true, titre: true, compte: { select: { nom: true } } } },
        // 22/12/2026 : le D+ de la présentation (« CV envoyé le … · RT le … ·
        // R+ le … · D+ le … »). Une date, jamais un chiffre de la mission.
        mission: { select: { demarrageReelLe: true, statut: true } },
      },
    }),
    db.positionnement.count({ where: { candidatId: id, ...ACTIF } }),
    // Audit Business first : après le R+, la suite est le D+ de la mission.
    // Seulement celles qu'on voit — le panneau du D+ revérifie le droit.
    db.mission.findMany({
      where: { candidatId: id, statut: "A_DEMARRER", ...ACTIF, ...filtreMissions(perimetre) },
      orderBy: { creeLe: "asc" },
      select: { id: true, compte: { select: { nom: true } } },
    }),
  ]);

  // Un salaire AFFICHÉ laisse une trace (une par jour et par lecteur) : c'est
  // la donnée réservée du CRM (règle 19).
  const ficheFinanciere = await ficheFinanciereDe(candidat);
  if (visibilite.pour(ficheFinanciere) && candidat.salaireAnnuelCentimes !== null) {
    await tracerConsultationSalaire(candidat.id, contexte);
  }

  return reussite({
    ...masquerRemunerationRecrutement(
      candidat,
      remunerationRecrutementVisible(contexte, visibilite, candidat, ficheFinanciere),
    ),
    // UN LIEN AFFICHÉ EST UN LIEN QUI S'OUVRE : la liste ne garde que les
    // pièces que `lireDocument` servirait à ce lecteur.
    documents: candidat.documents
      .filter((document) => !refusSurDocument(contexte, perimetre, { ...document, candidat }))
      // Q3b : les pièces RH vivent dans le dossier « Bilans et entretiens ».
      .filter((document) => !estDocumentRh(document.type))
      .map(({ mission: _mission, ...document }) => document),
    salaireAnnuelCentimes: visibilite.masquer(candidat.salaireAnnuelCentimes, ficheFinanciere),
    salaireAnnuel: null,
    salaireVisible: visibilite.pour(ficheFinanciere),
    // LOT 13 (B11) : la DATE de l'anonymisation reste visible de tous — la
    // fiche doit dire pourquoi elle est vide —, mais QUI l'a faite est une
    // information du journal, réservée comme lui.
    anonymisePar: voitLeJournal(contexte) ? candidat.anonymisePar : null,
    positionnements,
    positionnementsHorsPerimetre: positionnementsDuCandidat - positionnements.length,
    missionsADemarrer: missionsADemarrer.map((mission) => ({ missionId: mission.id, libelle: mission.compte.nom })),
    activites: candidat.activites.map((activite) => ({
      ...activite,
      besoin: etiquetteBesoin(perimetre, activite.besoin),
    })),
    taches: candidat.taches.map((tache) => ({
      ...tache,
      besoin: etiquetteBesoin(perimetre, tache.besoin),
    })),
  });
}

/**
 * La fiche d'un candidat, BRUTE, si la personne du contexte a le droit de la
 * voir — le même verdict que `lireFicheCandidat`, sans tout ce que la fiche
 * affiche. Sert au sourcing éclair et à l'information RGPD (lot 10e), qui
 * n'ont besoin que de la fiche elle-même.
 */
export async function lireCandidatVisible(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const [lu, perimetre] = await Promise.all([
    db.candidat.findUnique({ where: { id, supprimeLe: null }, include: { missions: MISSIONS_QUI_OCCUPENT } }),
    perimetreDe(contexte),
  ]);
  if (!lu) return echecIntrouvable("Ce candidat n'existe plus.");
  const refusFiche = refusSurPersonne(contexte, perimetre, lu);
  if (refusFiche) return refusFiche;
  const { missions: _missions, ...candidat } = lu;
  return reussite(candidat);
}

export type FicheCandidat = Extract<
  Awaited<ReturnType<typeof lireFicheCandidat>>,
  { succes: true }
>["donnees"];

/**
 * Le pipeline du recrutement : les candidats EN PROCESS, de Sourcing à RH+.
 *
 * Pas de pagination ici, et c'est assumé : un pipeline se lit en entier ou il
 * ne sert à rien — une colonne « EC2 » tronquée à la page 2 ne veut rien dire.
 * Le vivier complet, lui, se parcourt par `listerCandidats`.
 */
export async function listerPipelineCandidats(
  _contexte: Contexte,
  filtres: { agenceId?: string | null; recherche?: string | null; societe?: string | null } = {},
) {
  return db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      statut: "EN_PROCESS",
      // Lot 10h : les colonnes suivent les filtres de la page Candidats.
      ...(filtres.agenceId ? { proprietaire: { is: { agenceId: filtres.agenceId } } } : {}),
      ...(filtres.societe ? { entite: filtres.societe } : {}),
      // Sans accents (22/12/2026), la même colonne que la liste.
      ...rechercheMultiMots(filtres.recherche, (mot): Prisma.CandidatWhereInput[] => [
        { rechercheSansAccents: contientTexte(mot, SANS_ACCENTS) },
      ]),
    },
    orderBy: { modifieLe: "asc" },
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      etape: true,
      ...CHAMPS_DISPONIBILITE,
      modifieLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
      _count: { select: { documents: { where: { type: "CV", ...ACTIF, fichierEffaceLe: null } } } },
    },
  });
}

export type CandidatDuPipeline = Awaited<ReturnType<typeof listerPipelineCandidats>>[number];

/** Le candidat tel que son formulaire de modification en a besoin. */
export async function lireCandidatAModifier(id: string, contexte: Contexte) {
  const [candidat, perimetre] = await Promise.all([
    db.candidat.findUnique({
      where: { id, supprimeLe: null },
      include: { leviers: { select: { levier: true } }, missions: MISSIONS_QUI_OCCUPENT },
    }),
    perimetreDe(contexte),
  ]);
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");

  // Le formulaire de modification est une LECTURE comme une autre : l'ouvrir
  // afficherait la fiche entière, et c'est par là qu'on contournerait le
  // cloisonnement du vivier si on ne la fermait qu'à la consultation.
  const refusFiche = refusSurPersonne(contexte, perimetre, candidat);
  if (refusFiche) return refusFiche;

  const visibilite = visibiliteFinanciere(contexte, perimetre);
  const fiche = await ficheFinanciereDe(candidat);
  return reussite({
    // Lot 15 : une prétention masquée n'est pas proposée au formulaire, qui
    // ne l'envoie pas — et `modifierCandidat` la garde.
    ...masquerRemunerationRecrutement(candidat, remunerationRecrutementVisible(contexte, visibilite, candidat, fiche)),
    salaireAnnuelCentimes: visibilite.masquer(candidat.salaireAnnuelCentimes, fiche),
    salaireAnnuel: null,
  });
}

/**
 * Les leviers, en texte : « Salaire, Télétravail ». C'est sous cette forme
 * qu'ils passent au journal — ils vivent dans une table de liaison, que le
 * journal ne sait pas comparer seule.
 */
export function texteLeviers(leviers: readonly string[]): string | null {
  if (leviers.length === 0) return null;
  return [...leviers]
    .sort()
    .map((levier) => libelle(LEVIERS, levier))
    .join(", ");
}

/** Refus d'écrire sur une fiche dont les données personnelles ont été effacées. */
export function echecFicheAnonymisee(): EchecService {
  return echec(
    "Ce candidat a été anonymisé : sa fiche ne peut plus être modifiée. Pour le suivre à nouveau, créez une nouvelle fiche.",
  );
}

// -----------------------------------------------------------------------------
//  Recherche de doublons
// -----------------------------------------------------------------------------

type Criteres = {
  email: string | null;
  cleTelephone: string | null;
  cleLinkedin: string | null;
  /** Vide quand le prénom ou le nom manque : un nom partiel ne prouve rien. */
  cleNom: string | null;
};

/** Au-delà, la liste n'aide plus à décider : on en montre les premières. */
const CORRESPONDANCES_MAX = 5;

async function trouverCorrespondances(
  criteres: Criteres,
  contexte: Contexte,
  idExclu?: string | null,
): Promise<CorrespondanceCandidat[]> {
  const conditions: Prisma.CandidatWhereInput[] = [];
  // L'email se compare par sa clé, sans tenir compte de la casse : une adresse
  // écrite « Jean.Dupont@X.FR » dans un CV est la même personne (lot 10e).
  const email = cleEmail(criteres.email);
  if (email) conditions.push({ email: { equals: email, mode: "insensitive" } });
  if (criteres.cleTelephone) conditions.push({ cleTelephone: criteres.cleTelephone });
  if (criteres.cleLinkedin) conditions.push({ cleLinkedin: criteres.cleLinkedin });
  if (criteres.cleNom) conditions.push({ cleNom: criteres.cleNom });
  if (conditions.length === 0) return [];

  // LA RECHERCHE EST GLOBALE, LA RÉPONSE NE L'EST PAS (audit I3). On cherche
  // dans toute la base — sinon on recréerait la fiche d'une personne suivie
  // ailleurs —, puis chaque fiche est jugée avec la règle du vivier : celle
  // qu'on ne voit pas ne dit que « elle existe, suivie par X ».
  const [fiches, perimetre] = await Promise.all([
    db.candidat.findMany({
      where: {
        OR: conditions,
        // Les fiches ARCHIVÉES sont incluses, à dessein : elles sont la raison
        // d'être du dédoublonnage (« ne recréez pas, restaurez »). Les fiches
        // anonymisées, elles, ne portent plus rien qui puisse correspondre.
        anonymiseLe: null,
        // Lot J : une fiche supprimée définitivement n'existe plus pour personne.
        supprimeLe: null,
        ...(idExclu ? { id: { not: idExclu } } : {}),
      },
      take: CORRESPONDANCES_MAX,
      orderBy: { creeLe: "asc" },
      select: {
        id: true,
        prenom: true,
        nom: true,
        email: true,
        cleTelephone: true,
        cleLinkedin: true,
        cleNom: true,
        statut: true,
        proprietaireId: true,
        archiveLe: true,
        optOut: true,
        creeLe: true,
        dernierContactLe: true,
        missions: MISSIONS_QUI_OCCUPENT,
        proprietaire: { select: { prenom: true, nom: true } },
        activites: {
          where: { ...ACTIF, type: { not: "NOTE" } },
          orderBy: { dateActivite: "desc" },
          take: 1,
          select: { dateActivite: true, auteur: { select: { prenom: true, nom: true } } },
        },
      },
    }),
    perimetreDe(contexte),
  ]);

  return fiches.map((fiche): CorrespondanceCandidat => {
    const motifs: MotifRapprochement[] = [];
    if (email && cleEmail(fiche.email) === email) motifs.push("EMAIL");
    if (criteres.cleTelephone && fiche.cleTelephone === criteres.cleTelephone) motifs.push("TELEPHONE");
    if (criteres.cleLinkedin && fiche.cleLinkedin === criteres.cleLinkedin) motifs.push("LINKEDIN");
    if (criteres.cleNom && fiche.cleNom === criteres.cleNom) motifs.push("NOM");

    const bloquant = motifs.some(motifBloquant);
    const responsable = fiche.proprietaire
      ? nomComplet(fiche.proprietaire.prenom, fiche.proprietaire.nom)
      : null;

    if (refusSurPersonne(contexte, perimetre, fiche)) {
      return { visible: false, motifs, bloquant, responsable };
    }

    const [echange] = fiche.activites;

    return {
      visible: true,
      id: fiche.id,
      prenom: fiche.prenom,
      nom: fiche.nom,
      motifs,
      bloquant,
      archive: fiche.archiveLe !== null,
      optOut: fiche.optOut,
      dernierEchange: echange
        ? {
            le: echange.dateActivite,
            par: echange.auteur ? nomComplet(echange.auteur.prenom, echange.auteur.nom) : null,
          }
        : null,
      dernierContactLe: fiche.dernierContactLe,
      creeLe: fiche.creeLe,
      responsable,
    };
  });
}

/**
 * Fiches qui ressemblent à celle qu'on saisit. Appelé par le formulaire
 * pendant la frappe : rien n'est écrit, et le résultat dit pour chacune si
 * elle bloque l'enregistrement ou ne fait qu'avertir.
 *
 * IL FAUT POUVOIR CRÉER UN CANDIDAT pour poser la question (audit I3) : sans
 * cette condition, n'importe quelle personne connectée sondait la base avec
 * un email ou un téléphone.
 */
export async function chercherDoublonsCandidat(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<CorrespondanceCandidat[]>> {
  const analyse = schemaRechercheDoublons.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refus) return refus;

  const { email, telephone, linkedinUrl, prenom, nom, idExclu } = analyse.data;

  return reussite(
    await trouverCorrespondances(
      {
        email,
        cleTelephone: cleTelephone(telephone),
        cleLinkedin: cleLinkedin(linkedinUrl),
        cleNom: prenom && nom ? cleNom(prenom, nom) : null,
      },
      contexte,
      idExclu,
    ),
  );
}

/** Champ du formulaire sous lequel afficher chaque motif de refus. */
const CHAMP_DU_MOTIF: Partial<Record<MotifRapprochement, string>> = {
  EMAIL: "email",
  TELEPHONE: "telephone",
  LINKEDIN: "linkedinUrl",
};

/**
 * Refuse l'écriture si une autre fiche partage une clé bloquante. Le message
 * nomme la personne et dit quand elle a été contactée, et par qui : c'est
 * l'information qui évite le second appel.
 */
async function verifierAbsenceDeDoublon(
  criteres: Omit<Criteres, "cleNom">,
  contexte: Contexte,
  idExclu?: string,
): Promise<EchecService | null> {
  const correspondances = await trouverCorrespondances({ ...criteres, cleNom: null }, contexte, idExclu);
  const doublon = correspondances.find((correspondance) => correspondance.bloquant);
  if (!doublon) return null;

  const erreurs: Record<string, string[]> = {};
  for (const motif of doublon.motifs.filter(motifBloquant)) {
    const champ = CHAMP_DU_MOTIF[motif];
    if (champ) erreurs[champ] = [messageChampEnDouble(doublon)];
  }

  return echec(messageDoublon(doublon), erreurs);
}

/**
 * Deux enregistrements simultanés du même candidat passent tous deux la
 * vérification ci-dessus ; c'est la contrainte d'unicité de la base qui
 * départage, et l'erreur technique devient un message lisible.
 */
function estDoublonEnBase(erreur: unknown): boolean {
  return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002";
}

const MESSAGE_DOUBLON_CONCURRENT =
  "Un candidat avec cet email, ce téléphone ou ce profil LinkedIn vient d'être enregistré par quelqu'un d'autre. Rechargez la page pour le retrouver.";

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Crée un candidat, avec son CV s'il est joint (lot 11b).
 *
 * LE CV ARRIVE DANS LA MÊME OPÉRATION que la fiche : le fichier est vérifié
 * avant toute écriture, rangé, puis fiche, document et journal sont écrits
 * dans UNE transaction. Si elle échoue — un doublon arrivé entre-temps, une
 * panne —, le fichier rangé est retiré par la seule porte prévue
 * (`retirerFichierOrphelin`, règle 16) : ni fiche sans le CV qu'on a déposé,
 * ni CV sans fiche.
 *
 * LE DROIT DE CRÉER UN CANDIDAT SUFFIT pour joindre son CV, comme au sourcing
 * éclair : le CV fait partie de la fiche (il la « valide »), et exiger le droit
 * de placement empêcherait un recruteur de créer un candidat complet.
 */
export async function creerCandidat(
  entree: unknown,
  contexte: Contexte,
  cv: FichierRecu | null = null,
  experiences: readonly unknown[] = [],
  options: { societeExigee?: boolean } = {},
): Promise<ResultatService<Candidat>> {
  const analyse = schemaCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refusDroit) return refusDroit;

  const verifie = cv ? verifierFichierDocument(cv) : null;
  if (verifie && !verifie.succes) return echec(`CV refusé : ${verifie.message}`);

  const {
    optOut,
    statut,
    source,
    leviers,
    sourceParId,
    coopteParUtilisateurId,
    coopteParCandidatId,
    coopteParNom,
    entite: entiteDemandee,
    ...reste
  } = analyse.data;
  const cles = clesDeDedoublonnage(reste);
  const refusNationalite = refusNationaliteAPreciser(reste.nationaliteCategorie, null);
  if (refusNationalite) return refusNationalite;
  // Une seule lecture de l'horloge : l'opposition et le délai saisi.
  const horodatage = new Date();

  // 11/12/2026 : la société qui porte le candidat (jamais le Groupe).
  const societe = await choisirSocieteDuCandidat(entiteDemandee, contexte, { exigee: options.societeExigee });
  if (!societe.succes) return societe;

  const doublon = await verifierAbsenceDeDoublon(
    { email: reste.email, cleTelephone: cles.cleTelephone, cleLinkedin: cles.cleLinkedin },
    contexte,
  );
  if (doublon) return doublon;

  // 09/12/2026 : la source (une source active), « Sourcé par » (qui crée,
  // sauf un Founder) et la cooptation — une seule vérification.
  const sourcing = await preparerSourceEtSourcePar(
    { source, sourceParId, coopteParUtilisateurId, coopteParCandidatId, coopteParNom },
    null,
    contexte,
  );
  if (!sourcing.succes) return sourcing;

  // Lot « Pré-remplissage » : le parcours lu dans le fichier et gardé à
  // l'écran, vérifié AVANT le dépôt — rien ne s'écrit si une ligne est fausse.
  const parcours = await preparerExperiencesDuNouveauCandidat(experiences);
  if (!parcours.succes) return parcours;

  // L'identifiant est fixé AVANT le dépôt : le dossier du fichier le porte.
  const candidatId = randomUUID().replaceAll("-", "");
  const documentId = verifie ? nouvelIdentifiantDocument() : null;
  // Lot 11a : la référence (« C-0142 ») est réservée avant le dépôt, car le
  // dossier de rangement la porte — le candidat n'existe pas encore.
  const numero = verifie && documentId ? await reserverNumeroCandidat() : null;
  const range =
    verifie && documentId && numero
      ? await rangerFichierCandidat(
          { id: candidatId, prenom: reste.prenom, nom: reste.nom, numero },
          documentId,
          verifie.donnees,
          { type: "CV" },
          contexte,
        )
      : null;

  try {
    const candidat = await db.$transaction(async (transaction) => {
      const cree = await transaction.candidat.create({
        data: {
          ...reste,
          ...cles,
          id: candidatId,
          entite: societe.donnees,
          ...(numero ? { numero } : {}),
          leviers: { create: leviers.map((levier) => ({ levier })) },
          ...(statut ? { statut } : {}),
          ...sourcing.donnees,
          optOut,
          optOutLe: optOut ? horodatage : null,
          // Le délai part du jour où il est saisi (`src/lib/disponibilite.ts`).
          delaiDisponibilitePoseLe: reste.delaiDisponibilite ? horodatage : null,
          // À défaut de choix explicite, le candidat est suivi par qui le saisit.
          proprietaireId: reste.proprietaireId ?? contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "CANDIDAT", cree.id, contexte);
      await parcours.donnees(transaction, cree.id, contexte);
      if (verifie && documentId && range) {
        await ecrireDocument(
          transaction,
          { documentId, candidatId, missionId: null, type: "CV", fichier: verifie.donnees, range },
          contexte,
        );
      }
      return cree;
    });
    return reussite(candidat);
  } catch (erreur) {
    if (range) await retirerFichierOrphelin(range.cle);
    if (estDoublonEnBase(erreur)) return echec(MESSAGE_DOUBLON_CONCURRENT);
    throw erreur;
  }
}

/**
 * Une société où ranger un candidat EXISTANT (11/12/2026) : une société de la
 * table, jamais le Groupe. Le droit est celui de la fiche (règle 15) ; le
 * vivier reste ouvert à tous (règle 17), la société n'en cloisonne rien.
 */
async function refusSocieteDuCandidat(code: string): Promise<EchecService | null> {
  const societe = await db.societe.findUnique({ where: { code }, select: { couvreLeGroupe: true } });
  if (!societe) return echec("Cette société n'existe pas.", { entite: ["Société inconnue."] });
  if (societe.couvreLeGroupe) {
    return echec("Le Groupe ne porte aucun candidat : choisissez une société.", {
      entite: ["Choisissez une société, pas le Groupe."],
    });
  }
  return null;
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Candidat>> {
  const analyse = schemaCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const lu = await db.candidat.findUnique({
    where: { id },
    include: { leviers: { select: { levier: true } } },
  });
  if (!lu) return echecIntrouvable("Ce candidat n'existe plus.");
  const { leviers: leviersActuels, ...actuel } = lu;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const {
    optOut,
    statut,
    source,
    leviers,
    sourceParId,
    coopteParUtilisateurId,
    coopteParCandidatId,
    coopteParNom,
    entite: entiteDemandee,
    ...reste
  } = analyse.data;
  // Absente (le formulaire ne la porte pas), la société reste celle de la fiche.
  const entite = entiteDemandee ?? actuel.entite;
  if (entite !== actuel.entite) {
    const refusSociete = await refusSocieteDuCandidat(entite);
    if (refusSociete) return refusSociete;
  }
  const sourcing = await preparerSourceEtSourcePar(
    { source, sourceParId, coopteParUtilisateurId, coopteParCandidatId, coopteParNom },
    actuel,
    contexte,
  );
  if (!sourcing.succes) return sourcing;
  // LOT 15 — ON N'EFFACE PAS CE QU'ON NE VOIT PAS : sans la case des
  // rémunérations en recrutement, une prétention DÉJÀ renseignée reste celle
  // de la base (le formulaire ne l'a pas montrée) ; une prétention vide se
  // saisit encore, l'EC1 l'exige.
  if (
    !remunerationRecrutementVisible(
      contexte,
      visibiliteFinanciere(contexte, await perimetreDe(contexte)),
      actuel,
      await ficheFinanciereDe(actuel),
    )
  ) {
    if (actuel.pretentionSalaireCentimes !== null) reste.pretentionSalaireCentimes = actuel.pretentionSalaireCentimes;
    if (actuel.pretentionTjm !== null) reste.pretentionTjm = actuel.pretentionTjm;
  }
  const cles = clesDeDedoublonnage(reste);
  const refusNationalite = refusNationaliteAPreciser(reste.nationaliteCategorie, actuel.nationaliteCategorie);
  if (refusNationalite) return refusNationalite;

  const doublon = await verifierAbsenceDeDoublon(
    { email: reste.email, cleTelephone: cles.cleTelephone, cleLinkedin: cles.cleLinkedin },
    contexte,
    id,
  );
  if (doublon) return doublon;

  try {
    const candidat = await db.$transaction(async (transaction) => {
      const modifie = await transaction.candidat.update({
        where: { id },
        data: {
          ...reste,
          ...cles,
          entite,
          ...poseDuDelai(reste.delaiDisponibilite, actuel, maintenant),
          // Absents (appel d'API partiel), statut et source restent inchangés.
          statut: statut ?? actuel.statut,
          ...sourcing.donnees,
          optOut,
          // La date d'opposition est une preuve : elle ne rajeunit pas à
          // chaque sauvegarde (même règle que pour les contacts).
          optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
        },
      });

      // Les leviers sont remplacés en bloc, comme le reste de la fiche.
      await transaction.levierCandidat.deleteMany({ where: { candidatId: id } });
      await transaction.levierCandidat.createMany({
        data: leviers.map((levier) => ({ candidatId: id, levier })),
      });

      await journaliserModification(
        transaction,
        "CANDIDAT",
        id,
        { ...actuel, leviers: texteLeviers(leviersActuels.map((ligne) => ligne.levier)) },
        { ...modifie, leviers: texteLeviers(leviers) },
        contexte,
      );
      return modifie;
    });
    return reussite(candidat);
  } catch (erreur) {
    if (estDoublonEnBase(erreur)) return echec(MESSAGE_DOUBLON_CONCURRENT);
    throw erreur;
  }
}

/**
 * COMPLÉTER UNE FICHE DEPUIS LA FENÊTRE D'UN BLOCAGE (lot « Débloquer en un
 * clic ») : la date de disponibilité qui manquait à l'EC1, la prétention, les
 * leviers… sans quitter la fenêtre. Mêmes garanties que la modification —
 * fiche relue en entier, droit sur la fiche, journal dans la transaction —
 * mais on n'écrit QUE ce qui arrive rempli : un champ vide n'efface rien, et
 * un levier s'AJOUTE à ceux de la fiche.
 */
export async function completerCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Candidat>> {

  const analyse = schemaCompletionCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lu = await db.candidat.findUnique({
    where: { id },
    include: { leviers: { select: { levier: true } } },
  });
  if (!lu) return echecIntrouvable("Ce candidat n'existe plus.");
  const { leviers: leviersLus, ...actuel } = lu;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const { leviers: leviersRecus, ...champs } = analyse.data;
  const donnees = Object.fromEntries(
    Object.entries(champs).filter(([, valeur]) => valeur !== null && valeur !== undefined),
  ) as Partial<Candidat>;
  const leviersActuels = leviersLus.map((ligne) => ligne.levier);
  const leviersAjoutes = leviersRecus.filter((levier) => !leviersActuels.includes(levier));

  if (Object.keys(donnees).length === 0 && leviersAjoutes.length === 0) {
    return echec("Rien à compléter : renseignez le champ avant d'enregistrer.");
  }

  // Une adresse ajoutée passe le dédoublonnage ordinaire : elle ne doit
  // appartenir à personne d'autre (lot 4).
  if (donnees.email) {
    const doublon = await verifierAbsenceDeDoublon(
      { email: donnees.email, cleTelephone: null, cleLinkedin: null },
      contexte,
      id,
    );
    if (doublon) return doublon;
  }

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id },
      data: { ...donnees, ...(donnees.delaiDisponibilite ? poseDuDelai(donnees.delaiDisponibilite, actuel, maintenant) : {}) },
    });
    if (leviersAjoutes.length > 0) {
      await transaction.levierCandidat.createMany({
        data: leviersAjoutes.map((levier) => ({ candidatId: id, levier })),
      });
    }
    await journaliserModification(
      transaction,
      "CANDIDAT",
      id,
      { ...actuel, leviers: texteLeviers(leviersActuels) },
      { ...modifie, leviers: texteLeviers([...leviersActuels, ...leviersAjoutes]) },
      contexte,
    );
    return modifie;
  });
  return reussite(candidat);
}

export async function changerStatutCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaStatutCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;
  // 23/12/2026 : « Recruté chez le client » ne se pose qu'en concluant un
  // recrutement chez un client (`conclureRecrutementClient`), jamais à la main.
  if (STATUTS_CANDIDAT_NON_SAISISSABLES.includes(analyse.data.statut) && analyse.data.statut !== actuel.statut) {
    return echecEtat("« Recruté chez le client » se pose en concluant le recrutement, depuis l'onglet Recrutement de Besoins & RT.");
  }

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id },
      data: { statut: analyse.data.statut },
    });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/**
 * LE STATUT DE LA PERSONNE, D'UN CLIC (lot E) : salarié en CDI ou en CDD,
 * freelance, porté, externe. Il s'écrit dans les champs qui existent déjà —
 * `typeContrat`, et `propositionContrat` quand une Propal l'a fixé (sinon le
 * statut affiché, celui de la Propal, ne suivrait pas) ; `contratTravail`
 * pour un salarié. Passer en CDI efface la fin et le motif d'un CDD, comme
 * la carte Contrat. Un autre statut ne touche pas au contrat de travail
 * (règle 5 : on n'efface pas ce qu'on ne remplace pas). La fin et le motif
 * d'un CDD restent exigés là où ils se saisissent (carte Contrat, L1242-12).
 */
export async function changerStatutPersonne(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaStatutPersonne.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const statut = analyse.data.statut;
  const type = statut === "SALARIE_CDI" || statut === "SALARIE_CDD" ? "SALARIE" : statut;
  const data: Prisma.CandidatUpdateInput = { typeContrat: type };
  if (actuel.propositionContrat && type !== "LES_DEUX") data.propositionContrat = type;
  if (statut === "SALARIE_CDI") Object.assign(data, { contratTravail: "CDI", cddFinLe: null, cddMotif: null });
  if (statut === "SALARIE_CDD") data.contratTravail = "CDD";

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/**
 * Archive un candidat. Ses positionnements, échanges et documents ne sont pas
 * archivés avec lui : l'historique d'un besoin doit continuer à montrer qui y
 * a été proposé.
 */
export async function archiverCandidat(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  return changerArchivage(
    "archiver",
    "CANDIDAT",
    {
      lire: () => db.candidat.findUnique({ where: { id } }),
      ecrire: (client, data) => client.candidat.update({ where: { id }, data }),
    },
    contexte,
    "Ce candidat n'existe plus.",
  );
}

export async function restaurerCandidat(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  return changerArchivage(
    "restaurer",
    "CANDIDAT",
    {
      lire: () => db.candidat.findUnique({ where: { id } }),
      ecrire: (client, data) => client.candidat.update({ where: { id }, data }),
    },
    contexte,
    "Ce candidat n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  Édition sur place (audit « moins de clics », 10/12/2026)
// -----------------------------------------------------------------------------

/**
 * Les champs d'un candidat qui se corrigent SUR PLACE, depuis la fiche ou la
 * liste. Jamais l'opposition, le porteur, « Sourcé par » ni une étape : ce sont
 * des décisions, qui ont leur geste. La prétention se tape en EUROS (salaire
 * brut annuel, TJM) et se range en centimes ici (règle 27).
 */
/**
 * UN SEUL CHAMP ÉCRIT, même droit et même journal que la fiche. La prétention
 * ne s'écrit que par qui la VOIT (règle 55) : on n'écrase pas ce qu'on ne voit
 * pas — le refus le dit, plutôt qu'un succès qui n'aurait rien changé.
 */
export async function modifierChampCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Candidat>> {
  const analyse = schemaChampCandidatSurPlace.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { champ, valeur: brute } = analyse.data;

  let colonne:
    | "titre"
    | "disponibleLe"
    | "delaiDisponibilite"
    | "localisation"
    | "nationaliteCategorie"
    | "autorisationTravail"
    | "pretentionSalaireCentimes"
    | "pretentionTjm"
    | "entite"
    | "typeAcquisition";
  let valeur: string | Date | number | null;
  if (champ === "entite") {
    // Une société de la table, jamais le Groupe ; jamais vide.
    colonne = "entite";
    valeur = brute.trim();
    if (!valeur) return echec("Choisissez une société.", { entite: ["Quelle société ?"] });
    const refusSociete = await refusSocieteDuCandidat(valeur);
    if (refusSociete) return refusSociete;
  } else if (champ === "typeAcquisition") {
    // Jamais vide : « Non précisé » est une valeur, pas une absence.
    colonne = "typeAcquisition";
    const lue = schemaCandidat.shape.typeAcquisition.safeParse(brute);
    if (!lue.success) return echecValidation(lue.error);
    valeur = lue.data ?? "NON_PRECISE";
  } else if (champ === "pretentionSalaire") {
    colonne = "pretentionSalaireCentimes";
    const montant = brute.trim() === "" ? null : lireMontantCentimes(brute);
    valeur = montant;
    if (brute.trim() !== "" && (montant === null || montant < 0 || montant > 2_000_000_000)) {
      return echec("Montant illisible : tapez un salaire brut annuel en euros (45 000).", { [champ]: ["Montant illisible."] });
    }
  } else {
    colonne = champ;
    const lue = schemaCandidat.shape[
      champ as
        | "titre"
        | "disponibleLe"
        | "delaiDisponibilite"
        | "localisation"
        | "nationaliteCategorie"
        | "autorisationTravail"
        | "pretentionTjm"
    ].safeParse(brute);
    if (!lue.success) return echecValidation(lue.error);
    valeur = (lue.data as string | Date | number | null) ?? null;
  }

  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel || actuel.supprimeLe) return echecIntrouvable("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  if (colonne === "nationaliteCategorie") {
    const refusNationalite = refusNationaliteAPreciser(valeur as string | null, actuel.nationaliteCategorie);
    if (refusNationalite) return refusNationalite;
  }

  if (
    (colonne === "pretentionSalaireCentimes" || colonne === "pretentionTjm") &&
    !remunerationRecrutementVisible(
      contexte,
      visibiliteFinanciere(contexte, await perimetreDe(contexte)),
      actuel,
      await ficheFinanciereDe(actuel),
    )
  ) {
    return echecDroit("La prétention de ce candidat est réservée : vous ne pouvez pas la modifier.");
  }

  const avant = actuel[colonne];
  const identiques =
    avant instanceof Date && valeur instanceof Date ? avant.getTime() === valeur.getTime() : avant === valeur;
  if (identiques) return reussite(actuel);

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id },
      data: {
        [colonne]: valeur,
        ...(colonne === "delaiDisponibilite" ? poseDuDelai(valeur as string | null, actuel, maintenant) : {}),
      },
    });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/**
 * Le jour de saisie d'un délai de disponibilité (29/12/2026) : posé quand le
 * délai CHANGE, gardé quand il est inchangé (la date indicative ne glisse pas
 * à chaque sauvegarde), retiré avec lui. Absent de la demande : rien ne bouge.
 */
export function poseDuDelai(
  delai: string | null | undefined,
  actuel: { delaiDisponibilite: string | null; delaiDisponibilitePoseLe: Date | null } | null,
  maintenant: Date,
): { delaiDisponibilitePoseLe?: Date | null } {
  if (delai === undefined) return {};
  if (delai === null) return { delaiDisponibilitePoseLe: null };
  if (actuel && actuel.delaiDisponibilite === delai && actuel.delaiDisponibilitePoseLe) return {};
  return { delaiDisponibilitePoseLe: maintenant };
}

/** Le refus de la règle ci-dessus (`nationaliteAPreciserRefusee`), en message de service. */
export function refusNationaliteAPreciser(
  demandee: string | null | undefined,
  actuelle: string | null,
): EchecService | null {
  if (!nationaliteAPreciserRefusee(demandee, actuelle)) return null;
  return echec(MESSAGE_NATIONALITE_A_PRECISER, { nationaliteCategorie: ["Choisissez Française, UE ou Hors UE."] });
}
