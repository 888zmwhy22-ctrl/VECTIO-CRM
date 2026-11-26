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
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { Badge } from "@/components/ui/badge";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  CONTRATS_PROPOSABLES,
  STATUTS_CANDIDAT,
  lireReferentiel,
  remunerationDe,
} from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { changerEtapeCandidat } from "@/app/candidats/actions";
import { ListeManques, plusRienAilleurs } from "@/components/manques/liste-manques";
import { useBrouillon, useDefilerALaReprise, useReprise } from "@/components/manques/brouillon";
import type { ManqueAffiche } from "@/lib/manques";
import type { OptionSimple } from "@/lib/options-formulaire";

export function ProcessusCandidat({
  candidatId,
  etape,
  statut,
  etapeSuivante,
  manques: manquesSuivante,
  propalDirecte,
  utilisateurs,
  lectureSeule,
}: {
  candidatId: string;
  etape: string;
  statut: string;
  etapeSuivante: string | null;
  manques: ManqueAffiche[];
  /**
   * L'EC suivant est facultatif (corrections terrain V1) : ce qui manque pour
   * aller DIRECTEMENT en Propal. `null` quand ce raccourci n'existe pas.
   */
  propalDirecte: { manques: ManqueAffiche[] } | null;
  /** Pour l'EC saisi sur place : qui peut l'avoir mené. */
  utilisateurs: OptionSimple[];
  lectureSeule: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const cleAction = `etape-candidat:${candidatId}`;
  const [contrat, setContrat] = useState("");
  // Le montant suit le statut proposé (corrections terrain V1) : un salaire
  // en centimes bruts annuels (`ChampSalaire`), ou un TJM en euros.
  const [salaireCentimes, setSalaireCentimes] = useState<number | null>(null);
  const [tjm, setTjm] = useState("");
  const montant = remunerationDe(contrat) === "TJM" ? tjm : salaireCentimes === null ? "" : String(salaireCentimes);
  // Choisir la Propal sans passer par l'EC facultatif : la cible et ce qui
  // manque changent, le reste de l'écran est le même.
  const [versPropal, setVersPropal] = useState(false);
  const raccourci = versPropal && propalDirecte !== null;
  const cible = raccourci ? "PROPAL" : etapeSuivante;
  const manques = raccourci ? propalDirecte.manques : manquesSuivante;

  // La saisie de la Propal survit à un aller-retour (texte seulement), et
  // s'efface dès que le passage aboutit.
  const { brouillon } = useReprise(cleAction);
  const [brouillonApplique, setBrouillonApplique] = useState(false);
  if (brouillon && !brouillonApplique) {
    setBrouillonApplique(true);
    setContrat(brouillon.contrat ?? "");
    setTjm(brouillon.tjm ?? "");
    setSalaireCentimes(brouillon.salaireCentimes ? Number(brouillon.salaireCentimes) : null);
  }
  const effacerLeBrouillon = useBrouillon(
    cleAction,
    { contrat, tjm, salaireCentimes: salaireCentimes === null ? "" : String(salaireCentimes) },
    Boolean(contrat || montant),
  );
  const zone = useDefilerALaReprise<HTMLDivElement>(brouillonApplique);

  // Tout est levé, sauf ce qui part avec le passage lui-même : un clic suffit.
  const pret =
    plusRienAilleurs(manques, new Set()) &&
    manques.every((manque) =>
      manque.code === "CANDIDAT_PROPOSITION_CONTRAT"
        ? Boolean(contrat)
        : manque.code === "CANDIDAT_PROPOSITION_MONTANT"
          ? Boolean(montant)
          : true,
    );

  const rangActuel = ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === etape);
  const statutLu = lireReferentiel(STATUTS_CANDIDAT, statut);
  const enProcess = statut === "EN_PROCESS";
  const suivante = cible ? lireReferentiel(ETAPES_RECRUTEMENT, cible) : null;

  function passer(
    cible: string,
    proposition?: { propositionContrat: string; propositionSalaireCentimes?: string; propositionTjm?: string },
  ) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerEtapeCandidat(candidatId, cible, proposition);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      effacerLeBrouillon();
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
                    ? "border-marque/50 bg-marque-doux font-semibold text-texte"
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

      {/* La cible d'un « aller à » depuis un démarrage : on y complète les EC. */}
      <div ref={zone} id="processus" data-champ="processus" className="space-y-3 p-5">
        {suivante ? (
          <>
            <p className="text-sm text-texte">
              Prochaine étape : <span className="font-semibold">{suivante.libelle}</span>
            </p>

            {propalDirecte && etapeSuivante && !lectureSeule && enProcess ? (
              <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Étape visée">
                {[
                  { valeur: false, libelle: `Passer en ${lireReferentiel(ETAPES_RECRUTEMENT, etapeSuivante).libelle}` },
                  { valeur: true, libelle: "Aller directement en Propal" },
                ].map((choix) => (
                  <button
                    key={choix.libelle}
                    type="button"
                    aria-pressed={versPropal === choix.valeur}
                    onClick={() => setVersPropal(choix.valeur)}
                    className={cn(
                      "rounded-full border px-2.5 py-1",
                      versPropal === choix.valeur
                        ? "border-marque/50 bg-marque-doux font-semibold text-texte"
                        : "border-bordure text-texte-doux hover:text-texte",
                    )}
                  >
                    {choix.libelle}
                  </button>
                ))}
                <span className="self-center text-texte-faible">
                  Les entretiens après l&apos;EC1 sont facultatifs.
                </span>
              </div>
            ) : null}

            {/* Lot « Débloquer en un clic » : chaque manque se complète ICI —
                CV, disponibilité, EC mené, remise en process — puis le passage
                se fait d'un clic. Le service revérifie tout au passage. */}
            <ListeManques
              manques={lectureSeule ? manques.map((manque) => ({ ...manque, resolution: null })) : manques}
              cleAction={cleAction}
              surLeve={() => router.refresh()}
              donnees={{ utilisateurs }}
              champAction={(champ) =>
                champ === "propositionContrat" ? (
                  <ListeChoix
                    aria-label="Statut proposé"
                    options={CONTRATS_PROPOSABLES}
                    valeur={contrat}
                    surChangement={setContrat}
                    placeholder="Statut proposé…"
                    className="w-44"
                  />
                ) : champ === "propositionMontant" ? (
                  remunerationDe(contrat) === "TJM" ? (
                    <Champ
                      aria-label="TJM proposé"
                      inputMode="numeric"
                      value={tjm}
                      onChange={(e) => setTjm(e.target.value)}
                      placeholder="TJM (€ / jour)"
                      className="h-8 w-40 text-xs"
                    />
                  ) : (
                    <ChampSalaire
                      aria-label="Salaire proposé"
                      name="salaireProposeEcran"
                      valeurInitialeCentimes={salaireCentimes}
                      surChangement={setSalaireCentimes}
                      compact
                    />
                  )
                ) : null
              }
            />

            {lectureSeule || !enProcess ? null : (
              <Bouton
                type="button"
                taille="sm"
                variante="principal"
                disabled={enCours || !pret}
                onClick={() =>
                  passer(
                    cible!,
                    cible === "PROPAL"
                      ? remunerationDe(contrat) === "TJM"
                        ? { propositionContrat: contrat, propositionTjm: tjm }
                        : { propositionContrat: contrat, propositionSalaireCentimes: montant }
                      : undefined,
                  )
                }
              >
                {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {cible === "PROPAL" ? "Faire la Propal" : `Passer en ${suivante.libelle}`}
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
