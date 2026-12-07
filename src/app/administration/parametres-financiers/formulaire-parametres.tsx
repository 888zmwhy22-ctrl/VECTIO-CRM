"use client";

/**
 * Le formulaire d'une version des paramètres financiers. Les taux se tapent
 * en pour cent, les frais en euros : le service les relit en centièmes et en
 * centimes (règle 27). Pré-rempli avec la version en vigueur, pour qu'une
 * nouvelle version ne se tape pas de zéro.
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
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
};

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
  const v = (nom: keyof ValeursParametres) => (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? initiales[nom];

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
      <ChampFormulaire id="heuresParJour" libelle="Heures par jour" aide="Valorise une heure de nuit (HNO) : TJM ou coût ÷ ces heures. 7 par défaut." erreurs={erreurs?.heuresParJour}>
        <Champ id="heuresParJour" name="heuresParJour" inputMode="decimal" placeholder="7" defaultValue={v("heuresParJour")} />
      </ChampFormulaire>
      <ChampFormulaire id="objectifMargeSalarie" libelle="Objectif de marge salarié (% du prix de vente)" aide="Proposé par défaut dans la moulinette TJM." erreurs={erreurs?.objectifMargeSalarie}>
        <Champ id="objectifMargeSalarie" name="objectifMargeSalarie" inputMode="decimal" placeholder="40" defaultValue={v("objectifMargeSalarie")} />
      </ChampFormulaire>
      <ChampFormulaire id="objectifMargeFreelance" libelle="Objectif de marge freelance (% du prix de vente)" aide="Freelance et portage." erreurs={erreurs?.objectifMargeFreelance}>
        <Champ id="objectifMargeFreelance" name="objectifMargeFreelance" inputMode="decimal" placeholder="25" defaultValue={v("objectifMargeFreelance")} />
      </ChampFormulaire>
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
