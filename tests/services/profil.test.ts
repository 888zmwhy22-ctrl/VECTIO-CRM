/**
 * =============================================================================
 *  Mon profil et mes préférences
 * =============================================================================
 *  Deux réglages qui n'ouvrent aucun droit, et c'est précisément ce qui les
 *  rend faciles à mal écrire : il n'y a pas de permission pour rattraper une
 *  erreur. Ce qu'on vérifie ici tient donc en trois phrases.
 *
 *    1. ON NE RÈGLE QUE SON PROPRE ÉCRAN. Le service ne reçoit aucun
 *       identifiant : la fiche touchée est celle du contexte, toujours.
 *    2. VIDE EST UN ÉTAT, pas une saisie manquante : « aucune page d'accueil
 *       choisie » veut dire « suivre mon habilitation », et doit pouvoir être
 *       REVENU après coup — sinon le réglage serait à sens unique.
 *    3. LE MODE « VOIR COMME » N'ÉCRIT RIEN, ici comme ailleurs : enregistrer
 *       ses préférences en empruntant les yeux d'un collègue les écrirait sur
 *       SA fiche.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  enregistrerMesPreferences,
  lireMonProfil,
  memoriserOngletTableauDeBord,
} from "@/lib/services/utilisateurs";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerAgenceEnBase,
  creerUtilisateur,
} from "../outils";

describe("lireMonProfil", () => {
  it("rend sa fiche, avec ce qui décide de son périmètre", async () => {
    const agence = await creerAgenceEnBase({ nom: "Agence de Lyon" });
    const chef = await creerUtilisateur("DIRECTEUR", { prenom: "Claude" });
    const moi = await creerUtilisateur("MANAGER", {
      responsableId: chef.id,
      agenceId: agence.id,
    });

    const profil = attendreReussite(await lireMonProfil(contexteDUn(moi)));

    expect(profil.id).toBe(moi.id);
    // Le responsable et l'agence sont là parce qu'ils EXPLIQUENT ce que
    // l'écran montre et refuse (règle 17) : les afficher est tout l'intérêt.
    expect(profil.responsable?.prenom).toBe("Claude");
    expect(profil.agence?.nom).toBe("Agence de Lyon");
    expect(profil.habilitation.nom).toBeTruthy();
    expect(profil.preferences).toEqual({
      accueil: null,
      animationsReduites: false,
      ongletTableauDeBord: null,
      // Lot K : le son des célébrations est coupé par défaut (open space).
      sonAnimations: false,
      tailleTexte: "normale",
      theme: "clair",
    });
  });

  it("refuse quand personne n'est connecté", async () => {
    const echec = attendreEchec(
      await lireMonProfil(contexteDUn(await creerUtilisateur(), { utilisateurId: null })),
    );

    expect(echec.code).toBe("DROIT");
  });
});

describe("enregistrerMesPreferences", () => {
  it("écrit sur SA fiche, et sur aucune autre", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");

    attendreReussite(
      await enregistrerMesPreferences(
        // L'identifiant du collègue est envoyé exprès : aucune propriété du
        // formulaire ne doit pouvoir désigner une autre fiche.
        { accueil: "pipeline", animationsReduites: true, utilisateurId: collegue.id },
        contexteDUn(moi),
      ),
    );

    const fiches = await db.utilisateur.findMany({
      where: { id: { in: [moi.id, collegue.id] } },
      select: { id: true, accueilPrefere: true, animationsReduites: true },
    });

    expect(fiches.find((f) => f.id === moi.id)).toMatchObject({
      accueilPrefere: "pipeline",
      animationsReduites: true,
    });
    expect(fiches.find((f) => f.id === collegue.id)).toMatchObject({
      accueilPrefere: null,
      animationsReduites: false,
    });
  });

  it("revient à « selon mon habilitation » quand on efface le choix", async () => {
    const moi = await creerUtilisateur("MANAGER");

    attendreReussite(
      await enregistrerMesPreferences({ accueil: "pipeline" }, contexteDUn(moi)),
    );
    // La chaîne vide est ce qu'envoie la liste à choix quand on retient
    // l'option « aucun ». Elle doit EFFACER, pas être refusée.
    const apres = attendreReussite(
      await enregistrerMesPreferences({ accueil: "" }, contexteDUn(moi)),
    );

    expect(apres.preferences.accueil).toBeNull();
  });

  it("décocher la case la désactive vraiment", async () => {
    const moi = await creerUtilisateur("MANAGER");

    attendreReussite(
      await enregistrerMesPreferences({ animationsReduites: "on" }, contexteDUn(moi)),
    );
    // UN FORMULAIRE N'ENVOIE PAS une case décochée : le champ est ABSENT.
    // Sans valeur par défaut, décocher n'aurait jamais rien désactivé.
    const apres = attendreReussite(await enregistrerMesPreferences({}, contexteDUn(moi)));

    expect(apres.preferences.animationsReduites).toBe(false);
  });

  it("refuse une page d'accueil que le catalogue ne connaît pas", async () => {
    const moi = await creerUtilisateur("MANAGER");

    const echec = attendreEchec(
      await enregistrerMesPreferences({ accueil: "ailleurs" }, contexteDUn(moi)),
    );

    expect(echec.code).toBe("VALIDATION");
  });

  it("n'écrit rien en mode « voir comme »", async () => {
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("MANAGER");

    const echec = attendreEchec(
      await enregistrerMesPreferences(
        { accueil: "pipeline" },
        contexteDUn(vu, {
          observateur: {
            
            utilisateurId: observateur.id,
            prenom: observateur.prenom,
            nom: observateur.nom,
            depuisLe: new Date(),
          },
        }),
      ),
    );

    expect(echec.code).toBe("DROIT");
    const fiche = await db.utilisateur.findUniqueOrThrow({
      where: { id: vu.id },
      select: { accueilPrefere: true },
    });
    expect(fiche.accueilPrefere).toBeNull();
  });
});

describe("lot 11a — le thème", () => {
  it("vaut « clair » par défaut, s'enregistre, et revient à « clair » quand le champ est absent", async () => {
    const moi = await creerUtilisateur("MANAGER");
    expect(attendreReussite(await lireMonProfil(contexteDUn(moi))).preferences.theme).toBe("clair");

    const sombre = attendreReussite(await enregistrerMesPreferences({ theme: "sombre" }, contexteDUn(moi)));
    expect(sombre.preferences.theme).toBe("sombre");
    const systeme = attendreReussite(await enregistrerMesPreferences({ theme: "systeme" }, contexteDUn(moi)));
    expect(systeme.preferences.theme).toBe("systeme");

    const parDefaut = attendreReussite(await enregistrerMesPreferences({}, contexteDUn(moi)));
    expect(parDefaut.preferences.theme).toBe("clair");
  });

  it("refuse un thème que le catalogue ne connaît pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    attendreEchec(await enregistrerMesPreferences({ theme: "rose" }, contexteDUn(moi)));
  });
});

describe("lot 10h — taille du texte et dernier onglet du tableau de bord", () => {
  it("la taille du texte s'enregistre, et revient à « normale » quand le champ est absent", async () => {
    const moi = await creerUtilisateur("MANAGER");

    const grande = attendreReussite(await enregistrerMesPreferences({ tailleTexte: "grande" }, contexteDUn(moi)));
    expect(grande.preferences.tailleTexte).toBe("grande");

    const normale = attendreReussite(await enregistrerMesPreferences({}, contexteDUn(moi)));
    expect(normale.preferences.tailleTexte).toBe("normale");
  });

  it("refuse une taille que le catalogue ne connaît pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    attendreEchec(await enregistrerMesPreferences({ tailleTexte: "enorme" }, contexteDUn(moi)));
  });

  it("retient le dernier onglet ouvert, y compris la toute première fois", async () => {
    const moi = await creerUtilisateur("MANAGER");
    // Colonne vide au départ : un `NOT` en SQL l'aurait écartée, et la
    // première mémorisation n'aurait jamais eu lieu.
    attendreReussite(await memoriserOngletTableauDeBord("finance", contexteDUn(moi)));
    expect(attendreReussite(await lireMonProfil(contexteDUn(moi))).preferences.ongletTableauDeBord).toBe("finance");

    attendreReussite(await memoriserOngletTableauDeBord("activite", contexteDUn(moi)));
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: moi.id }, select: { ongletTableauDeBord: true } });
    expect(fiche.ongletTableauDeBord).toBe("activite");
  });

  it("refuse un onglet inconnu", async () => {
    const moi = await creerUtilisateur("MANAGER");
    attendreEchec(await memoriserOngletTableauDeBord("direction", contexteDUn(moi)));
  });

  it("ne retient rien en mode « voir comme »", async () => {
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const vu = await creerUtilisateur("MANAGER");
    const echec = attendreEchec(
      await memoriserOngletTableauDeBord(
        "finance",
        contexteDUn(vu, {
          observateur: {
            
            utilisateurId: observateur.id,
            prenom: observateur.prenom,
            nom: observateur.nom,
            depuisLe: new Date(),
          },
        }),
      ),
    );
    expect(echec.code).toBe("DROIT");
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: vu.id }, select: { ongletTableauDeBord: true } });
    expect(fiche.ongletTableauDeBord).toBeNull();
  });
});
