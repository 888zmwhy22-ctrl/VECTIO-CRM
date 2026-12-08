/**
 * =============================================================================
 *  Lot « Variable » — le service, sur des données réelles
 * =============================================================================
 *  Le calcul pur est éprouvé dans `variable-demarrages.test.ts`. Ici, on
 *  vérifie que le service LIT juste : les CRA validés ventilés sur la bonne
 *  mission, une facture sans quantité convertie au TJM, le porteur figé au D+
 *  et son poste ce jour-là.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleFacture } from "@/lib/finance/source";
import { calculerPrimesDeDemarrage, calculerVariable, lireVariable, lireVariableEquipe } from "@/lib/services/variables";
import { renseignerSalaire, saisirCoutMensuel } from "@/lib/services/consultants";
import { fixerObjectif } from "@/lib/services/objectifs";
import { lireJournal } from "@/lib/services/journal";
import { VALEUR_MASQUEE } from "@/lib/services/droits";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

async function baremeBm() {
  const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
  await db.bareme.create({
    data: {
      posteId: poste.id,
      dateEffet: "2026-01-01",
      composantes: {
        create: [
          { type: "PRIME_DEMARRAGE", active: true, montantCentimes: 100_000, joursAcquisition: 60 },
          { type: "PRIME_OUVERTURE", active: true, montantCentimes: 150_000 },
        ],
      },
    },
  });
  return poste;
}

/** Un BM, son poste, un consultant démarré le 5 janvier chez un compte qu'il a ouvert. */
async function situation() {
  const poste = await baremeBm();
  const bm = await creerUtilisateur("MANAGER", { prenom: "Bruno" });
  const sourceuse = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  await db.posteUtilisateur.create({ data: { utilisateurId: bm.id, posteId: poste.id, du: "2026-01-01" } });
  const compte = await db.compte.create({ data: { nom: "Méridien Tech" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id });
  const consultant = await creerCandidatEnBase({ proprietaireId: sourceuse.id });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: bm.id,
    demarragePrevuLe: jour("2026-01-05"),
  });
  await db.mission.update({
    where: { id: mission.id },
    data: { demarrageReelLe: jour("2026-01-05"), porteurAuDPlusId: bm.id },
  });
  await db.ouvertureDeCompte.create({ data: { compteId: compte.id, missionId: mission.id, ouvertParId: bm.id } });
  return { bm, sourceuse, compte, consultant, mission };
}

async function cra(candidatId: string, mois: string, jours: number, statut = "VALIDE") {
  await db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: `PAYFIT:cra:${candidatId}:${mois}`,
      synchroniseLe: jour("2026-10-01"),
      salarieExterneId: candidatId,
      candidatId,
      mois,
      quantiteCentiemes: jours * 100,
      statut,
    },
  });
}

