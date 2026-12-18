/**
 * =============================================================================
 *  Challenge — classement (lot 10g)
 * =============================================================================
 *  On arrive ici depuis la liste `/challenges` (entrée de menu depuis le lot
 *  10h), le bandeau du tableau de bord, la bulle d'actions ou ⌘K.
 * =============================================================================
 */

import { BoutonSoumettre } from "@/components/ui/bouton-soumettre";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Trophy, Lock, Globe, Archive, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Carte, BoutonLien } from "@/components/ui/primitives";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { formaterDate, formaterNombre, initiales } from "@/lib/utils";
import { INDICATEURS_CHALLENGE, VISIBILITES_CHALLENGE } from "@/lib/referentiels";
import { dateDeCle } from "@/lib/periodes";
import * as serviceChallenges from "@/lib/services/challenges";
import { aLaPermission } from "@/lib/services/droits";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { archiverChallengeAction, changerVisibiliteChallengeAction } from "@/app/challenges/actions";
import { AjustementsChallenge } from "./ajustements";

export const metadata: Metadata = { title: "Challenge" };
export const dynamic = "force-dynamic";

function libelleIndicateur(valeur: string): string {
  return INDICATEURS_CHALLENGE.find((i) => i.valeur === valeur)?.libelle ?? valeur;
}

function euros(centimes: number): number {
  return Math.round(centimes / 100);
}

/** Les initiales d'un nom déjà composé (« Camille Moreau » → « CM »). */
function initialesDeNom(nomComplet: string): string {
  const [prenom, nom] = nomComplet.split(" ");
  return initiales(prenom, nom);
}

