/**
 * =============================================================================
 *  Administration › Bilans et entretiens (lot « Qualité ISO 9001 », Q3b)
 * =============================================================================
 *  Les délais de l'entretien de parcours professionnel (règles R3 à R5 et R9,
 *  valeurs de la loi n° 2025-989 par défaut — à faire valider par le conseil
 *  RH) et le modèle du bilan annuel, en versions. `RH_ENTRETIENS`.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { fonctionActive } from "@/lib/interrupteurs";
import { REDACTEURS_RUBRIQUE, lireReferentiel } from "@/lib/referentiels";
import { lireDelaisEntretien, lireModeleEnVigueur } from "@/lib/services/competences";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";
import { FormulaireDelais, FormulaireModele } from "@/app/administration/rh/formulaires";

export const metadata: Metadata = { title: "Bilans et entretiens — réglages" };
export const dynamic = "force-dynamic";

export default async function PageReglagesRh() {
  const contexte = await contexteLecture();
  if (!fonctionActive("BILANS_RH") || !contexte.habilitation.permissions.has("RH_ENTRETIENS")) notFound();
  const [delais, modele] = await Promise.all([lireDelaisEntretien(), lireModeleEnVigueur()]);
  const texteModele = (modele?.rubriques ?? [])
    .map((r) => `[${r.redigeePar === "RESPONSABLE" ? "R" : "C"}${r.obligatoire ? "" : "*"}] ${r.titre}${r.aide ? ` : ${r.aide}` : ""}`)
    .join("\n");

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Bilans et entretiens" }]}
        titre="Bilans et entretiens"
        sousTitre="Les délais de l'entretien de parcours professionnel et le modèle du bilan annuel. Chaque modification est consignée au journal."
      />
      <div className="max-w-3xl space-y-6 p-4 sm:p-8">
        <Carte>
          <EnTeteCarte
            titre="Entretien de parcours professionnel"
            sousTitre="Valeurs de la loi n° 2025-989 par défaut, à confirmer par le conseil RH ; un accord d'entreprise peut en fixer d'autres."
          />
          <FormulaireDelais delais={delais} modifiable={!contexte.observateur} />
        </Carte>
        <Carte>
          <EnTeteCarte
            titre="Modèle du bilan annuel"
            sousTitre={modele ? `Version ${modele.version}, en vigueur depuis le ${formaterDate(modele.effetLe)}. Un bilan déjà ouvert garde sa version.` : "Aucun modèle : publiez-en un."}
          />
          {modele ? (
            <ol className="list-decimal space-y-1 px-10 py-4 text-sm text-texte">
              {modele.rubriques.map((rubrique) => (
                <li key={rubrique.id}>
                  {rubrique.titre}
                  <span className="text-texte-doux">
                    {" "}
                    — {lireReferentiel(REDACTEURS_RUBRIQUE, rubrique.redigeePar).libelle.toLowerCase()}
                    {rubrique.obligatoire ? "" : ", facultative"}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          {contexte.observateur ? null : <FormulaireModele initial={texteModele} />}
        </Carte>
      </div>
    </>
  );
}
