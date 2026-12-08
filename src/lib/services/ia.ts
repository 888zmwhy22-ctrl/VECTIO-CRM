/**
 * =============================================================================
 *  Service — la porte unique vers un service d'IA
 * =============================================================================
 *  TOUT APPEL À UNE IA PASSE PAR ICI, et y laisse une trace. Ce n'est pas un
 *  journal de confort : la contrainte du lot 6 est qu'aucune donnée ne parte
 *  vers un service d'IA sans autorisation explicite, et une autorisation
 *  qu'on ne peut pas VÉRIFIER ne vaut rien. La table `appels_ia` permet de
 *  répondre « voilà tout ce qui est parti, quand, pour quelle fiche, et à la
 *  demande de qui ».
 *
 *  Elle enregistre aussi les REFUS — y compris celui de l'adaptateur « aucun »
 *  quand rien n'est autorisé. Savoir que quelqu'un a essayé fait partie de ce
 *  qu'on veut pouvoir dire.
 *
 *  AUCUN CONTENU N'EST ENREGISTRÉ : ni transcription, ni résumé. On consigne
 *  ce qui est parti, pas ce qu'il y avait dedans. Le volume est dit en jetons,
 *  ce qui suffit à suivre l'usage et le coût sans conserver une seconde copie
 *  des paroles de qui que ce soit.
 * =============================================================================
 */

import { db } from "@/lib/db";
import {
  serviceIa,
  typeIa,
  type DemandeExtraction,
  type Extraction,
  type ServiceIa,
  type SourceActualite,
} from "@/lib/ia/extraction";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { preparerDemandeAssistant } from "@/lib/ia/assistant-compte";
import { schemaDemandeAssistant } from "@/lib/validations";
import { lireCartographie, lireScoreCompte } from "@/lib/services/intelligence-compte";
import { startOfMonth } from "date-fns";
import { coutEnMicrodollars, dollarsEnClair, etatDuPlafond, tarifDu, type EtatPlafond } from "@/lib/ia/tarifs";
import type { ConsommationIa } from "@/lib/ia/dossier";
import { intercontratsDabord, ordreSur, type ProfilAReclasser } from "@/lib/ia/reclassement";
import { commentairesPourIa, cvPourIa, nomsConnus } from "@/lib/recherche-profils";
import {
  besoinSansClient,
  fuitesDIdentite,
  pointsAVerifier,
  pseudonymiserCv,
  sansCoordonnees,
  type Dossier,
} from "@/lib/dossier-competences";
import { trigramme } from "@/lib/documents-mission";
import { lireSourcesDuDossier } from "@/lib/services/dossier-competences";
import { lireCorrespondances, SELECTION_TEXTES_LUS, STATUTS_TEXTES_LUS, textesLusDe } from "@/lib/services/positionnements";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import { aLaPermission } from "@/lib/services/droits";
import { formaterDate } from "@/lib/utils";
import { etatActivationClaude, LIBELLE_USAGE_CLAUDE, type UsageClaude } from "@/lib/services/activation-claude";

/** Vrai si un service d'IA est autorisé sur cette installation. */
export function iaAutorisee(): boolean {
  return typeIa() !== "aucun";
}


// -----------------------------------------------------------------------------
//  Lot 20 : le plafond du mois, et le coût de chaque appel
// -----------------------------------------------------------------------------

export type EtatConsommationIa = {
  /** Ce qui a été dépensé depuis le 1er du mois, en millionièmes de dollar. */
  consommeMicrodollars: number;
  plafondDollars: number;
  alerteDollars: number;
  etat: EtatPlafond;
};

/**
 * Où en est le mois : la SOMME des coûts consignés depuis le 1er, heure de
 * Paris (règle 36). Rien n'est stocké d'autre : le plafond se constate à
 * chaque appel, à la lecture (règle 20).
 */
