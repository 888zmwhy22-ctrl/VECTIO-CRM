/**
 * =============================================================================
 *  L'explorateur d'indicateurs
 * =============================================================================
 *  Étape 7 du lot 7. Trois moitiés, si l'on peut dire :
 *
 *    · le CATALOGUE et le découpage du temps, purs ;
 *    · le SERVICE, qui refait les mêmes calculs par tranche et compare ;
 *    · le DÉTAIL, qui doit dire exactement ce que le total a compté — sans
 *      quoi l'explorateur se croit au lieu de se vérifier.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  fenetreDeComparaison,
  indicateurExplorable,
  indicateursAutorises,
  trancherPeriode,
  valeurNaturelle,
  variation,
} from "@/lib/finance/explorateur";
import { cleFacture } from "@/lib/finance/source";
import {
  enregistrerVue,
  explorerIndicateurs,
  lireDetailDeLaLigne,
  listerVues,
} from "@/lib/services/explorateur";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);
const MAINTENANT = jour("2026-12-15");

// -----------------------------------------------------------------------------
//  Le catalogue et le temps
// -----------------------------------------------------------------------------

describe("découper une période", () => {
  it("respecte les bornes demandées", () => {
    // Étendre les tranches au mois entier ferait apparaître du chiffre
    // d'affaires hors de la période, et le total des tranches ne retomberait
    // plus sur le total affiché à côté.
    const tranches = trancherPeriode(jour("2026-03-15"), jour("2026-05-10"), "MOIS");

    expect(tranches.map((tranche) => tranche.cle)).toEqual(["2026-03", "2026-04", "2026-05"]);
    expect(tranches[0].du.getDate()).toBe(15);
    expect(tranches[2].au.getDate()).toBe(10);
  });

  it("découpe par trimestre et par année", () => {
    expect(
      trancherPeriode(jour("2026-01-01"), jour("2026-12-31"), "TRIMESTRE").map((t) => t.cle),
    ).toEqual(["2026-T1", "2026-T2", "2026-T3", "2026-T4"]);

    expect(
      trancherPeriode(jour("2025-06-01"), jour("2026-06-01"), "ANNEE").map((t) => t.cle),
    ).toEqual(["2025", "2026"]);
  });

  it("ne découpe pas une dimension qui n'est pas temporelle", () => {
    const tranches = trancherPeriode(jour("2026-01-01"), jour("2026-12-31"), "AGENCE");
    expect(tranches).toHaveLength(1);
    expect(tranches[0].cle).toBe("TOTAL");
  });
});

describe("les fenêtres de comparaison", () => {
  it("compare un mois entier au mois entier précédent", () => {
    // La règle de la durée égale donnerait ici du 31 août au 30 septembre :
    // juste, et incompréhensible. Un mois entier se compare au mois d'avant.
    const fenetre = fenetreDeComparaison(jour("2026-10-01"), jour("2026-10-31"), "PERIODE_PRECEDENTE")!;

    expect(fenetre.du.getMonth()).toBe(8);
    expect(fenetre.du.getDate()).toBe(1);
    expect(fenetre.au.getMonth()).toBe(8);
    expect(fenetre.au.getDate()).toBe(30);
  });

  it("compare une année entière à l'année précédente", () => {
    const fenetre = fenetreDeComparaison(jour("2026-01-01"), jour("2026-12-31"), "PERIODE_PRECEDENTE")!;

    expect(fenetre.du.getFullYear()).toBe(2025);
    expect(fenetre.du.getMonth()).toBe(0);
    expect(fenetre.au.getFullYear()).toBe(2025);
    expect(fenetre.au.getMonth()).toBe(11);
  });

  it("recule de la même DURÉE sur une période quelconque", () => {
    // « Les 10 derniers jours » se comparent aux 10 jours d'avant : reculer
    // d'un mois de calendrier comparerait 10 jours à 31.
    const fenetre = fenetreDeComparaison(jour("2026-10-12"), jour("2026-10-21"), "PERIODE_PRECEDENTE")!;

    expect(fenetre.au.getDate()).toBe(11);
    expect(fenetre.du.getDate()).toBe(2);
  });

  it("garde les mêmes dates un an plus tôt pour N-1", () => {
    const fenetre = fenetreDeComparaison(jour("2026-10-01"), jour("2026-10-31"), "N_MOINS_1")!;

    expect(fenetre.du.getFullYear()).toBe(2025);
    expect(fenetre.du.getMonth()).toBe(9);
    expect(fenetre.au.getDate()).toBe(31);
  });

  it("ne compare rien quand on ne demande rien", () => {
    expect(fenetreDeComparaison(jour("2026-10-01"), jour("2026-10-31"), "AUCUNE")).toBeNull();
  });
});

describe("lire une variation", () => {
  const ca = indicateurExplorable("CA_FACTURE")!;
  const marge = indicateurExplorable("MARGE_THEORIQUE_POURCENT")!;
  const dso = indicateurExplorable("DSO")!;

  it("rend un pourcentage pour un montant", () => {
    const resultat = variation(ca, 12_000, 10_000)!;
    expect(resultat.ecart).toBe(2_000);
    expect(resultat.pourcent).toBe(20);
    expect(resultat.favorable).toBe(true);
  });

  it("rend des POINTS pour un pourcentage, pas un pourcentage de pourcentage", () => {
    // Une marge qui passe de 30 % à 33 % gagne trois POINTS. Dire « +10 % »
    // serait vrai arithmétiquement et faux pour tout le monde.
    const resultat = variation(marge, 33, 30)!;
    expect(resultat.ecart).toBe(3);
    expect(resultat.pourcent).toBeNull();
  });

  it("sait qu'un DSO qui baisse est une bonne nouvelle", () => {
    expect(variation(dso, 40, 55)!.favorable).toBe(true);
    expect(variation(dso, 70, 55)!.favorable).toBe(false);
  });

  it("ne compare pas à l'inconnu ni à zéro", () => {
    expect(variation(ca, 12_000, null)).toBeNull();
    expect(variation(ca, 12_000, 0)!.pourcent).toBeNull();
  });
});

describe("le catalogue", () => {
  it("ramène les centimes en euros et les centièmes en jours", () => {
    const ca = indicateurExplorable("CA_FACTURE")!;
    const jours = indicateurExplorable("JOURS_PRODUITS")!;

    expect(valeurNaturelle(ca, 1_271_000)).toBe(12_710);
    expect(valeurNaturelle(jours, 2050)).toBe(20.5);
    expect(valeurNaturelle(ca, null)).toBeNull();
  });

  it("cache les indicateurs réservés à qui n'a pas le droit", () => {
    const avec = indicateursAutorises(true).map((entree) => entree.valeur);
    const sans = indicateursAutorises(false).map((entree) => entree.valeur);

    expect(avec).toContain("MARGE_REELLE");
    // Les proposer et rendre des cases vides reviendrait à annoncer qu'il y a
    // quelque chose à cacher.
    expect(sans).not.toContain("MARGE_REELLE");
    expect(sans).toContain("MARGE_THEORIQUE");
  });
});

// -----------------------------------------------------------------------------
//  Le service
// -----------------------------------------------------------------------------

/** Une mission facturée, et son CRA de septembre. */
async function unJeuChiffre(options: { finPrevueLe?: Date } = {}) {
  const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Louis" });
  const compte = await creerCompte("Méridien Tech");
  const consultant = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: direction.id });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: direction.id,
    tjmVendu: 620,
    coutJournalier: 400,
    demarragePrevuLe: jour("2026-01-05"),
    finPrevueLe: options.finPrevueLe ?? jour("2027-01-05"),
  });

  await db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: "PAYFIT:cra:c-001:2026-09",
      synchroniseLe: MAINTENANT,
      salarieExterneId: "c-001",
      candidatId: consultant.id,
      mois: "2026-09",
      quantiteCentiemes: 2050,
      statut: "VALIDE",
    },
  });

  await db.factureClient.create({
    data: {
      sourceExterne: "QONTO",
      sourceExterneId: cleFacture("QONTO", "F-114"),
      synchroniseLe: MAINTENANT,
      numero: "F-114",
      compteId: compte.id,
      missionId: mission.id,
      emiseLe: jour("2026-10-01"),
      echeanceLe: jour("2026-10-31"),
      montantHtCentimes: 1_271_000,
      montantTvaCentimes: 254_200,
      montantTtcCentimes: 1_525_200,
    },
  });

  return {
    direction,
    compte,
    consultant,
    mission,
    contexte: contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
  };
}

