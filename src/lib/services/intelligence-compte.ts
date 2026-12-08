/**
 * =============================================================================
 *  Service — l'intelligence d'un compte (lot « Intelligence de compte »)
 * =============================================================================
 *  La stratégie de chasse d'une ESN, en trois temps : DÉTECTER les comptes
 *  qui ont les bons signaux, CARTOGRAPHIER chacun (entités, directions,
 *  personnes — et nos gens qui y sont passés), puis PRIORISER la chaîne
 *  d'influence pour ne pas se disperser.
 *
 *  CE SERVICE LIT ET ASSEMBLE, IL NE JUGE PAS : le niveau de relation se
 *  calcule dans `src/lib/relation.ts`, le score dans `src/lib/score-compte.ts`,
 *  la prochaine personne dans `src/lib/prochaine-personne.ts` — fonctions
 *  pures, testées sans base (règle 21).
 *
 *  DEUX VISIBILITÉS, ET IL NE FAUT PAS LES CONFONDRE :
 *    - ce que la carte MONTRE suit les droits de chacun : un contact suit le
 *      périmètre (règle 17), une personne du vivier la règle du vivier, une
 *      mission son périmètre. Ce qu'on ne voit pas est COMPTÉ, jamais décrit
 *      (décision de Louis du 25/11/2026) : « 2 autres personnes, hors de
 *      votre périmètre ». LA CARTE N'EXPOSE JAMAIS UN CANDIDAT à qui ne
 *      pourrait pas ouvrir sa fiche.
 *    - les TROUS de la carte et le SCORE portent sur toutes les données du
 *      compte : une direction couverte par une autre équipe n'est pas un
 *      trou — c'est une personne à qui parler en interne, pas un prospect à
 *      chercher.
 * =============================================================================
 */

import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { compteVisible, ficheVisible, filtreComptes, filtreContacts } from "@/lib/perimetre";
import { FAMILLES_DIRECTION, ROLES_INFLUENCE, libelle, type NiveauRelation } from "@/lib/referentiels";
import {
  POIDS_PAR_DEFAUT,
  calculerScoreCompte,
  lireCleSignal,
  type DonneesScore,
  type PoidsScore,
} from "@/lib/score-compte";
import { prochainePersonne, type PersonneAApprocher, type ProchainePersonne } from "@/lib/prochaine-personne";
import { schemaReglagesIntelligence } from "@/lib/validations";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { derniereInteraction, niveauRelation, type EchangeRelation } from "@/lib/relation";
import { familleEffective } from "@/lib/familles-direction";
import { nomComplet } from "@/lib/utils";
import { echecDroit, echecIntrouvable, echecValidation, reussite, type Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, personneVisible } from "@/lib/services/visibilite";

// -----------------------------------------------------------------------------
//  Le groupe d'un compte
// -----------------------------------------------------------------------------

const CHAMPS_COMPTE_CARTE = {
  id: true,
  nom: true,
  statut: true,
  compteParentId: true,
  entite: true,
  proprietaireId: true,
} as const;

/**
 * Les maisons-mères d'un compte, de la plus proche à la racine. Un CYCLE
 * (A mère de B mère de A) arrêterait la remontée au lieu de boucler : la base
 * ne l'interdit pas, `modifierCompte` ne refuse que le cas A mère de A.
 */
async function ascendance(compteParentId: string | null) {
  const chaine: { id: string; nom: string; entite: string; proprietaireId: string | null; compteParentId: string | null }[] = [];
  const vus = new Set<string>();
  let suivant = compteParentId;
  while (suivant && !vus.has(suivant)) {
    vus.add(suivant);
    const mere = await db.compte.findUnique({ where: { id: suivant }, select: CHAMPS_COMPTE_CARTE });
    if (!mere) break;
    chaine.push(mere);
    suivant = mere.compteParentId;
  }
  return chaine;
}

/** Le compte et toutes ses filiales actives, à toute profondeur (cycles compris). */
async function sousArbre(compteId: string) {
  const ids = [compteId];
  const vus = new Set(ids);
  let niveau = ids;
  const filiales: { id: string; nom: string; statut: string; compteParentId: string | null; entite: string; proprietaireId: string | null }[] = [];
  while (niveau.length > 0) {
    const enfants = await db.compte.findMany({
      where: { compteParentId: { in: niveau }, ...ACTIF },
      orderBy: { nom: "asc" },
      select: CHAMPS_COMPTE_CARTE,
    });
    niveau = [];
    for (const enfant of enfants) {
      if (vus.has(enfant.id)) continue;
      vus.add(enfant.id);
      filiales.push(enfant);
      niveau.push(enfant.id);
    }
  }
  return filiales;
}

