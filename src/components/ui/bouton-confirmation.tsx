"use client";

/**
 * =============================================================================
 *  Bouton avec confirmation
 * =============================================================================
 *  Une action lourde de conséquences ne doit jamais tenir à un seul clic.
 *  Ce composant impose donc une boîte de dialogue qui énonce précisément ce qui
 *  va se passer ET ce qui va être conservé — la seconde information est aussi
 *  importante que la première pour oser cliquer.
 *
 *  Il sert à deux usages, qui ne se ressemblent qu'en apparence :
 *    · la SUPPRESSION (ton « danger ») : irréversible, réservée aux objets
 *      sans valeur d'historique, comme une liste de prospection ;
 *    · l'ARCHIVAGE (ton « attention ») : réversible, pour toutes les données
 *      métier, qui ne se suppriment jamais.
 *
 *  On s'appuie sur la balise native `<dialog>` : elle apporte gratuitement le
 *  verrouillage du focus, la fermeture par Échap et le fond modal, qu'une
 *  <div> reconstruite à la main gère toujours mal.
 * =============================================================================
 */

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertTriangle } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";
import { cn } from "@/lib/utils";
import type { ManqueAffiche } from "@/lib/manques";
import { ListeManques } from "@/components/manques/liste-manques";

/** Jetons de couleur de chaque ton : aucune couleur en dur (règle 1). */
const TONS = {
  danger: {
    variante: "danger",
    pastille: "border-danger/30 bg-danger-doux",
    icone: "text-danger",
  },
  attention: {
    variante: "secondaire",
    pastille: "border-attention/30 bg-attention-doux",
    icone: "text-attention",
  },
} as const;

export function BoutonConfirmation({
  action,
  titre,
  description,
  consequences,
  redirectionApres,
  ton,
  icone,
  libelleBouton,
  libelleConfirmation,
  libelleEnCours,
  taille = "md",
}: {
  /** Action serveur à exécuter. Elle doit déjà porter l'identifiant (via .bind). */
  action: () => Promise<ResultatAction>;
  /** Ce sur quoi l'on agit, ex. « Archiver Sarah Benali ? ». */
  titre: string;
  description: string;
  /** Liste de conséquences concrètes, affichées en puces. */
  consequences?: ReactNode[];
  /** Où aller une fois l'action faite. */
  redirectionApres: string;
  ton: keyof typeof TONS;
  /** Icône du bouton, ex. <Archive className="size-4" />. */
  icone: ReactNode;
  libelleBouton: string;
  libelleConfirmation: string;
  libelleEnCours: string;
  taille?: "sm" | "md";
}) {
  const router = useRouter();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  // Ce qui lève le refus (lot « Blocages d'administration ») : l'écran qui
  // règle le préalable, ou à qui le demander.
  const [manques, setManques] = useState<ManqueAffiche[]>([]);
  const style = TONS[ton];

  function ouvrir() {
    setErreur(null);
    setManques([]);
    dialogue.current?.showModal();
  }

  function fermer() {
    if (enCours) return; // On ne ferme pas au milieu d'une opération.
    dialogue.current?.close();
  }

  function confirmer() {
    demarrerTransition(async () => {
      const resultat = await action();

      if (!resultat.succes) {
        setErreur(resultat.message);
        setManques(resultat.manques ?? []);
        return;
      }

      dialogue.current?.close();
      router.push(redirectionApres);
      router.refresh();
    });
  }

  return (
    <>
      <Bouton variante={style.variante} taille={taille} onClick={ouvrir} type="button">
        {icone}
        {libelleBouton}
      </Bouton>

      <dialog
        ref={dialogue}
        onClose={() => {
          setErreur(null);
          setManques([]);
        }}
        // `backdrop:` cible le fond modal natif, que l'on teinte aux couleurs
        // de la charte plutôt que de laisser le gris par défaut du navigateur.
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
      >
        <div className="p-6">
          <div className="flex items-start gap-3.5">
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-lg border",
                style.pastille,
              )}
            >
              <AlertTriangle className={cn("size-5", style.icone)} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-texte">{titre}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-texte-doux">
                {description}
              </p>
            </div>
          </div>

          {consequences && consequences.length > 0 ? (
            <ul className="mt-5 space-y-1.5 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
              {consequences.map((consequence, index) => (
                <li
                  key={index}
                  className="flex gap-2 text-xs leading-relaxed text-texte-doux"
                >
                  <span className="text-texte-faible">•</span>
                  <span>{consequence}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {erreur ? (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-danger/30 bg-danger-doux px-3 py-2 text-xs text-danger"
            >
              {erreur}
            </p>
          ) : null}
          {manques.length > 0 ? (
            <ListeManques className="mt-3" titre="D'abord :" manques={manques} cleAction="confirmation" surLeve={() => undefined} />
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-bordure bg-surface-basse px-6 py-4">
          <Bouton variante="fantome" onClick={fermer} disabled={enCours} type="button">
            Annuler
          </Bouton>
          <Bouton variante={style.variante} onClick={confirmer} disabled={enCours} type="button">
            {enCours ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {libelleEnCours}
              </>
            ) : (
              <>
                {icone}
                {libelleConfirmation}
              </>
            )}
          </Bouton>
        </div>
      </dialog>
    </>
  );
}
