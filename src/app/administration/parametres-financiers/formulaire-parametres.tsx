"use client";

/**
 * Le formulaire d'une version des paramètres financiers. Les taux se tapent
 * en pour cent, les frais en euros : le service les relit en centièmes et en
 * centimes (règle 27). Pré-rempli avec la version en vigueur, pour qu'une
 * nouvelle version ne se tape pas de zéro.
 */

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { PERIODICITES_FRAIS, type PeriodiciteFrais } from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { enregistrerParametres } from "@/app/administration/parametres-financiers/actions";

export type ValeursParametres = {
  tauxCharges: string;
  tauxStructure: string;
  joursFacturablesParAn: string;
  ticketsRestaurant: string;
  transport: string;
  mutuelle: string;
  transportMois: string;
  moisDeSalaire: string;
  heuresParJour: string;
  objectifMargeSalarie: string;
  objectifMargeFreelance: string;
  /** Lot F : les frais ajoutés, montant en euros tel qu'on le tape. */
  frais: FraisSaisi[];
};

export type FraisSaisi = { libelle: string; montant: string; periodicite: PeriodiciteFrais };

/**
 * Lot F (décision de Louis du 08/12/2026) : les frais que Louis ajoute et
 * retire lui-même — « logiciel 27 € par mois », « visite médicale 120 € par
 * an » —, chacun avec sa périodicité. La liste part en UN champ caché ; le
 * service la revalide (règle 3) et la journalise. Retirer une ligne ici ne
 * supprime rien en base : la version suivante, ou la correction d'une
 * version à venir, ne la porte plus.
 */