// -----------------------------------------------------------------------------
//  La carte
// -----------------------------------------------------------------------------

const ORDRE_ROLE = new Map<string, number>(ROLES_INFLUENCE.map((role, index) => [role.valeur, index]));

/** Une personne de la carte, telle que l'écran la montre. */
export type PersonneDeLaCarte = {
  id: string;
  nom: string;
  poste: string | null;
  departement: string | null;
  /** La famille qui compte : déclarée, sinon déduite du poste ou du service. */
  familleDirection: string | null;
  /** Vrai si elle est DÉDUITE : l'écran le dit, un clic la confirme. */
  familleDeduite: boolean;
  /** La famille DÉCLARÉE seule, pour la liste qui la règle. */
  familleDeclaree: string | null;
  roleInfluence: string | null;
  relationDeclaree: string | null;
  niveau: NiveauRelation;
  derniereInteraction: Date | null;
  optOut: boolean;
  citeParUnCandidat: boolean;
  /**
   * Lot E : à qui la personne reporte. Nommé seulement si l'on voit aussi ce
   * contact (règle 17) ; sinon « hors périmètre », jamais un nom.
   */
  reporteA: { id: string; nom: string } | "HORS_PERIMETRE" | null;
};

/** Un trou de la carte : une direction attendue sans personne, ou sans décideur. */
export type TrouDeLaCarte = {
  famille: string | null;
  nature: "PERSONNE" | "DECIDEUR";
  /** Couverte par des contacts qu'une autre équipe suit : à demander en interne. */
  couverteAilleurs: boolean;
};

/**
 * Le niveau et la dernière interaction de chaque contact, sur ses échanges
 * actifs. Une requête pour toute la carte.
 */
async function relationsDes(contactIds: string[], maintenant: Date) {
  const echanges = contactIds.length
    ? await db.activite.findMany({
        where: { contactId: { in: contactIds }, ...ACTIF },
        select: { contactId: true, type: true, dateActivite: true, etatRendezVous: true, issueAppel: true },
      })
    : [];
  const parContact = new Map<string, EchangeRelation[]>();
  for (const echange of echanges) {
    if (!echange.contactId) continue;
    const liste = parContact.get(echange.contactId) ?? [];
    liste.push(echange);
    parContact.set(echange.contactId, liste);
  }
  return (contactId: string, relationDeclaree: string | null) => {
    const siens = parContact.get(contactId) ?? [];
    return {
      niveau: niveauRelation(siens, relationDeclaree, maintenant),
      derniereInteraction: derniereInteraction(siens, maintenant),
    };
  };
}

/**
 * Les trous d'UN compte, sur TOUS ses contacts actifs (hors périmètre
 * compris) : une direction attendue sans personne connue, puis une direction
 * connue sans décideur. Fonction pure.
 */
export function trousDuCompte(
  directionsAttendues: readonly string[],
  tous: readonly { familleDirection: string | null; roleInfluence: string | null; visible: boolean }[],
): TrouDeLaCarte[] {
  const trous: TrouDeLaCarte[] = [];
  for (const famille of directionsAttendues) {
    const presents = tous.filter((contact) => contact.familleDirection === famille);
    if (presents.length === 0) {
      trous.push({ famille, nature: "PERSONNE", couverteAilleurs: false });
      continue;
    }
    if (!presents.some((contact) => contact.roleInfluence === "DECIDEUR")) {
      trous.push({ famille, nature: "DECIDEUR", couverteAilleurs: !presents.some((contact) => contact.visible) });
    }
  }
  // Aucun décideur nulle part : le premier trou, quelle que soit la direction.
  if (!tous.some((contact) => contact.roleInfluence === "DECIDEUR")) {
    trous.unshift({ famille: null, nature: "DECIDEUR", couverteAilleurs: false });
  }
  return trous;
}

/** Les directions attendues, dans leur ordre (Réglages du pilotage). */
export async function lireDirectionsAttendues(): Promise<string[]> {
  const lignes = await db.directionAttendue.findMany({ orderBy: [{ ordre: "asc" }, { famille: "asc" }] });
  return lignes.map((ligne) => ligne.famille);
}

/**
 * LA CARTE D'UN COMPTE : son groupe (maisons-mères pour situer, filiales à
 * toute profondeur), et pour chaque compte ses personnes par famille de
 * direction ; nos gens qui y sont passés ; les références possibles ; les
 * trous du compte lui-même.
 */
