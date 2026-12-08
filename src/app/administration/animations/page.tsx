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
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { MediaAnimation } from "@/components/layout/media-animation";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerAnimations, listerSons } from "@/lib/services/animations";
import { EVENEMENTS_ANIMATION, EVENEMENTS_ANIMATION_PROPOSES, libelle } from "@/lib/referentiels";
import { adresseAnimation, adresseSon, formaterPoids } from "@/lib/animations";
import { formaterDuree } from "@/lib/sons";
import { BoutonSupprimerSon, NouveauSon } from "@/app/administration/animations/depot-son";
import { formaterDate, nomComplet } from "@/lib/utils";
import { BoutonSupprimer, NouvelleAnimation } from "@/app/administration/animations/depot-animation";

import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";

export const metadata: Metadata = { title: "Animations" };
export const dynamic = "force-dynamic";

export default async function PageAnimations() {
  const contexte = await contexteLecture();
  const [resultat, resultatSons] = await Promise.all([listerAnimations(contexte), listerSons(contexte)]);
  if (!resultat.succes || !resultatSons.succes) notFound();
  // Lot K : un son par événement, coupé par défaut pour chacun (Mon profil).
  const sonsActifs = resultatSons.donnees.filter((son) => !son.retireLe);
  const evenementsSansSon = EVENEMENTS_ANIMATION_PROPOSES.filter((e) => !sonsActifs.some((son) => son.evenement === e.valeur));
  const animations = resultat.donnees;
  const retirees = animations.filter((animation) => animation.retireLe);
  // Lot I : les cartes ne sont plus fixes — une par animation ACTIVE, et
  // « Nouvelle animation » ne propose que les événements qui n'en ont pas.
  const actives = animations
    .filter((animation) => !animation.retireLe)
    .map((animation) => ({ animation, evenement: EVENEMENTS_ANIMATION.find((e) => e.valeur === animation.evenement) }));
  const libres = EVENEMENTS_ANIMATION_PROPOSES.filter((e) => !actives.some(({ animation }) => animation.evenement === e.valeur));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Animations" }]}
        titre="Animations"
        sousTitre="L'image, le GIF ou la courte vidéo montrés à qui vient de faire un geste (RT, R+, contrat signé, D+, palier) ou à tous à l'ouverture d'un compte. Une animation par événement ; sans animation, rien ne s'affiche."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <NouvelleAnimation evenements={libres.map((e) => ({ valeur: e.valeur, libelle: e.libelle }))} />

        {actives.length === 0 ? (
          <Carte>
            <EtatVide
              titre="Aucune animation"
              description="Aucun geste n'affiche d'animation pour l'instant. « Nouvelle animation », juste au-dessus, en crée une."
              rienAFaire
            />
          </Carte>
        ) : (
          <div className="grid gap-6 xl:grid-cols-3">
            {actives.map(({ animation, evenement }) => (
              <Carte key={animation.id} data-animation-evenement={animation.evenement}>
                <EnTeteCarte
                  titre={animation.titre ?? evenement?.libelle ?? animation.evenement}
                  sousTitre={evenement?.description}
                  action={
                    <Badge ton="succes" petit>
                      {evenement?.libelle ?? animation.evenement}
                    </Badge>
                  }
                />
                <div className="space-y-3 border-t border-bordure p-5" data-animation-active>
                  <MediaAnimation src={adresseAnimation(animation.id)} typeMime={animation.typeMime} className="max-h-40" />
                  <p className="text-xs text-texte-doux">
                    {animation.nomFichier} · {formaterPoids(animation.tailleOctets)} · créée le {formaterDate(animation.creeLe)}
                    {animation.deposePar ? ` par ${nomComplet(animation.deposePar.prenom, animation.deposePar.nom)}` : ""}
                  </p>
                  <BoutonSupprimer id={animation.id} libelle={evenement?.libelle ?? animation.evenement} />
                </div>
              </Carte>
            ))}
          </div>
        )}

        <Carte data-sons-animations>
          <EnTeteCarte
            titre="Sons"
            sousTitre="Un MP3 court (5 secondes au plus) par événement, joué avec la célébration. Le son est coupé par défaut pour chacun (open space) : chacun l'allume ou le coupe dans « Mon profil »."
          />
          <div className="space-y-4 border-t border-bordure p-5">
            {sonsActifs.length > 0 ? (
              <ul className="divide-y divide-bordure rounded-lg border border-bordure">
                {sonsActifs.map((son) => {
                  const nomEvenement = libelle(EVENEMENTS_ANIMATION, son.evenement);
                  return (
                    <li key={son.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm" data-son-evenement={son.evenement}>
                      <Badge ton="succes" petit>
                        {nomEvenement}
                      </Badge>
                      <audio controls preload="none" src={adresseSon(son.id)} className="h-9" />
                      <span className="text-xs text-texte-doux">
                        {son.nomFichier} · {formaterDuree(son.dureeMs)} · {formaterPoids(son.tailleOctets)} · déposé le {formaterDate(son.creeLe)}
                        {son.deposePar ? ` par ${nomComplet(son.deposePar.prenom, son.deposePar.nom)}` : ""}
                      </span>
                      <BoutonSupprimerSon id={son.id} libelle={nomEvenement} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-texte-doux">Aucun son : les célébrations restent silencieuses.</p>
            )}
            <NouveauSon evenements={evenementsSansSon.map((e) => ({ valeur: e.valeur, libelle: e.libelle }))} />
          </div>
        </Carte>

        {retirees.length > 0 ? (
          <Carte>
            <EnTeteCarte titre="Animations supprimées" sousTitre="Une animation supprimée ne s'affiche plus nulle part ; elle reste listée ici, et au journal. « Supprimer définitivement » efface son média et la retire de cette liste." />
            <ul className="divide-y divide-bordure border-t border-bordure">
              {retirees.map((animation) => (
                <li key={animation.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <Badge ton="neutre" petit>
                    {libelle(EVENEMENTS_ANIMATION, animation.evenement)}
                  </Badge>
                  <span className="text-texte">{animation.titre ?? animation.nomFichier}</span>
                  <span className="text-xs text-texte-doux">
                    {formaterPoids(animation.tailleOctets)} · déposée le {formaterDate(animation.creeLe)}
                    {animation.retireLe ? `, supprimée le ${formaterDate(animation.retireLe)}` : ""}
                  </span>
                  <span className="ml-auto">
                    <SuppressionDeLaFiche objet="ANIMATION" id={animation.id} />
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
