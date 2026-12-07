"use client";

/**
 * =============================================================================
 *  « Ton RDV a-t-il eu lieu ? » — les trois issues d'un rendez-vous (lot 10a)
 * =============================================================================
 *  Trois boutons : Réalisé (ouvre le compte rendu et la prochaine action),
 *  Annulé, Non honoré. Le même composant sert dans la relance du lendemain
 *  (« Mes actions du jour ») et sur la ligne du rendez-vous dans l'historique
 *  des échanges : écrit deux fois, l'un aurait fini par oublier la
 *  prochaine action.
 *
 *  L'écran annonce ce qu'exige le réalisé ; c'est le service qui l'impose.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserX, X } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { conclureRendezVous } from "@/app/activites/actions";
import { useFonctionActive } from "@/components/fonctions/fonctions-actives";

/** Échéance proposée pour la prochaine action : dans une semaine, à 9 h. */
function dansUneSemaine(): string {
  const cible = new Date();
  cible.setDate(cible.getDate() + 7);
  cible.setHours(9, 0, 0, 0);
  const local = new Date(cible.getTime() - cible.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function ConclusionRendezVous({
  activiteId,
  compact = false,
}: {
  activiteId: string;
  /** Sur une ligne d'historique : des boutons plus discrets. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [realiseOuvert, setRealiseOuvert] = useState(false);
  const [compteRendu, setCompteRendu] = useState("");
  const [action, setAction] = useState("Relancer");
  const [echeance, setEcheance] = useState(dansUneSemaine);
  const [erreur, setErreur] = useState<string | null>(null);
  // Lot S3 (business first) : « Réalisé » conclut en UN clic — la relance
  // « Relancer » à J+7 ouvrés part par défaut, le compte rendu se complète
  // plus tard (« À compléter »). Éteint, on garde la fenêtre d'avant.
  const enUnClic = useFonctionActive("RAPPELS_PLUTOT_QUE_BLOCAGES");

  function enregistrer(issue: "REALISE" | "ANNULE" | "NON_HONORE") {
    setErreur(null);
    demarrer(async () => {
      const resultat = await conclureRendezVous(
        activiteId,
        issue === "REALISE"
          ? realiseOuvert || !enUnClic
            ? { issue, compteRendu, prochaineActionTitre: action, prochaineActionEcheanceLe: echeance }
            : { issue }
          : { issue },
      );
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setRealiseOuvert(false);
      router.refresh();
    });
  }

  const taille = compact ? "h-7 px-2 text-xs" : undefined;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Bouton
          type="button"
          taille="sm"
          variante="principal"
          className={taille}
          disabled={enCours}
          onClick={() => (enUnClic ? enregistrer("REALISE") : setRealiseOuvert((ouvert) => !ouvert))}
        >
          <Check className="size-3.5" />
          Réalisé
        </Bouton>
        {enUnClic ? (
          <button
            type="button"
            disabled={enCours}
            onClick={() => setRealiseOuvert((ouvert) => !ouvert)}
            className="text-xs text-texte-doux underline-offset-2 hover:text-texte hover:underline"
          >
            Réalisé, avec compte rendu…
          </button>
        ) : null}
        <Bouton type="button" taille="sm" className={taille} disabled={enCours} onClick={() => enregistrer("ANNULE")}>
          <X className="size-3.5" />
          Annulé
        </Bouton>
        <Bouton type="button" taille="sm" className={taille} disabled={enCours} onClick={() => enregistrer("NON_HONORE")}>
          <UserX className="size-3.5" />
          Non honoré
        </Bouton>
        {enCours ? <Loader2 className="size-4 animate-spin text-marque-texte" /> : null}
      </div>

      {realiseOuvert ? (
        <div className="space-y-2 rounded-lg border border-succes/25 bg-succes/[0.05] p-3">
          <ZoneTexte
            aria-label="Compte rendu"
            rows={3}
            value={compteRendu}
            onChange={(evenement) => setCompteRendu(evenement.target.value)}
            placeholder={
              enUnClic
                ? "Compte rendu (facultatif) : ce qui s'est dit, ce qui a été décidé…"
                : "Compte rendu, même court : ce qui s'est dit, ce qui a été décidé…"
            }
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Champ
              aria-label="Prochaine action"
              value={action}
              onChange={(evenement) => setAction(evenement.target.value)}
              placeholder="Prochaine action"
            />
            <Champ
              aria-label="Échéance de la prochaine action"
              type="datetime-local"
              value={echeance}
              onChange={(evenement) => setEcheance(evenement.target.value)}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setRealiseOuvert(false)} className="text-xs text-texte-doux hover:text-texte">
              Annuler
            </button>
            <Bouton type="button" taille="sm" variante="principal" disabled={enCours || (!enUnClic && !compteRendu.trim())} onClick={() => enregistrer("REALISE")}>
              Enregistrer le RDV
            </Bouton>
          </div>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
