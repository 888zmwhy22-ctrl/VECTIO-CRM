"use client";

/**
 * Lot « Recherche de profils par l'IA » : lire les CV déposés avant ce lot,
 * pour que la recherche de profils d'un besoin les parcoure. Un clic = un lot
 * de cent ; le bilan dit ce qui reste. Grisé sans la permission ; le service
 * refuse de toute façon (règle 15).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { formaterNombre } from "@/lib/utils";
import { lireLesCvAction } from "./actions";

export function LectureCv({
  restants,
  peutLire,
}: {
  restants: number;
  peutLire: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function lire() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await lireLesCvAction();
      if (!resultat.succes) {
        setMessage(resultat.message);
        return;
      }
      const {
        lus,
        sansTexte,
        introuvables,
        restants: reste,
      } = resultat.donnees;
      setMessage(
        [
          `${formaterNombre(lus)} CV lu(s)`,
          sansTexte > 0
            ? `dont ${formaterNombre(sansTexte)} sans texte lisible (scanné)`
            : null,
          introuvables > 0
            ? `${formaterNombre(introuvables)} fichier(s) introuvable(s) dans le stockage, laissé(s) à relire`
            : null,
          reste > 0
            ? `${formaterNombre(reste)} restent à lire`
            : "tous les CV sont lus",
        ]
          .filter(Boolean)
          .join(" · ") + ".",
      );
      router.refresh();
    });
  }

  return (
    <div
      className="space-y-3 p-5 text-sm leading-relaxed text-texte-doux"
      data-lecture-cv={restants}
    >
      <p>
        {restants === 0 ? (
          "Tous les CV déposés sont lus : la recherche de profils parcourt leur texte."
        ) : (
          <>
            <strong className="text-texte">
              {formaterNombre(restants)} CV
            </strong>{" "}
            déposés avant ce réglage ne sont pas encore lus : la recherche de
            profils ne parcourt pas leur texte. La lecture se fait sur place,
            sans IA ni réseau, cent par clic.
          </>
        )}
      </p>
      {restants > 0 ? (
        <Bouton
          type="button"
          taille="sm"
          variante="secondaire"
          onClick={lire}
          disabled={!peutLire || enCours}
          data-lire-cv
        >
          {enCours ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <FileText className="size-3.5" />
          )}
          {enCours ? "Lecture…" : "Lire les CV suivants"}
        </Bouton>
      ) : null}
      {message ? (
        <p role="status" className="text-xs text-texte">
          {message}
        </p>
      ) : null}
    </div>
  );
}