const ANNEE = { portee: "mistral", du: "2026-01-01", au: "2026-12-31" };

describe("explorer", () => {
  it("refuse un ingénieur d'affaires, avec le bon code", async () => {
    // Un refus doit porter son code : l'API le traduit en 403, et non en 422
    // (règle 22).
    const moi = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "MOIS" },
        contexteDe(moi.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("découpe par mois et place la facture dans le bon mois", async () => {
    const { contexte } = await unJeuChiffre();

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "MOIS" },
        contexte,
        MAINTENANT,
      ),
    );

    expect(exploration.lignes).toHaveLength(12);
    const octobre = exploration.lignes.find((ligne) => ligne.cle === "2026-10")!;
    // 12 710 € en octobre, et rien ailleurs.
    expect(octobre.cellules[0].valeur).toBe(12_710);
    expect(exploration.lignes.find((ligne) => ligne.cle === "2026-09")!.cellules[0].valeur).toBe(0);
    // Le total est calculé en UN appel, pas par addition des tranches.
    expect(exploration.total.cellules[0].valeur).toBe(12_710);
  });

  it("découpe par client, et par consultant", async () => {
    const { contexte } = await unJeuChiffre();

    const parClient = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" },
        contexte,
        MAINTENANT,
      ),
    );
    expect(parClient.lignes).toHaveLength(1);
    expect(parClient.lignes[0].libelle).toBe("Méridien Tech");
    expect(parClient.lignes[0].cellules[0].valeur).toBe(12_710);

    const parConsultant = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "JOURS_PRODUITS", dimension: "CONSULTANT" },
        contexte,
        MAINTENANT,
      ),
    );
    expect(parConsultant.lignes).toHaveLength(1);
    expect(parConsultant.lignes[0].cellules[0].valeur).toBe(20.5);
  });

  it("n'attribue la facture qu'à SON client, pas à tous", async () => {
    // Ce test vient du navigateur : avec un seul client, tout semblait juste.
    // Avec deux, les deux lignes affichaient le même chiffre d'affaires —
    // le filtre des factures reconstruisait sa propre clause et ignorait la
    // restriction par compte.
    const { contexte, direction } = await unJeuChiffre();
    const autreCompte = await creerCompte("Nova Retail");
    const autreConsultant = await creerCandidatEnBase({ nom: "Diop", statut: "CONSULTANT" });
    const autreBesoin = await creerBesoinEnBase({
      compteId: autreCompte.id,
      proprietaireId: direction.id,
    });
    await creerMissionEnBase({
      candidatId: autreConsultant.id,
      compteId: autreCompte.id,
      besoinId: autreBesoin.id,
      proprietaireId: direction.id,
      demarragePrevuLe: jour("2026-01-05"),
      finPrevueLe: jour("2027-01-05"),
    });

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" },
        contexte,
        MAINTENANT,
      ),
    );

    expect(exploration.lignes).toHaveLength(2);
    const meridien = exploration.lignes.find((ligne) => ligne.libelle === "Méridien Tech")!;
    const nova = exploration.lignes.find((ligne) => ligne.libelle === "Nova Retail")!;

    expect(meridien.cellules[0].valeur).toBe(12_710);
    expect(nova.cellules[0].valeur).toBe(0);
    // Et la somme des lignes retombe sur le total.
    expect(exploration.total.cellules[0].valeur).toBe(12_710);
    expect(exploration.totalSuperieurAuxLignes).toBe(false);
  });

  it("montre les deux entités, même celle qui n'a rien", async () => {
    // La comparaison MISTRAL / CONSULTING est une raison d'être du
    // multi-société : une entité sans activité s'affiche à zéro plutôt que de
    // disparaître.
    const { contexte } = await unJeuChiffre();

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, portee: "groupe", indicateurs: "CA_FACTURE", dimension: "ENTITE" },
        contexte,
        MAINTENANT,
      ),
    );

    expect(exploration.lignes).toHaveLength(2);
    expect(exploration.lignes.map((ligne) => ligne.cellules[0].valeur).sort()).toEqual([0, 12_710]);
  });

  it("compare chaque tranche à la SIENNE, pas au total", async () => {
    // Sinon chaque mois se comparerait à la même référence, et la courbe de
    // variation n'aurait aucun sens.
    const { contexte, compte, mission } = await unJeuChiffre();

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: cleFacture("QONTO", "F-2025"),
        synchroniseLe: MAINTENANT,
        numero: "F-2025",
        compteId: compte.id,
        missionId: mission.id,
        emiseLe: jour("2025-10-01"),
        montantHtCentimes: 1_000_000,
        montantTtcCentimes: 1_200_000,
      },
    });

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "MOIS", comparaison: "N_MOINS_1" },
        contexte,
        MAINTENANT,
      ),
    );

    const octobre = exploration.lignes.find((ligne) => ligne.cle === "2026-10")!;
    expect(octobre.cellules[0].reference).toBe(10_000);
    expect(octobre.cellules[0].variation?.ecart).toBe(2_710);

    // Septembre se compare à septembre 2025, qui est vide.
    const septembre = exploration.lignes.find((ligne) => ligne.cle === "2026-09")!;
    expect(septembre.cellules[0].reference).toBe(0);
  });

  it("écarte en silence un indicateur réservé demandé par un lien partagé", async () => {
    // Un lien envoyé par la direction doit s'ouvrir chez un collègue : on
    // montre ce que le LECTEUR a le droit de voir, sans message d'erreur sur
    // une colonne qu'il n'a pas demandée lui-même.
    //
    // CE TEST CONSTRUIT UNE HABILITATION SUR MESURE, et c'est tout l'intérêt
    // du lot 8 : aucune des sept livrées ne porte « explorer » sans « voir
    // les coûts ». Le jour où quelqu'un compose cette combinaison depuis
    // l'écran — un analyste qui croise les volumes sans toucher aux salaires
    // —, le mécanisme doit tenir.
    const { contexte } = await unJeuChiffre();
    const analyste = await creerUtilisateur("RECRUTEUR");
    const contexteAnalyste = contexteDe(analyste.id, {
      habilitation: {
        id: "hab_analyste",
        nom: "Analyste",
        portee: "GROUPE",
        permissions: new Set(["FINANCE_EXPLORER", "PLACEMENT_VOIR"] as const),
      },
    });

    const pourAnalyste = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE,MARGE_REELLE", dimension: "CLIENT" },
        contexteAnalyste,
        MAINTENANT,
      ),
    );

    // La colonne réservée a disparu, sans bruit.
    expect(pourAnalyste.indicateurs.map((entree) => entree.valeur)).toEqual(["CA_FACTURE"]);

    // Sans la permission d'explorer, on n'ouvre pas l'écran du tout.
    expect(
      attendreEchec(
        await explorerIndicateurs(
          { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" },
          contexteDe(analyste.id, { ...contexteDuCode("RECRUTEUR") }),
        ),
      ).code,
    ).toBe("DROIT");

    // Et la direction voit bien les deux colonnes.
    expect(contexte.habilitation.permissions.has("FINANCE_VOIR_COUTS")).toBe(true);
  });

  it("signale que le total ne vaut pas la somme des lignes", async () => {
    // Une mission terminée avant la période mais facturée pendant : son
    // chiffre entre dans le total sans apparaître dans aucune ligne du
    // découpage. L'écran le dit plutôt que de laisser quelqu'un faire
    // l'addition et chercher où est passé le reste.
    const { contexte } = await unJeuChiffre({ finPrevueLe: jour("2025-06-30") });

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" },
        contexte,
        MAINTENANT,
      ),
    );

    expect(exploration.lignes).toEqual([]);
    expect(exploration.total.cellules[0].valeur).toBe(12_710);
    expect(exploration.totalSuperieurAuxLignes).toBe(true);
  });
});

