"use client";

/**
 * Rattachement d'un contact à ses listes, depuis sa fiche.
 *
 * Chaque case à cocher déclenche un enregistrement immédiat, avec mise à jour
 * optimiste : l'interface réagit tout de suite, et revient en arrière si le
 * serveur refuse — ce qui arrive notamment pour un contact en opposition RGPD.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldOff } from "lucide-react";
import { basculerContactDansListe } from "@/app/listes/actions";

export type ListeCochable = {
  id: string;
  nom: string;
  couleur: string;
  present: boolean;
};

export function GestionListes({
  contactId,
  listes,
  optOut,
  archive = false,
}: {
  contactId: string;
  listes: ListeCochable[];
  optOut: boolean;
  /** Contact archivé : ses listes restent visibles mais ne se modifient plus. */
  archive?: boolean;
}) {
  // Opposé ou archivé : dans les deux cas, plus aucun ajout à une liste.
  const bloque = optOut || archive;
  const router = useRouter();
  const [etats, setEtats] = useState(listes);
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function basculer(listeId: string, present: boolean) {
    setErreur(null);
    setEtats((precedent) =>
      precedent.map((l) => (l.id === listeId ? { ...l, present } : l)),
    );

    demarrerTransition(async () => {
      const resultat = await basculerContactDansListe(contactId, listeId, present);

      if (!resultat.succes) {
        // Retour à l'état antérieur : l'interface ne doit jamais afficher
        // quelque chose que la base ne contient pas.
        setEtats((precedent) =>
          precedent.map((l) => (l.id === listeId ? { ...l, present: !present } : l)),
        );
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (listes.length === 0) {
    return (
      <p className="text-sm text-texte-faible">
        Aucune liste n&apos;existe encore.
      </p>
    );
  }

  return (
    <div>
      {optOut ? (
        <p className="mb-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-danger">
          <ShieldOff className="mt-px size-3 shrink-0" />
          Ce contact s&apos;est opposé au démarchage : il ne peut être ajouté à
          aucune liste.
        </p>
      ) : archive ? (
        <p className="mb-3 text-[11px] leading-relaxed text-texte-doux">
          Fiche archivée : ses listes sont conservées mais ne se modifient plus.
          Restaurez la fiche pour la remettre en campagne.
        </p>
      ) : null}

      <ul className="space-y-1">
        {etats.map((liste) => (
          <li key={liste.id}>
            <label
              className={
                bloque
                  ? "flex cursor-not-allowed items-center gap-2.5 rounded-md px-2 py-1.5 opacity-50"
                  : "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-white/[0.04]"
              }
            >
              <input
                type="checkbox"
                checked={liste.present}
                disabled={bloque || enCours}
                onChange={(evenement) => basculer(liste.id, evenement.target.checked)}
                className="size-3.5 shrink-0 cursor-pointer accent-marque"
              />
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: liste.couleur }}
              />
              <span className="min-w-0 flex-1 truncate text-sm text-texte">
                {liste.nom}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {enCours ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-texte-doux">
          <Loader2 className="size-3 animate-spin" />
          Enregistrement…
        </p>
      ) : null}

      {erreur ? (
        <p role="alert" className="mt-2 text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
