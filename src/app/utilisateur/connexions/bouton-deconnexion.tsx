"use client";

/**
 * =============================================================================
 *  Déconnecter son compte Microsoft
 * =============================================================================
 *  Une confirmation, parce que se déconnecter interrompt la remontée des
 *  échanges — pas parce que c'est grave : rien n'est effacé côté Microsoft, et
 *  reconnecter prend dix secondes. La fenêtre dit donc ce qui s'arrête, et
 *  pas davantage.
 * =============================================================================
 */

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton } from "@/components/ui/primitives";
import { deconnecterMicrosoft } from "@/app/utilisateur/connexions/actions";

export function BoutonDeconnexion({ compte }: { compte: string }) {
  const fenetre = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrerTransition] = useTransition();
  const router = useRouter();

  function confirmer() {
    demarrerTransition(async () => {
      const resultat = await deconnecterMicrosoft();
      if (!resultat.succes) {
        setMessage(resultat.message);
        return;
      }
      fenetre.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <Bouton type="button" onClick={() => fenetre.current?.showModal()}>
        Déconnecter
      </Bouton>

      <dialog
        ref={fenetre}
        className="max-w-lg rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-black/60"
      >
        <div className="space-y-4 p-6">
          <h2 className="text-base font-medium">Déconnecter {compte} ?</h2>
          <ul className="space-y-2 text-sm leading-relaxed text-texte-doux">
            <li>
              Le jeton de connexion est effacé du CRM. Il n&apos;y a plus d&apos;accès à vos
              emails, à votre agenda ni à vos réunions.
            </li>
            <li>
              Les échanges déjà consignés RESTENT : ce sont des données du CRM, pas une copie de
              votre boîte.
            </li>
            <li>Rien n&apos;est modifié côté Microsoft. Vous pouvez reconnecter à tout moment.</li>
          </ul>

          {message ? <p className="text-sm text-danger">{message}</p> : null}

          <div className="flex justify-end gap-3 pt-2">
            <Bouton type="button" onClick={() => fenetre.current?.close()} disabled={enCours}>
              Annuler
            </Bouton>
            <Bouton type="button" variante="principal" onClick={confirmer} disabled={enCours}>
              {enCours ? "Déconnexion…" : "Déconnecter"}
            </Bouton>
          </div>
        </div>
      </dialog>
    </>
  );
}
