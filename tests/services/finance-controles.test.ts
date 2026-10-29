/**
 * =============================================================================
 *  Les cinq contrôles financiers
 * =============================================================================
 *  Étape 6 du lot 7. Chaque contrôle est testé deux fois : quand il doit
 *  sonner, et quand il doit se taire. La seconde moitié compte autant que la
 *  première — une alerte qui crie tout le temps ne se lit plus, et c'est la
 *  façon la plus sûre de rendre un écran inutile.
 *
 *  RIEN NE S'ÉCRIT (règles 16 et 20) : ces tests vérifient aussi qu'aucune
 *  tâche n'apparaît après un passage des contrôles.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  ecartDeFacturation,
  factureCouvreLeMois,
  type FacturePourControle,
} from "@/lib/finance";
import { decalerMois, moisClos } from "@/lib/finance/valeurs";
import { cleFacture } from "@/lib/finance/source";
import { lireAlertesFinancieres } from "@/lib/services/alertes";
import {
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

/** On regarde le 15 octobre : le mois contrôlé est donc septembre. */
const MAINTENANT = jour("2026-10-15");
const MOIS = "2026-09";

// -----------------------------------------------------------------------------
//  Les règles pures
// -----------------------------------------------------------------------------

describe("l'arithmétique des mois", () => {
  it("décale par le calendrier, pas de trente jours", () => {
    // « Le mois dernier » n'est pas « il y a 30 jours » : février en compte
    // 28, et le résultat basculerait d'un mois une fois sur deux.
    expect(decalerMois("2026-01", -1)).toBe("2025-12");
    expect(decalerMois("2026-03", -1)).toBe("2026-02");
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    expect(decalerMois("2026-09", -3)).toBe("2026-06");
  });

  it("donne le dernier mois CLOS", () => {
    // Jamais le mois en cours : on ne reproche pas un CRA manquant sur un
    // mois qui n'est pas fini.
    expect(moisClos(jour("2026-10-01"))).toBe("2026-09");
    expect(moisClos(jour("2026-10-31"))).toBe("2026-09");
    expect(moisClos(jour("2026-01-05"))).toBe("2025-12");
  });
});

describe("apparier une facture et un mois de prestation", () => {
  const facture = (surcharge: Partial<FacturePourControle> = {}): FacturePourControle => ({
    id: "f1",
    numero: "F-1",
    statut: "A_PAYER",
    absenteDepuisLe: null,
    emiseLe: jour("2026-10-03"),
    echeanceLe: jour("2026-11-02"),
    prestationDu: null,
    prestationAu: null,
    montantHtCentimes: 1_271_000,
    montantTtcCentimes: 1_525_200,
    montantPayeCentimes: 0,
    missionId: "m1",
    ...surcharge,
  });

  it("accepte le mois suivant, parce qu'on facture début de mois", () => {
    // N'accepter que septembre déclencherait « non facturé » sur toutes les
    // prestations correctement facturées début octobre.
    expect(factureCouvreLeMois(facture({ emiseLe: jour("2026-10-03") }), MOIS)).toBe(true);
    expect(factureCouvreLeMois(facture({ emiseLe: jour("2026-09-28") }), MOIS)).toBe(true);
  });

  it("refuse au-delà du mois suivant", () => {
    // Une facture de décembre pour une prestation de septembre est justement
    // l'anomalie qu'on veut voir.
    expect(factureCouvreLeMois(facture({ emiseLe: jour("2026-12-03") }), MOIS)).toBe(false);
    expect(factureCouvreLeMois(facture({ emiseLe: jour("2026-08-03") }), MOIS)).toBe(false);
  });

  it("laisse la période de prestation décider quand elle existe", () => {
    // C'est l'information la plus sûre : elle dit ce qui a été fait, pas
    // quand on l'a écrit. Elle l'emporte donc sur la date d'émission.
    const avecPeriode = facture({
      // Émise en décembre, mais pour septembre : elle couvre bien septembre.
      emiseLe: jour("2026-12-03"),
      prestationDu: jour("2026-09-01"),
      prestationAu: jour("2026-09-30"),
    });
    expect(factureCouvreLeMois(avecPeriode, MOIS)).toBe(true);

    const autrePeriode = facture({
      // Émise en octobre, mais pour août : elle ne couvre pas septembre.
      emiseLe: jour("2026-10-03"),
      prestationDu: jour("2026-08-01"),
      prestationAu: jour("2026-08-31"),
    });
    expect(factureCouvreLeMois(autrePeriode, MOIS)).toBe(false);
  });
});

