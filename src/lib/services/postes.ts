/**
 * =============================================================================
 *  Service — Les postes et le poste de chacun (lot « Variable »)
 * =============================================================================
 *  Un POSTE dit comment une personne est payée (Business Manager, BUM…), là où
 *  l'habilitation dit ce qu'elle peut faire. Les deux sont des données et ne
 *  se déduisent pas l'un de l'autre.
 *
 *  Le poste d'une personne est DATÉ et s'empile : passer de BM à BUM le
 *  1er mars ajoute une ligne, et n'efface pas les deux mois de BM — dont les
 *  primes restent dues. Tout passe par la permission `GERER_VARIABLES`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { posteEnVigueur, type AffectationPoste } from "@/lib/postes";
import { schemaModificationPoste, schemaPoste, schemaPosteUtilisateur } from "@/lib/validations";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { cleJour } from "@/lib/periodes";
import { refusDansLePasseValide } from "@/lib/services/verrou-variable";
import { nomDHabilitationAffiche } from "@/lib/habilitations-affichage";

export type PosteAffiche = {
  id: string;
  code: string;
  libelle: string;
  ordre: number;
  archive: boolean;
  /** Combien de personnes l'occupent aujourd'hui. */
  occupants: number;
};

/**
 * Tous les postes, dans l'ordre d'affichage. Sans droit : ce sont des noms,
 * comme les sociétés. Les archivés seulement sur demande (l'administration).
 */
export async function listerPostes(options: { archives?: boolean } = {}): Promise<PosteAffiche[]> {
  const [postes, affectations] = await Promise.all([
    db.poste.findMany({
      where: options.archives ? {} : ACTIF,
      orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
    }),
    db.posteUtilisateur.findMany({ select: { utilisateurId: true, posteId: true, du: true } }),
  ]);
  const occupants = compterOccupants(affectations, cleJour(new Date()));
  return postes.map((poste) => ({
    id: poste.id,
    code: poste.code,
    libelle: poste.libelle,
    ordre: poste.ordre,
    archive: poste.archiveLe !== null,
    occupants: occupants.get(poste.id) ?? 0,
  }));
}

/** Pour chaque poste, combien de personnes l'occupent ce jour-là. */
function compterOccupants(
  affectations: readonly (AffectationPoste & { utilisateurId: string })[],
  jour: string,
): Map<string, number> {
  const parPersonne = new Map<string, AffectationPoste[]>();
  for (const ligne of affectations) {
    parPersonne.set(ligne.utilisateurId, [...(parPersonne.get(ligne.utilisateurId) ?? []), ligne]);
  }
  const occupants = new Map<string, number>();
  for (const lignes of parPersonne.values()) {
    const posteId = posteEnVigueur(lignes, jour);
    if (posteId) occupants.set(posteId, (occupants.get(posteId) ?? 0) + 1);
  }
  return occupants;
}

export async function creerPoste(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaPoste.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const existant = await db.poste.findUnique({ where: { code: analyse.data.code } });
  if (existant) return echec("Ce code de poste existe déjà.", { code: ["Code déjà pris."] });

  const poste = await db.$transaction(async (transaction) => {
    const cree = await transaction.poste.create({
      data: { code: analyse.data.code, libelle: analyse.data.libelle, ordre: analyse.data.ordre ?? 0 },
    });
    await journaliserCreation(transaction, "POSTE", cree.id, contexte);
    return cree;
  });
  return reussite({ id: poste.id });
}

/** Renommer ou réordonner. Le code ne change jamais (règle 14). */
export async function modifierPoste(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaModificationPoste.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const avant = await db.poste.findUnique({ where: { id } });
  if (!avant) return echecIntrouvable("Ce poste n'existe plus.");
  if (avant.archiveLe) return echecEtat("Ce poste est archivé : restaurez-le avant de le modifier.");

  await db.$transaction(async (transaction) => {
    const apres = await transaction.poste.update({
      where: { id },
      data: { libelle: analyse.data.libelle, ordre: analyse.data.ordre ?? avant.ordre },
    });
    await journaliserModification(transaction, "POSTE", id, avant, apres, contexte);
  });
  return reussite({ id });
}

/**
 * Archiver un poste. REFUSÉ tant que quelqu'un l'occupe, aujourd'hui ou à une
 * date future : comme une habilitation encore portée (règle 15), on
 * réaffecte d'abord. Le passé, lui, garde le poste qu'il avait.
 */
export async function changerArchivagePoste(
  id: string,
  archiver: boolean,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const poste = await db.poste.findUnique({ where: { id } });
  if (!poste) return echecIntrouvable("Ce poste n'existe plus.");
  if (archiver === (poste.archiveLe !== null)) return reussite({ id });

  if (archiver) {
    const aujourdhui = cleJour(new Date());
    const affectations = await db.posteUtilisateur.findMany({
      select: { utilisateurId: true, posteId: true, du: true },
    });
    const occupe = (compterOccupants(affectations, aujourdhui).get(id) ?? 0) > 0;
    const aVenir = affectations.some((ligne) => ligne.posteId === id && ligne.du > aujourdhui);
    if (occupe || aVenir) {
      return avecManques(
        echecEtat("Ce poste est encore occupé (ou le sera) : affectez d'abord ces personnes à un autre poste."),
        await resoudreManques([manque("POSTE_OCCUPE", "un autre poste pour les personnes qui l'occupent")], contexte),
      );
    }
  }

  await db.$transaction(async (transaction) => {
    await transaction.poste.update({
      where: { id },
      data: archiver
        ? { archiveLe: new Date(), archiveParId: contexte.utilisateurId }
        : { archiveLe: null, archiveParId: null },
    });
    await journaliserArchivage(transaction, "POSTE", id, archiver ? "ARCHIVAGE" : "RESTAURATION", contexte);
  });
  return reussite({ id });
}

