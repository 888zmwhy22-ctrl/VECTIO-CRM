/**
 * =============================================================================
 *  Le point hebdo (lot 10f)
 * =============================================================================
 *  Qui le voit (la personne et sa ligne, jamais un pair ni une autre
 *  branche) ; des chiffres ÉGAUX à ceux du tableau de bord, puis FIGÉS à
 *  l'envoi ; le verrou après validation et la réouverture motivée ; la
 *  validation « à la place de » ; la semaine non concernée ; et aucun point
 *  dû avant une arrivée ni après un départ (règle 31).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as points from "@/lib/services/points-hebdo";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  enProduction,
  objectifSurPeriode,
} from "../outils";

/** Un jeudi de la semaine 46 : la semaine écoulée est la 45 (2 au 8 novembre). */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const S45 = "2026-11-02";
const S44 = "2026-10-26";
const S46 = "2026-11-09";
const IL_Y_A_UN_AN = new Date(2025, 10, 1);

/** Founder → Directeur → Manager → Alternant ; un autre Directeur et son Manager ; un second Founder. */
async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const autreFounder = await creerUtilisateur("FOUNDER", { prenom: "Félix" });
  const directeur = await creerUtilisateur("DIRECTEUR", { responsableId: founder.id, prenom: "Dora" });
  const autreDirecteur = await creerUtilisateur("DIRECTEUR", { responsableId: founder.id, prenom: "Didier" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Camille" });
  const alternant = await creerUtilisateur("ALTERNANT", { responsableId: manager.id, prenom: "Antoine" });
  const collegue = await creerUtilisateur("MANAGER", { responsableId: autreDirecteur.id, prenom: "Colin" });
  const pair = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Paul" });
  // Tous arrivés il y a un an : une fiche créée aujourd'hui ne doit rien pour novembre.
  await db.utilisateur.updateMany({ data: { creeLe: IL_Y_A_UN_AN } });
  return { founder, autreFounder, directeur, autreDirecteur, manager, alternant, collegue, pair };
}

async function coldCalls(auteurId: string, nombre: number, date: Date) {
  for (let i = 0; i < nombre; i += 1) {
    await db.activite.create({
      data: { type: "APPEL", sujet: "Cold call", dateActivite: date, etapeBusiness: "COLD_CALL", auteurId },
    });
  }
}

const textes = (semaine = S45) => ({
  semaine,
  reussites: "Deux rendez-vous posés.",
  blocages: "",
  priorites: "Relancer Méridien.",
});

describe("qui voit le point (la ligne hiérarchique, et elle seule)", () => {
  it("l'alternant voit son point, son tuteur et le sommet aussi, un autre Manager non", async () => {
    const p = await pyramide();
    const designation = { personneId: p.alternant.id, semaine: S45 };

    attendreReussite(await points.lirePointHebdo(designation, contexteDUn(p.alternant), MAINTENANT));
    attendreReussite(await points.lirePointHebdo(designation, contexteDUn(p.manager), MAINTENANT));
    attendreReussite(await points.lirePointHebdo(designation, contexteDUn(p.directeur), MAINTENANT));
    attendreReussite(await points.lirePointHebdo(designation, contexteDUn(p.founder), MAINTENANT));

    for (const autre of [p.collegue, p.pair, p.autreDirecteur]) {
      const refus = attendreEchec(await points.lirePointHebdo(designation, contexteDUn(autre), MAINTENANT));
      expect(refus.code).toBe("DROIT");
    }
  });

  it("un Founder ne voit pas le point d'un autre Founder, malgré sa portée « groupe »", async () => {
    const p = await pyramide();
    const refus = attendreEchec(
      await points.lirePointHebdo({ personneId: p.autreFounder.id, semaine: S45 }, contexteDUn(p.founder), MAINTENANT),
    );
    expect(refus.code).toBe("DROIT");
  });

  it("l'équipe affichée est celle de qui regarde, avec l'état de chacun", async () => {
    const p = await pyramide();
    // Règle éteinte : allumée, la lecture enverrait les points échus.
    const vue = attendreReussite(
      await enProduction(() => points.lirePointHebdo({ semaine: S45 }, contexteDUn(p.manager), MAINTENANT)),
    );
    expect(vue.equipe.map((ligne) => ligne.id).sort()).toEqual([p.manager.id, p.alternant.id].sort());
    expect(vue.equipe.every((ligne) => ligne.etat === "EN_RETARD")).toBe(true);
  });
});

describe("les chiffres : ceux du tableau de bord, figés à l'envoi", () => {
  it("les chiffres pré-remplis égalent ceux de la grille d'activité", async () => {
    const p = await pyramide();
    await coldCalls(p.alternant.id, 7, new Date(2026, 10, 4, 10));
    await coldCalls(p.alternant.id, 3, new Date(2026, 9, 28, 10));
    await objectifSurPeriode({
      utilisateurId: p.alternant.id,
      fixeParId: p.manager.id,
      periodicite: "MOIS",
      debutPeriode: "2026-11-01",
      indicateur: "COLD_CALL",
      cible: 10,
    });

    const vue = attendreReussite(
      await points.lirePointHebdo({ personneId: p.alternant.id, semaine: S45 }, contexteDUn(p.manager), MAINTENANT),
    );
    const tableau = attendreReussite(await tableauDeBord.lireTableauDeBord({}, contexteDUn(p.manager), MAINTENANT));
    expect(tableau).not.toBeNull();
    const index = tableau!.grille.semaines.findIndex((s) => s.cle === S45);
    const ligneAlternant = tableau!.grille.personnes.find((personne) => personne.id === p.alternant.id)!;

    for (const chiffre of vue.chiffres) {
      const cellule = ligneAlternant.lignes.find((l) => l.indicateur === chiffre.indicateur)!.cases[index];
      expect({ indicateur: chiffre.indicateur, valeur: chiffre.valeur, objectif: chiffre.objectif, etat: chiffre.etat }).toEqual({
        indicateur: chiffre.indicateur,
        valeur: cellule.valeur,
        objectif: cellule.objectif,
        etat: cellule.etat,
      });
    }
    const appels = vue.chiffres.find((c) => c.indicateur === "COLD_CALL")!;
    // Lot C : la semaine propose l'objectif du mois ÷ ses quatre semaines, arrondi au-dessus.
    expect(appels).toMatchObject({ valeur: 7, objectif: 3, objectifDerive: true, valeurPrecedente: 3 });
  });

  it("une fois envoyé, le point garde ses chiffres même si une donnée change ensuite", async () => {
    const p = await pyramide();
    await coldCalls(p.alternant.id, 4, new Date(2026, 10, 4, 10));
    attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));

    // Une saisie tardive sur la semaine 45 : la grille la compte, le point non.
    await coldCalls(p.alternant.id, 5, new Date(2026, 10, 5, 10));
    const vue = attendreReussite(
      await points.lirePointHebdo({ personneId: p.alternant.id, semaine: S45 }, contexteDUn(p.manager), MAINTENANT),
    );
    expect(vue.chiffresFiges).toBe(true);
    expect(vue.chiffres.find((c) => c.indicateur === "COLD_CALL")!.valeur).toBe(4);

    const tableau = attendreReussite(await tableauDeBord.lireTableauDeBord({}, contexteDUn(p.manager), MAINTENANT))!;
    const index = tableau.grille.semaines.findIndex((s) => s.cle === S45);
    const ligne = tableau.grille.personnes.find((personne) => personne.id === p.alternant.id)!;
    expect(ligne.lignes.find((l) => l.indicateur === "COLD_CALL")!.cases[index].valeur).toBe(9);
  });

  it("lot C : le point fige l'objectif de la semaine, proposé depuis le mois", async () => {
    const p = await pyramide();
    await objectifSurPeriode({
      utilisateurId: p.alternant.id,
      fixeParId: p.manager.id,
      periodicite: "MOIS",
      debutPeriode: "2026-11-01",
      indicateur: "BESOIN",
      cible: 7,
    });
    attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    const apres = attendreReussite(await points.lirePointHebdo({ semaine: S45 }, contexteDUn(p.alternant), MAINTENANT));
    expect(apres.chiffresFiges).toBe(true);
    expect(apres.chiffres.find((c) => c.indicateur === "BESOIN")?.objectif).toBe(2);
  });

  it("le point de la semaine en cours ne s'envoie qu'à partir du vendredi", async () => {
    const p = await pyramide();
    const refus = attendreEchec(await points.envoyerMonPoint(textes(S46), contexteDUn(p.alternant), MAINTENANT));
    expect(refus.code).toBe("ETAT");
    // Le brouillon, lui, s'enregistre.
    attendreReussite(await points.enregistrerMonPoint(textes(S46), contexteDUn(p.alternant), MAINTENANT));
    // Vendredi matin : l'envoi s'ouvre.
    attendreReussite(await points.envoyerMonPoint(textes(S46), contexteDUn(p.alternant), new Date(2026, 10, 13, 9)));
  });

  it("règle éteinte : un point vide ne s'envoie pas", async () => {
    const p = await pyramide();
    const refus = await enProduction(async () =>
      attendreEchec(
        await points.envoyerMonPoint({ semaine: S45, reussites: "", blocages: " ", priorites: "" }, contexteDUn(p.alternant), MAINTENANT),
      ),
    );
    expect(refus.message).toContain("au moins une ligne");
  });

  it("lot S5 : un point vide s'envoie, ses chiffres se figent quand même", async () => {
    const p = await pyramide();
    attendreReussite(
      await points.envoyerMonPoint({ semaine: S45, reussites: "", blocages: "", priorites: "" }, contexteDUn(p.alternant), MAINTENANT),
    );
    const relu = attendreReussite(await points.lirePointHebdo({ semaine: S45 }, contexteDUn(p.alternant), MAINTENANT));
    expect(relu.chiffresFiges).toBe(true);
  });

  it("lot S5 : envoyé en un clic, le point garde son brouillon et quitte le rappel", async () => {
    const p = await pyramide();
    // Avant l'échéance (lundi suivant au soir) : après, il serait déjà parti seul.
    const MAINTENANT = new Date(2026, 10, 9, 10);
    const avant = await points.lireRappelsPointHebdo(contexteDUn(p.alternant), MAINTENANT);
    expect(avant?.envoiEnUnClic).toBe(true);
    expect(avant?.mesPoints.some((m) => m.semaine === S45)).toBe(true);

    attendreReussite(
      await points.enregistrerMonPoint({ semaine: S45, reussites: "Deux RT.", blocages: "", priorites: "" }, contexteDUn(p.alternant), MAINTENANT),
    );
    attendreReussite(await points.envoyerMonPointTelQuel({ semaine: S45 }, contexteDUn(p.alternant), MAINTENANT));
    const point = await db.pointHebdo.findFirstOrThrow({ where: { utilisateurId: p.alternant.id, semaine: S45 } });
    expect(point.statut).toBe("REMPLI");
    expect(point.reussites).toBe("Deux RT.");

    const apres = await points.lireRappelsPointHebdo(contexteDUn(p.alternant), MAINTENANT);
    expect(apres?.mesPoints.some((m) => m.semaine === S45) ?? false).toBe(false);
  });

  it("lot S5 bis : échu, le point part tout seul — chiffres figés, « non relu », une seule fois", async () => {
    const p = await pyramide();
    // MAINTENANT est après l'échéance de S45 : une simple LECTURE l'envoie.
    const etats = await points.lireEtatsDesPoints(contexteDUn(p.manager), [p.alternant.id], S45, MAINTENANT);
    expect(etats[p.alternant.id]).toBe("REMPLI");
    const point = await db.pointHebdo.findFirstOrThrow({ where: { utilisateurId: p.alternant.id, semaine: S45 } });
    expect([point.statut, point.envoiAutomatique]).toEqual(["REMPLI", true]);
    expect(point.chiffresArretesLe).not.toBeNull();
    const creation = await db.journalModification.findFirstOrThrow({
      where: { objet: "POINT_HEBDO", objetId: point.id, action: "CREATION" },
    });
    expect([creation.auteurId, creation.origine]).toEqual([null, "SYSTEME"]);

    // Une seconde lecture ne renvoie rien.
    await points.lireRappelsPointHebdo(contexteDUn(p.manager), MAINTENANT);
    expect(await db.pointHebdo.count({ where: { utilisateurId: p.alternant.id, semaine: S45 } })).toBe(1);

    // Le n+1 le voit « non relu » ; la personne le complète, il devient relu.
    const rappel = await points.lireRappelsPointHebdo(contexteDUn(p.manager), MAINTENANT);
    expect(rappel?.aValider.find((a) => a.personneId === p.alternant.id && a.semaine === S45)?.envoiAutomatique).toBe(true);
    attendreReussite(await points.enregistrerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    const relu = await db.pointHebdo.findUniqueOrThrow({ where: { id: point.id } });
    expect([relu.statut, relu.envoiAutomatique]).toEqual(["REMPLI", false]);
  });

  it("règle éteinte : pas d'envoi en un clic", async () => {
    const p = await pyramide();
    await enProduction(async () => {
      const refus = attendreEchec(await points.envoyerMonPointTelQuel({ semaine: S45 }, contexteDUn(p.alternant), MAINTENANT));
      expect(refus.code).toBe("INTROUVABLE");
    });
  });
});

