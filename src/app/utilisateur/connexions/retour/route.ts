/**
 * =============================================================================
 *  Retour de Microsoft
 * =============================================================================
 *  L'adresse déclarée comme « URI de redirection » dans l'inscription
 *  d'application (docs/EXPLOITATION.md, section 2 bis, étape A). Elle reçoit
 *  le code d'autorisation, le fait échanger par le service, et renvoie à
 *  l'écran des connexions.
 *
 *  ELLE NE DÉCIDE RIEN : elle lit la requête, compare le `state`, appelle le
 *  service et redirige (règle 7). L'échange des jetons, leur chiffrement et
 *  leur écriture vivent dans `services/connexions.ts`.
 *
 *  AUCUN DÉTAIL NE TRANSITE PAR L'URL DE RETOUR, seulement un mot-clé d'échec.
 *  Une adresse se retrouve dans un historique de navigateur et dans les
 *  journaux d'un serveur mandataire : le message, lui, est reconstruit à
 *  l'écran.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { connecterCompte } from "@/lib/services/connexions";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { adresseDeRetour, COOKIE_DEPART } from "@/app/utilisateur/connexions/demarrer/route";

export const dynamic = "force-dynamic";

const ECRAN = "/utilisateur/connexions";

export async function GET(requete: NextRequest) {
  const parametres = requete.nextUrl.searchParams;
  const boite = await cookies();
  const depart = boite.get(COOKIE_DEPART)?.value;

  // Le cookie a servi : on le retire tout de suite, quoi qu'il arrive ensuite.
  boite.delete({ name: COOKIE_DEPART, path: ECRAN });

  // Microsoft renvoie `error` quand la personne a refusé, ou qu'une portée a
  // été bloquée par l'administrateur.
  if (parametres.get("error")) {
    console.error(
      "Graph — autorisation refusée",
      parametres.get("error"),
      parametres.get("error_description"),
    );
    redirect(`${ECRAN}?echec=refus`);
  }

  const code = parametres.get("code");
  const etat = parametres.get("state");
  const [etatAttendu, verificateur] = (depart ?? "").split(".");

  if (!code || !etat || !etatAttendu || !verificateur) redirect(`${ECRAN}?echec=incomplet`);

  // Comparaison du jeton anti-rejeu : sans elle, le code d'un tiers pourrait
  // aboutir dans cette session.
  if (etat !== etatAttendu) redirect(`${ECRAN}?echec=etat`);

  const resultat = await connecterCompte(
    { code, verificateur, adresseDeRetour: adresseDeRetour(requete) },
    await contexteCourant(),
  );

  redirect(resultat.succes ? `${ECRAN}?connecte=1` : `${ECRAN}?echec=echange`);
}
