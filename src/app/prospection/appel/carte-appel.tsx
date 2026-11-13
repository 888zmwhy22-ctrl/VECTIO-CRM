"use client";

/**
 * =============================================================================
 *  La carte centrale du mode appel (lot 10c, maquette ModeAppel.dc.html)
 * =============================================================================
 *  UN SEUL FORMULAIRE, UN SEUL BOUTON : « Enregistrer et contact suivant ».
 *  Le résultat choisi déplie les deux ou trois champs qu'il exige, et rien
 *  d'autre — la date d'un rappel, la date et le lieu d'un rendez-vous, le
 *  besoin en trois champs. Tout part au service en une fois, qui écrit dans
 *  une transaction (`services/appels.ts`).
 *
 *  L'information du contact se corrige pendant l'appel, dans le même envoi :
 *  c'est le moment où on l'apprend.
 * =============================================================================
 */

import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ISSUES_APPEL } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import { cn } from "@/lib/utils";

const CHAMP =
  "h-10 rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none";

export function CarteAppel({
  contactId,
  information,
  action,
  rappelPropose,
}: {
  contactId: string;
  information: string | null;
  action: (etat: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  /** « Demain 9 h 30 », au format d'un champ date-heure. */
  rappelPropose: string;
}) {
  const [etat, soumettre, enCours] = useActionState(action, null);
  const [issue, setIssue] = useState<string>("");
  const erreur = etat && !etat.succes ? etat : null;
  // React remet un formulaire à zéro après chaque envoi, même refusé : on
  // repart de ce qui avait été saisi.
  const saisi = (nom: string) => erreur?.valeurs?.[nom];

  return (
    <form action={soumettre} className="flex flex-col gap-5">
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="issue" value={issue} />

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold tracking-wider text-texte-doux uppercase">Information</span>
        <textarea
          name="information"
          rows={2}
          defaultValue={saisi("information") ?? information ?? ""}
          placeholder="Ce qu'il faut retenir de cette personne : un projet, un départ, un rappel…"
          className="resize-y rounded-lg border border-bordure bg-surface-basse p-3 text-sm text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none"
        />
      </label>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-xs font-bold tracking-wider text-texte-doux uppercase">Résultat de l&apos;appel</legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {ISSUES_APPEL.map((entree) => {
            const choisi = entree.valeur === issue;
            const fort = entree.valeur === "RDV_PRIS" || entree.valeur === "BESOIN";
            return (
              <button
                key={entree.valeur}
                type="button"
                aria-pressed={choisi}
                onClick={() => setIssue(entree.valeur)}
                className={cn(
                  "h-13 rounded-xl border text-sm font-bold transition-colors",
                  choisi
                    ? entree.valeur === "RDV_PRIS"
                      ? "border-transparent bg-succes text-fond"
                      : entree.valeur === "BESOIN"
                        ? "border-transparent bg-marque text-sur-marque"
                        : "border-transparent bg-surface-haute text-texte ring-2 ring-marque"
                    : fort
                      ? entree.valeur === "RDV_PRIS"
                        ? "border-succes/40 bg-surface-haute text-succes hover:bg-succes-doux"
                        : "border-marque/50 bg-surface-haute text-marque-texte hover:bg-marque/10"
                      : "border-bordure bg-surface-haute text-texte hover:border-bordure-forte",
                )}
              >
                {entree.libelle}
              </button>
            );
          })}
        </div>
      </fieldset>

      {issue === "RDV_PRIS" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-succes/40 bg-succes/5 p-4">
          <span className="w-full text-sm font-bold text-succes">
            Rendez-vous pris : compté en P+ maintenant, puis en RDV une fois qu&apos;il aura eu lieu
          </span>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Date et heure
            <input type="datetime-local" name="rdvLe" required defaultValue={saisi("rdvLe")} className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Lieu
            <input name="lieu" defaultValue={saisi("lieu")} placeholder="Visio Teams, chez le client…" className={cn(CHAMP, "w-56")} />
          </label>
          <span className="w-full text-xs text-texte-doux">
            L&apos;invitation part depuis votre Outlook : le CRM ne lit votre agenda que pour remonter vos rendez-vous.
          </span>
        </div>
      ) : null}

      {issue === "BESOIN" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-marque/40 bg-marque/5 p-4">
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-xs font-semibold text-texte-doux">
            Besoin
            <input name="besoinTitre" defaultValue={saisi("besoinTitre")} required maxLength={200} placeholder="Data Engineer senior — modernisation" className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            TJM cible (€/j)
            <input name="besoinTjm" defaultValue={saisi("besoinTjm")} type="number" min={0} max={5000} inputMode="numeric" className={cn(CHAMP, "w-32")} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Démarrage
            <input name="besoinDebut" defaultValue={saisi("besoinDebut")} type="date" className={CHAMP} />
          </label>
          <span className="w-full text-xs text-texte-doux">Trois champs : le reste se complète plus tard, depuis la fiche du besoin.</span>
        </div>
      ) : null}

      {issue === "RAPPELER" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-bordure bg-surface-haute p-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Rappeler le
            <input type="datetime-local" name="rappelLe" required defaultValue={saisi("rappelLe") ?? rappelPropose} className={CHAMP} />
          </label>
          <span className="text-xs text-texte-doux">La relance apparaîtra dans « Ma journée » ce jour-là.</span>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger-doux px-3 py-2 text-sm text-danger">
          {erreur.message}
          {erreur.erreurs ? ` ${Object.values(erreur.erreurs).flat().join(" ")}` : ""}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-texte-doux">L&apos;appel est noté automatiquement dans l&apos;historique du contact et du compte.</span>
        <Bouton type="submit" variante="principal" className="h-12 px-6 text-base font-extrabold" disabled={!issue || enCours}>
          {enCours ? "Enregistrement…" : "Enregistrer et contact suivant"}
          <ArrowRight aria-hidden className="size-4" />
        </Bouton>
      </div>
    </form>
  );
}
