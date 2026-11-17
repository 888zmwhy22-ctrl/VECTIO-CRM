"use client";

/**
 * =============================================================================
 *  L'identifiant d'une erreur, quelle que soit son origine (audit I13)
 * =============================================================================
 *  Les deux écrans d'erreur (`src/app/error.tsx`, `global-error.tsx`) s'en
 *  servent :
 *    - une erreur SERVEUR arrive avec son `digest` : c'est l'identifiant,
 *      `onRequestError` l'a déjà enregistrée ;
 *    - une erreur NÉE DANS LE NAVIGATEUR n'en a pas : on l'envoie, une fois,
 *      à `/api/erreurs-navigateur`, qui l'enregistre et rend un identifiant.
 *
 *  CE QUI PART : le nom de l'erreur, la première ligne de son message, le
 *  CHEMIN de la page (sans sa requête, qui peut porter une recherche) et la
 *  version du code chargé. Jamais la saisie en cours, ni la pile.
 * =============================================================================
 */

import { useEffect, useRef, useState } from "react";

export type EtatSignalement =
  | { etat: "envoi" }
  | { etat: "enregistree"; identifiant: string; origine: "serveur" | "navigateur" }
  | { etat: "non-enregistree" };

function digestDe(erreur: unknown): string | null {
  return typeof erreur === "object" && erreur !== null && "digest" in erreur && typeof erreur.digest === "string"
    ? erreur.digest
    : null;
}

export function useSignalementErreur(erreur: unknown): EtatSignalement {
  const digest = digestDe(erreur);
  const [envoye, setEnvoye] = useState<EtatSignalement>({ etat: "envoi" });
  // UN SEUL ENVOI par erreur : en développement, React monte deux fois les
  // effets ; sans ce verrou, chaque erreur serait enregistrée deux fois.
  const dejaEnvoyee = useRef<unknown>(null);

  useEffect(() => {
    if (digest || dejaEnvoyee.current === erreur) return;
    dejaEnvoyee.current = erreur;

    const message = erreur instanceof Error ? erreur.message : String(erreur);
    void fetch("/api/erreurs-navigateur", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: message.split("\n")[0].slice(0, 500),
        page: window.location.pathname,
        version: process.env.NEXT_PUBLIC_VERSION_CRM ?? "",
        typeErreur: erreur instanceof Error ? erreur.name : typeof erreur,
      }),
    })
      .then(async (reponse) => {
        const corps = reponse.ok ? ((await reponse.json()) as { donnees?: { identifiant?: string } }) : null;
        const identifiant = corps?.donnees?.identifiant;
        setEnvoye(identifiant ? { etat: "enregistree", identifiant, origine: "navigateur" } : { etat: "non-enregistree" });
      })
      .catch(() => setEnvoye({ etat: "non-enregistree" }));
  }, [digest, erreur]);

  return digest ? { etat: "enregistree", identifiant: digest, origine: "serveur" } : envoye;
}
