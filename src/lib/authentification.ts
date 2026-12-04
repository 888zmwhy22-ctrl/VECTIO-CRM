/**
 * =============================================================================
 *  Le mode d'authentification, et le refus de démarrer quand il est faux
 * =============================================================================
 *  Audit du 16/11/2026, défauts B2 et B3. Deux façons d'ouvrir le CRM à
 *  n'importe qui, et toutes les deux par une configuration — jamais par le
 *  code :
 *
 *    - B3 : `AUTHENTIFICATION` absente ou mal écrite (« Azure », une espace
 *      en trop) faisait passer la PRODUCTION en mode local, où un cookie non
 *      signé, écrit à la main, dit qui l'on est.
 *    - B2 : en mode `azure`, l'application croit l'en-tête
 *      `X-MS-CLIENT-PRINCIPAL`. App Service ne le retire des requêtes
 *      entrantes QUE si Easy Auth est actif. Sans Easy Auth, n'importe qui
 *      sur Internet s'annonçait comme le fondateur.
 *
 *  LA RÈGLE : un mode n'existe que s'il est écrit EXACTEMENT. « locale » est
 *  un choix explicite, jamais un défaut ; toute autre valeur, ou l'absence,
 *  ne laisse entrer personne et arrête le processus au démarrage, comme le
 *  fuseau horaire (`src/lib/fuseau.ts`). Une application qui refuse de
 *  démarrer se voit dans la minute ; une application ouverte, jamais.
 *
 *  Ce fichier n'importe rien de Next : `src/instrumentation.ts` et le
 *  middleware l'appellent tous les deux, et les tests le lisent sans serveur.
 * =============================================================================
 */

import { decoderPrincipal } from "@/lib/principal-client";

/** La valeur posée par l'infrastructure (`infra/main.bicep`). */
export const AUTHENTIFICATION_ENTRA = "azure";

/** La valeur du poste de développement — à écrire, jamais supposée. */
export const AUTHENTIFICATION_LOCALE = "locale";

export type ModeAuthentification = typeof AUTHENTIFICATION_ENTRA | typeof AUTHENTIFICATION_LOCALE;

type Environnement = Partial<Record<string, string | undefined>>;

/**
 * Le mode, s'il est écrit exactement ; `null` sinon. Aucune tolérance de casse
 * ni d'espace : une valeur qu'on « corrige » en silence est une valeur que
 * personne ne relit.
 */
export function modeAuthentification(env: Environnement = process.env): ModeAuthentification | null {
  const valeur = env.AUTHENTIFICATION;
  if (valeur === AUTHENTIFICATION_ENTRA || valeur === AUTHENTIFICATION_LOCALE) return valeur;
  return null;
}

/**
 * Vrai quand Easy Auth est actif devant l'application. App Service pose
 * lui-même `WEBSITE_AUTH_ENABLED=True` dans l'environnement du site quand
 * l'authentification de la plate-forme est activée : c'est la seule preuve,
 * vue de l'intérieur, que l'en-tête d'identité a été écrit par Azure et non
 * par l'appelant.
 */
export function easyAuthActif(env: Environnement = process.env): boolean {
  return (env.WEBSITE_AUTH_ENABLED ?? "").toLowerCase() === "true";
}

/**
 * Pourquoi l'application ne doit pas démarrer, ou `null` si tout va bien.
 * Chaque message dit quoi corriger, et où.
 */
export function refusAuthentification(env: Environnement = process.env): string | null {
  const brute = env.AUTHENTIFICATION;
  const mode = modeAuthentification(env);
  const enProduction = env.NODE_ENV === "production";

  if (mode === null) {
    return [
      brute === undefined || brute === ""
        ? "VECTIO CRM refuse de démarrer : la variable AUTHENTIFICATION n'est pas renseignée."
        : `VECTIO CRM refuse de démarrer : AUTHENTIFICATION vaut « ${brute} », qui n'est pas une valeur reconnue.`,
      `Valeurs possibles, exactement : « ${AUTHENTIFICATION_ENTRA} » (en ligne, posé par infra/main.bicep)`,
      `ou « ${AUTHENTIFICATION_LOCALE} » (poste de développement, dans .env).`,
      "Le mode local n'est jamais un défaut : il laisse chacun choisir son identité.",
    ].join("\n");
  }

  if (enProduction && mode !== AUTHENTIFICATION_ENTRA) {
    return [
      `VECTIO CRM refuse de démarrer : AUTHENTIFICATION vaut « ${mode} » alors que NODE_ENV vaut « production ».`,
      "Le mode local laisse chacun choisir son identité par un cookie : il n'a pas sa place dans",
      `une version de production. En ligne, la valeur est « ${AUTHENTIFICATION_ENTRA} » (infra/main.bicep).`,
      "Pour essayer la version construite sur le poste, voir docs/EXPLOITATION.md (« Tester la version construite »).",
    ].join("\n");
  }

  if (mode === AUTHENTIFICATION_ENTRA && !easyAuthActif(env)) {
    return [
      "VECTIO CRM refuse de démarrer : AUTHENTIFICATION vaut « azure », mais l'authentification",
      "d'App Service (Easy Auth) n'est pas active — WEBSITE_AUTH_ENABLED ne vaut pas « True ».",
      "Sans elle, l'en-tête d'identité que lit le CRM peut être écrit par n'importe qui.",
      "Remède : déployer l'inscription Entra ID (identifiantClientEntra, infra/main.bicep), qui active Easy Auth.",
    ].join("\n");
  }

  return null;
}

/** Appelé une fois au démarrage du serveur : un mauvais réglage arrête le processus. */
export function exigerUneAuthentificationSure(): void {
  const refus = refusAuthentification();
  if (!refus) return;
  console.error(refus);
  process.exit(1);
}

/** Les seules adresses servies sans identité : celles qu'Easy Auth laisse passer. */
const ADRESSES_PUBLIQUES = new Set(["/sante"]);

/**
 * Les adresses où une identité NON ADMISE passe quand même (`identiteNonAdmise`,
 * `src/proxy.ts`) : la sonde, et en local l'écran de connexion — sans lui, un
 * cookie qui désigne une fiche désactivée enfermerait le poste dehors. En
 * ligne, `/connexion` renvoie sur l'accueil, qui refuse. Pure : les tests la
 * lisent sans serveur.
 */
export function verifierLAdmission(mode: ModeAuthentification | null, chemin: string): boolean {
  if (ADRESSES_PUBLIQUES.has(chemin)) return false;
  if (mode === AUTHENTIFICATION_LOCALE && (chemin === "/connexion" || chemin.startsWith("/connexion/"))) return false;
  return true;
}

/**
 * Le refus d'une requête, ou `null` pour la laisser passer. Pure : les tests
 * la lisent sans serveur.
 */
export function refusDeRequete(
  mode: ModeAuthentification | null,
  chemin: string,
  enTeteIdentite: string | null,
): { statut: number; message: string } | null {
  if (ADRESSES_PUBLIQUES.has(chemin)) return null;
  if (mode === null) {
    return { statut: 503, message: "Le CRM n'est pas configuré : mode d'authentification inconnu." };
  }
  if (mode === "azure" && !decoderPrincipal(enTeteIdentite)) {
    return { statut: 401, message: "Accès non autorisé" };
  }
  return null;
}
