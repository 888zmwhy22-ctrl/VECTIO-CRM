/**
 * =============================================================================
 *  Lot K — les célébrations du R+ et de l'ouverture de compte
 * =============================================================================
 *  · le R+ est DIFFUSÉ à tous (bus), une fois, au passage en R+ seulement ;
 *  · l'annonce suit la société du besoin, et ne dit le candidat et le TJM
 *    qu'à qui peut les voir (règles 17, 19, 55) ;
 *  · les compteurs « R+ du mois » et « comptes ouverts cette année » ;
 *  · le son : déposé par qui gère les animations, un par événement, coupé par
 *    défaut dans les préférences de chacun.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ecouterLesAnnonces, type AnnonceDiffusee } from "@/lib/annonces";
import { estUneAnnonceRPlus, ouvertureDuRPlus } from "@/lib/annonce-rplus";
import * as positionnements from "@/lib/services/positionnements";
import { annulerMission } from "@/lib/services/missions";
import { compterOuverturesAuRPlusDeLaSociete } from "@/lib/services/indicateurs";
import { lireAnnonceRPlus, rPlusDepuisLe } from "@/lib/services/annonces-rplus";
import { deposerSon, lireMediaSon, lireSonsActifs, listerSons, retirerSon } from "@/lib/services/animations";
import { enregistrerMesPreferences, lireMonProfil } from "@/lib/services/utilisateurs";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  enProduction,
  joindreDocument,
  societesDe,
} from "../outils";

/** Un MP3 synthétique (MPEG-1 Layer III, 128 kbit/s, 44,1 kHz) de `n` trames. */
function mp3(n: number): Uint8Array {
  const trame = new Array(417).fill(0);
  trame.splice(0, 4, 0xff, 0xfb, 0x90, 0x00);
  return new Uint8Array(Array.from({ length: n }, () => trame).flat());
}
const son = (n = 40) => ({ nom: "gong.mp3", tailleOctets: mp3(n).length, contenu: mp3(n) });

async function annoncesPendant(action: () => Promise<unknown>): Promise<AnnonceDiffusee[]> {
  const recues: AnnonceDiffusee[] = [];
  const arreter = ecouterLesAnnonces((annonce) => recues.push(annonce));
  try {
    await action();
  } finally {
    arreter();
  }
  return recues;
}

/** Un RT chez un compte de la société `entite`, porté par un BM. */
async function unRt(entite = "mistral") {
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Jordan" });
  const compte = await creerCompte(`Banque ${Math.random()}`);
  await db.compte.update({ where: { id: compte.id }, data: { entite } });
  const [besoin, candidat] = await Promise.all([
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id, entite, statut: "SHOOTE" }),
    creerCandidatEnBase({ prenom: "Camille" }),
  ]);
  await joindreDocument(candidat.id, "CV");
  const contexte = contexteDUn(porteur);
  const rt = attendreReussite(await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, contexte));
  return { porteur, compte, besoin, candidat, contexte, rt };
}

const enRPlus = (scene: Awaited<ReturnType<typeof unRt>>) =>
  positionnements.changerEtapePositionnement(scene.rt.id, { etape: "R_PLUS", tjmVendu: 650, demarragePrevuLe: "2027-01-04" }, scene.contexte);

describe("la diffusion du R+", () => {
  it("part une fois, au passage en R+", async () => {
    const scene = await unRt();
    const recues = await annoncesPendant(() => enRPlus(scene));
    expect(recues).toEqual([{ positionnementId: scene.rt.id }]);
  });

  it("ne part pas pour un RT, ni quand les animations sont éteintes", async () => {
    const recuesRt = await annoncesPendant(() => unRt());
    expect(recuesRt).toEqual([]);

    const scene = await unRt();
    const eteintes = await annoncesPendant(() => enProduction(() => enRPlus(scene)));
    expect(eteintes.filter((a) => "positionnementId" in a)).toEqual([]);
  });
});

