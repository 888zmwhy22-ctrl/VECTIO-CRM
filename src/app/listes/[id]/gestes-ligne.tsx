"use client";

/**
 * =============================================================================
 *  Les gestes d'une ligne de prospection (lot 9b)
 * =============================================================================
 *  DEUX GESTES, CEUX QU'ON FAIT CENT FOIS PAR JOUR : consigner l'appel qu'on
 *  vient de passer, et poser la relance. Le troisième — changer le statut —
 *  est le sélecteur de la colonne « Statut » ; il a déjà son composant
 *  (`SelecteurRapide`).
 *
 *  LE COLD CALL EST VRAIMENT EN UN CLIC : aucun formulaire, aucune date à
 *  saisir. Le service écrit l'échange, décide de la marche de l'entonnoir
 *  (COLD_CALL ou P+ selon que le compte est prospect ou client) et fait
 *  avancer le contact de « à contacter » à « contacté ». Demander un sujet et
 *  une date pour consigner l'appel qu'on vient de passer, c'est la saisie qui
 *  coûte plus qu'elle ne rapporte (principe 1).
 *
 *  LA RELANCE, ELLE, A BESOIN D'UNE DATE, et c'est tout : « une tâche sans
 *  échéance ne remonte jamais ». Le titre est prérempli avec le nom de la
 *  personne, parce qu'une tâche nommée « Relancer » dans une liste de trente
 *  n'aide personne.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Loader2, PhoneOutgoing, X } from "lucide-react";
import { Bouton, Champ, Libelle } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";

export function GestesLigne({
  nom,
  noterAppel,
  poserRelance,
  modifiable,
  /** Jour proposé par défaut pour la relance, au format d'un champ date. */
  relanceProposeeLe,
}: {
  nom: string;
  /** Actions serveur déjà liées à la ligne (`.bind(null, listeId, contactId)`). */
  noterAppel: () => Promise<ResultatAction>;
  poserRelance: (
    etat: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  modifiable: boolean;
  relanceProposeeLe: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [appel, setAppel] = useState<"non" | "fait">("non");
  const [erreur, setErreur] = useState<string | null>(null);
  const [relanceOuverte, setRelanceOuverte] = useState(false);

  function consigner() {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await noterAppel();
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setAppel("fait");
      // La ligne change d'état — statut avancé, date du dernier échange — et
      // c'est le serveur qui le sait : on relit plutôt que de le deviner.
      router.refresh();
    });
  }

  if (!modifiable) return <span className="text-xs text-texte-faible">—</span>;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center justify-end gap-1">
        <Bouton
          type="button"
          variante="fantome"
          taille="sm"
          onClick={consigner}
          disabled={enCours}
          title={`Consigner un appel sortant vers ${nom}`}
          aria-label={`Consigner un appel sortant vers ${nom}`}
        >
          {enCours ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : appel === "fait" ? (
            <Check className="size-3.5 text-succes" />
          ) : (
            <PhoneOutgoing className="size-3.5" />
          )}
        </Bouton>

        <Bouton
          type="button"
          variante="fantome"
          taille="sm"
          onClick={() => setRelanceOuverte((ouverte) => !ouverte)}
          aria-expanded={relanceOuverte}
          title={`Poser une relance datée sur ${nom}`}
          aria-label={`Poser une relance datée sur ${nom}`}
        >
          <CalendarClock className="size-3.5" />
        </Bouton>
      </div>

      {erreur ? (
        <p role="alert" className="max-w-[18rem] text-right text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}

      {relanceOuverte ? (
        <FormulaireRelance
          nom={nom}
          poserRelance={poserRelance}
          relanceProposeeLe={relanceProposeeLe}
          fermer={() => setRelanceOuverte(false)}
        />
      ) : null}
    </div>
  );
}

/**
 * LE FORMULAIRE EST DANS LA LIGNE, pas dans une fenêtre modale : on pose une
 * relance en regardant la note qu'on vient de lire, et une modale la
 * recouvrirait.
 */
function FormulaireRelance({
  nom,
  poserRelance,
  relanceProposeeLe,
  fermer,
}: {
  nom: string;
  poserRelance: (
    etat: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  relanceProposeeLe: string;
  fermer: () => void;
}) {
  const router = useRouter();
  const [etat, agir, enCours] = useActionState(poserRelance, null);
  const premier = useRef<HTMLInputElement>(null);

  useEffect(() => {
    premier.current?.focus();
  }, []);

  // La tâche est posée : on referme et on relit, pour que « À faire » et la
  // ligne disent la même chose.
  useEffect(() => {
    if (etat?.succes) {
      fermer();
      router.refresh();
    }
  }, [etat, fermer, router]);

  return (
    <form
      action={agir}
      onKeyDown={(evenement) => {
        if (evenement.key === "Escape") fermer();
      }}
      className="mt-1 w-[18rem] rounded-lg border border-bordure bg-surface-basse p-3 text-left"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-texte">Relancer {nom}</p>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer"
          className="rounded p-0.5 text-texte-faible transition-colors hover:text-texte"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Le refus est affiché ICI, dans la ligne : `AlerteFormulaire` est
          taillée pour un en-tête de formulaire pleine largeur, et son bandeau
          déborderait d'un panneau de dix-huit rems. */}
      {etat && !etat.succes ? (
        <p
          role="alert"
          className="mb-2 rounded-md border border-danger/30 bg-danger/10 px-2 py-1.5 text-[11px] leading-relaxed text-danger"
        >
          {etat.message}
        </p>
      ) : null}

      <Libelle htmlFor={`relance-titre-${nom}`} obligatoire>
        Quoi
      </Libelle>
      <Champ
        ref={premier}
        id={`relance-titre-${nom}`}
        name="titre"
        required
        maxLength={200}
        defaultValue={`Relancer ${nom}`}
        className="mb-2 text-xs"
      />

      <Libelle htmlFor={`relance-date-${nom}`} obligatoire>
        Quand
      </Libelle>
      <Champ
        id={`relance-date-${nom}`}
        name="echeanceLe"
        type="date"
        required
        defaultValue={relanceProposeeLe}
        className="mb-3 text-xs"
      />

      <Bouton type="submit" variante="principal" taille="sm" disabled={enCours} className="w-full">
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : "Poser la relance"}
      </Bouton>
    </form>
  );
}
