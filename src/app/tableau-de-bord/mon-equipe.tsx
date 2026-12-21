"use client";

/**
 * =============================================================================
 *  « Mon équipe » : une ligne par personne, Business OU Recrutement
 *  (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Pas de tableau à rallonge : un sélecteur « Business | Recrutement » en tête
 *  bascule les colonnes — sept chiffres au plus, plus le nom, qui tiennent
 *  dans l'écran sans défiler sur le côté. Le LECTEUR en tête, racine de
 *  l'arbre et marqué « moi » (21/12/2026), sa chaîne en cascade dessous ;
 *  « Total · moi + mon équipe » en bas, somme exacte des lignes — le total
 *  du périmètre (calculé par le service). Un clic sur un nom ouvre le
 *  tableau de bord de la personne seule ; un clic sur une case, son détail
 *  dans le tiroir.
 * =============================================================================
 */

import { useState } from "react";
import Link from "next/link";
import { Carte } from "@/components/ui/primitives";
import { BoutonDetail } from "@/app/tableau-de-bord/detail-tableau";
import { cn } from "@/lib/utils";
import {
  arborescence,
  attributsLigneArborescence,
  CellulePersonneArborescence,
  classesLigneArborescence,
} from "@/components/pilotage/arborescence-personnes";

type Cellule = { realise: number; cible: number | null };
type Colonne = { indicateur: string; libelle: string };
type Ligne = {
  id: string;
  nom: string;
  /** « Prénom N. » : jamais coupé par la marque « moi » ; le nom complet au survol. */
  nomCourt: string;
  profondeur: number;
  /** Le lecteur : la racine de l'arbre, marquée « moi » (21/12/2026). */
  estMoi: boolean;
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
  // La hiérarchie, ASSUMÉE (10/12/2026) : des traits fins relient chaque N-1
  // à son manager, mis en avant ; les chiffres restent alignés à droite.
  const noeuds = arborescence(lignes.map((ligne) => ligne.profondeur));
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
          <col className="w-[30%]" />
          {colonnes.map((colonne) => (
            <col key={colonne.indicateur} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-bordure">
            <th className="px-2 py-2 text-left">
              <span className="label-vectio">Personne</span>
            </th>
            {colonnes.map((colonne) => (
              <th key={colonne.indicateur} className="px-2 py-2 text-right leading-tight">
                <span className="label-vectio">{colonne.libelle}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, i) => {
            const noeud = noeuds[i]!;
            return (
              <tr
                key={ligne.id}
                data-personne={ligne.id}
                {...attributsLigneArborescence(noeud, ligne.estMoi)}
                className={classesLigneArborescence(noeud, ligne.id === selection, ligne.estMoi)}
              >
                <CellulePersonneArborescence noeud={noeud} nom={ligne.nom} libelle={ligne.nomCourt} href={ligne.href} racine={ligne.estMoi} />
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
            );
          })}
          <tr className="border-t-2 border-bordure-forte bg-surface-basse font-semibold" data-total-equipe>
            <td className="px-3 py-2.5 text-texte">Total · moi + mon équipe</td>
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
  // L'objectif occupe TOUJOURS la même largeur, vide ou non : le chiffre
  // fait reste aligné d'une ligne à l'autre, jamais décalé par un « /12 ».
  const contenu = (
    <span className="inline-flex items-baseline justify-end">
      <span className={realise > 0 ? "font-semibold text-texte" : "text-texte-doux"}>{realise}</span>
      <span className="inline-block w-8 text-left text-xs text-texte-doux">
        {cellule?.cible !== null && cellule?.cible !== undefined ? `/${cellule.cible}` : ""}
      </span>
    </span>
  );
  return (
    <td
      className="px-2 py-1 text-right tabular-nums"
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