describe("les primes de démarrage lues en base", () => {
  it("acquises au troisième mois de CRA validés, pour le porteur au D+ et pas pour qui a sourcé", async () => {
    const { bm, sourceuse, consultant } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await cra(consultant.id, "2026-02", 20);
    await cra(consultant.id, "2026-03", 22);

    const { lignes } = await calculerPrimesDeDemarrage([bm.id, sourceuse.id], jour("2026-04-10"));
    expect(lignes.map((ligne) => [ligne.type, ligne.personneId, ligne.statut, ligne.acquisLe])).toEqual([
      ["PRIME_DEMARRAGE", bm.id, "ACQUISE", "2026-03"],
      ["PRIME_OUVERTURE", bm.id, "ACQUISE", "2026-03"],
    ]);
  });

  it("un CRA encore « saisi » ne compte pas : le mois retombe sur ses jours théoriques (08/12/2026)", async () => {
    const { bm, consultant } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await cra(consultant.id, "2026-02", 20);
    // Saisi, pas validé : ses 5 jours ne comptent pas. Mars vaut ses 22 jours
    // ouvrés théoriques — compté, le CRA saisi aurait laissé la prime en attente.
    await cra(consultant.id, "2026-03", 5, "SAISI");

    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes[0].statut).toBe("ACQUISE");
    expect(lignes[0].cumulCentiemes).toBe(19_00 + 20_00 + 22_00);
    expect(lignes[0].acquisLe).toBe("2026-03");
  });

  it("sans aucun CRA, les jours théoriques des mois clos font la prime ; le mois en cours n'en est pas (08/12/2026)", async () => {
    const { bm } = await situation();
    // Du lundi 5 janvier : janvier 20 jours ouvrés, février 20 — 40 jours au
    // 10 mars, mars n'étant pas clos. La prime attend, avec sa date prévue.
    const enMars = await calculerPrimesDeDemarrage([bm.id], jour("2026-03-10"));
    expect(enMars.lignes[0].statut).toBe("EN_ATTENTE");
    expect(enMars.lignes[0].cumulCentiemes).toBe(40_00);
    expect(enMars.lignes[0].prevueLe).not.toBeNull();
    // Mars clos : 22 jours de plus, le seuil de 60 est passé en mars.
    const enAvril = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(enAvril.lignes[0].statut).toBe("ACQUISE");
    expect(enAvril.lignes[0].acquisLe).toBe("2026-03");
  });

  it("à défaut de CRA, une facture sans quantité se convertit au TJM", async () => {
    const { bm, compte, mission } = await situation();
    // 3 factures de 12 000 € HT à 600 €/jour = 3 × 20 jours.
    for (const [numero, emise] of [["F-1", "2026-02-02"], ["F-2", "2026-03-02"], ["F-3", "2026-04-01"]] as const) {
      await db.factureClient.create({
        data: {
          sourceExterne: "QONTO",
          sourceExterneId: cleFacture("QONTO", numero),
          synchroniseLe: jour("2026-04-02"),
          numero,
          compteId: compte.id,
          missionId: mission.id,
          emiseLe: jour(emise),
          montantHtCentimes: 1_200_000,
          montantTvaCentimes: 240_000,
          montantTtcCentimes: 1_440_000,
        },
      });
    }
    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes[0].statut).toBe("ACQUISE");
    // Émise début avril pour la prestation de mars.
    expect(lignes[0].acquisLe).toBe("2026-03");
  });

  it("mission arrêtée avant 60 jours : pas de prime", async () => {
    const { bm, consultant, mission } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await db.mission.update({
      where: { id: mission.id },
      data: { statut: "TERMINEE", finReelleLe: jour("2026-02-20"), motifFin: "INSATISFACTION_CLIENT" },
    });
    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes.map((ligne) => ligne.statut)).toEqual(["PERDUE", "PERDUE"]);
  });
});

