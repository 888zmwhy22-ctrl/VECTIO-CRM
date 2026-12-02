/**
 * =============================================================================
 *  L'Annuaire des entreprises — le seul fichier qui lui parle
 * =============================================================================
 *  Corrections terrain V1, point 10. `recherche-entreprises.api.gouv.fr` est
 *  l'API publique, gratuite et sans clé, de l'Annuaire des entreprises de
 *  l'État. On ne lui envoie QUE un SIRET ou un SIREN : un identifiant public
 *  d'entreprise, jamais un nom de personne ni rien du CRM.
 *
 *  ON NE CROIT RIEN SUR PAROLE (règle 3) : la réponse est revalidée par un
 *  schéma tolérant — un champ absent est vide, un champ inattendu est ignoré —
 *  et ce qui en sort n'est qu'une PROPOSITION, qu'une personne confirme
 *  (`services/annuaire.ts`). Ce fichier n'écrit rien et ne touche pas la base.
 *
 *  LE RÉSEAU EST INJECTABLE : les tests passent leur propre lecteur, aucun
 *  test ne sort du poste.
 * =============================================================================
 */

import { z } from "zod";

const ADRESSE_API = "https://recherche-entreprises.api.gouv.fr/search";

/** Le délai au-delà duquel on renonce : un écran n'attend pas l'État indéfiniment. */
const DELAI_MS = 8000;

const texte = z.string().nullish().transform((valeur) => valeur?.trim() || null);

const schemaEtablissement = z.object({
  siret: texte,
  adresse: texte,
  code_postal: texte,
  libelle_commune: texte,
  /** « A » actif, « F » fermé. */
  etat_administratif: texte,
});

const schemaReponse = z.object({
  results: z
    .array(
      z.object({
        siren: texte,
        nom_complet: texte,
        nom_raison_sociale: texte,
        /** « A » active, « C » cessée. */
        etat_administratif: texte,
        /** Code NAF (APE) de l'unité légale, « 62.02A ». */
        activite_principale: texte,
        siege: schemaEtablissement.nullish(),
        matching_etablissements: z.array(schemaEtablissement).nullish(),
      }),
    )
    .default([]),
});

export type FicheAnnuaire = {
  siren: string | null;
  raisonSociale: string | null;
  /** Code NAF (APE), « 62.02A » — aide à l'appel : « même secteur ». */
  codeNaf: string | null;
  /** L'établissement désigné par le SIRET, sinon le siège. */
  etablissement: { siret: string | null; adresse: string | null; codePostal: string | null; ville: string | null };
  societeFermee: boolean;
  etablissementFerme: boolean;
};

/** Ce que le réseau rend, brut : injectable pour les tests. */
export type LecteurAnnuaire = (adresse: string) => Promise<unknown>;

export const lireSurLeReseau: LecteurAnnuaire = async (adresse) => {
  const reponse = await fetch(adresse, {
    headers: { accept: "application/json", "user-agent": "CRM (consultation de l'Annuaire des entreprises)" },
    signal: AbortSignal.timeout(DELAI_MS),
    cache: "no-store",
  });
  if (!reponse.ok) throw new Error(`L'Annuaire des entreprises a répondu ${reponse.status}.`);
  return reponse.json();
};

/**
 * La fiche d'une entreprise, par son SIRET (de préférence) ou son SIREN.
 * `null` si l'Annuaire ne la connaît pas.
 */
export async function chercherDansLAnnuaire(
  identifiant: string,
  lire: LecteurAnnuaire = lireSurLeReseau,
): Promise<FicheAnnuaire | null> {
  const adresse = `${ADRESSE_API}?${new URLSearchParams({ q: identifiant, page: "1", per_page: "1" })}`;
  const analyse = schemaReponse.safeParse(await lire(adresse));
  if (!analyse.success) throw new Error("La réponse de l'Annuaire des entreprises est illisible.");

  const entreprise = analyse.data.results[0];
  if (!entreprise) return null;
  const etablissement =
    (identifiant.length === 14
      ? entreprise.matching_etablissements?.find((candidat) => candidat.siret === identifiant)
      : null) ?? entreprise.siege ?? null;

  return {
    siren: entreprise.siren,
    raisonSociale: entreprise.nom_raison_sociale ?? entreprise.nom_complet,
    codeNaf: entreprise.activite_principale,
    etablissement: {
      siret: etablissement?.siret ?? null,
      adresse: rueSeule(etablissement?.adresse ?? null, etablissement?.code_postal ?? null),
      codePostal: etablissement?.code_postal ?? null,
      ville: etablissement?.libelle_commune ?? null,
    },
    societeFermee: entreprise.etat_administratif === "C",
    etablissementFerme: etablissement?.etat_administratif === "F",
  };
}

/**
 * L'Annuaire rend l'adresse COMPLÈTE (« 12 RUE DE LA PAIX 75002 PARIS 2 ») ;
 * le compte range la rue, le code postal et la ville à part. On retire la fin
 * si elle répète le code postal : sinon la ville s'afficherait deux fois.
 */
function rueSeule(adresse: string | null, codePostal: string | null): string | null {
  if (!adresse || !codePostal) return adresse;
  const position = adresse.lastIndexOf(` ${codePostal}`);
  if (position <= 0) return adresse;
  return adresse.slice(0, position).trim() || adresse;
}
