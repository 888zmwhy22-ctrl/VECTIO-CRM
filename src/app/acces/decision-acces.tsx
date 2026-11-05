"use client";

/**
 * =============================================================================
 *  Répondre à une demande d'accès, ou révoquer un accès (lot 9d, règle 32)
 * =============================================================================
 *  L'écran propose ; le SERVICE décide — la permission d'accorder, la société
 *  du compte, et le refus d'ouvrir plus que ce qu'on voit soi-même. Le niveau
 *  et la date de fin se règlent au moment d'accepter : une demande en lecture
 *  peut recevoir l'écriture, et inversement.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { NIVEAUX_ACCES } from "@/lib/referentiels";
import { accorder, refuser, revoquer } from "@/app/acces/actions";

function useAction() {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function lancer(appel: () => Promise<{ succes: boolean; message?: string }>) {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await appel();
      if (!resultat.succes) {
        setErreur(resultat.message ?? "L'opération n'a pas abouti.");
        return;
      }
      router.refresh();
    });
  }
  return { enCours, erreur, lancer };
}

/** Accepter (en réglant niveau et durée) ou refuser une demande en attente. */
export function DecisionDemande({
  id,
  compteId,
  utilisateurId,
  niveau,
}: {
  id: string;
  compteId: string;
  utilisateurId: string;
  niveau: string;
}) {
  const { enCours, erreur, lancer } = useAction();
  const [refus, setRefus] = useState(false);

  return (
    <div className="space-y-2">
      <form
        action={(donnees) => lancer(() => accorder(donnees))}
        className="flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="compteId" value={compteId} />
        <input type="hidden" name="utilisateurId" value={utilisateurId} />
        <ListeChoix
          name="niveau"
          aria-label="Niveau accordé"
          options={NIVEAUX_ACCES.map((entree) => ({ valeur: entree.valeur, libelle: entree.libelle, aide: entree.aide }))}
          valeurInitiale={niveau}
          className="w-48"
        />
        <Champ
          type="date"
          name="expireLe"
          aria-label="Fin de l'accès (facultative)"
          title="Fin de l'accès — vide : jusqu'à révocation"
          className="h-9 w-40 text-xs"
        />
        <Bouton type="submit" variante="principal" disabled={enCours} className="h-9 text-xs">
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          Accorder
        </Bouton>
        <Bouton type="button" variante="fantome" className="h-9 text-xs" onClick={() => setRefus(!refus)}>
          <X className="size-3.5" />
          Refuser…
        </Bouton>
      </form>

      {refus ? (
        <form
          action={(donnees) => lancer(() => refuser(id, donnees))}
          className="flex flex-wrap items-center gap-2"
        >
          <Champ name="motif" placeholder="Motif du refus (facultatif)" className="h-9 min-w-[16rem] flex-1 text-xs" />
          <Bouton type="submit" variante="danger" disabled={enCours} className="h-9 text-xs">
            Confirmer le refus
          </Bouton>
        </form>
      ) : null}

      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

/** Révoquer un accès en cours — par un Founder, ou par son bénéficiaire. */
export function Revoquer({ id, libelle = "Révoquer" }: { id: string; libelle?: string }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Bouton
        type="button"
        variante="danger"
        disabled={enCours}
        className="h-8 px-3 text-xs"
        onClick={() => lancer(() => revoquer(id))}
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
        {libelle}
      </Bouton>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Ouvrir un compte à quelqu'un, d'office, depuis la fiche du compte. Réservé à
 * qui porte la permission — l'écran ne l'affiche qu'à lui, le service le
 * revérifie.
 */
export function PartagerCompte({
  compteId,
  personnes,
}: {
  compteId: string;
  personnes: { id: string; libelle: string }[];
}) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <div className="space-y-2">
      <form
        action={(donnees) => lancer(() => accorder(donnees))}
        className="flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="compteId" value={compteId} />
        <ListeChoix
          name="utilisateurId"
          aria-label="Personne à qui ouvrir le compte"
          options={personnes.map((personne) => ({ valeur: personne.id, libelle: personne.libelle }))}
          valeurInitiale=""
          libelleVide="Choisir une personne…"
          messageVide="Personne d'une autre société n'est en poste."
          className="w-64"
        />
        <ListeChoix
          name="niveau"
          aria-label="Niveau d'accès"
          options={NIVEAUX_ACCES.map((entree) => ({ valeur: entree.valeur, libelle: entree.libelle, aide: entree.aide }))}
          valeurInitiale="LECTURE"
          className="w-48"
        />
        <Champ
          type="date"
          name="expireLe"
          aria-label="Fin de l'accès (facultative)"
          title="Fin de l'accès — vide : jusqu'à révocation"
          className="h-9 w-40 text-xs"
        />
        <Bouton type="submit" variante="principal" disabled={enCours} className="h-9 text-xs">
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          Partager
        </Bouton>
      </form>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
