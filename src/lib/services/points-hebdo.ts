/**
 * =============================================================================
 *  Service — Le point hebdo (lot 10f)
 * =============================================================================
 *  Un point par personne et par semaine (du lundi au dimanche, la semaine de
 *  la grille d'activité). La personne écrit ses réussites, ses blocages et
 *  ses priorités face aux chiffres de sa semaine ; son n+1 commente et valide.
 *
 *  QUI VOIT UN POINT : la personne, et toute sa ligne hiérarchique — ceux
 *  au-dessus d'elle dans l'organigramme, jusqu'au sommet. Jamais un pair,
 *  jamais une autre branche. C'est la PYRAMIDE qui décide, pas la portée de
 *  l'habilitation : une portée « groupe » ouvre les affaires de tout le
 *  monde, elle n'ouvre pas le point d'un autre Founder.
 *
 *  QUI VALIDE : le n+1 ; quiconque est plus haut dans la ligne peut valider à
 *  sa place (« validé par X, à la place de Y ») ; un n+1 désactivé cède la
 *  place au suivant actif (`src/lib/point-hebdo.ts`). Qui est au sommet
 *  remplit son point, que personne ne valide.
 *
 *  LES CHIFFRES NE SE CALCULENT PAS ICI (règle 21) : ce sont les cases de la
 *  grille d'activité (`lireCasesDesSemaines`, `tableau-de-bord.ts`), le même
 *  code, et les faits marquants viennent des clauses d'`indicateurs.ts`. À
 *  l'ENVOI, chiffres et faits sont FIGÉS dans le point : l'historique montre
 *  ce qu'on savait ce jour-là (trace ISO 9001).
 *
 *  RIEN NE SE RÉVEILLE (règle 20) : aucune ligne n'est créée d'avance, le
 *  retard se calcule à l'affichage, le rappel est une ligne de « Ma journée ».
 * =============================================================================
 */

