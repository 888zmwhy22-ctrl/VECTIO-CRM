"use client";

/**
 * =============================================================================
 *  « Mon équipe » : une ligne par personne, Business OU Recrutement
 *  (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Pas de tableau à rallonge : un sélecteur « Business | Recrutement » en tête
 *  bascule les colonnes — sept chiffres au plus, plus le nom, qui tiennent
 *  dans l'écran sans défiler sur le côté. « Total équipe » en bas, somme
 *  exacte des lignes (calculée par le service). Un clic sur un nom ouvre le
 *  tableau de bord de la personne seule ; un clic sur une case, son détail
 *  dans le tiroir.
 * =============================================================================
 */

import { useState } from "react";
import Link from "next/link";
import { Carte } from "@/components/ui/primitives";
import { BoutonDetail } from "@/app/tableau-de-bord/detail-tableau";
import { cn } from "@/lib/utils";

type Cellule = { realise: number; cible: number | null };
type Colonne = { indicateur: string; libelle: string };
type Ligne = {
  id: string;
  nom: string;
  profondeur: number;
  href: string;
  business: Record<string, Cellule>;
  recrutement: Record<string, Cellule>;
};
type Vue = "BUSINESS" | "RECRUTEMENT";

export function TableauMonEquipe({
  lignes,
  total,
  colonnesBusiness,
  colonnesRecrutement,
  avecRecrutement,
  selection,
  adresseEquipe,
}: {
  lignes: Ligne[];
  total: { business: Record<string, Cellule>; recrutement: Record<string, Cellule> };
  colonnesBusiness: readonly Colonne[];
  colonnesRecrutement: readonly Colonne[];
  avecRecrutement: boolean;
  selection: string | null;
  adresseEquipe: string;
}) {
  const [vue, setVue] = useState<Vue>("BUSINESS");
  const colonnes = vue === "BUSINESS" ? colonnesBusiness : colonnesRecrutement;
  const cellules = (source: { business: Record<string, Cellule>; recrutement: Record<string, Cellule> }) =>
    vue === "BUSINESS" ? source.business : source.recrutement;

  return (
    <Carte aria-label="Mon équipe" data-tableau-equipe data-vue-equipe={vue} className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold text-texte">Mon équipe</h2>
          <span className="text-xs text-texte-doux">
            ses propres chiffres · un nom ouvre son tableau de bord, une case son détail ·{" "}
            <Link href={adresseEquipe} className="text-marque-texte hover:underline">
              toute l&apos;équipe
            </Link>
          </span>
        </div>
        {avecRecrutement ? (
          <div role="group" aria-label="Colonnes affichées" className="inline-flex rounded-lg border border-bordure p-0.5">
            {(["BUSINESS", "RECRUTEMENT"] as const).map((choix) => (
              <button
                key={choix}
                type="button"
                aria-pressed={vue === choix}
                data-vue={choix}
                onClick={() => setVue(choix)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-semibold",
                  vue === choix ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte",
                )}
              >
                {choix === "BUSINESS" ? "Business" : "Recrutement"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <table className="w-full table-fixed text-sm">
        <colgroup>
          <col className="w-[28%]" />
          {colonnes.map((colonne) => (
            <col key={colonne.indicateur} />
          ))}
        </colgroup>
        <thead>
          <tr className="text-xs text-texte-doux">
            <th className="px-1.5 py-1 text-left font-semibold">Personne</th>
            {colonnes.map((colonne) => (
              <th key={colonne.indicateur} className="px-1 py-1 text-right font-semibold leading-tight">
                {colonne.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr
              key={ligne.id}
              data-personne={ligne.id}
              className={ligne.id === selection ? "border-t border-bordure bg-marque/10" : "border-t border-bordure"}
            >
              <td className="truncate px-1.5 py-1.5">
                <Link
                  href={ligne.href}
                  title={ligne.nom}
                  className="font-medium text-marque-texte hover:underline"
                  style={{ paddingLeft: `${Math.min(ligne.profondeur, 4) * 0.75}rem` }}
                >
                  {ligne.nom}
                </Link>
              </td>
              {colonnes.map((colonne) => (
                <CaseEquipe
                  key={colonne.indicateur}
                  cellule={cellules(ligne)[colonne.indicateur]}
                  vue={vue}
                  indicateur={colonne.indicateur}
                  libelle={`${colonne.libelle} · ${ligne.nom}`}
                  personneId={ligne.id}
                />
              ))}
            </tr>
          ))}
          <tr className="border-t-2 border-bordure-forte font-semibold" data-total-equipe>
            <td className="px-1.5 py-1.5 text-texte">Total équipe</td>
            {colonnes.map((colonne) => (
              <CaseEquipe key={colonne.indicateur} cellule={cellules(total)[colonne.indicateur]} vue={vue} indicateur={colonne.indicateur} />
            ))}
          </tr>
        </tbody>
      </table>
    </Carte>
  );
}

/**
 * Une case : le chiffre, et « / N » quand un objectif existe. Sans objectif,
 * le chiffre seul — jamais un anneau vide. Une case d'une personne s'ouvre
 * en détail ; celle du total, non (son détail est la carte du dessus).
 */
function CaseEquipe({
  cellule,
  vue,
  indicateur,
  libelle,
  personneId,
}: {
  cellule: Cellule | undefined;
  vue: Vue;
  indicateur: string;
  libelle?: string;
  personneId?: string;
}) {
  const realise = cellule?.realise ?? 0;
  const contenu = (
    <>
      <span className={realise > 0 ? "font-semibold text-texte" : "text-texte-doux"}>{realise}</span>
      {cellule?.cible !== null && cellule?.cible !== undefined ? (
        <span className="text-xs text-texte-doux">/{cellule.cible}</span>
      ) : null}
    </>
  );
  return (
    <td
      className="px-1 py-1 text-right tabular-nums"
      data-indicateur={indicateur}
      data-realise={realise}
      data-cible={cellule?.cible ?? ""}
    >
      {personneId && libelle ? (
        <BoutonDetail
          demande={{ bloc: vue, indicateur, personneId, titre: libelle }}
          libelle={`${libelle} : ${realise}, voir le détail`}
          className="rounded-md px-1 py-0.5 text-right"
        >
          {contenu}
        </BoutonDetail>
      ) : (
        contenu
      )}
    </td>
  );
}
