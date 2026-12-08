/**
 * =============================================================================
 *  Service — Les saisies de l'espace Finance (lot 17)
 * =============================================================================
 *  CRA, factures et charges mensuelles, TAPÉS À LA MAIN par les Founders
 *  (`SAISIR_FINANCE`, décision de Louis du 07/12/2026). Tout fonctionne sans
 *  Qonto ni Payfit.
 *
 *  LES MÊMES TABLES QUE LES CONNEXIONS : un CRA saisi va dans `cra_mensuels`,
 *  une facture dans `factures_clients`, avec la source `SAISIE`. Les chiffres
 *  (`lireChiffresFinanciers`) les lisent donc sans le savoir, et le jour où
 *  Qonto est allumé il ne fait que cocher « réglée » sur la facture de même
 *  numéro (`finance-synchro.ts`) — il n'en crée pas une seconde.
 *
 *  UNE SAISIE EST UNE DÉCISION, donc journalisée (objets `CRA_SAISI`,
 *  `FACTURE_SAISIE`, `CHARGES_MENSUELLES`) — à la différence d'une ligne
 *  remontée d'un outil, qu'on resynchronise (règle 26).
 *
 *  ON NE CORRIGE PAS L'OUTIL SOURCE ICI : un CRA venu de Payfit ou une facture
 *  venue de Qonto se corrige chez eux. Le service refuse de les écrire.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { SOURCE_SAISIE, TYPES_HNO } from "@/lib/referentiels";
import { decalerMois, type Mois } from "@/lib/finance/valeurs";
import { bornesDuMois, type ChargesDuMois } from "@/lib/finance";
import { schemaChargesMensuelles, schemaCraSaisi, schemaFactureSaisie } from "@/lib/validations";
import { nomComplet } from "@/lib/utils";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission, refusSansFinance } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

/** Les deux portes de toute saisie : l'interrupteur, puis la permission. */
function refusSaisie(contexte: Contexte) {
  return refusFonctionEteinte("ESPACE_FINANCE") ?? exigerPermission(contexte, "SAISIR_FINANCE");
}

/**
 * Un CRA ou une facture à la main : en plus, la saisie financière doit être
 * ouverte. FINANCE INDICATIVE (08/12/2026) : elle est mise de côté, et plus
 * rien ne crée de facture. Les CHARGES, elles, se saisissent toujours : elles
 * font l'EBITDA.
 */
function refusSaisieFinanciere(contexte: Contexte) {
  return refusFonctionEteinte("FINANCE_SAISIE") ?? refusSaisie(contexte);
}

/**
 * LIRE N'EST PAS SAISIR (correction du 07/12/2026). Les charges se LISAIENT
 * derrière `refusSaisie`, donc derrière `exigerEcriture` : en « voir comme »
 * un Founder, la page des charges tombait en 404 alors que le bouton de
 * l'espace Finance l'annonçait. Les lire demande ce que demande l'espace
 * Finance qui les affiche (`VOIR_FINANCE`) ; les écrire reste `refusSaisie`.
 */
function refusLecture(contexte: Contexte) {
  return refusFonctionEteinte("ESPACE_FINANCE") ?? refusSansFinance(contexte);
}

/**
 * La page peut-elle proposer d'écrire ? La permission ET hors « voir comme » —
 * le service refuserait de toute façon (règle 15), l'écran ne promet pas ce
 * qui serait refusé.
 */
export function peutSaisirFinance(contexte: Contexte): boolean {
  return !contexte.observateur && aLaPermission(contexte, "SAISIR_FINANCE");
}

/** La clé d'un CRA saisi : une mission, un mois. */
export function cleCraSaisi(missionId: string, mois: Mois): string {
  return `saisie:cra:${missionId}:${mois}`;
}

/** Un numéro de facture comparé sans casse ni espaces : « fa-2026 12 » = « FA-202612 ». */
export function numeroNormalise(numero: string): string {
  return numero.replace(/\s+/g, "").toUpperCase();
}

/** La clé d'une facture saisie : son numéro. Deux factures n'ont pas le même. */
export function cleFactureSaisie(numero: string): string {
  return `saisie:facture:${numeroNormalise(numero)}`;
}

async function lireMissionPourSaisie(missionId: string) {
  const mission = await db.mission.findUnique({
    where: { id: missionId },
    select: {
      id: true,
      statut: true,
      archiveLe: true,
      demarrageReelLe: true,
      demarragePrevuLe: true,
      candidatId: true,
      compteId: true,
      entite: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
    },
  });
  if (!mission) return { refus: echecIntrouvable("Cette mission n'existe plus.") } as const;
  if (mission.archiveLe) return { refus: echecEtat("Cette mission est archivée.") } as const;
  if (mission.statut === "ANNULEE_AVANT_DEMARRAGE") {
    return { refus: echecEtat("Cette mission a été annulée avant de démarrer : rien à saisir.") } as const;
  }
  return { mission } as const;
}