export async function lireCartographie(compteId: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const compte = await db.compte.findUnique({ where: { id: compteId }, select: CHAMPS_COMPTE_CARTE });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");
  const perimetre = await perimetreDe(contexte);
  if (!compteVisible(perimetre, compte)) {
    return echecDroit("Ce compte appartient à une autre société.", "PERIMETRE");
  }

  const [meres, filiales, directionsAttendues] = await Promise.all([
    ascendance(compte.compteParentId),
    sousArbre(compte.id),
    lireDirectionsAttendues(),
  ]);
  const comptesDeLaCarte = [compte, ...filiales];
  const idsCarte = comptesDeLaCarte.map((c) => c.id);
  // Une filiale d'une autre société se compte, elle ne se décrit pas.
  const comptesVus = comptesDeLaCarte.filter((c) => compteVisible(perimetre, c));
  const idsVus = comptesVus.map((c) => c.id);

  const SELECTION_CONTACT = {
    id: true,
    prenom: true,
    nom: true,
    intitulePoste: true,
    departement: true,
    familleDirection: true,
    roleInfluence: true,
    relationDeclaree: true,
    optOut: true,
    compteId: true,
    source: true,
    managerId: true,
    manager: { select: { id: true, prenom: true, nom: true } },
  } as const;

  const [contactsVus, tousLesContactsDuCompte, nombreDeContacts, missions, experiences] = await Promise.all([
    db.contact.findMany({
      where: { compteId: { in: idsVus }, ...ACTIF, ...filtreContacts(perimetre) },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: SELECTION_CONTACT,
    }),
    // Les trous se jugent sur TOUS les contacts du compte : rien d'autre n'en
    // sort que la famille et le rôle.
    db.contact.findMany({
      where: { compteId: compte.id, ...ACTIF },
      select: { id: true, familleDirection: true, intitulePoste: true, departement: true, roleInfluence: true },
    }),
    db.contact.count({ where: { compteId: { in: idsCarte }, ...ACTIF } }),
    db.mission.findMany({
      where: { compteId: { in: idsCarte }, ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
      orderBy: [{ demarragePrevuLe: "desc" }],
      select: {
        id: true,
        statut: true,
        compteId: true,
        entite: true,
        proprietaireId: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        finReelleLe: true,
        candidat: {
          select: { id: true, prenom: true, nom: true, statut: true, proprietaireId: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT },
        },
      },
    }),
    db.experienceCandidat.findMany({
      where: { compteId: { in: idsCarte }, ...ACTIF },
      orderBy: [{ debut: "desc" }],
      include: {
        candidat: {
          select: { id: true, prenom: true, nom: true, statut: true, proprietaireId: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT },
        },
        interlocuteurContact: { select: { id: true, prenom: true, nom: true, optOut: true, entite: true, proprietaireId: true, compteId: true } },
      },
    }),
  ]);

  // --- Les personnes, par compte puis par famille de direction ---
  // Lot E : « reporte à ». Un supérieur hors de la carte (rattaché à la
  // maison-mère, à un autre compte) se juge à part : nommé s'il est visible,
  // « hors périmètre » s'il existe sans l'être, rien s'il est archivé.
  const idsDesVus = new Set(contactsVus.map((c) => c.id));
  const managersHorsCarte = [
    ...new Set(contactsVus.map((c) => c.managerId).filter((id): id is string => id !== null && !idsDesVus.has(id))),
  ];
  const [managersVisibles, managersActifs] = managersHorsCarte.length
    ? await Promise.all([
        db.contact.findMany({ where: { id: { in: managersHorsCarte }, ...ACTIF, ...filtreContacts(perimetre) }, select: { id: true } }),
        db.contact.findMany({ where: { id: { in: managersHorsCarte }, ...ACTIF }, select: { id: true } }),
      ])
    : [[], []];
  for (const manager of managersVisibles) idsDesVus.add(manager.id);
  const managersCaches = new Set(managersActifs.map((m) => m.id).filter((id) => !idsDesVus.has(id)));
  const relation = await relationsDes(contactsVus.map((c) => c.id), maintenant);
  const personnes: (PersonneDeLaCarte & { compteId: string | null })[] = contactsVus.map((contact) => ({
    id: contact.id,
    nom: nomComplet(contact.prenom, contact.nom),
    poste: contact.intitulePoste,
    departement: contact.departement,
    familleDirection: familleEffective(contact).famille,
    familleDeduite: familleEffective(contact).deduite,
    familleDeclaree: contact.familleDirection,
    roleInfluence: contact.roleInfluence,
    relationDeclaree: contact.relationDeclaree,
    ...relation(contact.id, contact.relationDeclaree),
    optOut: contact.optOut,
    citeParUnCandidat: contact.source === "CITE_PAR_CANDIDAT",
    reporteA: !contact.manager
      ? null
      : idsDesVus.has(contact.manager.id)
        ? { id: contact.manager.id, nom: nomComplet(contact.manager.prenom, contact.manager.nom) }
        : managersCaches.has(contact.manager.id)
          ? "HORS_PERIMETRE"
          : null,
    compteId: contact.compteId,
  }));
  const ordreFamille = new Map<string, number>(FAMILLES_DIRECTION.map((f, index) => [f.valeur, index]));
  const comptes = comptesVus.map((c) => {
    const siennes = personnes.filter((p) => p.compteId === c.id);
    const familles = [...new Set(siennes.map((p) => p.familleDirection))].sort(
      (a, b) => (a === null ? 99 : (ordreFamille.get(a) ?? 98)) - (b === null ? 99 : (ordreFamille.get(b) ?? 98)),
    );
    return {
      id: c.id,
      nom: c.nom,
      statut: c.statut,
      compteParentId: c.compteParentId,
      courant: c.id === compte.id,
      directions: familles.map((famille) => ({
        famille,
        personnes: siennes
          .filter((p) => p.familleDirection === famille)
          .sort(
            (a, b) =>
              (ORDRE_ROLE.get(a.roleInfluence ?? "") ?? 99) - (ORDRE_ROLE.get(b.roleInfluence ?? "") ?? 99) ||
              a.nom.localeCompare(b.nom, "fr"),
          ),
      })),
    };
  });

  // --- Nos gens : consultants (missions) et candidats (expériences) ---
  // UNE PERSONNE N'APPARAÎT QUE SI L'ON VOIT SA FICHE (règle du vivier), et
  // une mission que si l'on voit la MISSION (le client d'un consultant est
  // une information commerciale, règle 19). Le reste est compté.
  const visiblesIds = new Set<string>();
  const cachesIds = new Set<string>();
  const nomDuCompte = new Map(comptesDeLaCarte.map((c) => [c.id, c.nom]));
  const consultants = [];
  for (const mission of missions) {
    const candidat = mission.candidat;
    const vu =
      !candidat.anonymiseLe &&
      ficheVisible(perimetre, mission) &&
      personneVisible(contexte, perimetre, candidat, candidat.missions);
    if (!vu) {
      cachesIds.add(candidat.id);
      continue;
    }
    visiblesIds.add(candidat.id);
    consultants.push({
      candidatId: candidat.id,
      nom: nomComplet(candidat.prenom, candidat.nom),
      missionId: mission.id,
      enCours: mission.statut === "A_DEMARRER" || mission.statut === "EN_COURS",
      debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
      fin: mission.finReelleLe ?? mission.finPrevueLe,
      compte: nomDuCompte.get(mission.compteId) ?? null,
    });
  }
  const anciens = [];
  const references = [];
  for (const experience of experiences) {
    const candidat = experience.candidat;
    const vu = !candidat.anonymiseLe && personneVisible(contexte, perimetre, candidat, candidat.missions);
    if (!vu) {
      cachesIds.add(candidat.id);
      continue;
    }
    visiblesIds.add(candidat.id);
    anciens.push({
      candidatId: candidat.id,
      nom: nomComplet(candidat.prenom, candidat.nom),
      consultant: candidat.statut === "CONSULTANT",
      debut: experience.debut,
      fin: experience.fin,
      entite: experience.entiteCitee,
      direction: experience.direction,
      role: experience.role,
      compte: experience.compteId ? (nomDuCompte.get(experience.compteId) ?? null) : null,
    });
    if (experience.interlocuteurNom || experience.interlocuteurContact) {
      const contact = experience.interlocuteurContact;
      const contactVu = contact && ficheVisible(perimetre, contact) ? contact : null;
      references.push({
        experienceId: experience.id,
        candidatId: candidat.id,
        citePar: nomComplet(candidat.prenom, candidat.nom),
        interlocuteur: contactVu ? nomComplet(contactVu.prenom, contactVu.nom) : experience.interlocuteurNom,
        fonction: experience.interlocuteurFonction,
        contactId: contactVu?.id ?? null,
        optOut: contactVu?.optOut ?? false,
        accordReference: experience.accordReference,
        accordReferenceLe: experience.accordReferenceLe,
        citeLe: experience.creeLe,
        // LA RÉFÉRENCE N'EST PROPOSÉE QU'AVEC L'ACCORD DU CANDIDAT, à un
        // contact rattaché, visible et non opposé au démarchage.
        proposable: experience.accordReference === "OUI" && Boolean(contactVu) && !contactVu?.optOut,
      });
    }
  }
  // Une personne vue par une mission et cachée par une autre reste VUE : le
  // compte des cachés ne la reprend pas.
  const personnesHorsPerimetre = [...cachesIds].filter((id) => !visiblesIds.has(id)).length;

  // --- Les trous du compte lui-même ---
  const vusIds = new Set(contactsVus.map((c) => c.id));
  const trous = trousDuCompte(
    directionsAttendues,
    tousLesContactsDuCompte.map((c) => ({
      familleDirection: familleEffective(c).famille,
      roleInfluence: c.roleInfluence,
      visible: vusIds.has(c.id),
    })),
  );

  return reussite({
    compte: { id: compte.id, nom: compte.nom },
    meres: meres.map((m) => ({ id: m.id, nom: m.nom, visible: compteVisible(perimetre, m) })),
    comptes,
    filialesAilleurs: comptesDeLaCarte.length - comptesVus.length,
    contactsHorsPerimetre: nombreDeContacts - contactsVus.length,
    consultants,
    anciens,
    references,
    personnesHorsPerimetre,
    directionsAttendues,
    trous,
  });
}

export type Cartographie = Extract<Awaited<ReturnType<typeof lireCartographie>>, { succes: true }>["donnees"];

// =============================================================================
//  IC4 — Le score et la priorisation
// =============================================================================

/** Les statuts classés par « les 10 comptes à travailler » (décision du 25/11/2026). */
const STATUTS_CLASSES = ["PROSPECT", "PROSPECT_QUALIFIE", "CLIENT_INACTIF", "CLIENT"];
/** Le filtre « prospects seulement ». */
const STATUTS_PROSPECTS = ["PROSPECT", "PROSPECT_QUALIFIE"];
/**
 * Les types classés : une ESN concurrente ou un partenaire ne se « travaille »
 * pas comme un client. Écrit comme un ensemble à INCLURE (règle 17).
 */
const TYPES_CLASSES = ["CLIENT_FINAL", "CABINET_CONSEIL", "AUTRE"];

const ID_PARAMETRES = "GENERAL";

/** Les six poids réglés (Réglages du pilotage), ou ceux validés par défaut. */
export async function lirePoidsScore(): Promise<PoidsScore> {
  const parametres = await db.parametresPilotage.findUnique({ where: { id: ID_PARAMETRES } });
  if (!parametres) return POIDS_PAR_DEFAUT;
  return {
    signaux: parametres.poidsSignaux,
    relation: parametres.poidsRelation,
    couverture: parametres.poidsCouverture,
    nosGens: parametres.poidsNosGens,
    besoins: parametres.poidsBesoins,
    dsi: parametres.poidsDsi,
  };
}

/** « AAAA-MM » de la date, pour comparer aux mois des expériences. */
function moisDe(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * LES DONNÉES DU SCORE, pour une liste de comptes, EN QUELQUES REQUÊTES.
 *
 * SANS PÉRIMÈTRE, volontairement : le score est le même pour tous les
 * lecteurs (décision du 25/11/2026), comme l'occupation d'un consultant
 * (règle 19). Rien d'identifiant n'en sort : des nombres, des niveaux et des
 * familles — jamais un nom. Ce n'est pas un chiffre d'affaires ni une marge :
 * le masque des chiffres (règle 32) ne s'y applique pas.
 */
async function donneesDuScore(compteIds: string[], directionsAttendues: string[], maintenant: Date) {
  const vide = new Map<string, DonneesScore & { tousLesContacts: { familleDirection: string | null; roleInfluence: string | null; id: string }[] }>();
  if (compteIds.length === 0) return vide;
  const ilYa = (mois: number) => {
    const date = new Date(maintenant);
    date.setMonth(date.getMonth() - mois);
    return date;
  };
  const limiteMissions = ilYa(36);
  const limiteExperiences = moisDe(ilYa(60));
  const limiteBesoins = ilYa(24);

  const [signaux, contacts, missions, experiences, besoins] = await Promise.all([
    db.tache.findMany({
      where: { compteId: { in: compteIds }, sourceExterne: "RADAR", ...ACTIF },
      select: { compteId: true, sourceExterneId: true },
    }),
    db.contact.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF },
      select: {
        id: true,
        compteId: true,
        familleDirection: true,
        intitulePoste: true,
        departement: true,
        roleInfluence: true,
        relationDeclaree: true,
      },
    }),
    db.mission.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS", "TERMINEE"] } },
      select: { compteId: true, statut: true, candidatId: true, finReelleLe: true, finPrevueLe: true },
    }),
    db.experienceCandidat.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF, candidat: { is: { anonymiseLe: null } } },
      select: {
        compteId: true,
        candidatId: true,
        fin: true,
        accordReference: true,
        interlocuteurNom: true,
        interlocuteurContactId: true,
      },
    }),
    db.besoin.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF, creeLe: { gte: limiteBesoins } },
      select: {
        compteId: true,
        _count: {
          select: {
            positionnements: { where: { etape: "R_PLUS", ...ACTIF } },
            missions: { where: { demarrageReelLe: { not: null } } },
          },
        },
      },
    }),
  ]);
  const relation = await relationsDes(contacts.map((c) => c.id), maintenant);

  const resultat = vide;
  for (const compteId of compteIds) {
    const siens = contacts.filter((c) => c.compteId === compteId);
    const sesMissions = missions.filter((m) => m.compteId === compteId);
    const sesExperiences = experiences.filter((e) => e.compteId === compteId);
    const sesBesoins = besoins.filter((b) => b.compteId === compteId);
    resultat.set(compteId, {
      signaux: signaux
        .filter((s) => s.compteId === compteId)
        .map((s) => lireCleSignal(s.sourceExterneId))
        .filter((s): s is { date: Date; type: string } => s !== null),
      contacts: siens.map((contact) => {
        const { famille } = familleEffective(contact);
        return {
          roleInfluence: contact.roleInfluence,
          familleDirection: famille,
          aLaDsi: famille === "DSI",
          niveau: relation(contact.id, contact.relationDeclaree).niveau,
        };
      }),
      directionsAttendues,
      consultantsEnMission: new Set(
        sesMissions.filter((m) => m.statut === "A_DEMARRER" || m.statut === "EN_COURS").map((m) => m.candidatId),
      ).size,
      missionsPasseesRecentes: sesMissions.filter(
        (m) => m.statut === "TERMINEE" && (m.finReelleLe ?? m.finPrevueLe ?? maintenant) >= limiteMissions,
      ).length,
      anciensDuCompte: new Set(
        sesExperiences.filter((e) => e.fin === null || e.fin >= limiteExperiences).map((e) => e.candidatId),
      ).size,
      referencesAvecAccord: sesExperiences.filter(
        (e) => e.accordReference === "OUI" && Boolean(e.interlocuteurNom || e.interlocuteurContactId),
      ).length,
      besoinsRecents: sesBesoins.length,
      rPlusOuDPlus: sesBesoins.some((b) => b._count.positionnements > 0 || b._count.missions > 0),
      tousLesContacts: siens.map((c) => ({
        id: c.id,
        familleDirection: familleEffective(c).famille,
        roleInfluence: c.roleInfluence,
      })),
    });
  }
  return resultat;
}