export async function lireEtatPlafondIa(maintenant: Date = new Date()): Promise<EtatConsommationIa> {
  const [somme, parametres] = await Promise.all([
    db.appelIa.aggregate({ _sum: { coutMicrodollars: true }, where: { creeLe: { gte: startOfMonth(maintenant) } } }),
    lireParametresPilotage(),
  ]);
  const consommeMicrodollars = somme._sum.coutMicrodollars ?? 0;
  return {
    consommeMicrodollars,
    plafondDollars: parametres.plafondIaDollarsMois,
    alerteDollars: parametres.alerteIaDollarsMois,
    etat: etatDuPlafond(consommeMicrodollars, parametres.plafondIaDollarsMois, parametres.alerteIaDollarsMois),
  };
}

/**
 * L'état du mois pour un ÉCRAN : celui des appels à l'IA et Ma journée.
 * Réservé à qui lit le journal des appels — même règle que `listerAppelsIa`,
 * mais en LECTURE (`aLaPermission`) : Ma journée ne doit pas lever.
 */
export async function lireConsommationIa(contexte: Contexte, maintenant: Date = new Date()): Promise<EtatConsommationIa | null> {
  if (!aLaPermission(contexte, "GERER_UTILISATEURS")) return null;
  return lireEtatPlafondIa(maintenant);
}

/**
 * Pourquoi un appel ne part PAS, ou `null`. Le plafond vaut pour ce
 * qu'Anthropic FACTURE : l'adaptateur « aucun » refuse de lui-même, et un
 * faux service de test ne coûte rien. Un modèle sans tarif ne part pas,
 * sinon le plafond ne tiendrait plus.
 */
async function refusAvantAppel(outil: ServiceIa, maintenant: Date, usage: UsageClaude | null): Promise<string | null> {
  if (outil.fournisseur !== "anthropic") return null;
  // Lot 20 bis : poser la clé n'allume rien. Chaque usage attend sa bascule
  // (Administration › IA) ; un adaptateur Anthropic suppose déjà la clé, on
  // ne lit donc que la bascule.
  if (usage) {
    const { bascules } = await etatActivationClaude();
    const cle = { DOSSIER: "dossier", PROFILS: "profils", REUNIONS: "reunions", ACTUALITES: "actualites" } as const;
    if (!bascules[cle[usage]]) {
      return `Claude n'est pas activé pour ${LIBELLE_USAGE_CLAUDE[usage]} : Administration › IA.`;
    }
  }
  if (!tarifDu(outil.modele)) {
    return `Le modèle « ${outil.modele} » n'a pas de tarif dans le CRM : sans lui, le plafond mensuel ne tiendrait plus. Ajoutez-le à src/lib/ia/tarifs.ts.`;
  }
  const etat = await lireEtatPlafondIa(maintenant);
  if (etat.etat === "ATTEINT") {
    return `Le plafond mensuel des appels à Claude (${etat.plafondDollars} $) est atteint : ${dollarsEnClair(etat.consommeMicrodollars)} depuis le 1er. Il se relève dans Réglages du pilotage.`;
  }
  return null;
}

type Trace = { sujet: string; objet: string | null; objetId: string | null };

/** La ligne de `appels_ia`, réussie ou non, avec son coût quand des jetons ont été facturés. */
async function consigner(
  trace: Trace,
  contexte: Contexte,
  outil: ServiceIa,
  depart: number,
  resultat: { succes: boolean; message?: string; consommation?: ConsommationIa | null } & Partial<ConsommationIa>,
) {
  const consommation: ConsommationIa | null = resultat.succes
    ? {
        jetonsEntree: resultat.jetonsEntree ?? 0,
        jetonsSortie: resultat.jetonsSortie ?? 0,
        jetonsLectureCache: resultat.jetonsLectureCache ?? null,
        jetonsEcritureCache: resultat.jetonsEcritureCache ?? null,
      }
    : (resultat.consommation ?? null);
  const coutMicrodollars = consommation ? coutEnMicrodollars(outil.modele, consommation) : null;
  await db.appelIa.create({
    data: {
      ...trace,
      demandeParId: contexte.utilisateurId,
      fournisseur: outil.fournisseur,
      modele: outil.modele,
      jetonsEntree: consommation?.jetonsEntree ?? null,
      jetonsSortie: consommation?.jetonsSortie ?? null,
      coutMicrodollars,
      dureeMs: Date.now() - depart,
      succes: resultat.succes,
      message: resultat.succes ? null : (resultat.message ?? null),
    },
  });
  // Lot « Recherche de profils par l'IA » : le coût de CET appel, pour l'écran.
  return { coutMicrodollars };
}