describe("le seuil d'écart de facturation", () => {
  it("se tait sur un écart en pourcentage faible", () => {
    // 2 % de 12 710 € : des frais de déplacement, pas une anomalie.
    const ecart = ecartDeFacturation(1_271_000, 1_296_420);
    expect(ecart.significatif).toBe(false);
    expect(ecart.pourcent).toBe(2);
  });

  it("se tait sur un écart en euros négligeable", () => {
    // 30 € d'écart sur une petite facture : 10 %, mais sous le plancher. Le
    // pourcentage seul crierait ici pour rien.
    expect(ecartDeFacturation(30_000, 33_000).significatif).toBe(false);
  });

  it("signale une sous-facturation, et dit le sens", () => {
    // 10 % de moins : de l'argent qu'on ne réclame pas.
    const ecart = ecartDeFacturation(1_271_000, 1_143_900);
    expect(ecart.significatif).toBe(true);
    expect(ecart.sousFacture).toBe(true);
    expect(ecart.centimes).toBe(-127_100);
    expect(ecart.pourcent).toBe(-10);
  });

  it("signale aussi un dépassement franc", () => {
    const ecart = ecartDeFacturation(1_271_000, 2_542_000);
    expect(ecart.significatif).toBe(true);
    expect(ecart.sousFacture).toBe(false);
  });
});

// -----------------------------------------------------------------------------
//  Les contrôles, sur une vraie base
// -----------------------------------------------------------------------------

/** Un consultant en mission chez un client, démarrée bien avant le mois contrôlé. */
async function unePlacement(
  surcharge: { demarragePrevuLe?: Date; proprietaireId?: string; tjmVendu?: number } = {},
) {
  const bm = surcharge.proprietaireId
    ? { id: surcharge.proprietaireId }
    : await creerUtilisateur("DIRECTEUR");
  const compte = await creerCompte("Méridien Tech");
  const consultant = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: bm.id,
    tjmVendu: surcharge.tjmVendu ?? 620,
    demarragePrevuLe: surcharge.demarragePrevuLe ?? jour("2026-01-05"),
    finPrevueLe: jour("2027-01-05"),
  });

  return { bm, compte, consultant, mission, contexte: contexteDe(bm.id, { ...contexteDuCode("DIRECTEUR") }) };
}

/** 20,5 jours sur un mois, dans l'état demandé. */
async function unCra(
  candidatId: string,
  mois: string,
  statut = "VALIDE",
  quantiteCentiemes = 2050,
) {
  return db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: `PAYFIT:cra:c-001:${mois}`,
      synchroniseLe: MAINTENANT,
      salarieExterneId: "c-001",
      candidatId,
      mois,
      quantiteCentiemes,
      statut,
    },
  });
}

async function uneFacture(
  missionId: string,
  compteId: string,
  montantHtCentimes: number,
  surcharge: {
    numero?: string;
    emiseLe?: Date;
    echeanceLe?: Date | null;
    montantPayeCentimes?: number;
    statut?: string;
  } = {},
) {
  const numero = surcharge.numero ?? "F-114";
  const ttc = Math.round(montantHtCentimes * 1.2);

  return db.factureClient.create({
    data: {
      sourceExterne: "QONTO",
      sourceExterneId: cleFacture("QONTO", numero),
      synchroniseLe: MAINTENANT,
      numero,
      compteId,
      missionId,
      statut: surcharge.statut ?? "A_PAYER",
      emiseLe: surcharge.emiseLe ?? jour("2026-10-03"),
      echeanceLe: surcharge.echeanceLe === undefined ? jour("2026-11-02") : surcharge.echeanceLe,
      montantHtCentimes,
      montantTvaCentimes: ttc - montantHtCentimes,
      montantTtcCentimes: ttc,
      montantPayeCentimes: surcharge.montantPayeCentimes ?? 0,
    },
  });
}

const SUR_MISTRAL = { portee: "mistral" } as const;

