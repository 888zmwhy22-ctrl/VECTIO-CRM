/**
 * =============================================================================
 *  Suppression définitive (lot J)
 * =============================================================================
 *  Louis veut pouvoir FAIRE DISPARAÎTRE une fiche archivée : qu'elle ne
 *  revienne ni dans une liste, ni dans les archives, ni dans une recherche, ni
 *  dans un menu de formulaire. Pour lui, l'écran se comporte exactement comme
 *  une suppression.
 *
 *  POURQUOI LA LIGNE RESTE EN BASE : une fiche supprimée a souvent une
 *  histoire — un échange compté dans les cold calls d'octobre, une mission
 *  qui a fait du chiffre d'affaires, un D+ qui a payé une prime. Effacer la
 *  ligne ferait bouger ces chiffres passés, et la règle 8 (aucune suppression
 *  des données métier) existe précisément pour cela. La suppression pose
 *  donc `supprimeLe` : toutes les LISTES et toutes les FICHES l'écartent
 *  (`filtreArchives`, `NON_SUPPRIME`), les CALCULS qui lisent `ACTIF` ou
 *  l'historique, eux, ne la voient pas et ne changent pas.
 *
 *  CE QUI PART VRAIMENT :
 *  - les données personnelles d'un candidat (non consultant) et d'un contact,
 *    par l'anonymisation ordinaire (`rgpd-candidats.ts`, `rgpd-contacts.ts`,
 *    règle 16) ;
 *  - les FICHIERS d'un CV, d'un dossier de compétences, d'un profil LinkedIn
 *    et des documents GÉNÉRÉS par le CRM, effacés du stockage (SharePoint en
 *    ligne) AVANT la base — l'ordre inverse laisserait une fiche « supprimée »
 *    dont le CV traîne encore ;
 *  - le média d'une animation (gardé en base, vidé).
 *  Les pièces que la loi oblige à garder (contrats, titres de séjour,
 *  attestations de vigilance…) restent dans le stockage, cachées avec leur
 *  fiche : elles suivent leur durée de conservation (règle 50).
 *
 *  ON NE SUPPRIME QUE CE QUI EST ARCHIVÉ (ou retiré), et JAMAIS ce dont un
 *  élément actif se sert encore : la réponse nomme ce qui bloque, avec un
 *  lien pour le régler.
 *
 *  Permission `SUPPRIMER_DEFINITIVEMENT` (les deux Founders), plus le droit
 *  de modifier la fiche. Hors du catalogue d'API : le geste ne se défait pas.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { stockageDocuments } from "@/lib/documents/stockage";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { journaliserSuppressionDefinitive, type ClientTransaction } from "@/lib/services/journal";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission, type ObjetProtege } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { anonymiserContact } from "@/lib/services/rgpd-contacts";
import type { ObjetJournalise } from "@/lib/referentiels";
import { signalerActivite } from "@/lib/signaux-activite";

// -----------------------------------------------------------------------------
//  Ce qui se supprime
// -----------------------------------------------------------------------------

export const OBJETS_SUPPRIMABLES = [
  "COMPTE",
  "CONTACT",
  "BESOIN",
  "CANDIDAT",
  "MISSION",
  "POSITIONNEMENT",
  "ACTIVITE",
  "TACHE",
  "DOCUMENT",
  "ANIMATION",
  "MODELE_DOCUMENT",
  "POSTE_CHARGE",
] as const;
export type ObjetSupprimable = (typeof OBJETS_SUPPRIMABLES)[number];

export function estObjetSupprimable(valeur: string): valeur is ObjetSupprimable {
  return (OBJETS_SUPPRIMABLES as readonly string[]).includes(valeur);
}

/**
 * Les pièces dont le FICHIER part avec la fiche : ce que le CRM a lu ou
 * produit, jamais une pièce que la loi oblige à garder. Un document généré
 * (`modeleVersionId`) part aussi : c'est un brouillon, la version signée est
 * une pièce déposée à part.
 */
export const TYPES_FICHIER_EFFACE = ["CV", "DOSSIER_COMPETENCES", "PROFIL_LINKEDIN"] as const;

function fichierAEffacer(document: { type: string; modeleVersionId: string | null }): boolean {
  return (TYPES_FICHIER_EFFACE as readonly string[]).includes(document.type) || document.modeleVersionId !== null;
}