export type DemandeAnalyse = DemandeExtraction & {
  /** Fiche concernée, pour retrouver l'appel depuis elle. */
  objet?: string;
  objetId?: string;
};

/**
 * Analyse une transcription, et consigne l'appel.
 *
 * `service` est injectable : les tests tournent contre un faux service d'IA,
 * sans clé ni réseau, comme pour Microsoft Graph.
 */
export async function analyserTranscription(
  demande: DemandeAnalyse,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<Extraction>> {
  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Analyse d'une transcription de réunion", objet: demande.objet ?? null, objetId: demande.objetId ?? null };
  const refus = await refusAvantAppel(outil, maintenant, "REUNIONS");
  if (refus) {
    await consigner(trace, contexte, outil, depart, { succes: false, message: refus });
    return echec(refus);
  }

  const resultat = await outil.extraireDUneReunion({
    // Même envoi minimal que le dossier (lot 20 bis) : ni email, ni numéro,
    // ni profil en ligne de quiconque parle dans la réunion.
    transcription: sansCoordonnees(demande.transcription),
    sujet: demande.sujet,
    compte: demande.compte,
  });

  await consigner(trace, contexte, outil, depart, resultat);

  return resultat.succes ? reussite(resultat.extraction) : echec(resultat.message);
}

export type Actualites = { compte: string; texte: string; sources: SourceActualite[] };

/**
 * Cherche les dernières nouvelles publiques d'une entreprise, et consigne
 * l'appel.
 *
 * LE SERVICE LIT LA FICHE LUI-MÊME : l'appelant ne fournit qu'un identifiant,
 * et ne choisit donc pas ce qui sort du CRM. Ce qui part est le nom de
 * l'entreprise, son site et son secteur — rien d'autre, et surtout aucun
 * besoin, contact ni chiffre.
 *
 * MÊME PORTE, MÊME TRACE que l'analyse d'une réunion : la fonction est
 * courte, mais la faire passer ailleurs reviendrait à ouvrir une seconde
 * sortie du CRM, qu'il faudrait surveiller aussi.
 */
export async function chercherActualites(
  entree: { compteId: string },
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<Actualites>> {
  // Une recherche sans demandeur ne pourrait être rattachée à personne dans le
  // journal des appels : c'est précisément ce que ce journal sert à éviter.
  if (!contexte.utilisateurId) {
    return echecDroit("Déclarez qui vous êtes avant de lancer une recherche.");
  }

  const compte = await db.compte.findUnique({
    where: { id: entree.compteId },
    select: { nom: true, siteWeb: true, secteur: true },
  });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Recherche d'actualités d'une entreprise", objet: "COMPTE", objetId: entree.compteId };
  const refus = await refusAvantAppel(outil, maintenant, "ACTUALITES");
  if (refus) {
    await consigner(trace, contexte, outil, depart, { succes: false, message: refus });
    return echec(refus);
  }

  const resultat = await outil.actualitesDuCompte({
    compte: compte.nom,
    siteWeb: compte.siteWeb,
    secteur: compte.secteur,
  });

  await consigner(trace, contexte, outil, depart, resultat);

  return resultat.succes
    ? reussite({ compte: compte.nom, texte: resultat.texte, sources: resultat.sources })
    : echec(resultat.message);
}

export type AppelIaListe = {
  id: string;
  sujet: string;
  objet: string | null;
  objetId: string | null;
  fournisseur: string;
  modele: string;
  jetonsEntree: number | null;
  jetonsSortie: number | null;
  coutMicrodollars: number | null;
  dureeMs: number | null;
  succes: boolean;
  message: string | null;
  creeLe: Date;
  demandePar: { prenom: string; nom: string } | null;
};

/**
 * Les derniers appels, pour l'écran d'administration.
 *
 * Réservé à l'administration : c'est une donnée d'exploitation, et surtout la
 * preuve de ce qui est sorti du CRM. Le droit est vérifié ICI, comme partout
 * ailleurs (règle 15), et non laissé à l'écran.
 */
export async function listerAppelsIa(
  contexte: Contexte,
  limite = 100,
): Promise<ResultatService<AppelIaListe[]>> {
  const refus = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refus) return refus;

  const appels = await db.appelIa.findMany({
    orderBy: { creeLe: "desc" },
    take: limite,
    select: {
      id: true,
      sujet: true,
      objet: true,
      objetId: true,
      fournisseur: true,
      modele: true,
      jetonsEntree: true,
      jetonsSortie: true,
      coutMicrodollars: true,
      dureeMs: true,
      succes: true,
      message: true,
      creeLe: true,
      demandePar: { select: { prenom: true, nom: true } },
    },
  });

  return reussite(appels);
}

// -----------------------------------------------------------------------------
//  Lot « Intelligence de compte » : l'assistant de compte (IC5)
// -----------------------------------------------------------------------------

/**
 * Demande à l'assistant un résumé du compte, une réponse sur sa carte, ou des
 * suggestions de prochaine action.
 *
 * TROIS VERROUS, et il faut les trois : l'interrupteur `ASSISTANT_COMPTE`
 * (éteint en recette et en production), un service d'IA autorisé
 * (`IA_FOURNISSEUR`), et un adaptateur qui sache répondre — aucun ne le sait
 * aujourd'hui. Un refus est CONSIGNÉ comme un appel : savoir que quelqu'un a
 * essayé fait partie de ce qu'on veut pouvoir dire (règle 23).
 *
 * CE QUI PARTIRAIT est construit par `preparerDemandeAssistant` : le nom et
 * le secteur du compte, la carte sans aucun nom de personne, les raisons du
 * score. Aucune donnée de candidat ni de consultant — le type n'en a pas.
 */
export async function assisterSurUnCompte(
  compteId: string,
  entree: unknown,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ texte: string }>> {
  const eteinte = refusFonctionEteinte("ASSISTANT_COMPTE") ?? refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaDemandeAssistant.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant d'interroger l'assistant.");

  // La carte et le score se lisent avec les droits de qui demande : on
  // n'envoie rien de ce qu'il ne pourrait pas voir.
  const [carte, score, compte] = await Promise.all([
    lireCartographie(compteId, contexte),
    lireScoreCompte(compteId, contexte),
    db.compte.findUnique({ where: { id: compteId }, select: { nom: true, secteur: true, statut: true } }),
  ]);
  if (!carte.succes) return carte;
  if (!score.succes) return score;
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  const demande = preparerDemandeAssistant({
    question: analyse.data.question,
    texte: analyse.data.texte,
    compte,
    places: carte.donnees.comptes.flatMap((c) =>
      c.directions.flatMap((d) => d.personnes.map((p) => ({ familleDirection: p.familleDirection, roleInfluence: p.roleInfluence, niveau: p.niveau }))),
    ),
    trous: carte.donnees.trous,
    score: score.donnees.score,
  });

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Assistant de compte", objet: "COMPTE", objetId: compteId };
  const refus = await refusAvantAppel(outil, maintenant, null);
  const resultat = refus
    ? { succes: false as const, message: refus }
    : outil.assisterSurUnCompte
      ? await outil.assisterSurUnCompte(demande)
      : { succes: false as const, message: "Ce service d'IA ne sait pas encore assister sur un compte." };

  await consigner(trace, contexte, outil, depart, resultat);

  return resultat.succes ? reussite({ texte: resultat.texte }) : echec(resultat.message);
}

// -----------------------------------------------------------------------------
//  Lot 20 : Claude rédige le dossier de compétences
// -----------------------------------------------------------------------------

export type DossierRedige = {
  dossier: Dossier;
  aVerifier: string[];
  pitch: string;
  intitule: string;
};

/** « décembre 2026 » : l'ancienneté se compte jusqu'à aujourd'hui. */
function moisEnClair(maintenant: Date): string {
  return maintenant.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

/**
 * Le dossier rédigé par Claude, selon le guide de Louis. RIEN N'EST ÉCRIT :
 * le résultat remplace le brouillon de l'écran de relecture, que le BM
 * corrige avant de générer (règle 24) — la génération repasse par
 * `genererDossierCompetences`, qui revérifie l'anonymat.
 *
 * CE QUI PART : le texte du CV PSEUDONYMISÉ (`pseudonymiserCv` : ni nom, ni
 * email, ni numéro, ni profil en ligne, ni adresse) et le besoin choisi SANS
 * le nom du client. Rien d'autre de la fiche. Rien n'est gardé : ni le CV
 * envoyé, ni la réponse — seule la ligne de `appels_ia`, sans contenu.
 *
 * UN ÉCHEC N'EST PAS UNE PANNE : refus, plafond, délai dépassé, réponse
 * illisible — l'écran garde la lecture par les règles et dit pourquoi.
 */
export async function redigerDossierParIa(
  entree: unknown,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<DossierRedige>> {
  if (!(await etatActivationClaude()).dossier) {
    return echecEtat("Claude n'est pas activé pour le dossier de compétences : Administration › IA.");
  }
  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant de faire appel à Claude.");

  const sources = await lireSourcesDuDossier(entree, contexte);
  if (!sources.succes) return sources;
  const { candidat, besoin, texteBesoin, texteCv } = sources.donnees;
  const code = trigramme(candidat.prenom, candidat.nom);

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Rédaction d'un dossier de compétences", objet: "CANDIDAT", objetId: candidat.id };
  const refus = await refusAvantAppel(outil, maintenant, "DOSSIER");
  const resultat = refus
    ? { succes: false as const, message: refus }
    : outil.redigerDossier
      ? await outil.redigerDossier({
          cv: pseudonymiserCv(texteCv, candidat, code),
          besoin: texteBesoin && besoin ? besoinSansClient(texteBesoin, besoin.compte.nom) : null,
          trigramme: code,
          aujourdHui: moisEnClair(maintenant),
        })
      : { succes: false as const, message: "Ce service d'IA ne sait pas rédiger un dossier." };
  await consigner(trace, contexte, outil, depart, resultat);
  if (!resultat.succes) return echec(resultat.message);

  const ia = resultat.dossier;
  const dossier: Dossier = {
    trigramme: code,
    poste: ia.poste.trim(),
    anneesExperience: ia.anneesExperience?.trim() || null,
    competences: ia.competences.map((ligne) => ligne.trim()).filter(Boolean),
    langues: ia.langues.map((l) => ({ langue: l.langue.trim(), niveau: l.niveau?.trim() || null })).filter((l) => l.langue),
    formations: ia.formations
      .map((f) => ({ annee: f.annee?.trim() || null, diplome: f.diplome.trim(), etablissement: f.etablissement?.trim() || null }))
      .filter((f) => f.diplome),
    experiences: ia.experiences.map((e) => ({
      periode: e.periode.trim(),
      // Le guide le veut, et le CRM ne le confie pas au modèle.
      entreprise: e.entreprise.trim().toLocaleUpperCase("fr-FR"),
      titre: e.titre.trim(),
      contexte: e.contexte?.trim() || null,
      missions: e.missions.map((m) => m.trim()).filter(Boolean),
      environnement: null,
    })),
  };
  const pitch = ia.pitch.trim();
  const fuites = fuitesDIdentite(dossier, candidat);
  const fuitePitch = fuitesDIdentite({ ...dossier, poste: pitch, anneesExperience: null, competences: [], langues: [], formations: [], experiences: [] }, candidat);
  return reussite({
    dossier,
    pitch,
    intitule: besoin?.titre ?? (ia.intitule.trim() || dossier.poste),
    aVerifier: [
      ...fuites.map((ou) => `Le nom ou les coordonnées du candidat apparaissent dans ${ou} : à retirer, sinon le dossier est refusé.`),
      ...(fuitePitch.length > 0 ? ["Le nom ou les coordonnées du candidat apparaissent dans le texte de présentation : à retirer avant de l'envoyer."] : []),
      ...ia.langues.filter((l) => l.niveauEstime && l.niveau).map((l) => `${l.langue} : niveau « ${l.niveau} » estimé par Claude, le CV ne le précise pas.`),
      ...pointsAVerifier(dossier),
      ...ia.remarques.map((r) => r.trim()).filter(Boolean),
    ],
  });
}

// -----------------------------------------------------------------------------
//  Lot 20 : Claude reclasse les profils d'un besoin
// -----------------------------------------------------------------------------

export type ProfilReclasse = { candidatId: string; raison: string | null };

/**
 * Les noms que le CRM connaît, à remplacer dans les commentaires avant
 * l'envoi : candidats, contacts et collaborateurs, archivés compris (un
 * commentaire ancien les cite encore), et tous les comptes. Lu à chaque
 * reclassement : un clic, pas une page.
 */
async function lireNomsConnus() {
  const [candidats, contacts, utilisateurs, comptes] = await Promise.all([
    db.candidat.findMany({ where: { anonymiseLe: null }, select: { prenom: true, nom: true } }),
    db.contact.findMany({ select: { prenom: true, nom: true } }),
    db.utilisateur.findMany({ select: { prenom: true, nom: true } }),
    db.compte.findMany({ select: { nom: true } }),
  ]);
  return nomsConnus([...candidats, ...contacts, ...utilisateurs], comptes.map((c) => c.nom));
}

/**
 * L'ordre de Claude sur la présélection (`lireCorrespondances`, quarante
 * profils au plus, les intercontrats d'abord). RIEN N'EST ÉCRIT NI GARDÉ :
 * l'écran montre l'ordre tant qu'il est ouvert, le calcul reste celui de la
 * carte, de Ma journée et de l'API.
 *
 * CE QUI PART : le besoin sans le nom du client, et pour chaque profil un
 * NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 * disponibilité et les raisons du calcul. Pour un candidat EN PROCESS ou un
 * consultant EN INTERCONTRAT, aussi un extrait de son CV (pseudonymisé, sans
 * montant) et de ses commentaires (sans coordonnées ni montant, les personnes
 * et entreprises connues remplacées — `src/lib/recherche-profils.ts`). Jamais
 * un nom ni une rémunération.
 *
 * LES INTERCONTRATS RESTENT EN TÊTE, quoi que Claude réponde
 * (`intercontratsDabord`). Le coût de l'appel revient avec l'ordre.
 */
export async function reclasserProfilsParIa(
  besoinId: string,
  contexte: Contexte,
  service?: ServiceIa,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ profils: ProfilReclasse[]; cout: string | null }>> {
  const eteinte = refusFonctionEteinte("CORRESPONDANCE_BESOIN");
  if (eteinte) return eteinte;
  if (!(await etatActivationClaude()).profils) {
    return echecEtat("Claude n'est pas activé pour la détection des profils : Administration › IA.");
  }
  if (!contexte.utilisateurId) return echecDroit("Déclarez qui vous êtes avant de faire appel à Claude.");

  // Les droits sont ceux de la carte : un besoin qu'on ne voit pas est introuvable.
  const correspondances = await lireCorrespondances(besoinId, contexte, maintenant);
  if (!correspondances.succes) return correspondances;
  const profils = correspondances.donnees.profils;
  if (profils.length < 2) return echec("Il faut au moins deux profils pour les reclasser.");

  const [besoin, fiches, noms] = await Promise.all([
    db.besoin.findUnique({
      where: { id: besoinId },
      select: { titre: true, description: true, competences: true, seniorite: true, compte: { select: { nom: true } } },
    }),
    db.candidat.findMany({
      where: { id: { in: profils.map((p) => p.candidat.id) } },
      select: { id: true, prenom: true, nom: true, statut: true, competences: true, anneesExperience: true, ...SELECTION_TEXTES_LUS },
      orderBy: { id: "asc" },
    }),
    lireNomsConnus(),
  ]);
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
  const parId = new Map(fiches.map((f) => [f.id, f]));

  const aReclasser: ProfilAReclasser[] = profils.map((p, index) => {
    const fiche = parId.get(p.candidat.id);
    const intercontrat = p.intercontrat !== null;
    // Le CV et les commentaires : en process ou en intercontrat seulement.
    const lit = fiche && (intercontrat || (STATUTS_TEXTES_LUS as readonly string[]).includes(fiche.statut));
    const textes = lit ? textesLusDe(fiche) : null;
    const code = fiche ? trigramme(fiche.prenom, fiche.nom) : "";
    return {
      numero: index + 1,
      titre: p.candidat.titre,
      seniorite: p.candidat.seniorite,
      competences: fiche?.competences ?? null,
      anneesExperience: fiche?.anneesExperience ?? null,
      disponibilite:
        p.candidat.disponibleLe && p.candidat.disponibleLe > maintenant ? `à partir du ${formaterDate(p.candidat.disponibleLe)}` : "disponible",
      intercontrat,
      raisons: p.raisons,
      cv: textes && fiche ? cvPourIa(textes.cv, fiche, code) : null,
      commentaires: textes && fiche ? commentairesPourIa(textes.commentaires, fiche, code, noms) : null,
    };
  });
  const texteBesoin = besoinSansClient(
    [besoin.titre, besoin.seniorite ? `Séniorité : ${besoin.seniorite}` : "", besoin.description ?? "", besoin.competences ? `Compétences : ${besoin.competences}` : ""]
      .filter(Boolean)
      .join("\n"),
    besoin.compte.nom,
  );

  const outil = service ?? (await serviceIa());
  const depart = Date.now();
  const trace = { sujet: "Reclassement des profils d'un besoin", objet: "BESOIN", objetId: besoinId };
  const refus = await refusAvantAppel(outil, maintenant, "PROFILS");
  const resultat = refus
    ? { succes: false as const, message: refus }
    : outil.reclasserProfils
      ? await outil.reclasserProfils({ besoin: texteBesoin, profils: aReclasser })
      : { succes: false as const, message: "Ce service d'IA ne sait pas reclasser des profils." };
  const { coutMicrodollars } = await consigner(trace, contexte, outil, depart, resultat);
  if (!resultat.succes) return echec(resultat.message);

  const ordre = intercontratsDabord(
    ordreSur(aReclasser.map((p) => p.numero), resultat.reclassement),
    (numero) => aReclasser[numero - 1].intercontrat,
  );
  return reussite({
    profils: ordre.map(({ numero, raison }) => ({ candidatId: profils[numero - 1].candidat.id, raison })),
    cout: coutMicrodollars === null ? null : dollarsEnClair(coutMicrodollars),
  });
}
