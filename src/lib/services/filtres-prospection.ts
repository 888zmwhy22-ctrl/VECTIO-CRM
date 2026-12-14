/**
 * =============================================================================
 *  Service — Filtres enregistrés de la base de prospection (lot 10c)
 * =============================================================================
 *  UN FILTRE PARTAGÉ PARTAGE DES CRITÈRES, JAMAIS DES CONTACTS. Il est relu
 *  par `selectionnerProspects` avec le périmètre de qui l'ouvre : un filtre
 *  qu'un Directeur partage à ses sociétés ne montre rien de plus à un
 *  Business Manager que ce qu'il voyait déjà (règle 17). C'est ce qui permet
 *  de partager sans rien demander à personne.
 *
 *  UNE PRÉFÉRENCE, PAS UNE DONNÉE MÉTIER : ni archivé ni journalisé — son
 *  auteur le supprime, comme une liste de prospection. Les critères sont
 *  RELUS puis RÉÉCRITS avant d'être rangés (`lireFiltresBase` puis
 *  `versRequete`) : une valeur inventée dans un appel d'API ne se retrouve
 *  pas en base, et deux filtres identiques ont le même texte.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { brutDe, lireFiltresBase, versRequete } from "@/lib/filtres-prospection";
import { nomComplet } from "@/lib/utils";
import { schemaFiltreProspection } from "@/lib/validations";
import {
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";

/**
 * Mes filtres, et ceux qu'on partage avec l'une de mes sociétés. Les miens
 * d'abord : ce sont ceux que j'utilise.
 */
export async function listerFiltresProspection(contexte: Contexte) {
  if (!contexte.utilisateurId) return [];
  const partages = contexte.societes.toutLeGroupe
    ? { partage: "SOCIETES" }
    : {
        partage: "SOCIETES",
        auteur: { is: { societes: { some: { societeCode: { in: [...contexte.societes.codes] } } } } },
      };
  const filtres = await db.filtreProspection.findMany({
    // Les VUES PARTAGÉES de l'onglet Contacts vivent dans la même table
    // (`ecran: "CONTACTS"`, `services/vues-contacts.ts`) : jamais ici.
    where: { ecran: "PROSPECTION", OR: [{ auteurId: contexte.utilisateurId }, partages] },
    orderBy: [{ nom: "asc" }],
    select: {
      id: true,
      nom: true,
      parametres: true,
      partage: true,
      auteurId: true,
      auteur: { select: { prenom: true, nom: true } },
    },
  });
  return filtres
    .map((filtre) => ({
      id: filtre.id,
      nom: filtre.nom,
      parametres: filtre.parametres,
      partage: filtre.partage,
      estAMoi: filtre.auteurId === contexte.utilisateurId,
      auteur: nomComplet(filtre.auteur.prenom, filtre.auteur.nom),
    }))
    .sort((a, b) => Number(b.estAMoi) - Number(a.estAMoi));
}

export type FiltreEnregistre = Awaited<ReturnType<typeof listerFiltresProspection>>[number];

export async function enregistrerFiltreProspection(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaFiltreProspection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "PROSPECTION_VOIR");
  if (refus) return refus;
  if (!contexte.utilisateurId) return echecDroit("Identifiez-vous pour enregistrer un filtre.");

  const lus = lireFiltresBase(brutDe(new URLSearchParams(analyse.data.parametres)));
  // « MES CONTACTS » S'ENREGISTRE « moi », JAMAIS SON IDENTIFIANT (09/12/2026) :
  // la page remplace « moi » par celui de qui l'ouvre. Figé, un filtre partagé
  // ouvrait chez un collègue les contacts de son auteur — hors de son
  // périmètre, donc une sélection vide, sans un mot.
  const parametres = versRequete(lus.porteurId === contexte.utilisateurId ? { ...lus, porteurId: "moi" } : lus);
  const cree = await db.filtreProspection.create({
    data: {
      nom: analyse.data.nom,
      parametres,
      partage: analyse.data.partage,
      auteurId: contexte.utilisateurId,
    },
    select: { id: true },
  });
  return reussite(cree);
}

/** Seul son auteur supprime un filtre : un filtre partagé n'appartient pas à ceux qui le lisent. */
export async function supprimerFiltreProspection(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const refus = exigerPermission(contexte, "PROSPECTION_VOIR");
  if (refus) return refus;

  const filtre = await db.filtreProspection.findUnique({ where: { id }, select: { auteurId: true, ecran: true } });
  // Une vue partagée des contacts ne se supprime jamais : elle s'archive.
  if (!filtre || filtre.ecran !== "PROSPECTION") return echecIntrouvable("Ce filtre n'existe plus.");
  if (filtre.auteurId !== contexte.utilisateurId) {
    return echecDroit("Seule la personne qui a enregistré ce filtre peut le supprimer.");
  }
  await db.filtreProspection.delete({ where: { id } });
  return reussite({ id });
}
