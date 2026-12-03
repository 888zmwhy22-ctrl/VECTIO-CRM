"use client";

/**
 * Les trois formulaires du plan de classement : un processus, un type, une
 * version de la règle. Le service décide de tout ; l'écran ne fait que
 * pré-remplir. Un code déjà posé s'affiche en lecture seule : il ne change
 * jamais (règle 14).
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { DEPARTS_CONSERVATION } from "@/lib/plan-classement";
import type { ResultatAction } from "@/lib/validations";
import { enregistrerProcessusAction, enregistrerRegleAction, enregistrerTypeAction } from "./actions";

function Envoyer({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" disabled={pending}>
      {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

function Retour({ etat }: { etat: ResultatAction | null }) {
  if (!etat) return null;
  return (
    <p role={etat.succes ? "status" : "alert"} className={etat.succes ? "text-xs text-succes" : "text-xs text-danger"}>
      {etat.message}
    </p>
  );
}

function valeurDe(etat: ResultatAction | null, nom: string, initiale: string): string {
  return (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? initiale;
}

function CaseActif({ id, coche }: { id: string; coche: boolean }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm text-texte">
      <input id={id} name="actif" type="checkbox" defaultChecked={coche} className="size-4" />
      Actif
    </label>
  );
}

export type ValeursProcessus = { code: string; libelle: string; ordre: string; actif: boolean };

export function FormulaireProcessus({ initiales }: { initiales?: ValeursProcessus }) {
  const [etat, envoyer] = useActionState(enregistrerProcessusAction, null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  const cle = initiales?.code ?? "nouveau";
  return (
    <form action={envoyer} className="grid items-end gap-3 sm:grid-cols-[8rem_1fr_6rem_auto_auto]">
      <ChampFormulaire id={`p-code-${cle}`} libelle="Code" obligatoire erreurs={erreurs?.code}>
        <Champ id={`p-code-${cle}`} name="code" defaultValue={valeurDe(etat, "code", initiales?.code ?? "")} readOnly={Boolean(initiales)} placeholder="QSE" />
      </ChampFormulaire>
      <ChampFormulaire id={`p-libelle-${cle}`} libelle="Libellé" obligatoire erreurs={erreurs?.libelle}>
        <Champ id={`p-libelle-${cle}`} name="libelle" defaultValue={valeurDe(etat, "libelle", initiales?.libelle ?? "")} />
      </ChampFormulaire>
      <ChampFormulaire id={`p-ordre-${cle}`} libelle="Ordre" erreurs={erreurs?.ordre}>
        <Champ id={`p-ordre-${cle}`} name="ordre" inputMode="numeric" defaultValue={valeurDe(etat, "ordre", initiales?.ordre ?? "0")} />
      </ChampFormulaire>
      <CaseActif id={`p-actif-${cle}`} coche={initiales?.actif ?? true} />
      <div className="flex flex-col gap-1">
        <Envoyer libelle={initiales ? "Enregistrer" : "Ajouter"} />
        <Retour etat={etat} />
      </div>
    </form>
  );
}

export type ValeursType = {
  code: string;
  libelle: string;
  nature: "PIECE" | "MODELE";
  processusCode: string;
  dureeConservationMois: string;
  departConservation: string;
  ordre: string;
  actif: boolean;
};

export function FormulaireType({
  initiales,
  processus,
  nature,
}: {
  initiales?: ValeursType;
  processus: readonly OptionChoix[];
  nature: "PIECE" | "MODELE";
}) {
  const [etat, envoyer] = useActionState(enregistrerTypeAction, null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  const cle = initiales?.code ?? `nouveau-${nature}`;
  return (
    <form action={envoyer} className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_9rem_6rem_12rem_5rem_auto_auto]">
      <input type="hidden" name="nature" value={nature} />
      <ChampFormulaire id={`t-code-${cle}`} libelle="Code" obligatoire erreurs={erreurs?.code}>
        <Champ id={`t-code-${cle}`} name="code" defaultValue={valeurDe(etat, "code", initiales?.code ?? "")} readOnly={Boolean(initiales)} placeholder="ENR" />
      </ChampFormulaire>
      <ChampFormulaire id={`t-libelle-${cle}`} libelle="Libellé" obligatoire erreurs={erreurs?.libelle}>
        <Champ id={`t-libelle-${cle}`} name="libelle" defaultValue={valeurDe(etat, "libelle", initiales?.libelle ?? "")} />
      </ChampFormulaire>
      <ChampFormulaire id={`t-processus-${cle}`} libelle="Processus" obligatoire erreurs={erreurs?.processusCode}>
        <ListeChoix id={`t-processus-${cle}`} name="processusCode" options={processus} valeurInitiale={valeurDe(etat, "processusCode", initiales?.processusCode ?? processus[0]?.valeur ?? "")} />
      </ChampFormulaire>
      <ChampFormulaire id={`t-duree-${cle}`} libelle="Conservation (mois)" erreurs={erreurs?.dureeConservationMois}>
        <Champ id={`t-duree-${cle}`} name="dureeConservationMois" inputMode="numeric" placeholder="à fixer" defaultValue={valeurDe(etat, "dureeConservationMois", initiales?.dureeConservationMois ?? "")} />
      </ChampFormulaire>
      <ChampFormulaire id={`t-depart-${cle}`} libelle="À partir de" erreurs={erreurs?.departConservation}>
        <ListeChoix
          id={`t-depart-${cle}`}
          name="departConservation"
          libelleVide="—"
          options={DEPARTS_CONSERVATION.map((d) => ({ valeur: d.valeur, libelle: d.libelle }))}
          valeurInitiale={valeurDe(etat, "departConservation", initiales?.departConservation ?? "")}
        />
      </ChampFormulaire>
      <ChampFormulaire id={`t-ordre-${cle}`} libelle="Ordre" erreurs={erreurs?.ordre}>
        <Champ id={`t-ordre-${cle}`} name="ordre" inputMode="numeric" defaultValue={valeurDe(etat, "ordre", initiales?.ordre ?? "0")} />
      </ChampFormulaire>
      <CaseActif id={`t-actif-${cle}`} coche={initiales?.actif ?? true} />
      <div className="flex flex-col gap-1">
        <Envoyer libelle={initiales ? "Enregistrer" : "Ajouter"} />
        <Retour etat={etat} />
      </div>
    </form>
  );
}

export function FormulaireRegle({ aujourdhui, initiales }: { aujourdhui: string; initiales: { gabaritChemin: string; gabaritCode: string } }) {
  const [etat, envoyer] = useActionState(enregistrerRegleAction, null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="grid gap-3 sm:grid-cols-[10rem_1fr_1fr]">
      <ChampFormulaire id="r-date" libelle="Date d'effet" obligatoire aide="Aujourd'hui ou plus tard." erreurs={erreurs?.dateEffet}>
        <Champ id="r-date" name="dateEffet" type="date" min={aujourdhui} defaultValue={valeurDe(etat, "dateEffet", aujourdhui)} />
      </ChampFormulaire>
      <ChampFormulaire id="r-chemin" libelle="Chemin de rangement" obligatoire erreurs={erreurs?.gabaritChemin}>
        <Champ id="r-chemin" name="gabaritChemin" defaultValue={valeurDe(etat, "gabaritChemin", initiales.gabaritChemin)} />
      </ChampFormulaire>
      <ChampFormulaire id="r-code" libelle="Codification des modèles" obligatoire erreurs={erreurs?.gabaritCode}>
        <Champ id="r-code" name="gabaritCode" defaultValue={valeurDe(etat, "gabaritCode", initiales.gabaritCode)} />
      </ChampFormulaire>
      <div className="flex items-center gap-3 sm:col-span-3">
        <Envoyer libelle="Enregistrer la version" />
        <Retour etat={etat} />
      </div>
    </form>
  );
}
