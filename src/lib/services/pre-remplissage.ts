/**
 * =============================================================================
 *  Service — pré-remplir une fiche depuis un fichier (lot « Pré-remplissage »)
 * =============================================================================
 *  On dépose un CV ou un export PDF LinkedIn sur « Nouveau candidat » ou
 *  « Nouveau contact », et le formulaire se remplit. Objectif : une fiche
 *  créée en moins de 30 secondes, fichier compris.
 *
 *  LA LECTURE N'ÉCRIT RIEN (règle 23) : ni base, ni disque, ni journal. Le
 *  fichier est lu en mémoire par `src/lib/cv/` — sur place, sans IA ni
 *  réseau, `tests/architecture.test.ts` le vérifie pour ce fichier aussi —,
 *  et tout ce qui en sort est une PROPOSITION que l'écran laisse corriger.
 *  L'enregistrement passe ensuite par les services ordinaires, qui
 *  revalident tout (règle 3).
 *
 *  CE QU'ON DIT DES FICHES QU'ON NE VOIT PAS suit les règles de toujours : un
 *  compte hors périmètre se décrit « chez qui, suivi par qui » (règle 32), un
 *  candidat masqué n'est qu'une correspondance sans nom (audit I3).
 *
 *  L'OPPOSITION AU DÉMARCHAGE (décisions de Louis du 02/12/2026) : pour un
 *  CONTACT, elle est annoncée dès la lecture et REFUSÉE à l'enregistrement,
 *  profil LinkedIn compris ; pour un CANDIDAT, elle n'est qu'un
 *  avertissement — elle vise la prospection, pas une candidature.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { comptesRessemblants, rattachementCertain } from "@/lib/entreprises";
import { refusFonctionEteinte, fonctionActive } from "@/lib/interrupteurs";
import { compteVisible, type Perimetre } from "@/lib/perimetre";
import { lireTexteCv, type IssueLecture } from "@/lib/cv/lecture";
import { AUCUN_CHAMP_LU, type ChampsLusDansLeCv } from "@/lib/cv/extraction";
import { lireProfil, type OrigineProfil } from "@/lib/cv/profil";
import type { ExperienceLue } from "@/lib/cv/linkedin";
import type { CorrespondanceCandidat } from "@/lib/dedoublonnage";
import { verifierFichierDocument, type FichierRecu } from "@/lib/services/documents";
import { echec, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { chercherDoublonsCandidat, creerCandidat } from "@/lib/services/candidats";
import { creerContact, preparerCreationContact, verifierEmailLibre, verifierLinkedinLibre } from "@/lib/services/contacts";
import { preparerCreationCompte } from "@/lib/services/comptes";
import { decrireCompteAilleurs } from "@/lib/services/societes";
import { oppositionCommercialeDe, verifierOpposition } from "@/lib/services/oppositions";
import type { Candidat, Contact } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Le compte d'une entreprise citée
// -----------------------------------------------------------------------------

/** Ce que l'écran propose pour l'entreprise lue dans le fichier. */
export type PropositionCompte =
  /** La même entreprise, et on la voit : retenue d'office, modifiable. */
  | { genre: "RETENU"; compteId: string; nom: string; esnConcurrente: boolean; secteurPublic: boolean }
  /** La même entreprise, chez une autre société : rien d'autre que chez qui et suivi par qui. */
  | { genre: "AILLEURS"; phrase: string }
  /** Des noms voisins qu'on voit : à choisir, ou à écarter. */
  | { genre: "VOISINS"; comptes: { id: string; nom: string }[] }
  /** Rien dans le CRM : l'écran propose « Créer le compte prospect ». */
  | { genre: "AUCUN" };

type CompteLu = {
  id: string;
  nom: string;
  siren: string | null;
  compteParentId: string | null;
  entite: string;
  proprietaireId: string | null;
  typeCompte: string;
  marchesPublics: boolean;
  exceptionMarchesPublics: boolean;
};

/**
 * Tous les comptes actifs : « est-ce la même entreprise ? » se demande sur
 * toute la base (règle 17) ; ce qu'on en MONTRE suit le périmètre.
 */
function comptesActifs(): Promise<CompteLu[]> {
  return db.compte.findMany({
    where: ACTIF,
    select: {
      id: true,
      nom: true,
      siren: true,
      compteParentId: true,
      entite: true,
      proprietaireId: true,
      typeCompte: true,
      marchesPublics: true,
      exceptionMarchesPublics: true,
    },
  });
}

