/**
 * =============================================================================
 *  Indicateurs qualité MGT-TAB-001 (09/12/2026) — dans les deux sens
 * =============================================================================
 *    - un Business Manager ne voit ni la page ni l'export ; un Founder lit et
 *      exporte ; seul le COSMIC FOUNDER règle et saisit ;
 *    - l'origine d'un besoin est EXIGÉE à la création à l'écran, et
 *      « Non renseigné » partout ailleurs (API, import, création automatique) ;
 *    - l'export ne porte aucun nom de personne ;
 *    - les calculs purs (statut, tableau « Par origine », visite médicale).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as besoins from "@/lib/services/besoins";
import { lireIndicateursMgt } from "@/lib/services/indicateurs-mgt";
import { exporterIndicateursQualite } from "@/lib/services/exports-listes";
import { enregistrerSaisieMensuelle, modifierReglageIndicateur } from "@/lib/services/registres-qualite";
import { tableauParOrigine } from "@/lib/services/tableau-de-bord";
import { echeanceVisite } from "@/lib/services/competences";
import { INDICATEURS_MGT, statutIndicateur } from "@/lib/indicateurs-mgt";
import { ORIGINE_NON_RENSEIGNEE } from "@/lib/referentiels";
import type { EvenementActivite } from "@/lib/services/indicateurs";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 9, 12);

async function equipe() {
  const cosmic = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny", responsableId: cosmic.id });
  const bm = await creerUtilisateur("MANAGER", { prenom: "Benoît", responsableId: founder.id });
  return { cosmic, founder, bm };
}

describe("qui voit la page des indicateurs qualité", () => {
  it("un Business Manager ne la voit pas, ni l'export ; un Founder la lit et l'exporte", async () => {
    const { founder, bm } = await equipe();

    expect(attendreEchec(await lireIndicateursMgt({}, contexteDUn(bm), MAINTENANT)).code).toBe("INTROUVABLE");
    expect(attendreEchec(await exporterIndicateursQualite({}, contexteDUn(bm), MAINTENANT)).code).toBeDefined();
    expect(await db.journalModification.count({ where: { objet: "EXPORT_DONNEES" } })).toBe(0);

    const tableau = attendreReussite(await lireIndicateursMgt({}, contexteDUn(founder), MAINTENANT));
    expect(tableau.lignes.map((ligne) => ligne.code)).toEqual(INDICATEURS_MGT.map((i) => i.code));
    expect(tableau.lignes).toHaveLength(41);
    expect(tableau.peutRegler).toBe(false);

    const fichier = attendreReussite(await exporterIndicateursQualite({}, contexteDUn(founder), MAINTENANT));
    expect(fichier.colonnes.map((c) => c.libelle)).toEqual([
      "Bloc",
      "Indicateur",
      "Cible",
      "Dernière valeur",
      "Statut",
      "Fréquence",
      "Pilote",
      "Commentaires / Actions",
    ]);
    expect(await db.journalModification.count({ where: { objet: "EXPORT_DONNEES" } })).toBeGreaterThan(0);
  });

  it("l'export ne nomme pas le pilote : son intitulé de poste, jamais son nom", async () => {
    const { cosmic, founder } = await equipe();
    await db.utilisateur.update({ where: { id: founder.id }, data: { intitulePoste: "Directrice commerciale" } });
    attendreReussite(
      await modifierReglageIndicateur({ code: "COM_RDV", cible: "8", frequence: "MENSUELLE", piloteId: founder.id }, contexteDUn(cosmic)),
    );
    const fichier = attendreReussite(await exporterIndicateursQualite({}, contexteDUn(founder), MAINTENANT));
    const ligne = fichier.lignes.find((l) => l[1] === "Nombre de rendez-vous clients")!;
    expect(ligne[6]).toBe("Directrice commerciale");
    expect(JSON.stringify(fichier)).not.toContain("Fanny");
  });

  it("seuls le COSMIC FOUNDER et Admin CRM règlent et saisissent ; Founder et Business Manager sont refusés", async () => {
    const { cosmic, founder } = await equipe();
    const reglage = { code: "COM_RDV", cible: "10", frequence: "MENSUELLE" };
    attendreEchec(await modifierReglageIndicateur(reglage, contexteDUn(founder)));
    attendreEchec(await modifierReglageIndicateur(reglage, contexteDUn(await creerUtilisateur("MANAGER"))));
    attendreReussite(await modifierReglageIndicateur(reglage, contexteDUn(await creerUtilisateur("ADMIN_CRM"))));
    attendreReussite(await modifierReglageIndicateur(reglage, contexteDUn(cosmic)));
    expect((await db.reglageIndicateurQualite.findUniqueOrThrow({ where: { code: "COM_RDV" } })).cibleCentiemes).toBe(1000);

    const saisie = { code: "FIN_DSO", societe: "mistral", mois: "2026-11", valeur: "42" };
    attendreEchec(await enregistrerSaisieMensuelle(saisie, contexteDUn(founder), MAINTENANT));
    attendreReussite(await enregistrerSaisieMensuelle(saisie, contexteDUn(cosmic), MAINTENANT));
    const ligne = await db.saisieIndicateurQualite.findFirstOrThrow({ where: { code: "FIN_DSO" } });
    expect(ligne.saisieParId).toBe(cosmic.id);
    expect(Number(ligne.valeurCentiemes)).toBe(4200);
    // Un mois à venir ne se saisit pas.
    attendreEchec(await enregistrerSaisieMensuelle({ ...saisie, mois: "2027-01" }, contexteDUn(cosmic), MAINTENANT));
  });

  it("une saisie manquante se signale, et disparaît une fois saisie", async () => {
    const { cosmic } = await equipe();
    const avant = attendreReussite(await lireIndicateursMgt({ societe: "mistral", mois: "2026-11" }, contexteDUn(cosmic), MAINTENANT));
    expect(avant.saisiesManquantes.some((m) => m.code === "FIN_DSO")).toBe(true);
    attendreReussite(await enregistrerSaisieMensuelle({ code: "FIN_DSO", societe: "mistral", mois: "2026-11", valeur: "42" }, contexteDUn(cosmic), MAINTENANT));
    const apres = attendreReussite(await lireIndicateursMgt({ societe: "mistral", mois: "2026-11" }, contexteDUn(cosmic), MAINTENANT));
    expect(apres.saisiesManquantes.some((m) => m.code === "FIN_DSO")).toBe(false);
    expect(apres.lignes.find((l) => l.code === "FIN_DSO")!.mesure.valeur).toBe(4200);
  });
});

describe("l'origine d'un besoin", () => {
  it("est exigée à la création à l'écran, et acceptée ensuite", async () => {
    const { bm } = await equipe();
    const compte = await creerCompte();
    const besoin = { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" };

    const refus = attendreEchec(await besoins.creerBesoin(besoin, contexteDUn(bm), { origineExigee: true }));
    expect(refus.erreurs?.origine).toBeDefined();
    expect(await db.besoin.count()).toBe(0);

    const cree = attendreReussite(await besoins.creerBesoin({ ...besoin, origine: "RESEAU" }, contexteDUn(bm), { origineExigee: true }));
    expect(cree.origine).toBe("RESEAU");
  });

  it("vaut « Non renseigné » sans bloquer hors de l'écran (API, import, création automatique)", async () => {
    const { bm } = await equipe();
    const compte = await creerCompte();
    const cree = attendreReussite(
      await besoins.creerBesoin({ titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" }, contexteDUn(bm)),
    );
    expect(cree.origine).toBe(ORIGINE_NON_RENSEIGNEE);
  });

  it("« Non renseigné » ne se choisit pas, et une plateforme exige laquelle", async () => {
    const { bm } = await equipe();
    const compte = await creerCompte();
    const besoin = { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" };
    attendreEchec(await besoins.creerBesoin({ ...besoin, origine: ORIGINE_NON_RENSEIGNEE }, contexteDUn(bm), { origineExigee: true }));
    const refus = attendreEchec(await besoins.creerBesoin({ ...besoin, origine: "PLATEFORME" }, contexteDUn(bm), { origineExigee: true }));
    expect(refus.erreurs?.plateformeCode).toBeDefined();
    const cree = attendreReussite(
      await besoins.creerBesoin({ ...besoin, origine: "PLATEFORME", plateformeCode: "LITTLE_BIG_CONNECTION" }, contexteDUn(bm), { origineExigee: true }),
    );
    expect(cree.plateformeCode).toBe("LITTLE_BIG_CONNECTION");
  });

  it("un appel d'offres public coche « appel d'offres » de lui-même", async () => {
    const { bm } = await equipe();
    const compte = await creerCompte();
    const cree = attendreReussite(
      await besoins.creerBesoin(
        { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE", origine: "AO_PUBLIC" },
        contexteDUn(bm),
        { origineExigee: true },
      ),
    );
    expect(cree.appelOffres).toBe(true);
  });
});

describe("calculs purs", () => {
  it("le statut : conforme, à surveiller dans les 10 %, non conforme au-delà, rien sans cible", () => {
    expect(statutIndicateur(9000, 9000, ">=")).toBe("CONFORME");
    expect(statutIndicateur(8500, 9000, ">=")).toBe("A_SURVEILLER");
    expect(statutIndicateur(7000, 9000, ">=")).toBe("NON_CONFORME");
    expect(statutIndicateur(1100, 1000, "<=")).toBe("A_SURVEILLER");
    expect(statutIndicateur(100, 0, "<=")).toBe("NON_CONFORME");
    expect(statutIndicateur(null, 9000, ">=")).toBeNull();
    expect(statutIndicateur(9000, null, ">=")).toBeNull();
  });

  it("« Par origine » range chaque fait sous l'origine de son besoin, et ne compte que l'équipe", () => {
    const fait = (indicateur: string, personneId: string, origine: string | null): EvenementActivite =>
      ({ indicateur, date: MAINTENANT, personneId, nature: null, besoinId: null, origine }) as EvenementActivite;
    const lignes = tableauParOrigine(
      [fait("BESOIN", "a", "RESEAU"), fait("BESOIN", "a", null), fait("RT", "a", "RESEAU"), fait("BESOIN", "z", "RESEAU"), fait("P_PLUS", "a", "RESEAU")],
      ["a"],
      [
        { code: "RESEAU", libelle: "Réseau", ordre: 1, archivee: false },
        { code: "LINKEDIN", libelle: "LinkedIn", ordre: 2, archivee: false },
      ],
    );
    expect(lignes.map((l) => l.code)).toEqual(["RESEAU", "LINKEDIN", ORIGINE_NON_RENSEIGNEE]);
    expect(lignes[0].compte.BESOIN).toBe(1);
    expect(lignes[0].compte.RT).toBe(1);
    expect(lignes[1].compte.BESOIN).toBe(0);
    expect(lignes[2].compte.BESOIN).toBe(1);
  });

  it("la visite médicale : alerte avant l'échéance, retard après, rien sans visite", () => {
    const visite = { faiteLe: new Date(2025, 0, 10), prochaineLe: new Date(2026, 11, 30) };
    expect(echeanceVisite([], 30, MAINTENANT)).toBeNull();
    expect(echeanceVisite([visite], 30, MAINTENANT)).toMatchObject({ alerte: true, enRetard: false });
    expect(echeanceVisite([visite], 10, MAINTENANT)).toMatchObject({ alerte: false, enRetard: false });
    expect(echeanceVisite([{ ...visite, prochaineLe: new Date(2026, 10, 30) }], 30, MAINTENANT)).toMatchObject({ enRetard: true });
  });
});
