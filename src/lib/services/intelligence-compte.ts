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

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { compteVisible, ficheVisible, filtreContacts } from "@/lib/perimetre";
import { FAMILLES_DIRECTION, ROLES_INFLUENCE, type NiveauRelation } from "@/lib/referentiels";
import { derniereInteraction, niveauRelation, type EchangeRelation } from "@/lib/relation";
import { familleEffective } from "@/lib/familles-direction";
import { nomComplet } from "@/lib/utils";
import { echecDroit, echecIntrouvable, reussite, type Contexte } from "@/lib/services/contexte";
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