export type Blocage = { libelle: string; href: string | null };

export type ApercuSuppression = {
  objet: ObjetSupprimable;
  id: string;
  /** Ce qu'on supprime, en clair : « le compte Méridien Tech ». */
  libelle: string;
  /** Ce qui disparaît avec, une ligne par famille (« 3 échanges »). */
  emporte: string[];
  /** Ce qui reste (pièces légales), dit plutôt que tu. */
  conserve: string[];
  /** Vide : la suppression est possible. */
  blocages: Blocage[];
  /** La fiche n'est pas archivée (ou retirée) : il faut le faire d'abord. */
  nonArchivee: boolean;
};

type DocumentLu = { id: string; type: string; modeleVersionId: string | null; cleStockage: string; fichierEffaceLe: Date | null };
const SELECTION_DOCUMENT = { id: true, type: true, modeleVersionId: true, cleStockage: true, fichierEffaceLe: true } as const;
const DOCUMENTS_VISIBLES = { where: { supprimeLe: null }, select: SELECTION_DOCUMENT } as const;

/** Tout ce que la suppression doit savoir, sans rien écrire. */
type Plan = {
  apercu: ApercuSuppression;
  /** Pour le contrôle du droit sur la fiche (périmètre). */
  droit: { objet: ObjetProtege; fiche: Parameters<typeof exigerDroitSurFiche>[3] } | { permission: Parametres };
  documents: DocumentLu[];
  anonymiser: "CANDIDAT" | "CONTACT" | null;
  masquer: (client: ClientTransaction, maintenant: Date) => Promise<void>;
  objetJournal: ObjetJournalise;
};
type Parametres = Parameters<typeof exigerPermission>[1];

function pluriel(n: number, singulier: string, plurielMot: string): string {
  return `${n} ${n > 1 ? plurielMot : singulier}`;
}

function familles(lignes: [number, string, string][]): string[] {
  return lignes.filter(([n]) => n > 0).map(([n, s, p]) => pluriel(n, s, p));
}

function fichiers(documents: DocumentLu[]): { emporte: string[]; conserve: string[] } {
  const effaces = documents.filter(fichierAEffacer).length;
  const gardes = documents.length - effaces;
  return {
    emporte: effaces > 0 ? [`${pluriel(effaces, "fichier effacé", "fichiers effacés")} (CV, dossiers, documents générés)`] : [],
    conserve:
      gardes > 0
        ? [`${pluriel(gardes, "pièce gardée", "pièces gardées")} (contrats, pièces légales) : cachée${gardes > 1 ? "s" : ""}, conservée${gardes > 1 ? "s" : ""} le temps que la loi impose`]
        : [],
  };
}

const MISSION_ACTIVE = { statut: { in: [...STATUTS_MISSION_ACTIFS] }, supprimeLe: null };
const NON_ARCHIVE = { archiveLe: null, supprimeLe: null } as const;

function nomMission(m: { candidat: { prenom: string; nom: string }; compte: { nom: string } }): string {
  return `la mission de ${m.candidat.prenom} ${m.candidat.nom} chez ${m.compte.nom}`;
}

// -----------------------------------------------------------------------------
//  Le plan de chaque objet
// -----------------------------------------------------------------------------

