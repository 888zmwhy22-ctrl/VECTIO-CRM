/**
 * =============================================================================
 *  Service — L'aide à l'appel (panneau « Pour accrocher » du mode appel)
 * =============================================================================
 *  Décisions de Louis du 02/12/2026. Ce qu'il faut avoir sous les yeux avant
 *  de décrocher, tiré de NOS données seulement — aucune IA, aucun appel
 *  réseau (règle 23 ; `tests/architecture.test.ts` le vérifie). LECTURE
 *  SEULE : ce service n'écrit rien.
 *
 *  L'ORDRE EST CELUI DE LOUIS :
 *    1. L'OPPOSITION AU DÉMARCHAGE, en tête. Elle se COMPTE sur tous les
 *       contacts du groupe, hors périmètre compris (règle 17, comme
 *       `contactsOpposes`) ; le NOM ne se donne que pour un contact visible.
 *       Un contact lui-même opposé : seule cette rubrique est rendue.
 *    2. LA RÉFÉRENCE DU SECTEUR : un client du même code NAF (à défaut, du
 *       même secteur saisi), hors du groupe appelé. Nommé seulement s'il est
 *       « référence citable » ET visible ; sinon « un acteur de votre
 *       secteur ». Jamais un consultant, jamais un chiffre.
 *    3. L'HISTOIRE avec le compte et son groupe : client depuis, missions
 *       VISIBLES (poste et période, sans TJM ni marge, règle 19), le reste
 *       compté. Le PRÉNOM d'un consultant n'apparaît que pour une mission en
 *       cours chez le compte appelé, que le lecteur voit.
 *    4. LES PERSONNES : rendez-vous réalisés avec des contacts visibles du
 *       groupe ; candidats du vivier qui y ont travaillé, nommés seulement
 *       si leur fiche est visible (règle du vivier), sinon comptés.
 *    5. LES SIGNAUX datés du radar, sur le groupe, les 90 derniers jours.
 *    6. DEUX OU TROIS PHRASES, composées des modèles réglés (communs au
 *       groupe), chacune avec son appui.
 *
 *  Une rubrique vide n'est pas rendue (`null` ou liste vide). Interrupteur
 *  `AIDE_APPEL` (règle 40).
 * =============================================================================
 */

import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { compteEstClient } from "@/lib/business";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { compteVisible, ficheVisible, filtreContacts, filtreMissions } from "@/lib/perimetre";
import {
  choisirReference,
  cleNaf,
  cleSecteur,
  referenceManquante,
  composerPhrases,
  MODELES_ACCROCHE_PAR_DEFAUT,
  type ModelesAccroche,
  type PhraseAccroche,
  type ReferenceSecteur,
} from "@/lib/aide-appel";
import { schemaModelesAccroche } from "@/lib/validations";
import { echecDroit, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, personneVisible } from "@/lib/services/visibilite";
import { nomComplet } from "@/lib/utils";

export type AideAppel = {
  opposition: { contact: boolean; nommes: string[]; horsPerimetre: number } | null;
  reference: ReferenceSecteur | null;
  /** Ce qui manque pour que « Un acteur de votre secteur » nomme quelqu'un ; `null` sinon. */
  referenceManquante: string | null;
  histoire: {
    clientDepuis: Date | null;
    missions: { id: string; poste: string; compte: string; debut: Date | null; fin: Date | null; enCours: boolean; consultant: string | null }[];
    missionsHorsPerimetre: number;
  } | null;
  personnes: {
    rencontres: { id: string; nom: string; poste: string | null; le: Date }[];
    anciens: { id: string; nom: string; compte: string }[];
    anciensHorsPerimetre: number;
  } | null;
  signaux: { texte: string; le: Date; compte: string }[];
  phrases: PhraseAccroche[];
};

const ID_GENERAL = "GENERAL";

/** Les phrases réglées, ou celles de départ si la ligne n'existe pas encore. */
export async function lireModelesAccroche(): Promise<ModelesAccroche> {
  const enBase = await db.modeleAccroche.findUnique({ where: { id: ID_GENERAL } });
  if (!enBase) return MODELES_ACCROCHE_PAR_DEFAUT;
  const { phraseMission, phraseRencontre, phraseSignal, phraseReference, phraseHistorique, phraseGenerique } = enBase;
  return { phraseMission, phraseRencontre, phraseSignal, phraseReference, phraseHistorique, phraseGenerique };
}

