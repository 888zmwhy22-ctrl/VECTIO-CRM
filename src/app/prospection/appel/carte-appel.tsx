"use client";

/**
 * =============================================================================
 *  La carte du contact en cours, mode appel (lot 10c, refondue le 09/12/2026)
 * =============================================================================
 *  UN CLIC = UN RÉSULTAT ENREGISTRÉ, PUIS LE CONTACT SUIVANT (décision de
 *  Louis du 09/12/2026). Répondeur, Ne répond pas, Pas intéressé et Rappeler
 *  partent dès le clic, avec la note rapide et la date de relance déjà
 *  saisies au-dessus ; « RDV pris » et « Besoin détecté » déplient les deux
 *  ou trois champs qu'ils exigent, puis s'enregistrent. Le service écrit tout
 *  dans une transaction (`services/appels.ts`) et l'action renvoie à la
 *  session, qui charge le suivant.
 *
 *  RACCOURCIS (hors d'un champ de saisie) : 1 à 6 pour les résultats, S pour
 *  « suivant sans appeler », ↑ et ↓ pour remonter ou descendre la liste.
 *
 *  INSTANTANÉ, ET UNE SEULE ÉCRITURE (11/12/2026) : au clic, le résultat
 *  choisi s'affiche aussitôt avec « passage au suivant… » et la carte se
 *  fige. La GARDE D'ENVOI (`ouvrirEnvoi`, pure) refuse un second envoi tant
 *  que le premier n'a pas répondu — double clic, touche répétée, Entrée dans
 *  la note — et les raccourcis de navigation attendent la réponse : la
 *  redirection du serveur ne doit pas rattraper une autre fiche. La carte
 *  porte la clé du contact (`key`) : une réponse en retard ne s'applique
 *  jamais à la fiche suivante. Le contact SUIVANT, lui, est choisi par le
 *  serveur (l'ordre d'appel) : il n'est pas anticipé.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ISSUES_APPEL } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import { cn } from "@/lib/utils";
import { GARDE_LIBRE, fermerEnvoi, ouvrirEnvoi, type GardeEnvoi } from "@/lib/navigation-instantanee";
import { signalerNavigation } from "@/components/layout/barre-navigation";

const CHAMP =
  "h-10 rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none";

/** Les résultats qui demandent des champs de plus avant d'être enregistrés. */
const A_COMPLETER = new Set(["RDV_PRIS", "BESOIN"]);

/** Vrai si la frappe vise un champ de saisie : un raccourci ne doit pas voler une lettre. */
function dansUnChamp(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false;
  return cible.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(cible.tagName) || !!cible.closest("[role=combobox],[role=listbox]");
}