describe("validation, verrou et réouverture", () => {
  it("validé, le point est verrouillé ; on le rouvre avec un motif inscrit au journal", async () => {
    const p = await pyramide();
    const point = attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    attendreReussite(
      await points.validerPoint({ personneId: p.alternant.id, semaine: S45, commentaire: "Bravo." }, contexteDUn(p.manager), MAINTENANT),
    );

    const refus = attendreEchec(await points.enregistrerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    expect(refus.code).toBe("ETAT");


    attendreReussite(
      await points.rouvrirPoint(
        { personneId: p.alternant.id, semaine: S45, motif: "Chiffre de RT à préciser." },
        contexteDUn(p.manager),
        MAINTENANT,
      ),
    );
    const relu = await db.pointHebdo.findUniqueOrThrow({ where: { id: point.id } });
    expect(relu.statut).toBe("REMPLI");
    expect(relu.valideLe).toBeNull();
    const trace = await db.journalModification.findFirst({
      where: { objet: "POINT_HEBDO", objetId: point.id, champ: "motifReouverture" },
    });
    expect(trace?.nouvelleValeur).toBe("Chiffre de RT à préciser.");

    // Rouvert, il se corrige.
    attendreReussite(await points.enregistrerMonPoint({ ...textes(), blocages: "Un RT en suspens." }, contexteDUn(p.alternant), MAINTENANT));
  });

  it("plus haut dans la ligne, on valide à la place du n+1, et le point le dit", async () => {
    const p = await pyramide();
    const point = attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    attendreReussite(await points.validerPoint({ personneId: p.alternant.id, semaine: S45 }, contexteDUn(p.directeur), MAINTENANT));
    const relu = await db.pointHebdo.findUniqueOrThrow({ where: { id: point.id } });
    expect(relu.valideParId).toBe(p.directeur.id);
    expect(relu.valideALaPlaceDeId).toBe(p.manager.id);
  });

  it("un pair, une autre branche ou soi-même ne valident jamais", async () => {
    const p = await pyramide();
    attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.manager), MAINTENANT));
    for (const autre of [p.pair, p.collegue, p.autreDirecteur, p.manager]) {
      const refus = attendreEchec(
        await points.validerPoint({ personneId: p.manager.id, semaine: S45 }, contexteDUn(autre), MAINTENANT),
      );
      expect(refus.code).toBe("DROIT");
    }
    attendreReussite(await points.validerPoint({ personneId: p.manager.id, semaine: S45 }, contexteDUn(p.directeur), MAINTENANT));
  });

  it("un n+1 désactivé : le suivant dans la ligne devient le validateur normal", async () => {
    const p = await pyramide();
    const point = attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    await db.utilisateur.update({ where: { id: p.manager.id }, data: { actif: false } });
    attendreReussite(await points.validerPoint({ personneId: p.alternant.id, semaine: S45 }, contexteDUn(p.directeur), MAINTENANT));
    const relu = await db.pointHebdo.findUniqueOrThrow({ where: { id: point.id } });
    expect(relu.valideALaPlaceDeId).toBeNull();
  });

  it("le validateur attendu voit le point à valider dans Ma journée", async () => {
    const p = await pyramide();
    attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    const rappel = await enProduction(() => points.lireRappelsPointHebdo(contexteDUn(p.manager), MAINTENANT));
    expect(rappel?.aValider.map((ligne) => ligne.personneId)).toEqual([p.alternant.id]);
    // Le directeur peut valider, mais ce n'est pas à lui qu'on le rappelle.
    const rappelDirecteur = await enProduction(() => points.lireRappelsPointHebdo(contexteDUn(p.directeur), MAINTENANT));
    expect(rappelDirecteur?.aValider ?? []).toEqual([]);
  });
});