describe("les composantes trimestrielles lues en base", () => {
  /**
   * Sofia est BM jusqu'au 28 février, BUM ensuite, payée 10 % de la marge de
   * son équipe. Bruno, son n-1, porte un consultant salarié facturé 12 000 €
   * HT par mois de janvier à mars ; son coût (6 000 €/mois) est SAISI à la
   * main faute de paie.
   */
  async function equipe() {
    const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const sofia = await creerUtilisateur("RESPONSABLE", { prenom: "Sofia", responsableId: louis.id });
    const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: sofia.id });
    const bm = await baremeBm();
    const bum = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_UNIT_MANAGER" } });
    await db.bareme.create({
      data: {
        posteId: bum.id,
        dateEffet: "2026-01-01",
        composantes: { create: [{ type: "MARGE_PERIMETRE", active: true, tauxCentiemes: 1000 }] },
      },
    });
    await db.posteUtilisateur.createMany({
      data: [
        { utilisateurId: sofia.id, posteId: bm.id, du: "2026-01-01" },
        { utilisateurId: sofia.id, posteId: bum.id, du: "2026-03-01" },
        { utilisateurId: bruno.id, posteId: bm.id, du: "2026-01-01" },
      ],
    });
    const compte = await db.compte.create({ data: { nom: "Banque Exemple" } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bruno.id });
    const consultant = await creerCandidatEnBase({ proprietaireId: bruno.id, typeContrat: "CDI" });
    const mission = await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: bruno.id,
      demarragePrevuLe: jour("2026-01-05"),
    });
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: jour("2026-01-05"), porteurAuDPlusId: bruno.id } });
    for (const [numero, emise] of [["F-1", "2026-01-30"], ["F-2", "2026-02-27"], ["F-3", "2026-03-31"]] as const) {
      await db.factureClient.create({
        data: {
          sourceExterne: "QONTO",
          sourceExterneId: cleFacture("QONTO", numero),
          synchroniseLe: jour("2026-04-02"),
          numero,
          compteId: compte.id,
          missionId: mission.id,
          emiseLe: jour(emise),
          montantHtCentimes: 1_200_000,
          montantTvaCentimes: 240_000,
          montantTtcCentimes: 1_440_000,
        },
      });
    }
    return { louis, sofia, bruno, consultant };
  }

  it("la marge ne compte qu'à partir du nouveau poste, et attend les coûts", async () => {
    const { louis, sofia, consultant } = await equipe();
    // Avril n'est pas clos : seul le premier trimestre a des jours.
    const maintenant = jour("2026-04-10");
    // Aucun coût connu : ni saisi sur la mission, ni calculable (pas de salaire).
    await db.mission.updateMany({ where: { candidatId: consultant.id }, data: { coutJournalier: null } });

    const sansCout = await calculerVariable(sofia.id, 2026, maintenant);
    const margeSansCout = sansCout.lignes.find((ligne) => ligne.type === "MARGE_PERIMETRE");
    expect(margeSansCout?.statut).toBe("EN_ATTENTE");
    expect(margeSansCout?.motif).toBe("Coûts non renseignés");

    for (const mois of ["2026-01", "2026-02", "2026-03"]) {
      attendreReussite(await saisirCoutMensuel(consultant.id, { mois, cout: "6 000" }, contexteDUn(louis)));
    }
    const avecCouts = await calculerVariable(sofia.id, 2026, maintenant);
    const marge = avecCouts.lignes.find((ligne) => ligne.type === "MARGE_PERIMETRE");
    // Mars seulement (BUM depuis le 1er mars). Variable sans CRA (08/12/2026) :
    // la marge se calcule sur les JOURS — mars n'a ni CRA ni facture (celle du
    // 31 mars porte sur février), donc ses 22 jours théoriques × 600 € =
    // 13 200 € ; − 6 000 € de coût = 7 200 €, à 10 %.
    expect(marge?.montantCentimes).toBe(72_000);
    expect(marge?.statut).toBe("ACQUISE");
    expect(marge?.acquisLe).toBe("2026-03");
  });

  it("sans paie ni coût saisi, la marge prend le coût CALCULÉ — et un mois passé ne bouge plus (02/12/2026)", async () => {
    // EXEMPLE CHIFFRÉ. Le consultant de Bruno est salarié à 48 000 € brut par
    // an ; paramètres en vigueur depuis le 1er janvier : charges 45 %,
    // structure 10 %, 251 jours ouvrés − 25 de congés = 226 jours facturables,
    // 10 € de frais par jour. Coût journalier :
    //   48 000 × 1,45 × 1,10 ÷ 226 = 338,76 €, + 10 € = 348,76 €.
    // Mars : 20 jours au CRA validé → coût 20 × 348,76 = 6 975,20 € ;
    // facturé 12 000 € → marge 5 024,80 € ; Sofia, BUM depuis le 1er mars,
    // touche 10 % → 502,48 €.
    const { louis, sofia, consultant } = await equipe();
    await db.parametresFinanciers.create({
      data: {
        dateEffet: "2026-01-01",
        tauxChargesCentiemes: 4500,
        tauxStructureCentiemes: 1000,
        joursFacturablesParAn: 226,
        ticketsRestaurantCentimesParJour: 600,
        transportCentimesParJour: 400,
      },
    });
    await db.candidat.update({ where: { id: consultant.id }, data: { statut: "CONSULTANT", typeContrat: "SALARIE", salaireAnnuelCentimes: 4_800_000 } });
    // Aucun coût SAISI sur la mission : c'est le calcul qui le donne.
    await db.mission.updateMany({ where: { candidatId: consultant.id }, data: { coutJournalier: null } });
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultant.id, mois, 20);
    const maintenant = jour("2026-05-10");

    const prime = async () =>
      (await calculerVariable(sofia.id, 2026, maintenant)).lignes.find((ligne) => ligne.type === "MARGE_PERIMETRE");
    expect(await prime()).toMatchObject({ montantCentimes: 50_248, statut: "ACQUISE", acquisLe: "2026-03" });

    // Une NOUVELLE version des paramètres ne touche pas le passé : elle prend
    // effet en juin, mars garde les siens.
    await db.parametresFinanciers.create({
      data: { dateEffet: "2026-06-01", tauxChargesCentiemes: 5000, tauxStructureCentiemes: 1500, joursFacturablesParAn: 221 },
    });
    expect((await prime())?.montantCentimes).toBe(50_248);

    // Une AUGMENTATION saisie après coup ne refait pas mars non plus : le
    // salaire de mars est celui que le journal connaissait alors (le premier
    // posé, faute d'antériorité), pas celui d'aujourd'hui.
    await db.journalModification.create({
      data: {
        evenementId: "evt-salaire-initial",
        objet: "CANDIDAT",
        objetId: consultant.id,
        action: "MODIFICATION",
        champ: "salaireAnnuelCentimes",
        nouvelleValeur: "4800000",
        creeLe: jour("2026-01-02"),
      },
    });
    attendreReussite(await renseignerSalaire(consultant.id, { salaireAnnuelCentimes: 6_000_000 }, contexteDUn(louis)));
    expect((await prime())?.montantCentimes).toBe(50_248);

    // Un coût SAISI sur la mission l'emporte sur le calcul : 20 × 400 € =
    // 8 000 € → marge 4 000 € → 400 €.
    await db.mission.updateMany({ where: { candidatId: consultant.id }, data: { coutJournalier: 400 } });
    expect((await prime())?.montantCentimes).toBe(40_000);
    await db.mission.updateMany({ where: { candidatId: consultant.id }, data: { coutJournalier: null } });

    // Et un coût SAISI pour le mois (faute de paie) l'emporte aussi.
    attendreReussite(await saisirCoutMensuel(consultant.id, { mois: "2026-03", cout: "6 000" }, contexteDUn(louis)));
    expect((await prime())?.montantCentimes).toBe(60_000);
  });

  it("une PREMIÈRE version des paramètres saisie après coup couvre aussi les mois passés (02/12/2026)", async () => {
    // Même exemple chiffré que ci-dessus — 502,48 € en mars —, mais la toute
    // première version des paramètres n'est saisie qu'en JUIN : elle vaut
    // aussi pour mars, faute d'antériorité. La version suivante (septembre),
    // elle, ne remonte jamais avant sa date : mars ne bouge pas.
    const { sofia, consultant } = await equipe();
    await db.candidat.update({ where: { id: consultant.id }, data: { statut: "CONSULTANT", typeContrat: "SALARIE", salaireAnnuelCentimes: 4_800_000 } });
    await db.mission.updateMany({ where: { candidatId: consultant.id }, data: { coutJournalier: null } });
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultant.id, mois, 20);
    const maintenant = jour("2026-05-10");
    const prime = async () =>
      (await calculerVariable(sofia.id, 2026, maintenant)).lignes.find((ligne) => ligne.type === "MARGE_PERIMETRE");

    expect((await prime())?.statut).toBe("EN_ATTENTE");

    const commun = { joursFacturablesParAn: 226, ticketsRestaurantCentimesParJour: 600, transportCentimesParJour: 400 };
    await db.parametresFinanciers.create({ data: { dateEffet: "2026-06-01", tauxChargesCentiemes: 4500, tauxStructureCentiemes: 1000, ...commun } });
    expect(await prime()).toMatchObject({ montantCentimes: 50_248, statut: "ACQUISE", acquisLe: "2026-03" });

    await db.parametresFinanciers.create({ data: { dateEffet: "2026-09-01", tauxChargesCentiemes: 6000, tauxStructureCentiemes: 2000, ...commun } });
    expect((await prime())?.montantCentimes).toBe(50_248);
  });

  it("le coût saisi est réservé, journalisé, et la paie l'emporte", async () => {
    const { louis, bruno, consultant } = await equipe();
    expect(attendreEchec(await saisirCoutMensuel(consultant.id, { mois: "2026-01", cout: "6000" }, contexteDUn(bruno))).message).toContain(
      "saisir les coûts",
    );
    attendreReussite(await saisirCoutMensuel(consultant.id, { mois: "2026-01", cout: "6000" }, contexteDUn(louis)));
    attendreReussite(await saisirCoutMensuel(consultant.id, { mois: "2026-01", cout: "6500" }, contexteDUn(louis)));
    const saisi = await db.coutSaisi.findFirstOrThrow({ where: { candidatId: consultant.id } });
    expect(saisi.coutCentimes).toBe(650_000);
    expect(await db.journalModification.count({ where: { objet: "COUT_SAISI", objetId: saisi.id, champ: "coutCentimes" } })).toBe(2);
  });

  it("le montant d'un coût saisi est masqué au journal pour qui ne voit pas les coûts", async () => {
    const { louis, bruno, consultant } = await equipe();
    attendreReussite(await saisirCoutMensuel(consultant.id, { mois: "2026-01", cout: "6000" }, contexteDUn(louis)));
    const saisi = await db.coutSaisi.findFirstOrThrow({ where: { candidatId: consultant.id } });
    const valeurs = async (contexte: ReturnType<typeof contexteDUn>) =>
      (await lireJournal("COUT_SAISI", saisi.id, contexte)).evenements
        .flatMap((evenement) => evenement.changements)
        .filter((changement) => changement.champ === "coutCentimes")
        .map((changement) => changement.apres);
    expect(await valeurs(contexteDUn(louis))).not.toContain(VALEUR_MASQUEE);
    const sansCouts = contexteDUn(bruno, {
      habilitation: { id: "h", nom: "Sans coûts", portee: "EQUIPE", permissions: new Set(["PLACEMENT_VOIR"]) },
    });
    expect(await valeurs(sansCouts)).toEqual([VALEUR_MASQUEE]);
  });

  it("le détail des lignes calculées sur la marge est masqué à qui ne voit pas les coûts", async () => {
    const { louis, sofia, consultant } = await equipe();
    for (const mois of ["2026-01", "2026-02", "2026-03"]) {
      attendreReussite(await saisirCoutMensuel(consultant.id, { mois, cout: "6000" }, contexteDUn(louis)));
    }
    // Avril n'est pas clos : la seule ligne de marge est celle du premier trimestre.
    const maintenant = jour("2026-04-10");
    const detail = async (contexte: ReturnType<typeof contexteDUn>) =>
      attendreReussite(await lireVariable({ annee: 2026 }, contexte, maintenant)).lignes.find((l) => l.type === "MARGE_PERIMETRE")
        ?.precision;
    const visible = await detail(
      contexteDUn(sofia, { habilitation: { id: "h", nom: "Avec", portee: "EQUIPE", permissions: new Set(["FINANCE_VOIR_COUTS"]) } }),
    );
    // 22 jours théoriques de mars × 600 € − 6 000 € de coût = 7 200 €.
    expect(visible?.replace(/\s/g, " ")).toContain("7 200");
    const masque = await detail(contexteDUn(sofia, { habilitation: { id: "h", nom: "Sans", portee: "EQUIPE", permissions: new Set([]) } }));
    expect(masque).toBe("Détail réservé à qui voit les coûts");
  });
});

