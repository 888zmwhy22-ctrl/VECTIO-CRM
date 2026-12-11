/**
 * =============================================================================
 *  Lot « Intelligence de compte » — IC4 : le score et la priorisation
 * =============================================================================
 *  Le score est REPRODUCTIBLE et CHAQUE POINT EST EXPLIQUÉ ; il est le même
 *  pour tous les lecteurs ; un compte public sort du classement sauf
 *  exception ; la prochaine personne n'est jamais un opposé au démarchage, et
 *  un ancien manager n'est une référence qu'avec l'accord du candidat.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { calculerScoreCompte, lireCleSignal, POIDS_PAR_DEFAUT, type DonneesScore } from "@/lib/score-compte";
import { prochainePersonne, type PersonneAApprocher } from "@/lib/prochaine-personne";
import {
  lireComptesATravailler,
  lireScoreCompte,
  modifierReglagesIntelligence,
} from "@/lib/services/intelligence-compte";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-11-25T12:00:00");
const libelleFamille = (famille: string) => famille;

function donnees(surcharge: Partial<DonneesScore> = {}): DonneesScore {
  return {
    signaux: [],
    contacts: [],
    directionsAttendues: ["DSI", "ACHATS"],
    consultantsEnMission: 0,
    missionsPasseesRecentes: 0,
    anciensDuCompte: 0,
    referencesAvecAccord: 0,
    besoinsRecents: 0,
    rPlusOuDPlus: false,
    ...surcharge,
  };
}

describe("le score d'un compte", () => {
  const riche = donnees({
    signaux: [
      { date: new Date("2026-11-20T00:00:00"), type: "APPEL_OFFRES" },
      { date: new Date("2026-10-10T00:00:00"), type: "RECRUTEMENT" },
    ],
    contacts: [
      { roleInfluence: "DECIDEUR", familleDirection: "DSI", aLaDsi: true, niveau: "RENCONTRE" },
      { roleInfluence: "SPONSOR", familleDirection: "ACHATS", aLaDsi: false, niveau: "EN_CONFIANCE" },
    ],
    consultantsEnMission: 1,
    anciensDuCompte: 2,
    referencesAvecAccord: 1,
    besoinsRecents: 3,
    rPlusOuDPlus: true,
  });

  it("est reproductible : mêmes données, même heure, même score", () => {
    const a = calculerScoreCompte(riche, POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    const b = calculerScoreCompte(riche, POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    expect(a).toEqual(b);
  });

  it("explique chaque point : la somme des lignes est le total, chaque raison dit ses points", () => {
    const score = calculerScoreCompte(riche, POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    expect(score.lignes.map((l) => l.critere)).toEqual(["signaux", "relation", "couverture", "nosGens", "besoins", "dsi"]);
    expect(score.lignes.reduce((s, l) => s + l.points, 0)).toBe(score.total);
    for (const ligne of score.lignes) expect(ligne.raison).toContain(`${ligne.points} / ${ligne.max}`);
    expect(score.lignes.reduce((s, l) => s + l.max, 0)).toBe(100);
  });

  it("ne nomme personne dans ses raisons", () => {
    const score = calculerScoreCompte(riche, POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    expect(score.lignes.find((l) => l.critere === "nosGens")?.raison).toBe(
      "1 consultant en mission, 2 anciens du compte dans le vivier, 1 référence possible : 15 / 15",
    );
  });

  it("pèse ×1,5 un appel d'offres, ×1 une offre d'emploi", () => {
    const appel = calculerScoreCompte(
      donnees({ signaux: [{ date: new Date("2026-11-20T00:00:00"), type: "APPEL_OFFRES" }] }),
      POIDS_PAR_DEFAUT,
      MAINTENANT,
      libelleFamille,
    );
    const emploi = calculerScoreCompte(
      donnees({ signaux: [{ date: new Date("2026-11-20T00:00:00"), type: "RECRUTEMENT" }] }),
      POIDS_PAR_DEFAUT,
      MAINTENANT,
      libelleFamille,
    );
    // 15 points bruts sur 25, contre 10 sur 25.
    expect(appel.lignes[0].points).toBe(15);
    expect(emploi.lignes[0].points).toBe(10);
  });

  it("ignore un signal de plus de 90 jours", () => {
    const score = calculerScoreCompte(
      donnees({ signaux: [{ date: new Date("2026-07-01T00:00:00"), type: "APPEL_OFFRES" }] }),
      POIDS_PAR_DEFAUT,
      MAINTENANT,
      libelleFamille,
    );
    expect(score.lignes[0].raison).toBe("Aucun signal en 90 jours : 0 / 25");
  });

  it("« DSI en place » : identifié et rencontré, ou à identifier", () => {
    const avec = calculerScoreCompte(riche, POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    expect(avec.lignes.at(-1)?.raison).toBe("DSI identifié, rencontré : 10 / 10");
    const sans = calculerScoreCompte(donnees(), POIDS_PAR_DEFAUT, MAINTENANT, libelleFamille);
    expect(sans.lignes.at(-1)?.raison).toBe("Aucun interlocuteur IT nommé : 0 / 10 — à identifier");
    const connu = calculerScoreCompte(
      donnees({ contacts: [{ roleInfluence: null, familleDirection: "DSI", aLaDsi: true, niveau: "IDENTIFIE" }] }),
      POIDS_PAR_DEFAUT,
      MAINTENANT,
      libelleFamille,
    );
    expect(connu.lignes.at(-1)?.raison).toBe("DSI identifié, jamais contacté : 10 / 10");
  });

  it("dit les directions qui manquent", () => {
    const score = calculerScoreCompte(
      donnees({ contacts: [{ roleInfluence: null, familleDirection: "DSI", aLaDsi: true, niveau: "IDENTIFIE" }] }),
      POIDS_PAR_DEFAUT,
      MAINTENANT,
      libelleFamille,
    );
    expect(score.lignes[2].raison).toBe("1 direction sur 2 connue, 0 décideur identifié : 4 / 15 — manque ACHATS");
  });

  it("suit les poids réglés", () => {
    const poids = { signaux: 0, relation: 0, couverture: 0, nosGens: 0, besoins: 0, dsi: 100 };
    const score = calculerScoreCompte(riche, poids, MAINTENANT, libelleFamille);
    expect(score.total).toBe(100);
  });
});

describe("la clé d'un signal du radar", () => {
  it("se lit par la fin, même si le nom contient « : »", () => {
    expect(lireCleSignal("RADAR:acme: le retour:2026-11-12:APPEL_OFFRES")).toEqual({
      date: new Date("2026-11-12T00:00:00"),
      type: "APPEL_OFFRES",
    });
    expect(lireCleSignal("OUTLOOK:abc")).toBeNull();
  });
});

describe("la prochaine personne à approcher", () => {
  const personne = (surcharge: Partial<PersonneAApprocher>): PersonneAApprocher => ({
    id: surcharge.nom ?? "x",
    nom: "X",
    roleInfluence: null,
    familleDirection: null,
    niveau: "IDENTIFIE",
    derniereInteraction: null,
    optOut: false,
    referenceAvecAccord: false,
    ...surcharge,
  });

  it("propose d'abord un décideur jamais contacté, et dit pourquoi", () => {
    const resultat = prochainePersonne(
      [personne({ id: "d", nom: "Décideuse", roleInfluence: "DECIDEUR", familleDirection: "DSI" })],
      [],
    );
    expect(resultat).toEqual({ contactId: "d", nom: "Décideuse", raison: "Décideur (DSI / informatique) identifié, jamais contacté" });
  });

  it("ne propose jamais un opposé au démarchage ni un bloqueur", () => {
    const resultat = prochainePersonne(
      [
        personne({ id: "o", roleInfluence: "DECIDEUR", optOut: true }),
        personne({ id: "b", roleInfluence: "BLOQUEUR" }),
      ],
      [],
    );
    expect(resultat?.contactId ?? null).toBeNull();
  });

  it("ne passe par un ancien manager qu'avec l'accord du candidat", () => {
    const sansAccord = prochainePersonne([personne({ id: "m", nom: "Manager" })], []);
    expect(sansAccord).toBeNull();
    const avecAccord = prochainePersonne([personne({ id: "m", nom: "Manager", referenceAvecAccord: true })], []);
    expect(avecAccord?.contactId).toBe("m");
  });

  it("à défaut de personne, désigne le trou à combler", () => {
    const resultat = prochainePersonne([], [{ famille: "ACHATS", nature: "PERSONNE", couverteAilleurs: false }]);
    expect(resultat).toEqual({ contactId: null, nom: null, raison: "Personne de connu à la direction Achats : à identifier" });
  });
});

describe("le classement des comptes à travailler", () => {
  it("écarte un compte public sauf exception, et filtre les prospects", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const prospect = await db.compte.create({ data: { nom: "Prospect Alpha", proprietaireId: moi.id } });
    await db.compte.create({ data: { nom: "Mairie Bêta", proprietaireId: moi.id, marchesPublics: true } });
    const exception = await db.compte.create({
      data: { nom: "Hôpital Gamma", proprietaireId: moi.id, marchesPublics: true, exceptionMarchesPublics: true },
    });
    const client = await db.compte.create({ data: { nom: "Client Delta", proprietaireId: moi.id, statut: "CLIENT" } });

    const tous = attendreReussite(await lireComptesATravailler(contexteDUn(moi), {}, MAINTENANT));
    expect(tous.comptes.map((c) => c.compte.id).sort()).toEqual([client.id, exception.id, prospect.id].sort());
    expect(tous.ecartesMarchesPublics).toBe(1);

    const prospects = attendreReussite(
      await lireComptesATravailler(contexteDUn(moi), { prospectsSeulement: true }, MAINTENANT),
    );
    expect(prospects.comptes.map((c) => c.compte.id).sort()).toEqual([exception.id, prospect.id].sort());
  });

  it("classe par score, et ne propose aucune personne sur un compte public", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const fort = await db.compte.create({ data: { nom: "Fort", proprietaireId: moi.id } });
    await db.contact.create({
      data: { prenom: "Dana", nom: "Dsi", compteId: fort.id, intitulePoste: "DSI", roleInfluence: "DECIDEUR", proprietaireId: moi.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    await db.compte.create({ data: { nom: "Faible", proprietaireId: moi.id } });

    const classement = attendreReussite(await lireComptesATravailler(contexteDUn(moi), {}, MAINTENANT));
    expect(classement.comptes[0].compte.id).toBe(fort.id);
    expect(classement.comptes[0].prochaine?.raison).toMatch(/jamais contacté/);

    const publique = await db.compte.create({ data: { nom: "Préfecture", marchesPublics: true } });
    const score = attendreReussite(await lireScoreCompte(publique.id, contexteDe(null), MAINTENANT));
    expect(score.publicSansException).toBe(true);
    expect(score.prochaine).toBeNull();
  });

  it("donne le même score à deux lecteurs qui ne voient pas les mêmes contacts", async () => {
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Porteur" });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
    const compte = await db.compte.create({ data: { nom: "Commun", proprietaireId: porteur.id } });
    await db.contact.create({
      data: { prenom: "Yves", nom: "Cache", compteId: compte.id, roleInfluence: "DECIDEUR", proprietaireId: porteur.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    const vuParLePorteur = attendreReussite(await lireScoreCompte(compte.id, contexteDUn(porteur), MAINTENANT));
    const vuParLAutre = attendreReussite(await lireScoreCompte(compte.id, contexteDUn(autre), MAINTENANT));
    expect(vuParLAutre.score).toEqual(vuParLePorteur.score);
    // Mais on ne propose à l'autre personne que des contacts qu'elle voit.
    expect(vuParLePorteur.prochaine?.contactId).toBeTruthy();
    expect(vuParLAutre.prochaine?.contactId ?? null).toBeNull();
  });
});

describe("le réglage du score", () => {
  it("refuse des poids qui ne font pas 100, et journalise un changement", async () => {
    const contexte = contexteDe(null);
    const echec = attendreEchec(
      await modifierReglagesIntelligence(
        { poidsSignaux: 30, poidsRelation: 20, poidsCouverture: 15, poidsNosGens: 15, poidsBesoins: 15, poidsDsi: 10, directionsAttendues: [] },
        contexte,
      ),
    );
    expect(echec.code).toBe("VALIDATION");

    const apres = attendreReussite(
      await modifierReglagesIntelligence(
        {
          poidsSignaux: 30,
          poidsRelation: 20,
          poidsCouverture: 15,
          poidsNosGens: 15,
          poidsBesoins: 10,
          poidsDsi: 10,
          directionsAttendues: ["DSI", "ACHATS"],
        },
        contexte,
      ),
    );
    expect(apres.poids.signaux).toBe(30);
    expect(apres.directionsAttendues).toEqual(["DSI", "ACHATS"]);
    const lignes = await db.journalModification.findMany({ where: { objet: "PARAMETRES_PILOTAGE" } });
    expect(lignes.map((l) => l.champ)).toEqual(expect.arrayContaining(["poidsSignaux", "poidsBesoins", "directionsAttendues"]));
  });
});