describe("ce que dit l'annonce, selon qui la reçoit", () => {
  it("dit le BM, le candidat, le client, le TJM et le compteur du mois à qui voit tout", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    const annonce = attendreReussite(await lireAnnonceRPlus(scene.rt.id, scene.contexte));
    expect(annonce).toMatchObject({
      bm: `Jordan ${scene.porteur.nom}`,
      client: scene.compte.nom,
      candidat: expect.stringContaining("Camille"),
      tjm: 650,
    });
    expect(annonce.rPlusDuMois).toBeGreaterThanOrEqual(1);
  });

  it("ne dit ni le candidat ni le TJM à un collègue qui ne voit pas le besoin", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    const collegue = await creerUtilisateur("MANAGER");
    const annonce = attendreReussite(await lireAnnonceRPlus(scene.rt.id, contexteDUn(collegue, { societes: societesDe("mistral") })));
    expect([annonce.candidat, annonce.tjm]).toEqual([null, null]);
    expect(annonce.client).toBe(scene.compte.nom);
  });

  it("suit la société du besoin : une autre société ne la reçoit pas, le Groupe si", async () => {
    const scene = await unRt("mistral");
    attendreReussite(await enRPlus(scene));
    const ailleurs = await creerUtilisateur("MANAGER");
    attendreEchec(await lireAnnonceRPlus(scene.rt.id, contexteDUn(ailleurs, { societes: societesDe("consulting") })));
    attendreReussite(await lireAnnonceRPlus(scene.rt.id, contexteDe(null, { utilisateurId: ailleurs.id, societes: societesDe("groupe") })));
  });

  it("un positionnement qui n'est pas en R+ n'a pas d'annonce", async () => {
    const scene = await unRt();
    attendreEchec(await lireAnnonceRPlus(scene.rt.id, scene.contexte));
  });

  it("le compteur du mois compte chaque R+ de la société", async () => {
    const premier = await unRt();
    attendreReussite(await enRPlus(premier));
    const avant = attendreReussite(await lireAnnonceRPlus(premier.rt.id, premier.contexte)).rPlusDuMois;
    const second = await unRt();
    attendreReussite(await enRPlus(second));
    expect(attendreReussite(await lireAnnonceRPlus(second.rt.id, second.contexte)).rPlusDuMois).toBe(avant + 1);
  });
});

/** Un second RT chez le MÊME compte que `scene`, porté par le même BM. */
async function unAutreRtChezLeMemeCompte(scene: Awaited<ReturnType<typeof unRt>>) {
  const [besoin, candidat] = await Promise.all([
    creerBesoinEnBase({ compteId: scene.compte.id, proprietaireId: scene.porteur.id, entite: scene.besoin.entite, statut: "SHOOTE" }),
    creerCandidatEnBase({ prenom: "Noé" }),
  ]);
  await joindreDocument(candidat.id, "CV");
  return attendreReussite(await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, scene.contexte));
}