import { db } from "@/lib/db";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { PORTEE_GROUPE } from "@/lib/entite";
import {
  filtreBesoins,
  filtreComptes,
  filtreMissions,
  filtrePerimetrePositionnement,
  intersection,
  type Perimetre,
} from "@/lib/perimetre";
import { bornesPeriode, estDebutDePeriode, libellePeriode, periodePrecedente } from "@/lib/periodes";
import {
  ascendantsDe,
  echeanceDuPoint,
  envoiOuvert,
  etatDuPoint,
  ouvertureDeLEnvoi,
  presentLaSemaine,
  roleDansLaLigne,
  semaineDe,
  semaineEcoulee,
  semainesEcoulees,
  validateurAttendu,
  type MaillonPyramide,
} from "@/lib/point-hebdo";
import {
  ETATS_POINT_HEBDO,
  FAITS_MARQUANTS,
  MOTIFS_CLOTURE_BESOIN,
  MOTIFS_NON_CONCERNE,
  MOTIFS_REFUS,
  libelle,
  type EtatPointHebdo,
  type FaitMarquant,
  type StatutPointHebdo,
} from "@/lib/referentiels";
import { etatCase, type EtatCase } from "@/lib/rythme";
import { nomComplet } from "@/lib/utils";
import {
  schemaCommentairePoint,
  schemaDesignationPoint,
  schemaNonConcerne,
  schemaPointDe,
  schemaReouverturePoint,
  schemaTextesPoint,
} from "@/lib/validations";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  contexteSysteme,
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
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { lireFaitsMarquants, type FaitMarquantBrut } from "@/lib/services/indicateurs";
import { journaliserCreation, journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import {
  INDICATEURS_GRILLE,
  LIBELLES_GRILLE,
  lireCasesDesSemaines,
  lirePyramide,
  type CaseGrille,
  type IndicateurGrille,
} from "@/lib/services/tableau-de-bord";

/** Combien de semaines l'historique d'une personne remonte. */
export const SEMAINES_D_HISTORIQUE = 8;

// -----------------------------------------------------------------------------
//  Les personnes : la pyramide, désactivés compris, et leur présence
// -----------------------------------------------------------------------------

type FichePersonne = MaillonPyramide & {
  prenom: string;
  nom: string;
  intitulePoste: string | null;
  creeLe: Date;
  modifieLe: Date;
};

/**
 * Toute l'organisation en une requête. Les DÉSACTIVÉS y restent : leurs
 * points passés restent visibles de leur ligne, et un n+1 désactivé doit être
 * reconnu comme tel pour céder la validation au suivant (règle 31).
 */
async function lireOrganisation() {
  const fiches: FichePersonne[] = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      intitulePoste: true,
      responsableId: true,
      actif: true,
      creeLe: true,
      modifieLe: true,
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const parId = new Map(fiches.map((fiche) => [fiche.id, fiche]));
  const enfants = new Map<string, FichePersonne[]>();
  for (const fiche of fiches) {
    if (!fiche.responsableId) continue;
    enfants.set(fiche.responsableId, [...(enfants.get(fiche.responsableId) ?? []), fiche]);
  }
  /** Une personne et tout ce qui est sous elle, désactivés compris, en profondeur d'abord. */
  const descendance = (id: string): { fiche: FichePersonne; profondeur: number }[] => {
    const ordre: { fiche: FichePersonne; profondeur: number }[] = [];
    const vus = new Set<string>();
    const parcourir = (courant: string, profondeur: number) => {
      const fiche = parId.get(courant);
      if (!fiche || vus.has(courant) || profondeur > 10) return;
      vus.add(courant);
      ordre.push({ fiche, profondeur });
      for (const enfant of enfants.get(courant) ?? []) parcourir(enfant.id, profondeur + 1);
    };
    parcourir(id, 0);
    return ordre;
  };
  return { parId, descendance };
}

/**
 * QUAND UNE PERSONNE A-T-ELLE ÉTÉ DÉSACTIVÉE ? La fiche ne garde pas la date :
 * c'est le JOURNAL qui la porte, écrit dans la même transaction que la
 * désactivation (règle 9) — `actif : vrai → faux`. Une fiche désactivée sans
 * trace (jeu de démonstration, reprise) se rabat sur sa dernière
 * modification : au pire, un point de plus est dû, jamais un de moins.
 */
async function datesDeDesactivation(fiches: readonly FichePersonne[]): Promise<Map<string, Date>> {
  const inactifs = fiches.filter((fiche) => !fiche.actif);
  if (inactifs.length === 0) return new Map();
  const lignes = await db.journalModification.findMany({
    where: {
      objet: "UTILISATEUR",
      champ: "actif",
      nouvelleValeur: "false",
      objetId: { in: inactifs.map((fiche) => fiche.id) },
    },
    select: { objetId: true, creeLe: true },
    orderBy: { creeLe: "asc" },
  });
  const dates = new Map<string, Date>();
  for (const fiche of inactifs) dates.set(fiche.id, fiche.modifieLe);
  // La plus RÉCENTE désactivation l'emporte : on peut partir, revenir, repartir.
  for (const ligne of lignes) dates.set(ligne.objetId, ligne.creeLe);
  return dates;
}

function presenceDe(fiche: FichePersonne, desactivations: ReadonlyMap<string, Date>) {
  return { arriveeLe: fiche.creeLe, desactiveLe: fiche.actif ? null : (desactivations.get(fiche.id) ?? fiche.modifieLe) };
}

/** La personne elle-même, ou quelqu'un au-dessus d'elle dans sa ligne. */
function voitLePointDe(moi: string, personneId: string, parId: ReadonlyMap<string, MaillonPyramide>): boolean {
  return moi === personneId || ascendantsDe(personneId, parId).includes(moi);
}

const REFUS_VISIBILITE =
  "Ce point hebdo n'est visible que de la personne et de sa ligne hiérarchique.";

// -----------------------------------------------------------------------------
//  Les chiffres : les cases de la grille, vivantes ou figées
// -----------------------------------------------------------------------------

export type ChiffrePoint = {
  indicateur: IndicateurGrille;
  libelle: string;
  valeur: number;
  dontProspects: number | null;
  compare: number;
  objectif: number | null;
  objectifDerive: boolean;
  prospectsSeulement: boolean;
  etat: EtatCase;
  valeurPrecedente: number | null;
};

/**
 * Lit, en UNE fois, les cases de la grille pour une personne et un ensemble
 * de semaines passées ou en cours. Le périmètre est celui des CHIFFRES de qui
 * regarde (sans les accès partagés, règle 32), restreint à la personne :
 * exactement ce que fait la grille.
 */
async function lecteurDeCases(
  contexte: Contexte,
  personneId: string,
  semaines: readonly string[],
  maintenant: Date,
) {
  const courante = semaineDe(maintenant);
  const uniques = [...new Set(semaines)].filter((cle) => cle <= courante).sort();
  if (uniques.length === 0) return null;
  const [perimetreChiffres, pyramide] = await Promise.all([
    perimetreDe(contexte, { partages: false }),
    lirePyramide(),
  ]);
  const perimetre = intersection(perimetreChiffres, [personneId]);
  const lire = await lireCasesDesSemaines({
    perimetre,
    semaines: uniques.map((cle) => {
      const { debut, fin } = bornesPeriode(cle, "SEMAINE");
      return { cle, debut, fin, courante: cle === courante };
    }),
    idsObjectifs: pyramide.cascade(personneId).map((ligne) => ligne.id),
    n1Directs: pyramide.n1Directs,
    portee: PORTEE_GROUPE,
    maintenant,
  });
  return { lire, perimetre };
}

function chiffresVivants(
  lire: (personneId: string, indicateur: IndicateurGrille, semaine: string) => CaseGrille,
  personneId: string,
  semaine: string,
): ChiffrePoint[] {
  const precedente = periodePrecedente(semaine, "SEMAINE");
  return INDICATEURS_GRILLE.map((indicateur) => {
    const cellule = lire(personneId, indicateur, semaine);
    let valeurPrecedente: number | null = null;
    try {
      valeurPrecedente = lire(personneId, indicateur, precedente).valeur;
    } catch {
      valeurPrecedente = null;
    }
    return {
      indicateur,
      libelle: LIBELLES_GRILLE[indicateur],
      valeur: cellule.valeur ?? 0,
      dontProspects: cellule.dontProspects,
      compare: cellule.compare ?? cellule.valeur ?? 0,
      objectif: cellule.objectif,
      objectifDerive: cellule.objectifDerive,
      prospectsSeulement: cellule.prospectsSeulement,
      etat: cellule.etat,
      valeurPrecedente,
    };
  });
}

type LigneChiffreFige = {
  indicateur: string;
  valeur: number;
  dontProspects: number | null;
  compare: number | null;
  objectifCentiemes: number | null;
  objectifDerive: boolean;
  prospectsSeulement: boolean;
  valeurPrecedente: number | null;
};

/**
 * Les chiffres FIGÉS d'un point envoyé, dans l'ordre de la grille. L'état
 * se rejuge sur la semaine entière (prorata 1) : on lit un point une fois la
 * semaine finie.
 */
function chiffresFiges(lignes: readonly LigneChiffreFige[]): ChiffrePoint[] {
  const parIndicateur = new Map(lignes.map((ligne) => [ligne.indicateur, ligne]));
  return INDICATEURS_GRILLE.flatMap((indicateur) => {
    const ligne = parIndicateur.get(indicateur);
    if (!ligne) return [];
    const compare = ligne.compare ?? ligne.valeur;
    const objectif = ligne.objectifCentiemes === null ? null : ligne.objectifCentiemes / 100;
    return [
      {
        indicateur,
        libelle: LIBELLES_GRILLE[indicateur],
        valeur: ligne.valeur,
        dontProspects: ligne.dontProspects,
        compare,
        objectif,
        objectifDerive: ligne.objectifDerive,
        prospectsSeulement: ligne.prospectsSeulement,
        etat: etatCase(compare, objectif, 1),
        valeurPrecedente: ligne.valeurPrecedente,
      },
    ];
  });
}

/** « objectifs 6/7 » : les indicateurs qui avaient un objectif, et ceux qui l'ont atteint. */
export function scoreDesObjectifs(chiffres: readonly ChiffrePoint[]): { atteints: number; total: number } {
  const avecObjectif = chiffres.filter((chiffre) => chiffre.objectif !== null && chiffre.objectif > 0);
  return {
    atteints: avecObjectif.filter((chiffre) => chiffre.compare >= (chiffre.objectif ?? 0)).length,
    total: avecObjectif.length,
  };
}

// -----------------------------------------------------------------------------
//  Les faits marquants : des liens vers des fiches
// -----------------------------------------------------------------------------

export type FaitAffiche = {
  type: FaitMarquant;
  etiquette: string;
  date: Date;
  /** `null` quand la fiche est hors du périmètre de qui regarde. */
  texte: string | null;
  lien: string | null;
  motif: string | null;
};

/**
 * Donne un nom et un lien à chaque fait, en relisant les fiches DANS LE
 * PÉRIMÈTRE DE QUI REGARDE. Un fait figé reste listé même si sa fiche a été
 * archivée depuis — une fiche archivée se lit encore (règle 8). Une fiche que
 * le lecteur ne voit pas est annoncée, pas nommée.
 */
async function decrireFaits(faits: readonly FaitMarquantBrut[], perimetre: Perimetre): Promise<FaitAffiche[]> {
  const ids = (objet: FaitMarquantBrut["objet"]) => faits.filter((f) => f.objet === objet).map((f) => f.ficheId);
  const [besoins, positionnements, missions, comptes] = await Promise.all([
    db.besoin.findMany({
      where: { id: { in: ids("BESOIN") }, ...filtreBesoins(perimetre) },
      select: { id: true, titre: true, numero: true, statut: true, compte: { select: { nom: true } } },
    }),
    db.positionnement.findMany({
      where: { id: { in: ids("POSITIONNEMENT") }, ...filtrePerimetrePositionnement(perimetre) },
      select: {
        id: true,
        besoinId: true,
        candidat: { select: { prenom: true, nom: true } },
        besoin: { select: { titre: true, compte: { select: { nom: true } } } },
      },
    }),
    db.mission.findMany({
      where: { id: { in: ids("MISSION") }, ...filtreMissions(perimetre) },
      select: { id: true, candidat: { select: { prenom: true, nom: true } }, compte: { select: { nom: true } } },
    }),
    db.compte.findMany({
      where: { id: { in: ids("COMPTE") }, ...filtreComptes(perimetre) },
      select: { id: true, nom: true },
    }),
  ]);
  const besoinParId = new Map(besoins.map((b) => [b.id, b]));
  const positionnementParId = new Map(positionnements.map((p) => [p.id, p]));
  const missionParId = new Map(missions.map((m) => [m.id, m]));
  const compteParId = new Map(comptes.map((c) => [c.id, c]));

  return faits.map((fait) => {
    const base = {
      type: fait.type,
      etiquette: libelle(FAITS_MARQUANTS, fait.type),
      date: fait.date,
      motif:
        fait.type === "RT_PERDU"
          ? libelle(MOTIFS_REFUS, fait.motif)
          : fait.type === "BESOIN_CLOS"
            ? libelle(MOTIFS_CLOTURE_BESOIN, fait.motif)
            : null,
    };
    const masque = { ...base, texte: null, lien: null };
    switch (fait.objet) {
      case "BESOIN": {
        const besoin = besoinParId.get(fait.ficheId);
        if (!besoin) return masque;
        const chez = besoin.compte?.nom ? ` chez ${besoin.compte.nom}` : "";
        return {
          ...base,
          texte:
            fait.type === "BESOIN_CLOS"
              ? `${besoin.titre}${chez} — ${besoin.statut === "PERDU" ? "perdu" : "abandonné"}`
              : `${besoin.titre}${chez}`,
          lien: `/besoins/${besoin.id}`,
        };
      }
      case "POSITIONNEMENT": {
        const positionnement = positionnementParId.get(fait.ficheId);
        if (!positionnement) return masque;
        const candidat = nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom);
        const compte = positionnement.besoin.compte?.nom ?? "le client";
        return {
          ...base,
          texte:
            fait.type === "R_PLUS"
              ? `${compte} retient ${candidat} (${positionnement.besoin.titre})`
              : `${candidat} non retenu chez ${compte} (${positionnement.besoin.titre})`,
          lien: `/besoins/${positionnement.besoinId}`,
        };
      }
      case "MISSION": {
        const mission = missionParId.get(fait.ficheId);
        if (!mission) return masque;
        return {
          ...base,
          texte: `Démarrage de ${nomComplet(mission.candidat.prenom, mission.candidat.nom)} chez ${mission.compte.nom}`,
          lien: `/missions/${mission.id}`,
        };
      }
      case "COMPTE": {
        const compte = compteParId.get(fait.ficheId);
        if (!compte) return masque;
        return { ...base, texte: `Ouverture du compte ${compte.nom}`, lien: `/comptes/${compte.id}` };
      }
    }
  });
}