describe("l'avertissement d'un objectif d'ETP", () => {
  it("prévient quand l'objectif ne dépasse pas le niveau actuel du périmètre", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const sofia = await creerUtilisateur("RESPONSABLE", { responsableId: louis.id });
    const annee = new Date().getFullYear();
    const fixer = async (cible: string) =>
      attendreReussite(
        await fixerObjectif(
          { utilisateurId: sofia.id, periodicite: "ANNEE", debutPeriode: `${annee}-01-01`, indicateur: "ETP", prospectsSeulement: false, cible },
          contexteDUn(louis),
        ),
      );
    // Aucun consultant en mission : 0 ETP. Un objectif de 0 n'est pas une croissance.
    expect((await fixer("0"))?.avertissement).toContain("objectif non applicable");
    expect((await fixer("3"))?.avertissement).toBeNull();
  });
});

describe("qui voit le variable de qui", () => {
  /** Louis au sommet ; Sofia sous lui ; Bruno et Nour sous Sofia, pairs entre eux. */
  async function pyramide() {
    const poste = await baremeBm();
    const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const sofia = await creerUtilisateur("RESPONSABLE", { prenom: "Sofia", responsableId: louis.id });
    const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: sofia.id });
    const nour = await creerUtilisateur("MANAGER", { prenom: "Nour", responsableId: sofia.id });
    for (const personne of [bruno, nour]) {
      await db.posteUtilisateur.create({ data: { utilisateurId: personne.id, posteId: poste.id, du: "2026-01-01" } });
    }
    return { louis, sofia, bruno, nour };
  }

  it("le sien et celui de sa descendance ; jamais un pair, jamais un n+1", async () => {
    const { louis, sofia, bruno, nour } = await pyramide();
    attendreReussite(await lireVariable({}, contexteDUn(bruno)));
    attendreReussite(await lireVariable({ personneId: bruno.id }, contexteDUn(sofia)));
    attendreReussite(await lireVariable({ personneId: bruno.id }, contexteDUn(louis)));
    expect(attendreEchec(await lireVariable({ personneId: nour.id }, contexteDUn(bruno))).code).toBe("PERIMETRE");
    expect(attendreEchec(await lireVariable({ personneId: sofia.id }, contexteDUn(bruno))).code).toBe("PERIMETRE");
  });

  it("consulter celui d'un autre laisse une ligne au journal, une seule par jour", async () => {
    const { sofia, bruno } = await pyramide();
    const ce = jour("2026-06-10");
    await lireVariable({}, contexteDUn(bruno), ce);
    expect(await db.journalModification.count({ where: { action: "CONSULTATION_VARIABLE" } })).toBe(0);

    await lireVariable({ personneId: bruno.id }, contexteDUn(sofia), ce);
    await lireVariable({ personneId: bruno.id }, contexteDUn(sofia), ce);
    await lireVariable({ personneId: bruno.id }, contexteDUn(sofia), jour("2026-06-11"));
    const traces = await db.journalModification.findMany({
      where: { action: "CONSULTATION_VARIABLE" },
      orderBy: { nouvelleValeur: "asc" },
    });
    expect(traces.map((trace) => [trace.objetId, trace.auteurId, trace.nouvelleValeur])).toEqual([
      [bruno.id, sofia.id, "2026-06-10"],
      [bruno.id, sofia.id, "2026-06-11"],
    ]);
  });

  it("en « voir comme », la trace porte le nom de qui regarde vraiment", async () => {
    const { louis, bruno } = await pyramide();
    const contexte = contexteDUn(bruno, {
      observateur: { utilisateurId: louis.id, prenom: "Louis", nom: "Martin", depuisLe: new Date() },
    });
    attendreReussite(await lireVariable({}, contexte, jour("2026-06-10")));
    const trace = await db.journalModification.findFirstOrThrow({ where: { action: "CONSULTATION_VARIABLE" } });
    expect([trace.objetId, trace.auteurId]).toEqual([bruno.id, louis.id]);
  });

  it("« Mon équipe » liste la descendance qui a un poste, pas soi", async () => {
    const { sofia, bruno, nour } = await pyramide();
    const equipe = attendreReussite(await lireVariableEquipe({}, contexteDUn(sofia)));
    expect(equipe.map((ligne) => ligne.id).sort()).toEqual([bruno.id, nour.id].sort());
    expect(equipe.every((ligne) => ligne.poste === "Business Manager")).toBe(true);
  });
});

