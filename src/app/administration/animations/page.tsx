/**
 * =============================================================================
 *  Administration › Animations (lot G, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Une image, un GIF ou une courte vidéo par événement : R+ (sobre), D+,
 *  ouverture de compte (plein écran). Aperçu avant d'enregistrer, poids
 *  affiché, retrait d'un clic. La barrière est dans le service
 *  (`GERER_ANIMATIONS`, interrupteur `ANIMATIONS`) ; le « page introuvable »
 *  n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { MediaAnimation } from "@/components/layout/media-animation";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerAnimations } from "@/lib/services/animations";
import { EVENEMENTS_ANIMATION, libelle } from "@/lib/referentiels";
import { adresseAnimation, formaterPoids } from "@/lib/animations";
import { formaterDate, nomComplet } from "@/lib/utils";
import { BoutonRetirer, DepotAnimation } from "@/app/administration/animations/depot-animation";

export const metadata: Metadata = { title: "Animations" };
export const dynamic = "force-dynamic";

export default async function PageAnimations() {
  const resultat = await listerAnimations(await contexteLecture());
  if (!resultat.succes) notFound();
  const animations = resultat.donnees;
  const retirees = animations.filter((animation) => animation.retireLe);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Animations" }]}
        titre="Animations"
        sousTitre="L'image, le GIF ou la courte vidéo montrés à un R+, à un D+ et à l'ouverture d'un compte. Fermés d'un clic, jamais par-dessus une saisie, et sans mouvement pour qui a demandé moins d'animations."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <div className="grid gap-6 xl:grid-cols-3">
          {EVENEMENTS_ANIMATION.map((evenement) => {
            const active = animations.find((animation) => animation.evenement === evenement.valeur && !animation.retireLe);
            return (
              <Carte key={evenement.valeur} data-animation-evenement={evenement.valeur}>
                <EnTeteCarte
                  titre={evenement.libelle}
                  sousTitre={evenement.description}
                  action={
                    <Badge ton={active ? "succes" : "neutre"} petit>
                      {active ? "Active" : "Aucune"}
                    </Badge>
                  }
                />
                <div className="space-y-4 border-t border-bordure p-5">
                  {active ? (
                    <div className="space-y-2" data-animation-active>
                      <MediaAnimation src={adresseAnimation(active.id)} typeMime={active.typeMime} className="max-h-40" />
                      <p className="text-xs text-texte-doux">
                        {active.nomFichier} · {formaterPoids(active.tailleOctets)} · déposée le {formaterDate(active.creeLe)}
                        {active.deposePar ? ` par ${nomComplet(active.deposePar.prenom, active.deposePar.nom)}` : ""}
                      </p>
                      <BoutonRetirer id={active.id} />
                    </div>
                  ) : (
                    <p className="text-sm text-texte-doux">
                      {evenement.valeur === "OUVERTURE_COMPTE"
                        ? "Sans animation, l'ouverture garde ses confettis et sa carte."
                        : "Sans animation, rien ne s'affiche à cet événement."}
                    </p>
                  )}
                  <DepotAnimation evenement={evenement.valeur} libelle={evenement.libelle} />
                </div>
              </Carte>
            );
          })}
        </div>

        {retirees.length > 0 ? (
          <Carte>
            <EnTeteCarte titre="Animations retirées" sousTitre="Rien ne se supprime : une animation remplacée ou retirée reste ici, et au journal." />
            <ul className="divide-y divide-bordure border-t border-bordure">
              {retirees.map((animation) => (
                <li key={animation.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <Badge ton="neutre" petit>
                    {libelle(EVENEMENTS_ANIMATION, animation.evenement)}
                  </Badge>
                  <span className="text-texte">{animation.nomFichier}</span>
                  <span className="text-xs text-texte-doux">
                    {formaterPoids(animation.tailleOctets)} · déposée le {formaterDate(animation.creeLe)}
                    {animation.retireLe ? `, retirée le ${formaterDate(animation.retireLe)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Carte>
        ) : null}
      </div>
    </>
  );
}