// -----------------------------------------------------------------------------
//  Lecture d'un point
// -----------------------------------------------------------------------------

const INCLURE_NOMS = {
  chiffres: true,
  faits: true,
  validePar: { select: { prenom: true, nom: true } },
  valideALaPlaceDe: { select: { prenom: true, nom: true } },
  commentePar: { select: { prenom: true, nom: true } },
  nonConcernePar: { select: { prenom: true, nom: true } },
  rouvertPar: { select: { prenom: true, nom: true } },
} as const;

const nomOuVide = (personne: { prenom: string; nom: string } | null | undefined) =>
  personne ? nomComplet(personne.prenom, personne.nom) : null;

/**
 * Le point d'une personne pour une semaine — le sien par défaut, la semaine
 * écoulée par défaut. Rend aussi, pour l'écran : l'équipe de QUI REGARDE avec
 * l'état de chacun cette semaine-là, l'historique de la personne, et les
 * gestes permis.
 */
export async function lirePointHebdo(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaDesignationPoint.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const moi = contexte.utilisateurId;
  if (!moi) return echecDroit("Personne n'est connecté.");

  const personneId = analyse.data.personneId ?? moi;
  const semaine = analyse.data.semaine ?? semaineEcoulee(maintenant);
  if (!estDebutDePeriode(semaine, "SEMAINE")) return echec("La semaine doit commencer un lundi.");
  if (semaine > semaineDe(maintenant)) return echec("Une semaine à venir n'a pas encore de point.");

  const organisation = await lireOrganisation();
  const fiche = organisation.parId.get(personneId);
  if (!fiche) return echecIntrouvable("Cette personne n'existe pas.");
  if (!voitLePointDe(moi, personneId, organisation.parId)) return echecDroit(REFUS_VISIBILITE);

  const maDescendance = organisation.descendance(moi);
  await envoyerLesPointsEchus([fiche, ...maDescendance.map((ligne) => ligne.fiche)], maintenant);
  const [parametres, desactivations] = await Promise.all([
    lireParametresPilotage(),
    datesDeDesactivation([fiche, ...maDescendance.map((ligne) => ligne.fiche)]),
  ]);
  const jour = parametres.jourPointHebdo;
  const presence = presenceDe(fiche, desactivations);

  const semainesHistorique = semainesEcoulees(maintenant, SEMAINES_D_HISTORIQUE).filter((cle) =>
    presentLaSemaine(cle, presence),
  );
  const [point, historiquePoints, pointsEquipe] = await Promise.all([
    db.pointHebdo.findUnique({
      where: { utilisateurId_semaine: { utilisateurId: personneId, semaine } },
      include: INCLURE_NOMS,
    }),
    db.pointHebdo.findMany({
      where: { utilisateurId: personneId, semaine: { in: semainesHistorique } },
      include: { chiffres: true },
    }),
    db.pointHebdo.findMany({
      where: { semaine, utilisateurId: { in: maDescendance.map((ligne) => ligne.fiche.id) } },
      select: { utilisateurId: true, statut: true },
    }),
  ]);

  // LES CASES VIVANTES, en une seule lecture : la semaine du point et la
  // précédente s'il n'est pas figé, et chaque semaine non figée de l'historique.
  const figees = new Map(historiquePoints.filter((p) => p.chiffresArretesLe).map((p) => [p.semaine, p]));
  const aLire = [
    ...(point?.chiffresArretesLe ? [] : [semaine, periodePrecedente(semaine, "SEMAINE")]),
    ...semainesHistorique.filter((cle) => !figees.has(cle)),
  ];
  const lecteur = await lecteurDeCases(contexte, personneId, aLire, maintenant);

  const chiffres = point?.chiffresArretesLe
    ? chiffresFiges(point.chiffres)
    : lecteur
      ? chiffresVivants(lecteur.lire, personneId, semaine)
      : [];

  // Les faits : figés avec les chiffres ; sinon lus dans le périmètre de qui
  // regarde, restreint à la personne — comme ses chiffres.
  const perimetreFiches = await perimetreDe(contexte);
  const { debut, fin } = bornesPeriode(semaine, "SEMAINE");
  const faitsBruts: FaitMarquantBrut[] = point?.chiffresArretesLe
    ? point.faits.map((fait) => ({
        type: fait.type as FaitMarquant,
        objet: fait.objet as FaitMarquantBrut["objet"],
        ficheId: fait.ficheId,
        date: fait.date,
        motif: fait.motif,
      }))
    : await lireFaitsMarquants(lecteur?.perimetre ?? intersection(await perimetreDe(contexte, { partages: false }), [personneId]), {
        debut,
        fin,
        personneId,
      });
  const faits = await decrireFaits(faitsBruts, perimetreFiches);

  const statut = (point?.statut ?? null) as StatutPointHebdo | null;
  const etat = etatDuPoint({ statut, semaine, jourPointHebdo: jour, maintenant, presence });
  const ascendants = ascendantsDe(personneId, organisation.parId);
  const attendu = validateurAttendu(ascendants, organisation.parId);
  const role = roleDansLaLigne(moi, personneId, organisation.parId);
  const estMoi = moi === personneId;
  const lectureSeule = Boolean(contexte.observateur);
  const peutRemplir = estMoi && !lectureSeule && aLaPermission(contexte, "POINT_HEBDO_REMPLIR") && etat !== "HORS_PERIODE";
  const peutAgir = role.peutValider && !lectureSeule && aLaPermission(contexte, "POINT_HEBDO_VALIDER");

  const historique = semainesHistorique.map((cle) => {
    const figee = figees.get(cle);
    const liste = figee?.chiffresArretesLe
      ? chiffresFiges(figee.chiffres)
      : lecteur
        ? chiffresVivants(lecteur.lire, personneId, cle)
        : [];
    const statutSemaine = (historiquePoints.find((p) => p.semaine === cle)?.statut ?? null) as StatutPointHebdo | null;
    return {
      semaine: cle,
      libelle: libellePeriode(cle, "SEMAINE"),
      etat: etatDuPoint({ statut: statutSemaine, semaine: cle, jourPointHebdo: jour, maintenant, presence }),
      score: scoreDesObjectifs(liste),
    };
  });

  const statutsEquipe = new Map(pointsEquipe.map((p) => [p.utilisateurId, p.statut as StatutPointHebdo]));
  const equipe = maDescendance
    .map(({ fiche: membre, profondeur }) => ({
      id: membre.id,
      nom: nomComplet(membre.prenom, membre.nom),
      poste: membre.intitulePoste,
      profondeur,
      actif: membre.actif,
      etat: etatDuPoint({
        statut: statutsEquipe.get(membre.id) ?? null,
        semaine,
        jourPointHebdo: jour,
        maintenant,
        presence: presenceDe(membre, desactivations),
      }),
    }))
    // Qui n'était pas là cette semaine n'a pas de ligne : ni dû, ni retard.
    .filter((ligne) => ligne.etat !== "HORS_PERIODE" || ligne.id === personneId);

  const responsable = fiche.responsableId ? organisation.parId.get(fiche.responsableId) : null;
  const ficheAttendu = attendu ? organisation.parId.get(attendu) : null;

  return reussite({
    personne: {
      id: fiche.id,
      nom: nomComplet(fiche.prenom, fiche.nom),
      prenom: fiche.prenom,
      poste: fiche.intitulePoste,
      actif: fiche.actif,
      responsable: responsable ? nomComplet(responsable.prenom, responsable.nom) : null,
    },
    semaine: {
      cle: semaine,
      libelle: libellePeriode(semaine, "SEMAINE"),
      debut,
      fin,
      precedente: periodePrecedente(semaine, "SEMAINE"),
      suivante: semaine < semaineDe(maintenant) ? bornesSuivante(semaine) : null,
      echeance: echeanceDuPoint(semaine, jour),
      ouvertureEnvoi: ouvertureDeLEnvoi(semaine),
      envoiOuvert: envoiOuvert(semaine, maintenant),
      jourPointHebdo: jour,
    },
    etat,
    estMoi,
    point: point
      ? {
          statut: point.statut as StatutPointHebdo,
          reussites: point.reussites,
          blocages: point.blocages,
          priorites: point.priorites,
          envoyeLe: point.envoyeLe,
          chiffresArretesLe: point.chiffresArretesLe,
          envoiAutomatique: point.envoiAutomatique,
          commentaire: point.commentaire,
          commentePar: nomOuVide(point.commentePar),
          valideLe: point.valideLe,
          validePar: nomOuVide(point.validePar),
          valideALaPlaceDe: nomOuVide(point.valideALaPlaceDe),
          // Le motif est facultatif depuis le 07/12/2026 : c'est le STATUT qui
          // dit « non concerné ».
          nonConcerne: point.statut === "NON_CONCERNE"
            ? {
                motif: point.nonConcerneMotif ? libelle(MOTIFS_NON_CONCERNE, point.nonConcerneMotif) : null,
                precision: point.nonConcernePrecision,
                par: nomOuVide(point.nonConcernePar),
              }
            : null,
          reouverture: point.rouvertLe
            ? { le: point.rouvertLe, par: nomOuVide(point.rouvertPar), motif: point.motifReouverture }
            : null,
        }
      : null,
    chiffres,
    chiffresFiges: Boolean(point?.chiffresArretesLe),
    score: scoreDesObjectifs(chiffres),
    faits,
    validateur: ficheAttendu ? nomComplet(ficheAttendu.prenom, ficheAttendu.nom) : null,
    aLaPlaceDe: role.aLaPlaceDe ? nomOuVide(organisation.parId.get(role.aLaPlaceDe)) : null,
    gestes: {
      ecrire: peutRemplir && (statut === null || statut === "A_REMPLIR" || statut === "REMPLI"),
      envoyer: peutRemplir && (statut === null || statut === "A_REMPLIR") && envoiOuvert(semaine, maintenant),
      commenter: peutAgir && statut === "REMPLI",
      valider: peutAgir && statut === "REMPLI",
      rouvrir: peutAgir && statut === "VALIDE",
      declarerNonConcerne: peutAgir && (statut === null || statut === "A_REMPLIR") && etat !== "HORS_PERIODE",
      annulerNonConcerne: peutAgir && statut === "NON_CONCERNE",
    },
    historique,
    equipe,
  });
}

