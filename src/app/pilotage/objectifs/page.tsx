/**
 * =============================================================================
 *  Fixer les objectifs (lot 10a)
 * =============================================================================
 *  Une période (semaine ou mois), et pour soi et toute sa descendance les
 *  objectifs PERSONNELS et d'ÉQUIPE, indicateur par indicateur. On n'écrit
 *  que dans les cases qu'on a le droit de fixer — ses n-1 directs, et soi
 *  si l'on n'a pas de responsable — ; le reste se lit, avec qui l'a fixé.
 *
 *  L'alerte de cohérence s'affiche sur la ligne d'équipe : la somme des
 *  objectifs personnels de l'équipe n'atteint pas l'objectif de l'équipe.
 *  Calculée à l'affichage, comme toutes les alertes (règle 20).
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien } from "@/components/ui/primitives";
import { lireObjectifs } from "@/lib/services/objectifs";
import { clePeriode, periodeSuivante } from "@/lib/periodes";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { PERIODICITES_OBJECTIF, type PeriodiciteObjectif } from "@/lib/referentiels";
import { GrilleObjectifs } from "@/app/pilotage/objectifs/grille-objectifs";

export const metadata: Metadata = { title: "Objectifs" };
export const dynamic = "force-dynamic";

export default async function PageObjectifs({
  searchParams,
}: {
  searchParams: Promise<{ periodicite?: string; debut?: string }>;
}) {
  const parametres = await searchParams;
  // Lot 16 : une semaine n'a pas d'objectif — la vue « Semaine » ramène au mois.
  const periodicite: PeriodiciteObjectif = PERIODICITES_OBJECTIF.some(
    (entree) => entree.valeur === parametres.periodicite && entree.valeur !== "SEMAINE",
  )
    ? (parametres.periodicite as PeriodiciteObjectif)
    : "MOIS";
  // Une date quelconque se ramène au début de SA période : un lien vers le
  // « 12 novembre » ouvre la semaine ou le mois qui le contient.
  const debutDemande = parametres.debut && /^\d{4}-\d{2}-\d{2}$/.test(parametres.debut)
    ? clePeriode(new Date(`${parametres.debut}T12:00:00`), periodicite)
    : clePeriode(new Date(), periodicite);

  const contexte = await contexteLecture();
  const resultat = await lireObjectifs({ periodicite, debutPeriode: debutDemande }, contexte);
  if (!resultat.succes) notFound();
  const donnees = resultat.donnees;

  const lien = (p: PeriodiciteObjectif, debut: string) => `/pilotage/objectifs?periodicite=${p}&debut=${debut}`;
  const maintenant = { SEMAINE: "Cette semaine", MOIS: "Ce mois-ci", TRIMESTRE: "Ce trimestre", ANNEE: "Cette année" };

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Tableau de bord", href: "/tableau-de-bord" }, { libelle: "Objectifs" }]}
        titre="Fixer les objectifs"
        sousTitre={`${donnees.libelle} — l'objectif de votre périmètre, et sa répartition en cascade.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="OBJECTIFS" titre={`Objectifs — ${donnees.libelle}`} /> : null}
            <BoutonLien href={lien(periodicite, donnees.precedente)} taille="sm">
              ← Précédent
            </BoutonLien>
            <BoutonLien href={lien(periodicite, clePeriode(new Date(), periodicite))} taille="sm">
              {maintenant[periodicite]}
            </BoutonLien>
            <BoutonLien href={lien(periodicite, periodeSuivante(donnees.debutPeriode, periodicite))} taille="sm">
              Suivant →
            </BoutonLien>
            {/* Le mois pour saisir ; le trimestre et l'année pour lire leur somme. */}
            {PERIODICITES_OBJECTIF.filter((entree) => entree.valeur !== periodicite && entree.valeur !== "SEMAINE").map((entree) => (
              <BoutonLien
                key={entree.valeur}
                href={lien(entree.valeur, clePeriode(new Date(), entree.valeur))}
                taille="sm"
                variante="fantome"
              >
                {entree.libelle}
              </BoutonLien>
            ))}
          </div>
        }
      />

      <div className="space-y-6 p-4 sm:p-8">
        <GrilleObjectifs donnees={donnees} />
      </div>
    </>
  );
}