/**
 * LA PROCHAINE PERSONNE de chaque compte, sur les contacts que la personne
 * VOIT : on ne propose pas d'appeler quelqu'un dont on ne peut pas ouvrir la
 * fiche. Les trous, eux, se jugent sur tous les contacts.
 */
async function prochainesPersonnes(
  compteIds: string[],
  donnees: Awaited<ReturnType<typeof donneesDuScore>>,
  directionsAttendues: string[],
  perimetre: Awaited<ReturnType<typeof perimetreDe>>,
  maintenant: Date,
  contexte: Contexte,
) {
  const [visibles, citations] = await Promise.all([
    db.contact.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF, ...filtreContacts(perimetre) },
      select: {
        id: true,
        prenom: true,
        nom: true,
        compteId: true,
        familleDirection: true,
        intitulePoste: true,
        departement: true,
        roleInfluence: true,
        relationDeclaree: true,
        optOut: true,
      },
    }),
    // Un ancien manager n'est une « référence » qu'avec l'accord du candidat.
    db.experienceCandidat.findMany({
      where: { compteId: { in: compteIds }, ...ACTIF, accordReference: "OUI", interlocuteurContactId: { not: null } },
      select: { interlocuteurContactId: true },
    }),
  ]);
  const relation = await relationsDes(visibles.map((c) => c.id), maintenant);
  const avecAccord = new Set(citations.map((c) => c.interlocuteurContactId));
  const parCompte = new Map<string, ProchainePersonne | null>();
  for (const compteId of compteIds) {
    const personnes: PersonneAApprocher[] = visibles
      .filter((c) => c.compteId === compteId)
      .map((c) => ({
        id: c.id,
        nom: nomComplet(c.prenom, c.nom),
        roleInfluence: c.roleInfluence,
        familleDirection: familleEffective(c).famille,
        ...relation(c.id, c.relationDeclaree),
        optOut: c.optOut,
        referenceAvecAccord: avecAccord.has(c.id),
      }));
    const vus = new Set(personnes.map((p) => p.id));
    const trous = trousDuCompte(
      directionsAttendues,
      (donnees.get(compteId)?.tousLesContacts ?? []).map((c) => ({ ...c, visible: vus.has(c.id) })),
    );
    parCompte.set(compteId, prochainePersonne(personnes, trous));
  }
  // Lot 14 : la suggestion se garde, avec qui suit déjà la personne.
  const proposees = [...parCompte.values()].map((p) => p?.contactId).filter((id): id is string => !!id);
  const blocages = await blocagesDeDemarchage(proposees, contexte, maintenant);
  for (const [compteId, prochaine] of parCompte) {
    const blocage = prochaine?.contactId ? blocages.get(prochaine.contactId) : undefined;
    if (prochaine && blocage) parCompte.set(compteId, { ...prochaine, suiviPar: blocage.libelle });
  }
  return parCompte;
}

