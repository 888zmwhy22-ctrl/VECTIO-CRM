/**
 * =============================================================================
 *  Administration › Modèles de documents (lot « Documents de mission »)
 * =============================================================================
 *  Un modèle Word par type de document et par société, versionné. Réservé à
 *  `GERER_MODELES_DOCUMENTS` (le seul COSMIC FOUNDER, décision D1 du lot 11) ;
 *  les points à faire relire sont des conseils de direction (lot 11c). La barrière est dans le service, le « page
 *  introuvable » n'est qu'une politesse pour le navigateur. Les formulations
 *  à risque sont SIGNALÉES, jamais corrigées : les modèles sont à faire
 *  valider par un avocat.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, Download, Scale } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerModelesDocuments, type ModeleDeSociete } from "@/lib/services/documents-mission";
import { CHAMPS_MODELE, TYPES_MODELE_DOCUMENT } from "@/lib/documents-mission";
import { formaterDate } from "@/lib/utils";
import { DepotModele } from "./depot-modele";

export const metadata: Metadata = { title: "Modèles de documents" };
export const dynamic = "force-dynamic";

function Modele({ modele }: { modele: ModeleDeSociete }) {
  const [courante, ...anciennes] = modele.versions;
  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-texte">{modele.libelleType}</h3>
        {courante ? (
          <a href={`/administration/modeles-documents/version/${courante.id}`} className="inline-flex items-center gap-1 text-xs text-marque-texte hover:underline">
            <Download className="size-3.5" />
            Version {courante.numero} · {courante.nomFichier}
          </a>
        ) : (
          <span className="text-xs text-attention">Aucun modèle déposé : rien ne se génère pour cette société.</span>
        )}
      </div>
      {courante ? (
        <p className="text-xs text-texte-doux">
          Déposée le {formaterDate(courante.deposeLe)}
          {courante.deposePar ? ` par ${courante.deposePar}` : ""}
          {courante.commentaire ? ` — « ${courante.commentaire} »` : ""}
        </p>
      ) : null}
      {courante?.alertes && courante.alertes.length > 0 ? (
        <div className="flex flex-col gap-1 rounded-lg border border-attention bg-attention-doux px-3 py-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-texte">
            <AlertTriangle className="size-3.5 text-attention" />
            {courante.alertes.length} point{courante.alertes.length > 1 ? "s" : ""} à faire relire
          </span>
          <ul className="list-disc pl-5 text-xs text-texte">
            {courante.alertes.map((alerte) => (
              <li key={alerte}>{alerte}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <DepotModele type={modele.type} entite={modele.societe.code} libelle={`${modele.libelleType}, ${modele.societe.nom}`} />
      {anciennes.length > 0 ? (
        <details className="text-xs text-texte-doux">
          <summary className="cursor-pointer">Versions précédentes ({anciennes.length})</summary>
          <ul className="mt-1 flex flex-col gap-0.5 pl-4">
            {anciennes.map((version) => (
              <li key={version.id}>
                <a href={`/administration/modeles-documents/version/${version.id}`} className="hover:underline">
                  Version {version.numero} · {version.nomFichier}
                </a>{" "}
                — {formaterDate(version.deposeLe)}
                {version.deposePar ? `, ${version.deposePar}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export default async function PageModelesDocuments() {
  const resultat = await listerModelesDocuments(await contexteLecture());
  if (!resultat.succes) notFound();
  const parSociete = new Map<string, ModeleDeSociete[]>();
  const { modeles, mentionAvocat } = resultat.donnees;
  for (const modele of modeles) parSociete.set(modele.societe.nom, [...(parSociete.get(modele.societe.nom) ?? []), modele]);

  return (
    <>
      <EnTetePage
        titre="Modèles de documents"
        sousTitre="PTF, ordre de mission et suivi de mission : un modèle Word par société. Chaque dépôt est une version ; la plus récente sert à générer."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        {/* Conseil de direction (lot 11c, C1) : le service ne le rend qu'à qui le lit. */}
        {mentionAvocat ? (
          <p className="flex items-start gap-2 rounded-lg border border-attention bg-attention-doux px-4 py-3 text-sm text-texte">
            <Scale className="mt-0.5 size-4 shrink-0 text-attention" />
            {mentionAvocat}
          </p>
        ) : null}
        {[...parSociete].map(([societe, modeles]) => (
          <Carte key={societe}>
            <EnTeteCarte titre={societe} sousTitre="Le modèle de la société qui porte le besoin ou la mission." />
            <div className="divide-y divide-bordure">
              {modeles.map((modele) => (
                <Modele key={modele.type} modele={modele} />
              ))}
            </div>
          </Carte>
        ))}
        <Carte>
          <EnTeteCarte
            titre="Les champs d'un modèle"
            sousTitre="Un champ s'écrit entre accolades, {comme_ceci}. Un champ absent de cette liste fait refuser le dépôt ; une donnée que le CRM n'a pas s'imprime « [à compléter] »."
          />
          <div className="grid gap-6 px-5 py-4 lg:grid-cols-3">
            {TYPES_MODELE_DOCUMENT.map((type) => (
              <div key={type.valeur} className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold text-texte">{type.libelle}</h3>
                <ul className="flex flex-col gap-0.5 text-xs">
                  {CHAMPS_MODELE[type.valeur].map((champ) => (
                    <li key={champ.nom}>
                      <code className="text-marque-texte">{`{${champ.nom}}`}</code> <span className="text-texte-doux">{champ.libelle}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Carte>
      </div>
    </>
  );
}
