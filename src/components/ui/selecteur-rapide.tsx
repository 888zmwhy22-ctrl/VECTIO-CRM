"use client";

/**
 * Sélecteur qui écrit un seul champ, sans ouvrir de formulaire : le statut
 * d'un candidat, qu'on change après chaque échange. Même mécanique que le
 * sélecteur de statut des contacts, rendue réutilisable.
 *
 * Mise à jour optimiste : l'écran réagit tout de suite ; si le serveur refuse
 * (droits, fiche archivée), on revient à la valeur précédente et on dit pourquoi.
 *
 * IL SUIT LE SERVEUR QUAND QUELQU'UN D'AUTRE CHANGE LA VALEUR, et c'est un
 * défaut trouvé à l'écran au lot 9b : sur une fiche, ce sélecteur est le SEUL
 * à écrire son champ, donc son état local ne pouvait pas mentir. Dans la vue
 * de prospection, le bouton « cold call » d'à côté fait passer le contact de
 * « à contacter » à « contacté » — et le sélecteur continuait d'afficher
 * l'ancien statut après le rafraîchissement, parce qu'un `useState` garde sa
 * valeur tant que le composant n'est pas remonté. Un écran qui affiche un
 * statut périmé est pire qu'un écran qui n'en affiche aucun : on le croit.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { cn } from "@/lib/utils";
import type { EntreeReferentiel } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";

export function SelecteurRapide({
  valeurInitiale,
  options,
  libelle,
  enregistrer,
  desactive = false,
  largeur = "w-[14rem]",
  aligne = "fin",
  invite,
}: {
  valeurInitiale: string;
  options: readonly EntreeReferentiel<string>[];
  libelle: string;
  /** Action serveur déjà liée à la fiche (`.bind(null, id)`). */
  enregistrer: (valeur: string) => Promise<ResultatAction>;
  desactive?: boolean;
  /**
   * Largeur de la liste. Le défaut va aux fiches, où le sélecteur est posé
   * dans une colonne ; une CELLULE de tableau en demande une plus étroite
   * (vue de prospection, lot 9b), sinon la ligne déborde.
   */
  largeur?: string;
  /** Côté vers lequel pousser la liste et son message d'erreur. */
  aligne?: "fin" | "debut";
  /** Ce que dit la liste tant que rien n'est choisi (lot E : « Statut à préciser »). */
  invite?: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [valeur, setValeur] = useState(valeurInitiale);
  const [erreur, setErreur] = useState<string | null>(null);

  /**
   * Le motif officiel de React pour « ajuster un état quand une propriété
   * change », et non un `useEffect` : l'ajustement se fait PENDANT le rendu,
   * donc sans la seconde passe qui ferait clignoter l'ancienne valeur.
   *
   * Pendant une écriture en cours, `valeurInitiale` porte encore l'ancienne
   * valeur du serveur et vaut donc `valeurServeur` : rien n'est réinitialisé,
   * et la mise à jour optimiste tient.
   */
  const [valeurServeur, setValeurServeur] = useState(valeurInitiale);
  if (valeurInitiale !== valeurServeur) {
    setValeurServeur(valeurInitiale);
    setValeur(valeurInitiale);
  }

  function changer(nouvelle: string) {
    const precedente = valeur;
    setValeur(nouvelle);
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await enregistrer(nouvelle);
      if (!resultat.succes) {
        setValeur(precedente);
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  const versLaFin = aligne === "fin";

  return (
    <div className={cn("flex flex-col gap-1", versLaFin ? "items-end" : "items-start")} data-envoi={enCours ? "en-cours" : undefined}>
      <div className="relative">
        <ListeChoix
          aria-label={libelle}
          options={options}
          valeur={valeur}
          desactive={enCours || desactive}
          surChangement={changer}
          className={largeur}
          placeholder={invite}
        />
        {enCours ? (
          <Loader2 className="absolute top-1/2 -left-6 size-4 -translate-y-1/2 animate-spin text-marque-texte" />
        ) : null}
      </div>
      {erreur ? (
        <p
          role="alert"
          className={cn(
            "max-w-xs text-xs text-danger",
            versLaFin ? "text-right" : "text-left",
          )}
        >
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