/** Un compte est-il hors classement pour marchés publics (sans exception) ? */
function horsClassementPublic(compte: { marchesPublics: boolean; exceptionMarchesPublics: boolean }) {
  return compte.marchesPublics && !compte.exceptionMarchesPublics;
}

/**
 * Le score d'UN compte et sa prochaine personne : l'en-tête de sa carte.
 * Un compte public sans exception garde son score — c'est une information —,
 * mais aucune personne n'y est proposée.
 */
export async function lireScoreCompte(compteId: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const compte = await db.compte.findUnique({
    where: { id: compteId },
    select: { ...CHAMPS_COMPTE_CARTE, marchesPublics: true, exceptionMarchesPublics: true },
  });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");
  const perimetre = await perimetreDe(contexte);
  if (!compteVisible(perimetre, compte)) return echecDroit("Ce compte appartient à une autre société.", "PERIMETRE");

  const [poids, directionsAttendues] = await Promise.all([lirePoidsScore(), lireDirectionsAttendues()]);
  const donnees = await donneesDuScore([compte.id], directionsAttendues, maintenant);
  const score = calculerScoreCompte(donnees.get(compte.id)!, poids, maintenant, (f) => libelle(FAMILLES_DIRECTION, f));
  const publicSansException = horsClassementPublic(compte);
  const prochaine = publicSansException
    ? null
    : ((await prochainesPersonnes([compte.id], donnees, directionsAttendues, perimetre, maintenant, contexte)).get(compte.id) ?? null);
  return reussite({ score, prochaine, publicSansException });
}