async function planCompte(id: string): Promise<Plan | null> {
  const compte = await db.compte.findUnique({
    where: { id, supprimeLe: null },
    include: {
      contacts: { where: { supprimeLe: null }, select: { id: true, prenom: true, nom: true, archiveLe: true } },
      besoins: { where: { supprimeLe: null }, select: { id: true, titre: true, archiveLe: true } },
      missions: {
        where: { supprimeLe: null },
        select: { id: true, statut: true, candidat: { select: { prenom: true, nom: true } }, compte: { select: { nom: true } } },
      },
      filiales: { where: NON_ARCHIVE, select: { id: true, nom: true } },
      documents: DOCUMENTS_VISIBLES,
      _count: { select: { activites: { where: { supprimeLe: null } }, taches: { where: { supprimeLe: null } } } },
    },
  });
  if (!compte) return null;

  const blocages: Blocage[] = [
    ...compte.contacts.filter((c) => !c.archiveLe).map((c) => ({ libelle: `Contact actif : ${c.prenom} ${c.nom}`, href: `/contacts/${c.id}` })),
    ...compte.besoins.filter((b) => !b.archiveLe).map((b) => ({ libelle: `Besoin actif : ${b.titre}`, href: `/besoins/${b.id}` })),
    ...compte.missions
      .filter((m) => STATUTS_MISSION_ACTIFS.includes(m.statut))
      .map((m) => ({ libelle: `Mission en cours ou à démarrer : ${nomMission(m)}`, href: `/missions/${m.id}` })),
    ...compte.filiales.map((f) => ({ libelle: `Filiale active : ${f.nom}`, href: `/comptes/${f.id}` })),
  ];
  const { emporte, conserve } = fichiers(compte.documents);
  const idsContacts = compte.contacts.map((c) => c.id);
  const idsBesoins = compte.besoins.map((b) => b.id);
  const idsMissions = compte.missions.map((m) => m.id);

  return {
    apercu: {
      objet: "COMPTE",
      id,
      libelle: `le compte ${compte.nom}`,
      emporte: [
        ...familles([
          [compte.contacts.length, "contact archivé", "contacts archivés"],
          [compte.besoins.length, "besoin archivé", "besoins archivés"],
          [compte.missions.length, "mission terminée", "missions terminées"],
          [compte._count.activites, "échange", "échanges"],
          [compte._count.taches, "tâche", "tâches"],
        ]),
        ...emporte,
      ],
      conserve: [
        ...conserve,
        ...(compte.missions.length > 0 ? ["le chiffre d'affaires et les marges passés restent dans les tableaux de bord"] : []),
      ],
      blocages,
      nonArchivee: compte.archiveLe === null,
    },
    droit: { objet: "COMPTE", fiche: compte },
    documents: compte.documents,
    anonymiser: null,
    objetJournal: "COMPTE",
    masquer: async (client, maintenant) => {
      // Les contacts du compte partent comme leur compte : leurs données
      // personnelles d'abord (anonymisation, plus bas), puis cachés.
      await client.contact.updateMany({ where: { id: { in: idsContacts } }, data: { supprimeLe: maintenant } });
      await client.positionnement.updateMany({ where: { besoinId: { in: idsBesoins } }, data: { supprimeLe: maintenant } });
      await client.besoin.updateMany({ where: { id: { in: idsBesoins } }, data: { supprimeLe: maintenant } });
      await client.mission.updateMany({ where: { id: { in: idsMissions } }, data: { supprimeLe: maintenant } });
      await client.activite.updateMany({ where: { compteId: id }, data: { supprimeLe: maintenant } });
      await client.tache.updateMany({ where: { compteId: id }, data: { supprimeLe: maintenant } });
      await client.document.updateMany({ where: { compteId: id }, data: { supprimeLe: maintenant } });
      // Le SIREN et le SIRET sont UNIQUES : les garder empêcherait de recréer
      // l'entreprise, ce que la suppression doit justement permettre.
      await client.compte.update({ where: { id }, data: { supprimeLe: maintenant, siren: null, siret: null } });
    },
  };
}

