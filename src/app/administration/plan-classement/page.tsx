/**
 * =============================================================================
 *  Administration › Plan de classement (lot 11a, ISO 9001, 7.5)
 * =============================================================================
 *  Processus, types de document et règle de rangement, réglés par le COSMIC
 *  FOUNDER (décision D1). La barrière est dans le service ; le « page
 *  introuvable » n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lirePlanClassement } from "@/lib/services/plan-classement";
import { appliquerGabarit, JETONS_CHEMIN, JETONS_CODE } from "@/lib/plan-classement";
import { FormulaireProcessus, FormulaireRegle, FormulaireType, type ValeursType } from "./formulaires";
import type { TypeDocumentaire } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Plan de classement" };
export const dynamic = "force-dynamic";

function valeursType(type: TypeDocumentaire): ValeursType {
  return {
    code: type.code,
    libelle: type.libelle,
    nature: type.nature === "MODELE" ? "MODELE" : "PIECE",
    processusCode: type.processusCode,
    dureeConservationMois: type.dureeConservationMois?.toString() ?? "",
    departConservation: type.departConservation ?? "",
    ordre: type.ordre.toString(),
    actif: type.actif,
  };
}

export default async function PagePlanClassement() {
  const resultat = await lirePlanClassement(await contexteLecture());
  if (!resultat.succes) notFound();
  const { aujourdhui, processus, types, regles, regleEnVigueur, piecesNonClassees } = resultat.donnees;
  const optionsProcessus = processus.filter((p) => p.actif).map((p) => ({ valeur: p.code, libelle: `${p.code} — ${p.libelle}` }));
  const pieces = types.filter((t) => t.nature === "PIECE");
  const natures = types.filter((t) => t.nature === "MODELE");
  const exemple = regleEnVigueur
    ? appliquerGabarit(regleEnVigueur.gabaritChemin, { societe: "MISTRAL", processus: "GRH", type: "CONTRAT", annee: aujourdhui.slice(0, 4), fiche: "C-0142" })
    : null;

  return (
    <>
      <EnTetePage
        titre="Plan de classement"
        sousTitre="Processus, types de document et règle de rangement : où chaque document se range, combien de temps il se garde. Un code posé ne change plus ; il se retire."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte titre="Processus" sousTitre="Les familles du système qualité. Retiré, un processus ne reçoit plus de type ; ses documents restent où ils sont." />
          <div className="flex flex-col gap-4 px-5 py-4">
            {processus.map((p) => (
              <FormulaireProcessus key={p.code} initiales={{ code: p.code, libelle: p.libelle, ordre: p.ordre.toString(), actif: p.actif }} />
            ))}
            <div className="border-t border-bordure pt-4">
              <FormulaireProcessus />
            </div>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="Pièces rangées sur une fiche"
            sousTitre="Les types que le CRM dépose et génère. Leur processus décide du dossier ; leur durée de conservation, sans valeur, reste « à fixer » : rien ne s'efface tout seul."
          />
          <div className="flex flex-col gap-4 px-5 py-4">
            {piecesNonClassees.length > 0 ? (
              <p className="text-xs text-attention">À classer : {piecesNonClassees.join(", ")}.</p>
            ) : null}
            {pieces.map((t) => (
              <FormulaireType key={t.code} initiales={valeursType(t)} processus={optionsProcessus} nature="PIECE" />
            ))}
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Natures des modèles" sousTitre="Formulaire, procédure, politique… : la première partie du code d'un modèle de la bibliothèque (« FOR-GRH-05 »)." />
          <div className="flex flex-col gap-4 px-5 py-4">
            {natures.map((t) => (
              <FormulaireType key={t.code} initiales={valeursType(t)} processus={optionsProcessus} nature="MODELE" />
            ))}
            <div className="border-t border-bordure pt-4">
              <FormulaireType processus={optionsProcessus} nature="MODELE" />
            </div>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="Règle de rangement et codification"
            sousTitre="Versionnée : une version prend effet à sa date, jamais dans le passé. Un document garde le chemin qu'il a reçu."
          />
          <div className="flex flex-col gap-4 px-5 py-4 text-sm">
            {regleEnVigueur ? (
              <p className="text-texte">
                En vigueur depuis le {regleEnVigueur.dateEffet} : <code className="text-marque-texte">{regleEnVigueur.gabaritChemin}</code> — par exemple{" "}
                <code className="text-marque-texte">{exemple}</code>. Codification : <code className="text-marque-texte">{regleEnVigueur.gabaritCode}</code>.
              </p>
            ) : (
              <p className="text-attention">Aucune règle en vigueur : les documents se rangent encore à l&apos;ancienne.</p>
            )}
            <FormulaireRegle aujourdhui={aujourdhui} initiales={{ gabaritChemin: regleEnVigueur?.gabaritChemin ?? "", gabaritCode: regleEnVigueur?.gabaritCode ?? "" }} />
            <div className="grid gap-4 text-xs text-texte-doux sm:grid-cols-2">
              <div>
                <p className="font-semibold text-texte">Jetons du chemin</p>
                <ul className="list-disc pl-5">
                  {JETONS_CHEMIN.map((j) => (
                    <li key={j.jeton}>
                      <code>{`{${j.jeton}}`}</code> : {j.libelle}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-texte">Jetons de la codification</p>
                <ul className="list-disc pl-5">
                  {JETONS_CODE.map((j) => (
                    <li key={j.jeton}>
                      <code>{`{${j.jeton}}`}</code> : {j.libelle}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {regles.length > 1 ? (
              <details className="text-xs text-texte-doux">
                <summary className="cursor-pointer">Versions ({regles.length})</summary>
                <ul className="mt-1 pl-4">
                  {regles.map((r) => (
                    <li key={r.id}>
                      {r.dateEffet} — {r.gabaritChemin} · {r.gabaritCode}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        </Carte>
      </div>
    </>
  );
}
