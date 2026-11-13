/** Création d'un challenge (lot 10g). Réservé à GERER_CHALLENGES. */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireChallenge } from "@/app/challenges/formulaire-challenge";
import { creerChallengeAction } from "@/app/challenges/actions";
import { aLaPermission } from "@/lib/services/droits";
import { listerPerimetre } from "@/lib/services/perimetre";
import { nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Nouveau challenge" };
export const dynamic = "force-dynamic";

export default async function PageNouveauChallenge() {
  const contexte = await contexteLecture();
  if (!aLaPermission(contexte, "GERER_CHALLENGES")) redirect("/tableau-de-bord");

  const collaborateurs = await listerPerimetre(contexte);
  const participants = collaborateurs.map((u) => ({ id: u.id, libelle: nomComplet(u.prenom, u.nom) }));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Tableau de bord", href: "/tableau-de-bord" }, { libelle: "Nouveau challenge" }]}
        titre="Nouveau challenge"
        sousTitre="Choisissez un barème, une période et des participants de votre périmètre."
      />
      <div className="max-w-4xl p-8">
        <FormulaireChallenge action={creerChallengeAction} participants={participants} />
      </div>
    </>
  );
}
