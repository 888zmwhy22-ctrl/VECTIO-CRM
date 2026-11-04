"use client";

/**
 * =============================================================================
 *  Le processus d'un candidat : où il en est, et ce qu'il manque pour avancer
 * =============================================================================
 *  La frise montre les étapes en usage (EC3 n'apparaît que si le processus
 *  compte 3 niveaux). Sous la frise, l'écran ANNONCE ce qui manque pour
 *  l'étape suivante, avant tout clic : le service le refuserait de toute
 *  façon, mais personne n'aime découvrir une règle par un message d'erreur.
 *
 *  Pour la Propal, le statut et le montant proposés se saisissent au moment
 *  du passage : c'est là qu'ils sont fixés.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Loader2 } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  STATUTS_CANDIDAT,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { changerEtapeCandidat } from "@/app/candidats/actions";

export function ProcessusCandidat({
  candidatId,
  etape,
  statut,
  etapeSuivante,
  manques,
  lectureSeule,
}: {
  candidatId: string;
  etape: string;
  statut: string;
  etapeSuivante: string | null;
  manques: string[];
  lectureSeule: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [contrat, setContrat] = useState("");
  const [montant, setMontant] = useState("");

  const rangActuel = ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === etape);
  const statutLu = lireReferentiel(STATUTS_CANDIDAT, statut);
  const enProcess = statut === "EN_PROCESS";
  const suivante = etapeSuivante ? lireReferentiel(ETAPES_RECRUTEMENT, etapeSuivante) : null;

  function passer(cible: string, proposition?: { propositionContrat: string; propositionMontant: string }) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerEtapeCandidat(candidatId, cible, proposition);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Processus de recrutement"
        action={
          <Badge ton={statutLu.ton} petit title={statutLu.aide}>
            {statutLu.libelle}
          </Badge>
        }
      />

      {/* --- La frise --- */}
      <ol className="flex flex-wrap items-center gap-1.5 px-5 pt-4">
        {ETAPES_RECRUTEMENT_EN_USAGE.map((entree, index) => {
          const franchie = index < rangActuel;
          const courante = index === rangActuel;
          return (
            <li key={entree.valeur} className="flex items-center gap-1.5">
              <span
                title={entree.aide}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
                  courante
                    ? "border-marque/50 bg-marque/15 font-semibold text-texte"
                    : franchie
                      ? "border-succes/30 text-succes"
                      : "border-bordure text-texte-faible",
                )}
              >
                {franchie ? <Check className="size-3" /> : null}
                {entree.libelle}
              </span>
              {index < ETAPES_RECRUTEMENT_EN_USAGE.length - 1 ? (
                <ChevronRight className="size-3 text-texte-faible" />
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="space-y-3 p-5">
        {!enProcess ? (
          <p className="text-sm text-texte-doux">
            Le candidat n&apos;est plus en process ({statutLu.libelle.toLowerCase()}) : remettez-le
            « En process » depuis sa fiche pour reprendre le recrutement.
          </p>
        ) : suivante ? (
          <>
            <p className="text-sm text-texte">
              Prochaine étape : <span className="font-semibold">{suivante.libelle}</span>
            </p>
            {manques.length > 0 ? (
              <div className="rounded-lg border border-attention/30 bg-attention/[0.06] p-3">
                <p className="text-xs font-medium text-attention">Il manque :</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-texte-doux">
                  {manques.map((manque) => (
                    <li key={manque}>{manque}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {lectureSeule ? null : etapeSuivante === "PROPAL" && manques.every((m) => m.startsWith("le statut proposé") || m.startsWith("le montant proposé")) ? (
              // Seuls les éléments de la proposition manquent : on les saisit ici.
              <div className="flex flex-wrap items-end gap-2">
                <ListeChoix
                  aria-label="Statut proposé"
                  options={[
                    { valeur: "SALARIE", libelle: "Salarié" },
                    { valeur: "FREELANCE", libelle: "Freelance" },
                  ]}
                  valeur={contrat}
                  surChangement={setContrat}
                  placeholder="Statut proposé…"
                  className="w-44"
                />
                <Champ
                  aria-label="Montant proposé"
                  type="number"
                  min={0}
                  value={montant}
                  onChange={(e) => setMontant(e.target.value)}
                  placeholder={contrat === "FREELANCE" ? "TJM (€)" : "Salaire (k€ / an)"}
                  className="h-8 w-40 text-xs"
                />
                <Bouton
                  type="button"
                  taille="sm"
                  variante="principal"
                  disabled={enCours || !contrat || !montant}
                  onClick={() => passer("PROPAL", { propositionContrat: contrat, propositionMontant: montant })}
                >
                  Faire la Propal
                </Bouton>
              </div>
            ) : (
              <Bouton
                type="button"
                taille="sm"
                variante="principal"
                disabled={enCours || manques.length > 0}
                onClick={() => passer(etapeSuivante!)}
              >
                {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Passer en {suivante.libelle}
              </Bouton>
            )}
          </>
        ) : (
          <p className="text-sm text-succes">Recrutement abouti : contrat signé.</p>
        )}

        {/* Revenir en arrière : pour corriger une erreur, toujours permis. */}
        {lectureSeule || rangActuel <= 0 ? null : (
          <details className="text-xs text-texte-doux">
            <summary className="cursor-pointer hover:text-texte">Revenir à une étape précédente</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ETAPES_RECRUTEMENT_EN_USAGE.slice(0, rangActuel).map((entree) => (
                <button
                  key={entree.valeur}
                  type="button"
                  disabled={enCours}
                  onClick={() => passer(entree.valeur)}
                  className="rounded border border-bordure px-2 py-0.5 hover:text-texte"
                >
                  {entree.libelle}
                </button>
              ))}
            </div>
          </details>
        )}

        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    </Carte>
  );
}
