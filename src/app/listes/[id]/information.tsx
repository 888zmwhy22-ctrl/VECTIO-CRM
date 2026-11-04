"use client";

/**
 * =============================================================================
 *  L'« Information » d'une ligne de prospection (lot 9b)
 * =============================================================================
 *  LE COMMENTAIRE DU CONTACT, MODIFIÉ SANS QUITTER LA LIGNE : « échange
 *  intéressant, à rappeler le 12/11 ». C'est la colonne qu'on relit avant
 *  d'appeler et qu'on réécrit juste après.
 *
 *  TROIS CHOIX QUI VIENNENT DE L'USAGE :
 *
 *   · ON ENREGISTRE EN QUITTANT LE CHAMP, et avec Ctrl+Entrée. Pas sur
 *     Entrée seule : une note tient souvent sur deux lignes, et perdre un
 *     retour à la ligne pour un enregistrement surprise est agaçant.
 *   · ÉCHAP ANNULE et remet le texte d'avant. Sans cela, un champ ouvert par
 *     erreur sur une note de trois lignes n'a aucune sortie sûre.
 *   · MISE À JOUR OPTIMISTE, comme `SelecteurRapide` : l'écran garde la
 *     nouvelle note tout de suite, et revient à l'ancienne si le serveur
 *     refuse (fiche archivée, hors périmètre) EN DISANT pourquoi.
 *
 *  POURQUOI PAS UN FORMULAIRE : une action de formulaire recharge la page, et
 *  on en perdrait la place dans un tableau de deux cents lignes.
 * =============================================================================
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { ZoneTexte } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";

export function Information({
  valeurInitiale,
  nom,
  enregistrer,
  modifiable,
}: {
  valeurInitiale: string | null;
  nom: string;
  /** Action serveur déjà liée à la ligne (`.bind(null, listeId, contactId)`). */
  enregistrer: (notes: string) => Promise<ResultatAction>;
  /** Faux sur une fiche qu'on ne peut pas écrire : on affiche sans proposer. */
  modifiable: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [ouvert, setOuvert] = useState(false);
  const [valeur, setValeur] = useState(valeurInitiale ?? "");
  const [brouillon, setBrouillon] = useState(valeur);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLTextAreaElement>(null);

  /**
   * IL SUIT LE SERVEUR, même motif que `SelecteurRapide` : la note peut être
   * modifiée depuis la fiche du contact, ou par un collègue. Un `useState`
   * garde sa valeur tant que le composant n'est pas remonté — la ligne
   * afficherait donc une note périmée après un rafraîchissement.
   *
   * ON NE PIÉTINE PAS UNE SAISIE EN COURS : tant que le champ est ouvert, le
   * brouillon est à la personne qui écrit. Reprendre la valeur du serveur
   * sous ses doigts effacerait ce qu'elle vient de taper.
   */
  const [valeurServeur, setValeurServeur] = useState(valeurInitiale ?? "");
  if (!ouvert && (valeurInitiale ?? "") !== valeurServeur) {
    setValeurServeur(valeurInitiale ?? "");
    setValeur(valeurInitiale ?? "");
    setBrouillon(valeurInitiale ?? "");
  }

  // Le curseur va dans le champ dès l'ouverture : on vient d'y cliquer pour
  // écrire, pas pour viser une seconde fois.
  useEffect(() => {
    if (ouvert) champ.current?.focus();
  }, [ouvert]);

  function ouvrir() {
    if (!modifiable) return;
    setBrouillon(valeur);
    setErreur(null);
    setOuvert(true);
  }

  function annuler() {
    setBrouillon(valeur);
    setErreur(null);
    setOuvert(false);
  }

  function valider() {
    const propre = brouillon.trim();
    setOuvert(false);

    // Rien n'a changé : on ne dérange ni le serveur ni le journal, qui
    // porterait une ligne « notes : X → X ».
    if (propre === valeur.trim()) return;

    const precedente = valeur;
    setValeur(propre);
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await enregistrer(propre);
      if (!resultat.succes) {
        setValeur(precedente);
        setBrouillon(precedente);
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (ouvert) {
    return (
      <ZoneTexte
        ref={champ}
        rows={3}
        value={brouillon}
        aria-label={`Information sur ${nom}`}
        placeholder="Ce qu'il faut savoir avant de rappeler…"
        onChange={(evenement) => setBrouillon(evenement.target.value)}
        onBlur={valider}
        onKeyDown={(evenement) => {
          if (evenement.key === "Escape") {
            evenement.preventDefault();
            annuler();
          }
          if (evenement.key === "Enter" && (evenement.ctrlKey || evenement.metaKey)) {
            evenement.preventDefault();
            valider();
          }
        }}
        className="min-w-[16rem] text-xs"
      />
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={ouvrir}
        disabled={!modifiable}
        aria-label={`Modifier l'information sur ${nom}`}
        title={modifiable ? "Cliquez pour modifier" : undefined}
        className="group/info flex w-full max-w-[22rem] items-start gap-1.5 rounded px-1 py-0.5 text-left transition-colors enabled:hover:bg-white/5 disabled:cursor-default"
      >
        <span
          className={
            valeur
              ? "line-clamp-2 text-xs leading-relaxed text-texte-doux"
              : "text-xs text-texte-faible italic"
          }
        >
          {valeur || (modifiable ? "Ajouter une information" : "—")}
        </span>
        {modifiable ? (
          <Pencil className="mt-0.5 size-3 shrink-0 text-texte-faible opacity-0 transition-opacity group-hover/info:opacity-100 pointer-coarse:opacity-100" />
        ) : null}
        {enCours ? (
          <Loader2 className="mt-0.5 size-3 shrink-0 animate-spin text-marque-300" />
        ) : null}
      </button>
      {erreur ? (
        <p role="alert" className="max-w-[22rem] text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
