"use client";

/**
 * UN CHAMP QUI SE MODIFIE SUR PLACE (lot E, vue d'ensemble d'un compte) : la
 * valeur se lit comme une `LigneInfo` ; un clic sur le crayon l'ouvre, Entrée
 * ou « Enregistrer » l'écrit, Échap abandonne. L'écriture passe par l'action
 * serveur donnée, qui appelle le service ordinaire : rien n'est décidé ici. Un
 * refus du serveur reste affiché sous le champ, la saisie n'est pas perdue.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { EntreeReferentiel } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";

export function ChampSurPlace({
  libelle,
  valeur,
  affichage,
  options,
  multiligne = false,
  type = "text",
  enregistrer,
  desactive = false,
}: {
  libelle: string;
  /** La valeur brute, celle que l'éditeur reprend. */
  valeur: string | null;
  /** Ce qui se lit hors édition (un lien, un libellé) ; sinon la valeur. */
  affichage?: React.ReactNode;
  /** Une liste à choix plutôt qu'un texte. */
  options?: readonly EntreeReferentiel<string>[];
  multiligne?: boolean;
  /** Le type du champ de saisie (`date` : valeur « AAAA-MM-JJ »). */
  type?: "text" | "date" | "number" | "email" | "tel" | "url";
  /** Action serveur déjà liée à la fiche et au champ. */
  enregistrer: (valeur: string) => Promise<ResultatAction>;
  desactive?: boolean;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState(valeur ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function ecrire(nouvelle: string) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await enregistrer(nouvelle);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setOuvert(false);
      router.refresh();
    });
  }

  function ouvrir() {
    setSaisie(valeur ?? "");
    setErreur(null);
    setOuvert(true);
  }

  const classeChamp =
    "w-full rounded-md border border-bordure bg-surface px-2.5 py-1.5 text-sm text-texte focus:border-marque focus:outline-none";

  return (
    <div className="py-2.5" data-champ-sur-place={libelle}>
      <div className="flex items-start justify-between gap-3">
        <span className="shrink-0 text-sm text-texte-doux">{libelle}</span>
        {ouvert ? null : (
          <span className="flex min-w-0 items-start gap-1.5 text-right text-sm text-texte">
            <span className="min-w-0 break-words">
              {affichage ?? (valeur ? valeur : <span className="text-texte-faible">—</span>)}
            </span>
            {desactive ? null : (
              <button
                type="button"
                onClick={ouvrir}
                aria-label={`Modifier : ${libelle}`}
                className="mt-0.5 shrink-0 text-texte-faible transition-colors hover:text-marque-texte"
              >
                <Pencil className="size-3.5" />
              </button>
            )}
          </span>
        )}
      </div>
      {ouvert ? (
        <div className="mt-2 space-y-2">
          {options ? (
            <ListeChoix
              aria-label={libelle}
              options={options}
              valeur={saisie}
              desactive={enCours}
              surChangement={(choix) => {
                setSaisie(choix);
                ecrire(choix);
              }}
            />
          ) : multiligne ? (
            <textarea
              aria-label={libelle}
              value={saisie}
              rows={4}
              autoFocus
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOuvert(false);
              }}
              className={classeChamp}
            />
          ) : (
            <input
              aria-label={libelle}
              type={type}
              value={saisie}
              autoFocus
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") ecrire(saisie);
                if (e.key === "Escape") setOuvert(false);
              }}
              className={classeChamp}
            />
          )}
          <div className={cn("flex items-center justify-end gap-2")}>
            {enCours ? <Loader2 className="size-4 animate-spin text-marque-texte" /> : null}
            <button type="button" onClick={() => setOuvert(false)} className="text-xs text-texte-doux hover:text-texte">
              Annuler
            </button>
            {options ? null : (
              <Bouton type="button" taille="sm" disabled={enCours} onClick={() => ecrire(saisie)}>
                Enregistrer
              </Bouton>
            )}
          </div>
          {erreur ? (
            <p role="alert" className="text-xs text-danger">
              {erreur}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
