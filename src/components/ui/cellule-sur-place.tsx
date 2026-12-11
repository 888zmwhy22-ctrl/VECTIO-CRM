"use client";

/**
 * =============================================================================
 *  Une case de tableau qui se modifie sur place (décision de Louis du 10/12/2026)
 * =============================================================================
 *  Dans une liste (Comptes & contacts, une liste de prospection), téléphone,
 *  email et poste se renseignent DANS LA CASE, sans ouvrir la fiche : un clic
 *  sur le texte, le « — » ou le crayon (visible au survol) ouvre un champ ;
 *  Entrée enregistre, Échap annule. Le nom de la ligne reste un lien vers la
 *  fiche : seule la case cliquée passe en édition.
 *
 *  Un téléphone ou un email s'affiche comme un LIEN (appeler, écrire) : un
 *  clic dessus appelle, il n'ouvre pas l'édition — c'est le crayon qui le fait.
 *
 *  L'écriture passe par l'action serveur donnée, qui appelle le service
 *  (`modifierChampContact`) : droits, journal et dédoublonnage y sont. Un
 *  numéro illisible est signalé tout de suite, en place, par la même clé que
 *  le service (`cleTelephone`) ; le service le refuse de toute façon.
 *  Mise à jour optimiste, motif d'`Information` : la valeur reste affichée, et
 *  revient à l'ancienne si le serveur refuse, EN DISANT pourquoi.
 * =============================================================================
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { cleTelephone } from "@/lib/dedoublonnage";
import { cn } from "@/lib/utils";
import type { ResultatAction } from "@/lib/validations";

const TYPES_DE_CHAMP = { texte: "text", telephone: "tel", email: "email", url: "url", date: "date", nombre: "number" } as const;

const MESSAGE_NUMERO_ILLISIBLE = "Numéro invalide : 10 chiffres ou +33…";

export function CelluleSurPlace({
  valeur: valeurInitiale,
  libelle,
  genre = "texte",
  affichage,
  enregistrer,
  modifiable,
  className,
}: {
  valeur: string | null;
  /** Ce que la case porte, pour l'intitulé accessible : « Téléphone de Marie Durand ». */
  libelle: string;
  /** `date` : la valeur est « AAAA-MM-JJ », l'affichage la met en forme. */
  genre?: "texte" | "telephone" | "email" | "url" | "date" | "nombre";
  /** Ce qui se lit hors édition quand la valeur existe (un lien) ; sinon le texte. */
  affichage?: React.ReactNode;
  /** Action serveur déjà liée au contact et au champ. */
  enregistrer: (valeur: string) => Promise<ResultatAction>;
  /** Faux en « voir comme », sur une fiche archivée ou sans droit : on lit seulement. */
  modifiable: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [ouvert, setOuvert] = useState(false);
  const [valeur, setValeur] = useState(valeurInitiale ?? "");
  const [brouillon, setBrouillon] = useState(valeur);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  // Elle suit le serveur (motif de `SelecteurRapide`), sans piétiner une saisie.
  const [valeurServeur, setValeurServeur] = useState(valeurInitiale ?? "");
  if (!ouvert && (valeurInitiale ?? "") !== valeurServeur) {
    setValeurServeur(valeurInitiale ?? "");
    setValeur(valeurInitiale ?? "");
  }

  useEffect(() => {
    // Un champ date ne se sélectionne pas : on y met seulement le curseur.
    if (ouvert) {
      if (genre === "date") champ.current?.focus();
      else champ.current?.select();
    }
  }, [ouvert, genre]);

  function ouvrir() {
    // Pendant un envoi, la case ne se rouvre pas : un second envoi partirait
    // avant la réponse du premier.
    if (!modifiable || enCours) return;
    setBrouillon(valeur);
    setErreur(null);
    setOuvert(true);
  }

  function valider() {
    const propre = brouillon.trim();
    if (propre === valeur.trim()) {
      setOuvert(false);
      return;
    }
    if (genre === "telephone" && propre !== "" && cleTelephone(propre) === null) {
      setErreur(MESSAGE_NUMERO_ILLISIBLE);
      return;
    }
    const precedente = valeur;
    setValeur(propre);
    setErreur(null);
    setOuvert(false);
    demarrer(async () => {
      const resultat = await enregistrer(propre);
      if (!resultat.succes) {
        setValeur(precedente);
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (ouvert) {
    return (
      <div className={cn("flex min-w-0 flex-col gap-1", className)} data-cellule-sur-place={libelle}>
        <input
          ref={champ}
          type={TYPES_DE_CHAMP[genre]}
          value={brouillon}
          aria-label={libelle}
          aria-invalid={erreur ? true : undefined}
          onChange={(e) => {
            setBrouillon(e.target.value);
            if (erreur) setErreur(null);
          }}
          onBlur={() => {
            // Quitter le champ sans valeur lisible n'écrit rien : on revient.
            if (genre === "telephone" && brouillon.trim() !== "" && cleTelephone(brouillon) === null) {
              setOuvert(false);
              setErreur(null);
              return;
            }
            valider();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              valider();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setErreur(null);
              setOuvert(false);
            }
          }}
          className={cn(
            "w-full min-w-[9rem] rounded-md border bg-surface px-2 py-1 text-xs text-texte focus:outline-none",
            erreur ? "border-danger" : "border-bordure focus:border-marque",
          )}
        />
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    );
  }

  const vide = valeur.trim() === "";
  return (
    <div
      className={cn("group/cellule flex min-w-0 flex-col gap-0.5", className)}
      data-cellule-sur-place={libelle}
      data-envoi={enCours ? "en-cours" : undefined}
    >
      <div className="flex min-w-0 items-center gap-1">
        {vide ? (
          <button
            type="button"
            onClick={ouvrir}
            disabled={!modifiable}
            aria-label={modifiable ? `Renseigner : ${libelle}` : undefined}
            className="rounded px-1 text-texte-faible transition-colors enabled:hover:bg-survol enabled:hover:text-marque-texte disabled:cursor-default"
          >
            —
          </button>
        ) : affichage ? (
          <span className="min-w-0">{affichage}</span>
        ) : (
          <button
            type="button"
            onClick={ouvrir}
            disabled={!modifiable}
            title={modifiable ? "Cliquez pour modifier" : valeur}
            className="min-w-0 truncate rounded px-1 text-left text-texte-doux transition-colors enabled:hover:bg-survol disabled:cursor-default"
          >
            {valeur}
          </button>
        )}
        {modifiable && !vide ? (
          <button
            type="button"
            onClick={ouvrir}
            aria-label={`Modifier : ${libelle}`}
            className="shrink-0 text-texte-faible opacity-0 transition-opacity hover:text-marque-texte focus-visible:opacity-100 group-hover/cellule:opacity-100 pointer-coarse:opacity-100"
          >
            <Pencil className="size-3" />
          </button>
        ) : null}
        {enCours ? <Loader2 className="size-3 shrink-0 animate-spin text-marque-texte" /> : null}
      </div>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