describe("08/12/2026 : l'ouverture de compte se célèbre au PREMIER R+ d'un client", () => {
  it("le premier R+ chez un compte jamais ouvert est une ouverture ; le second R+ chez lui, non", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    const premier = attendreReussite(await lireAnnonceRPlus(scene.rt.id, scene.contexte));
    expect(premier.ouverture?.compteId).toBe(scene.compte.id);
    expect(premier.ouverture?.demarreLe).toBe(new Date("2027-01-04T00:00:00").toISOString());
    expect(premier.ouverture?.comptesOuvertsAnnee).toBeGreaterThanOrEqual(1);

    const second = await unAutreRtChezLeMemeCompte(scene);
    attendreReussite(
      await positionnements.changerEtapePositionnement(second.id, { etape: "R_PLUS", tjmVendu: 600, demarragePrevuLe: "2027-02-01" }, scene.contexte),
    );
    expect(attendreReussite(await lireAnnonceRPlus(second.id, scene.contexte)).ouverture).toBeNull();
    // Relue après le second R+ (rattrapage), la première dit toujours « ouverture ».
    expect(attendreReussite(await lireAnnonceRPlus(scene.rt.id, scene.contexte)).ouverture).not.toBeNull();
  });

  it("un compte déjà client avant le CRM n'est pas « ouvert » par son R+", async () => {
    const scene = await unRt();
    await db.compte.update({ where: { id: scene.compte.id }, data: { dejaClientAvantCrm: true } });
    attendreReussite(await enRPlus(scene));
    expect(attendreReussite(await lireAnnonceRPlus(scene.rt.id, scene.contexte)).ouverture).toBeNull();
  });

  /** Annule, par le service ordinaire, la mission née du R+ de ce positionnement. */
  async function annulerLaMissionDe(positionnementId: string, contexte: Parameters<typeof annulerMission>[2]) {
    const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId } });
    attendreReussite(await annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte));
  }
  const rPlusDe = (id: string, contexte: Parameters<typeof annulerMission>[2]) =>
    positionnements.changerEtapePositionnement(id, { etape: "R_PLUS", tjmVendu: 600, demarragePrevuLe: "2027-02-01" }, contexte);

  it("R+, mission annulée, nouveau R+ chez le même compte = NOUVEAU CLIENT", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    await annulerLaMissionDe(scene.rt.id, scene.contexte);

    const nouveau = await unAutreRtChezLeMemeCompte(scene);
    attendreReussite(await rPlusDe(nouveau.id, scene.contexte));
    expect(attendreReussite(await lireAnnonceRPlus(nouveau.id, scene.contexte)).ouverture?.compteId).toBe(scene.compte.id);
  });

  it("dans l'autre sens : une mission NON annulée avant ce R+ en fait un R+ ordinaire", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    const nouveau = await unAutreRtChezLeMemeCompte(scene);
    attendreReussite(await rPlusDe(nouveau.id, scene.contexte));
    expect(attendreReussite(await lireAnnonceRPlus(nouveau.id, scene.contexte)).ouverture).toBeNull();
  });

  it("le même R+ repris après l'annulation de sa mission ouvre encore le compte", async () => {
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    await annulerLaMissionDe(scene.rt.id, scene.contexte);
    attendreReussite(await positionnements.changerEtapePositionnement(scene.rt.id, { etape: "RT" }, scene.contexte));
    attendreReussite(await enRPlus(scene));
    expect(attendreReussite(await lireAnnonceRPlus(scene.rt.id, scene.contexte)).ouverture).not.toBeNull();
  });

  it("« Comptes ouverts cette année » ne compte pas un compte dont la seule mission est annulée", async () => {
    const entite = "consulting";
    const annee = { gte: new Date(2026, 0, 1), lte: new Date(2027, 11, 31, 23, 59, 59) };
    const avant = await compterOuverturesAuRPlusDeLaSociete(entite, annee);
    const scene = await unRt(entite);
    attendreReussite(await enRPlus(scene));
    expect(await compterOuverturesAuRPlusDeLaSociete(entite, annee)).toBe(avant + 1);
    await annulerLaMissionDe(scene.rt.id, scene.contexte);
    expect(await compterOuverturesAuRPlusDeLaSociete(entite, annee)).toBe(avant);
    // Un nouveau R+ chez lui : le compte est ouvert, une seule fois.
    const nouveau = await unAutreRtChezLeMemeCompte(scene);
    attendreReussite(await rPlusDe(nouveau.id, scene.contexte));
    expect(await compterOuverturesAuRPlusDeLaSociete(entite, annee)).toBe(avant + 1);
  });

  it("« déjà client avant le CRM » : jamais d'ouverture, même après une mission annulée", async () => {
    const scene = await unRt();
    await db.compte.update({ where: { id: scene.compte.id }, data: { dejaClientAvantCrm: true } });
    attendreReussite(await enRPlus(scene));
    await annulerLaMissionDe(scene.rt.id, scene.contexte);
    const nouveau = await unAutreRtChezLeMemeCompte(scene);
    attendreReussite(await rPlusDe(nouveau.id, scene.contexte));
    expect(attendreReussite(await lireAnnonceRPlus(nouveau.id, scene.contexte)).ouverture).toBeNull();
  });

  it("l'ouverture voyage par le même bus que le R+, une seule fois", async () => {
    const scene = await unRt();
    const recues = await annoncesPendant(() => enRPlus(scene));
    expect(recues).toEqual([{ positionnementId: scene.rt.id }]);
  });

  it("la carte « Nouveau client » se fabrique depuis l'annonce, et un R+ ordinaire n'en a pas", () => {
    const base = { id: "rplus:p:1", positionnementId: "p", bm: "Jordan Martin", candidat: null, client: "Nova", tjm: null, rPlusDuMois: 2 };
    const ouverte = { ...base, ouverture: { compteId: "c", demarreLe: null, comptesOuvertsAnnee: 3 } };
    expect(estUneAnnonceRPlus(ouverte)).toBe(true);
    expect(ouvertureDuRPlus(ouverte)).toEqual({
      id: "rplus:p:1",
      compteId: "c",
      compteNom: "Nova",
      parQui: "Jordan Martin",
      porteur: "Jordan Martin",
      consultant: null,
      demarreLe: null,
      comptesOuvertsAnnee: 3,
    });
    expect(estUneAnnonceRPlus({ ...base, ouverture: null })).toBe(true);
    expect(ouvertureDuRPlus({ ...base, ouverture: null })).toBeNull();
    // Une ouverture illisible fait refuser l'annonce entière.
    expect(estUneAnnonceRPlus({ ...base, ouverture: { compteId: 3 } })).toBe(false);
    expect(estUneAnnonceRPlus(base)).toBe(false);
  });
});

