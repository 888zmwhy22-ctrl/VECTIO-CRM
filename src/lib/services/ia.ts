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

/** Vrai si un service d'IA est autorisé sur cette installation. */
export function iaAutorisee(): boolean {
  return typeIa() !== "aucun";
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
): Promise<ResultatService<Extraction>> {
  const outil = service ?? (await serviceIa());
  const depart = Date.now();

  const resultat = await outil.extraireDUneReunion({
    transcription: demande.transcription,
    sujet: demande.sujet,
    compte: demande.compte,
  });

  await db.appelIa.create({
    data: {
      sujet: "Analyse d'une transcription de réunion",
      objet: demande.objet ?? null,
      objetId: demande.objetId ?? null,
      demandeParId: contexte.utilisateurId,
      fournisseur: outil.fournisseur,
      modele: outil.modele,
      jetonsEntree: resultat.succes ? resultat.jetonsEntree : null,
      jetonsSortie: resultat.succes ? resultat.jetonsSortie : null,
      dureeMs: Date.now() - depart,
      succes: resultat.succes,
      message: resultat.succes ? null : resultat.message,
    },
  });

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

  const resultat = await outil.actualitesDuCompte({
    compte: compte.nom,
    siteWeb: compte.siteWeb,
    secteur: compte.secteur,
  });

  await db.appelIa.create({
    data: {
      sujet: "Recherche d'actualités d'une entreprise",
      objet: "COMPTE",
      objetId: entree.compteId,
      demandeParId: contexte.utilisateurId,
      fournisseur: outil.fournisseur,
      modele: outil.modele,
      jetonsEntree: resultat.succes ? resultat.jetonsEntree : null,
      jetonsSortie: resultat.succes ? resultat.jetonsSortie : null,
      dureeMs: Date.now() - depart,
      succes: resultat.succes,
      message: resultat.succes ? null : resultat.message,
    },
  });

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
  const resultat = outil.assisterSurUnCompte
    ? await outil.assisterSurUnCompte(demande)
    : { succes: false as const, message: "Ce service d'IA ne sait pas encore assister sur un compte." };

  await db.appelIa.create({
    data: {
      sujet: "Assistant de compte",
      objet: "COMPTE",
      objetId: compteId,
      demandeParId: contexte.utilisateurId,
      fournisseur: outil.fournisseur,
      modele: outil.modele,
      jetonsEntree: resultat.succes ? resultat.jetonsEntree : null,
      jetonsSortie: resultat.succes ? resultat.jetonsSortie : null,
      dureeMs: Date.now() - depart,
      succes: resultat.succes,
      message: resultat.succes ? null : resultat.message,
    },
  });

  return resultat.succes ? reussite({ texte: resultat.texte }) : echec(resultat.message);
}
