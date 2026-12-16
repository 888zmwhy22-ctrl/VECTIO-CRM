/**
 * =============================================================================
 *  Service — Porteurs des comptes et réattribution en masse (16/12/2026)
 * =============================================================================
 *  Décision de Louis : « Répartir » envoie un compte attribué à son BM ; si
 *  presque tous les comptes sont portés par la même personne, la répartition
 *  ne sert à rien. D'où, pour les Founders (`REPARTIR_SES_COMPTES`,
 *  interrupteur `LISTES_PAR_BM`, jamais en « voir comme ») :
 *
 *  · LA RÉPARTITION DES COMPTES PAR PORTEUR, société par société ;
 *  · LA RÉATTRIBUTION EN MASSE : les filtres de l'onglet Comptes, une
 *    société, un porteur d'origine, des BM — un APERÇU, puis l'écriture.
 *
 *  L'écriture passe par `attribuerComptes` (règle 29), par paquets : mêmes
 *  droits, même cascade aux contacts, même journal fiche par fiche, même
 *  refus d'un compte hors de la société du BM. LES CLIENTS NE SONT JAMAIS
 *  RÉATTRIBUÉS EN MASSE : un compte ouvert appartient à qui l'a ouvert
 *  (règle 29) ; il se réattribue un par un, depuis sa fiche. Ils sont nommés
 *  dans l'aperçu.
 * =============================================================================
 */

