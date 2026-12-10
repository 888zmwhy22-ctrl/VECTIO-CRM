"use client";

/**
 * =============================================================================
 *  Corriger une mission (corrections terrain V1, point 7)
 * =============================================================================
 *  Le service existait (`modifierMission`), aucun écran ne l'appelait : une
 *  mission créée au R+ ne se corrigeait plus. Ce formulaire s'ouvre depuis la
 *  carte « Conditions ».
 *
 *  CE QUE L'ÉCRAN NE DÉCIDE PAS : qui a le droit (porteur et sa ligne), qui
 *  peut corriger le TJM ou le coût (deux permissions à part), ni si une date
 *  est acceptable. Il grise ce que le service refuserait, mais c'est le
 *  service qui tranche (règle 15). Les champs qu'il ne montre pas — client,
 *  contact, agence, porteur — repartent tels quels, en champs cachés.
 * =============================================================================
 */

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Pencil } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { enregistrerMission } from "@/app/missions/actions";
import type { ResultatAction } from "@/lib/validations";

export type MissionModifiable = {
  id: string;
  compteId: string;
  contactId: string | null;
  agenceId: string | null;
  proprietaireId: string | null;
  entite: string;
  tjmVendu: number | null;
  coutJournalier: number | null;
  demarragePrevuLe: string;
  demarrageReelLe: string | null;
  finPrevueLe: string | null;
  lieu: string | null;
  notes: string | null;
  fraisTransportsEnCommun: boolean;
  fraisForfaitSite: boolean;
  fraisTicketRestaurant: boolean;
};

/** Les cases « FRAIS » de l'ordre de mission (lot « Documents de mission »). */
const CASES_FRAIS = [
  { nom: "fraisTransportsEnCommun", libelle: "Transports en commun" },
  { nom: "fraisForfaitSite", libelle: "Forfait de 4 € par jour travaillé sur site" },
  { nom: "fraisTicketRestaurant", libelle: "Un ticket restaurant par jour travaillé" },
] as const;

function Enregistrer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" disabled={pending} taille="sm" variante="principal">
      {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      Enregistrer les corrections
    </Bouton>
  );
}

export function FormulaireMission({
  mission,
  peutCorrigerTjm,
  peutCorrigerCout,
}: {
  mission: MissionModifiable;
  peutCorrigerTjm: boolean;
  peutCorrigerCout: boolean;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer] = useActionState(
    async (_precedent: ResultatAction | null, donnees: FormData) => {
      const resultat = await enregistrerMission(mission.id, donnees);
      // Réussi : on referme et la fiche se relit — dans l'action, pas dans un
      // effet, qui ajouterait un rendu pour rien.
      if (resultat.succes) {
        setOuvert(false);
        router.refresh();
      }
      return resultat;
    },
    null,
  );
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  const v = (nom: string, defaut: string | number | null) =>
    (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? (defaut === null ? "" : String(defaut));

  if (!ouvert) {
    return (
      <Bouton type="button" taille="sm" variante="secondaire" onClick={() => setOuvert(true)}>
        <Pencil className="mr-1.5 size-3.5" />
        Corriger
      </Bouton>
    );
  }

  return (
    <form action={envoyer} className="grid basis-full gap-4 border-t border-bordure pt-5 sm:grid-cols-2">
      {/* Ce que l'écran ne montre pas repart tel quel. */}
      <input type="hidden" name="compteId" value={mission.compteId} />
      <input type="hidden" name="contactId" value={mission.contactId ?? ""} />
      <input type="hidden" name="agenceId" value={mission.agenceId ?? ""} />
      <input type="hidden" name="proprietaireId" value={mission.proprietaireId ?? ""} />
      <input type="hidden" name="entite" value={mission.entite} />

      <ChampFormulaire id="demarragePrevuLe" libelle="Démarrage prévu" obligatoire erreurs={erreurs?.demarragePrevuLe}>
        <Champ id="demarragePrevuLe" name="demarragePrevuLe" type="date" defaultValue={v("demarragePrevuLe", mission.demarragePrevuLe)} required />
      </ChampFormulaire>
      {mission.demarrageReelLe ? (
        <ChampFormulaire
          id="demarrageReelLe"
          libelle="Démarrage réel (D+)"
          aide="Corrige les indicateurs et le variable ; un mois déjà validé passe en régularisation."
          erreurs={erreurs?.demarrageReelLe}
        >
          <Champ id="demarrageReelLe" name="demarrageReelLe" type="date" defaultValue={v("demarrageReelLe", mission.demarrageReelLe)} required />
        </ChampFormulaire>
      ) : (
        <div className="hidden sm:block" />
      )}
      <ChampFormulaire id="finPrevueLe" libelle="Fin prévue" erreurs={erreurs?.finPrevueLe}>
        <Champ id="finPrevueLe" name="finPrevueLe" type="date" defaultValue={v("finPrevueLe", mission.finPrevueLe)} />
      </ChampFormulaire>
      <ChampFormulaire id="lieu" libelle="Lieu" erreurs={erreurs?.lieu}>
        <Champ id="lieu" name="lieu" placeholder="Lyon, site client" defaultValue={v("lieu", mission.lieu)} />
      </ChampFormulaire>

      <ChampFormulaire
        id="tjmVendu"
        libelle="TJM vendu (€)"
        obligatoire
        aide={peutCorrigerTjm ? undefined : "Réservé à la permission « Saisir le TJM vendu »."}
        erreurs={erreurs?.tjmVendu}
      >
        <Champ id="tjmVendu" name="tjmVendu" inputMode="numeric" defaultValue={v("tjmVendu", mission.tjmVendu)} readOnly={!peutCorrigerTjm} />
      </ChampFormulaire>
      {peutCorrigerCout ? (
        <ChampFormulaire id="coutJournalier" libelle="Coût journalier saisi (€)" aide="Vide : le coût se calcule (salaire et paramètres financiers, ou TJM d'achat)." erreurs={erreurs?.coutJournalier}>
          <Champ id="coutJournalier" name="coutJournalier" inputMode="numeric" defaultValue={v("coutJournalier", mission.coutJournalier)} />
        </ChampFormulaire>
      ) : (
        <div className="hidden sm:block" />
      )}

      <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
        <legend className="mb-1 text-xs font-semibold text-texte-doux">Frais (imprimés sur l&apos;ordre de mission)</legend>
        {/* Une case décochée n'est pas envoyée : ce repère dit à l'action que
            les trois cases étaient à l'écran, donc qu'une absente vaut « non ». */}
        <input type="hidden" name="fraisAffiches" value="oui" />
        {CASES_FRAIS.map((frais) => (
          <label key={frais.nom} className="flex cursor-pointer items-center gap-2 text-sm text-texte">
            <input
              type="checkbox"
              name={frais.nom}
              defaultChecked={etat && !etat.succes && etat.valeurs ? etat.valeurs[frais.nom] === "on" : mission[frais.nom]}
              className="size-4 accent-marque"
            />
            {frais.libelle}
          </label>
        ))}
      </fieldset>

      <ChampFormulaire id="notes" libelle="Notes" erreurs={erreurs?.notes} className="sm:col-span-2">
        <ZoneTexte id="notes" name="notes" rows={3} defaultValue={v("notes", mission.notes)} />
      </ChampFormulaire>

      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Enregistrer />
        <Bouton type="button" taille="sm" variante="secondaire" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
        {etat && !etat.succes ? (
          <p role="alert" className="text-xs text-danger">
            {etat.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
