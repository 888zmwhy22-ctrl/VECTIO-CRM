/**
 * =============================================================================
 *  Service — Initialiser la production (décision du 25/11/2026)
 * =============================================================================
 *  LA PRODUCTION DÉMARRE VIDE. La base réelle du Mac n'est PAS copiée en
 *  ligne (décision de Louis du 25/11/2026) : le jour J, la mise en production
 *  applique les migrations, puis cette fonction, lancée une seule fois, ouvre
 *  la base à son premier utilisateur. Tout le reste — collaborateurs,
 *  organigramme, barèmes, objectifs — se crée ensuite à l'écran, par les
 *  services ordinaires, avec leurs droits et leur journal.
 *
 *  CE QU'ELLE N'ÉCRIT PAS, et c'est voulu : les données de départ (sociétés,
 *  agence VECTIO, sept habilitations, postes, réglages du pilotage, grille
 *  d'évaluation, modèle de bilan) sont POSÉES PAR LES MIGRATIONS, et les
 *  réglages sans ligne ont leur valeur par défaut dans le code (qualité,
 *  calendrier). Les recréer ici en ferait une seconde source, qui finirait par
 *  différer de la première. Elle les VÉRIFIE, et refuse s'il en manque un :
 *  c'est le signe que les migrations n'ont pas toutes été appliquées.
 *
 *  SA SEULE ÉCRITURE passe par `ouvrirLePremierAcces` (premier-acces.ts), qui
 *  reste la seule fonction du CRM à écrire sans `Contexte` (règle 10) : elle
 *  crée le compte fondateur, rattaché au Groupe, et le journalise.
 *
 *  UNE SEULE FOIS : elle refuse dès que la base a un utilisateur, quel qu'il
 *  soit — actif, désactivé ou anonymisé. Une base qui a déjà vécu ne
 *  s'initialise pas ; pour rouvrir un accès perdu, c'est `creer-fondateur
 *  --rouvrir` (EXPLOITATION, section 5).
 *
 *  Comme `ouvrirLePremierAcces`, elle reste HORS du catalogue d'API (règle
 *  22) : derrière un jeton, elle ouvrirait une base à n'importe qui.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { POSTES_INITIAUX } from "@/lib/postes";
import { echecEtat, reussite, type ResultatService } from "@/lib/services/contexte";
import { ouvrirLePremierAcces, type OuvertureDuPremierAcces } from "@/lib/services/premier-acces";

export type ControleDeDepart = {
  libelle: string;
  ok: boolean;
  /** Ce qui a été trouvé, ou ce qui manque : la commande l'affiche tel quel. */
  detail: string;
};

/** Les sociétés posées par la migration du lot 9d (`20261105160000_societes`). */
const SOCIETES_DE_DEPART = ["groupe", "mistral", "consulting"];

/** Les postes posés par la migration du lot « Variable », tels que le code les connaît. */
// Lot B : seul le Business Manager a un variable ; les autres postes sont
// archivés par la migration `variable_business_manager`.
const POSTES_DE_DEPART = POSTES_INITIAUX.map((poste) => poste.code).filter((code) => code === "BUSINESS_MANAGER");

function manquants(attendus: readonly string[], trouves: readonly string[]): string[] {
  return attendus.filter((code) => !trouves.includes(code));
}

/**
 * Ce que les migrations doivent avoir posé dans une base neuve. LECTURE
 * SEULE : rien n'est écrit, quel que soit le résultat.
 */
