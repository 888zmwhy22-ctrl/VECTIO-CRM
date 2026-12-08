"use client";

/**
 * =============================================================================
 *  « Supprimer définitivement » (lot J)
 * =============================================================================
 *  Offert sur un élément ARCHIVÉ (ou retiré), à qui porte la permission. La
 *  fenêtre dit ce qui part, ce qui reste (pièces légales, chiffres passés) et,
 *  s'il y en a, CE QUI BLOQUE — chaque blocage avec son lien pour le régler.
 *  Tant qu'un blocage existe, le bouton de confirmation est grisé ; le service
 *  refuserait de toute façon (règle 15).
 * =============================================================================
 */

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { supprimerDefinitivementAction } from "@/app/actions-suppression";
import { Bouton } from "@/components/ui/primitives";
import type { ApercuSuppression } from "@/lib/services/suppression";

export function BoutonSupprimerDefinitivement({
  apercu,
  redirectionApres,
  taille = "sm",
}: {
  apercu: ApercuSuppression;
  /** Où aller ensuite ; absent : on reste et l'écran se rafraîchit. */
  redirectionApres?: string;
  taille?: "sm" | "md";
}) {
  const router = useRouter();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const bloque = apercu.blocages.length > 0;

  function confirmer() {
    demarrer(async () => {
      const resultat = await supprimerDefinitivementAction(apercu.objet, apercu.id);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      dialogue.current?.close();
      if (redirectionApres) router.push(redirectionApres);
      router.refresh();
    });
  }

  return (
    <>
      <Bouton
        variante="danger"
        taille={taille}
        type="button"
        data-supprimer-definitivement={apercu.objet}
        onClick={() => {
          setErreur(null);
          dialogue.current?.showModal();
        }}
      >
        <Trash2 className="size-3.5" />
        Supprimer définitivement
      </Bouton>
      <dialog
        ref={dialogue}
        onClose={() => setErreur(null)}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
      >
        <div className="p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger-doux">
              <AlertTriangle className="size-5 text-danger" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-texte">Supprimer définitivement {apercu.libelle} ?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-texte-doux">
                {bloque
                  ? "Impossible pour l'instant : un élément actif s'en sert encore."
                  : "Elle n'apparaîtra plus nulle part : ni dans les listes, ni dans les archives, ni dans les recherches, ni dans les formulaires. Cela ne se défait pas."}
              </p>
            </div>
          </div>

          {bloque ? (
            <div className="mt-5 rounded-lg border border-danger/30 bg-danger-doux px-4 py-3" data-blocages-suppression>
              <p className="text-xs font-semibold text-danger">À régler d&apos;abord :</p>
              <ul className="mt-1.5 space-y-1.5">
                {apercu.blocages.map((blocage, index) => (
                  <li key={index} className="text-xs leading-relaxed text-texte">
                    {blocage.href ? (
                      <Link href={blocage.href} className="underline underline-offset-2 hover:text-marque-texte">
                        {blocage.libelle}
                      </Link>
                    ) : (
                      blocage.libelle
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              {apercu.emporte.length > 0 ? (
                <div className="mt-5 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                  <p className="text-xs font-semibold text-texte">Disparaît aussi :</p>
                  <ul className="mt-1.5 space-y-1">
                    {apercu.emporte.map((ligne, index) => (
                      <li key={index} className="text-xs leading-relaxed text-texte-doux">• {ligne}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {apercu.conserve.length > 0 ? (
                <div className="mt-3 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                  <p className="text-xs font-semibold text-texte">Reste, caché :</p>
                  <ul className="mt-1.5 space-y-1">
                    {apercu.conserve.map((ligne, index) => (
                      <li key={index} className="text-xs leading-relaxed text-texte-doux">• {ligne}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}

          {erreur ? (
            <p role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger-doux px-3 py-2 text-xs text-danger">
              {erreur}
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2.5 border-t border-bordure bg-surface-basse px-6 py-4">
          <Bouton variante="fantome" type="button" disabled={enCours} onClick={() => dialogue.current?.close()}>
            {bloque ? "Fermer" : "Annuler"}
          </Bouton>
          {bloque ? null : (
            <Bouton variante="danger" type="button" disabled={enCours} onClick={confirmer} data-confirmer-suppression>
              {enCours ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Supprimer définitivement
            </Bouton>
          )}
        </div>
      </dialog>
    </>
  );
}