import type { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { filtreComptes } from "@/lib/perimetre";
import { CLAUSE_COMPTE_CLIENT } from "@/lib/prospection";
import { estRattacheAuGroupe, SELECTION_RATTACHEMENT } from "@/lib/rattachement-groupe";
import { planifierReattribution, type BmReattribution, type PlanReattribution } from "@/lib/repartition";
import { ACTIF } from "@/lib/archivage";
import { nomComplet } from "@/lib/utils";
import { schemaReattributionComptes } from "@/lib/validations";
import { attribuerComptes, clauseComptes } from "@/lib/services/comptes";
import { echec, echecValidation, reussite, type Contexte, type EchecService, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { perimetreDe, refusHorsEquipe } from "@/lib/services/perimetre";

/** Au plus autant de comptes d'un geste ; au-delà, on resserre les filtres. */
export const REATTRIBUTION_MAX = 20_000;
/** La taille d'un paquet : celle qu'accepte `attribuerComptes`. */
const PAQUET = 500;

function refusReattribution(contexte: Contexte) {
  return refusFonctionEteinte("LISTES_PAR_BM") ?? exigerPermission(contexte, "REPARTIR_SES_COMPTES");
}

export type LignePorteur = {
  porteurId: string | null;
  libelle: string;
  actif: boolean;
  comptes: number;
  clients: number;
  contacts: number;
};

/** LES COMPTES D'UNE SOCIÉTÉ PAR PORTEUR (comptes actifs, contacts actifs). */
export async function lirePorteursDesComptes(
  societe: string,
  contexte: Contexte,
): Promise<ResultatService<{ lignes: LignePorteur[]; comptes: number }>> {
  const refus = refusReattribution(contexte);
  if (refus) return refus;
  const perimetre = await perimetreDe(contexte, { partages: false });
  const clause = { AND: [{ ...ACTIF, entite: societe }, filtreComptes(perimetre)] };
  const [comptes, clients] = await Promise.all([
    db.compte.findMany({ where: clause, select: { id: true, proprietaireId: true } }),
    db.compte.findMany({ where: { AND: [clause, CLAUSE_COMPTE_CLIENT] }, select: { id: true } }),
  ]);
  const contactsParCompte = await db.contact.groupBy({
    by: ["compteId"],
    where: { ...ACTIF, compteId: { in: comptes.map((c) => c.id) } },
    _count: { _all: true },
  });
  const nbContacts = new Map(contactsParCompte.map((g) => [g.compteId, g._count._all]));
  const estClient = new Set(clients.map((c) => c.id));

  const parPorteur = new Map<string, LignePorteur>();
  for (const compte of comptes) {
    const cle = compte.proprietaireId ?? "";
    const ligne = parPorteur.get(cle) ?? { porteurId: compte.proprietaireId, libelle: "", actif: true, comptes: 0, clients: 0, contacts: 0 };
    ligne.comptes += 1;
    if (estClient.has(compte.id)) ligne.clients += 1;
    ligne.contacts += nbContacts.get(compte.id) ?? 0;
    parPorteur.set(cle, ligne);
  }
  const personnes = await db.utilisateur.findMany({
    where: { id: { in: [...parPorteur.keys()].filter(Boolean) } },
    select: { id: true, prenom: true, nom: true, actif: true },
  });
  const parId = new Map(personnes.map((p) => [p.id, p]));
  const lignes = [...parPorteur.values()]
    .map((ligne) => {
      const personne = ligne.porteurId ? parId.get(ligne.porteurId) : null;
      return {
        ...ligne,
        libelle: personne ? nomComplet(personne.prenom, personne.nom) : "Sans porteur",
        actif: personne ? personne.actif : true,
      };
    })
    .sort((a, b) => b.comptes - a.comptes || a.libelle.localeCompare(b.libelle, "fr"));
  return reussite({ lignes, comptes: comptes.length });
}

export type ApercuReattribution = PlanReattribution & {
  selectionnes: number;
  /** Les clients de la sélection : jamais réattribués en masse (règle 29). */
  clients: { compteId: string; nom: string }[];
};

type Prepare =
  | { echec: EchecService }
  | { demande: z.infer<typeof schemaReattributionComptes>; plan: PlanReattribution; selectionnes: number; clients: ApercuReattribution["clients"] };

async function preparer(entree: unknown, contexte: Contexte): Promise<Prepare> {
  const analyse = schemaReattributionComptes.safeParse(entree);
  if (!analyse.success) return { echec: echecValidation(analyse.error) };
  const demande = analyse.data;
  // LA CASCADE (règle 29) : on ne confie qu'à quelqu'un de son équipe —
  // la vérification même d'`attribuerComptes`, nommée à l'écran.
  const horsEquipe = await refusHorsEquipe(contexte, demande.bmIds);
  if (horsEquipe) return { echec: horsEquipe };

  const brut = new URLSearchParams(demande.requete);
  const perimetre = await perimetreDe(contexte, { partages: false });
  const depuis = demande.depuis === "sans" ? { proprietaireId: null } : demande.depuis ? { proprietaireId: demande.depuis } : {};
  const clause = {
    AND: [
      clauseComptes({ vue: "actifs", recherche: brut.get("q"), statut: brut.get("statut"), typeCompte: brut.get("type") }),
      { entite: demande.societe, ...depuis },
      filtreComptes(perimetre),
    ],
  };
  const total = await db.compte.count({ where: clause });
  if (total > REATTRIBUTION_MAX) {
    return {
      echec: echec(
        `${total.toLocaleString("fr-FR")} comptes correspondent : c'est plus que les ${REATTRIBUTION_MAX.toLocaleString("fr-FR")} qu'un geste peut traiter. Resserrez les filtres.`,
      ),
    };
  }
  const [comptes, clients, personnes] = await Promise.all([
    db.compte.findMany({ where: clause, orderBy: [{ nom: "asc" }, { id: "asc" }], select: { id: true, nom: true, entite: true, proprietaireId: true } }),
    db.compte.findMany({ where: { AND: [clause, CLAUSE_COMPTE_CLIENT] }, orderBy: { nom: "asc" }, select: { id: true, nom: true } }),
    db.utilisateur.findMany({
      where: { id: { in: demande.bmIds }, actif: true },
      select: {
        id: true,
        prenom: true,
        nom: true,
        // Ce qu'il faut pour savoir s'il est au Groupe (règle 32), lu par la
        // sélection de `rattachement-groupe.ts`, jamais réécrit ici.
        ...SELECTION_RATTACHEMENT,
        societes: { select: { societeCode: true, ...SELECTION_RATTACHEMENT.societes.select } },
      },
    }),
  ]);
  if (personnes.length !== new Set(demande.bmIds).size) return { echec: echec("Un des BM choisis n'est plus actif.") };
  const estClient = new Set(clients.map((c) => c.id));
  const contacts = await db.contact.groupBy({
    by: ["compteId"],
    where: { ...ACTIF, compteId: { in: comptes.map((c) => c.id) } },
    _count: { _all: true },
  });
  const nbContacts = new Map(contacts.map((g) => [g.compteId, g._count._all]));
  const bms: BmReattribution[] = demande.bmIds.map((id) => {
    const p = personnes.find((x) => x.id === id)!;
    return { id, libelle: nomComplet(p.prenom, p.nom), societes: p.societes.map((s) => s.societeCode), auGroupe: estRattacheAuGroupe(p) };
  });
  const plan = planifierReattribution(
    comptes
      .filter((c) => !estClient.has(c.id))
      .map((c) => ({ id: c.id, nom: c.nom, entite: c.entite, porteurId: c.proprietaireId, contacts: nbContacts.get(c.id) ?? 0 })),
    bms,
  );
  return { demande, plan, selectionnes: comptes.length, clients: clients.map((c) => ({ compteId: c.id, nom: c.nom })) };
}

/** L'APERÇU : par BM, les comptes qu'il reprend ; les clients et les écartés nommés. Rien n'est écrit. */
export async function apercuReattribution(entree: unknown, contexte: Contexte): Promise<ResultatService<ApercuReattribution>> {
  const refus = refusReattribution(contexte);
  if (refus) return refus;
  const prepare = await preparer(entree, contexte);
  if ("echec" in prepare) return prepare.echec;
  return reussite({ ...prepare.plan, selectionnes: prepare.selectionnes, clients: prepare.clients });
}

export type BilanReattribution = ApercuReattribution & {
  faits: { bmId: string; comptes: number; contacts: number; contactsHorsPerimetre: number }[];
  /** Un paquet refusé par `attribuerComptes` : sa raison, telle quelle. */
  refus: { bmId: string; message: string }[];
};

/**
 * L'EXÉCUTION : le même calcul, refait sur les données du moment, puis
 * `attribuerComptes` par BM et par paquets de 500 — chaque paquet est une
 * transaction, journalisée fiche par fiche. Un paquet refusé est NOMMÉ, les
 * autres passent.
 */
export async function executerReattribution(entree: unknown, contexte: Contexte): Promise<ResultatService<BilanReattribution>> {
  const refus = refusReattribution(contexte);
  if (refus) return refus;
  const prepare = await preparer(entree, contexte);
  if ("echec" in prepare) return prepare.echec;
  const faits: BilanReattribution["faits"] = [];
  const refusPaquets: BilanReattribution["refus"] = [];
  for (const { bm, comptes } of prepare.plan.parBm) {
    let cumul = { comptes: 0, contacts: 0, contactsHorsPerimetre: 0 };
    for (let debut = 0; debut < comptes.length; debut += PAQUET) {
      const resultat = await attribuerComptes(
        { compteIds: comptes.slice(debut, debut + PAQUET).map((c) => c.id), proprietaireId: bm.id, avecContacts: prepare.demande.avecContacts },
        contexte,
      );
      if (!resultat.succes) {
        refusPaquets.push({ bmId: bm.id, message: resultat.message });
        continue;
      }
      cumul = {
        comptes: cumul.comptes + resultat.donnees.comptes,
        contacts: cumul.contacts + resultat.donnees.contacts,
        contactsHorsPerimetre: cumul.contactsHorsPerimetre + resultat.donnees.contactsHorsPerimetre,
      };
    }
    if (comptes.length > 0) faits.push({ bmId: bm.id, ...cumul });
  }
  return reussite({ ...prepare.plan, selectionnes: prepare.selectionnes, clients: prepare.clients, faits, refus: refusPaquets });
}
