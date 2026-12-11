"use client";

/**
 * UN CHAMP QUI SE MODIFIE SUR PLACE (lot E, vue d'ensemble d'un compte) : la
 * valeur se lit comme une `LigneInfo` ; un clic sur le crayon l'ouvre, Entrée
 * ou « Enregistrer » l'écrit, Échap abandonne. L'écriture passe par l'action
 * serveur donnée, qui appelle le service ordinaire : rien n'est décidé ici. Un
 * refus du serveur reste affiché sous le champ, la saisie n'est pas perdue.
 *
 * INSTANTANÉ (11/12/2026) : à l'envoi, l'éditeur se ferme et la NOUVELLE
 * valeur s'affiche aussitôt (`useOptimistic`), avec un indicateur discret.
 * Si le serveur refuse, elle disparaît d'elle-même (fin de la transition),
 * l'éditeur se rouvre avec la saisie et le message. L'anticipation n'a lieu
 * que si la valeur affichée est PRÉVISIBLE (`valeurOptimiste` : saisie sans
 * ses blancs, ou libellé de l'option) ; un `affichage` calculé par le
 * serveur (date mise en forme, lien) garde l'ancienne valeur jusqu'au retour,
 * avec l'indicateur — sinon l'écran clignoterait.
 */

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { EntreeReferentiel } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import { valeurOptimiste } from "@/lib/navigation-instantanee";

export function ChampSurPlace({
  libelle,
  valeur,
  affichage,
  options,
  multiligne = false,
  type = "text",
  enregistrer,
  desactive = false,
  anticiper: anticiperPermis = true,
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
  /**
   * Faux pour un champ que le serveur NORMALISE (SIRET sans espaces, code NAF
   * en majuscules) : la valeur rendue ne serait pas la saisie, l'anticiper
   * ferait clignoter l'écran. Le retour « en cours » reste.
   */
  anticiper?: boolean;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState(valeur ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  // La valeur anticipée : elle ne vit que le temps de la transition.
  const [anticipee, anticiper] = useOptimistic<string | null, string>(null, (_, suivante) => suivante);
  // Prévisible seulement si l'écran n'affiche pas un calcul du serveur.
  const previsible = anticiperPermis && (Boolean(options) || affichage === undefined);

  function ecrire(nouvelle: string) {
    if (enCours) return;
    setErreur(null);
    setOuvert(false);
    demarrer(async () => {
      if (previsible) anticiper(valeurOptimiste(nouvelle, options).affichee);
      const resultat = await enregistrer(nouvelle);
      if (!resultat.succes) {
        // Retour arrière : l'anticipation tombe avec la transition, l'éditeur
        // se rouvre sur la saisie, le message dit pourquoi.
        setSaisie(nouvelle);
        setErreur(resultat.message);
        setOuvert(true);
        return;
      }
      router.refresh();
    });
  }

  function ouvrir() {
    if (enCours) return;
    setSaisie(valeur ?? "");
    setErreur(null);
    setOuvert(true);
  }

  const classeChamp =
    "w-full rounded-md border border-bordure bg-surface px-2.5 py-1.5 text-sm text-texte focus:border-marque focus:outline-none";

  return (
    <div className="py-2.5" data-champ-sur-place={libelle} data-envoi={enCours ? "en-cours" : undefined}>
      <div className="flex items-start justify-between gap-3">
        <span className="shrink-0 text-sm text-texte-doux">{libelle}</span>
        {ouvert ? null : (
          <span className="flex min-w-0 items-start gap-1.5 text-right text-sm text-texte">
            <span className="min-w-0 break-words" data-valeur-anticipee={anticipee !== null ? "" : undefined}>
              {anticipee !== null
                ? anticipee || <span className="text-texte-faible">—</span>
                : (affichage ?? (valeur ? valeur : <span className="text-texte-faible">—</span>))}
            </span>
            {enCours ? (
              <Loader2 aria-label="Enregistrement en cours" className="mt-0.5 size-3.5 shrink-0 animate-spin text-marque-texte" />
            ) : null}
            {desactive || enCours ? null : (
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