const CHAMPS_GROUPE = { id: true, nom: true, entite: true, proprietaireId: true, compteParentId: true } as const;

/** Le groupe d'un compte : remonter à la tête, puis toutes ses filiales. */
async function comptesDuGroupe(compteId: string) {
  let tete = await db.compte.findUnique({ where: { id: compteId }, select: CHAMPS_GROUPE });
  const vus = new Set<string>();
  while (tete?.compteParentId && !vus.has(tete.compteParentId)) {
    vus.add(tete.id);
    const mere = await db.compte.findUnique({ where: { id: tete.compteParentId }, select: CHAMPS_GROUPE });
    if (!mere) break;
    tete = mere;
  }
  if (!tete) return [];
  const groupe = [tete];
  const connus = new Set([tete.id]);
  let niveau = [tete.id];
  while (niveau.length > 0) {
    const enfants = await db.compte.findMany({ where: { compteParentId: { in: niveau }, ...ACTIF }, select: CHAMPS_GROUPE });
    niveau = [];
    for (const enfant of enfants) {
      if (connus.has(enfant.id)) continue;
      connus.add(enfant.id);
      groupe.push(enfant);
      niveau.push(enfant.id);
    }
  }
  return groupe;
}

const moisAnnee = (date: Date) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(date);
const jourMois = (date: Date) => new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(date);