function bornesSuivante(semaine: string): string {
  const { fin } = bornesPeriode(semaine, "SEMAINE");
  return semaineDe(new Date(fin.getTime() + 1));
}

export type PointHebdoLu = Extract<Awaited<ReturnType<typeof lirePointHebdo>>, { succes: true }>["donnees"];

// -----------------------------------------------------------------------------
//  Écritures de la personne
// -----------------------------------------------------------------------------

/** Vérifications communes à ce que la personne écrit sur SON point. */
async function preparerMonPoint(
  contexte: Contexte,
  semaine: string,
  maintenant: Date,
): Promise<EchecService | { moi: string; actuel: Awaited<ReturnType<typeof lirePointExistant>> }> {
  const refus = exigerPermission(contexte, "POINT_HEBDO_REMPLIR");
  if (refus) return refus;
  const moi = contexte.utilisateurId;
  if (!moi) return echecDroit("Personne n'est connecté.");
  if (!estDebutDePeriode(semaine, "SEMAINE")) return echec("La semaine doit commencer un lundi.");
  if (semaine > semaineDe(maintenant)) return echec("Une semaine à venir n'a pas encore de point.");

  const fiche = await db.utilisateur.findUnique({
    where: { id: moi },
    select: { id: true, prenom: true, nom: true, intitulePoste: true, responsableId: true, actif: true, creeLe: true, modifieLe: true },
  });
  if (!fiche) return echecIntrouvable("Votre fiche est introuvable.");
  if (!presentLaSemaine(semaine, presenceDe(fiche, new Map()))) {
    return echecEtat("Vous n'étiez pas encore arrivé cette semaine-là : elle n'appelle pas de point.");
  }

  const actuel = await lirePointExistant(moi, semaine);
  if (actuel?.statut === "VALIDE") {
    // Lot « Blocages d'administration » : on NOMME à qui demander — qui l'a
    // validé, sinon le responsable. Seule la ligne rouvre (`rouvrirPoint`).
    const [valideur, responsable] = await Promise.all([
      actuel.valideParId ? db.utilisateur.findUnique({ where: { id: actuel.valideParId }, select: { prenom: true, nom: true, actif: true } }) : null,
      fiche.responsableId ? db.utilisateur.findUnique({ where: { id: fiche.responsableId }, select: { prenom: true, nom: true, actif: true } }) : null,
    ]);
    const nomme = valideur?.actif ? valideur : responsable?.actif ? responsable : null;
    const aQui = nomme ? `${nomComplet(nomme.prenom, nomme.nom)}, ${nomme === valideur ? "qui l'a validé" : "votre responsable"}` : undefined;
    return avecManques(
      echecEtat("Ce point est validé : il est verrouillé. Demandez à votre responsable de le rouvrir."),
      await resoudreManques([manque("POINT_HEBDO_VALIDE", "la réouverture de ce point, validé", aQui ? { aQui } : {})], contexte),
    );
  }
  if (actuel?.statut === "NON_CONCERNE") {
    return echecEtat("Votre responsable a déclaré cette semaine « non concernée » : elle n'appelle pas de point.");
  }
  return { moi, actuel };
}

