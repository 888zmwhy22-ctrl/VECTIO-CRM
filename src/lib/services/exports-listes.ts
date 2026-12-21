/**
 * =============================================================================
 *  Les exports des listes de prospection (lot 12)
 * =============================================================================
 *  Base de prospection, liste des comptes, liste des contacts : chacune
 *  rappelle LE SERVICE QUI FAIT L'ÉCRAN, avec les mêmes filtres, dans le même
 *  ordre, et pose les mêmes colonnes. Toute la sélection part, pas seulement
 *  la page affichée — mais rien de plus que la sélection : le périmètre de
 *  qui exporte s'applique déjà dans le service (règle 17).
 *
 *  L'OPPOSITION AU DÉMARCHAGE SE VOIT DANS LE FICHIER (règle 4) : la liste
 *  des contacts porte une colonne « Opposé au démarchage », et la base de
 *  prospection dit en tête qu'elle n'en contient aucun — elle les écarte par
 *  construction. Un fichier qui circule doit porter la protection avec lui.
 * =============================================================================
 */

import { departementDuContact, libelleDepartement } from "@/lib/regions";
import { type FiltresBase } from "@/lib/filtres-prospection";
import { STATUTS_COMPTE, STATUTS_CONTACT, TYPES_COMPTE, libelle } from "@/lib/referentiels";
import { PAR_PAGE_MAX } from "@/lib/services/liste";
import { nomComplet } from "@/lib/utils";
import type { TableauExport } from "@/lib/export-excel";
import type { Contexte, ResultatService } from "@/lib/services/contexte";
import { reussite } from "@/lib/services/contexte";
import { listerComptes, type FiltresComptes } from "@/lib/services/comptes";
import { listerContacts, type FiltresContacts } from "@/lib/services/contacts";
import { perimetreDe } from "@/lib/services/perimetre";
import { autoriserExport, refusExport } from "@/lib/services/exports";
import { detaillerProspects, selectionnerProspects } from "@/lib/services/prospection";
import { lireIndicateursMgt, type FiltresIndicateursMgt } from "@/lib/services/indicateurs-mgt";
import { BLOCS_MGT, formaterValeurMgt, STATUTS_INDICATEUR } from "@/lib/indicateurs-mgt";

/** Au-delà, l'export refuse plutôt que de tronquer en silence (règle 21). */
export const LIGNES_EXPORT_MAX = 20_000;

const date = (valeur: Date | null | undefined) => valeur ?? null;

/** Lit toutes les pages d'une liste paginée, dans l'ordre du service. */
async function toutesLesPages<T>(lire: (page: number) => Promise<{ lignes: T[]; total: number }>): Promise<T[] | null> {
  const premiere = await lire(1);
  if (premiere.total > LIGNES_EXPORT_MAX) return null;
  const lignes = [...premiere.lignes];
  for (let page = 2; lignes.length < premiere.total; page += 1) {
    const suite = await lire(page);
    if (suite.lignes.length === 0) break;
    lignes.push(...suite.lignes);
  }
  return lignes;
}

function trop(): ResultatService<never> {
  return {
    succes: false,
    message: `Plus de ${LIGNES_EXPORT_MAX.toLocaleString("fr-FR")} lignes : resserrez les filtres. L'export ne tronque jamais une liste en silence.`,
  };
}

