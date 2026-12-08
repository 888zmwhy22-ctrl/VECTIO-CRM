/**
 * Lot G : les animations — dépôt réservé, une seule active par événement,
 * contenu contrôlé, média lisible par qui est connecté, interrupteur.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { TAILLE_MAX_ANIMATION, verifierMediaAnimation } from "@/lib/animations";
import {
  deposerAnimation,
  lireAnimationsActives,
  lireMediaAnimation,
  listerAnimations,
  retirerAnimation,
} from "@/lib/services/animations";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, enProduction } from "../outils";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const GIF = new Uint8Array([...new TextEncoder().encode("GIF89a"), 0, 0, 0, 0]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypisom"), 0, 0]);

const fichier = (nom: string, contenu: Uint8Array) => ({ nom, tailleOctets: contenu.length, contenu });

async function fondateur() {
  const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
  return contexteDUn({ id: utilisateur.id, code: "COSMIC_FOUNDER" });
}

describe("le contrôle d'un média, pur", () => {
  it("accepte PNG, GIF et MP4 par leur signature, et dit ce qui bouge", () => {
    const png = verifierMediaAnimation(fichier("logo.png", PNG));
    const gif = verifierMediaAnimation(fichier("bravo.gif", GIF));
    const mp4 = verifierMediaAnimation(fichier("fete.mp4", MP4));
    expect(png).toMatchObject({ ok: true, media: { typeMime: "image/png" } });
    expect(gif).toMatchObject({ ok: true, media: { typeMime: "image/gif" } });
    expect(mp4).toMatchObject({ ok: true, media: { typeMime: "video/mp4" } });
  });

  it("refuse un fichier trop lourd, un format inconnu et une extension menteuse", () => {
    expect(verifierMediaAnimation({ nom: "x.png", tailleOctets: TAILLE_MAX_ANIMATION + 1, contenu: PNG })).toMatchObject({
      ok: false,
      message: expect.stringContaining("5 Mo"),
    });
    expect(verifierMediaAnimation(fichier("x.svg", PNG))).toMatchObject({ ok: false, message: expect.stringContaining("Format") });
    expect(verifierMediaAnimation(fichier("x.gif", PNG))).toMatchObject({ ok: false, message: expect.stringContaining("vrai") });
    const programme = new Uint8Array([0x4d, 0x5a, 0x90, 0, 0, 0, 0, 0]);
    expect(verifierMediaAnimation(fichier("x.png", programme)).ok).toBe(false);
  });
});

describe("le dépôt d'une animation", () => {
  it("est réservé à qui gère les animations", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn({ id: bm.id, code: "MANAGER" });
    attendreEchec(await deposerAnimation({ evenement: "R_PLUS", titre: "Essai" }, fichier("a.png", PNG), contexte));
    attendreEchec(await listerAnimations(contexte));
    expect(await db.animation.count()).toBe(0);
  });

  it("lot I : une seule par événement — une seconde est refusée tant que la première n'est pas supprimée", async () => {
    const contexte = await fondateur();
    const premiere = attendreReussite(await deposerAnimation({ evenement: "RH_PLUS", titre: "Billet" }, fichier("a.png", PNG), contexte));
    const refus = attendreEchec(await deposerAnimation({ evenement: "RH_PLUS", titre: "Autre" }, fichier("b.gif", GIF), contexte));
    expect(refus.message).toContain("supprimez-la d'abord");
    attendreReussite(await deposerAnimation({ evenement: "R_PLUS", titre: "Podium" }, fichier("c.mp4", MP4), contexte));
    expect(await db.animation.count()).toBe(2);
    expect((await lireAnimationsActives()).RH_PLUS).toEqual({ id: premiere.id, typeMime: "image/png" });

    // Supprimer : l'événement ne montre plus rien, et la place se libère.
    attendreReussite(await retirerAnimation(premiere.id, contexte));
    expect((await lireAnimationsActives()).RH_PLUS).toBeUndefined();
    const seconde = attendreReussite(await deposerAnimation({ evenement: "RH_PLUS", titre: "Autre" }, fichier("b.gif", GIF), contexte));
    const actives = await lireAnimationsActives();
    expect(actives.RH_PLUS).toEqual({ id: seconde.id, typeMime: "image/gif" });
    expect(actives.R_PLUS?.typeMime).toBe("video/mp4");
    expect(actives.OUVERTURE_COMPTE).toBeUndefined();
    expect((await db.animation.findUniqueOrThrow({ where: { id: seconde.id } })).titre).toBe("Autre");

    const journal = await db.journalModification.findMany({ where: { objet: "ANIMATION", objetId: premiere.id } });
    expect(journal.some((ligne) => ligne.champ === "retireLe")).toBe(true);
  });

  it("lot I : les nouveaux événements (RT, RH+) s'acceptent ; un titre est exigé", async () => {
    const contexte = await fondateur();
    for (const evenement of ["RT", "RH_PLUS"]) {
      attendreReussite(await deposerAnimation({ evenement, titre: evenement }, fichier("a.png", PNG), contexte));
    }
    attendreEchec(await deposerAnimation({ evenement: "OUVERTURE_COMPTE", titre: "  " }, fichier("a.png", PNG), contexte));
    expect(await db.animation.count()).toBe(2);
  });

  it("08/12/2026 : le D+ et le palier ne se célèbrent plus — on n'y dépose plus rien", async () => {
    const contexte = await fondateur();
    for (const evenement of ["D_PLUS", "PALIER_CONSULTANTS"]) {
      const refus = attendreEchec(await deposerAnimation({ evenement, titre: "Essai" }, fichier("a.png", PNG), contexte));
      expect(refus.message).toContain("ne se célèbre plus");
    }
    expect(await db.animation.count()).toBe(0);
    // Dans l'autre sens : un événement célébré passe, avec le même fichier.
    attendreReussite(await deposerAnimation({ evenement: "OUVERTURE_COMPTE", titre: "Essai" }, fichier("a.png", PNG), contexte));
  });

  it("refuse un événement inconnu et un fichier invalide, sans rien écrire", async () => {
    const contexte = await fondateur();
    attendreEchec(await deposerAnimation({ evenement: "INCONNU", titre: "Essai" }, fichier("a.png", PNG), contexte));
    attendreEchec(await deposerAnimation({ evenement: "R_PLUS", titre: "Essai" }, fichier("a.gif", PNG), contexte));
    expect(await db.animation.count()).toBe(0);
  });

  it("retirer rend l'événement à son affichage ordinaire", async () => {
    const contexte = await fondateur();
    const { id } = attendreReussite(await deposerAnimation({ evenement: "OUVERTURE_COMPTE", titre: "Essai" }, fichier("a.png", PNG), contexte));
    attendreReussite(await retirerAnimation(id, contexte));
    expect((await lireAnimationsActives()).OUVERTURE_COMPTE).toBeUndefined();
    expect(await db.animation.count()).toBe(1);
  });
});

describe("la lecture d'un média", () => {
  it("active : toute personne connectée ; retirée : seulement qui gère", async () => {
    const contexte = await fondateur();
    const bm = await creerUtilisateur("MANAGER");
    const contexteBm = contexteDUn({ id: bm.id, code: "MANAGER" });
    const { id } = attendreReussite(await deposerAnimation({ evenement: "R_PLUS", titre: "Essai" }, fichier("a.png", PNG), contexte));

    const lu = attendreReussite(await lireMediaAnimation(id, contexteBm));
    expect(lu.typeMime).toBe("image/png");
    expect(Array.from(lu.contenu)).toEqual(Array.from(PNG));

    attendreReussite(await retirerAnimation(id, contexte));
    attendreEchec(await lireMediaAnimation(id, contexteBm));
    attendreReussite(await lireMediaAnimation(id, contexte));
  });

  it("interrupteur éteint : rien ne se dépose, rien ne se montre", async () => {
    const contexte = await fondateur();
    const { id } = attendreReussite(await deposerAnimation({ evenement: "R_PLUS", titre: "Essai" }, fichier("a.png", PNG), contexte));
    await enProduction(async () => {
      expect(await lireAnimationsActives()).toEqual({});
      attendreEchec(await lireMediaAnimation(id, contexte));
      attendreEchec(await deposerAnimation({ evenement: "RT", titre: "Essai" }, fichier("a.png", PNG), contexte));
    });
  });
});
