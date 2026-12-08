/**
 * =============================================================================
 *  Les règles du variable (lot « Variable »)
 * =============================================================================
 *  PAGE GÉNÉRÉE depuis le barème en vigueur du poste (`decrireBareme`) : un
 *  texte écrit à la main finirait par contredire le calcul, et c'est le texte
 *  qu'on croirait. Chacun y lit les règles de SON poste ; qui gère les
 *  barèmes peut lire celles de chaque poste.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireReglesDuVariable, type ReglesDuVariable } from "@/lib/services/baremes";
import { TYPES_COMPOSANTE_VARIABLE } from "@/lib/referentiels";
import { cn, formaterDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Règles du variable" };
export const dynamic = "force-dynamic";

const AIDES = new Map<string, string | undefined>(TYPES_COMPOSANTE_VARIABLE.map((entree) => [entree.valeur, entree.aide]));

export default async function PageReglesVariable({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const recherche = await searchParams;
  const posteDemande = typeof recherche.poste === "string" ? recherche.poste : null;
  const resultat = await lireReglesDuVariable(await contexteLecture(), posteDemande);
  if (!resultat.succes) notFound();
  const regles = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Tableau de bord", href: "/tableau-de-bord?onglet=variable" }, { libelle: "Règles du variable" }]}
        titre={regles.poste ? `Règles du variable · ${regles.poste.libelle}` : "Règles du variable"}
        sousTitre="Ce texte est produit à partir du barème lui-même : il dit exactement ce que le calcul applique."
      />
      <div className="space-y-6 p-4 sm:p-8">
        {regles.postesConsultables.length > 0 ? (
          <nav aria-label="Postes" className="flex flex-wrap gap-2 text-xs">
            {regles.postesConsultables.map((poste) => (
              <Link
                key={poste.id}
                href={`/tableau-de-bord/variable/regles?poste=${poste.id}`}
                className={cn(
                  "rounded-full border px-3 py-1",
                  poste.id === regles.poste?.id ? "border-marque text-marque-texte" : "border-bordure text-texte-doux hover:text-texte",
                )}
              >
                {poste.libelle}
              </Link>
            ))}
          </nav>
        ) : null}

        {!regles.poste ? (
          <EtatVide titre="Aucun poste" description="Vous n'avez pas de poste business : aucun variable ne s'applique." rienAFaire />
        ) : !regles.enVigueur ? (
          <EtatVide titre="Aucun barème en vigueur" description="Ce poste n'a pas encore de barème : il ne rapporte rien pour l'instant." rienAFaire />
        ) : (
          <Version titre={`En vigueur depuis le ${formaterDate(`${regles.enVigueur.dateEffet}T12:00:00`)}`} version={regles.enVigueur} />
        )}
        {regles.prochaine ? (
          <Version titre={`À partir du ${formaterDate(`${regles.prochaine.dateEffet}T12:00:00`)}`} version={regles.prochaine} />
        ) : null}

        <Carte>
          <EnTeteCarte titre="Ce qui vaut pour tous" />
          <ul className="list-disc space-y-1.5 px-9 py-4 text-sm text-texte-doux">
            <li>Une prime se gagne sur les jours réellement travaillés (CRA, puis factures). Une date d&apos;acquisition « estimée » n&apos;est qu&apos;une prévision.</li>
            <li>Toute la prime d&apos;un démarrage revient à qui porte le besoin au jour du D+, jamais à qui a sourcé le candidat.</li>
            <li>Une prime de démarrage suit le barème en vigueur le jour du D+ ; une composante trimestrielle, celui du premier jour du trimestre.</li>
            <li>Un changement de poste ne fait rien perdre : ce qui a été gagné sous l&apos;ancien poste reste dû.</li>
            <li>Un mois validé ne se rouvre jamais : une correction passe par une régularisation le mois suivant.</li>
            <li>
              Une prime payée qui cesse d&apos;être due n&apos;est jamais retirée d&apos;office : elle est signalée, et la
              direction décide, motif à l&apos;appui, de la reprendre ou non. Une reprise se déduit du variable à venir,
              jamais au-delà de ce que rapporte un mois, et jamais du fixe ; le reste se reporte sur les mois suivants.
            </li>
          </ul>
        </Carte>
      </div>
    </>
  );
}

function Version({ titre, version }: { titre: string; version: NonNullable<ReglesDuVariable["enVigueur"]> }) {
  return (
    <Carte>
      <EnTeteCarte titre={titre} />
      {version.composantes.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucune composante active.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {version.composantes.map((ligne) => (
            <li key={ligne.type} className="px-5 py-3 text-sm">
              <p className="font-medium text-texte">{ligne.libelle}</p>
              <ul className="mt-1 space-y-0.5 text-texte">
                {ligne.phrases.map((phrase) => (
                  <li key={phrase}>{phrase}</li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-texte-doux">{AIDES.get(ligne.type)}</p>
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}