describe("contrôle 1 — le CRA du mois clos", () => {
  it("signale un CRA absent sur le mois qui vient de se clore", async () => {
    // Le CRA d'août est là, celui de septembre non : c'est le cas courant du
    // mois qui vient de se clore et dont la paie n'est pas encore remontée.
    //
    // SANS le CRA d'août, ce serait le contrôle 5 qui parlerait — deux mois
    // de silence, ce n'est plus un retard de saisie. Les deux contrôles se
    // répartissent le travail, et c'est ce qui évite de dire deux fois la
    // même chose.
    const { contexte, mission, consultant } = await unePlacement();
    await unCra(consultant.id, decalerMois(MOIS, -1));

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.moisControle).toBe(MOIS);
    expect(alertes.craManquants).toHaveLength(1);
    expect(alertes.craManquants[0]).toMatchObject({
      mois: MOIS,
      etat: "ABSENT",
      mission: { id: mission.id, consultantNom: expect.stringContaining("Perrin") },
    });
  });

  it("signale un CRA saisi mais non validé", async () => {
    // Il n'est pas passé en paie : on ne facture pas dessus.
    const { contexte, consultant } = await unePlacement();
    await unCra(consultant.id, MOIS, "SAISI");

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.craManquants).toHaveLength(1);
    expect(alertes.craManquants[0].etat).toBe("SAISI");
  });

  it("se tait sur un CRA validé", async () => {
    const { contexte, consultant } = await unePlacement();
    await unCra(consultant.id, MOIS);

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.craManquants).toEqual([]);
  });

  it("se tait sur une mission qui n'existait pas encore", async () => {
    // Démarrée le 10 octobre : elle n'a rien à déclarer pour septembre.
    // L'alerter serait signaler le fonctionnement normal.
    const { contexte } = await unePlacement({ demarragePrevuLe: jour("2026-10-10") });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.craManquants).toEqual([]);
    expect(alertes.missionsSansCra).toEqual([]);
  });
});

describe("contrôle 2 — du travail non facturé", () => {
  it("chiffre ce qu'il reste à facturer", async () => {
    const { contexte, consultant, mission } = await unePlacement();
    await unCra(consultant.id, MOIS);

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.nonFactures).toHaveLength(1);
    expect(alertes.nonFactures[0]).toMatchObject({
      mois: MOIS,
      joursCentiemes: 2050,
      // 20,5 jours à 620 € = 12 710 €.
      attenduCentimes: 1_271_000,
      mission: { id: mission.id },
    });
  });

  it("se tait quand la facture existe, même émise le mois suivant", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_271_000, { emiseLe: jour("2026-10-03") });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.nonFactures).toEqual([]);
    expect(alertes.ecarts).toEqual([]);
  });

  it("ne compte pas un brouillon comme une facture", async () => {
    // Le fournisseur ne l'a pas émis : la prestation n'est pas facturée.
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_271_000, { statut: "BROUILLON" });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.nonFactures).toHaveLength(1);
  });

  it("ne réclame rien sur un CRA non validé", async () => {
    const { contexte, consultant } = await unePlacement();
    await unCra(consultant.id, MOIS, "SAISI");

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    // Le contrôle 1 le dit déjà ; le réclamer en facturation serait demander
    // de facturer des jours qui peuvent encore changer.
    expect(alertes.nonFactures).toEqual([]);
  });
});

describe("contrôle 3 — l'écart entre facture et CRA", () => {
  it("signale une sous-facturation", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_143_900);

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.ecarts).toHaveLength(1);
    expect(alertes.ecarts[0]).toMatchObject({
      attenduCentimes: 1_271_000,
      factureCentimes: 1_143_900,
      ecartCentimes: -127_100,
      sousFacture: true,
    });
    expect(alertes.ecarts[0].factures[0].numero).toBe("F-114");
  });

  it("se tait sur des frais de déplacement", async () => {
    // 2 % de plus : une astreinte ou des frais gonflent légitimement une
    // facture au-delà des jours × TJM.
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_296_420);

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.ecarts).toEqual([]);
  });

  it("additionne plusieurs factures du même mois avant de comparer", async () => {
    // Deux factures pour une prestation — les jours d'un côté, une astreinte
    // de l'autre — ne doivent pas se lire comme deux sous-facturations.
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_000_000, { numero: "F-1" });
    await uneFacture(mission.id, compte.id, 271_000, { numero: "F-2" });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.ecarts).toEqual([]);
    expect(alertes.nonFactures).toEqual([]);
  });
});

