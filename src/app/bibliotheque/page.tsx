/**
 * =============================================================================
 *  Bibliothèque documentaire (lot 11a, ISO 9001, 7.5)
 * =============================================================================
 *  Les modèles du groupe, société par société, avec leur fiche ISO. Tout le
 *  monde la LIT : la norme veut l'information documentée disponible là où
 *  elle sert. Seul le COSMIC FOUNDER la gère (décision D1) — le service le
 *  décide, ces formulaires ne s'affichent que pour lui par politesse.
 *
 *  Aucune entrée de menu (règle 34) : on y arrive par ⌘K et par l'onglet
 *  Qualité du tableau de bord.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, Lightbulb } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireBibliotheque, rechercherDocuments, type ModeleDeBibliotheque } from "@/lib/services/bibliotheque";
import { listerSocietes } from "@/lib/services/societes";
import { formaterDate } from "@/lib/utils";
import { ETAPES_MODELE, libelle } from "@/lib/referentiels";
import { BoutonRetrait, FicheModele, NouveauModele, NouvelleVersion, type OptionsClassement } from "./gestion";
import { RechercheDocuments, type CriteresRecherche } from "./recherche-documents";
import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";

export const metadata: Metadata = { title: "Bibliothèque documentaire" };
export const dynamic = "force-dynamic";

type Libelles = Map<string, string>;

function Modele({
  modele,
  processus,
  natures,
  peutGerer,
  options,
}: {
  modele: ModeleDeBibliotheque;
  processus: Libelles;
  natures: Libelles;
  peutGerer: boolean;
  options: OptionsClassement;
}) {
  const version = modele.enVigueur;
  return (
    <li className="flex flex-col gap-3 border-t border-bordure px-5 py-4 first:border-t-0" data-modele={modele.code ?? modele.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-texte">
            {modele.code ? <span className="mr-2 font-mono text-texte-doux">{modele.code}</span> : null}
            {modele.intitule}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-texte-doux">
            <Badge petit>{modele.societe.nom}</Badge>
            {modele.processusCode ? <span>{processus.get(modele.processusCode) ?? modele.processusCode}</span> : null}
            {modele.natureCode ? <span>· {natures.get(modele.natureCode) ?? modele.natureCode}</span> : null}
            {modele.moteur ? <span>· rempli par le CRM ({modele.moteur})</span> : null}
            {modele.etape ? <span data-etape-modele={modele.etape}>· se génère à l&apos;étape {libelle(ETAPES_MODELE, modele.etape)}</span> : null}
            {modele.retireLe ? (
              <Badge petit ton="attention">
                Retiré le {formaterDate(modele.retireLe)}
              </Badge>
            ) : null}
          </div>
        </div>
        {version ? (
          <a
            href={`/bibliotheque/fichier/${version.id}`}
            className="inline-flex shrink-0 items-center gap-1 text-xs text-marque-texte hover:text-marque-texte-fort"
          >
            <Download className="size-3.5" />
            Version {version.numero}
            {version.indiceIso ? ` (${version.indiceIso})` : ""} · {formaterDate(version.deposeLe)}
          </a>
        ) : null}
      </div>

      {modele.conseils && modele.conseils.length > 0 ? (
        <p className="flex items-start gap-1.5 text-xs text-attention">
          <Lightbulb className="mt-0.5 size-3.5 shrink-0" />
          <span>Conseil de direction : {modele.conseils.join(" ")}</span>
        </p>
      ) : null}

      {peutGerer ? (
        <details className="rounded-md border border-bordure px-3 py-2">
          <summary className="cursor-pointer text-xs text-texte-doux">Gérer ce modèle</summary>
          <div className="mt-3 flex flex-col gap-4">
            <FicheModele
              modeleId={modele.id}
              codeFige={Boolean(modele.code)}
              avecEtape={!modele.moteur}
              options={options}
              initiales={{
                code: modele.code ?? "",
                intitule: modele.intitule,
                processusCode: modele.processusCode ?? "",
                natureCode: modele.natureCode ?? "",
                etape: modele.etape ?? "",
                conditionStatut: modele.conditionStatut ?? "",
                conditionCadre: modele.conditionCadre ?? "",
                conditionContrat: modele.conditionContrat ?? "",
              }}
            />
            {modele.moteur ? (
              <p className="text-xs text-texte-doux">
                Ses versions se déposent dans Administration › Modèles de documents, qui en vérifie les champs.
              </p>
            ) : (
              <>
                {!modele.retireLe ? <NouvelleVersion modeleId={modele.id} libelle={modele.intitule} /> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <BoutonRetrait modeleId={modele.id} retire={Boolean(modele.retireLe)} />
                  {modele.retireLe ? <SuppressionDeLaFiche objet="MODELE_DOCUMENT" id={modele.id} /> : null}
                </div>
              </>
            )}
            {modele.versions && modele.versions.length > 1 ? (
              <ul className="space-y-1 text-xs text-texte-doux">
                {modele.versions.slice(1).map((ancienne) => (
                  <li key={ancienne.id}>
                    <a href={`/bibliotheque/fichier/${ancienne.id}`} className="hover:underline">
                      Version {ancienne.numero}
                      {ancienne.indiceIso ? ` (${ancienne.indiceIso})` : ""} · {ancienne.nomFichier} · {formaterDate(ancienne.deposeLe)}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </details>
      ) : null}
    </li>
  );
}

/** Un paramètre d'adresse peut arriver plusieurs fois : on garde le premier, jamais un tableau. */
function premier(valeur: string | string[] | undefined): string {
  return (Array.isArray(valeur) ? valeur[0] : valeur) ?? "";
}