export default async function PageChallenge({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexte = await contexteLecture();
  const resultat = await serviceChallenges.lireClassementChallenge(id, contexte);
  if (!resultat.succes) notFound();
  const { challenge, financier, indicateur, indisponible, classement, ajustements, participants } = resultat.donnees;

  const peutGerer = aLaPermission(contexte, "GERER_CHALLENGES");
  const libellePeriode =
    challenge.periodeType === "DEPUIS_DEBUT"
      ? `depuis le ${formaterDate(dateDeCle(challenge.periodeDebut))}`
      : challenge.periodeType === "DEPUIS_DATE"
        ? `depuis le ${formaterDate(dateDeCle(challenge.periodeDebut))}`
        : `du ${formaterDate(dateDeCle(challenge.periodeDebut))} au ${formaterDate(dateDeCle(challenge.periodeFin!))}`;

  const podium = classement.slice(0, 3);
  const max = Math.max(1, ...classement.map((l) => l.pct));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Challenges", href: "/challenges" }, { libelle: "Classement" }]}
        titre={
          <span className="inline-flex items-center gap-2">
            <Trophy className="h-6 w-6 text-attention" aria-hidden />
            {challenge.nom}
          </span>
        }
        sousTitre={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>
              {libellePeriode} · {challenge.mode === "EQUIPE" ? "par équipe" : "individuel"}
            </span>
            <Badge ton={challenge.visibilite === "PUBLIC" ? "succes" : "neutre"}>
              {challenge.visibilite === "PUBLIC" ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {VISIBILITES_CHALLENGE.find((v) => v.valeur === challenge.visibilite)?.libelle}
            </Badge>
            {challenge.clos ? <Badge ton="info">Terminé</Badge> : null}
          </span>
        }
        actions={
          peutGerer ? (
            <div className="flex items-center gap-2">
              {!challenge.clos ? (
                // 18/12/2026 : ajouter ou retirer un participant d'un challenge en
                // cours. Clôturé, le classement est figé : pas de « Modifier ».
                <BoutonLien href={`/challenges/${challenge.id}/modifier`} variante="secondaire" taille="sm" data-modifier-challenge="">
                  <Pencil className="h-4 w-4" aria-hidden /> Modifier
                </BoutonLien>
              ) : null}
              {!challenge.clos ? (
                <form action={changerVisibiliteChallengeAction.bind(
                  null,
                  challenge.id,
                  challenge.visibilite === "PUBLIC" ? "PRIVE" : "PUBLIC",
                )}>
                  <BoutonSoumettre taille="sm">
                    {challenge.visibilite === "PUBLIC" ? "Rendre privé" : "Rendre public"}
                  </BoutonSoumettre>
                </form>
              ) : null}
              <form action={archiverChallengeAction.bind(null, challenge.id)}>
                <BoutonSoumettre taille="sm" variante="fantome">
                  <Archive className="h-4 w-4" aria-hidden /> Archiver
                </BoutonSoumettre>
              </form>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-5 p-6">
        {challenge.recompense ? (
          <p className="text-sm text-texte-doux">
            Récompense : <span className="font-semibold text-texte">{challenge.recompense}</span>
          </p>
        ) : null}

        {indisponible ? (
          <Carte className="p-8 text-center text-texte-doux">{indisponible}</Carte>
        ) : classement.length === 0 ? (
          <Carte className="p-8 text-center text-texte-doux">Personne n&apos;y participe encore.</Carte>
        ) : (
          <>
            {/* Podium */}
            <Carte className="flex flex-wrap items-end justify-center gap-5 p-6">
              {[1, 0, 2].map((position) => {
                const ligne = podium[position];
                if (!ligne) return null;
                const hauteur = ligne.rang === 1 ? "h-28" : ligne.rang === 2 ? "h-20" : "h-14";
                const ton = ligne.rang === 1 ? "text-attention" : ligne.rang === 2 ? "text-texte-doux" : "text-accent-profond";
                return (
                  <div key={ligne.cibleId} className="flex w-44 flex-col items-center gap-2">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-basse text-sm font-bold">
                      {initialesDeNom(ligne.cibleNom)}
                    </span>
                    <span className="text-center text-sm font-bold">{ligne.cibleNom}</span>
                    <span className={`text-lg font-extrabold ${ton}`}>
                      {ligne.valeur === null ? "—" : financier ? `${formaterNombre(euros(ligne.valeur))} €` : formaterNombre(ligne.valeur)}
                    </span>
                    <div className={`flex w-full ${hauteur} items-start justify-center rounded-t-lg bg-surface-basse pt-2`}>
                      <span className="text-titre font-extrabold text-texte-faible">{ligne.rang}</span>
                    </div>
                  </div>
                );
              })}
            </Carte>

            {/* Classement complet */}
            <Carte className="overflow-hidden">
              {financier ? (
                <p className="border-b border-bordure px-4 py-2 text-xs text-texte-doux">
                  Classé sur {libelleIndicateur(indicateur!)}
                </p>
              ) : null}
              <ul>
                {classement.map((ligne) => (
                  <li
                    key={ligne.cibleId}
                    className="flex items-center gap-4 border-b border-bordure px-4 py-3 last:border-0"
                  >
                    <span className="w-7 shrink-0 text-right font-extrabold text-texte-doux">{ligne.rang}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{ligne.cibleNom}</span>
                    <div className="hidden h-2.5 flex-1 overflow-hidden rounded-full bg-piste sm:block">
                      <div
                        className="h-full rounded-full bg-marque"
                        style={{ width: `${Math.round((ligne.pct / max) * 100)}%` }}
                      />
                    </div>
                    <span className="w-24 shrink-0 text-right font-extrabold" data-total-challenge={ligne.cibleId}>
                      {ligne.valeur === null
                        ? "— réservé"
                        : financier
                          ? `${formaterNombre(euros(ligne.valeur))} €`
                          : formaterNombre(ligne.valeur)}
                    </span>
                    {ligne.evolution !== null ? (
                      <span
                        className={`w-16 shrink-0 text-right text-xs font-semibold ${
                          ligne.evolution > 0 ? "text-succes" : ligne.evolution < 0 ? "text-danger" : "text-texte-doux"
                        }`}
                      >
                        {ligne.evolution > 0 ? `+${ligne.evolution}` : ligne.evolution} place
                      </span>
                    ) : (
                      <span className="w-16 shrink-0" />
                    )}
                  </li>
                ))}
              </ul>
            </Carte>

            {!financier && classement[0] ? (
              <Carte className="p-4 text-xs text-texte-doux">
                Détail : {Object.entries(classement[0].detail ?? {}).map(([k, v]) => `${libelleIndicateur(k)} : ${v}`).join(" · ")}
                {" (premier du classement)"}
              </Carte>
            ) : null}
          </>
        )}

        {!financier && !indisponible ? (
          <AjustementsChallenge
            challengeId={challenge.id}
            ajustements={ajustements}
            participants={participants}
            peutAjuster={peutGerer && !challenge.clos && !contexte.observateur}
          />
        ) : null}

        {peutGerer ? (
          <div className="flex justify-end">
            <BoutonLien href="/challenges/nouveau" variante="secondaire" taille="sm">
              + Créer un challenge
            </BoutonLien>
          </div>
        ) : null}
      </div>
    </>
  );
}
