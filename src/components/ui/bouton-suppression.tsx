"use client";

/**
 * =============================================================================
 *  Bouton de suppression avec confirmation
 * =============================================================================
 *  Une suppression est irréversible : elle ne doit jamais tenir à un seul clic.
 *  Ce composant impose donc une boîte de dialogue qui énonce précisément ce qui
 *  va disparaître ET ce qui va être conservé — la seconde information est aussi
 *  importante que la première pour oser cliquer.
 *
 *  On s'appuie sur la balise native `<dialog>` : elle apporte gratuitement le
 *  verrouillage du focus, la fermeture par Échap et le fond modal, qu'une
 *  <div> reconstruite à la main gère toujours mal.
 * =============================================================================
 */

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Loader2, AlertTriangle } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";

export function BoutonSuppression({
  action,
  titre,
  description,
  consequences,
  redirectionApres,
  libelleBouton = "Supprimer",
  taille = "md",
}: {
  /** Action serveur à exécuter. Elle doit déjà porter l'identifiant (via .bind). */
  action: () => Promise<ResultatAction>;
  /** Ce que l'on supprime, ex. « Supprimer Sarah Benali ? ». */
  titre: string;
  description: string;
  /** Liste de conséquences concrètes, affichées en puces. */
  consequences?: ReactNode[];
  /** Où aller une fois la suppression faite. */
  redirectionApres: string;
  libelleBouton?: string;
  taille?: "sm" | "md";
}) {
  const router = useRouter();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function ouvrir() {
    setErreur(null);
    dialogue.current?.showModal();
  }

  function fermer() {
    if (enCours) return; // On ne ferme pas au milieu d'une suppression.
    dialogue.current?.close();
  }

  function confirmer() {
    demarrerTransition(async () => {
      const resultat = await action();

      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }

      dialogue.current?.close();
      router.push(redirectionApres);
      router.refresh();
    });
  }

  return (
    <>
      <Bouton variante="danger" taille={taille} onClick={ouvrir} type="button">
        <Trash2 className="size-4" />
        {libelleBouton}
      </Bouton>

      <dialog
        ref={dialogue}
        onClose={() => setErreur(null)}
        // `backdrop:` cible le fond modal natif, que l'on teinte aux couleurs
        // de la charte plutôt que de laisser le gris par défaut du navigateur.
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
      >
        <div className="p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger/10">
              <AlertTriangle className="size-5 text-danger" />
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
              className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {erreur}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-bordure bg-surface-basse px-6 py-4">
          <Bouton variante="fantome" onClick={fermer} disabled={enCours} type="button">
            Annuler
          </Bouton>
          <Bouton variante="danger" onClick={confirmer} disabled={enCours} type="button">
            {enCours ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Suppression…
              </>
            ) : (
              <>
                <Trash2 className="size-4" />
                Supprimer définitivement
              </>
            )}
          </Bouton>
        </div>
      </dialog>
    </>
  );
}