export default async function PageBibliotheque({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const parametres = await searchParams;
  const criteres: CriteresRecherche = {
    texte: premier(parametres.texte),
    processus: premier(parametres.processus),
    type: premier(parametres.type),
    societe: premier(parametres.societe),
    statut: premier(parametres.statut),
    du: premier(parametres.du),
    au: premier(parametres.au),
  };
  const contexte = await contexteLecture();
  const [resultat, recherche, toutesLesSocietes] = await Promise.all([
    lireBibliotheque(contexte),
    rechercherDocuments(criteres, contexte),
    listerSocietes(),
  ]);
  if (!resultat.succes) notFound();
  const { modeles, peutGerer, gabaritCode, processus, natures } = resultat.donnees;
  const libellesProcessus: Libelles = new Map(processus.map((p) => [p.code, p.libelle]));
  const libellesNatures: Libelles = new Map(natures.map((n) => [n.code, n.libelle]));

  const societes = toutesLesSocietes.filter((s) => !s.couvreLeGroupe);
  const options: OptionsClassement = {
    societes: societes.map((s) => ({ valeur: s.code, libelle: s.nom })),
    processus: processus.filter((p) => p.actif).map((p) => ({ valeur: p.code, libelle: `${p.code} — ${p.libelle}` })),
    natures: natures.filter((n) => n.actif).map((n) => ({ valeur: n.code, libelle: `${n.code} — ${n.libelle}` })),
  };

  // Rangés par processus, dans l'ordre du plan de classement ; un modèle non classé vient en dernier.
  const groupes = [...processus.map((p) => ({ code: p.code as string | null, libelle: p.libelle })), { code: null, libelle: "Non classés" }]
    .map((groupe) => ({ ...groupe, modeles: modeles.filter((m) => (m.processusCode ?? null) === groupe.code) }))
    .filter((groupe) => groupe.modeles.length > 0);

  return (
    <>
      <EnTetePage
        titre="Bibliothèque documentaire"
        sousTitre="Les modèles en vigueur de chaque société, et la recherche des documents rangés sur les fiches que vous voyez."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <RechercheDocuments
          criteres={criteres}
          options={{
            processus: processus.map((p) => ({ valeur: p.code, libelle: `${p.code} — ${p.libelle}` })),
            societes: societes.map((s) => ({ valeur: s.code, libelle: s.nom })),
          }}
          resultat={recherche.succes ? recherche.donnees : { erreur: recherche.message }}
        />

        {groupes.length === 0 ? (
          <Carte>
            <EnTeteCarte titre="Modèles" />
            <p className="px-5 py-4 text-sm text-texte-doux">Aucun modèle n&apos;est encore déposé.</p>
          </Carte>
        ) : (
          groupes.map((groupe) => (
            <Carte key={groupe.code ?? "non-classes"}>
              <EnTeteCarte titre={groupe.code ? `${groupe.code} — ${groupe.libelle}` : groupe.libelle} />
              <ul>
                {groupe.modeles.map((modele) => (
                  <Modele
                    key={modele.id}
                    modele={modele}
                    processus={libellesProcessus}
                    natures={libellesNatures}
                    peutGerer={peutGerer}
                    options={options}
                  />
                ))}
              </ul>
            </Carte>
          ))
        )}

        {peutGerer ? (
          <Carte>
            <EnTeteCarte
              titre="Ajouter un modèle à la bibliothèque"
              sousTitre={`Politique, procédure, formulaire à imprimer : un Word ou un PDF. Codification en vigueur : ${gabaritCode ?? "aucune"}.`}
            />
            <div className="px-5 py-4">
              <NouveauModele options={options} />
            </div>
          </Carte>
        ) : null}
      </div>
    </>
  );
}
