/**
 * =============================================================================
 *  Lot 20 — Claude dans le CRM (décisions de Louis du 07/12/2026)
 * =============================================================================
 *  Rien n'est allumé dans le code : le COSMIC FOUNDER active Claude depuis
 *  Administration › IA, usage par usage, et rien ne s'allume sans clé. Ce qui
 *  part est pseudonymisé ; le plafond du mois (100 $, alerte à 80 $) arrête
 *  les appels ; chaque appel laisse sa ligne avec son coût, sans contenu.
 * =============================================================================
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { coutEnMicrodollars, etatDuPlafond } from "@/lib/ia/tarifs";
import { CONSIGNE_DOSSIER, type DemandeDossierIa, type DossierIa } from "@/lib/ia/dossier";
import { ordreSur, type DemandeReclassement } from "@/lib/ia/reclassement";
import type { ServiceIa } from "@/lib/ia/extraction";
import { besoinSansClient, pseudonymiserCv } from "@/lib/dossier-competences";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { basculerClaude, etatActivationClaude } from "@/lib/services/activation-claude";
import { lireConsommationIa, lireProfilsDuBesoin, reclasserProfilsParIa, redigerDossierParIa } from "@/lib/services/ia";
import { deposerDocument } from "@/lib/services/documents";
import { CV_CAMILLE_FERRAND } from "../cv/cv-dossier";
import { docxAvecTexte } from "../cv/fabriquer-cv";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
  porteLeNombre,
} from "../outils";

const MAINTENANT = new Date("2026-12-07T10:00:00");

const ENVIRONNEMENT_INITIAL = process.env.ENVIRONNEMENT;
afterEach(async () => {
  vi.unstubAllEnvs();
  // La ligne des réglages n'est pas vidée entre deux tests : on la rend telle
  // que la migration la pose, pour ce fichier comme pour les suivants.
  await db.parametresPilotage.updateMany({
    data: { claudeDossierActif: false, claudeProfilsActif: false, claudeReunionsActif: false, claudeActualitesActif: false, plafondIaDollarsMois: 100, alerteIaDollarsMois: 80 },
  });
  if (ENVIRONNEMENT_INITIAL === undefined) delete process.env.ENVIRONNEMENT;
  else process.env.ENVIRONNEMENT = ENVIRONNEMENT_INITIAL;
});

function poserLaCle() {
  vi.stubEnv("IA_FOURNISSEUR", "claude");
  vi.stubEnv("CLE_API_ANTHROPIC", "cle-de-test");
}

async function reglages(donnees: { claudeDossierActif?: boolean; claudeProfilsActif?: boolean; claudeReunionsActif?: boolean; claudeActualitesActif?: boolean; plafondIaDollarsMois?: number; alerteIaDollarsMois?: number }) {
  await db.parametresPilotage.upsert({ where: { id: "GENERAL" }, create: { id: "GENERAL", ...donnees }, update: donnees });
}

/** Un faux Claude, qui facture comme le vrai et garde ce qu'il a reçu. */
function fauxClaude(dossier?: Partial<DossierIa>) {
  const recus: { dossier: DemandeDossierIa[]; reclassement: DemandeReclassement[] } = { dossier: [], reclassement: [] };
  const service: ServiceIa = {
    fournisseur: "anthropic",
    modele: "claude-sonnet-5-5",
    async redigerDossier(demande) {
      recus.dossier.push(demande);
      return {
        succes: true,
        dossier: {
          intitule: "Data Engineer GCP",
          poste: "Data Engineer",
          anneesExperience: "8 ans d'expérience",
          competences: ["Langages : Python, SQL"],
          langues: [
            { langue: "Français", niveau: "langue maternelle", niveauEstime: false },
            { langue: "Anglais", niveau: "professionnel", niveauEstime: true },
          ],
          formations: [{ annee: "2018", diplome: "Master", etablissement: "Université Fictive de Lyon" }],
          experiences: [
            { periode: "Depuis Mars 2022", entreprise: "Fromageries Imaginaires", titre: "Data Engineer", contexte: "Refonte.", missions: ["Conception des pipelines."] },
          ],
          pitch: "Le candidat (réf. C_FE) est Data Engineer.",
          remarques: [],
          ...dossier,
        },
        jetonsEntree: 10_000,
        jetonsSortie: 4_000,
        jetonsLectureCache: null,
        jetonsEcritureCache: null,
      };
    },
    async reclasserProfils(demande) {
      recus.reclassement.push(demande);
      // L'inverse de l'ordre reçu, plus un numéro inventé et un doublon.
      const ordre = [...demande.profils].reverse().map((p) => ({ profil: p.numero, raison: `Raison ${p.numero}`, manque: `Manque ${p.numero}` }));
      return {
        succes: true,
        reclassement: { ordre: [{ profil: 99, raison: "inventé", manque: "" }, ...ordre, ordre[0]] },
        jetonsEntree: 4_000,
        jetonsSortie: 1_000,
        jetonsLectureCache: null,
        jetonsEcritureCache: null,
      };
    },
  };
  return { service, recus };
}

