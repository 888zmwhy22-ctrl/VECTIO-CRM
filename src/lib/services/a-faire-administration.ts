/**
 * =============================================================================
 *  « À faire » de l'administration (08/12/2026, décision de Louis)
 * =============================================================================
 *  En ouvrant Administration, on voit d'abord ce qui attend : un réglage
 *  manquant, une décision en retard. Chaque ligne mène à l'écran qui la lève.
 *
 *  UNE LECTURE, CALCULÉE À L'AFFICHAGE (règle 20) : rien n'est stocké, une
 *  ligne disparaît quand ce qu'elle signale est réglé. Aucun décompte n'est
 *  réécrit ici : chaque ligne rappelle le service qui fait déjà foi (demandes
 *  d'accès, conservation RGPD, signalements, variable, charges…), avec ses
 *  propres droits. Une ligne n'est calculée que si sa TUILE est visible : on
 *  ne signale pas ce qu'on ne peut pas ouvrir.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { decalerMois, moisDe, type Mois } from "@/lib/finance/valeurs";
import type { Contexte } from "@/lib/services/contexte";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import { lireChargesDuMois } from "@/lib/services/charges";
import { moisAValider } from "@/lib/services/paie-variable";
import { lireVersionsParametresFinanciers } from "@/lib/services/parametres-financiers";
import { listerConservation } from "@/lib/services/rgpd-candidats";
import { listerConservationContacts } from "@/lib/services/rgpd-contacts";
import { compterSignalementsATraiter } from "@/lib/services/signalements";
import { listerSocietes } from "@/lib/services/societes";
import { dernierMoisValide } from "@/lib/services/verrou-variable";

export type ChoseAFaire = {
  /** La tuile qui la lève. */
  cle: string;
  libelle: string;
  detail?: string;
  bouton: string;
  href: string;
};