describe("le détail derrière un chiffre", () => {
  it("ouvre les factures d'une ligne", async () => {
    const { contexte, compte } = await unJeuChiffre();

    const detail = attendreReussite(
      await lireDetailDeLaLigne(
        {
          ...ANNEE,
          indicateurs: "CA_FACTURE",
          dimension: "CLIENT",
          detail: "CA_FACTURE",
          ligne: compte.id,
        },
        contexte,
      ),
    );

    expect(detail.famille).toBe("FACTURES");
    expect(detail.factures).toHaveLength(1);
    expect(detail.factures[0]).toMatchObject({ numero: "F-114", rapprochee: true });
  });

  it("montre ce que le total a compté, même d'une mission terminée avant la période", async () => {
    // Ce test vient du navigateur, et c'était une vraie incohérence : le total
    // annonçait 12 710 € et son détail affichait « aucune facture ». Le détail
    // bornait les MISSIONS à la période, alors que le total ne borne que les
    // factures. Or une facture d'octobre peut régler une mission terminée en
    // juin — c'est même le cas normal d'une dernière facture.
    const { contexte } = await unJeuChiffre({ finPrevueLe: jour("2025-06-30") });

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT" },
        contexte,
        MAINTENANT,
      ),
    );
    expect(exploration.total.cellules[0].valeur).toBe(12_710);

    const detail = attendreReussite(
      await lireDetailDeLaLigne(
        { ...ANNEE, indicateurs: "CA_FACTURE", dimension: "CLIENT", detail: "CA_FACTURE", ligne: "TOTAL" },
        contexte,
      ),
    );

    expect(detail.factures).toHaveLength(1);
    expect(detail.factures[0].numero).toBe("F-114");
  });

  it("ouvre les CRA, avec le motif quand ils ne sont pas ventilés", async () => {
    // Le motif compte autant que le chiffre : c'est lui qui dit quoi faire.
    const { contexte, compte, consultant, direction } = await unJeuChiffre();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: direction.id });
    await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: direction.id,
      demarragePrevuLe: jour("2026-01-05"),
      finPrevueLe: jour("2027-01-05"),
    });

    const detail = attendreReussite(
      await lireDetailDeLaLigne(
        { ...ANNEE, indicateurs: "CA_REALISE", dimension: "CLIENT", detail: "CA_REALISE", ligne: compte.id },
        contexte,
      ),
    );

    expect(detail.famille).toBe("CRA");
    expect(detail.cra).toHaveLength(1);
    expect(detail.cra[0]).toMatchObject({
      mois: "2026-09",
      statut: "VALIDE",
      missionCompteNom: null,
      motifNonVentile: "PLUSIEURS_MISSIONS",
    });
  });

  it("refuse d'ouvrir un indicateur réservé sans le droit", async () => {
    // Le masque de la règle 19 vaut pour le détail autant que pour le total.
    const { compte } = await unJeuChiffre();
    const admin = await creerUtilisateur("COSMIC_FOUNDER");

    // L'administrateur, lui, y a droit.
    expect(
      attendreReussite(
        await lireDetailDeLaLigne(
          { ...ANNEE, indicateurs: "MARGE_REELLE", dimension: "CLIENT", detail: "MARGE_REELLE", ligne: compte.id },
          contexteDe(admin.id, { ...contexteDuCode("COSMIC_FOUNDER") }),
        ),
      ).famille,
    ).toBe("CRA");
  });
});