export type OptionsComptesATravailler = { prospectsSeulement?: boolean; limite?: number };

/**
 * « LES 10 COMPTES À TRAVAILLER CETTE SEMAINE » : les comptes du portefeuille
 * (la pyramide de qui regarde, ses sociétés), classés par score.
 *
 * ÉCARTÉS : les comptes archivés, exclus, les ESN concurrentes et les
 * partenaires, et ceux du secteur public ou des marchés publics SAUF
 * exception cochée (décision de Louis du 25/11/2026) — leur nombre est
 * annoncé. Ex-æquo : la dernière interaction la plus ancienne d'abord, puis
 * le nom. RIEN N'EST DÉCIDÉ : le CRM propose, l'ingénieur d'affaires choisit.
 */
export async function lireComptesATravailler(
  contexte: Contexte,
  options: OptionsComptesATravailler = {},
  maintenant = new Date(),
) {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const perimetre = await perimetreDe(contexte);
  const limite = Math.max(1, Math.min(options.limite ?? 10, 50));
  // LE PORTEFEUILLE : les comptes visibles (société) ET portés par la
  // pyramide — un accès partagé ouvre une fiche, il ne la met pas dans
  // notre classement. Un ensemble à inclure, jamais une négation (règle 17).
  const pyramide = perimetre.total
    ? {}
    : {
        OR: [
          { proprietaireId: { in: [...perimetre.utilisateurIds] } },
          ...(perimetre.orphelins ? [{ proprietaireId: null }] : []),
        ],
      };
  const statuts = options.prospectsSeulement ? STATUTS_PROSPECTS : STATUTS_CLASSES;
  const portefeuille = await db.compte.findMany({
    where: {
      AND: [filtreComptes(perimetre), pyramide],
      ...ACTIF,
      statut: { in: statuts },
      typeCompte: { in: TYPES_CLASSES },
    },
    select: { id: true, nom: true, statut: true, marchesPublics: true, exceptionMarchesPublics: true },
  });
  const classables = portefeuille.filter((compte) => !horsClassementPublic(compte));
  const ids = classables.map((compte) => compte.id);

  const [poids, directionsAttendues, dernieresActivites] = await Promise.all([
    lirePoidsScore(),
    lireDirectionsAttendues(),
    ids.length
      ? db.activite.groupBy({
          by: ["compteId"],
          where: { compteId: { in: ids }, ...ACTIF, dateActivite: { lte: maintenant } },
          _max: { dateActivite: true },
        })
      : Promise.resolve([]),
  ]);
  const derniere = new Map(dernieresActivites.map((ligne) => [ligne.compteId, ligne._max.dateActivite]));
  const donnees = await donneesDuScore(ids, directionsAttendues, maintenant);
  const libelleFamille = (famille: string) => libelle(FAMILLES_DIRECTION, famille);

  const classes = classables
    .map((compte) => ({
      compte: { id: compte.id, nom: compte.nom, statut: compte.statut },
      score: calculerScoreCompte(donnees.get(compte.id)!, poids, maintenant, libelleFamille),
      derniereInteraction: derniere.get(compte.id) ?? null,
    }))
    .sort(
      (a, b) =>
        b.score.total - a.score.total ||
        (a.derniereInteraction?.getTime() ?? -Infinity) - (b.derniereInteraction?.getTime() ?? -Infinity) ||
        a.compte.nom.localeCompare(b.compte.nom, "fr"),
    )
    .slice(0, limite);

  const prochaines = await prochainesPersonnes(
    classes.map((c) => c.compte.id),
    donnees,
    directionsAttendues,
    perimetre,
    maintenant,
    contexte,
  );
  return reussite({
    comptes: classes.map((ligne) => ({ ...ligne, prochaine: prochaines.get(ligne.compte.id) ?? null })),
    comptesConsideres: classables.length,
    ecartesMarchesPublics: portefeuille.length - classables.length,
    prospectsSeulement: Boolean(options.prospectsSeulement),
  });
}