async function proposerCompte(
  entreprise: string | null,
  comptes: readonly CompteLu[],
  perimetre: Perimetre,
): Promise<PropositionCompte> {
  if (!entreprise) return { genre: "AUCUN" };
  const ressemblances = comptesRessemblants({ nom: entreprise }, comptes);
  const certain = rattachementCertain(ressemblances);
  if (certain) {
    if (!compteVisible(perimetre, certain)) {
      const ailleurs = await decrireCompteAilleurs(certain.id);
      return { genre: "AILLEURS", phrase: ailleurs?.phrase ?? "Ce compte existe déjà dans le CRM." };
    }
    return {
      genre: "RETENU",
      compteId: certain.id,
      nom: certain.nom,
      // Les exclusions de l'import et des comptes à travailler, annoncées.
      esnConcurrente: certain.typeCompte === "ESN_CONCURRENT",
      secteurPublic: certain.marchesPublics && !certain.exceptionMarchesPublics,
    };
  }
  // Pas de rattachement certain : des noms voisins, ou plusieurs comptes au
  // même nom — on ne choisit pas, on propose.
  const voisins = ressemblances
    .map((ressemblance) => ressemblance.compte)
    .filter((compte) => compteVisible(perimetre, compte))
    .map((compte) => ({ id: compte.id, nom: compte.nom }));
  return voisins.length > 0 ? { genre: "VOISINS", comptes: voisins } : { genre: "AUCUN" };
}

/** Le fichier, vérifié puis lu. Commun aux deux fiches. */
async function lireLeFichier(fichier: FichierRecu, maintenant: Date) {
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;
  const { issue, texte } = await lireTexteCv(verifie.donnees.contenu, verifie.donnees.extension);
  const profil = issue === "LU" ? lireProfil(texte, maintenant) : null;
  return reussite({ issue, profil });
}

// -----------------------------------------------------------------------------
//  Candidat
// -----------------------------------------------------------------------------

export type ExperienceProposee = ExperienceLue & { compte: PropositionCompte };

export type LectureCandidat = {
  issue: IssueLecture;
  origine: OrigineProfil | null;
  champs: ChampsLusDansLeCv;
  /** Vide quand le lot « Intelligence de compte » est éteint : il porte les expériences. */
  experiences: ExperienceProposee[];
  correspondances: CorrespondanceCandidat[];
  opposition: "OUI" | "NON" | "INCONNU";
};

/**
 * Le parcours lu, avec le compte que chaque expérience rejoindrait —
 * ANNONCÉ, jamais créé. Vide quand le lot « Intelligence de compte » est
 * éteint. Le sourcing éclair (09/12/2026, porte de création d'un candidat)
 * le relit aussi, pour ne rien perdre de l'ancien formulaire.
 */
export async function proposerExperiences(
  lues: readonly ExperienceLue[],
  contexte: Contexte,
): Promise<ExperienceProposee[]> {
  if (lues.length === 0 || !fonctionActive("INTELLIGENCE_COMPTE")) return [];
  const [comptes, perimetre] = await Promise.all([comptesActifs(), perimetreDe(contexte)]);
  return Promise.all(
    lues.map(async (experience) => ({
      ...experience,
      compte: await proposerCompte(experience.entreprise, comptes, perimetre),
    })),
  );
}

export async function lireFichierPourCandidat(
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<LectureCandidat>> {
  const eteinte = refusFonctionEteinte("PRE_REMPLISSAGE");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refus) return refus;

  const lu = await lireLeFichier(fichier, maintenant);
  if (!lu.succes) return lu;
  const { issue, profil } = lu.donnees;
  const champs = profil?.champs ?? { ...AUCUN_CHAMP_LU };

  const doublons = await chercherDoublonsCandidat(
    { email: champs.email, telephone: champs.telephone, linkedinUrl: champs.linkedinUrl, prenom: champs.prenom, nom: champs.nom },
    contexte,
  );

  const experiences = await proposerExperiences(profil?.experiences ?? [], contexte);

  return reussite({
    issue,
    origine: profil?.origine ?? null,
    champs,
    experiences,
    correspondances: doublons.succes ? doublons.donnees : [],
    opposition: await oppositionCommercialeDe(champs),
  });
}

/**
 * Crée le candidat AVEC son parcours, en une transaction (le CV aussi) :
 * `creerCandidat` fait tout, ce service n'ajoute que la porte de
 * l'interrupteur quand un parcours lu accompagne la fiche.
 */
export async function creerCandidatPrerempli(
  entree: unknown,
  experiences: readonly unknown[],
  contexte: Contexte,
  cv: FichierRecu | null,
): Promise<ResultatService<Candidat>> {
  if (experiences.length > 0) {
    const eteinte = refusFonctionEteinte("PRE_REMPLISSAGE");
    if (eteinte) return eteinte;
  }
  return creerCandidat(entree, contexte, cv, experiences);
}

