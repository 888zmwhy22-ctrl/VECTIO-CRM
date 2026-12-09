"use client";

/**
 * =============================================================================
 *  À qui un manager délègue sa signature (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Seulement pour qui a une équipe : la signature ne se délègue qu'à un N-1
 *  DIRECT, actif. Vide = il signe lui-même. Le service le revérifie.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerDelegationSignature } from "@/app/administration/organigramme/actions";

export function LigneDelegation({
  collaborateurId,
  delegataireId,
  equipe,
}: {
  collaborateurId: string;
  delegataireId: string | null;
  equipe: OptionSimple[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);
    demarrerTransition(async () => {
      const resultat = await enregistrerDelegationSignature(collaborateurId, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="flex flex-wrap items-center gap-2" data-delegation-signature={collaborateurId}>
      <ListeChoix
        name="delegataireId"
        options={optionsDeFiches(equipe)}
        valeurInitiale={delegataireId ?? ""}
        libelleVide="Signe lui-même"
        messageVide="Aucun N-1 actif."
        aria-label="Signature déléguée à"
        className="w-56"
      />
      <Bouton type="submit" variante="secondaire" disabled={enCours} className="h-8 px-3 text-xs">
        {enCours ? <Loader2 className="size-3 animate-spin" /> : enregistre ? <Check className="size-3" /> : null}
        Enregistrer
      </Bouton>
      {erreur ? (
        <p role="alert" className="w-full text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