describe("semaine non concernée", () => {
  it("posée par la ligne, motif facultatif, elle ne compte jamais en retard", async () => {
    const p = await pyramide();
    const refusPersonne = attendreEchec(
      await points.declarerNonConcerne({ personneId: p.alternant.id, semaine: S44, motif: "CONGES" }, contexteDUn(p.alternant)),
    );
    expect(refusPersonne.code).toBe("DROIT");

    attendreReussite(
      await points.declarerNonConcerne(
        { personneId: p.alternant.id, semaine: S44, motif: "CONGES", precision: "Toussaint" },
        contexteDUn(p.manager),
      ),
    );
    const etats = await points.lireEtatsDesPoints(contexteDUn(p.manager), [p.alternant.id], S44, MAINTENANT);
    expect(etats[p.alternant.id]).toBe("NON_CONCERNE");

    // La personne ne peut plus rien y écrire.
    const refus = attendreEchec(await points.enregistrerMonPoint(textes(S44), contexteDUn(p.alternant), MAINTENANT));
    expect(refus.code).toBe("ETAT");

    attendreReussite(await points.annulerNonConcerne({ personneId: p.alternant.id, semaine: S44 }, contexteDUn(p.manager)));
    const apres = await enProduction(() => points.lireEtatsDesPoints(contexteDUn(p.manager), [p.alternant.id], S44, MAINTENANT));
    expect(apres[p.alternant.id]).toBe("EN_RETARD");
  });
});