async function lireCorrespondancesTotal(besoinId: string, qui: { id: string }) {
  const { lireCorrespondances } = await import("@/lib/services/positionnements");
  const lu = await lireCorrespondances(besoinId, contexteDUn(qui as never), MAINTENANT);
  return lu.succes ? { ...lu, donnees: lu.donnees.total } : lu;
}

async function candidatAvecCv() {
  const bm = await creerUtilisateur("MANAGER");
  const candidat = await creerCandidatEnBase({
    prenom: "Camille",
    nom: "Ferrand",
    email: "camille.ferrand@exemple.test",
    telephone: "06 98 11 22 33",
    proprietaireId: bm.id,
  });
  const cv = await docxAvecTexte([...CV_CAMILLE_FERRAND, "linkedin.com/in/camille-ferrand", "12 rue des Lilas"]);
  attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.docx", tailleOctets: cv.byteLength, contenu: cv }, contexteDUn(bm)));
  return { bm, candidat };
}

describe("ce que coûte un appel, et le plafond", () => {
  it("se calcule en millionièmes de dollar entiers, au tarif de Sonnet 5.5", () => {
    // 10 000 × 2 $/M + 4 000 × 10 $/M = 0,02 + 0,04 = 0,06 $
    expect(coutEnMicrodollars("claude-sonnet-5-5", { jetonsEntree: 10_000, jetonsSortie: 4_000 })).toBe(60_000);
    // Une lecture de cache coûte vingt fois moins qu'une entrée.
    expect(coutEnMicrodollars("claude-sonnet-5-5", { jetonsEntree: 0, jetonsSortie: 0, jetonsLectureCache: 10_000 })).toBe(1_000);
    expect(coutEnMicrodollars("modele-inconnu", { jetonsEntree: 1, jetonsSortie: 1 })).toBeNull();
  });

  it("alerte à 80 $, s'arrête à 100 $", () => {
    expect(etatDuPlafond(79_999_999, 100, 80)).toBe("NORMAL");
    expect(etatDuPlafond(80_000_000, 100, 80)).toBe("ALERTE");
    expect(etatDuPlafond(100_000_000, 100, 80)).toBe("ATTEINT");
    expect(etatDuPlafond(0, 0, 0)).toBe("ATTEINT");
  });

  it("vaut 100 $ et 80 $ par défaut", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const etat = await lireConsommationIa(contexteDUn(fondateur), MAINTENANT);
    expect(etat).toMatchObject({ plafondDollars: 100, alerteDollars: 80, etat: "NORMAL" });
    expect(await lireConsommationIa(contexteDUn(await creerUtilisateur("MANAGER")), MAINTENANT)).toBeNull();
  });
});

