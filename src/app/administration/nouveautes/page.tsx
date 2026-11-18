/**
 * =============================================================================
 *  Nouveautés (lot 3b)
 * =============================================================================
 *  Après une mise en production, trois lignes pour dire ce qui a changé. La
 *  version est celle qui TOURNE sur ce serveur : on écrit les nouveautés de
 *  ce qui est en ligne, jamais d'une version à venir. Chacun les lit une fois
 *  dans une bannière, puis la ferme.
 *
 *  Le droit est vérifié dans le service (`PUBLIER_NOUVEAUTES`, règle 15).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerNouveautes } from "@/lib/services/nouveautes";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";
import { libelleVersion, versionCrm } from "@/lib/version";
import { FormulaireNouveautes } from "@/app/administration/nouveautes/formulaire-nouveautes";

export const metadata: Metadata = { title: "Nouveautés" };
export const dynamic = "force-dynamic";

export default async function PageNouveautes() {
  const resultat = await listerNouveautes(await contexteLecture());
  if (!resultat.succes) notFound();

  const version = versionCrm();
  const annonces = resultat.donnees;
  const actuelle = annonces.find((annonce) => annonce.version === version);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Nouveautés" }]}
        titre="Nouveautés"
        sousTitre="Ce que chacun lit dans une bannière, une fois, après une mise à jour."
      />

      <div className="max-w-3xl space-y-6 p-8">
        <Carte>
          <EnTeteCarte
            titre={`${libelleVersion()} — en ligne`}
            sousTitre={
              actuelle
                ? `Déjà écrites${actuelle.publieePar ? ` par ${actuelle.publieePar}` : ""}, le ${formaterDateHeure(actuelle.modifieLe)}. Les corriger ne remontre pas la bannière à qui l'a fermée.`
                : "Aucune nouveauté pour cette version : personne ne voit de bannière."
            }
          />
          <FormulaireNouveautes version={version} lignes={actuelle?.lignes ?? []} />
        </Carte>

        {annonces.some((annonce) => annonce.version !== version) ? (
          <Carte>
            <EnTeteCarte titre="Versions précédentes" />
            <ul className="divide-y divide-bordure">
              {annonces
                .filter((annonce) => annonce.version !== version)
                .map((annonce) => (
                  <li key={annonce.version} className="space-y-1 px-5 py-3">
                    <p className="text-xs text-texte-faible">
                      {libelleVersion(annonce.version, "")} · {formaterDateHeure(annonce.modifieLe)}
                    </p>
                    <ul className="list-disc space-y-0.5 pl-5 text-sm text-texte-doux">
                      {annonce.lignes.map((ligne) => (
                        <li key={ligne}>{ligne}</li>
                      ))}
                    </ul>
                  </li>
                ))}
            </ul>
          </Carte>
        ) : null}
      </div>
    </>
  );
}
