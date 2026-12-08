"use client";

/**
 * Les gestes de l'écran Finance › Charges : un montant tapé dans sa ligne, un
 * poste renommé sur place, la corbeille, l'ajout d'un poste, la confirmation
 * d'un mois proposé et la recopie jusqu'en décembre. Chaque geste part par son
 * action serveur, qui appelle le service : c'est lui qui décide (règle 15).
 */

import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { TYPES_POSTE_CHARGE } from "@/lib/referentiels";
import {
  ajouterPosteAction,
  confirmerMoisAction,
  enregistrerMontantAction,
  modifierPosteAction,
  recopierAction,
  retirerPosteAction,
} from "@/app/direction/charges/actions";
import type { ResultatAction } from "@/lib/validations";

const versSaisie = (centimes: number | null) => (centimes === null ? "" : String(centimes / 100).replace(".", ","));

function Message({ etat }: { etat: ResultatAction | null }) {
  if (!etat || etat.succes) return null;
  return (
    <span role="alert" className="block text-xs text-danger">
      {etat.message}
    </span>
  );
}

/** Un champ qui s'enregistre en quittant la case (ou par Entrée), seulement s'il a changé. */
function ChampQuiEnregistre({
  name,
  valeur,
  ...reste
}: { name: string; valeur: string } & Omit<React.ComponentProps<typeof Champ>, "name" | "defaultValue">) {
  return (
    <Champ
      key={valeur}
      name={name}
      defaultValue={valeur}
      onBlur={(evenement) => {
        if (evenement.currentTarget.value.trim() !== valeur.trim()) evenement.currentTarget.form?.requestSubmit();
      }}
      {...reste}
    />
  );
}

/** Le montant d'un poste pour le mois affiché. */
export function MontantPoste({
  posteId,
  mois,
  montantCentimes,
  propose,
  libelle,
}: {
  posteId: string;
  mois: string;
  montantCentimes: number | null;
  propose: boolean;
  libelle: string;
}) {
  const [etat, envoyer, enCours] = useActionState(enregistrerMontantAction, null);
  return (
    <form action={envoyer} className="flex flex-col items-end gap-1">
      <input type="hidden" name="posteId" value={posteId} />
      <input type="hidden" name="mois" value={mois} />
      <div className="flex items-center gap-2">
        {enCours ? <Loader2 className="size-3.5 animate-spin text-texte-doux" aria-hidden /> : null}
        <ChampQuiEnregistre
          name="montant"
          valeur={versSaisie(montantCentimes)}
          inputMode="decimal"
          placeholder="0"
          aria-label={`Montant de ${libelle} (€)`}
          data-montant-poste={posteId}
          className={`h-10 w-36 text-right tabular-nums ${propose ? "italic text-texte-doux" : ""}`}
        />
        <span className="text-sm text-texte-doux">€</span>
      </div>
      <Message etat={etat} />
    </form>
  );
}

/** Le libellé d'un poste, modifiable sur place. */
export function LibellePoste({ posteId, libelle }: { posteId: string; libelle: string }) {
  const [etat, envoyer] = useActionState(modifierPosteAction, null);
  return (
    <form action={envoyer} className="min-w-0 flex-1">
      <input type="hidden" name="posteId" value={posteId} />
      <ChampQuiEnregistre
        name="libelle"
        valeur={libelle}
        aria-label="Libellé du poste"
        title="Cliquez pour renommer"
        className="h-10 border-transparent bg-transparent font-medium hover:border-bordure"
      />
      <Message etat={etat} />
    </form>
  );
}

/** La corbeille : le poste ne compte plus à partir du mois affiché. */
export function CorbeillePoste({ posteId, mois, libelle, libelleMois }: { posteId: string; mois: string; libelle: string; libelleMois: string }) {
  const [etat, envoyer, enCours] = useActionState(retirerPosteAction, null);
  return (
    <form action={envoyer}>
      <input type="hidden" name="posteId" value={posteId} />
      <input type="hidden" name="mois" value={mois} />
      <Bouton
        type="submit"
        variante="fantome"
        taille="sm"
        disabled={enCours}
        aria-label={`Retirer ${libelle}`}
        title={`Retirer « ${libelle} » à partir de ${libelleMois} : les mois d'avant gardent leurs montants.`}
        data-corbeille-poste={posteId}
      >
        {enCours ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
      </Bouton>
      <Message etat={etat} />
    </form>
  );
}

function Envoyer({ children, variante = "principal" }: { children: React.ReactNode; variante?: "principal" | "secondaire" }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante={variante} disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {children}
    </Bouton>
  );
}

/** Ajouter un poste : un libellé et un type. */
export function AjoutPoste({ entite }: { entite: string }) {
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, envoyer] = useActionState(async (avant: ResultatAction | null, donnees: FormData) => {
    const resultat = await ajouterPosteAction(avant, donnees);
    if (resultat.succes) formulaire.current?.reset();
    return resultat;
  }, null);
  return (
    <form
      ref={formulaire}
      id="ajouter-poste"
      action={envoyer}
      className="flex scroll-mt-24 flex-wrap items-start gap-3 rounded-xl border border-dashed border-bordure-forte bg-surface-basse p-4 target:ring-2 target:ring-marque"
    >
      <input type="hidden" name="entite" value={entite} />
      <label className="block min-w-56 flex-1 text-xs text-texte-doux">
        Nouveau poste
        <Champ name="libelle" placeholder="Loyer, voitures, honoraires…" className="mt-1 h-10" required />
      </label>
      <label className="block w-56 text-xs text-texte-doux">
        Type
        <ListeChoix
          name="type"
          options={TYPES_POSTE_CHARGE.map((t) => ({
            valeur: t.valeur,
            libelle: t.libelle,
            aide: t.valeur === "EXPLOITATION" ? "compte dans l'EBITDA" : "compte seulement dans l'EBIT",
          }))}
          valeurInitiale="EXPLOITATION"
          aria-label="Type du poste"
          className="mt-1"
        />
      </label>
      <div className="pt-5">
        <Envoyer>
          <Plus className="size-4" /> Ajouter
        </Envoyer>
      </div>
      <div className="basis-full">
        <Message etat={etat} />
      </div>
    </form>
  );
}

/** Confirmer un mois proposé, tel quel. */
export function ConfirmerMois({ entite, mois }: { entite: string; mois: string }) {
  const [etat, envoyer] = useActionState(confirmerMoisAction, null);
  return (
    <form action={envoyer}>
      <input type="hidden" name="entite" value={entite} />
      <input type="hidden" name="mois" value={mois} />
      <Envoyer variante="secondaire">Confirmer ces montants</Envoyer>
      <Message etat={etat} />
    </form>
  );
}

/** Recopier les montants du mois sur les mois suivants, jusqu'en décembre. */
export function RecopierJusquEnDecembre({ entite, mois }: { entite: string; mois: string }) {
  const [etat, envoyer] = useActionState(recopierAction, null);
  return (
    <form action={envoyer} className="flex flex-col items-start gap-1">
      <input type="hidden" name="entite" value={entite} />
      <input type="hidden" name="mois" value={mois} />
      <span title="Les montants de ce mois remplacent ceux des mois suivants, jusqu'en décembre.">
        <Envoyer variante="secondaire">
          <Copy className="size-4" /> Recopier jusqu&apos;en décembre
        </Envoyer>
      </span>
      {etat?.succes ? <span className="text-xs text-succes">{etat.message}</span> : <Message etat={etat} />}
    </form>
  );
}
