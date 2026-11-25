"use client";

/**
 * Le rôle, la famille de direction et la confiance d'une personne, réglés
 * depuis la carte du compte (lot « Intelligence de compte »). Chaque liste
 * n'envoie QUE son champ : le service garde les deux autres. Le service
 * revérifie le droit sur le contact (règle 15).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { FAMILLES_DIRECTION, RELATIONS_DECLARABLES, ROLES_INFLUENCE } from "@/lib/referentiels";
import { changerInfluenceContact } from "@/app/comptes/actions";

export function InfluenceContact({
  contactId,
  roleInfluence,
  familleDirection,
  relationDeclaree,
}: {
  contactId: string;
  roleInfluence: string | null;
  familleDirection: string | null;
  relationDeclaree: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function changer(champ: "roleInfluence" | "familleDirection" | "relationDeclaree", valeur: string) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerInfluenceContact(contactId, champ, valeur);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-40">
        <ListeChoix
          aria-label="Rôle dans la chaîne d'influence"
          options={ROLES_INFLUENCE}
          valeur={roleInfluence ?? ""}
          libelleVide="Rôle ?"
          surChangement={(valeur) => changer("roleInfluence", valeur)}
          desactive={enCours}
        />
      </span>
      <span className="w-44">
        <ListeChoix
          aria-label="Famille de direction"
          options={FAMILLES_DIRECTION}
          valeur={familleDirection ?? ""}
          libelleVide="Direction ?"
          surChangement={(valeur) => changer("familleDirection", valeur)}
          desactive={enCours}
        />
      </span>
      <span className="w-40">
        <ListeChoix
          aria-label="Confiance déclarée"
          options={RELATIONS_DECLARABLES}
          valeur={relationDeclaree ?? ""}
          libelleVide="Confiance non déclarée"
          surChangement={(valeur) => changer("relationDeclaree", valeur)}
          desactive={enCours}
        />
      </span>
      {enCours ? <Loader2 className="size-3.5 animate-spin text-marque-texte" /> : null}
      {erreur ? <span role="alert" className="text-xs text-danger">{erreur}</span> : null}
    </div>
  );
}