describe("ce qui part chez Claude", () => {
  it("le CV sans nom, email, numéro, profil en ligne ni adresse — les dates restent", () => {
    const texte = [...CV_CAMILLE_FERRAND, "Linkedin : https://www.linkedin.com/in/camille-ferrand", "12 rue des Lilas", "Signé : Camille"].join("\n");
    const envoye = pseudonymiserCv(texte, { prenom: "Camille", nom: "Ferrand" }, "C_FE");
    expect(envoye).not.toMatch(/ferrand|camille|@|06 98|linkedin|rue des lilas|69002/i);
    expect(envoye).toContain("C_FE");
    expect(envoye).toContain("03/2022");
    expect(envoye).toContain("01/2019 - 02/2022");
  });

  it("le besoin sans le nom du client", () => {
    expect(besoinSansClient("Société Générale cherche un Data Engineer pour SOCIETE GENERALE", "Société Générale")).toBe(
      "le client cherche un Data Engineer pour le client",
    );
  });

  it("la consigne reprend les règles du guide de Louis", () => {
    const guide = readFileSync(path.join(process.cwd(), "docs/GUIDE_EXTRACTION.md"), "utf8");
    for (const phrase of [
      "on ne résume pas, on ne coupe pas",
      "Règle d'or, non négociable : ne jamais inventer, ne jamais supprimer.",
      "Les noms d'entreprises/clients sont en MAJUSCULES.",
      "l'ordre chronologique ne change jamais",
      "50 à 100 mots",
      "Ne recopie pas mot pour mot des phrases du besoin client",
      "Grossir une réalisation mineure en réalisation majeure.",
      "un dossier neutre mais complet vaut mieux qu'un dossier orienté sur une mauvaise interprétation",
    ]) {
      expect(guide.replace(/\s+/g, " ")).toContain(phrase);
      expect(CONSIGNE_DOSSIER.replace(/\s+/g, " ")).toContain(phrase);
    }
    // Ses étapes de dossiers n'ont pas de sens dans le CRM.
    expect(CONSIGNE_DOSSIER).not.toMatch(/A_traiter|Archive\/|docx_builder|python/);
  });

  it("l'ordre rendu est sûr : inconnus et doublons ignorés, oubliés à la suite", () => {
    const ordre = [
      { profil: 3, raison: "a", manque: "Kafka" },
      { profil: 9, raison: "x", manque: "" },
      { profil: 3, raison: "b", manque: "" },
    ];
    expect(ordreSur([1, 2, 3], { ordre })).toEqual([
      { numero: 3, raison: "a", manque: "Kafka" },
      { numero: 1, raison: null, manque: null },
      { numero: 2, raison: null, manque: null },
    ]);
  });
});

describe("activer Claude, sans livraison", () => {
  it("seuls le COSMIC FOUNDER et Admin CRM portent la permission, livrée comme en base", async () => {
    const porteurs = HABILITATIONS_INITIALES.filter((h) => h.permissions.includes("ACTIVER_CLAUDE")).map((h) => h.code);
    expect(porteurs.sort()).toEqual(["ADMIN_CRM", "COSMIC_FOUNDER"]);
    await creerUtilisateur("COSMIC_FOUNDER");
    await creerUtilisateur("FOUNDER");
    const enBase = await db.permissionHabilitation.findMany({
      where: { permission: "ACTIVER_CLAUDE", habilitation: { code: { in: HABILITATIONS_INITIALES.map((h) => h.code) } } },
      select: { habilitation: { select: { code: true } } },
    });
    expect([...new Set(enBase.map((p) => p.habilitation.code))].sort()).toEqual(["ADMIN_CRM", "COSMIC_FOUNDER"]);
  });

  it("Admin CRM bascule Claude ; Founder et Business Manager restent refusés", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    attendreReussite(await basculerClaude({ usage: "DOSSIER", actif: false }, contexteDUn(admin)));
    attendreEchec(await basculerClaude({ usage: "DOSSIER", actif: false }, contexteDUn(founder)));
    attendreEchec(await basculerClaude({ usage: "DOSSIER", actif: false }, contexteDUn(bm)));
  });

  it("refuse sans la permission, et sans clé — éteindre passe toujours", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    expect(attendreEchec(await basculerClaude({ usage: "DOSSIER", actif: true }, contexteDUn(founder))).code).toBe("DROIT");
    const sansCle = attendreEchec(await basculerClaude({ usage: "DOSSIER", actif: true }, contexteDUn(fondateur)));
    expect(sansCle.message).toContain("Clé Anthropic absente : voir docs/EXPLOITATION.md, § 4.9");
    attendreReussite(await basculerClaude({ usage: "DOSSIER", actif: false }, contexteDUn(fondateur)));
  });

  it("allume un usage à la fois, journalisé ; une bascule sans clé ne vaut rien", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    poserLaCle();
    const etat = attendreReussite(await basculerClaude({ usage: "PROFILS", actif: true }, contexteDUn(fondateur)));
    expect(etat).toMatchObject({ clePosee: true, dossier: false, profils: true });
    const journal = await db.journalModification.findFirstOrThrow({ where: { objet: "PARAMETRES_PILOTAGE", champ: "claudeProfilsActif" } });
    expect(journal).toMatchObject({ ancienneValeur: "false", nouvelleValeur: "true", auteurId: fondateur.id });

    vi.unstubAllEnvs();
    expect(await etatActivationClaude()).toMatchObject({ clePosee: false, bascules: { profils: true }, profils: false });
  });

  // 18/12/2026 : le dossier de compétences n'attend plus Claude (interrupteur
  // `DOSSIER_COMPETENCES` retiré) ; la case « Dossier » ne décide plus que de
  // la rédaction par Claude.
  it("la case « Dossier » d'Administration › IA ne gouverne que Claude", async () => {
    process.env.ENVIRONNEMENT = "recette";
    expect((await etatActivationClaude()).dossier).toBe(false);
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    expect((await etatActivationClaude()).dossier).toBe(true);
  });
});

