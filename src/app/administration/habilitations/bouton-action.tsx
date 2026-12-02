"use client";

/**
 * Un bouton qui appelle une action serveur déjà liée à sa ligne, affiche son
 * refus et rafraîchit l'écran.
 *
 * L'ACTION ARRIVE LIÉE (`.bind(null, id)`) depuis le composant serveur : une
 * fonction fléchée fabriquée là-bas ne traverse pas la frontière vers un
 * composant client, et le typecheck ne l'attrape pas — seul l'écran le dit
 * (voir les pièges connus d'AGENTS.md).
 */

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";

export function BoutonAction({
  action,
  libelle,
  icone,
  variante = "secondaire",
}: {
  action: () => Promise<ResultatAction>;
  libelle: string;
  icone: ReactNode;
  variante?: "principal" | "secondaire" | "fantome" | "danger";
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);

  function cliquer() {
    setErreur(null);
    setManques([]);
    demarrerTransition(async () => {
      const resultat = await action();
      if (!resultat.succes) {
        setErreur(resultat.message);
        setManques(resultat.manques ?? []);
        return;
      }
      router.refresh();
    });
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Bouton type="button" variante={variante} taille="sm" onClick={cliquer} disabled={enCours}>
        {enCours ? <Loader2 className="size-3 animate-spin" /> : icone}
        {libelle}
      </Bouton>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
      {manques.length > 0 ? (
        <ListeManques className="basis-full" titre="D'abord :" manques={manques} cleAction="archiver-habilitation" surLeve={() => undefined} />
      ) : null}
    </span>
  );
}