describe("le rattrapage du R+ après une veille (curseur « t: »)", () => {
  const idsDe = (rejoues: { annonce: { positionnementId: string } }[]) => rejoues.map((r) => r.annonce.positionnementId);

  it("rejoue un R+ passé APRÈS le curseur, et pas un R+ d'avant", async () => {
    const avant = await unRt();
    attendreReussite(await enRPlus(avant));
    const curseur = new Date();
    const apres = await unRt();
    attendreReussite(await enRPlus(apres));
    const rejoues = idsDe(await rPlusDepuisLe(curseur, apres.contexte, 500));
    expect(rejoues).toContain(apres.rt.id);
    expect(rejoues).not.toContain(avant.rt.id);
  });

  it("ne rejoue pas un R+ d'une autre société", async () => {
    const curseur = new Date(Date.now() - 1000);
    const scene = await unRt("mistral");
    attendreReussite(await enRPlus(scene));
    const ailleurs = await creerUtilisateur("MANAGER");
    const rejoues = await rPlusDepuisLe(curseur, contexteDUn(ailleurs, { societes: societesDe("consulting") }), 500);
    expect(idsDe(rejoues)).not.toContain(scene.rt.id);
  });

  it("ne rejoue ni un positionnement archivé, ni un supprimé", async () => {
    const curseur = new Date(Date.now() - 1000);
    const archive = await unRt();
    attendreReussite(await enRPlus(archive));
    await db.positionnement.update({ where: { id: archive.rt.id }, data: { archiveLe: new Date() } });
    const supprime = await unRt();
    attendreReussite(await enRPlus(supprime));
    await db.positionnement.update({ where: { id: supprime.rt.id }, data: { supprimeLe: new Date() } });
    const rejoues = idsDe(await rPlusDepuisLe(curseur, supprime.contexte, 500));
    expect(rejoues).not.toContain(archive.rt.id);
    expect(rejoues).not.toContain(supprime.rt.id);
  });

  it("ne rejoue rien quand les animations sont éteintes", async () => {
    const curseur = new Date(Date.now() - 1000);
    const scene = await unRt();
    attendreReussite(await enRPlus(scene));
    await enProduction(async () => {
      expect(idsDe(await rPlusDepuisLe(curseur, scene.contexte, 500))).not.toContain(scene.rt.id);
    });
  });
});

describe("le son d'une célébration", () => {
  async function fondateur() {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    return contexteDUn(utilisateur);
  }

  it("se dépose par qui gère les animations, et pas par un BM", async () => {
    const bm = contexteDUn(await creerUtilisateur("MANAGER"));
    attendreEchec(await deposerSon({ evenement: "R_PLUS" }, son(), bm));
    attendreEchec(await listerSons(bm));
    expect(await db.sonAnimation.count()).toBe(0);

    const louis = await fondateur();
    const { id } = attendreReussite(await deposerSon({ evenement: "R_PLUS" }, son(), louis));
    expect(await lireSonsActifs()).toEqual({ R_PLUS: { id } });
    expect(await db.journalModification.count({ where: { objet: "SON_ANIMATION", objetId: id, action: "CREATION" } })).toBeGreaterThan(0);
  });

  it("refuse plus de cinq secondes, et un second son pour le même événement", async () => {
    const louis = await fondateur();
    expect(attendreEchec(await deposerSon({ evenement: "R_PLUS" }, son(200), louis)).message).toContain("cinq secondes");
    attendreReussite(await deposerSon({ evenement: "R_PLUS" }, son(), louis));
    attendreEchec(await deposerSon({ evenement: "R_PLUS" }, son(), louis));
    attendreReussite(await deposerSon({ evenement: "OUVERTURE_COMPTE" }, son(), louis));
    // Le D+ et le palier ne se célèbrent plus : pas de son pour eux.
    attendreEchec(await deposerSon({ evenement: "D_PLUS" }, son(), louis));
    attendreEchec(await deposerSon({ evenement: "PALIER_CONSULTANTS" }, son(), louis));
  });

  it("se retire sans s'effacer, et un retiré ne s'entend plus que par qui gère", async () => {
    const louis = await fondateur();
    const { id } = attendreReussite(await deposerSon({ evenement: "RH_PLUS" }, son(), louis));
    const bm = contexteDUn(await creerUtilisateur("MANAGER"));
    attendreReussite(await lireMediaSon(id, bm));

    attendreReussite(await retirerSon(id, louis));
    expect(await lireSonsActifs()).toEqual({});
    expect(await db.sonAnimation.count({ where: { id } })).toBe(1);
    attendreEchec(await lireMediaSon(id, bm));
    attendreReussite(await lireMediaSon(id, louis));
  });

  it("chacun l'allume ou le coupe dans Mon profil ; coupé par défaut", async () => {
    const moi = await creerUtilisateur("MANAGER");
    expect(attendreReussite(await lireMonProfil(contexteDUn(moi))).preferences.sonAnimations).toBe(false);
    attendreReussite(await enregistrerMesPreferences({ sonAnimations: "on" }, contexteDUn(moi)));
    expect(attendreReussite(await lireMonProfil(contexteDUn(moi))).preferences.sonAnimations).toBe(true);
    attendreReussite(await enregistrerMesPreferences({}, contexteDUn(moi)));
    expect(attendreReussite(await lireMonProfil(contexteDUn(moi))).preferences.sonAnimations).toBe(false);
  });
});
