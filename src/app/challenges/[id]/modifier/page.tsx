/**
 * Modifier un challenge EN COURS (18/12/2026, lot « Éditer un challenge en
 * cours »). Le formulaire de création, pré-rempli ; on l'ouvre par
 * « Modifier » sur la page du challenge. Clôturé, archivé ou sans
 * `GERER_CHALLENGES` : retour au classement — et `modifierChallenge` refuse
 * de toute façon (règle 15).
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireChallenge } from "@/app/challenges/formulaire-challenge";
import { modifierChallengeAction } from "@/app/challenges/actions";
import { lireChallengePourModification } from "@/lib/services/challenges";
import { listerPerimetre } from "@/lib/services/perimetre";
import { db } from "@/lib/db";
import { nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Modifier le challenge" };
export const dynamic = "force-dynamic";

export default async function PageModifierChallenge({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexte = await contexteLecture();
  const challenge = await lireChallengePourModification(id, contexte);
  if (!challenge) redirect(`/challenges/${id}`);

  const collaborateurs = await listerPerimetre(contexte);
  const participants = collaborateurs.map((u) => ({ id: u.id, libelle: nomComplet(u.prenom, u.nom) }));
  // Un participant actuel hors de son périmètre reste AFFICHÉ, pour ne pas
  // disparaître en silence à l'enregistrement : le service dira qu'il ne peut
  // pas y rester (règle 17), plutôt que de le retirer sans rien dire.
  const actuels = [...challenge.utilisateurIds, ...challenge.equipes.flatMap((e) => e.utilisateurIds)];
  const manquants = actuels.filter((uid) => !participants.some((p) => p.id === uid));
  if (manquants.length > 0) {
    const personnes = await db.utilisateur.findMany({
      where: { id: { in: manquants } },
      select: { id: true, prenom: true, nom: true },
      orderBy: { nom: "asc" },
    });
    participants.push(...personnes.map((u) => ({ id: u.id, libelle: nomComplet(u.prenom, u.nom) })));
  }

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Challenges", href: "/challenges" },
          { libelle: challenge.nom, href: `/challenges/${id}` },
          { libelle: "Modifier" },
        ]}
        titre="Modifier le challenge"
        sousTitre="Ajoutez ou retirez des participants, changez la période ou le barème : le classement se recalcule sur toute la période."
      />
      <div className="max-w-4xl p-8">
        <FormulaireChallenge
          action={modifierChallengeAction.bind(null, id)}
          participants={participants}
          challenge={challenge}
        />
      </div>
    </>
  );
}