function lirePointExistant(utilisateurId: string, semaine: string) {
  return db.pointHebdo.findUnique({ where: { utilisateurId_semaine: { utilisateurId, semaine } } });
}

/**
 * ENREGISTRER sans envoyer : le brouillon d'un point à remplir, ou une
 * correction d'un point envoyé et pas encore validé. Les chiffres, eux, ne
 * bougent pas : ils sont figés au premier envoi.
 */
export async function enregistrerMonPoint(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaTextesPoint.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { semaine, reussites, blocages, priorites } = analyse.data;

  const pret = await preparerMonPoint(contexte, semaine, maintenant);
  if ("succes" in pret) return pret;
  const textes = { reussites: reussites ?? null, blocages: blocages ?? null, priorites: priorites ?? null };

  const point = await db.$transaction(async (transaction) => {
    if (!pret.actuel) {
      const cree = await transaction.pointHebdo.create({
        data: { utilisateurId: pret.moi, semaine, statut: "A_REMPLIR", ...textes },
      });
      await journaliserCreation(transaction, "POINT_HEBDO", cree.id, contexte);
      await journaliserModification(transaction, "POINT_HEBDO", cree.id, {}, cree, contexte);
      return cree;
    }
    // Lot S5 bis : la personne reprend un point parti tout seul — il est
    // désormais RELU, le n+1 ne lit plus « non relu ».
    const modifie = await transaction.pointHebdo.update({
      where: { id: pret.actuel.id },
      data: { ...textes, ...(pret.actuel.envoiAutomatique ? { envoiAutomatique: false } : {}) },
    });
    await journaliserModification(transaction, "POINT_HEBDO", pret.actuel.id, pret.actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

/**
 * ENVOYER son point. Possible dès le vendredi de la semaine. Au PREMIER
 * envoi, les chiffres et les faits marquants sont FIGÉS dans le point, dans
 * la même transaction : ce que la personne a vu en l'envoyant est ce que sa
 * ligne lira, aujourd'hui comme dans un an.
 */
export async function envoyerMonPoint(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaTextesPoint.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { semaine, reussites, blocages, priorites } = analyse.data;

  const pret = await preparerMonPoint(contexte, semaine, maintenant);
  if ("succes" in pret) return pret;
  if (!envoiOuvert(semaine, maintenant)) {
    return echecEtat("Un point s'envoie à partir du vendredi de sa semaine.");
  }
  // Lot S5 (« Simplification ») : allumé, le point part sans texte — ses
  // chiffres et ses faits marquants se calculent seuls ; le n+1 commente.
  if (!reussites && !blocages && !priorites && !fonctionActive("POINT_HEBDO_AUTO")) {
    return echec("Écrivez au moins une ligne — réussites, blocages ou priorités — avant d'envoyer.", {
      reussites: ["Au moins une des trois zones."],
    });
  }
  // Déjà envoyé (et pas validé) : un renvoi n'est qu'une correction.
  if (pret.actuel && pret.actuel.statut === "REMPLI") return enregistrerMonPoint(entree, contexte, maintenant);

  // Lire AVANT la transaction : le calcul est celui de la grille, il ne
  // touche à rien.
  const lecteur = await lecteurDeCases(contexte, pret.moi, [semaine, periodePrecedente(semaine, "SEMAINE")], maintenant);
  if (!lecteur) return echec("Impossible de lire les chiffres de cette semaine.");
  const chiffres = chiffresVivants(lecteur.lire, pret.moi, semaine);
  const { debut, fin } = bornesPeriode(semaine, "SEMAINE");
  const faits = await lireFaitsMarquants(lecteur.perimetre, { debut, fin, personneId: pret.moi });

  const textes = { reussites: reussites ?? null, blocages: blocages ?? null, priorites: priorites ?? null };
  const point = await db.$transaction(async (transaction) => {
    const avant = pret.actuel ?? {};
    const donnees = {
      ...textes,
      statut: "REMPLI",
      envoyeLe: pret.actuel?.envoyeLe ?? maintenant,
      chiffresArretesLe: pret.actuel?.chiffresArretesLe ?? maintenant,
    };
    const ecrit = pret.actuel
      ? await transaction.pointHebdo.update({ where: { id: pret.actuel.id }, data: donnees })
      : await transaction.pointHebdo.create({ data: { utilisateurId: pret.moi, semaine, ...donnees } });
    if (!pret.actuel) await journaliserCreation(transaction, "POINT_HEBDO", ecrit.id, contexte);
    await journaliserModification(transaction, "POINT_HEBDO", ecrit.id, avant, ecrit, contexte);
    if (!pret.actuel?.chiffresArretesLe) await figer(transaction, ecrit.id, chiffres, faits);
    return ecrit;
  });
  return reussite(point);
}

/**
 * Lot S5 : ENVOYER EN UN CLIC depuis Ma journée — le point tel qu'il est, ses
 * textes de brouillon gardés s'il y en a. C'est `envoyerMonPoint`, avec ses
 * vérifications et son figeage ; seule l'entrée est relue ici.
 */
export async function envoyerMonPointTelQuel(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusFonctionEteinte("POINT_HEBDO_AUTO");
  if (refus) return refus;
  const semaine = typeof entree === "object" && entree !== null ? (entree as { semaine?: unknown }).semaine : undefined;
  if (typeof semaine !== "string") return echec("La semaine du point manque.");
  const moi = contexte.utilisateurId;
  const actuel = moi ? await lirePointExistant(moi, semaine) : null;
  return envoyerMonPoint(
    {
      semaine,
      reussites: actuel?.reussites ?? "",
      blocages: actuel?.blocages ?? "",
      priorites: actuel?.priorites ?? "",
    },
    contexte,
    maintenant,
  );
}

/** Recopie chiffres et faits dans le point. Écrit une fois, jamais modifié. */
async function figer(
  transaction: ClientTransaction,
  pointId: string,
  chiffres: readonly ChiffrePoint[],
  faits: readonly FaitMarquantBrut[],
) {
  await transaction.pointHebdoChiffre.createMany({
    data: chiffres.map((chiffre) => ({
      pointId,
      indicateur: chiffre.indicateur,
      valeur: chiffre.valeur,
      dontProspects: chiffre.dontProspects,
      compare: chiffre.compare,
      // En centièmes (règle 27) : un objectif dérivé du mois vaut 1,9.
      objectifCentiemes: chiffre.objectif === null ? null : Math.round(chiffre.objectif * 100),
      objectifDerive: chiffre.objectifDerive,
      prospectsSeulement: chiffre.prospectsSeulement,
      valeurPrecedente: chiffre.valeurPrecedente,
    })),
  });
  if (faits.length > 0) {
    await transaction.pointHebdoFait.createMany({
      data: faits.map((fait) => ({ pointId, type: fait.type, objet: fait.objet, ficheId: fait.ficheId, date: fait.date, motif: fait.motif })),
    });
  }
}

// -----------------------------------------------------------------------------
//  Gestes de la ligne hiérarchique
// -----------------------------------------------------------------------------

/**
 * Le droit d'agir sur le point de quelqu'un : la permission, puis la LIGNE.
 * Le n+1 (ou le suivant actif), ou quiconque plus haut — jamais un pair,
 * jamais une autre branche, jamais soi-même.
 */
async function exigerLigne(
  contexte: Contexte,
  personneId: string,
): Promise<EchecService | { moi: string; aLaPlaceDe: string | null }> {
  const refus = exigerPermission(contexte, "POINT_HEBDO_VALIDER");
  if (refus) return refus;
  const moi = contexte.utilisateurId;
  if (!moi) return echecDroit("Personne n'est connecté.");
  const { parId } = await lireOrganisation();
  if (!parId.has(personneId)) return echecIntrouvable("Cette personne n'existe pas.");
  if (moi === personneId) return echecDroit("On ne valide pas son propre point : c'est le rôle de sa ligne hiérarchique.");
  const role = roleDansLaLigne(moi, personneId, parId);
  if (!role.peutValider) {
    return echecDroit("Seule la ligne hiérarchique de cette personne agit sur son point — ni un pair, ni une autre équipe.");
  }
  return { moi, aLaPlaceDe: role.aLaPlaceDe };
}

async function pointAvecStatut(
  personneId: string,
  semaine: string,
  attendus: readonly (StatutPointHebdo | null)[],
  message: string,
) {
  const actuel = await lirePointExistant(personneId, semaine);
  const statut = (actuel?.statut ?? null) as StatutPointHebdo | null;
  if (!attendus.includes(statut)) return { refus: echecEtat(message) } as const;
  return { actuel } as const;
}

/** Commenter un point envoyé, sans le valider encore. */
export async function commenterPoint(entree: unknown, contexte: Contexte): Promise<ResultatService<unknown>> {
  const analyse = schemaCommentairePoint.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, semaine, commentaire } = analyse.data;
  const ligne = await exigerLigne(contexte, personneId);
  if ("succes" in ligne) return ligne;
  const lu = await pointAvecStatut(personneId, semaine, ["REMPLI"], "On commente un point envoyé et pas encore validé.");
  if (lu.refus || !lu.actuel) return lu.refus ?? echecIntrouvable("Ce point n'existe pas.");
  const actuel = lu.actuel;

  const point = await db.$transaction(async (transaction) => {
    const modifie = await transaction.pointHebdo.update({
      where: { id: actuel.id },
      data: { commentaire: commentaire ?? null, commenteParId: ligne.moi },
    });
    await journaliserModification(transaction, "POINT_HEBDO", actuel.id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

/** Valider : le point se verrouille. Le commentaire éventuel part avec. */
export async function validerPoint(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaCommentairePoint.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, semaine, commentaire } = analyse.data;
  const ligne = await exigerLigne(contexte, personneId);
  if ("succes" in ligne) return ligne;
  const lu = await pointAvecStatut(personneId, semaine, ["REMPLI"], "Seul un point envoyé, et pas encore validé, se valide.");
  if (lu.refus || !lu.actuel) return lu.refus ?? echecIntrouvable("Ce point n'existe pas.");
  const actuel = lu.actuel;

  const point = await db.$transaction(async (transaction) => {
    const modifie = await transaction.pointHebdo.update({
      where: { id: actuel.id },
      data: {
        statut: "VALIDE",
        valideLe: maintenant,
        valideParId: ligne.moi,
        valideALaPlaceDeId: ligne.aLaPlaceDe,
        ...(commentaire !== undefined ? { commentaire, commenteParId: commentaire ? ligne.moi : actuel.commenteParId } : {}),
      },
    });
    await journaliserModification(transaction, "POINT_HEBDO", actuel.id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

/**
 * ROUVRIR un point validé, avec un MOTIF inscrit au journal. Le point repasse
 * « rempli » : la personne le corrige, sa ligne le revalide. Les chiffres
 * restent ceux de l'envoi — ils disent ce qu'on savait ce jour-là.
 */
export async function rouvrirPoint(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaReouverturePoint.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, semaine, motif } = analyse.data;
  const ligne = await exigerLigne(contexte, personneId);
  if ("succes" in ligne) return ligne;
  const lu = await pointAvecStatut(personneId, semaine, ["VALIDE"], "Seul un point validé se rouvre.");
  if (lu.refus || !lu.actuel) return lu.refus ?? echecIntrouvable("Ce point n'existe pas.");
  const actuel = lu.actuel;

  const point = await db.$transaction(async (transaction) => {
    const modifie = await transaction.pointHebdo.update({
      where: { id: actuel.id },
      data: {
        statut: "REMPLI",
        valideLe: null,
        valideParId: null,
        valideALaPlaceDeId: null,
        rouvertLe: maintenant,
        rouvertParId: ligne.moi,
        motifReouverture: motif,
      },
    });
    await journaliserModification(transaction, "POINT_HEBDO", actuel.id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

/**
 * Déclarer une semaine NON CONCERNÉE (congés, absence…) : le point n'est pas
 * dû et ne compte jamais en retard. Posé par la ligne, avec un motif court.
 */
export async function declarerNonConcerne(entree: unknown, contexte: Contexte) {
  const analyse = schemaNonConcerne.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, semaine, motif, precision } = analyse.data;
  if (!estDebutDePeriode(semaine, "SEMAINE")) return echec("La semaine doit commencer un lundi.");
  const ligne = await exigerLigne(contexte, personneId);
  if ("succes" in ligne) return ligne;
  const lu = await pointAvecStatut(
    personneId,
    semaine,
    [null, "A_REMPLIR"],
    "Un point déjà envoyé ne se déclare pas non concerné.",
  );
  if (lu.refus) return lu.refus;
  const actuel = lu.actuel;
  const donnees = {
    statut: "NON_CONCERNE",
    nonConcerneMotif: motif,
    nonConcernePrecision: precision ?? null,
    nonConcerneParId: ligne.moi,
  };

  const point = await db.$transaction(async (transaction) => {
    if (!actuel) {
      const cree = await transaction.pointHebdo.create({ data: { utilisateurId: personneId, semaine, ...donnees } });
      await journaliserCreation(transaction, "POINT_HEBDO", cree.id, contexte);
      await journaliserModification(transaction, "POINT_HEBDO", cree.id, {}, cree, contexte);
      return cree;
    }
    const modifie = await transaction.pointHebdo.update({ where: { id: actuel.id }, data: donnees });
    await journaliserModification(transaction, "POINT_HEBDO", actuel.id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

/** Revenir sur « non concerné » : le point redevient à remplir. */
export async function annulerNonConcerne(entree: unknown, contexte: Contexte) {
  const analyse = schemaPointDe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, semaine } = analyse.data;
  const ligne = await exigerLigne(contexte, personneId);
  if ("succes" in ligne) return ligne;
  const lu = await pointAvecStatut(personneId, semaine, ["NON_CONCERNE"], "Cette semaine n'est pas déclarée non concernée.");
  if (lu.refus || !lu.actuel) return lu.refus ?? echecIntrouvable("Ce point n'existe pas.");
  const actuel = lu.actuel;

  const point = await db.$transaction(async (transaction) => {
    const modifie = await transaction.pointHebdo.update({
      where: { id: actuel.id },
      data: { statut: "A_REMPLIR", nonConcerneMotif: null, nonConcernePrecision: null, nonConcerneParId: null },
    });
    await journaliserModification(transaction, "POINT_HEBDO", actuel.id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(point);
}

// -----------------------------------------------------------------------------
//  Ma journée et la grille d'activité
// -----------------------------------------------------------------------------

/** Combien de semaines écoulées « Ma journée » surveille. */
const SEMAINES_SURVEILLEES = 4;

/**
 * L'ENVOI AUTOMATIQUE À L'ÉCHÉANCE (lot S5 bis, décision de Louis du
 * 07/12/2026, interrupteur `POINT_HEBDO_AUTO`). Un point resté « à remplir »
 * après son échéance part TOUT SEUL, avec ses chiffres et ses faits calculés
 * — ceux de la grille — et `envoiAutomatique` : le n+1 le lit « envoyé
 * automatiquement, non relu ». La personne peut encore le compléter jusqu'à
 * la validation.
 *
 * Troisième mécanisme de la règle 20, comme la clôture d'un challenge : AUCUN
 * minuteur. L'envoi est ÉCRIT DEPUIS UNE LECTURE — Ma journée, le point
 * hebdo, la grille — et il est IDEMPOTENT PAR LA BASE : une création protégée
 * par l'unicité (personne, semaine), une mise à jour conditionnée au statut
 * « à remplir ». N'étant l'action de personne, il passe par
 * `contexteSysteme()` (origine `SYSTEME`), y compris en « voir comme ».
 */
async function envoyerLesPointsEchus(fiches: readonly FichePersonne[], maintenant: Date): Promise<void> {
  if (!fonctionActive("POINT_HEBDO_AUTO") || fiches.length === 0) return;
  const semaines = semainesEcoulees(maintenant, SEMAINES_SURVEILLEES);
  const [parametres, desactivations, points] = await Promise.all([
    lireParametresPilotage(),
    datesDeDesactivation(fiches),
    db.pointHebdo.findMany({
      where: { utilisateurId: { in: fiches.map((fiche) => fiche.id) }, semaine: { in: semaines } },
      select: { utilisateurId: true, semaine: true, statut: true },
    }),
  ]);
  for (const fiche of fiches) {
    for (const semaine of semaines) {
      const statut = (points.find((p) => p.utilisateurId === fiche.id && p.semaine === semaine)?.statut ??
        null) as StatutPointHebdo | null;
      const etat = etatDuPoint({
        statut,
        semaine,
        jourPointHebdo: parametres.jourPointHebdo,
        maintenant,
        presence: presenceDe(fiche, desactivations),
      });
      if (etat === "EN_RETARD") await envoyerAutomatiquement(fiche.id, semaine, maintenant);
    }
  }
}

async function envoyerAutomatiquement(personneId: string, semaine: string, maintenant: Date): Promise<void> {
  const systeme = contexteSysteme();
  const lecteur = await lecteurDeCases(systeme, personneId, [semaine, periodePrecedente(semaine, "SEMAINE")], maintenant);
  if (!lecteur) return;
  const chiffres = chiffresVivants(lecteur.lire, personneId, semaine);
  const { debut, fin } = bornesPeriode(semaine, "SEMAINE");
  const faits = await lireFaitsMarquants(lecteur.perimetre, { debut, fin, personneId });
  const donnees = { statut: "REMPLI", envoyeLe: maintenant, chiffresArretesLe: maintenant, envoiAutomatique: true };
  try {
    await db.$transaction(async (transaction) => {
      const actuel = await lirePointExistant(personneId, semaine);
      let ecrit;
      if (actuel) {
        // Seul un point encore « à remplir », jamais figé, part : une lecture
        // concurrente qui l'a déjà envoyé ne le renvoie pas.
        const maj = await transaction.pointHebdo.updateMany({
          where: { id: actuel.id, statut: "A_REMPLIR", chiffresArretesLe: null },
          data: donnees,
        });
        if (maj.count === 0) return;
        ecrit = await transaction.pointHebdo.findUniqueOrThrow({ where: { id: actuel.id } });
      } else {
        ecrit = await transaction.pointHebdo.create({ data: { utilisateurId: personneId, semaine, ...donnees } });
        await journaliserCreation(transaction, "POINT_HEBDO", ecrit.id, systeme);
      }
      await journaliserModification(transaction, "POINT_HEBDO", ecrit.id, actuel ?? {}, ecrit, systeme);
      await figer(transaction, ecrit.id, chiffres, faits);
    });
  } catch (erreur) {
    // Une autre lecture l'a créé au même instant : l'unicité a joué, il est parti.
    if (erreur instanceof Error && "code" in erreur && (erreur as { code?: string }).code === "P2002") return;
    throw erreur;
  }
}

/**
 * LE RAPPEL de « Ma journée », calculé à l'affichage (règle 20) :
 *   · MES points à remplir ou en retard sur les dernières semaines, et celui
 *     de la semaine en cours dès qu'il peut partir (le vendredi) ;
 *   · pour qui valide : les points envoyés qui m'attendent (je suis le
 *     validateur attendu), et les retards dans mon équipe.
 */
export async function lireRappelsPointHebdo(contexte: Contexte, maintenant = new Date()) {
  const moi = contexte.utilisateurId;
  if (!moi) return null;
  const remplit = aLaPermission(contexte, "POINT_HEBDO_REMPLIR");
  const valide = aLaPermission(contexte, "POINT_HEBDO_VALIDER");
  if (!remplit && !valide) return null;

  const organisation = await lireOrganisation();
  const fiche = organisation.parId.get(moi);
  if (!fiche) return null;
  const sousMoi = organisation.descendance(moi).filter((ligne) => ligne.fiche.id !== moi);
  await envoyerLesPointsEchus([fiche, ...sousMoi.map((ligne) => ligne.fiche)], maintenant);
  const [parametres, desactivations] = await Promise.all([
    lireParametresPilotage(),
    datesDeDesactivation(sousMoi.map((ligne) => ligne.fiche)),
  ]);
  const jour = parametres.jourPointHebdo;

  const courante = semaineDe(maintenant);
  const semaines = semainesEcoulees(maintenant, SEMAINES_SURVEILLEES);
  const ids = [moi, ...sousMoi.map((ligne) => ligne.fiche.id)];
  const points = await db.pointHebdo.findMany({
    where: { utilisateurId: { in: ids }, semaine: { in: [courante, ...semaines] } },
    select: { utilisateurId: true, semaine: true, statut: true, envoiAutomatique: true },
  });
  const statutDe = (id: string, semaine: string) =>
    (points.find((p) => p.utilisateurId === id && p.semaine === semaine)?.statut ?? null) as StatutPointHebdo | null;

  const mesPoints = remplit
    ? [
        ...(envoiOuvert(courante, maintenant) ? [courante] : []),
        ...semaines,
      ]
        .map((semaine) => ({
          semaine,
          libelle: libellePeriode(semaine, "SEMAINE"),
          echeance: echeanceDuPoint(semaine, jour),
          etat: etatDuPoint({
            statut: statutDe(moi, semaine),
            semaine,
            jourPointHebdo: jour,
            maintenant,
            presence: presenceDe(fiche, new Map()),
          }),
        }))
        .filter((ligne) => ligne.etat === "A_REMPLIR" || ligne.etat === "EN_RETARD")
    : [];

  let aValider: { personneId: string; nom: string; semaine: string; libelle: string; envoiAutomatique: boolean }[] = [];
  let enRetard = 0;
  if (valide) {
    const parId = organisation.parId;
    const sansValidation = points.filter((p) => p.statut === "REMPLI" && p.utilisateurId !== moi);
    aValider = sansValidation
      .filter((p) => validateurAttendu(ascendantsDe(p.utilisateurId, parId), parId) === moi)
      .map((p) => {
        const personne = parId.get(p.utilisateurId);
        return {
          personneId: p.utilisateurId,
          nom: personne ? nomComplet(personne.prenom, personne.nom) : "—",
          semaine: p.semaine,
          libelle: libellePeriode(p.semaine, "SEMAINE"),
          envoiAutomatique: p.envoiAutomatique,
        };
      });
    for (const { fiche: membre } of sousMoi) {
      for (const semaine of semaines) {
        const etat = etatDuPoint({
          statut: statutDe(membre.id, semaine),
          semaine,
          jourPointHebdo: jour,
          maintenant,
          presence: presenceDe(membre, desactivations),
        });
        if (etat === "EN_RETARD") enRetard += 1;
      }
    }
  }

  if (mesPoints.length === 0 && aValider.length === 0 && enRetard === 0) return null;
  // Lot S5 : allumé, chaque point listé s'envoie d'un clic (son envoi est
  // ouvert : la semaine courante n'y figure qu'à partir de son ouverture).
  return {
    mesPoints,
    aValider,
    enRetard,
    semaineEcoulee: semaineEcoulee(maintenant),
    envoiEnUnClic: fonctionActive("POINT_HEBDO_AUTO"),
  };
}

export type RappelsPointHebdo = NonNullable<Awaited<ReturnType<typeof lireRappelsPointHebdo>>>;

/**
 * L'état du point de chaque personne pour UNE semaine, pour les pastilles de
 * la grille d'activité. Les personnes hors de ma ligne ne rendent rien —
 * demander l'état d'un pair ne dit pas s'il a rempli son point.
 */
export async function lireEtatsDesPoints(
  contexte: Contexte,
  personneIds: readonly string[],
  semaine: string,
  maintenant = new Date(),
): Promise<Record<string, EtatPointHebdo>> {
  const moi = contexte.utilisateurId;
  if (!moi || !estDebutDePeriode(semaine, "SEMAINE")) return {};
  const organisation = await lireOrganisation();
  const visibles = personneIds
    .map((id) => organisation.parId.get(id))
    .filter((fiche): fiche is FichePersonne => fiche !== undefined && voitLePointDe(moi, fiche.id, organisation.parId));
  await envoyerLesPointsEchus(visibles, maintenant);
  const [parametres, desactivations, points] = await Promise.all([
    lireParametresPilotage(),
    datesDeDesactivation(visibles),
    db.pointHebdo.findMany({
      where: { semaine, utilisateurId: { in: visibles.map((fiche) => fiche.id) } },
      select: { utilisateurId: true, statut: true },
    }),
  ]);
  const statuts = new Map(points.map((p) => [p.utilisateurId, p.statut as StatutPointHebdo]));
  return Object.fromEntries(
    visibles.map((fiche) => [
      fiche.id,
      etatDuPoint({
        statut: statuts.get(fiche.id) ?? null,
        semaine,
        jourPointHebdo: parametres.jourPointHebdo,
        maintenant,
        presence: presenceDe(fiche, desactivations),
      }),
    ]),
  );
}

/** Le libellé et le ton d'un état, pour les pastilles. */
export function decrireEtatPoint(etat: EtatPointHebdo) {
  return ETATS_POINT_HEBDO.find((entree) => entree.valeur === etat) ?? ETATS_POINT_HEBDO[0];
}