export async function verifierLesDonneesDeDepart(): Promise<ControleDeDepart[]> {
  const [societes, agence, habilitations, postes, pilotage, qualite, grilles, modeles] = await Promise.all([
    db.societe.findMany({ select: { code: true, couvreLeGroupe: true } }),
    db.agence.findFirst({ where: { nom: "VECTIO", entite: "groupe" }, select: { id: true } }),
    db.habilitation.findMany({ where: { archiveLe: null }, select: { code: true } }),
    db.poste.findMany({ where: { archiveLe: null }, select: { code: true } }),
    db.parametresPilotage.count({ where: { id: "GENERAL" } }),
    db.parametresQualite.count({ where: { id: "GENERAL" } }),
    db.grilleEvaluation.count(),
    db.modeleBilan.count(),
  ]);

  const codesSocietes = societes.map((societe) => societe.code);
  const societesManquantes = manquants(SOCIETES_DE_DEPART, codesSocietes);
  const groupe = societes.some((societe) => societe.couvreLeGroupe);
  const codesHabilitations = habilitations.flatMap((habilitation) => (habilitation.code ? [habilitation.code] : []));
  const habilitationsManquantes = manquants(
    HABILITATIONS_INITIALES.map((habilitation) => habilitation.code),
    codesHabilitations,
  );
  const postesManquants = manquants(POSTES_DE_DEPART, postes.map((poste) => poste.code));

  return [
    {
      libelle: "Sociétés",
      ok: societesManquantes.length === 0 && groupe,
      detail:
        societesManquantes.length === 0 && groupe
          ? SOCIETES_DE_DEPART.join(", ")
          : `manque : ${[...societesManquantes, ...(groupe ? [] : ["la société qui couvre le Groupe"])].join(", ")}`,
    },
    {
      libelle: "Agence de départ",
      ok: agence !== null,
      detail: agence ? "VECTIO, rattachée au Groupe" : "manque : l'agence VECTIO du Groupe",
    },
    {
      libelle: "Habilitations",
      ok: habilitationsManquantes.length === 0,
      detail:
        habilitationsManquantes.length === 0
          ? `${HABILITATIONS_INITIALES.length} habilitations livrées`
          : `manque : ${habilitationsManquantes.join(", ")}`,
    },
    {
      libelle: "Postes",
      ok: postesManquants.length === 0,
      detail: postesManquants.length === 0 ? `${POSTES_DE_DEPART.length} postes` : `manque : ${postesManquants.join(", ")}`,
    },
    // Les réglages ont leur valeur par défaut dans le CODE quand leur ligne
    // manque (`lireReglagesPilotage`, `lireDelaisEntretien`…) : l'absence
    // n'est pas un manque, on dit seulement laquelle des deux vaut.
    {
      libelle: "Réglages du pilotage",
      ok: true,
      detail: pilotage === 1 ? "ligne de départ posée par la migration" : "valeurs par défaut du code",
    },
    {
      libelle: "Réglages qualité",
      ok: true,
      detail: qualite === 1 ? "réglés" : "valeurs par défaut du code",
    },
    {
      libelle: "Grille d'évaluation des prestataires",
      ok: grilles > 0,
      detail: grilles > 0 ? "version 1" : "manque : la grille de départ",
    },
    {
      libelle: "Modèle de bilan annuel",
      ok: modeles > 0,
      detail: modeles > 0 ? "version 1" : "manque : le modèle de départ",
    },
  ];
}

export type InitialisationDeLaProduction = {
  controles: ControleDeDepart[];
  ouverture: OuvertureDuPremierAcces;
};

export async function initialiserLaProduction(
  entree: unknown,
): Promise<ResultatService<InitialisationDeLaProduction>> {
  // UNE SEULE FOIS, et dans une base qui n'a jamais servi.
  const utilisateurs = await db.utilisateur.count();
  if (utilisateurs > 0) {
    return echecEtat(
      `Cette base a déjà ${utilisateurs} utilisateur(s) : elle est initialisée, et rien n'a été écrit. Pour rouvrir un accès perdu : npm run creer-fondateur -- --rouvrir (docs/EXPLOITATION.md, section 5).`,
    );
  }

  const controles = await verifierLesDonneesDeDepart();
  const absents = controles.filter((controle) => !controle.ok);
  if (absents.length > 0) {
    return echecEtat(
      `Données de départ incomplètes (${absents.map((controle) => `${controle.libelle} : ${controle.detail}`).join(" ; ")}). Les migrations n'ont pas toutes été appliquées : lancez d'abord la mise en production, qui les applique. Rien n'a été écrit.`,
    );
  }

  const ouverture = await ouvrirLePremierAcces(entree);
  if (!ouverture.succes) return ouverture;
  return reussite({ controles, ouverture: ouverture.donnees });
}