describe("Claude rédige le dossier de compétences", () => {
  it("refuse tant que Claude n'est pas activé pour le dossier", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service, recus } = fauxClaude();
    poserLaCle();
    attendreEchec(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    expect(recus.dossier).toHaveLength(0);
    expect(await db.appelIa.count()).toBe(0);
  });

  it("n'envoie qu'un CV pseudonymisé, rend un brouillon à relire, et consigne le coût sans contenu", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    const documentsAvant = await db.document.count();

    const redige = attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));

    const envoye = recus.dossier[0];
    expect(envoye.cv).not.toMatch(/ferrand|camille|@|06 98|linkedin|rue des lilas/i);
    expect(envoye).toMatchObject({ besoin: null, trigramme: "C_FE", aujourdHui: "décembre 2026" });
    expect(redige.dossier.trigramme).toBe("C_FE");
    expect(redige.dossier.experiences[0].entreprise).toBe("FROMAGERIES IMAGINAIRES");
    expect(redige.pitch).toContain("C_FE");
    expect(redige.aVerifier).toContain("Anglais : niveau « professionnel » estimé par Claude, le CV ne le précise pas.");

    // Aucun document n'est écrit : la rédaction est GARDÉE à part (lot I),
    // avec la ligne du journal des appels.
    expect(await db.document.count()).toBe(documentsAvant);
    expect(await db.dossierCompetencesIa.count({ where: { candidatId: candidat.id } })).toBe(1);
    const appel = await db.appelIa.findFirstOrThrow();
    expect(appel).toMatchObject({ sujet: "Rédaction d'un dossier de compétences", objetId: candidat.id, succes: true, coutMicrodollars: 60_000 });
  });

  it("un nom resté dans la réponse est signalé à retirer", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service } = fauxClaude({ pitch: "Camille Ferrand est Data Engineer." });
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    const redige = attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    expect(redige.aVerifier.some((point) => point.includes("texte de présentation"))).toBe(true);
  });

  it("lot I : Claude n'est appelé qu'une fois par candidat, puis une fois par couple candidat + besoin", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });

    const premier = attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    const second = attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    // Le second clic relit ce qui est gardé : aucun appel, le même brouillon.
    expect(recus.dossier).toHaveLength(1);
    expect(await db.appelIa.count()).toBe(1);
    expect(second.dossier).toEqual(premier.dossier);
    expect(second.pitch).toBe(premier.pitch);

    // Avec un besoin : un nouvel appel, une seule fois lui aussi.
    const compte = await creerCompte("Orion Industrie");
    const besoin = await db.besoin.create({ data: { titre: "DevOps", compteId: compte.id, entite: "mistral", proprietaireId: bm.id } });
    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id, besoinId: besoin.id }, contexteDUn(bm), service, MAINTENANT));
    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id, besoinId: besoin.id }, contexteDUn(bm), service, MAINTENANT));
    expect(recus.dossier).toHaveLength(2);
    expect(await db.dossierCompetencesIa.count({ where: { candidatId: candidat.id } })).toBe(2);
  });

  it("lot I : un nouveau CV déposé fait relire Claude", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));

    const cv = await docxAvecTexte([...CV_CAMILLE_FERRAND, "Nouvelle mission en 2026"]);
    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv2.docx", tailleOctets: cv.byteLength, contenu: cv }, contexteDUn(bm)));
    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    expect(recus.dossier).toHaveLength(2);
  });

  it("lot I : l'anonymisation du candidat vide ce que Claude a rédigé", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    const avant = await db.dossierCompetencesIa.findFirstOrThrow({ where: { candidatId: candidat.id } });
    expect(avant.contenu).toContain("FROMAGERIES");
    const { anonymiserCandidat } = await import("@/lib/services/rgpd-candidats");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await anonymiserCandidat(candidat.id, contexteDUn(fondateur), MAINTENANT));
    const apres = await db.dossierCompetencesIa.findFirstOrThrow({ where: { candidatId: candidat.id } });
    expect(apres.contenu).toBe("{}");
  });

  it("plafond atteint : aucun appel ne part, le refus est consigné", async () => {
    const { bm, candidat } = await candidatAvecCv();
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true, plafondIaDollarsMois: 100, alerteIaDollarsMois: 80 });
    await db.appelIa.create({
      data: { sujet: "Déjà dépensé", fournisseur: "anthropic", modele: "claude-sonnet-5-5", succes: true, coutMicrodollars: 100_000_000, creeLe: new Date("2026-12-02T09:00:00") },
    });

    const echec = attendreEchec(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    expect(echec.message).toContain("plafond mensuel");
    expect(recus.dossier).toHaveLength(0);
    expect(await db.appelIa.findFirstOrThrow({ where: { sujet: "Rédaction d'un dossier de compétences" } })).toMatchObject({ succes: false, coutMicrodollars: null });
  });

  it("le mois précédent ne compte pas dans le plafond", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    await db.appelIa.create({
      data: { sujet: "Novembre", fournisseur: "anthropic", modele: "claude-sonnet-5-5", succes: true, coutMicrodollars: 150_000_000, creeLe: new Date("2026-11-30T23:30:00") },
    });
    await db.appelIa.create({
      data: { sujet: "Décembre", fournisseur: "anthropic", modele: "claude-sonnet-5-5", succes: true, coutMicrodollars: 85_000_000, creeLe: new Date("2026-12-01T00:30:00") },
    });
    expect(await lireConsommationIa(contexteDUn(fondateur), MAINTENANT)).toMatchObject({ consommeMicrodollars: 85_000_000, etat: "ALERTE" });
  });
});

