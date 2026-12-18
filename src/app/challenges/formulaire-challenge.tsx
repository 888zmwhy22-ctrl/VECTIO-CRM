"use client";

/**
 * Création d'un challenge (lot 10g) — et, depuis le 18/12/2026, sa
 * MODIFICATION tant qu'il n'est pas clôturé : le même formulaire, pré-rempli
 * par `challenge` (`lireChallengePourModification`). Ajouter ou retirer un
 * participant ne recalcule rien à part : le classement se calcule en direct
 * sur toute la fenêtre (règles 20 et 21).
 */

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Carte, Champ, Bouton } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { ChampFormulaire, SectionFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import {
  INDICATEURS_CHALLENGE,
  PERIODES_CHALLENGE,
  VISIBILITES_CHALLENGE,
  MODES_CHALLENGE,
  CALCULS_EQUIPE_CHALLENGE,
} from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import type { OptionSimple } from "@/lib/options-formulaire";
import { EQUIPES_MAX } from "@/lib/challenges";
import type { ChallengeAModifier } from "@/lib/services/challenges";

export function FormulaireChallenge({
  action,
  participants,
  challenge,
}: {
  action: (etatPrecedent: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  /** Les collaborateurs du périmètre du créateur (règle 17). */
  participants: OptionSimple[];
  /** Mode édition : les valeurs actuelles du challenge, pré-remplies. */
  challenge?: ChallengeAModifier;
}) {
  const baremeDe = (indicateur: string) => challenge?.bareme.find((b) => b.indicateur === indicateur);
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  const [mode, setMode] = useState(challenge?.mode ?? "INDIVIDUEL");
  const [periodeType, setPeriodeType] = useState(challenge?.periodeType ?? "ENTRE_DEUX_DATES");

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/challenges/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  const optionsParticipants = optionsDeFiches(participants);

  return (
    <form action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

        <SectionFormulaire titre="Le challenge" description="Son nom, sa récompense, sa visibilité.">
          <ChampFormulaire id="nom" libelle="Nom" obligatoire erreurs={erreurs?.nom} className="sm:col-span-2">
            <Champ id="nom" name="nom" required placeholder="Rush de fin d'année" defaultValue={challenge?.nom} />
          </ChampFormulaire>
          <ChampFormulaire id="visibilite" libelle="Visibilité" obligatoire erreurs={erreurs?.visibilite}>
            <ListeChoix
              id="visibilite"
              name="visibilite"
              options={VISIBILITES_CHALLENGE}
              valeurInitiale={challenge?.visibilite ?? "PRIVE"}
            />
          </ChampFormulaire>
          <ChampFormulaire id="recompense" libelle="Récompense (facultatif)" erreurs={erreurs?.recompense}>
            <Champ
              id="recompense"
              name="recompense"
              placeholder="Dîner d'équipe pour le podium"
              defaultValue={challenge?.recompense ?? undefined}
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire titre="Période" description="Depuis le début, depuis une date, ou entre deux dates.">
          <ChampFormulaire id="periodeType" libelle="Période" obligatoire erreurs={erreurs?.periodeType}>
            <ListeChoix
              id="periodeType"
              name="periodeType"
              options={PERIODES_CHALLENGE}
              valeurInitiale={periodeType}
              surChangement={setPeriodeType}
            />
          </ChampFormulaire>
          <ChampFormulaire id="periodeDebut" libelle="Début" obligatoire erreurs={erreurs?.periodeDebut}>
            <Champ id="periodeDebut" name="periodeDebut" type="date" required defaultValue={challenge?.periodeDebut} />
          </ChampFormulaire>
          {periodeType === "ENTRE_DEUX_DATES" ? (
            <ChampFormulaire id="periodeFin" libelle="Fin" obligatoire erreurs={erreurs?.periodeFin}>
              <Champ
                id="periodeFin"
                name="periodeFin"
                type="date"
                required
                defaultValue={challenge?.periodeFin ?? undefined}
              />
            </ChampFormulaire>
          ) : null}
        </SectionFormulaire>

        <SectionFormulaire
          titre="Indicateurs et barème"
          description="Un ou plusieurs indicateurs avec leurs points, OU un seul indicateur financier (CA ou marge), classé en valeur."
        >
          <div className="sm:col-span-2 flex flex-col gap-3">
            {INDICATEURS_CHALLENGE.map((indicateur) => (
              <div key={indicateur.valeur} className="flex flex-wrap items-center gap-3 rounded-lg border border-bordure p-3">
                <label className="flex min-w-[220px] flex-1 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`ind_${indicateur.valeur}`}
                    className="size-4"
                    defaultChecked={Boolean(baremeDe(indicateur.valeur))}
                  />
                  {indicateur.libelle}
                </label>
                <label className="flex items-center gap-2 text-xs text-texte-doux">
                  Points
                  <Champ
                    name={`pts_${indicateur.valeur}`}
                    type="number"
                    min={1}
                    max={1000}
                    defaultValue={baremeDe(indicateur.valeur)?.points ?? 1}
                    className="w-20"
                  />
                </label>
                {indicateur.valeur === "P_PLUS" || indicateur.valeur === "RDV" ? (
                  <label className="flex items-center gap-2 text-xs text-texte-doux">
                    <input
                      type="checkbox"
                      name={`pros_${indicateur.valeur}`}
                      className="size-4"
                      defaultChecked={baremeDe(indicateur.valeur)?.prospectsSeulement ?? false}
                    />
                    Prospects seulement
                  </label>
                ) : null}
              </div>
            ))}
            {erreurs?.bareme ? <p className="text-xs text-danger">{erreurs.bareme.join(" ")}</p> : null}
          </div>
        </SectionFormulaire>

        <SectionFormulaire titre="Participants" description="Individuel, ou par équipe composée à la main.">
          <ChampFormulaire id="mode" libelle="Mode" obligatoire erreurs={erreurs?.mode}>
            <ListeChoix id="mode" name="mode" options={MODES_CHALLENGE} valeurInitiale={mode} surChangement={setMode} />
          </ChampFormulaire>

          {mode === "INDIVIDUEL" ? (
            <ChampFormulaire
              id="utilisateurIds"
              libelle="Participants"
              obligatoire
              erreurs={erreurs?.utilisateurIds}
              className="sm:col-span-2"
            >
              <ListeChoix
                id="utilisateurIds"
                name="utilisateurIds"
                multiple
                options={optionsParticipants}
                valeurInitiale={challenge?.utilisateurIds}
                placeholder="Choisir les participants…"
              />
            </ChampFormulaire>
          ) : (
            <>
              <ChampFormulaire id="calculEquipe" libelle="Calcul du score d'équipe" obligatoire erreurs={erreurs?.calculEquipe}>
                <ListeChoix
                  id="calculEquipe"
                  name="calculEquipe"
                  options={CALCULS_EQUIPE_CHALLENGE}
                  valeurInitiale={challenge?.calculEquipe ?? "TOTAL"}
                />
              </ChampFormulaire>
              <div className="sm:col-span-2 flex flex-col gap-3">
                {Array.from({ length: EQUIPES_MAX }, (_, index) => index).map((index) => (
                  <div key={index} className="flex flex-wrap items-center gap-3 rounded-lg border border-bordure p-3">
                    <Champ
                      name={`equipeNom_${index}`}
                      placeholder={`Nom de l'équipe ${index + 1} (laisser vide si inutilisée)`}
                      defaultValue={challenge?.equipes[index]?.nom}
                      className="min-w-[200px] flex-1"
                    />
                    <div className="min-w-[240px] flex-[2]">
                      <ListeChoix
                        name={`equipeMembres_${index}`}
                        multiple
                        options={optionsParticipants}
                        valeurInitiale={challenge?.equipes[index]?.utilisateurIds}
                        placeholder="Membres de cette équipe…"
                      />
                    </div>
                  </div>
                ))}
                {erreurs?.equipes ? <p className="text-xs text-danger">{erreurs.equipes.join(" ")}</p> : null}
              </div>
            </>
          )}
        </SectionFormulaire>

        <div className="flex justify-end gap-3 px-6 py-4">
          <Bouton type="submit" variante="principal">
            {challenge ? "Enregistrer les modifications" : "Créer le challenge"}
          </Bouton>
        </div>
      </Carte>
    </form>
  );
}
