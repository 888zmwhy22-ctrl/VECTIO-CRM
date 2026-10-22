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
} from "@/lib/ia/extraction";
import { echec, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";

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