describe("arrivées et départs (règle 31)", () => {
  it("aucun point à remplir ni en retard pour une semaine qui se termine avant l'arrivée", async () => {
    const p = await pyramide();
    const nouvelle = await creerUtilisateur("ALTERNANT", { responsableId: p.manager.id, prenom: "Nina" });
    await db.utilisateur.update({ where: { id: nouvelle.id }, data: { creeLe: new Date(2026, 10, 9, 10) } });

    const etats = await points.lireEtatsDesPoints(contexteDUn(p.manager), [nouvelle.id], S45, MAINTENANT);
    expect(etats[nouvelle.id]).toBe("HORS_PERIODE");
    const rappel = await points.lireRappelsPointHebdo(contexteDUn(nouvelle), MAINTENANT);
    expect(rappel?.mesPoints ?? []).toEqual([]);
    const equipe = attendreReussite(await points.lirePointHebdo({ semaine: S45 }, contexteDUn(p.manager), MAINTENANT)).equipe;
    expect(equipe.map((ligne) => ligne.id)).not.toContain(nouvelle.id);
    const refus = attendreEchec(await points.enregistrerMonPoint(textes(), contexteDUn(nouvelle), MAINTENANT));
    expect(refus.code).toBe("ETAT");
  });

  it("aucun point à remplir ni en retard pour une semaine qui commence après la désactivation", async () => {
    const p = await pyramide();
    // Désactivé le vendredi 30 octobre — la trace est au journal, comme le
    // ferait `modifierUtilisateur` ou un départ organisé.
    await db.utilisateur.update({ where: { id: p.alternant.id }, data: { actif: false } });
    await db.journalModification.create({
      data: {
        evenementId: "depart-test",
        objet: "UTILISATEUR",
        objetId: p.alternant.id,
        action: "MODIFICATION",
        champ: "actif",
        ancienneValeur: "true",
        nouvelleValeur: "false",
        auteurId: p.manager.id,
        creeLe: new Date(2026, 9, 30, 17),
      },
    });

    // Règle éteinte : allumée, toute lecture enverrait les points échus.
    const etats = await enProduction(() => points.lireEtatsDesPoints(contexteDUn(p.manager), [p.alternant.id], S45, MAINTENANT));
    expect(etats[p.alternant.id]).toBe("HORS_PERIODE");
    // La semaine du départ, elle, reste due.
    const semaineDuDepart = await enProduction(() =>
      points.lireEtatsDesPoints(contexteDUn(p.manager), [p.alternant.id], S44, MAINTENANT),
    );
    expect(semaineDuDepart[p.alternant.id]).toBe("EN_RETARD");
    const rappel = await enProduction(() => points.lireRappelsPointHebdo(contexteDUn(p.manager), MAINTENANT));
    // Le manager a lui-même ses points en retard, mais le retard de l'équipe
    // ne compte que la semaine du départ (S44) : S45 n'est pas due.
    const compteAvant = rappel?.enRetard ?? 0;
    await db.journalModification.updateMany({ where: { evenementId: "depart-test" }, data: { creeLe: new Date(2026, 8, 1) } });
    const rappelPlusTot = await enProduction(() => points.lireRappelsPointHebdo(contexteDUn(p.manager), MAINTENANT));
    expect(rappelPlusTot?.enRetard ?? 0).toBeLessThan(compteAvant);
  });
});

