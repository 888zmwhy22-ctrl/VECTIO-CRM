"use client";

/** Le formulaire des rythmes : cinq nombres, revalidés par le service. */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import type { ReglagesQualite } from "@/lib/services/suivi-mission";
import { modifierReglagesQualite, publierGrille } from "@/app/qualite/suivi/actions";

type CleNombre = Exclude<keyof ReglagesQualite, "suiviAPartirDu">;

const CHAMPS: { cle: CleNombre; libelle: string; aide: string; min: number; max: number }[] = [
  { cle: "premierPointSuiviJours", libelle: "Premier point de suivi", aide: "En jours après le D+, avec le consultant comme avec le client.", min: 1, max: 180 },
  { cle: "periodicitePointConsultantJours", libelle: "Points avec le consultant", aide: "Tous les … jours, après le dernier point tenu.", min: 7, max: 365 },
  { cle: "periodicitePointClientJours", libelle: "Points avec le client", aide: "Tous les … jours, après le dernier point tenu.", min: 7, max: 365 },
  { cle: "periodiciteEnqueteMois", libelle: "Enquête en cours de mission", aide: "Tous les … mois après le D+ ou la dernière réponse. L'enquête de fin de mission a son propre délai, ci-dessous.", min: 1, max: 24 },
  { cle: "delaiEnqueteFinJours", libelle: "Fin de mission", aide: "L'enquête de fin de mission et l'évaluation du prestataire restent attendues … jours après la fin.", min: 7, max: 365 },
  { cle: "seuilNoteReclamation", libelle: "Note qui propose une réclamation", aide: "Une note inférieure ou égale propose d'ouvrir une réclamation (0 : jamais).", min: 0, max: 4 },
];

/** La date au format d'un `<input type="date">`, en heure locale. */
function valeurDate(date: Date | null): string {
  if (!date) return "";
  const local = new Date(date);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

export function FormulaireReglagesQualite({ reglages, modifiable }: { reglages: ReglagesQualite; modifiable: boolean }) {
  const [resultat, agir] = useActionState(modifierReglagesQualite, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  return (
    <form action={agir} className="space-y-5 px-5 py-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {CHAMPS.map((champ) => (
          <ChampFormulaire key={champ.cle} id={champ.cle} libelle={champ.libelle} aide={champ.aide} obligatoire erreurs={echec?.erreurs?.[champ.cle]}>
            <Champ
              id={champ.cle}
              name={champ.cle}
              type="number"
              min={champ.min}
              max={champ.max}
              defaultValue={echec?.valeurs?.[champ.cle] ?? String(reglages[champ.cle])}
              disabled={!modifiable}
              required
            />
          </ChampFormulaire>
        ))}
        <ChampFormulaire
          id="suiviQualiteAPartirDu"
          libelle="Suivi qualité à partir du"
          aide="Aucun point de suivi, aucune enquête ni évaluation n'est réclamé pour ce qui précède cette date. Vide : tout l'historique compte."
          erreurs={echec?.erreurs?.suiviQualiteAPartirDu}
        >
          <Champ
            id="suiviQualiteAPartirDu"
            name="suiviQualiteAPartirDu"
            type="date"
            defaultValue={echec?.valeurs?.suiviQualiteAPartirDu ?? valeurDate(reglages.suiviAPartirDu)}
            disabled={!modifiable}
          />
        </ChampFormulaire>
      </div>
      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}
      {resultat?.succes ? (
        <p className="flex items-center gap-2 text-sm text-succes">
          <Check className="size-4" />
          Réglages enregistrés.
        </p>
      ) : null}
      {modifiable ? <BoutonEnregistrer libelle="Enregistrer" /> : null}
    </form>
  );
}

function BoutonEnregistrer({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

/** Une nouvelle version de la grille : un critère par ligne, l'aide après « : ». */
export function FormulaireGrille({ initiale }: { initiale: string }) {
  const [resultat, agir] = useActionState(publierGrille, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  return (
    <form action={agir} className="space-y-4 border-t border-bordure px-5 py-5">
      <ChampFormulaire
        id="criteres"
        libelle="Nouvelle version"
        aide="Un critère par ligne ; une aide facultative après « : ». Entre deux et dix critères, notés de 1 à 5."
        erreurs={echec?.erreurs?.criteres}
      >
        <ZoneTexte id="criteres" name="criteres" rows={6} defaultValue={echec?.valeurs?.criteres ?? initiale} required />
      </ChampFormulaire>
      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}
      {resultat?.succes ? (
        <p className="flex items-center gap-2 text-sm text-succes">
          <Check className="size-4" />
          Nouvelle version publiée.
        </p>
      ) : null}
      <BoutonEnregistrer libelle="Publier la nouvelle version" />
    </form>
  );
}
