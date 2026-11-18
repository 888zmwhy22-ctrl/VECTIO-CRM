/**
 * « Signaler un problème » et « Nouveautés » — lot 3b.
 *
 * Ce que ces tests tiennent :
 *   - la page, la personne et la version sont posées par le serveur, et le
 *     chemin perd sa chaîne de requête quoi qu'on envoie ;
 *   - tout le monde signale, personne en « voir comme » ;
 *   - seule `CONSULTER_SIGNALEMENTS` lit et traite, au journal ;
 *   - la bannière ne montre que la version EN LIGNE, une fois par personne ;
 *   - seule `PUBLIER_NOUVEAUTES` écrit les lignes, au journal ;
 *   - l'anonymisation d'un partant vide son message.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { reinitialiserCadences } from "@/lib/limitation";
import {
  listerSignalements,
  marquerSignalementTraite,
  PLAFOND_SIGNALEMENTS,
  signalerProbleme,
} from "@/lib/services/signalements";
import {
  fermerNouveautes,
  lireNouveautesAAfficher,
  listerNouveautes,
  publierNouveautes,
} from "@/lib/services/nouveautes";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

beforeEach(() => reinitialiserCadences());

const OBSERVATEUR = {
  traceId: "trace",
  utilisateurId: "quelquun",
  prenom: "Louis",
  nom: "Martin",
  depuisLe: new Date(),
};

describe("signaler un problème", () => {
  it("un alternant, presque sans droit, signale ; le serveur pose la page sans requête, l'auteur et la version", async () => {
    const alternant = await creerUtilisateur("ALTERNANT");
    const { id } = attendreReussite(
      await signalerProbleme(
        { message: "Le bouton Enregistrer ne répond pas", chemin: "/candidats?q=jean.dupont@exemple.test#haut" },
        contexteDUn(alternant),
        { version: "0.1.0+abc1234" },
      ),
    );

    const ligne = await db.signalement.findUniqueOrThrow({ where: { id } });
    expect(ligne).toMatchObject({
      chemin: "/candidats",
      auteurId: alternant.id,
      version: "0.1.0+abc1234",
      traiteLe: null,
    });
    expect(await db.journalModification.count({ where: { objet: "SIGNALEMENT", objetId: id } })).toBe(1);
  });

  it("refuse un message vide et le mode « voir comme »", async () => {
    const alternant = await creerUtilisateur("ALTERNANT");
    attendreEchec(await signalerProbleme({ message: " ", chemin: "/" }, contexteDUn(alternant)));
    const refus = attendreEchec(
      await signalerProbleme(
        { message: "Un vrai message", chemin: "/" },
        contexteDUn(alternant, { observateur: OBSERVATEUR }),
      ),
    );
    expect(refus.message).toContain("voir comme");
  });

  it("plafonne les envois d'une même personne", async () => {
    const alternant = await creerUtilisateur("ALTERNANT");
    for (let i = 0; i < PLAFOND_SIGNALEMENTS; i += 1) {
      attendreReussite(await signalerProbleme({ message: `Problème ${i}`, chemin: "/" }, contexteDUn(alternant)));
    }
    expect(
      attendreEchec(await signalerProbleme({ message: "Un de trop", chemin: "/" }, contexteDUn(alternant))).code,
    ).toBe("CADENCE");
  });

  it("seule CONSULTER_SIGNALEMENTS lit et traite, et le traitement est journalisé", async () => {
    const alternant = await creerUtilisateur("ALTERNANT");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { id } = attendreReussite(
      await signalerProbleme({ message: "Lenteur sur le tableau de bord", chemin: "/" }, contexteDUn(alternant)),
    );

    expect(attendreEchec(await listerSignalements(contexteDUn(alternant))).code).toBe("DROIT");
    expect(attendreEchec(await marquerSignalementTraite(id, contexteDUn(alternant))).code).toBe("DROIT");

    const aTraiter = attendreReussite(await listerSignalements(contexteDUn(fondateur), { aTraiter: true }));
    expect(aTraiter.map((ligne) => ligne.id)).toContain(id);

    attendreReussite(await marquerSignalementTraite(id, contexteDUn(fondateur)));
    expect(attendreEchec(await marquerSignalementTraite(id, contexteDUn(fondateur))).code).toBe("ETAT");

    const ligne = await db.signalement.findUniqueOrThrow({ where: { id } });
    expect(ligne.traiteParId).toBe(fondateur.id);
    expect(
      await db.journalModification.count({ where: { objet: "SIGNALEMENT", objetId: id, champ: "traiteParId" } }),
    ).toBe(1);
  });
});

describe("les nouveautés d'une version", () => {
  it("ne se montrent que pour la version EN LIGNE, une fois par personne", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const alternant = await creerUtilisateur("ALTERNANT");
    const version = `0.1.0+t${Date.now()}`;

    attendreReussite(
      await publierNouveautes(
        { version, ligne1: "", ligne2: "Le bouton « Signaler un problème »", ligne3: "La version en bas du menu" },
        contexteDUn(fondateur),
      ),
    );

    // Les lignes vides sont tassées : la première ligne lue n'est jamais vide.
    expect(await lireNouveautesAAfficher(contexteDUn(alternant), version)).toEqual({
      version,
      lignes: ["Le bouton « Signaler un problème »", "La version en bas du menu"],
    });
    expect(await lireNouveautesAAfficher(contexteDUn(alternant), `${version}-autre`)).toBeNull();

    // En « voir comme », on ne ferme pas la bannière de la personne observée.
    attendreEchec(await fermerNouveautes(version, contexteDUn(alternant, { observateur: OBSERVATEUR })));
    attendreReussite(await fermerNouveautes(version, contexteDUn(alternant)));
    expect(await lireNouveautesAAfficher(contexteDUn(alternant), version)).toBeNull();
    // L'autre personne la voit toujours.
    expect(await lireNouveautesAAfficher(contexteDUn(fondateur), version)).not.toBeNull();
  });

  it("seule PUBLIER_NOUVEAUTES écrit, au journal ; une annonce vide est refusée", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await creerUtilisateur("MANAGER");
    const version = `0.1.0+j${Date.now()}`;

    expect(
      attendreEchec(await publierNouveautes({ version, ligne1: "Essai" }, contexteDUn(manager))).code,
    ).toBe("DROIT");
    expect(attendreEchec(await listerNouveautes(contexteDUn(manager))).code).toBe("DROIT");
    expect(
      attendreEchec(await publierNouveautes({ version, ligne1: "", ligne2: "" }, contexteDUn(fondateur))).code,
    ).toBe("VALIDATION");

    attendreReussite(await publierNouveautes({ version, ligne1: "Première" }, contexteDUn(fondateur)));
    attendreReussite(await publierNouveautes({ version, ligne1: "Première, corrigée" }, contexteDUn(fondateur)));

    const annonce = await db.nouveaute.findUniqueOrThrow({ where: { version } });
    expect(annonce.ligne1).toBe("Première, corrigée");
    const journal = await db.journalModification.findMany({ where: { objet: "NOUVEAUTE", objetId: annonce.id } });
    expect(journal.map((ligne) => ligne.action).sort()).toEqual(["CREATION", "MODIFICATION"]);
  });
});
