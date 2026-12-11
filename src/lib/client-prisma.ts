/**
 * =============================================================================
 *  Création du client Prisma — un seul endroit
 * =============================================================================
 *  L'application, le jeu de démonstration et les scripts d'administration ont
 *  besoin du même client, réglé de la même façon.
 *
 *  POURQUOI CE FICHIER : l'adaptateur était recopié dans cinq fichiers
 *  (`src/lib/db.ts`, le jeu de démonstration et trois scripts). La bascule de
 *  SQLite vers PostgreSQL a donc demandé cinq modifications identiques — dont
 *  deux que la procédure du README avait oubliées. Changer de moteur, de
 *  taille de pool ou de réglage TLS ne touche plus que ce fichier.
 *
 *  L'import du client généré est RELATIF et non en `@/` : ce fichier est aussi
 *  chargé par les scripts lancés avec `tsx`, hors du résolveur d'alias de Next.
 * =============================================================================
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { estBaseLocale, hoteDe } from "./garde-base-locale";

/**
 * Connexions ouvertes au maximum par processus.
 *
 * SIX DEPUIS LE 11/12/2026 (temps de rendu). La base est chez Supabase et
 * l'application chez Azure : chaque requête traverse deux nuages, et une page
 * en lance des dizaines EN PARALLÈLE (`Promise.all`). À trois connexions,
 * elles passaient trois par trois — Ma journée deux fois plus lente qu'à six.
 * Le connecteur de Supabase en mode session sert QUINZE connexions par projet
 * (`docs/EXPLOITATION.md`, section 3 bis) : six laissent la place à une
 * seconde instance le temps d'un déploiement (2 × 6), à une migration et à un
 * `psql`. Monter plus haut demande d'abord d'agrandir ce pool chez Supabase.
 */
const CONNEXIONS_MAX = 6;

/** Au-delà, mieux vaut une erreur lisible qu'une page qui tourne sans fin. */
const DELAI_CONNEXION_MS = 10_000;

export function creerClientPrisma(url = process.env.DATABASE_URL) {
  if (!url) {
    throw new Error(
      "DATABASE_URL est absente. Copiez `.env.example` vers `.env` puis relancez la commande.",
    );
  }

  const adaptateur = new PrismaPg({
    connectionString: url,
    max: CONNEXIONS_MAX,
    connectionTimeoutMillis: DELAI_CONNEXION_MS,
    // TLS exigé dès que la base n'est pas sur le poste : Azure refuse les
    // connexions en clair, et son autorité de certification est déjà connue de
    // Node (aucun certificat à embarquer). En local, le conteneur Docker ne
    // présente pas de certificat : l'exiger empêcherait tout simplement de
    // travailler.
    ssl: estBaseLocale(url) ? undefined : { rejectUnauthorized: true },
  });

  return new PrismaClient({
    adapter: adaptateur,
    // En développement, les avertissements de Prisma (requête lente, champ
    // ignoré) sont utiles ; en production ils noieraient les vraies erreurs.
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/** Trace de démarrage : savoir SUR QUELLE BASE on vient de lancer un script. */
export function baseVisee(): string {
  return hoteDe(process.env.DATABASE_URL);
}