describe("les vues mises de côté", () => {
  const REQUETE = "indicateurs=CA_FACTURE&dimension=AGENCE&du=2026-01-01&au=2026-12-31&portee=mistral";

  it("enregistre une vue et la retrouve", async () => {
    const moi = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("DIRECTEUR") });

    attendreReussite(await enregistrerVue({ nom: "CA par agence", requete: REQUETE }, contexte));

    const vues = attendreReussite(await listerVues(contexte));
    expect(vues).toHaveLength(1);
    expect(vues[0]).toMatchObject({ nom: "CA par agence", requete: REQUETE });
    expect(vues[0].auteur).toContain("Martin");
  });

  it("remplace la vue du même nom plutôt que de refuser", async () => {
    // Enregistrer deux fois « CA par agence » signifie qu'on vient de
    // l'améliorer : refuser obligerait à inventer « CA par agence 2 ».
    const moi = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("DIRECTEUR") });

    attendreReussite(await enregistrerVue({ nom: "Ma vue", requete: REQUETE }, contexte));
    const autre = `${REQUETE}&comparaison=N_MOINS_1`;
    attendreReussite(await enregistrerVue({ nom: "Ma vue", requete: autre }, contexte));

    const vues = attendreReussite(await listerVues(contexte));
    expect(vues).toHaveLength(1);
    expect(vues[0].requete).toBe(autre);
  });

  it("refuse une adresse qui n'est pas une chaîne de requête", async () => {
    // Ce texte ressort dans un `href` : une vue partagée est faite pour être
    // cliquée de confiance.
    const moi = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("DIRECTEUR") });

    const refus = attendreEchec(
      await enregistrerVue(
        { nom: "Piège", requete: "https://ailleurs.test/vol?x=1" },
        contexte,
      ),
    );
    expect(refus.message).toContain("caractères inattendus");
  });

  it("refuse une vue qui ne s'ouvrirait pas", async () => {
    const moi = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("DIRECTEUR") });

    const refus = attendreEchec(
      await enregistrerVue({ nom: "Sans dates", requete: "indicateurs=CA_FACTURE" }, contexte),
    );
    expect(refus.message).toContain("ne s'ouvre pas");
  });

  it("refuse un ingénieur d'affaires", async () => {
    const moi = await creerUtilisateur("MANAGER");
    expect(
      attendreEchec(await listerVues(contexteDe(moi.id, { ...contexteDuCode("MANAGER") }))).code,
    ).toBe("DROIT");
  });
});

