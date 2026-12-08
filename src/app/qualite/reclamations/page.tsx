/**
 * =============================================================================
 *  Le registre des réclamations (lot « Qualité ISO 9001 », exigence 10.2)
 * =============================================================================
 *  Tout ce qui a été déclaré et que l'on voit : les réclamations d'une mission
 *  suivent la mission, celles d'un compte le compte (règle 17). Le filtre est
 *  appliqué par le service ; cette page ne fait qu'afficher.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ListeReclamations } from "@/components/qualite/liste-reclamations";
import { ActionPrincipale, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerReclamations } from "@/lib/services/reclamations";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Registre des réclamations" };
export const dynamic = "force-dynamic";

const VUES = {
  ouvertes: { libelle: "En cours", sousTitre: "Ni closes ni archivées." },
  toutes: { libelle: "Toutes", sousTitre: "Closes comprises, hors archives." },
  archives: { libelle: "Archivées", sousTitre: "Déclarées par erreur, puis archivées." },
} as const;

type Vue = keyof typeof VUES;

export default async function PageRegistre({ searchParams }: { searchParams: Promise<{ vue?: string | string[] }> }) {
  const brut = (await searchParams).vue;
  const vue: Vue = brut === "toutes" || brut === "archives" ? brut : "ouvertes";
  const contexte = await contexteLecture();
  const resultat = await listerReclamations(contexte, {
    ouvertesSeulement: vue === "ouvertes",
    archives: vue === "archives",
  });
  if (!resultat.succes) notFound();
  const peutDeclarer = contexte.habilitation.permissions.has("QUALITE_DECLARER") && !contexte.observateur;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Qualité" }, { libelle: "Réclamations" }]}
        titre="Registre des réclamations"
        sousTitre="Réclamations des clients et des consultants, non-conformités, écarts d'audit et pistes d'amélioration — avec leurs actions et la vérification de leur efficacité."
        actions={
          peutDeclarer ? (
            <ActionPrincipale href="/qualite/reclamations/nouvelle">
              <Plus className="size-4" />
              Déclarer une réclamation
            </ActionPrincipale>
          ) : undefined
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <nav aria-label="Vues du registre" className="flex flex-wrap gap-2">
          {(Object.keys(VUES) as Vue[]).map((cle) => (
            <Link
              key={cle}
              href={cle === "ouvertes" ? "/qualite/reclamations" : `/qualite/reclamations?vue=${cle}`}
              aria-current={cle === vue ? "page" : undefined}
              className={
                cle === vue
                  ? "rounded-full border border-marque bg-marque px-3 py-1 text-sm text-sur-marque"
                  : "rounded-full border border-bordure px-3 py-1 text-sm text-texte-doux hover:text-texte"
              }
            >
              {VUES[cle].libelle}
            </Link>
          ))}
        </nav>
        <Carte className="overflow-hidden">
          <EnTeteCarte titre={VUES[vue].libelle} sousTitre={`${resultat.donnees.length} · ${VUES[vue].sousTitre}`} />
          <ListeReclamations
            reclamations={resultat.donnees}
            messageVide="Quand quelqu'un déclare une réclamation que vous pouvez voir, elle apparaît ici."
          />
        </Carte>
      </div>
    </>
  );
}