function FraisAjoutes({ initiaux, erreurs }: { initiaux: FraisSaisi[]; erreurs?: string[] }) {
  const [frais, setFrais] = useState<FraisSaisi[]>(initiaux);
  const changer = (rang: number, champ: Partial<FraisSaisi>) =>
    setFrais((liste) => liste.map((ligne, i) => (i === rang ? { ...ligne, ...champ } : ligne)));

  return (
    <fieldset className="space-y-2 sm:col-span-2" data-frais-ajoutes>
      <legend className="text-sm font-medium text-texte">Frais ajoutés</legend>
      <p className="text-xs text-texte-doux">
        Par personne : un frais par jour s&apos;ajoute au coût journalier, un frais par mois ou par an est réparti sur les jours facturables.
      </p>
      <input type="hidden" name="frais" value={JSON.stringify(frais)} />
      {frais.length === 0 ? <p className="text-xs text-texte-faible">Aucun frais ajouté.</p> : null}
      <ul className="space-y-2">
        {frais.map((ligne, rang) => (
          <li key={rang} className="grid grid-cols-[1fr_8rem_auto_auto] items-center gap-2" data-frais-ajoute>
            <Champ aria-label={`Frais ${rang + 1} : nom`} placeholder="Logiciel" value={ligne.libelle} onChange={(e) => changer(rang, { libelle: e.target.value })} />
            <span className="flex items-center gap-1.5">
              <Champ aria-label={`Frais ${rang + 1} : montant en euros`} inputMode="decimal" placeholder="27" value={ligne.montant} onChange={(e) => changer(rang, { montant: e.target.value })} />
              <span className="text-xs text-texte-doux">€</span>
            </span>
            <span role="radiogroup" aria-label={`Frais ${rang + 1} : périodicité`} className="flex overflow-hidden rounded-md border border-bordure">
              {PERIODICITES_FRAIS.map((choix) => (
                <button
                  key={choix.valeur}
                  type="button"
                  role="radio"
                  aria-checked={ligne.periodicite === choix.valeur}
                  onClick={() => changer(rang, { periodicite: choix.valeur })}
                  className={cn(
                    "h-9 px-2.5 text-xs font-semibold pointer-coarse:h-11",
                    ligne.periodicite === choix.valeur ? "bg-marque text-sur-marque" : "bg-surface text-texte-doux",
                  )}
                >
                  {choix.libelle}
                </button>
              ))}
            </span>
            <Bouton type="button" variante="fantome" taille="sm" aria-label={`Retirer le frais ${rang + 1}`} onClick={() => setFrais((liste) => liste.filter((_, i) => i !== rang))}>
              <Trash2 className="size-4" />
            </Bouton>
          </li>
        ))}
      </ul>
      <Bouton type="button" taille="sm" onClick={() => setFrais((liste) => [...liste, { libelle: "", montant: "", periodicite: "MOIS" }])}>
        <Plus className="size-3.5" /> Ajouter un frais
      </Bouton>
      {erreurs?.length ? (
        <p role="alert" className="text-xs text-danger">
          {erreurs.join(" ")}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Les frais tels qu'ils reviennent d'un refus (texte JSON), sinon `null`. */
function fraisRenvoyes(texte: string | undefined): FraisSaisi[] | null {
  if (!texte) return null;
  try {
    const lus = JSON.parse(texte);
    return Array.isArray(lus) ? lus : null;
  } catch {
    return null;
  }
}

function Envoyer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" disabled={pending}>
      {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
      Enregistrer la version
    </Bouton>
  );
}

export function FormulaireParametres({ aujourdhui, initiales }: { aujourdhui: string; initiales: ValeursParametres }) {
  const [etat, envoyer] = useActionState(enregistrerParametres, null);
  const erreurs = etat && !etat.succes ? etat.erreurs : undefined;
  const v = (nom: Exclude<keyof ValeursParametres, "frais">) => (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? initiales[nom];
  const erreursFrais = erreurs ? Object.entries(erreurs).filter(([cle]) => cle.startsWith("frais")).flatMap(([, messages]) => messages) : undefined;

  return (
    <form action={envoyer} className="grid gap-4 p-5 sm:grid-cols-2">
      <ChampFormulaire id="dateEffet" libelle="Date d'effet" obligatoire aide="Aujourd'hui ou plus tard : une version ne change jamais le passé." erreurs={erreurs?.dateEffet}>
        <Champ id="dateEffet" name="dateEffet" type="date" min={aujourdhui} defaultValue={(etat && !etat.succes ? etat.valeurs?.dateEffet : undefined) ?? aujourdhui} required />
      </ChampFormulaire>
      <div className="hidden sm:block" />
      <ChampFormulaire id="tauxCharges" libelle="Charges patronales (% du brut)" obligatoire erreurs={erreurs?.tauxCharges}>
        <Champ id="tauxCharges" name="tauxCharges" inputMode="decimal" placeholder="45" defaultValue={v("tauxCharges")} />
      </ChampFormulaire>
      <ChampFormulaire id="tauxStructure" libelle="Frais de structure (% du coût chargé)" obligatoire erreurs={erreurs?.tauxStructure}>
        <Champ id="tauxStructure" name="tauxStructure" inputMode="decimal" placeholder="10" defaultValue={v("tauxStructure")} />
      </ChampFormulaire>
      {/* Saisis tels quels (décision de Louis du 03/12/2026) : ils ne se
          déduisent plus des jours ouvrés moins les congés et RTT. */}
      <ChampFormulaire
        id="joursFacturablesParAn"
        libelle="Jours facturables par an"
        obligatoire
        aide="Le nombre de jours qu'un salarié facture dans l'année : il divise le coût annuel."
        erreurs={erreurs?.joursFacturablesParAn}
      >
        <Champ id="joursFacturablesParAn" name="joursFacturablesParAn" inputMode="numeric" placeholder="216" defaultValue={v("joursFacturablesParAn")} />
      </ChampFormulaire>
      <ChampFormulaire id="ticketsRestaurant" libelle="Tickets restaurant (€ par jour travaillé)" erreurs={erreurs?.ticketsRestaurant}>
        <Champ id="ticketsRestaurant" name="ticketsRestaurant" inputMode="decimal" placeholder="0" defaultValue={v("ticketsRestaurant")} />
      </ChampFormulaire>
      <ChampFormulaire id="transport" libelle="Transport (€ par jour travaillé)" erreurs={erreurs?.transport}>
        <Champ id="transport" name="transport" inputMode="decimal" placeholder="0" defaultValue={v("transport")} />
      </ChampFormulaire>
      <ChampFormulaire id="mutuelle" libelle="Mutuelle (€ par jour travaillé)" erreurs={erreurs?.mutuelle}>
        <Champ id="mutuelle" name="mutuelle" inputMode="decimal" placeholder="0" defaultValue={v("mutuelle")} />
      </ChampFormulaire>
      <ChampFormulaire id="transportMois" libelle="Transport (€ par mois)" aide="Le pass Navigo : compté sur douze mois, puis réparti sur les jours facturables." erreurs={erreurs?.transportMois}>
        <Champ id="transportMois" name="transportMois" inputMode="decimal" placeholder="0" defaultValue={v("transportMois")} />
      </ChampFormulaire>
      <ChampFormulaire id="moisDeSalaire" libelle="Mois de salaire par an" aide="12 par défaut ; 13 avec un treizième mois." erreurs={erreurs?.moisDeSalaire}>
        <Champ id="moisDeSalaire" name="moisDeSalaire" inputMode="decimal" placeholder="12" defaultValue={v("moisDeSalaire")} />
      </ChampFormulaire>
      <ChampFormulaire id="objectifMargeSalarie" libelle="Objectif de marge salarié (% du prix de vente)" aide="Proposé par défaut dans la moulinette TJM." erreurs={erreurs?.objectifMargeSalarie}>
        <Champ id="objectifMargeSalarie" name="objectifMargeSalarie" inputMode="decimal" placeholder="40" defaultValue={v("objectifMargeSalarie")} />
      </ChampFormulaire>
      <ChampFormulaire id="objectifMargeFreelance" libelle="Objectif de marge freelance (% du prix de vente)" aide="Freelance et portage." erreurs={erreurs?.objectifMargeFreelance}>
        <Champ id="objectifMargeFreelance" name="objectifMargeFreelance" inputMode="decimal" placeholder="25" defaultValue={v("objectifMargeFreelance")} />
      </ChampFormulaire>
      <FraisAjoutes
        // Un refus renvoie la liste saisie : on la garde, comme les autres champs.
        key={etat && !etat.succes ? "refus" : "initial"}
        initiaux={fraisRenvoyes(etat && !etat.succes ? etat.valeurs?.frais : undefined) ?? initiales.frais}
        erreurs={erreursFrais}
      />
      <div className="flex items-center gap-3 sm:col-span-2">
        <Envoyer />
        {etat ? (
          <p role={etat.succes ? "status" : "alert"} className={etat.succes ? "text-xs text-succes" : "text-xs text-danger"}>
            {etat.succes ? etat.message : etat.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