/**
 * Le poste d'une personne à partir d'un jour. Une seule ligne par jour : la
 * redonner la CORRIGE (au journal), sans en empiler une seconde.
 *
 * PERSONNE NE FIXE SON PROPRE POSTE, sauf le COSMIC FOUNDER reconnu à son
 * verrou (même règle que ses sociétés) : décider de son propre barème, c'est
 * décider de sa propre paie.
 */
export async function fixerPosteUtilisateur(
  utilisateurId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaPosteUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { posteId, du } = analyse.data;

  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { id: true, anonymiseLe: true, habilitation: { select: { verrouillee: true } } },
  });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (fiche.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");

  if (utilisateurId === contexte.utilisateurId) {
    const moi = contexte.utilisateurId
      ? await db.utilisateur.findUnique({
          where: { id: contexte.utilisateurId },
          select: { habilitation: { select: { verrouillee: true } } },
        })
      : null;
    if (moi?.habilitation?.verrouillee !== true) {
      return echecDroit("Vous ne pouvez pas fixer votre propre poste : demandez-le à votre responsable.");
    }
  }

  const verrou = await refusDansLePasseValide(du, "un changement de poste");
  if (verrou) return echecEtat(verrou);

  if (posteId) {
    const poste = await db.poste.findUnique({ where: { id: posteId } });
    if (!poste) return echec("Ce poste n'existe pas.", { posteId: ["Poste inconnu."] });
    if (poste.archiveLe) return echec("Ce poste est archivé.", { posteId: ["Poste archivé."] });
  }

  const existante = await db.posteUtilisateur.findUnique({
    where: { utilisateurId_du: { utilisateurId, du } },
  });
  if (existante && existante.posteId === posteId) return reussite({ id: existante.id });

  const id = await db.$transaction(async (transaction) => {
    if (existante) {
      const apres = await transaction.posteUtilisateur.update({
        where: { id: existante.id },
        data: { posteId, fixeParId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "POSTE_UTILISATEUR", existante.id, existante, apres, contexte);
      return existante.id;
    }
    const creee = await transaction.posteUtilisateur.create({
      data: { utilisateurId, posteId, du, fixeParId: contexte.utilisateurId },
    });
    // La création, puis ce qu'elle porte : sans le détail, l'historique dirait
    // « un poste a été fixé » sans dire lequel ni à partir de quand.
    await journaliserCreation(transaction, "POSTE_UTILISATEUR", creee.id, contexte);
    await journaliserModification(transaction, "POSTE_UTILISATEUR", creee.id, {}, creee, contexte);
    return creee.id;
  });
  return reussite({ id });
}

export type HistoriquePoste = { id: string; du: string; posteId: string | null; libelle: string | null }[];

/** L'historique des postes de plusieurs personnes, du plus ancien au plus récent. */
export async function historiquesDePostes(
  utilisateurIds: readonly string[],
): Promise<Map<string, HistoriquePoste>> {
  const lignes = await db.posteUtilisateur.findMany({
    where: { utilisateurId: { in: [...utilisateurIds] } },
    orderBy: { du: "asc" },
    select: { id: true, utilisateurId: true, du: true, posteId: true, poste: { select: { libelle: true } } },
  });
  const resultat = new Map<string, HistoriquePoste>();
  for (const ligne of lignes) {
    resultat.set(ligne.utilisateurId, [
      ...(resultat.get(ligne.utilisateurId) ?? []),
      { id: ligne.id, du: ligne.du, posteId: ligne.posteId, libelle: ligne.poste?.libelle ?? null },
    ]);
  }
  return resultat;
}

export type PersonneVariable = {
  id: string;
  prenom: string;
  nom: string;
  habilitation: string | null;
  posteEnVigueur: string | null;
  historique: HistoriquePoste;
  /** La date de signature de la lettre d'objectifs de l'année affichée. */
  lettreSigneeLe: string | null;
};

/**
 * L'administration : chaque personne active, son poste en vigueur, son
 * historique et sa lettre d'objectifs de l'année. Une LECTURE : elle ne passe
 * pas par `exigerPermission`, qui refuserait aussi en « voir comme ».
 */
export async function listerPersonnesVariable(
  contexte: Contexte,
  annee: number,
): Promise<ResultatService<PersonneVariable[]>> {
  if (!contexte.habilitation.permissions.has("GERER_VARIABLES")) {
    return echecDroit("Les postes se gèrent avec « Gérer les postes et les barèmes du variable ».");
  }
  const personnes = await db.utilisateur.findMany({
    where: { actif: true },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      habilitation: { select: { nom: true, nomAffiche: true } },
      lettresObjectifs: { where: { annee }, select: { signeeLe: true } },
    },
  });
  const historiques = await historiquesDePostes(personnes.map((personne) => personne.id));
  const aujourdhui = cleJour(new Date());
  return reussite(
    personnes.map((personne) => {
      const historique = historiques.get(personne.id) ?? [];
      const posteId = posteEnVigueur(historique, aujourdhui);
      return {
        id: personne.id,
        prenom: personne.prenom,
        nom: personne.nom,
        habilitation: personne.habilitation ? nomDHabilitationAffiche(personne.habilitation) : null,
        posteEnVigueur: historique.find((ligne) => ligne.posteId === posteId)?.libelle ?? null,
        historique,
        lettreSigneeLe: personne.lettresObjectifs[0]?.signeeLe ?? null,
      };
    }),
  );
}
