/**
 * =============================================================================
 *  Journal des modifications d'une fiche
 * =============================================================================
 *  Affiché en bas des fiches compte, contact et besoin : qui a créé, modifié,
 *  archivé ou restauré la fiche, quand, par quel canal, et pour chaque
 *  modification l'ancienne et la nouvelle valeur.
 *
 *  Composant serveur, sans JavaScript côté navigateur : le détail d'un
 *  événement se déplie avec la balise native <details>, qui fonctionne
 *  partout, se navigue au clavier et ne coûte rien.
 * =============================================================================
 */

import { Archive, History, PenLine, Plus, RotateCcw, type LucideIcon } from "lucide-react";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { ORIGINES_ECRITURE, lireReferentiel } from "@/lib/referentiels";
import type { EvenementAffiche } from "@/lib/services/journal";
import { formaterDateHeure, formaterNombre } from "@/lib/utils";

const ICONES: Record<string, LucideIcon> = {
  CREATION: Plus,
  MODIFICATION: PenLine,
  ARCHIVAGE: Archive,
  RESTAURATION: RotateCcw,
};

/** Au-delà, le détail d'une modification est replié par défaut. */
const CHANGEMENTS_DEPLIES = 3;

/** « Louis Dubarry a modifié 3 champs », en français correct. */
function phrase(evenement: EvenementAffiche): string {
  const qui = evenement.auteur ?? "Un utilisateur non identifié";
  const nombre = evenement.changements.length;

  switch (evenement.action) {
    case "CREATION":
      return `${qui} a créé la fiche`;
    case "ARCHIVAGE":
      return `${qui} a archivé la fiche`;
    case "RESTAURATION":
      return `${qui} a restauré la fiche`;
    default:
      return nombre === 1
        ? `${qui} a modifié « ${evenement.changements[0].libelle} »`
        : `${qui} a modifié ${nombre} champs`;
  }
}

export function JournalModifications({
  evenements,
  total,
  titre = "Journal des modifications",
}: {
  evenements: EvenementAffiche[];
  /** Nombre total d'événements, au-delà des derniers affichés. */
  total: number;
  /** Lot « Qualité ISO 9001 » : une fiche peut montrer deux journaux (la réclamation, ses actions). */
  titre?: string;
}) {
  return (
    <Carte data-journal-modifications="">
      <EnTeteCarte
        titre={titre}
        sousTitre={
          total === 0
            ? "Qui a modifié quoi, et quand."
            : total > evenements.length
              ? `Les ${evenements.length} derniers événements sur ${formaterNombre(total)}.`
              : `${formaterNombre(total)} événement${total > 1 ? "s" : ""} consigné${total > 1 ? "s" : ""}.`
        }
      />

      {evenements.length === 0 ? (
        <EtatVide
          icone={<History className="size-5" />}
          titre="Aucune modification consignée"
          description="Les créations, modifications, archivages et restaurations apparaîtront ici. Les fiches antérieures à la mise en place du journal n'ont pas d'historique."
          rienAFaire
        />
      ) : (
        <ol className="divide-y divide-bordure">
          {evenements.map((evenement) => {
            const Icone = ICONES[evenement.action] ?? PenLine;
            const origine = lireReferentiel(ORIGINES_ECRITURE, evenement.origine);

            return (
              <li key={evenement.evenementId} className="flex gap-3.5 px-5 py-3.5">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
                  <Icone className="size-3.5" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-texte">
                    {phrase(evenement)}
                    {/* Le canal n'est signalé que s'il sort de l'ordinaire :
                        une saisie à l'écran est le cas normal. */}
                    {evenement.origine !== "INTERFACE" ? (
                      <Badge ton={origine.ton} petit title={origine.aide}>
                        {origine.libelle}
                      </Badge>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-xs text-texte-faible">
                    {formaterDateHeure(evenement.date)}
                  </p>

                  {evenement.changements.length > 0 ? (
                    <details
                      open={evenement.changements.length <= CHANGEMENTS_DEPLIES}
                      className="group mt-2"
                    >
                      <summary className="cursor-pointer text-xs text-texte-doux transition-colors hover:text-texte">
                        Détail des changements
                      </summary>
                      <ul className="mt-1.5 space-y-1 rounded-lg border border-bordure bg-surface-basse px-3 py-2">
                        {evenement.changements.map((changement) => (
                          <li
                            key={changement.champ}
                            className="text-xs leading-relaxed break-words text-texte-doux"
                          >
                            <span className="font-medium text-texte">
                              {changement.libelle}
                            </span>{" "}
                            : <span className="text-texte-faible line-through">{changement.avant}</span>{" "}
                            → <span className="text-texte">{changement.apres}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Carte>
  );
}
