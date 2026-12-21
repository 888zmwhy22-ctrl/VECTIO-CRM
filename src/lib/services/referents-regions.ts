/**
 * =============================================================================
 *  Les référents de région (19/12/2026, retours de Sophie)
 * =============================================================================
 *  Une région (déduite du code postal du compte, `src/lib/regions.ts`) a un
 *  ou plusieurs référents : Bourgogne-Franche-Comté → Victor et Louis,
 *  Occitanie → Alexis… UNE INFORMATION, JAMAIS UN ACCÈS : le prospect affiche
 *  « Région X — référent : … », et rien n'est fermé, réservé ni attribué.
 *
 *  Lire : toute personne connectée. Régler : `GERER_MODELES_ACCROCHE` (les
 *  Founders, Administration › Aide à l'appel), par `exigerPermission` — donc
 *  rien en « voir comme » —, journalisé (objet REFERENT_REGION). Rien ne se
 *  supprime : un référent retiré reçoit `retireLe`.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { REGIONS, departementDuContact, libelleDepartement, libelleRegion, regionDuContact, type CodeRegion } from "@/lib/regions";
import { nomComplet } from "@/lib/utils";
import { echec, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserDecision } from "@/lib/services/journal";

const CODES_REGIONS = REGIONS.map((region) => region.valeur) as [CodeRegion, ...CodeRegion[]];

const schemaReferents = z.object({
  region: z.enum(CODES_REGIONS),
  utilisateurIds: z.array(z.string().min(1)).max(20),
});

/** Les référents ACTIFS de chaque région, par leur nom. */
export async function lireReferentsRegions(): Promise<Map<CodeRegion, { id: string; nom: string }[]>> {
  const lignes = await db.referentRegion.findMany({
    where: { retireLe: null },
    orderBy: { creeLe: "asc" },
    select: { region: true, utilisateur: { select: { id: true, prenom: true, nom: true } } },
  });
  const parRegion = new Map<CodeRegion, { id: string; nom: string }[]>();
  for (const ligne of lignes) {
    const region = ligne.region as CodeRegion;
    parRegion.set(region, [...(parRegion.get(region) ?? []), { id: ligne.utilisateur.id, nom: nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom) }]);
  }
  return parRegion;
}

/**
 * L'étiquette d'un prospect : « Région X — référent : … », et son département.
 * La région suit le CONTACT (21/12/2026, lot « Territoires ») : son code
 * postal propre, sinon le siège de son compte (`regionDuContact`). `null` sans
 * région (pas de code postal ni de ville sans doute) : le prospect reste à tous.
 */
export type EtiquetteRegion = { region: CodeRegion; libelle: string; referents: string[]; departement: string | null };

export function etiquetteRegion(
  contact: { codePostal?: string | null } | null | undefined,
  compte: { codePostal?: string | null; ville?: string | null } | null | undefined,
  referents: Map<CodeRegion, { id: string; nom: string }[]>,
): EtiquetteRegion | null {
  const region = regionDuContact(contact, compte);
  if (!region) return null;
  const departement = departementDuContact(contact, compte);
  return {
    region,
    libelle: libelleRegion(region),
    referents: (referents.get(region) ?? []).map((referent) => referent.nom),
    departement: departement ? libelleDepartement(departement) : null,
  };
}

/** Le réglage, pour l'écran d'administration : chaque région et ses référents. */
export async function lireReglageReferents(contexte: Contexte) {
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;
  const referents = await lireReferentsRegions();
  return reussite(
    REGIONS.map((region) => ({
      region: region.valeur,
      libelle: region.libelle,
      referents: referents.get(region.valeur) ?? [],
    })),
  );
}

/** Fixe les référents d'UNE région : ceux qui manquent s'ajoutent, les autres se retirent. */
export async function fixerReferentsRegion(entree: unknown, contexte: Contexte): Promise<ResultatService<{ modifie: boolean }>> {
  const analyse = schemaReferents.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;
  const { region } = analyse.data;
  const voulus = [...new Set(analyse.data.utilisateurIds)];

  // Seule une personne ACTIVE se choisit (règle 31).
  const personnes = await db.utilisateur.findMany({ where: { id: { in: voulus }, actif: true }, select: { id: true } });
  if (personnes.length !== voulus.length) return echec("Un référent choisi n'existe pas ou n'est plus actif.");

  const modifie = await db.$transaction(async (transaction) => {
    const lignes = await transaction.referentRegion.findMany({
      where: { region },
      include: { utilisateur: { select: { prenom: true, nom: true } } },
    });
    const actifsAvant = lignes.filter((ligne) => ligne.retireLe === null);
    const avant = actifsAvant.map((ligne) => ligne.utilisateurId);
    const aRetirer = actifsAvant.filter((ligne) => !voulus.includes(ligne.utilisateurId));
    const aAjouter = voulus.filter((id) => !avant.includes(id));
    if (aRetirer.length === 0 && aAjouter.length === 0) return false;

    const maintenant = new Date();
    for (const ligne of aRetirer) await transaction.referentRegion.update({ where: { id: ligne.id }, data: { retireLe: maintenant } });
    for (const utilisateurId of aAjouter) {
      await transaction.referentRegion.upsert({
        where: { region_utilisateurId: { region, utilisateurId } },
        create: { region, utilisateurId },
        update: { retireLe: null },
      });
    }
    const noms = async (ids: string[]) =>
      (await transaction.utilisateur.findMany({ where: { id: { in: ids } }, select: { id: true, prenom: true, nom: true } }))
        .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
        .map((personne) => nomComplet(personne.prenom, personne.nom))
        .join(", ") || "aucun";
    await journaliserDecision(
      transaction,
      "REFERENT_REGION",
      region,
      "referents",
      `${libelleRegion(region)} : ${await noms(avant)} → ${await noms(voulus)}`,
      contexte,
    );
    return true;
  });
  return reussite({ modifie });
}