export async function lireAideAppel(contactId: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<AideAppel>> {
  const eteinte = refusFonctionEteinte("AIDE_APPEL");
  if (eteinte) return eteinte;

  const perimetre = await perimetreDe(contexte);
  const contact = await db.contact.findFirst({
    where: { id: contactId, ...ACTIF, ...filtreContacts(perimetre) },
    select: {
      id: true,
      optOut: true,
      notes: true,
      compte: { select: { id: true, nom: true, secteur: true, codeNaf: true } },
    },
  });
  // Un contact qu'on ne voit pas n'existe pas (règle 10).
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");

  const compte = contact.compte;
  const groupe = compte ? await comptesDuGroupe(compte.id) : [];
  const idsGroupe = groupe.map((c) => c.id);
  const nomDe = new Map(groupe.map((c) => [c.id, c.nom]));

  // --- 1. L'opposition : comptée partout, nommée dans le périmètre ---
  const opposes = idsGroupe.length
    ? await db.contact.findMany({
        where: { compteId: { in: idsGroupe }, optOut: true, ...ACTIF, id: { not: contact.id } },
        select: { id: true, prenom: true, nom: true, compteId: true, entite: true, proprietaireId: true },
      })
    : [];
  const opposesVus = opposes.filter((c) => ficheVisible(perimetre, c));
  const opposition =
    contact.optOut || opposes.length > 0
      ? {
          contact: contact.optOut,
          nommes: opposesVus.map((c) => nomComplet(c.prenom, c.nom)),
          horsPerimetre: opposes.length - opposesVus.length,
        }
      : null;

  const vide: AideAppel = { opposition, reference: null, referenceManquante: null, histoire: null, personnes: null, signaux: [], phrases: [] };
  // On n'aide pas à appeler quelqu'un qu'on ne doit pas appeler.
  if (contact.optOut) return reussite(vide);
  const modeles = await lireModelesAccroche();
  if (!compte) {
    return reussite({
      ...vide,
      referenceManquante: referenceManquante({ aUnCompte: false, naf: null, secteur: null, reference: null }),
      phrases: composerPhrases(modeles, { compte: null, consultant: null, collegue: null, signal: null, reference: null, secteur: null, clientDepuis: null, note: contact.notes }),
    });
  }

  const ilYa90Jours = addDays(maintenant, -90);
  const ilYaUnAn = addDays(maintenant, -365);
  const naf = cleNaf(compte.codeNaf);
  const secteur = cleSecteur(compte.secteur);

  const [ouvertures, historiques, missions, totalMissions, rencontres, experiences, signaux, clients] = await Promise.all([
    db.ouvertureDeCompte.findMany({ where: { compteId: { in: idsGroupe } }, select: { ouvertLe: true } }),
    db.compte.count({ where: { id: { in: idsGroupe }, dejaClientAvantCrm: true } }),
    db.mission.findMany({
      where: { compteId: { in: idsGroupe }, ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" }, ...filtreMissions(perimetre) },
      orderBy: { demarragePrevuLe: "desc" },
      take: 4,
      select: {
        id: true,
        statut: true,
        compteId: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        finReelleLe: true,
        besoin: { select: { titre: true } },
        candidat: { select: { prenom: true, statut: true, proprietaireId: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    }),
    db.mission.count({ where: { compteId: { in: idsGroupe }, ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } } }),
    db.activite.findMany({
      where: {
        ...ACTIF,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
        dateActivite: { gte: ilYaUnAn },
        contact: { compteId: { in: idsGroupe }, ...ACTIF, ...filtreContacts(perimetre) },
      },
      orderBy: { dateActivite: "desc" },
      take: 3,
      select: { dateActivite: true, contact: { select: { id: true, prenom: true, nom: true, intitulePoste: true } } },
    }),
    db.experienceCandidat.findMany({
      where: { compteId: { in: idsGroupe }, ...ACTIF },
      orderBy: { debut: "desc" },
      select: {
        compteId: true,
        candidat: { select: { id: true, prenom: true, nom: true, statut: true, proprietaireId: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    }),
    db.tache.findMany({
      where: { compteId: { in: idsGroupe }, sourceExterne: "RADAR", ...ACTIF, creeLe: { gte: ilYa90Jours } },
      orderBy: { creeLe: "desc" },
      take: 3,
      select: { titre: true, creeLe: true, compteId: true },
    }),
    // Les clients du même secteur, hors du groupe : tous, pour savoir qu'il
    // en existe ; le nom ne sortira que s'il est citable ET visible.
    naf || secteur
      ? db.compte.findMany({
          where: {
            ...ACTIF,
            id: { notIn: idsGroupe },
            OR: [{ ouverture: { isNot: null } }, { dejaClientAvantCrm: true }],
            AND: [{ OR: [{ codeNaf: { not: null } }, { secteur: { not: null } }] }],
          },
          select: { id: true, nom: true, entite: true, proprietaireId: true, codeNaf: true, secteur: true, referenceCitable: true },
        })
      : Promise.resolve([]),
  ]);

  // --- 2. La référence du secteur ---
  const memeSecteur = clients
    .map((c) => ({ c, memeNaf: naf !== null && cleNaf(c.codeNaf) === naf }))
    .filter(({ c, memeNaf }) => memeNaf || (secteur !== null && cleSecteur(c.secteur) === secteur));
  const reference = choisirReference(
    memeSecteur.map(({ c, memeNaf }) => ({ nom: c.nom, citable: c.referenceCitable && compteVisible(perimetre, c), memeNaf })),
    compte.secteur,
  );

  // --- 3. L'histoire ---
  const dates = ouvertures.map((o) => o.ouvertLe).sort((a, b) => a.getTime() - b.getTime());
  const client = compteEstClient({ ouvert: dates.length > 0, dejaClientAvantCrm: historiques > 0 });
  const lignesMissions = missions.map((m) => {
    const enCours = STATUTS_MISSION_ACTIFS.includes(m.statut);
    // Le prénom : mission en cours chez le compte APPELÉ, personne visible.
    const prenom =
      enCours && m.compteId === compte.id && !m.candidat.anonymiseLe && personneVisible(contexte, perimetre, m.candidat, m.candidat.missions)
        ? m.candidat.prenom
        : null;
    return {
      id: m.id,
      poste: m.besoin.titre.split(" — ")[0],
      compte: nomDe.get(m.compteId) ?? compte.nom,
      debut: m.demarrageReelLe ?? m.demarragePrevuLe,
      fin: m.finReelleLe ?? m.finPrevueLe,
      enCours,
      consultant: prenom,
    };
  });
  const histoire =
    client || lignesMissions.length > 0 || totalMissions > 0
      ? { clientDepuis: dates[0] ?? null, missions: lignesMissions, missionsHorsPerimetre: Math.max(0, totalMissions - (await compterVisibles())) }
      : null;
  async function compterVisibles() {
    return db.mission.count({
      where: { compteId: { in: idsGroupe }, ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" }, ...filtreMissions(perimetre) },
    });
  }

  // --- 4. Les personnes ---
  const anciensVus = new Map<string, { id: string; nom: string; compte: string }>();
  const anciensCaches = new Set<string>();
  for (const experience of experiences) {
    const candidat = experience.candidat;
    // Un CONSULTANT ne se cite que par son prénom, dans l'historique du
    // compte, pour qui voit la mission (décision de Louis du 02/12/2026) :
    // jamais ici, même par une expérience passée.
    if (candidat.statut === "CONSULTANT") continue;
    if (!candidat.anonymiseLe && personneVisible(contexte, perimetre, candidat, candidat.missions)) {
      anciensVus.set(candidat.id, { id: candidat.id, nom: nomComplet(candidat.prenom, candidat.nom), compte: nomDe.get(experience.compteId ?? "") ?? compte.nom });
    } else {
      anciensCaches.add(candidat.id);
    }
  }
  const lignesRencontres = rencontres
    .filter((r) => r.contact)
    .map((r) => ({ id: r.contact!.id, nom: nomComplet(r.contact!.prenom, r.contact!.nom), poste: r.contact!.intitulePoste, le: r.dateActivite }));
  const anciens = [...anciensVus.values()].slice(0, 5);
  const anciensHorsPerimetre = [...anciensCaches].filter((id) => !anciensVus.has(id)).length + Math.max(0, anciensVus.size - anciens.length);
  const personnes =
    lignesRencontres.length > 0 || anciens.length > 0 || anciensHorsPerimetre > 0
      ? { rencontres: lignesRencontres, anciens, anciensHorsPerimetre }
      : null;

  // --- 5. Les signaux ---
  const lignesSignaux = signaux.map((s) => ({ texte: s.titre, le: s.creeLe, compte: nomDe.get(s.compteId ?? "") ?? compte.nom }));

  // --- 6. Les phrases ---
  const enMission = lignesMissions.find((m) => m.consultant);
  const recente = lignesRencontres.find((r) => r.le >= ilYa90Jours && r.id !== contact.id);
  const phrases = composerPhrases(modeles, {
    compte: compte.nom,
    consultant: enMission ? { prenom: enMission.consultant!, poste: enMission.poste } : null,
    collegue: recente ? { nom: recente.nom, poste: recente.poste } : null,
    signal: lignesSignaux[0] ? { texte: lignesSignaux[0].texte, le: jourMois(lignesSignaux[0].le) } : null,
    reference,
    secteur: compte.secteur,
    clientDepuis: client ? (dates[0] ? moisAnnee(dates[0]) : "longtemps") : null,
    note: contact.notes,
  });

  return reussite({
    opposition,
    reference,
    referenceManquante: referenceManquante({ aUnCompte: true, naf, secteur, reference }),
    histoire,
    personnes,
    signaux: lignesSignaux,
    phrases,
  });
}

// -----------------------------------------------------------------------------
//  Les phrases d'accroche — Administration › Aide à l'appel
// -----------------------------------------------------------------------------

/** L'écran de réglage : une LECTURE, qui laisse regarder en « voir comme ». */
export async function lireReglageAccroche(contexte: Contexte): Promise<ResultatService<ModelesAccroche>> {
  const eteinte = refusFonctionEteinte("AIDE_APPEL");
  if (eteinte) return eteinte;
  if (!aLaPermission(contexte, "GERER_MODELES_ACCROCHE")) {
    return echecDroit("Votre habilitation ne permet pas de régler les phrases d'accroche.");
  }
  return reussite(await lireModelesAccroche());
}

/** Les six phrases, communes au groupe ; journalisées champ par champ. */
export async function modifierModelesAccroche(entree: unknown, contexte: Contexte): Promise<ResultatService<ModelesAccroche>> {
  const eteinte = refusFonctionEteinte("AIDE_APPEL");
  if (eteinte) return eteinte;
  const analyse = schemaModelesAccroche.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;

  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.modeleAccroche.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.modeleAccroche.create({ data: { id: ID_GENERAL, ...MODELES_ACCROCHE_PAR_DEFAUT } }));
    const modifie = await transaction.modeleAccroche.update({ where: { id: ID_GENERAL }, data: analyse.data });
    await journaliserModification(transaction, "MODELE_ACCROCHE", ID_GENERAL, actuel, modifie, contexte);
  });
  return reussite(await lireModelesAccroche());
}