/**
 * PAS DE CRA NI DE FACTURE AVANT LE D+ (audit Business first) : une mission
 * « à démarrer » n'a rien produit, et un mois antérieur à son démarrage réel
 * non plus. Sans ce refus, un CRA saisi d'avance comptait du chiffre
 * d'affaires réel sur une mission que personne n'avait démarrée.
 */
function refusAvantLeDPlus(
  mission: { statut: string; demarrageReelLe: Date | null; demarragePrevuLe: Date },
  mois: Mois,
  quoi: "un CRA" | "une facture",
) {
  if (mission.statut === "A_DEMARRER") {
    return echecEtat(`Cette mission n'a pas encore démarré (pas de D+) : ${quoi} se saisit après le démarrage.`);
  }
  // Une mission reprise d'avant le CRM peut n'avoir que sa date prévue.
  const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
  const moisDuDemarrage = `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, "0")}`;
  if (mois < moisDuDemarrage) {
    return echecEtat(`Cette mission a démarré en ${moisDuDemarrage} : pas de ${quoi === "un CRA" ? "CRA" : "facture"} pour ${mois}.`);
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Le CRA d'une mission pour un mois
// -----------------------------------------------------------------------------

/** « Samedi 2 · Nuit 6 » : les HNO d'un CRA, lisibles au journal ; vide = aucune. */
function resumeHno(quantites: ReadonlyMap<string, number>): string | null {
  const morceaux = TYPES_HNO.filter((t) => (quantites.get(t.valeur) ?? 0) > 0).map(
    (t) => `${t.libelle} ${((quantites.get(t.valeur) ?? 0) / 100).toLocaleString("fr-FR")}`,
  );
  return morceaux.length === 0 ? null : morceaux.join(" · ");
}

export async function enregistrerCra(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const refus = refusSaisieFinanciere(contexte);
  if (refus) return refus;
  const analyse = schemaCraSaisi.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { missionId, mois, jours, recu, valide } = analyse.data;
  // Les HNO DEMANDÉES (une quantité absente ne change rien) : type → centièmes.
  const hnoDemandees = TYPES_HNO.flatMap((t) => {
    const quantite = analyse.data[`hno_${t.valeur}`];
    return quantite === undefined ? [] : [{ type: t.valeur, quantite }];
  });

  const lue = await lireMissionPourSaisie(missionId);
  if (lue.refus) return lue.refus;
  const { mission } = lue;
  const avantDPlus = refusAvantLeDPlus(mission, mois, "un CRA");
  if (avantDPlus) return avantDPlus;

  // PAYFIT FAIT FOI quand il a parlé : on ne tape pas à côté de lui un second
  // CRA du même consultant pour le même mois — les jours compteraient deux fois.
  const dePayfit = await db.craMensuel.findFirst({
    where: { candidatId: mission.candidatId, mois, sourceExterne: { not: SOURCE_SAISIE } },
    select: { id: true },
  });
  if (dePayfit) {
    return echecEtat("Le CRA de ce consultant pour ce mois vient déjà de Payfit : il se corrige dans Payfit.");
  }

  const cle = cleCraSaisi(missionId, mois);
  const existant = await db.craMensuel.findUnique({
    where: { sourceExterneId: cle },
    include: { hno: { select: { type: true, quantiteCentiemes: true } } },
  });
  const hnoAvant = new Map((existant?.hno ?? []).map((h) => [h.type, h.quantiteCentiemes]));
  const hnoChangees = hnoDemandees.filter((h) => (hnoAvant.get(h.type) ?? 0) !== h.quantite);
  const statut = valide ? "VALIDE" : "SAISI";
  // Validé suppose reçu : on ne valide pas un CRA qu'on n'a pas.
  const estRecu = Boolean(recu || valide);
  const recuLe = estRecu ? (existant?.recuLe ?? maintenant) : null;

  if (
    existant &&
    existant.quantiteCentiemes === jours &&
    existant.statut === statut &&
    (existant.recuLe === null) === (recuLe === null) &&
    hnoChangees.length === 0
  ) {
    return reussite({ id: existant.id });
  }

  const donnees = {
    candidatId: mission.candidatId,
    salarieExterneId: mission.candidatId,
    salarieExterneNom: nomComplet(mission.candidat.prenom, mission.candidat.nom),
    missionId,
    mois,
    quantiteCentiemes: jours,
    unite: "JOURS",
    statut,
    recuLe,
    sourceExterne: SOURCE_SAISIE,
    synchroniseLe: maintenant,
  };

  const hnoApres = new Map(hnoAvant);
  for (const h of hnoDemandees) hnoApres.set(h.type, h.quantite);

  const id = await db.$transaction(async (transaction) => {
    // Une ligne HNO ne se supprime pas : ramenée à zéro, elle reste (règle 8).
    async function ecrireHno(craId: string) {
      for (const h of hnoChangees) {
        await transaction.hnoCra.upsert({
          where: { craId_type: { craId, type: h.type } },
          create: { craId, type: h.type, quantiteCentiemes: h.quantite },
          update: { quantiteCentiemes: h.quantite },
        });
      }
    }
    if (existant) {
      const { hno: _hno, ...avant } = existant;
      const apres = await transaction.craMensuel.update({ where: { id: existant.id }, data: donnees });
      await ecrireHno(existant.id);
      await journaliserModification(
        transaction,
        "CRA_SAISI",
        existant.id,
        { ...avant, hno: resumeHno(hnoAvant) },
        { ...apres, hno: resumeHno(hnoApres) },
        contexte,
      );
      return existant.id;
    }
    const cree = await transaction.craMensuel.create({ data: { ...donnees, sourceExterneId: cle } });
    await ecrireHno(cree.id);
    await journaliserCreation(transaction, "CRA_SAISI", cree.id, contexte);
    await journaliserModification(transaction, "CRA_SAISI", cree.id, {}, { ...cree, hno: resumeHno(hnoApres) }, contexte);
    return cree.id;
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  La facture d'une mission pour un mois
// -----------------------------------------------------------------------------

/** La TVA d'un HT, en centimes, au taux en centièmes de pour cent (2000 = 20 %). */
export function tvaDe(htCentimes: number, tauxCentiemesPourcent: number): number {
  return Math.round((htCentimes * tauxCentiemesPourcent) / 10000);
}

export async function enregistrerFacture(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const refus = refusSaisieFinanciere(contexte);
  if (refus) return refus;
  const analyse = schemaFactureSaisie.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const saisie = analyse.data;

  const lue = await lireMissionPourSaisie(saisie.missionId);
  if (lue.refus) return lue.refus;
  const { mission } = lue;
  const avantDPlus = refusAvantLeDPlus(mission, saisie.mois, "une facture");
  if (avantDPlus) return avantDPlus;

  const existante = saisie.id ? await db.factureClient.findUnique({ where: { id: saisie.id } }) : null;
  if (saisie.id && !existante) return echecIntrouvable("Cette facture n'existe plus.");
  if (existante && existante.sourceExterne !== SOURCE_SAISIE) {
    return echecEtat("Cette facture vient de Qonto : elle se corrige dans Qonto.");
  }

  // UN NUMÉRO, UNE FACTURE, quelle que soit sa source : c'est par lui que
  // Qonto la retrouvera. Comparé en mémoire, sans casse ni espaces.
  const numero = saisie.numero.trim();
  const cle = numeroNormalise(numero);
  const homonymes = await db.factureClient.findMany({
    where: { numero: { not: null }, ...(existante ? { id: { not: existante.id } } : {}) },
    select: { numero: true },
  });
  if (homonymes.some((facture) => facture.numero !== null && numeroNormalise(facture.numero) === cle)) {
    return echecEtat(`La facture n° ${numero} existe déjà.`, { numero: ["Ce numéro est déjà pris."] });
  }

  if (saisie.echeanceLe && saisie.echeanceLe < saisie.emiseLe) {
    return { succes: false, code: "VALIDATION", message: "L'échéance ne peut pas précéder l'émission.", erreurs: { echeanceLe: ["Avant l'émission."] } };
  }

  const tva = tvaDe(saisie.montantHt, Number(saisie.tauxTva));
  const ttc = saisie.montantHt + tva;
  const { debut, fin } = bornesDuMois(saisie.mois);

  // « RÉGLÉE » DIT PAR QONTO NE SE RÉÉCRIT PAS À LA MAIN : la banque a vu
  // l'argent arriver, c'est elle qui fait foi.
  const regleeParQonto = existante?.reglementSource === "QONTO";
  const payeeLe = regleeParQonto ? existante!.payeeLe : (saisie.payeeLe ?? null);
  const reglement = regleeParQonto
    ? {
        statut: existante!.statut,
        payeeLe: existante!.payeeLe,
        montantPayeCentimes: existante!.montantPayeCentimes,
        reglementSource: existante!.reglementSource,
      }
    : payeeLe
      ? { statut: "PAYEE", payeeLe, montantPayeCentimes: ttc, reglementSource: SOURCE_SAISIE }
      : { statut: "A_PAYER", payeeLe: null, montantPayeCentimes: 0, reglementSource: null };

  const donnees = {
    compteId: mission.compteId,
    missionId: mission.id,
    tiersExterneNom: mission.compte.nom,
    numero,
    emiseLe: saisie.emiseLe,
    echeanceLe: saisie.echeanceLe ?? null,
    envoyeeLe: saisie.envoyeeLe ?? null,
    prestationDu: debut,
    prestationAu: fin,
    montantHtCentimes: saisie.montantHt,
    montantTvaCentimes: tva,
    montantTtcCentimes: ttc,
    ...reglement,
    synchroniseLe: maintenant,
  };

  const id = await db.$transaction(async (transaction) => {
    if (existante) {
      const apres = await transaction.factureClient.update({
        where: { id: existante.id },
        data: { ...donnees, sourceExterneId: cleFactureSaisie(numero) },
      });
      await journaliserModification(transaction, "FACTURE_SAISIE", existante.id, existante, apres, contexte);
      return existante.id;
    }
    const creee = await transaction.factureClient.create({
      data: { ...donnees, sourceExterne: SOURCE_SAISIE, sourceExterneId: cleFactureSaisie(numero) },
    });
    await journaliserCreation(transaction, "FACTURE_SAISIE", creee.id, contexte);
    await journaliserModification(transaction, "FACTURE_SAISIE", creee.id, {}, creee, contexte);
    return creee.id;
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Les charges d'un mois, par société
// -----------------------------------------------------------------------------

export async function enregistrerCharges(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ mois: string }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaChargesMensuelles.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { entite, mois } = analyse.data;
  const chargesExploitationCentimes = analyse.data.chargesExploitation ?? null;
  const amortissementsCentimes = analyse.data.amortissements ?? null;

  const societe = await db.societe.findUnique({ where: { code: entite }, select: { couvreLeGroupe: true } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");
  // Le Groupe n'a pas de charges à lui : il est la SOMME de ses sociétés.
  if (societe.couvreLeGroupe) return echecEtat("Les charges se saisissent par société : le Groupe en est la somme.");

  const existante = await db.chargesMensuelles.findUnique({ where: { entite_mois: { entite, mois } } });
  if (
    existante &&
    existante.chargesExploitationCentimes === chargesExploitationCentimes &&
    existante.amortissementsCentimes === amortissementsCentimes
  ) {
    return reussite({ mois });
  }

  await db.$transaction(async (transaction) => {
    if (existante) {
      const apres = await transaction.chargesMensuelles.update({
        where: { id: existante.id },
        data: { chargesExploitationCentimes, amortissementsCentimes, saisiParId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "CHARGES_MENSUELLES", existante.id, existante, apres, contexte);
      return;
    }
    const creee = await transaction.chargesMensuelles.create({
      data: { entite, mois, chargesExploitationCentimes, amortissementsCentimes, saisiParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "CHARGES_MENSUELLES", creee.id, contexte);
    await journaliserModification(transaction, "CHARGES_MENSUELLES", creee.id, {}, creee, contexte);
  });
  return reussite({ mois });
}

export type LigneCharges = ChargesDuMois & {
  mois: Mois;
  /** Rien n'est saisi pour ce mois : les valeurs montrées sont celles du mois précédent, à confirmer. */
  reprise: boolean;
};

/**
 * Les douze mois d'une société, pour l'écran de saisie. UN MOIS VIDE PROPOSE
 * LE PRÉCÉDENT (décision de Louis) — proposé seulement : rien n'est écrit tant
 * qu'on n'a pas enregistré, et les chiffres ne comptent que ce qui l'est.
 */
export async function lireChargesDeLAnnee(
  { entite, annee }: { entite: string; annee: number },
  contexte: Contexte,
): Promise<ResultatService<LigneCharges[]>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  const premier: Mois = `${annee}-01`;
  const lignes = await db.chargesMensuelles.findMany({
    where: { entite, mois: { gte: decalerMois(premier, -1), lte: `${annee}-12` } },
  });
  const parMois = new Map(lignes.map((ligne) => [ligne.mois, ligne]));
  const resultat: LigneCharges[] = [];
  let precedente: ChargesDuMois | null = parMois.get(decalerMois(premier, -1)) ?? null;
  for (let numero = 1; numero <= 12; numero += 1) {
    const mois: Mois = `${annee}-${String(numero).padStart(2, "0")}`;
    const ligne = parMois.get(mois);
    if (ligne) {
      resultat.push({ mois, chargesExploitationCentimes: ligne.chargesExploitationCentimes, amortissementsCentimes: ligne.amortissementsCentimes, reprise: false });
      precedente = ligne;
    } else {
      resultat.push({
        mois,
        chargesExploitationCentimes: precedente?.chargesExploitationCentimes ?? null,
        amortissementsCentimes: precedente?.amortissementsCentimes ?? null,
        reprise: true,
      });
    }
  }
  return reussite(resultat);
}