export type ComptesATravailler = Extract<Awaited<ReturnType<typeof lireComptesATravailler>>, { succes: true }>["donnees"];

// -----------------------------------------------------------------------------
//  Les réglages : poids du score et directions attendues
// -----------------------------------------------------------------------------

/** Ce que l'écran de réglage montre. Une LECTURE : `aLaPermission`. */
export async function lireReglagesIntelligence(contexte: Contexte) {
  if (!aLaPermission(contexte, "REGLER_PILOTAGE")) {
    return echecDroit("Votre habilitation ne permet pas de régler le score des comptes.");
  }
  const [poids, directionsAttendues] = await Promise.all([lirePoidsScore(), lireDirectionsAttendues()]);
  return reussite({ poids, directionsAttendues });
}

/**
 * Change les poids du score et les directions attendues. La somme des poids
 * fait 100 (le schéma le refuse sinon). Journalisé sur les réglages du
 * pilotage, la liste des directions en clair (« DSI, Achats → DSI, Achats,
 * Data ») : changer un poids reclasse les comptes de tout le monde.
 */
export async function modifierReglagesIntelligence(entree: unknown, contexte: Contexte) {
  const analyse = schemaReglagesIntelligence.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const { directionsAttendues, ...nouveauxPoids } = analyse.data;
  const avantDirections = await lireDirectionsAttendues();

  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresPilotage.findUnique({ where: { id: ID_PARAMETRES } })) ??
      (await transaction.parametresPilotage.create({ data: { id: ID_PARAMETRES } }));
    const modifie = await transaction.parametresPilotage.update({
      where: { id: ID_PARAMETRES },
      data: { ...nouveauxPoids, modifieParId: contexte.utilisateurId },
    });
    // Un RÉGLAGE, pas une donnée métier : la liste se réécrit en entier
    // (règle 8 vise les comptes, contacts, besoins… pas un paramètre).
    await transaction.directionAttendue.deleteMany({});
    await transaction.directionAttendue.createMany({
      data: directionsAttendues.map((famille, ordre) => ({ famille, ordre: ordre + 1 })),
    });
    const enClair = (familles: string[]) => familles.map((f) => libelle(FAMILLES_DIRECTION, f)).join(", ") || "aucune";
    await journaliserModification(
      transaction,
      "PARAMETRES_PILOTAGE",
      ID_PARAMETRES,
      { ...actuel, directionsAttendues: enClair(avantDirections) },
      { ...modifie, directionsAttendues: enClair(directionsAttendues) },
      contexte,
    );
  });
  return lireReglagesIntelligence(contexte);
}
