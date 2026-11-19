/**
 * =============================================================================
 *  Administration › Qualité — les rythmes (lot « Qualité ISO 9001 », Q2)
 * =============================================================================
 *  Les points de suivi et les enquêtes de satisfaction ont un rythme RÉGLÉ ici,
 *  sans livraison. Toute échéance se recalcule à la lecture (règle 20) : un
 *  réglage changé vaut aussitôt pour toutes les missions.
 *
 *  Le droit est vérifié par le service (`QUALITE_PILOTER`, règle 15).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireParametresQualite } from "@/lib/services/suivi-mission";
import { lireGrilleEnVigueur } from "@/lib/services/evaluations-prestataires";
import { formaterDate } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulaireGrille, FormulaireReglagesQualite } from "@/app/administration/qualite/formulaire";

export const metadata: Metadata = { title: "Réglages de la qualité" };
export const dynamic = "force-dynamic";

export default async function PageReglagesQualite() {
  const contexte = await contexteLecture();
  if (!fonctionActive("QUALITE_ISO") || !contexte.habilitation.permissions.has("QUALITE_PILOTER")) notFound();
  const [reglages, grille] = await Promise.all([lireParametresQualite(), lireGrilleEnVigueur()]);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Qualité" }]}
        titre="Réglages de la qualité"
        sousTitre="Le rythme des points de suivi et des enquêtes de satisfaction. Les échéances de chaque mission se recalculent aussitôt."
      />
      <div className="max-w-3xl p-4 sm:p-8">
        <Carte>
          <EnTeteCarte titre="Rythmes" sousTitre="Chaque modification est consignée au journal." />
          <FormulaireReglagesQualite reglages={reglages} modifiable={!contexte.observateur} />
        </Carte>

        <Carte className="mt-6">
          <EnTeteCarte
            titre="Grille d'évaluation des prestataires"
            sousTitre={
              grille
                ? `Version ${grille.version}, en vigueur depuis le ${formaterDate(grille.effetLe)}. Publier une nouvelle version ne change aucune évaluation passée.`
                : "Aucune grille : publiez-en une pour pouvoir évaluer."
            }
          />
          {grille ? (
            <ol className="list-decimal space-y-1 px-10 py-4 text-sm text-texte">
              {grille.criteres.map((critere) => (
                <li key={critere.id}>
                  {critere.libelle}
                  {critere.aide ? <span className="text-texte-doux"> — {critere.aide}</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {contexte.observateur ? null : (
            <FormulaireGrille
              initiale={(grille?.criteres ?? []).map((critere) => (critere.aide ? `${critere.libelle} : ${critere.aide}` : critere.libelle)).join("\n")}
            />
          )}
        </Carte>
      </div>
    </>
  );
}