describe("ce que l'onglet affiche", () => {
  it("le prochain démarrage : la prime et l'effet sur le palier du trimestre", async () => {
    const { bm, consultant } = await situation();
    const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
    const bareme = await db.bareme.findFirstOrThrow({ where: { posteId: poste.id } });
    await db.baremeComposante.create({
      data: {
        baremeId: bareme.id,
        type: "BONUS_TRIMESTRIEL",
        active: true,
        paliers: { create: [{ seuil: 2, montantCentimes: 100_000 }, { seuil: 4, montantCentimes: 250_000 }] },
      },
    });
    await cra(consultant.id, "2026-01", 19);
    // Le 10 février : un D+ en route dans le trimestre ; le suivant atteint le palier de 2.
    const affiche = attendreReussite(await lireVariable({ annee: 2026 }, contexteDUn(bm), jour("2026-02-10")));
    expect(affiche.cartes.prochainDemarrage).toEqual({ totalCentimes: 200_000, primeCentimes: 100_000, effetPalierCentimes: 100_000 });
    expect(affiche.cartes.ouverture?.totalCentimes).toBe(250_000);
    expect(affiche.cartes.demarragesVersLeSeuil).toBe(1);
    expect(affiche.graphique).toHaveLength(14);
    expect(affiche.trimestres[0].bonus?.manquePourSuivant).toBe(1);
    const ligne = affiche.lignes.find((l) => l.type === "PRIME_DEMARRAGE");
    expect(ligne?.precision).toBe("19 / 60 jours travaillés");
    expect(ligne?.compte).toBe("Méridien Tech");
  });
});