/** « novembre 2026 ». */
function libelleMois(mois: Mois): string {
  const [annee, numero] = mois.split("-").map(Number);
  return new Date(annee, numero - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Ce qui attend, dans l'ordre : la loi (RGPD), une personne qui attend une
 * réponse, l'argent (variable, charges, coûts), puis l'installation.
 * `tuiles` : les clés des tuiles visibles, lues par la page.
 */
export async function lireAFaireAdministration(
  contexte: Contexte,
  tuiles: ReadonlySet<string>,
  maintenant: Date = new Date(),
): Promise<ChoseAFaire[]> {
  const moisClos = decalerMois(moisDe(maintenant), -1);
  const [rgpd, acces, signalements, variable, coordonnees, parametres, charges, appelsSansAuteur] = await Promise.all([
    tuiles.has("rgpd") ? conservationEchue(contexte, maintenant) : null,
    tuiles.has("acces") ? compterDemandesEnAttente(contexte) : 0,
    tuiles.has("signalements") ? compterSignalementsATraiter(contexte) : null,
    tuiles.has("validation-variable") ? variableAValider(maintenant) : null,
    tuiles.has("organigramme") ? societesSansCoordonnees() : [],
    tuiles.has("parametres-financiers") ? lireVersionsParametresFinanciers().then((versions) => versions.length === 0) : false,
    tuiles.has("charges-mensuelles") ? societesSansCharges(contexte, moisClos) : [],
    // Lot « Listes par BM » 3 : la tuile n'est visible qu'aux Founders, interrupteur allumé.
    tuiles.has("appels-equipe") ? db.appelFlunterSansAuteur.count({ where: { traiteLe: null } }) : 0,
  ]);

  const liste: ChoseAFaire[] = [];
  if (rgpd && rgpd > 0) {
    liste.push({
      cle: "rgpd",
      libelle: `${pluriel(rgpd, "fiche a dépassé sa", "fiches ont dépassé leur")} durée de conservation`,
      detail: "Prolonger avec un motif, ou anonymiser.",
      bouton: "Décider",
      href: "/administration/rgpd",
    });
  }
  if (acces > 0) {
    liste.push({
      cle: "acces",
      libelle: `${pluriel(acces, "demande d'accès attend", "demandes d'accès attendent")} votre réponse`,
      bouton: "Répondre",
      href: "/acces",
    });
  }
  if (signalements && signalements > 0) {
    liste.push({
      cle: "signalements",
      libelle: `${pluriel(signalements, "problème signalé", "problèmes signalés")} à traiter`,
      bouton: "Traiter",
      href: "/administration/signalements",
    });
  }
  if (appelsSansAuteur > 0) {
    liste.push({
      cle: "appels-equipe",
      libelle: `${pluriel(appelsSansAuteur, "appel Flunter attend", "appels Flunter attendent")} la confirmation de son auteur`,
      detail: "Ils ne comptent dans aucune statistique tant que l'auteur n'est pas confirmé.",
      bouton: "Confirmer",
      href: "/administration/appels-equipe",
    });
  }
  if (variable) {
    liste.push({
      cle: "validation-variable",
      libelle: `Le variable de ${libelleMois(variable)} n'est pas validé`,
      detail: "À figer pour la paie.",
      bouton: "Valider",
      href: "/administration/variables/validation",
    });
  }
  if (charges.length > 0) {
    liste.push({
      cle: "charges-mensuelles",
      libelle: `Charges de ${libelleMois(moisClos)} non confirmées`,
      detail: charges.join(", "),
      bouton: "Saisir",
      href: "/direction/charges",
    });
  }
  if (parametres) {
    liste.push({
      cle: "parametres-financiers",
      libelle: "Aucun paramètre financier",
      detail: "Sans eux, le coût journalier d'un salarié ne se calcule pas.",
      bouton: "Renseigner",
      href: "/administration/parametres-financiers",
    });
  }
  if (coordonnees.length > 0) {
    liste.push({
      cle: "organigramme",
      libelle: "Coordonnées légales incomplètes",
      detail: `${coordonnees.join(", ")} : les contrats imprimeront « [à compléter] ».`,
      bouton: "Compléter",
      href: "/administration/organigramme",
    });
  }
  return liste;
}

/** Candidats et contacts dont la conservation est échue — les deux listes de l'écran RGPD. */
async function conservationEchue(contexte: Contexte, maintenant: Date): Promise<number> {
  const [candidats, contacts] = await Promise.all([
    listerConservation(contexte, maintenant),
    listerConservationContacts(contexte, maintenant),
  ]);
  return (candidats.succes ? candidats.donnees.echus.length : 0) + (contacts.succes ? contacts.donnees.totalEchus : 0);
}

/**
 * Le mois clos qui attend sa validation. Rien tant qu'aucun barème n'existe :
 * sans barème, il n'y a pas de variable à valider, et la ligne crierait
 * chaque mois pour rien.
 */
async function variableAValider(maintenant: Date): Promise<Mois | null> {
  if ((await db.bareme.count()) === 0) return null;
  const [mois, dernier] = await Promise.all([moisAValider(maintenant), dernierMoisValide()]);
  return mois === dernier ? null : mois;
}

/** Les sociétés (hors Groupe) dont un contrat imprimerait « [à compléter] ». */
async function societesSansCoordonnees(): Promise<string[]> {
  const societes = await listerSocietes();
  return societes
    .filter((societe) => !societe.couvreLeGroupe)
    .filter(({ coordonnees: c }) => !c.raisonSociale || !c.adresseSiege || !c.siren || !c.representantNom)
    .map((societe) => societe.nom);
}

/** Les sociétés dont les charges du dernier mois clos ne sont pas saisies (proposées ou vides). */
async function societesSansCharges(contexte: Contexte, mois: Mois): Promise<string[]> {
  const societes = (await listerSocietes()).filter((societe) => !societe.couvreLeGroupe);
  const lues = await Promise.all(
    societes.map(async (societe) => ({ nom: societe.nom, lu: await lireChargesDuMois({ entite: societe.code, mois }, contexte) })),
  );
  return lues
    .filter(({ lu }) => lu.succes && (lu.donnees.propose || lu.donnees.postes.every((poste) => poste.montantCentimes === null)))
    .map(({ nom }) => nom);
}