/**
 * Une marque aléatoire en LETTRES seulement. Tirée en base 36, elle pouvait
 * finir par des chiffres suivis d'un « k » (« zorgmcn14k », CI du 14/12/2026) :
 * le CV la voyait comme un montant (14 k€) et le masquait, comme il le doit —
 * le test échouait alors au hasard, une fois sur quelques centaines.
 */
function marqueEnLettres(longueur = 6): string {
  return Array.from({ length: longueur }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
}

describe("Claude reclasse les profils d'un besoin", () => {
  async function besoinAvecProfils() {
    const marque = marqueEnLettres();
    const competence = `zorg${marque}`;
    const compte = await creerCompte("Orion Industrie");
    const besoin = await db.besoin.create({
      data: { titre: "Data Engineer chez Orion Industrie", compteId: compte.id, competences: competence, entite: "mistral" },
    });
    const ids: string[] = [];
    for (const nom of ["Aubert", "Berger", "Collin"]) {
      const candidat = await creerCandidatEnBase({ nom, competences: competence, salaireAnnuelCentimes: 5_000_000 } as never);
      await joindreDocument(candidat.id, "CV");
      ids.push(candidat.id);
    }
    return { besoin, ids };
  }

  it("n'envoie ni nom ni rémunération, et applique un ordre sûr", async () => {
    const { besoin } = await besoinAvecProfils();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    const reclasse = attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));

    const envoye = JSON.stringify(recus.reclassement[0]);
    expect(envoye).not.toMatch(/Aubert|Berger|Collin|Orion|salaire/i);
    expect(porteLeNombre(recus.reclassement[0], 50000)).toBe(false);
    expect(recus.reclassement[0].besoin).toContain("le client");
    expect(reclasse.profils).toHaveLength(3);
    expect(reclasse.profils.map((p) => p.raison)).toEqual(["Raison 3", "Raison 2", "Raison 1"]);
    expect(await db.appelIa.findFirstOrThrow()).toMatchObject({ sujet: "Reclassement des profils d'un besoin", objetId: besoin.id, coutMicrodollars: 18_000 });
  });

  it("lot Recherche de profils : envoie le CV nettoyé, JAMAIS les commentaires, garde l'intercontrat en tête, rend le coût", async () => {
    const marque = marqueEnLettres();
    const competence = `zorg${marque}`;
    const compte = await creerCompte(`Nébula ${marque}`);
    const besoin = await db.besoin.create({
      data: { titre: "Data Engineer", compteId: compte.id, competences: competence, entite: "mistral" },
    });
    const consultant = await creerCandidatEnBase({ prenom: "Léa", nom: `Garnier${marque}`, competences: "Java", statut: "CONSULTANT", typeContrat: "CDI" });
    await db.candidat.update({
      where: { id: consultant.id },
      // Un nom inconnu du CRM, sans civilité : c'est le cas courant.
      data: { consultantDepuisLe: new Date("2026-10-01T00:00:00"), notes: `Très bonne en ${competence}, vue avec Dupuis chez Nébula ${marque}. Joignable au 06 12 34 56 78, prétentions 55 k€.` },
    });
    await db.entretien.create({
      data: { candidatId: consultant.id, niveau: 1, dateEntretien: new Date("2026-11-02T10:00:00"), compteRendu: "Recommandée par Bertrand, son manager.", avis: "GO" },
    });
    const autre = await creerCandidatEnBase({ nom: `Aubert${marque}`, competences: competence, statut: "EN_PROCESS" });
    const cv = await joindreDocument(autre.id, "CV");
    await db.document.update({ where: { id: cv.id }, data: { texteCv: `Aubert${marque}\naubert@exemple.fr\n${competence} depuis 2019, salaire 48 000 €` } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    const reclasse = attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));

    const envoye = JSON.stringify(recus.reclassement[0]);
    expect(envoye).not.toMatch(new RegExp(`Garnier|Dupuis|Bertrand|Nébula|Très bonne|Recommandée|Aubert|exemple\\.fr|06 12|55 k|48 000`, "i"));
    expect(envoye).toContain(competence);
    const [premier, second] = recus.reclassement[0].profils;
    // Présélectionnée PAR SES COMMENTAIRES (lus par les règles), sans qu'ils partent.
    expect(premier.intercontrat).toBe(true);
    expect(premier.raisons[0]).toContain("lue dans le CV ou les commentaires");
    expect(premier.cv ?? null).toBeNull();
    expect(Object.keys(premier)).not.toContain("commentaires");
    expect(second.cv).toContain(competence);
    // Le faux Claude inverse l'ordre : à l'écran, l'intercontrat reste en tête.
    expect(reclasse.profils).toHaveLength(2);
    const affiches = attendreReussite(await lireProfilsDuBesoin(besoin.id, contexteDUn(fondateur), MAINTENANT));
    expect(affiches.profils[0].candidat.id).toBe(consultant.id);
    expect(reclasse.cout).toBe("0,02 $");
  });

  it("toute la base est lue (en veille comprise) ; Claude lit les vingt premiers, dit ce qui manque, les suivants restent à la suite", async () => {
    const marque = marqueEnLettres();
    const competence = `zorg${marque}`;
    const compte = await creerCompte(`Vega ${marque}`);
    const besoin = await db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id, competences: competence, entite: "mistral" } });
    // En veille, la compétence seulement dans le TEXTE du CV : trouvée quand même.
    const enVeille = await creerCandidatEnBase({ nom: `Veille${marque}`, competences: "Java", statut: "EN_VEILLE" });
    const cv = await joindreDocument(enVeille.id, "CV");
    await db.document.update({ where: { id: cv.id }, data: { texteCv: `Cinq ans de ${competence} en production.` } });
    for (let i = 0; i < 24; i += 1) {
      await creerCandidatEnBase({ nom: `Profil${String(i).padStart(2, "0")}${marque}`, competences: competence, statut: "EN_PROCESS" });
    }
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    const reclasse = attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));

    expect(recus.reclassement[0].profils).toHaveLength(20);
    expect(reclasse.profils).toHaveLength(20);
    // À l'écran : les vingt de Claude avec leur raison, les suivants à la suite, par les règles.
    const affiches = attendreReussite(await lireProfilsDuBesoin(besoin.id, contexteDUn(fondateur), MAINTENANT));
    expect(affiches.profils).toHaveLength(25);
    expect(affiches.profils.map((p) => p.candidat.id)).toContain(enVeille.id);
    expect(affiches.profils.slice(0, 20).every((p) => p.avis?.raison && p.avis.manque?.startsWith("Manque"))).toBe(true);
    expect(affiches.profils.slice(20).every((p) => p.avis === null)).toBe(true);
  });

  it("lot I : une seule recherche par besoin, gardée et montrée à tous avec sa date", async () => {
    const { besoin, ids } = await besoinAvecProfils();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));
    // Un second clic, de qui que ce soit : refusé, sans appel.
    const refus = attendreEchec(await reclasserProfilsParIa(besoin.id, contexteDUn(bm), service, MAINTENANT));
    expect(refus.message).toContain("déjà cherché");
    expect(recus.reclassement).toHaveLength(1);

    // Un autre lecteur voit le même ordre, les mêmes raisons et la date.
    const vu = attendreReussite(await lireProfilsDuBesoin(besoin.id, contexteDUn(bm), MAINTENANT));
    expect(vu.recherche).toMatchObject({ aJour: true });
    expect(vu.recherche?.faiteLe).toBeInstanceOf(Date);
    expect(vu.profils.map((p) => p.avis?.raison)).toEqual(["Raison 3", "Raison 2", "Raison 1"]);
    expect(vu.profils.map((p) => p.candidat.id)).toEqual([...ids].reverse());

    // Un candidat arrivé depuis : sous ceux de Claude, sans avis.
    const competence = (await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } })).competences ?? "";
    const nouveau = await creerCandidatEnBase({ nom: "Durand", competences: competence });
    const apres = attendreReussite(await lireProfilsDuBesoin(besoin.id, contexteDUn(bm), MAINTENANT));
    expect(apres.profils.at(-1)).toMatchObject({ candidat: { id: nouveau.id }, avis: null });

    // Le besoin change (compétences) : une nouvelle recherche redevient possible.
    await db.besoin.update({ where: { id: besoin.id }, data: { competences: `${competence}, Kafka` } });
    expect(attendreReussite(await lireProfilsDuBesoin(besoin.id, contexteDUn(bm), MAINTENANT)).recherche?.aJour).toBe(false);
    attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(bm), service, MAINTENANT));
    expect(recus.reclassement).toHaveLength(2);
    // Changer le titre ne compte pas : seules compétences, description et séniorité.
    await db.besoin.update({ where: { id: besoin.id }, data: { titre: "Autre titre" } });
    attendreEchec(await reclasserProfilsParIa(besoin.id, contexteDUn(bm), service, MAINTENANT));
    expect(recus.reclassement).toHaveLength(2);
  });

  it("lot I : zéro profil par les règles, Claude lit quand même les candidats de la base", async () => {
    const compte = await creerCompte("Orion Industrie");
    const besoin = await db.besoin.create({
      data: { titre: "Introuvable", compteId: compte.id, competences: `rien${marqueEnLettres()}`, entite: "mistral" },
    });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    // Base vide : refus clair, aucun appel.
    expect(attendreEchec(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT)).message).toContain("Aucun candidat");
    expect(recus.reclassement).toHaveLength(0);

    await creerCandidatEnBase({ nom: "Martin", competences: "Java", statut: "EN_PROCESS" });
    expect(attendreReussite(await lireCorrespondancesTotal(besoin.id, fondateur))).toBe(0);
    attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));
    expect(recus.reclassement[0].profils).toHaveLength(1);
  });

  it("refuse tant que Claude n'est pas activé pour les profils", async () => {
    const { besoin } = await besoinAvecProfils();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });
    attendreEchec(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));
    expect(recus.reclassement).toHaveLength(0);
  });
});

