/**
 * =============================================================================
 *  Contrôles de mise en ligne (lot 3b)
 * =============================================================================
 *  L'état RÉEL de l'installation qui répond : connexion Microsoft, double
 *  authentification, base, fuseau, documents, supervision, droits Microsoft
 *  Graph. Chaque ligne relit la fonction qui décide déjà
 *  (`src/lib/controles-mise-en-ligne.ts`).
 *
 *  « PROVOQUER UNE ERREUR DE TEST » fait tomber le rendu de CETTE page, une
 *  fois, à la demande : c'est la seule façon de vérifier en recette, sans rien
 *  casser, que l'écran d'erreur s'affiche, que la ligne arrive dans
 *  « Erreurs du serveur » et que la trace arrive dans Application Insights.
 *  Réservé, comme la page, à `CONSULTER_ERREURS`.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import type { EtatControle } from "@/lib/controles-mise-en-ligne";
import { lireControlesMiseEnLigne } from "@/lib/services/mise-en-ligne";
import { contexteLecture, mfaDeLaConnexion } from "@/lib/utilisateur-courant";
import { libelleVersion } from "@/lib/version";

export const metadata: Metadata = { title: "Contrôles de mise en ligne" };
export const dynamic = "force-dynamic";

const PRESENTATION: Record<EtatControle, { icone: typeof Info; classe: string; libelle: string }> = {
  ok: { icone: CheckCircle2, classe: "text-succes", libelle: "Bon" },
  attention: { icone: TriangleAlert, classe: "text-attention", libelle: "À vérifier" },
  refus: { icone: CircleAlert, classe: "text-danger", libelle: "À corriger" },
  info: { icone: Info, classe: "text-texte-faible", libelle: "Information" },
};

export default async function PageMiseEnLigne({
  searchParams,
}: {
  searchParams: Promise<{ "erreur-de-test"?: string | string[] }>;
}) {
  const [contexte, mfa, parametres] = await Promise.all([contexteLecture(), mfaDeLaConnexion(), searchParams]);
  const resultat = await lireControlesMiseEnLigne(contexte, mfa);
  if (!resultat.succes) notFound();

  if (parametres["erreur-de-test"]) {
    // Volontaire, et seulement pour qui a le droit de lire cette page.
    throw new Error("Erreur de test provoquée depuis Contrôles de mise en ligne.");
  }

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Contrôles de mise en ligne" }]}
        titre="Contrôles de mise en ligne"
        sousTitre={`${libelleVersion()} — ce que l'installation qui vous répond fait réellement.`}
      />

      <div className="max-w-4xl space-y-6 p-8">
        <Carte>
          <EnTeteCarte titre="État" />
          <ul className="divide-y divide-bordure">
            {resultat.donnees.map((controle) => {
              const { icone: Icone, classe, libelle } = PRESENTATION[controle.etat];
              return (
                <li key={controle.cle} className="flex items-start gap-3 px-5 py-3.5" data-controle={controle.cle} data-etat={controle.etat}>
                  <Icone className={`mt-0.5 size-4 shrink-0 ${classe}`} aria-label={libelle} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-texte">{controle.libelle}</p>
                    <p className="text-sm text-texte-doux">{controle.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="Provoquer une erreur de test"
            sousTitre="Fait tomber cette page une fois. Vous devez voir l'écran « Une erreur est survenue » avec un identifiant, retrouver cet identifiant dans Erreurs du serveur, puis la trace dans Application Insights en quelques minutes."
          />
          <div className="px-5 py-4">
            <Link
              href="/administration/mise-en-ligne?erreur-de-test=1"
              prefetch={false}
              className="text-sm text-marque-texte hover:text-marque-texte-fort"
            >
              Provoquer l&apos;erreur
            </Link>
          </div>
        </Carte>
      </div>
    </>
  );
}