export function CarteAppel({
  contactId,
  information,
  action,
  rappelPropose,
  adresseSuivant,
  adressePrecedent,
  adresseSuivantDansLaListe,
}: {
  contactId: string;
  information: string | null;
  action: (etat: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  /** « Demain 9 h 30 », au format d'un champ date-heure. */
  rappelPropose: string;
  /** « Suivant sans appeler » (S) : le contact revient en fin de session. */
  adresseSuivant: string | null;
  /** ↑ et ↓ : la ligne au-dessus et au-dessous dans la liste. */
  adressePrecedent: string | null;
  adresseSuivantDansLaListe: string | null;
}) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  // La garde d'envoi : une écriture à la fois pour cette fiche.
  const garde = useRef<GardeEnvoi>(GARDE_LIBRE);
  const numeroEnvoi = useRef(0);
  const [etat, soumettre, enCours] = useActionState(async (precedent: ResultatAction | null, donnees: FormData) => {
    const numero = numeroEnvoi.current;
    try {
      return await action(precedent, donnees);
    } finally {
      // Réponse reçue (refus compris) : la garde se rouvre. Une redirection
      // démonte la carte, et la suivante naît avec sa propre garde.
      garde.current = fermerEnvoi(garde.current, numero);
    }
  }, null);
  const [issue, setIssue] = useState<string>("");
  const [rappelLe, setRappelLe] = useState("");
  const erreur = etat && !etat.succes ? etat : null;
  // React remet un formulaire à zéro après chaque envoi, même refusé : on
  // repart de ce qui avait été saisi.
  const saisi = (nom: string) => erreur?.valeurs?.[nom];

  /** Un résultat : enregistré tout de suite, sauf s'il demande des champs. */
  function choisir(valeur: string) {
    if (enCours || garde.current.enCours) return;
    // « Rappeler » sans date prend la proposition (demain 9 h 30) : un clic suffit.
    const date = valeur === "RAPPELER" && !rappelLe ? rappelPropose : rappelLe;
    flushSync(() => {
      setIssue(valeur);
      setRappelLe(date);
    });
    if (!A_COMPLETER.has(valeur)) formulaire.current?.requestSubmit();
  }

  // Les raccourcis clavier, posés sur la fenêtre le temps que la carte vit.
  const choisirRef = useRef(choisir);
  useEffect(() => {
    choisirRef.current = choisir;
  });
  useEffect(() => {
    function surTouche(evenement: KeyboardEvent) {
      if (evenement.metaKey || evenement.ctrlKey || evenement.altKey || dansUnChamp(evenement.target)) return;
      // Un envoi en cours : on attend sa réponse avant d'aller ailleurs.
      if (garde.current.enCours) {
        evenement.preventDefault();
        return;
      }
      const rang = Number(evenement.key);
      if (Number.isInteger(rang) && rang >= 1 && rang <= ISSUES_APPEL.length) {
        evenement.preventDefault();
        choisirRef.current(ISSUES_APPEL[rang - 1].valeur);
      } else if ((evenement.key === "s" || evenement.key === "S") && adresseSuivant) {
        evenement.preventDefault();
        signalerNavigation();
        router.push(adresseSuivant, { scroll: false });
      } else if (evenement.key === "ArrowDown" && adresseSuivantDansLaListe) {
        evenement.preventDefault();
        signalerNavigation();
        router.push(adresseSuivantDansLaListe, { scroll: false });
      } else if (evenement.key === "ArrowUp" && adressePrecedent) {
        evenement.preventDefault();
        signalerNavigation();
        router.push(adressePrecedent, { scroll: false });
      }
    }
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [router, adresseSuivant, adresseSuivantDansLaListe, adressePrecedent]);

  return (
    <form
      ref={formulaire}
      action={soumettre}
      onSubmit={(evenement) => {
        // La garde, pour TOUTE soumission (bouton, Entrée, raccourci) : un
        // second envoi avant la réponse du premier est simplement ignoré.
        const ouvert = ouvrirEnvoi(garde.current, contactId);
        if (!ouvert) {
          evenement.preventDefault();
          return;
        }
        garde.current = ouvert.garde;
        numeroEnvoi.current = ouvert.numero;
      }}
      className={cn("flex flex-col gap-3 transition-opacity", enCours && "opacity-70")}
      data-carte-appel={contactId}
      data-envoi={enCours ? "en-cours" : undefined}
      aria-busy={enCours || undefined}
    >
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="issue" value={issue} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-xs font-bold tracking-wider text-texte-doux uppercase">
          Résultat — un clic enregistre et passe au suivant (touches 1 à 6)
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {ISSUES_APPEL.map((entree, index) => {
            const choisi = entree.valeur === issue;
            const fort = entree.valeur === "RDV_PRIS" || entree.valeur === "BESOIN";
            return (
              <button
                key={entree.valeur}
                type="button"
                aria-pressed={choisi}
                aria-keyshortcuts={String(index + 1)}
                data-issue={entree.valeur}
                disabled={enCours}
                onClick={() => choisir(entree.valeur)}
                className={cn(
                  "relative flex h-11 items-center justify-center rounded-xl border px-2 text-center text-sm leading-tight font-bold transition-colors disabled:opacity-60",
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
                <kbd className="absolute top-0.5 right-1.5 text-xs font-semibold opacity-60">{index + 1}</kbd>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-[10rem] flex-[2_1_10rem] flex-col gap-1 text-xs font-semibold text-texte-doux">
          Note rapide
          <input
            name="note"
            maxLength={2000}
            defaultValue={saisi("note")}
            placeholder="Ce qu'il a dit, ce qu'il faut retenir…"
            className={CHAMP}
          />
        </label>
        <label className="flex flex-[1_1_11rem] flex-col gap-1 text-xs font-semibold text-texte-doux">
          Relancer le
          <input
            type="datetime-local"
            name="rappelLe"
            value={rappelLe}
            onChange={(e) => setRappelLe(e.target.value)}
            className={CHAMP}
          />
        </label>
      </div>

      {issue === "RDV_PRIS" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-succes/40 bg-succes/5 p-4">
          <span className="w-full text-sm font-bold text-succes">
            Rendez-vous pris : compté en P+ maintenant, puis en RDV une fois qu&apos;il aura eu lieu
          </span>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Date et heure
            <input type="datetime-local" name="rdvLe" required autoFocus defaultValue={saisi("rdvLe")} className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Lieu
            <input name="lieu" defaultValue={saisi("lieu")} placeholder="Visio Teams, chez le client…" className={cn(CHAMP, "w-56")} />
          </label>
          <Bouton type="submit" variante="principal" className="h-10" disabled={enCours}>
            Enregistrer et suivant
            <ArrowRight aria-hidden className="size-4" />
          </Bouton>
        </div>
      ) : null}

      {issue === "BESOIN" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-marque/40 bg-marque/5 p-4">
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-xs font-semibold text-texte-doux">
            Besoin
            <input name="besoinTitre" defaultValue={saisi("besoinTitre")} required autoFocus maxLength={200} placeholder="Data Engineer senior — modernisation" className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            TJM cible (€/j)
            <input name="besoinTjm" defaultValue={saisi("besoinTjm")} type="number" min={0} max={5000} inputMode="numeric" className={cn(CHAMP, "w-32")} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Démarrage
            <input name="besoinDebut" defaultValue={saisi("besoinDebut")} type="date" className={CHAMP} />
          </label>
          <Bouton type="submit" variante="principal" className="h-10" disabled={enCours}>
            Enregistrer et suivant
            <ArrowRight aria-hidden className="size-4" />
          </Bouton>
        </div>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-texte-doux">Information du contact (modifiable pendant l&apos;appel)</summary>
        <textarea
          name="information"
          rows={2}
          defaultValue={saisi("information") ?? information ?? ""}
          placeholder="Ce qu'il faut retenir de cette personne : un projet, un départ…"
          className="mt-2 w-full resize-y rounded-lg border border-bordure bg-surface-basse p-3 text-sm text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none"
        />
      </details>

      {erreur ? (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger-doux px-3 py-2 text-sm text-danger">
          {erreur.message}
          {erreur.erreurs ? ` ${Object.values(erreur.erreurs).flat().join(" ")}` : ""}
        </p>
      ) : enCours ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-texte" aria-live="polite" data-resultat-envoye={issue}>
          <Check aria-hidden className="size-4 text-succes" />
          {ISSUES_APPEL.find((entree) => entree.valeur === issue)?.libelle ?? "Résultat"} — passage au suivant…
        </p>
      ) : null}
    </form>
  );
}