describe("analyse de réunion et actualités : supprimées (08/12/2026)", () => {
  it("ne sont plus des usages de Claude : la bascule refuse, rien n'est journalisé", async () => {
    poserLaCle();
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    for (const usage of ["REUNIONS", "ACTUALITES"]) {
      attendreEchec(await basculerClaude({ usage: usage as "DOSSIER", actif: true }, contexteDUn(louis)));
    }
    expect(await db.journalModification.count({ where: { champ: { in: ["claudeReunionsActif", "claudeActualitesActif"] } } })).toBe(0);
  });
});

describe("la transcription d'un appel Flunter ne part jamais chez Claude (15/12/2026)", () => {
  // Décision de Louis : la transcription et son résumé sont désormais GARDÉS
  // sur l'échange (règle 25). Ils sont portés par un échange, donc rangés
  // avec les commentaires, que Claude ne reçoit jamais (règle 60). Ces tests
  // posent un repère dans une transcription et vérifient qu'il ne sort pas.
  const REPERE = "TRANSCRIPTION-FLUNTER-REPERE";

  it("ni dans le dossier de compétences", async () => {
    const { bm, candidat } = await candidatAvecCv();
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel Flunter (2 min)",
        dateActivite: MAINTENANT,
        candidatId: candidat.id,
        transcriptFlunter: `${REPERE} — elle maîtrise Python`,
        resumeTranscriptFlunter: `${REPERE} résumé`,
      },
    });
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeDossierActif: true });

    attendreReussite(await redigerDossierParIa({ candidatId: candidat.id }, contexteDUn(bm), service, MAINTENANT));
    expect(JSON.stringify(recus.dossier)).not.toContain(REPERE);
  });

  it("ni dans la recherche de profils, même quand elle porte la compétence cherchée", async () => {
    const marque = marqueEnLettres();
    const competence = `zorg${marque}`;
    const compte = await creerCompte(`Orbite ${marque}`);
    const besoin = await db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id, competences: competence, entite: "mistral" } });
    const candidat = await creerCandidatEnBase({ nom: `Vidal${marque}`, competences: competence, statut: "EN_PROCESS" });
    const cv = await joindreDocument(candidat.id, "CV");
    await db.document.update({ where: { id: cv.id }, data: { texteCv: `${competence} depuis 2019` } });
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel Flunter (3 min)",
        dateActivite: MAINTENANT,
        candidatId: candidat.id,
        transcriptFlunter: `${REPERE} ${competence} cinq ans`,
        resumeTranscriptFlunter: `${REPERE} ${competence}`,
      },
    });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const { service, recus } = fauxClaude();
    poserLaCle();
    await reglages({ claudeProfilsActif: true });

    attendreReussite(await reclasserProfilsParIa(besoin.id, contexteDUn(fondateur), service, MAINTENANT));
    const envoye = JSON.stringify(recus.reclassement);
    expect(envoye).toContain(competence); // le CV est bien parti…
    expect(envoye).not.toContain(REPERE); // … la transcription, jamais.
  });

  it("le code qui prépare un envoi à Claude ne nomme jamais ces colonnes", () => {
    const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const fichiers = [
      ...readdirSync("src/lib/ia").map((f) => path.join("src/lib/ia", f)),
      "src/lib/services/ia.ts",
      "src/lib/recherche-profils.ts",
      "src/lib/services/positionnements.ts",
      "src/lib/services/dossier-competences.ts",
    ];
    for (const fichier of fichiers) {
      expect(sansCommentaires(readFileSync(fichier, "utf8")), fichier).not.toMatch(/transcriptFlunter|resumeTranscriptFlunter/);
    }
    expect(sansCommentaires("const t = a.transcriptFlunter; // lu")).toMatch(/transcriptFlunter/);
  });
});
