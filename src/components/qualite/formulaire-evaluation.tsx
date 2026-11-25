"use client";

/**
 * Le formulaire d'évaluation d'un prestataire : une note de 1 à 5 par critère
 * de la grille EN VIGUEUR, une conclusion, un commentaire. Le service revérifie
 * chaque note contre la grille du jour de l'évaluation.
 */

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2, Plus } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { CONCLUSIONS_EVALUATION, MOTIFS_EVALUATION } from "@/lib/referentiels";
import type { GrilleAffichee } from "@/lib/services/evaluations-prestataires";
import { LONGUEUR_MAX_TEXTE_QUALITE } from "@/lib/validations";
import { evaluer } from "@/app/qualite/suivi/actions";

const NOTES: OptionChoix[] = ["5", "4", "3", "2", "1"].map((valeur) => ({ valeur, libelle: `${valeur} / 5` }));

function aujourdhui(): string {
  const local = new Date();
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

export function FormulaireEvaluation({
  candidatId,
  grille,
  missions,
  motifPropose,
}: {
  candidatId: string;
  grille: GrilleAffichee;
  missions: OptionChoix[];
  motifPropose: string;
}) {
  const [cle, setCle] = useState(0);
  return <Interne key={cle} candidatId={candidatId} grille={grille} missions={missions} motifPropose={motifPropose} recommencer={() => setCle((n) => n + 1)} />;
}

function Interne({
  candidatId,
  grille,
  missions,
  motifPropose,
  recommencer,
}: {
  candidatId: string;
  grille: GrilleAffichee;
  missions: OptionChoix[];
  motifPropose: string;
  recommencer: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState(missions.length > 0 ? motifPropose : "ANNUELLE");
  const [resultat, agir] = useActionState(evaluer, null);
  const echec = resultat && !resultat.succes ? resultat : null;

  if (resultat?.succes) {
    return (
      <div className="space-y-2 px-5 py-4">
        <p className="flex items-center gap-2 text-sm text-succes">
          <Check className="size-4" />
          Évaluation enregistrée.
        </p>
        <Bouton type="button" variante="fantome" taille="sm" onClick={recommencer}>
          Saisir une autre évaluation
        </Bouton>
      </div>
    );
  }
  if (!ouvert) {
    return (
      <div className="px-5 py-3">
        <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
          <Plus className="size-4" />
          Évaluer le prestataire
        </Bouton>
      </div>
    );
  }

  const motifs = missions.length > 0 ? MOTIFS_EVALUATION : MOTIFS_EVALUATION.filter((m) => m.valeur === "ANNUELLE");
  return (
    <form action={agir} className="space-y-4 border-t border-bordure px-5 py-4">
      <input type="hidden" name="candidatId" value={candidatId} />
      <div className="grid gap-4 sm:grid-cols-3">
        <ChampFormulaire id="motif-evaluation" libelle="Évaluation" obligatoire>
          <ListeChoix id="motif-evaluation" name="motif" options={motifs} valeur={motif} surChangement={setMotif} />
        </ChampFormulaire>
        {motif === "FIN_MISSION" ? (
          <ChampFormulaire id="mission-evaluation" libelle="Mission" obligatoire>
            <ListeChoix id="mission-evaluation" name="missionId" options={missions} valeurInitiale={missions[0]?.valeur} />
          </ChampFormulaire>
        ) : null}
        <ChampFormulaire id="evalueeLe" libelle="Date" obligatoire erreurs={echec?.erreurs?.evalueeLe}>
          <Champ id="evalueeLe" name="evalueeLe" type="date" max={aujourdhui()} defaultValue={aujourdhui()} required />
        </ChampFormulaire>
      </div>
      <p className="text-xs text-texte-faible">Grille d&apos;évaluation n° {grille.version}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {grille.criteres.map((critere) => (
          <ChampFormulaire
            key={critere.id}
            id={`note_${critere.id}`}
            libelle={critere.libelle}
            aide={critere.aide ?? undefined}
            obligatoire
            erreurs={echec?.erreurs?.[`note_${critere.id}`]}
          >
            <ListeChoix id={`note_${critere.id}`} name={`note_${critere.id}`} options={NOTES} valeurInitiale="4" />
          </ChampFormulaire>
        ))}
      </div>
      <ChampFormulaire id="conclusion" libelle="Conclusion" obligatoire>
        <ListeChoix id="conclusion" name="conclusion" options={CONCLUSIONS_EVALUATION} valeurInitiale="RECONDUIRE" />
      </ChampFormulaire>
      <ChampFormulaire
        id="commentaire-evaluation"
        libelle="Commentaire"
        aide="Ce qui fonde la conclusion. Aucune donnée de santé ni d'appréciation sur la vie privée."
      >
        <ZoneTexte id="commentaire-evaluation" name="commentaire" rows={3} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} />
      </ChampFormulaire>
      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <BoutonEnvoi />
        <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
      </div>
    </form>
  );
}

function BoutonEnvoi() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      Enregistrer l&apos;évaluation
    </Bouton>
  );
}
