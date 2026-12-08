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
    attendreEchec(await deposerAnimation({ evenement: "R_PLUS" }, fichier("a.png", PNG), contexte));
    attendreEchec(await listerAnimations(contexte));
    expect(await db.animation.count()).toBe(0);
  });

  it("une seule active par événement : la précédente est retirée, au journal", async () => {
    const contexte = await fondateur();
    const premiere = attendreReussite(await deposerAnimation({ evenement: "D_PLUS" }, fichier("a.png", PNG), contexte));
    const seconde = attendreReussite(await deposerAnimation({ evenement: "D_PLUS" }, fichier("b.gif", GIF), contexte));
    attendreReussite(await deposerAnimation({ evenement: "R_PLUS" }, fichier("c.mp4", MP4), contexte));

    expect(await db.animation.count()).toBe(3);
    expect((await db.animation.findUniqueOrThrow({ where: { id: premiere.id } })).retireLe).not.toBeNull();
    const actives = await lireAnimationsActives();
    expect(actives.D_PLUS).toEqual({ id: seconde.id, typeMime: "image/gif" });
    expect(actives.R_PLUS?.typeMime).toBe("video/mp4");
    expect(actives.OUVERTURE_COMPTE).toBeUndefined();

    const journal = await db.journalModification.findMany({ where: { objet: "ANIMATION", objetId: premiere.id } });
    expect(journal.some((ligne) => ligne.champ === "retireLe")).toBe(true);
  });

  it("refuse un événement inconnu et un fichier invalide, sans rien écrire", async () => {
    const contexte = await fondateur();
    attendreEchec(await deposerAnimation({ evenement: "RT" }, fichier("a.png", PNG), contexte));
    attendreEchec(await deposerAnimation({ evenement: "R_PLUS" }, fichier("a.gif", PNG), contexte));
    expect(await db.animation.count()).toBe(0);
  });

  it("retirer rend l'événement à son affichage ordinaire", async () => {
    const contexte = await fondateur();
    const { id } = attendreReussite(await deposerAnimation({ evenement: "OUVERTURE_COMPTE" }, fichier("a.png", PNG), contexte));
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
    const { id } = attendreReussite(await deposerAnimation({ evenement: "R_PLUS" }, fichier("a.png", PNG), contexte));

    const lu = attendreReussite(await lireMediaAnimation(id, contexteBm));
    expect(lu.typeMime).toBe("image/png");
    expect(Array.from(lu.contenu)).toEqual(Array.from(PNG));

    attendreReussite(await retirerAnimation(id, contexte));
    attendreEchec(await lireMediaAnimation(id, contexteBm));
    attendreReussite(await lireMediaAnimation(id, contexte));
  });

  it("interrupteur éteint : rien ne se dépose, rien ne se montre", async () => {
    const contexte = await fondateur();
    const { id } = attendreReussite(await deposerAnimation({ evenement: "R_PLUS" }, fichier("a.png", PNG), contexte));
    await enProduction(async () => {
      expect(await lireAnimationsActives()).toEqual({});
      attendreEchec(await lireMediaAnimation(id, contexte));
      attendreEchec(await deposerAnimation({ evenement: "D_PLUS" }, fichier("a.png", PNG), contexte));
    });
  });
});