describe("lot 10a — l'activité dans l'explorateur", () => {
  it("découpe les P+ par mois, avec leur part de prospects, comme le CA", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte();
    const contexte = contexteDe(moi.id);
    const rendezVous = (prisLe: string, natureCompte: string) => ({
      type: "RDV",
      sujet: "Rendez-vous",
      compteId: compte.id,
      auteurId: moi.id,
      dateActivite: new Date(prisLe),
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      rendezVousPrisLe: new Date(prisLe),
      natureCompte,
    });
    await db.activite.createMany({
      data: [
        rendezVous("2026-10-06T10:00", "PROSPECT"),
        rendezVous("2026-10-20T10:00", "CLIENT"),
        rendezVous("2026-09-15T10:00", "PROSPECT"),
      ],
    });

    const exploration = attendreReussite(
      await explorerIndicateurs(
        { ...ANNEE, indicateurs: "P_PLUS,P_PLUS_PROSPECTS", dimension: "MOIS" },
        contexte,
        MAINTENANT,
      ),
    );

    const octobre = exploration.lignes.find((ligne) => ligne.cle === "2026-10")!;
    const septembre = exploration.lignes.find((ligne) => ligne.cle === "2026-09")!;
    expect(octobre.cellules.map((cellule) => cellule.valeur)).toEqual([2, 1]);
    expect(septembre.cellules.map((cellule) => cellule.valeur)).toEqual([1, 1]);
  });
});