describe("le journal et les faits marquants", () => {
  it("l'envoi est journalisé, et un R+ de la semaine devient un fait marquant avec son lien", async () => {
    const p = await pyramide();
    const compte = await creerCompte("Nova Retail");
    const besoin = await db.besoin.create({
      data: { titre: "Architecte Cloud", compteId: compte.id, entite: "mistral", statut: "R_PLUS", proprietaireId: p.alternant.id },
    });
    const candidat = await creerCandidatEnBase({ prenom: "Inès", nom: "Morel", proprietaireId: p.alternant.id });
    await db.positionnement.create({
      data: {
        besoinId: besoin.id,
        candidatId: candidat.id,
        proprietaireId: p.alternant.id,
        etape: "R_PLUS",
        rtLe: new Date(2026, 9, 28),
        rPlusLe: new Date(2026, 10, 4, 15),
      },
    });

    const point = attendreReussite(await points.envoyerMonPoint(textes(), contexteDUn(p.alternant), MAINTENANT));
    const vue = attendreReussite(
      await points.lirePointHebdo({ personneId: p.alternant.id, semaine: S45 }, contexteDUn(p.manager), MAINTENANT),
    );
    const rPlus = vue.faits.find((fait) => fait.type === "R_PLUS");
    expect(rPlus?.lien).toBe(`/besoins/${besoin.id}`);
    expect(rPlus?.texte).toContain("Nova Retail retient Inès Morel");
    expect(await db.pointHebdoFait.count({ where: { pointId: point.id, type: "R_PLUS" } })).toBe(1);
    expect(await db.journalModification.count({ where: { objet: "POINT_HEBDO", objetId: point.id } })).toBeGreaterThan(0);
  });

  it("en « voir comme », rien ne s'écrit", async () => {
    const p = await pyramide();
    const refus = attendreEchec(
      await points.enregistrerMonPoint(
        textes(),
        contexteDUn(p.alternant, { observateur: { utilisateurId: p.founder.id, nom: "Fanny", consultationId: "x" } as never }),
        MAINTENANT,
      ),
    );
    expect(refus.code).toBe("DROIT");
  });
});
