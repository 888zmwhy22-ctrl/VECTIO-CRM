/**
 * =============================================================================
 *  Les challenges (lot 10h)
 * =============================================================================
 *  LA SEULE PAGE QUI A REÇU UNE ENTRÉE DE MENU AU LOT 10h, par décision de
 *  Louis (exception à la règle 34). L'entrée n'apparaît que pour qui gère les
 *  challenges ou participe à un challenge public : pour les autres, elle est
 *  absente — jamais une page vide.
 *
 *  Les challenges en cours d'abord, puis les terminés ; chacun ouvre son
 *  classement (`/challenges/[id]`). La liste vient de `lireChallengesVisibles`,
 *  qui décide déjà ce que chacun peut voir : un challenge privé reste
 *  invisible à qui ne gère pas les challenges.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Globe, Lock, Trophy } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { ActionPrincipale, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { VISIBILITES_CHALLENGE } from "@/lib/referentiels";
import { dateDeCle } from "@/lib/periodes";
import { challengeTermine, lireChallengesVisibles } from "@/lib/services/challenges";
import { aLaPermission } from "@/lib/services/droits";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Challenges" };
export const dynamic = "force-dynamic";

type ChallengeListe = Awaited<ReturnType<typeof lireChallengesVisibles>>[number];

function periode(challenge: ChallengeListe): string {
  const debut = formaterDate(dateDeCle(challenge.periodeDebut));
  return challenge.periodeFin ? `du ${debut} au ${formaterDate(dateDeCle(challenge.periodeFin))}` : `depuis le ${debut}`;
}

export default async function PageChallenges() {
  const contexte = await contexteLecture();
  const challenges = contexte.utilisateurId ? await lireChallengesVisibles(contexte) : [];
  const peutGerer = aLaPermission(contexte, "GERER_CHALLENGES");
  const maintenant = new Date();
  const enCours = challenges.filter((challenge) => !challengeTermine(challenge, maintenant));
  const termines = challenges.filter((challenge) => challengeTermine(challenge, maintenant));

  return (
    <>
      <EnTetePage
        titre="Challenges"
        sousTitre="Les challenges en cours, puis l'historique des challenges terminés."
        actions={
          peutGerer ? (
            <ActionPrincipale href="/challenges/nouveau">
              Créer un challenge
            </ActionPrincipale>
          ) : null
        }
      />

      <div className="space-y-8 p-4 sm:p-8">
        {challenges.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<Trophy className="size-5" />}
              titre="Aucun challenge pour l'instant"
              description="Un challenge compare les P+, les RDV, les ouvertures de compte ou le CA d'une équipe sur une période. Créez le premier."
              action={peutGerer ? <ActionEtatVide href="/challenges/nouveau">Créer un challenge</ActionEtatVide> : undefined}
            />
          </Carte>
        ) : null}
        <Section titre="En cours" challenges={enCours} vide="Aucun challenge en cours." />
        {termines.length > 0 ? <Section titre="Terminés" challenges={termines} vide="" /> : null}
      </div>
    </>
  );
}

function Section({ titre, challenges, vide }: { titre: string; challenges: ChallengeListe[]; vide: string }) {
  return (
    <section aria-label={titre} className="space-y-3">
      <h2 className="label-vectio">{titre}</h2>
      {challenges.length === 0 ? (
        vide ? <p className="text-sm text-texte-doux">{vide}</p> : null
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {challenges.map((challenge) => (
            <li key={challenge.id}>
              <Link
                href={`/challenges/${challenge.id}`}
                className="block h-full rounded-xl border border-bordure bg-surface p-5 transition-colors hover:border-bordure-forte"
              >
                <div className="flex items-start gap-3">
                  <Trophy className="mt-0.5 size-5 shrink-0 text-attention" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-texte">{challenge.nom}</p>
                    <p className="mt-1 text-sm text-texte-doux">
                      {periode(challenge)} · {challenge.mode === "EQUIPE" ? "par équipe" : "individuel"}
                    </p>
                    {challenge.recompense ? (
                      <p className="mt-2 text-sm text-texte">Récompense : {challenge.recompense}</p>
                    ) : null}
                  </div>
                  <Badge ton={challenge.visibilite === "PUBLIC" ? "succes" : "neutre"}>
                    {challenge.visibilite === "PUBLIC" ? <Globe className="size-3" /> : <Lock className="size-3" />}
                    {VISIBILITES_CHALLENGE.find((v) => v.valeur === challenge.visibilite)?.libelle}
                  </Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

