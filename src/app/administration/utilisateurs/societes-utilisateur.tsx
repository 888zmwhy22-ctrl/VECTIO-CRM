"use client";

/**
 * =============================================================================
 *  Les sociétés d'une personne (lot 9d, règle 32)
 * =============================================================================
 *  Une ou plusieurs : un ingénieur d'affaires en région vend Mistral ET
 *  Consulting. Le Groupe ouvre toutes les sociétés. C'est ce qui décide de ce
 *  que la personne voit, d'où un formulaire à part de celui de l'habilitation
 *  — et le service refuse de rattacher quelqu'un là où l'on n'est pas soi-même.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { enregistrerSocietes } from "@/app/administration/utilisateurs/actions";

export function SocietesUtilisateur({
  id,
  codes,
  societes,
}: {
  id: string;
  codes: string[];
  societes: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);
    demarrerTransition(async () => {
      const resultat = await enregistrerSocietes(id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="mt-2 flex flex-wrap items-center gap-1.5">
      <ListeChoix
        multiple
        name="codes"
        aria-label="Sociétés"
        options={societes}
        valeurInitiale={codes}
        placeholder="Aucune société — ne voit aucune affaire"
        className="w-56"
      />
      <Bouton type="submit" disabled={enCours} className="h-8 px-2 text-xs" aria-label="Enregistrer les sociétés">
        {enCours ? <Loader2 className="size-3 animate-spin" /> : enregistre ? <Check className="size-3" /> : null}
        OK
      </Bouton>
      {erreur ? (
        <p role="alert" className="w-full text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