describe("contrôle 4 — les factures échues non payées", () => {
  it("donne l'âge de la créance et le reste à encaisser", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_271_000, {
      // Échue le 1er septembre, regardée le 15 octobre : 44 jours.
      echeanceLe: jour("2026-09-01"),
      emiseLe: jour("2026-10-03"),
      montantPayeCentimes: 525_200,
    });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.impayees).toHaveLength(1);
    expect(alertes.impayees[0]).toMatchObject({
      numero: "F-114",
      compteNom: "Méridien Tech",
      joursDeRetard: 44,
    });
    expect(alertes.impayees[0].resteCentimes).toBe(1_525_200 - 525_200);
  });

  it("se tait sur une facture non échue, soldée, ou sans échéance", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);

    await uneFacture(mission.id, compte.id, 400_000, {
      numero: "F-a-venir",
      echeanceLe: jour("2026-12-01"),
    });
    await uneFacture(mission.id, compte.id, 400_000, {
      numero: "F-soldee",
      echeanceLe: jour("2026-09-01"),
      statut: "PAYEE",
      montantPayeCentimes: 480_000,
    });
    // Sans échéance : on n'invente pas un délai de paiement.
    await uneFacture(mission.id, compte.id, 400_000, {
      numero: "F-sans-echeance",
      echeanceLe: null,
    });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.impayees).toEqual([]);
  });

  it("classe du plus ancien au plus récent : c'est l'ordre des relances", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 400_000, {
      numero: "F-recente",
      echeanceLe: jour("2026-10-01"),
    });
    await uneFacture(mission.id, compte.id, 400_000, {
      numero: "F-ancienne",
      echeanceLe: jour("2026-07-01"),
    });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.impayees.map((ligne) => ligne.numero)).toEqual(["F-ancienne", "F-recente"]);
  });
});

describe("contrôle 5 — une mission dont plus personne ne déclare de temps", () => {
  it("signale un silence de plus d'un mois", async () => {
    // Deux mois sans CRA, ce n'est plus un retard de saisie : c'est une
    // mission arrêtée sans clôture, ou un consultant parti.
    const { contexte, mission } = await unePlacement();

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.missionsSansCra).toHaveLength(1);
    expect(alertes.missionsSansCra[0].mission.id).toBe(mission.id);
    // Et le contrôle 1 se tait : déjà dit, et plus gravement.
    expect(alertes.craManquants).toEqual([]);
  });

  it("se tait quand un CRA récent existe, même non validé", async () => {
    const { contexte, consultant } = await unePlacement();
    await unCra(consultant.id, MOIS, "SAISI");

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.missionsSansCra).toEqual([]);
    // Le contrôle 1 reprend la main : c'est un retard de validation.
    expect(alertes.craManquants).toHaveLength(1);
  });

  it("se tait quand le CRA du mois précédent existe", async () => {
    const { contexte, consultant } = await unePlacement();
    await unCra(consultant.id, decalerMois(MOIS, -1));

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    expect(alertes.missionsSansCra).toEqual([]);
    // Mais septembre manque toujours : le contrôle 1 le dit.
    expect(alertes.craManquants).toHaveLength(1);
  });
});

describe("le périmètre et les écritures", () => {
  it("n'alerte personne sur la mission d'une autre équipe", async () => {
    const { consultant, compte } = await unePlacement();
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: autre.id });
    await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: autre.id,
      demarragePrevuLe: jour("2026-01-05"),
      finPrevueLe: jour("2027-01-05"),
    });

    // Un troisième collaborateur, qui ne porte rien.
    const spectateur = await creerUtilisateur("MANAGER", { prenom: "Spectateur" });
    const alertes = await lireAlertesFinancieres(
      SUR_MISTRAL,
      contexteDe(spectateur.id, { ...contexteDuCode("MANAGER") }),
      MAINTENANT,
    );

    expect(alertes.total).toBe(0);
  });

  it("n'écrit rien : aucune tâche, aucune modification", async () => {
    // Règles 16 et 20 : les contrôles signalent, ils ne se réveillent pas et
    // ne posent aucune tâche. Les seules tâches écrites par le CRM restent
    // les trois alertes de renouvellement, nées d'un geste humain.
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_143_900);

    const tachesAvant = await db.tache.count();
    const journalAvant = await db.journalModification.count();

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);
    expect(alertes.total).toBeGreaterThan(0);

    expect(await db.tache.count()).toBe(tachesAvant);
    expect(await db.journalModification.count()).toBe(journalAvant);
  });

  it("compte les cinq familles dans un seul total", async () => {
    const { contexte, consultant, mission, compte } = await unePlacement();
    await unCra(consultant.id, MOIS);
    await uneFacture(mission.id, compte.id, 1_143_900, { echeanceLe: jour("2026-09-01") });

    const alertes = await lireAlertesFinancieres(SUR_MISTRAL, contexte, MAINTENANT);

    // Un écart de facturation, et une facture échue : deux alertes.
    expect(alertes.ecarts).toHaveLength(1);
    expect(alertes.impayees).toHaveLength(1);
    expect(alertes.total).toBe(2);
  });
});