async function planContact(id: string): Promise<Plan | null> {
  const contact = await db.contact.findUnique({
    where: { id, supprimeLe: null },
    include: {
      ...SOCIETES_DU_CONTACT,
      besoinsDemandes: { where: NON_ARCHIVE, select: { id: true, titre: true } },
      missionsSuivies: {
        where: MISSION_ACTIVE,
        select: { id: true, candidat: { select: { prenom: true, nom: true } }, compte: { select: { nom: true } } },
      },
      _count: { select: { activites: { where: { supprimeLe: null } }, taches: { where: { supprimeLe: null } } } },
    },
  });
  if (!contact) return null;
  return {
    apercu: {
      objet: "CONTACT",
      id,
      libelle: `le contact ${contact.prenom} ${contact.nom}`,
      emporte: [
        "ses coordonnées et ses notes (effacées)",
        ...familles([
          [contact._count.activites, "échange", "échanges"],
          [contact._count.taches, "tâche", "tâches"],
        ]),
      ],
      conserve: contact.optOut ? ["son opposition au démarchage : une empreinte reste, pour qu'il ne revienne pas par un import"] : [],
      blocages: [
        ...contact.besoinsDemandes.map((b) => ({ libelle: `Besoin actif dont il est l'interlocuteur : ${b.titre}`, href: `/besoins/${b.id}` })),
        ...contact.missionsSuivies.map((m) => ({ libelle: `Interlocuteur de ${nomMission(m)}`, href: `/missions/${m.id}` })),
      ],
      nonArchivee: contact.archiveLe === null,
    },
    droit: { objet: "CONTACT", fiche: contact },
    documents: [],
    anonymiser: "CONTACT",
    objetJournal: "CONTACT",
    masquer: async (client, maintenant) => {
      await client.activite.updateMany({ where: { contactId: id }, data: { supprimeLe: maintenant } });
      await client.tache.updateMany({ where: { contactId: id }, data: { supprimeLe: maintenant } });
      await client.contact.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planBesoin(id: string): Promise<Plan | null> {
  const besoin = await db.besoin.findUnique({
    where: { id, supprimeLe: null },
    include: {
      positionnements: {
        where: { supprimeLe: null },
        select: { id: true, archiveLe: true, candidat: { select: { id: true, prenom: true, nom: true } } },
      },
      missions: {
        where: { supprimeLe: null },
        select: { id: true, statut: true, candidat: { select: { prenom: true, nom: true } }, compte: { select: { nom: true } } },
      },
      documents: DOCUMENTS_VISIBLES,
      _count: { select: { activites: { where: { supprimeLe: null } }, taches: { where: { supprimeLe: null } } } },
    },
  });
  if (!besoin) return null;
  const { emporte, conserve } = fichiers(besoin.documents);
  const idsMissions = besoin.missions.map((m) => m.id);
  return {
    apercu: {
      objet: "BESOIN",
      id,
      libelle: `le besoin ${besoin.titre}`,
      emporte: [
        ...familles([
          [besoin.positionnements.length, "positionnement", "positionnements"],
          [besoin.missions.length, "mission terminée", "missions terminées"],
          [besoin._count.activites, "échange", "échanges"],
          [besoin._count.taches, "tâche", "tâches"],
        ]),
        ...emporte,
      ],
      conserve,
      blocages: [
        ...besoin.positionnements
          .filter((p) => !p.archiveLe)
          .map((p) => ({ libelle: `Positionnement actif : ${p.candidat.prenom} ${p.candidat.nom}`, href: `/candidats/${p.candidat.id}` })),
        ...besoin.missions
          .filter((m) => STATUTS_MISSION_ACTIFS.includes(m.statut))
          .map((m) => ({ libelle: `Mission en cours ou à démarrer : ${nomMission(m)}`, href: `/missions/${m.id}` })),
      ],
      nonArchivee: besoin.archiveLe === null,
    },
    droit: { objet: "BESOIN", fiche: besoin },
    documents: besoin.documents,
    anonymiser: null,
    objetJournal: "BESOIN",
    masquer: async (client, maintenant) => {
      await client.positionnement.updateMany({ where: { besoinId: id }, data: { supprimeLe: maintenant } });
      await client.mission.updateMany({ where: { id: { in: idsMissions } }, data: { supprimeLe: maintenant } });
      await client.activite.updateMany({ where: { besoinId: id }, data: { supprimeLe: maintenant } });
      await client.tache.updateMany({ where: { besoinId: id }, data: { supprimeLe: maintenant } });
      await client.document.updateMany({ where: { besoinId: id }, data: { supprimeLe: maintenant } });
      await client.besoin.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planCandidat(id: string): Promise<Plan | null> {
  const candidat = await db.candidat.findUnique({
    where: { id, supprimeLe: null },
    include: {
      positionnements: {
        where: { supprimeLe: null },
        select: { id: true, archiveLe: true, besoin: { select: { id: true, titre: true } } },
      },
      missions: {
        where: { supprimeLe: null },
        select: { id: true, statut: true, candidat: { select: { prenom: true, nom: true } }, compte: { select: { nom: true } } },
      },
      documents: DOCUMENTS_VISIBLES,
      _count: {
        select: {
          activites: { where: { supprimeLe: null } },
          taches: { where: { supprimeLe: null } },
          entretiens: { where: { supprimeLe: null } },
        },
      },
    },
  });
  if (!candidat) return null;
  const consultant = candidat.consultantDepuisLe !== null || candidat.statut === "CONSULTANT";
  const { emporte, conserve } = fichiers(candidat.documents);
  const idsMissions = candidat.missions.map((m) => m.id);
  return {
    apercu: {
      objet: "CANDIDAT",
      id,
      libelle: `${consultant ? "le consultant" : "le candidat"} ${candidat.prenom} ${candidat.nom}`,
      emporte: [
        ...(consultant ? [] : ["son identité, ses coordonnées et ses notes (effacées)"]),
        ...familles([
          [candidat.positionnements.length, "positionnement", "positionnements"],
          [candidat.missions.length, "mission terminée", "missions terminées"],
          [candidat._count.entretiens, "entretien", "entretiens"],
          [candidat._count.activites, "échange", "échanges"],
          [candidat._count.taches, "tâche", "tâches"],
        ]),
        ...(consultant ? emporte : candidat.documents.length > 0 ? [`${pluriel(candidat.documents.length, "fichier effacé", "fichiers effacés")}`] : []),
      ],
      conserve: consultant
        ? [
            ...conserve,
            "son salaire, ses missions et son variable passés restent dans les chiffres (la fiche est cachée, pas effacée : ses données relèvent du contrat de travail)",
          ]
        : [],
      blocages: [
        ...candidat.positionnements
          .filter((p) => !p.archiveLe)
          .map((p) => ({ libelle: `Positionnement actif sur ${p.besoin.titre}`, href: `/besoins/${p.besoin.id}` })),
        ...candidat.missions
          .filter((m) => STATUTS_MISSION_ACTIFS.includes(m.statut))
          .map((m) => ({ libelle: `Mission en cours ou à démarrer : ${nomMission(m)}`, href: `/missions/${m.id}` })),
      ],
      nonArchivee: candidat.archiveLe === null,
    },
    droit: { objet: "CANDIDAT", fiche: candidat },
    // Un candidat du vivier : l'anonymisation efface TOUS ses fichiers. Un
    // consultant : seulement ceux que le CRM a lus ou produits.
    documents: consultant ? candidat.documents : [],
    anonymiser: consultant ? null : "CANDIDAT",
    objetJournal: "CANDIDAT",
    masquer: async (client, maintenant) => {
      await client.positionnement.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.mission.updateMany({ where: { id: { in: idsMissions } }, data: { supprimeLe: maintenant } });
      await client.entretien.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.experienceCandidat.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.referenceCandidat.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.activite.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.tache.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.document.updateMany({ where: { candidatId: id }, data: { supprimeLe: maintenant } });
      await client.candidat.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planMission(id: string): Promise<Plan | null> {
  const mission = await db.mission.findUnique({
    where: { id, supprimeLe: null },
    include: {
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
      documents: DOCUMENTS_VISIBLES,
      _count: { select: { renouvellements: { where: { supprimeLe: null } }, taches: { where: { supprimeLe: null } } } },
    },
  });
  if (!mission) return null;
  const { emporte, conserve } = fichiers(mission.documents);
  return {
    apercu: {
      objet: "MISSION",
      id,
      libelle: nomMission(mission),
      emporte: [
        ...familles([
          [mission._count.renouvellements, "renouvellement", "renouvellements"],
          [mission._count.taches, "tâche", "tâches"],
        ]),
        ...emporte,
      ],
      conserve: [...conserve, "son chiffre d'affaires, sa marge et le variable qu'elle a payé restent dans les chiffres passés"],
      blocages: STATUTS_MISSION_ACTIFS.includes(mission.statut)
        ? [{ libelle: "La mission est en cours ou à démarrer : clôturez-la ou annulez-la d'abord", href: `/missions/${id}` }]
        : [],
      nonArchivee: mission.archiveLe === null,
    },
    droit: { objet: "MISSION", fiche: mission },
    documents: mission.documents,
    anonymiser: null,
    objetJournal: "MISSION",
    masquer: async (client, maintenant) => {
      await client.renouvellement.updateMany({ where: { missionId: id }, data: { supprimeLe: maintenant } });
      await client.tache.updateMany({ where: { missionId: id }, data: { supprimeLe: maintenant } });
      await client.document.updateMany({ where: { missionId: id }, data: { supprimeLe: maintenant } });
      await client.mission.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planPositionnement(id: string): Promise<Plan | null> {
  const positionnement = await db.positionnement.findUnique({
    where: { id, supprimeLe: null },
    include: {
      candidat: { select: { prenom: true, nom: true } },
      besoin: { select: { titre: true } },
      mission: { select: { id: true, statut: true, supprimeLe: true } },
    },
  });
  if (!positionnement) return null;
  const mission = positionnement.mission;
  return {
    apercu: {
      objet: "POSITIONNEMENT",
      id,
      libelle: `le positionnement de ${positionnement.candidat.prenom} ${positionnement.candidat.nom} sur ${positionnement.besoin.titre}`,
      emporte: [],
      conserve: [],
      blocages:
        mission && !mission.supprimeLe && STATUTS_MISSION_ACTIFS.includes(mission.statut)
          ? [{ libelle: "Une mission en cours ou à démarrer en est née", href: `/missions/${mission.id}` }]
          : [],
      nonArchivee: positionnement.archiveLe === null,
    },
    droit: { objet: "POSITIONNEMENT", fiche: positionnement },
    documents: [],
    anonymiser: null,
    objetJournal: "POSITIONNEMENT",
    masquer: async (client, maintenant) => {
      await client.positionnement.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planActivite(id: string): Promise<Plan | null> {
  const activite = await db.activite.findUnique({ where: { id, supprimeLe: null } });
  if (!activite) return null;
  return {
    apercu: { objet: "ACTIVITE", id, libelle: `l'échange « ${activite.sujet} »`, emporte: [], conserve: [], blocages: [], nonArchivee: activite.archiveLe === null },
    droit: { objet: "ACTIVITE", fiche: { ...activite, proprietaireId: activite.auteurId } },
    documents: [],
    anonymiser: null,
    objetJournal: "ACTIVITE",
    masquer: async (client, maintenant) => {
      await client.activite.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planTache(id: string): Promise<Plan | null> {
  const tache = await db.tache.findUnique({ where: { id, supprimeLe: null } });
  if (!tache) return null;
  return {
    apercu: { objet: "TACHE", id, libelle: `la tâche « ${tache.titre} »`, emporte: [], conserve: [], blocages: [], nonArchivee: tache.archiveLe === null },
    droit: { objet: "TACHE", fiche: { ...tache, proprietaireId: tache.assigneAId } },
    documents: [],
    anonymiser: null,
    objetJournal: "TACHE",
    masquer: async (client, maintenant) => {
      await client.tache.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planDocument(id: string): Promise<Plan | null> {
  const document = await db.document.findUnique({ where: { id, supprimeLe: null }, select: { ...SELECTION_DOCUMENT, nomFichier: true, archiveLe: true } });
  if (!document) return null;
  const { emporte, conserve } = fichiers([document]);
  return {
    apercu: { objet: "DOCUMENT", id, libelle: `le document ${document.nomFichier}`, emporte, conserve, blocages: [], nonArchivee: document.archiveLe === null },
    droit: { permission: "SUPPRIMER_DEFINITIVEMENT" },
    documents: [document],
    anonymiser: null,
    objetJournal: "DOCUMENT",
    masquer: async (client, maintenant) => {
      await client.document.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

async function planAnimation(id: string): Promise<Plan | null> {
  const animation = await db.animation.findUnique({
    where: { id, supprimeLe: null },
    select: { id: true, titre: true, nomFichier: true, retireLe: true },
  });
  if (!animation) return null;
  return {
    apercu: {
      objet: "ANIMATION",
      id,
      libelle: `l'animation ${animation.titre ?? animation.nomFichier}`,
      emporte: ["son image ou sa vidéo (effacée)"],
      conserve: [],
      blocages: [],
      nonArchivee: animation.retireLe === null,
    },
    droit: { permission: "GERER_ANIMATIONS" },
    documents: [],
    anonymiser: null,
    objetJournal: "ANIMATION",
    masquer: async (client, maintenant) => {
      // Le média est en base : on le vide, il ne se servira plus jamais.
      await client.animation.update({ where: { id }, data: { supprimeLe: maintenant, contenu: new Uint8Array() } });
    },
  };
}

async function planModeleDocument(id: string): Promise<Plan | null> {
  const modele = await db.modeleDocument.findUnique({
    where: { id, supprimeLe: null },
    select: { id: true, intitule: true, type: true, entite: true, retireLe: true, _count: { select: { versions: true } } },
  });
  if (!modele) return null;
  return {
    apercu: {
      objet: "MODELE_DOCUMENT",
      id,
      libelle: `le modèle ${modele.intitule ?? modele.type} (${modele.entite})`,
      emporte: [pluriel(modele._count.versions, "version", "versions")],
      // Les documents déjà générés citent leur version de modèle (règle 47) :
      // elle reste lisible depuis eux, jamais plus proposée.
      conserve: ["les documents déjà générés depuis ce modèle restent sur leurs fiches"],
      blocages: [],
      nonArchivee: modele.retireLe === null,
    },
    droit: { permission: "GERER_MODELES_DOCUMENTS" },
    documents: [],
    anonymiser: null,
    objetJournal: "MODELE_DOCUMENT",
    masquer: async (client, maintenant) => {
      // Le type et le code sont UNIQUES par société : les garder empêcherait
      // d'y déposer un nouveau modèle, ce que la suppression doit permettre.
      // Les versions et les documents générés gardent leur lien (par l'id).
      await client.modeleDocument.update({ where: { id }, data: { supprimeLe: maintenant, code: null, type: `SUPPRIME:${id}` } });
    },
  };
}

async function planPosteCharge(id: string): Promise<Plan | null> {
  const poste = await db.posteCharge.findUnique({
    where: { id, supprimeLe: null },
    select: { id: true, libelle: true, entite: true, retireDepuis: true, _count: { select: { montants: { where: { montantCentimes: { not: 0 } } } } } },
  });
  if (!poste) return null;
  return {
    apercu: {
      objet: "POSTE_CHARGE",
      id,
      libelle: `le poste de charge ${poste.libelle}`,
      emporte: [],
      conserve: [],
      // Ses montants FONT l'EBITDA des mois passés : le cacher en les gardant
      // laisserait un total que plus aucune ligne n'explique. Retiré, il
      // disparaît déjà des mois suivants.
      blocages:
        poste._count.montants > 0
          ? [
              {
                libelle: `Ses ${pluriel(poste._count.montants, "montant saisi fait", "montants saisis font")} l'EBITDA des mois passés : retiré, il a déjà quitté les mois suivants`,
                href: "/direction/charges",
              },
            ]
          : [],
      nonArchivee: poste.retireDepuis === null,
    },
    droit: { permission: "SAISIR_FINANCE" },
    documents: [],
    anonymiser: null,
    objetJournal: "POSTE_CHARGE",
    masquer: async (client, maintenant) => {
      await client.posteCharge.update({ where: { id }, data: { supprimeLe: maintenant } });
    },
  };
}

const PLANS: Record<ObjetSupprimable, (id: string) => Promise<Plan | null>> = {
  COMPTE: planCompte,
  CONTACT: planContact,
  BESOIN: planBesoin,
  CANDIDAT: planCandidat,
  MISSION: planMission,
  POSITIONNEMENT: planPositionnement,
  ACTIVITE: planActivite,
  TACHE: planTache,
  DOCUMENT: planDocument,
  ANIMATION: planAnimation,
  MODELE_DOCUMENT: planModeleDocument,
  POSTE_CHARGE: planPosteCharge,
};

// -----------------------------------------------------------------------------
//  Lire et supprimer
// -----------------------------------------------------------------------------

/** Peut-on proposer le bouton ? (l'écran ; le service décide). */
export function peutSupprimerDefinitivement(contexte: Contexte | null): boolean {
  return contexte !== null && !contexte.observateur && aLaPermission(contexte, "SUPPRIMER_DEFINITIVEMENT");
}

async function refusDroit(contexte: Contexte, plan: Plan): Promise<EchecService | null> {
  const refusPermission = exigerPermission(contexte, "SUPPRIMER_DEFINITIVEMENT");
  if (refusPermission) return refusPermission;
  if ("permission" in plan.droit) return exigerPermission(contexte, plan.droit.permission);
  return exigerDroitSurFiche(contexte, "modifier", plan.droit.objet, plan.droit.fiche);
}

/**
 * Ce que la suppression emporterait et ce qui la bloque, pour la fenêtre de
 * confirmation. `null` sans la permission : l'écran n'offre pas le bouton.
 */
export async function apercuSuppression(
  objet: ObjetSupprimable,
  id: string,
  contexte: Contexte,
): Promise<ResultatService<ApercuSuppression>> {
  if (!estObjetSupprimable(objet)) return echecIntrouvable("Cet élément ne se supprime pas.");
  const plan = await PLANS[objet](id);
  if (!plan) return echecIntrouvable("Cet élément n'existe plus.");
  const refus = await refusDroit(contexte, plan);
  if (refus) return refus;
  return reussite(plan.apercu);
}

/**
 * Supprime définitivement. Dans cet ordre, pour qu'un échec ne laisse jamais
 * une fiche « supprimée » dont un fichier traîne : vérifier tout, effacer les
 * fichiers (puis anonymiser, qui efface les siens), et seulement alors cacher
 * la fiche et ce qui en dépend, dans une transaction, avec sa ligne au journal.
 * Rejouer après un échec reprend où l'on s'était arrêté.
 */
export async function supprimerDefinitivement(
  objet: ObjetSupprimable,
  id: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string; libelle: string }>> {
  if (!estObjetSupprimable(objet)) return echecIntrouvable("Cet élément ne se supprime pas.");
  const plan = await PLANS[objet](id);
  if (!plan) return echecIntrouvable("Cet élément n'existe plus.");
  const refus = await refusDroit(contexte, plan);
  if (refus) return refus;

  const { apercu } = plan;
  if (apercu.nonArchivee) {
    return echecEtat(`Archivez d'abord ${apercu.libelle} : seul un élément archivé se supprime définitivement.`);
  }
  if (apercu.blocages.length > 0) {
    return echecEtat(
      `${apercu.libelle.charAt(0).toUpperCase()}${apercu.libelle.slice(1)} sert encore : ${apercu.blocages.map((b) => b.libelle).join(" ; ")}.`,
    );
  }

  // 1. Les fichiers.
  const stockage = stockageDocuments();
  const effaces: string[] = [];
  try {
    for (const document of plan.documents) {
      if (!fichierAEffacer(document) || document.fichierEffaceLe) continue;
      await stockage.effacer(document.cleStockage);
      effaces.push(document.id);
    }
  } catch (erreur) {
    return echec(
      `Les fichiers n'ont pas pu être effacés (${erreur instanceof Error ? erreur.message : "erreur inconnue"}). Rien n'a été supprimé : réessayez plus tard.`,
    );
  }

  // 2. Les données personnelles, par l'anonymisation ordinaire (règle 16).
  //    Les contacts d'un compte supprimé y passent un par un.
  const aAnonymiser: { objet: "CANDIDAT" | "CONTACT"; id: string }[] = [];
  if (plan.anonymiser) aAnonymiser.push({ objet: plan.anonymiser, id });
  if (objet === "COMPTE") {
    const contacts = await db.contact.findMany({ where: { compteId: id, supprimeLe: null, anonymiseLe: null }, select: { id: true } });
    aAnonymiser.push(...contacts.map((c) => ({ objet: "CONTACT" as const, id: c.id })));
  }
  for (const cible of aAnonymiser) {
    const resultat =
      cible.objet === "CANDIDAT"
        ? await anonymiserCandidat(cible.id, contexte, maintenant, "SUPPRESSION")
        : await anonymiserContact(cible.id, {}, contexte, maintenant, "SUPPRESSION");
    if (!resultat.succes) return resultat;
  }

  // 3. Cacher, journaliser.
  await db.$transaction(async (transaction) => {
    if (effaces.length > 0) {
      await transaction.document.updateMany({
        where: { id: { in: effaces } },
        data: { fichierEffaceLe: maintenant, texteCv: null, empreinteContenu: null, supprimeLe: maintenant },
      });
    }
    await plan.masquer(transaction, maintenant);
    // Le libellé ne nomme pas une personne dont l'identité vient d'être
    // effacée : le journal ne doit pas la garder.
    await journaliserSuppressionDefinitive(
      transaction,
      plan.objetJournal,
      id,
      plan.anonymiser ? apercu.libelle.split(" ").slice(0, 2).join(" ") : apercu.libelle,
      contexte,
    );
  });
  signalerActivite();
  return reussite({ id, libelle: apercu.libelle });
}