// -----------------------------------------------------------------------------
//  Contact
// -----------------------------------------------------------------------------

export type ChampsContactLus = {
  prenom: string | null;
  nom: string | null;
  email: string | null;
  telephone: string | null;
  linkedinUrl: string | null;
  intitulePoste: string | null;
  localisation: string | null;
  entreprise: string | null;
};

export type LectureContact = {
  issue: IssueLecture;
  origine: OrigineProfil | null;
  champs: ChampsContactLus;
  compte: PropositionCompte;
  /** Un contact existe déjà avec cet email ou ce profil : la phrase qui le dit. */
  doublon: string | null;
  /** La personne s'est opposée au démarchage : l'enregistrement sera refusé. */
  opposition: string | null;
};

export async function lireFichierPourContact(
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<LectureContact>> {
  const eteinte = refusFonctionEteinte("PRE_REMPLISSAGE");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CONTACT");
  if (refus) return refus;

  const lu = await lireLeFichier(fichier, maintenant);
  if (!lu.succes) return lu;
  const { issue, profil } = lu.donnees;

  const lus = profil?.champs ?? { ...AUCUN_CHAMP_LU };
  const champs: ChampsContactLus = {
    prenom: lus.prenom,
    nom: lus.nom,
    email: lus.email,
    telephone: lus.telephone,
    linkedinUrl: lus.linkedinUrl,
    // Le poste OCCUPÉ, plutôt que le titre du profil, souvent un slogan.
    intitulePoste: profil?.posteActuel?.role ?? lus.titre,
    localisation: lus.localisation,
    entreprise: profil?.posteActuel?.entreprise ?? null,
  };

  return reussite({ issue, origine: profil?.origine ?? null, champs, ...(await analyserChampsContact(champs, contexte)) });
}

/**
 * Ce que des champs lus disent AVANT la création : le compte proposé, un
 * doublon, une opposition. Écrit une fois — le fichier LinkedIn et l'appel
 * Flunter vers un inconnu (`flunter-inconnus.ts`) le lisent tous les deux.
 * Rien n'est décidé ici : la création ordinaire revérifie tout.
 */
export async function analyserChampsContact(
  champs: ChampsContactLus,
  contexte: Contexte,
): Promise<Pick<LectureContact, "compte" | "doublon" | "opposition">> {
  const [comptes, perimetre] = await Promise.all([comptesActifs(), perimetreDe(contexte)]);
  const compte = await proposerCompte(champs.entreprise, comptes, perimetre);

  const doublon =
    (await verifierEmailLibre(champs.email, contexte)) ?? (await verifierLinkedinLibre(champs.linkedinUrl, contexte));

  const opposition = await verifierOpposition(
    {
      email: champs.email,
      telephone: champs.telephone,
      linkedinUrl: champs.linkedinUrl,
      prenom: champs.prenom,
      nom: champs.nom,
      compteId: compte.genre === "RETENU" ? compte.compteId : null,
    },
    contexte,
  );

  return {
    compte,
    doublon: doublon?.message ?? null,
    opposition: "refus" in opposition ? opposition.refus.message : null,
  };
}

/**
 * Crée le contact et, si on l'a demandé, son compte prospect — dans UNE
 * transaction. Le compte passe par la création ordinaire
 * (`preparerCreationCompte`) : même clé d'entreprise = refus et « ouvrir la
 * fiche existante », nom voisin = « filiale ou entité distincte », droits et
 * journal. Comme à l'import, le TYPE (une ESN concurrente sort de la
 * prospection) et le secteur public se déclarent à la création.
 */
export async function creerContactPrerempli(
  contact: unknown,
  nouveauCompte: unknown | null,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  if (!nouveauCompte) return creerContact(contact, contexte);

  const eteinte = refusFonctionEteinte("PRE_REMPLISSAGE");
  if (eteinte) return eteinte;

  const compte = await preparerCreationCompte(nouveauCompte, contexte);
  if (!compte.succes) return compte;
  const fiche = await preparerCreationContact(contact, contexte, {}, { compteEnCreation: true });
  if (!fiche.succes) return fiche;

  try {
    const cree = await db.$transaction(async (transaction) => {
      const nouveau = await compte.donnees(transaction);
      return fiche.donnees(transaction, { compteId: nouveau.id, entite: nouveau.entite });
    });
    return reussite(cree);
  } catch (erreur) {
    // Deux créations au même instant : la base tranche (email unique).
    if (erreur instanceof Error && "code" in erreur && erreur.code === "P2002") {
      return echec("Ce contact vient d'être créé par quelqu'un d'autre : rechargez la page.");
    }
    throw erreur;
  }
}
