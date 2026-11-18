"use client";

/**
 * =============================================================================
 *  Ce qui manque, et comment le lever — dans la fenêtre du blocage
 * =============================================================================
 *  Un seul composant pour tous les blocages du CRM (lot « Débloquer en un
 *  clic »). Pour chaque manque, selon ce que le service a résolu POUR QUI
 *  REGARDE :
 *    - SUR PLACE : l'éditeur s'affiche sous la ligne ;
 *    - ALLER À   : un bouton ouvre l'écran exact, avec l'adresse de retour ;
 *    - DEMANDER  : à qui s'adresser — sans bouton, la personne n'a pas le
 *                  droit de le lever, et un bouton mènerait à un refus ;
 *    - un REFUS  : la règle qui l'impose, sans aucune action.
 *  Sans résolution (fonction éteinte par son interrupteur), la ligne reste la
 *  simple phrase d'avant ce lot.
 *
 *  Ce composant ne décide RIEN : ni ce qui manque, ni qui peut quoi. Il
 *  affiche ce que le service a rendu, et l'action d'origine repasse par son
 *  service quand on la relance.
 * =============================================================================
 */

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowUpRight, Ban, UserRound } from "lucide-react";
import { definitionDuManque, estUnChampDeLAction, type EditeurSurPlace, type ManqueAffiche } from "@/lib/manques";
import { PARAM_REPRENDRE, adresseAvecRetour } from "@/lib/reprise";
import { cn } from "@/lib/utils";
import { EDITEURS, MarqueLeve, type DonneesEditeurs, type ProprietesEditeur } from "@/components/manques/editeurs";

/** La clé qui distingue un manque d'un autre dans une même fenêtre. */
export function cleDuManque(manque: Pick<ManqueAffiche, "code" | "ficheId" | "niveau">): string {
  return [manque.code, manque.ficheId ?? "", manque.niveau ?? ""].join(":");
}

/**
 * L'action peut-elle repartir ? Oui quand il ne reste ni refus, ni manque à
 * lever ailleurs — les champs de l'action elle-même se vérifient à part,
 * par l'écran qui les tient.
 */
export function plusRienAilleurs(manques: readonly ManqueAffiche[], leves: ReadonlySet<string>): boolean {
  return manques.every((manque) => {
    if (manque.nature === "REFUS") return false;
    if (estUnChampDeLAction(manque.code)) return true;
    return leves.has(cleDuManque(manque));
  });
}

/**
 * La résolution à montrer. Un CHAMP DE L'ACTION se saisit dans la fenêtre
 * même quand l'interrupteur est éteint : la Propal et le R+ le faisaient déjà
 * avant ce lot, ce n'est pas une fonction nouvelle.
 */
function resolutionAffichee(manque: ManqueAffiche): ManqueAffiche["resolution"] {
  if (manque.resolution || !estUnChampDeLAction(manque.code)) return manque.resolution;
  const definition = definitionDuManque(manque.code);
  return definition.nature === "MANQUE" && definition.resolution === "SUR_PLACE"
    ? { mode: "SUR_PLACE", editeur: "CHAMP_ACTION", ...(definition.champ ? { champ: definition.champ } : {}) }
    : null;
}

/** Un éditeur rendu comme un composant : ses états lui appartiennent. */
function Editeur({ nom, ...proprietes }: ProprietesEditeur & { nom: EditeurSurPlace }) {
  const Composant = EDITEURS[nom];
  return <Composant {...proprietes} />;
}

export function ListeManques({
  manques,
  cleAction,
  leves = new Set<string>(),
  surLeve,
  donnees = {},
  champAction,
  avantDeQuitter,
  titre = "Il manque :",
  className,
}: {
  manques: readonly ManqueAffiche[];
  /** L'action bloquée : c'est elle que le retour d'un « aller à » rouvre. */
  cleAction: string;
  /** Les manques déjà levés dans cette fenêtre. */
  leves?: ReadonlySet<string>;
  surLeve: (manque: ManqueAffiche) => void;
  donnees?: DonneesEditeurs;
  /** Rend un champ de l'action elle-même (TJM du R+, montant de la Propal…). */
  champAction?: (champ: string) => ReactNode;
  /** Juste avant de partir sur un autre écran : garder la saisie. */
  avantDeQuitter?: () => void;
  /** L'intitulé de la liste : « Il manque : » sauf quand la réponse est ailleurs. */
  titre?: string;
  className?: string;
}) {
  const chemin = usePathname();
  const parametres = useSearchParams();
  if (manques.length === 0) return null;

  // L'adresse d'origine, sans un éventuel `reprendre` resté d'un retour
  // précédent : il est reposé par `adresseAvecRetour`.
  const restants = new URLSearchParams(parametres.toString());
  restants.delete(PARAM_REPRENDRE);
  const origine = restants.toString() ? `${chemin}?${restants.toString()}` : chemin;

  return (
    <div className={cn("rounded-lg border border-attention/30 bg-attention/[0.06] p-3", className)}>
      <p className="text-xs font-medium text-attention">{titre}</p>
      <ul className="mt-1.5 space-y-2.5">
        {manques.map((manque) => {
          const cle = cleDuManque(manque);
          const leve = leves.has(cle);
          const resolution = resolutionAffichee(manque);
          const definition = definitionDuManque(manque.code);
          return (
            <li key={cle} className="text-xs text-texte-doux" data-manque={manque.code}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cn(leve && "text-texte-faible line-through")}>{manque.libelle}</span>
                {leve ? <MarqueLeve /> : null}
                {!leve && resolution?.mode === "ALLER_A" ? (
                  <Link
                    href={adresseAvecRetour(resolution.adresse, origine, cleAction)}
                    onClick={avantDeQuitter}
                    className="inline-flex items-center gap-1 rounded-md border border-marque-texte/30 px-2 py-0.5 font-medium text-marque-texte transition-colors hover:bg-marque-doux"
                  >
                    {resolution.libelleBouton}
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                ) : null}
                {!leve && resolution?.mode === "OUVRIR" ? (
                  // Un simple lien : la réponse est ailleurs, rien à reprendre ici.
                  <Link
                    href={resolution.adresse}
                    className="inline-flex items-center gap-1 rounded-md border border-marque-texte/30 px-2 py-0.5 font-medium text-marque-texte transition-colors hover:bg-marque-doux"
                  >
                    {resolution.libelleBouton}
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                ) : null}
              </div>

              {!leve && resolution?.mode === "SUR_PLACE" ? (
                <div className="mt-1.5">
                  <Editeur
                    // La clé du manque : un éditeur ne garde pas l'état d'un autre.
                    key={cle}
                    nom={resolution.editeur}
                    manque={{ ...manque, resolution }}
                    donnees={donnees}
                    surLeve={() => surLeve(manque)}
                    champAction={champAction}
                  />
                </div>
              ) : null}

              {!leve && resolution?.mode === "DEMANDER" ? (
                <p className="mt-1 flex items-center gap-1 text-texte-faible">
                  <UserRound className="size-3.5 shrink-0" />À demander à {resolution.aQui}.
                </p>
              ) : null}

              {manque.nature === "REFUS" && definition.nature === "REFUS" ? (
                <p className="mt-1 flex items-start gap-1 text-texte-faible">
                  <Ban className="mt-0.5 size-3.5 shrink-0" />
                  {definition.pourquoi}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
