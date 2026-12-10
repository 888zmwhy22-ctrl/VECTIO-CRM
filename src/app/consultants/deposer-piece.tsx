"use client";

/**
 * =============================================================================
 *  Déposer une pièce depuis la liste des consultants (audit « moins de
 *  clics », ligne 15)
 * =============================================================================
 *  « Pièce » ouvre, sous la ligne, le type et la zone de dépôt. Le fichier
 *  part DÈS QU'IL EST CHOISI (piège connu : une zone qui affiche un fichier
 *  sans l'envoyer fait croire à un dépôt). Le dépôt ordinaire décide de tout
 *  (`deposerDocument`) : contrôle du contenu, rangement, droits, et en
 *  production SharePoint d'abord (règle 13). Les pièces RH restent au dossier
 *  « Bilans et entretiens » (`TYPES_DOCUMENT_DEPOSABLES` les exclut).
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, X } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { TYPES_DOCUMENT_DEPOSABLES } from "@/lib/referentiels";
import { deposerDocument } from "@/app/candidats/actions";

export function DeposerPiece({ consultantId, nom }: { consultantId: string; nom: string }) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer, enCours] = useActionState(deposerDocument.bind(null, consultantId), null);

  useEffect(() => {
    if (etat?.succes) {
      formulaire.current?.reset();
      router.refresh();
    }
  }, [etat, router]);

  if (!ouvert) {
    return (
      <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label={`Déposer une pièce pour ${nom}`}
          className="inline-flex items-center gap-1 rounded-full border border-bordure px-2 py-0.5 text-xs text-texte-doux transition-colors hover:border-marque hover:text-marque-texte"
          data-deposer-piece={consultantId}
        >
          <Paperclip className="size-3" />
          Pièce
        </button>
    );
  }

  return (
    <form ref={formulaire} action={envoyer} className="flex w-64 flex-col gap-2" data-formulaire-piece="">
      <div className="flex items-center gap-2">
        <ListeChoix
          aria-label="Type de pièce"
          name="type"
          options={TYPES_DOCUMENT_DEPOSABLES}
          valeurInitiale="DOSSIER_COMPETENCES"
          className="min-w-0 flex-1"
        />
        <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="rounded p-1 text-texte-faible hover:text-texte">
          <X className="size-3.5" />
        </button>
      </div>
      <ZoneDepot
        name="fichier"
        compacte
        requis
        desactive={enCours}
        aria-label={`Fichier pour ${nom}`}
        texte="Glisser ou choisir : il part aussitôt"
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {enCours ? (
        <span className="inline-flex items-center gap-1 text-xs text-texte-doux">
          <Loader2 className="size-3 animate-spin" /> Envoi…
        </span>
      ) : null}
      {etat?.succes ? (
        <span role="status" className="text-xs text-succes">
          ✓ Pièce déposée sur la fiche
        </span>
      ) : null}
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}