/** La base de prospection, compte par compte, prospect par prospect, dans l'ordre d'appel. */
export async function exporterProspection(
  filtres: FiltresBase,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<TableauExport>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const selection = await selectionnerProspects(filtres, contexte, { maintenant });

  if (selection.stats.contacts > LIGNES_EXPORT_MAX) return trop();
  const details = await detaillerProspects(
    selection.comptes.flatMap((compte) => compte.prospects.map((p) => p.id)),
    await perimetreDe(contexte),
  );

  const lignes = selection.comptes.flatMap((compte) =>
    compte.prospects.flatMap((retenu) => {
      const p = details.get(retenu.id);
      return p ? [{ ...p, relanceLe: retenu.relanceLe, blocage: retenu.blocage }] : [];
    }).map((p) => [
      compte.nom,
      compte.id ? (compte.client ? "Client" : "Prospect") : null,
      compte.secteur,
      compte.ville,
      compte.id ? (compte.suiviPar ?? "sans porteur") : null,
      nomComplet(p.prenom, p.nom),
      p.intitulePoste,
      p.notes,
      p.mobile ?? p.telephone,
      p.email,
      p.linkedinUrl,
      p.blocage ?? (p.relanceLe ? "À rappeler" : libelle(STATUTS_CONTACT, p.statut)),
      date(p.relanceLe),
      date(p.dernierContactLe),
    ]),
  );

  const autorise = await autoriserExport("PROSPECTION", "EXCEL", { ...filtres }, lignes.length, contexte);
  if (!autorise.succes) return autorise;

  return reussite({
    feuille: "Base de prospection",
    titre: "Base de prospection",
    precisions: [
      `Exportée le ${maintenant.toLocaleString("fr-FR")} — ${selection.stats.contacts} contacts, ${selection.stats.comptes} comptes.`,
      "Les contacts opposés au démarchage n'y figurent jamais : la base les écarte.",
    ],
    colonnes: [
      { libelle: "Compte", largeur: 28 },
      { libelle: "Client / prospect", largeur: 12 },
      { libelle: "Secteur" },
      { libelle: "Ville" },
      { libelle: "Suivi par" },
      { libelle: "Prospect", largeur: 24 },
      { libelle: "Poste", largeur: 24 },
      { libelle: "Information", largeur: 40 },
      { libelle: "Téléphone" },
      { libelle: "Email", largeur: 28 },
      { libelle: "LinkedIn", largeur: 28 },
      { libelle: "Statut" },
      { libelle: "Rappel prévu", unite: "DATE" },
      { libelle: "Dernier échange", unite: "DATE" },
    ],
    lignes,
    notes:
      selection.stats.horsPerimetre > 0
        ? [`${selection.stats.horsPerimetre} prospect(s) de la sélection suivi(s) par un collègue : comptés, jamais nommés.`]
        : [],
  });
}

/** La liste des comptes, avec ses filtres, tous les résultats. */
export async function exporterComptes(
  filtres: FiltresComptes,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<TableauExport>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const comptes = await toutesLesPages((page) => listerComptes({ ...filtres, page, parPage: PAR_PAGE_MAX }, contexte));
  if (!comptes) return trop();

  const autorise = await autoriserExport("COMPTES", "EXCEL", { ...filtres, page: undefined, parPage: undefined }, comptes.length, contexte);
  if (!autorise.succes) return autorise;

  return reussite({
    feuille: "Comptes",
    titre: "Comptes",
    precisions: [`Exportés le ${maintenant.toLocaleString("fr-FR")} — ${comptes.length} comptes.`],
    colonnes: [
      { libelle: "Entreprise", largeur: 30 },
      { libelle: "Groupe" },
      { libelle: "Secteur" },
      { libelle: "Ville" },
      { libelle: "Code postal", largeur: 10 },
      { libelle: "Type" },
      { libelle: "Statut" },
      { libelle: "Contacts visibles", unite: "NOMBRE", largeur: 10 },
      { libelle: "Archivé le", unite: "DATE" },
    ],
    lignes: comptes.map((compte) => [
      compte.nom,
      compte.compteParent?.nom ?? null,
      compte.secteur,
      compte.ville,
      compte.codePostal,
      libelle(TYPES_COMPTE, compte.typeCompte),
      libelle(STATUTS_COMPTE, compte.statut),
      compte._count.contacts,
      date(compte.archiveLe),
    ]),
    notes: ["Le nombre de contacts ne compte que ceux de votre périmètre (règle 17)."],
  });
}

