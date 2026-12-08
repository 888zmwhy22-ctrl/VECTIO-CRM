/**
 * Lot G : les animations — dépôt réservé, une seule active par événement,
 * contenu contrôlé, média lisible par qui est connecté, interrupteur.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { palierNouveau, TAILLE_MAX_ANIMATION, verifierMediaAnimation } from "@/lib/animations";
import {
  deposerAnimation,
  lireAnimationsActives,
  lireMediaAnimation,
  listerAnimations,
  retirerAnimation,
} from "@/lib/services/animations";
import { attendreEchec, attendreReussite, contexteDUn, creerBesoinEnBase, creerCandidatEnBase, creerCompte, creerMissionEnBase, creerUtilisateur, enProduction } from "../outils";
import { palierAtteintAuDPlus } from "@/lib/services/animations";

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
    const premiere = attendreReussite(await deposerAnimation({ evenement: "D_PLUS", titre: "Billet" }, fichier("a.png", PNG), contexte));
    const refus = attendreEchec(await deposerAnimation({ evenement: "D_PLUS", titre: "Autre" }, fichier("b.gif", GIF), contexte));
    expect(refus.message).toContain("supprimez-la d'abord");
    attendreReussite(await deposerAnimation({ evenement: "R_PLUS", titre: "Podium" }, fichier("c.mp4", MP4), contexte));
    expect(await db.animation.count()).toBe(2);
    expect((await lireAnimationsActives()).D_PLUS).toEqual({ id: premiere.id, typeMime: "image/png" });

    // Supprimer : l'événement ne montre plus rien, et la place se libère.
    attendreReussite(await retirerAnimation(premiere.id, contexte));
    expect((await lireAnimationsActives()).D_PLUS).toBeUndefined();
    const seconde = attendreReussite(await deposerAnimation({ evenement: "D_PLUS", titre: "Autre" }, fichier("b.gif", GIF), contexte));
    const actives = await lireAnimationsActives();
    expect(actives.D_PLUS).toEqual({ id: seconde.id, typeMime: "image/gif" });
    expect(actives.R_PLUS?.typeMime).toBe("video/mp4");
    expect(actives.OUVERTURE_COMPTE).toBeUndefined();
    expect((await db.animation.findUniqueOrThrow({ where: { id: seconde.id } })).titre).toBe("Autre");

    const journal = await db.journalModification.findMany({ where: { objet: "ANIMATION", objetId: premiere.id } });
    expect(journal.some((ligne) => ligne.champ === "retireLe")).toBe(true);
  });

  it("lot I : les nouveaux événements (RT, RH+, palier) s'acceptent ; un titre est exigé", async () => {
    const contexte = await fondateur();
    for (const evenement of ["RT", "RH_PLUS", "PALIER_CONSULTANTS"]) {
      attendreReussite(await deposerAnimation({ evenement, titre: evenement }, fichier("a.png", PNG), contexte));
    }
    attendreEchec(await deposerAnimation({ evenement: "OUVERTURE_COMPTE", titre: "  " }, fichier("a.png", PNG), contexte));
    expect(await db.animation.count()).toBe(3);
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
      attendreEchec(await deposerAnimation({ evenement: "D_PLUS", titre: "Essai" }, fichier("a.png", PNG), contexte));
    });
  });
});

describe("lot I : le palier de consultants célébré au D+", () => {
  it("un palier nouveau, jamais un palier déjà atteint", () => {
    const j = (seuil: number, jour: string) => ({ seuil, jour });
    expect(palierNouveau([j(5, "2026-11-06")], [], "2026-11-06")).toBe(5);
    expect(palierNouveau([j(5, "2026-11-06"), j(10, "2026-12-01")], [j(5, "2026-11-06")], "2026-12-01")).toBe(10);
    expect(palierNouveau([j(5, "2026-11-06")], [j(5, "2026-11-06")], "2026-11-06")).toBeNull();
    // Sans cette mission, le palier n'arrivait que plus tard : c'est elle qui l'a fait.
    expect(palierNouveau([j(5, "2026-11-06")], [j(5, "2026-11-07")], "2026-11-06")).toBe(5);
    // Démarrée bien avant le jour du palier : ce n'est pas elle.
    expect(palierNouveau([j(5, "2026-11-06")], [j(5, "2026-11-07")], "2026-11-02")).toBeNull();
    expect(palierNouveau([], [], "2026-11-06")).toBeNull();
  });

  it("le cinquième consultant en mission de l'équipe fait le palier ; le sixième, non", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Palier ${Math.random().toString(36).slice(2, 7)}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const missions = [];
    for (let i = 0; i < 6; i += 1) {
      const candidat = await creerCandidatEnBase({ nom: `Palier${i}` });
      const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: bm.id });
      missions.push(await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: new Date(`2026-11-0${i + 2}T00:00:00`), porteurAuDPlusId: bm.id } }));
    }
    const MAINTENANT = new Date("2026-12-01T10:00:00");
    expect(await palierAtteintAuDPlus(missions[4].id, MAINTENANT)).toBe(5);
    expect(await palierAtteintAuDPlus(missions[5].id, MAINTENANT)).toBeNull();
    expect(await palierAtteintAuDPlus(missions[0].id, MAINTENANT)).toBeNull();
  });
});