/** La liste des contacts, avec ses filtres ; l'opposition au démarchage est une colonne. */
export async function exporterContacts(
  filtres: FiltresContacts,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<TableauExport>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const contacts = await toutesLesPages((page) => listerContacts({ ...filtres, page, parPage: PAR_PAGE_MAX }, contexte));
  if (!contacts) return trop();

  const opposes = contacts.filter((contact) => contact.optOut).length;
  const autorise = await autoriserExport("CONTACTS", "EXCEL", { ...filtres, page: undefined, parPage: undefined }, contacts.length, contexte);
  if (!autorise.succes) return autorise;

  return reussite({
    feuille: "Contacts",
    titre: "Contacts",
    precisions: [
      `Exportés le ${maintenant.toLocaleString("fr-FR")} — ${contacts.length} contacts, dont ${opposes} opposé(s) au démarchage.`,
      "Un contact opposé au démarchage ne doit JAMAIS être démarché, ni ajouté à une liste.",
    ],
    colonnes: [
      { libelle: "Opposé au démarchage", largeur: 12 },
      { libelle: "Contact", largeur: 24 },
      { libelle: "Entreprise", largeur: 28 },
      { libelle: "Poste", largeur: 24 },
      { libelle: "Statut" },
      { libelle: "Score", unite: "NOMBRE", largeur: 8 },
      // Les coordonnées d'un contact opposé ne partent pas : on ne lui écrit pas.
      { libelle: "Email", largeur: 28 },
      { libelle: "Téléphone" },
      { libelle: "Archivé le", unite: "DATE" },
      // 11/12/2026 : une ou plusieurs sociétés du groupe, codes triés. En
      // DERNIER, pour ne décaler aucune colonne qu'un fichier existant lit.
      { libelle: "Sociétés", largeur: 18 },
      // 21/12/2026 (lot « Territoires ») : le code postal de la personne, et
      // son département (le sien, sinon celui du siège de son compte).
      { libelle: "Code postal", largeur: 10 },
      { libelle: "Département", largeur: 22 },
    ],
    lignes: contacts.map((contact) => [
      contact.optOut ? "OUI" : "non",
      nomComplet(contact.prenom, contact.nom),
      contact.compte?.nom ?? null,
      contact.intitulePoste,
      libelle(STATUTS_CONTACT, contact.statut),
      contact.scoreIcp,
      contact.optOut ? null : contact.email,
      contact.optOut ? null : (contact.mobile ?? contact.telephone),
      date(contact.archiveLe),
      contact.societes
        .map((societe) => societe.societeCode)
        .sort()
        .join(", "),
      contact.codePostal,
      departementAffiche(departementDuContact(contact, contact.compte)),
    ]),
  });
}

function departementAffiche(departement: string | null): string | null {
  return departement ? libelleDepartement(departement) : null;
}

/**
 * 09/12/2026 — Le tableau des indicateurs qualité, au format MGT-TAB-001 :
 * Bloc, Indicateur, Cible, Dernière valeur, Statut, Fréquence, Pilote,
 * Commentaires / Actions — les colonnes du fichier, dans son ordre. AUCUNE
 * DONNÉE PERSONNELLE (décision de Louis) : le pilote part par son intitulé
 * de poste, jamais par son nom, et aucune fiche du détail ne part.
 */
export async function exporterIndicateursQualite(
  filtres: FiltresIndicateursMgt,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<TableauExport>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const tableau = await lireIndicateursMgt(filtres, contexte, maintenant);
  if (!tableau.succes) return tableau;
  const { lignes, societe, societes, mois } = tableau.donnees;

  const autorise = await autoriserExport("INDICATEURS_QUALITE", "EXCEL", { societe, mois }, lignes.length, contexte);
  if (!autorise.succes) return autorise;

  const nomSociete = societes.find((s) => s.valeur === societe)?.libelle ?? societe;
  const estimes = lignes.filter((ligne) => ligne.mesure.estime && ligne.mesure.valeur !== null).length;
  return reussite({
    feuille: "Dashboard",
    titre: `TABLEAU DE BORD DES INDICATEURS QUALITÉ — ${nomSociete.toUpperCase()} — ${mois}`,
    precisions: [`Exporté le ${maintenant.toLocaleString("fr-FR")} — ${lignes.length} indicateurs, format MGT-TAB-001.`],
    colonnes: [
      { libelle: "Bloc", largeur: 8 },
      { libelle: "Indicateur", largeur: 48 },
      { libelle: "Cible", largeur: 16 },
      { libelle: "Dernière valeur", largeur: 18 },
      { libelle: "Statut", largeur: 16 },
      { libelle: "Fréquence", largeur: 26 },
      { libelle: "Pilote", largeur: 22 },
      { libelle: "Commentaires / Actions", largeur: 48 },
    ],
    lignes: lignes.map((ligne) => [
      BLOCS_MGT.find((bloc) => bloc.valeur === ligne.bloc)?.valeur ?? ligne.bloc,
      ligne.libelle,
      ligne.cibleTexte || null,
      ligne.mesure.valeur === null ? null : `${ligne.mesure.estime ? "≈ " : ""}${formaterValeurMgt(ligne.mesure.valeur, ligne.unite)}`,
      ligne.statut ? (STATUTS_INDICATEUR.find((s) => s.valeur === ligne.statut)?.libelle ?? ligne.statut) : null,
      ligne.frequenceLibelle,
      ligne.piloteRole,
      ligne.commentaire,
    ]),
    notes: [
      ...(estimes > 0 ? [`« ≈ » : valeur estimée (CRA théorique du CRM) — ${estimes} indicateur(s).`] : []),
      "Le pilote est désigné par son intitulé de poste : aucune donnée personnelle dans ce fichier.",
    ],
  });
}
