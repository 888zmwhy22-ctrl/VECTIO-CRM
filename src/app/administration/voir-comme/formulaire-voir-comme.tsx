"use client";

/**
 * =============================================================================
 *  Entrer dans le mode « voir comme »
 * =============================================================================
 *  UNE LIGNE PAR PERSONNE, UN BOUTON : un clic, et l'on voit avec ses yeux
 *  (décision de Louis du 07/12/2026 — ni motif, ni confirmation, ni trace).
 *
 *  La liste ne propose que les personnes dont l'habilitation ne va pas plus
 *  loin que la sienne : le service refuserait les autres, et proposer un nom
 *  qu'on fera refuser est une promesse qu'on ne tient pas.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { commencer } from "@/app/administration/voir-comme/actions";

export function FormulaireVoirComme({
  observables,
}: {
  observables: { id: string; prenom: string; nom: string; habilitation: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [choisi, setChoisi] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  function regarder(utilisateurId: string) {
    setErreur(null);
    setChoisi(utilisateurId);
    const donnees = new FormData();
    donnees.set("utilisateurId", utilisateurId);

    demarrerTransition(async () => {
      const resultat = await commencer(donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      // On arrive sur l'accueil DE LA PERSONNE REGARDÉE : c'est là que le mode
      // se juge, et c'est aussi le premier écran dont on lui demande des
      // nouvelles.
      router.push("/");
    });
  }

  if (observables.length === 0) {
    return (
      <p className="p-5 text-xs leading-relaxed text-texte-faible">
        Personne à observer : il n&apos;y a pas d&apos;autre utilisateur actif dont
        l&apos;habilitation reste dans les limites de la vôtre.
      </p>
    );
  }

  return (
    <div className="p-5">
      <ul className="divide-y divide-bordure" data-voir-comme-liste>
        {observables.map((personne) => (
          <li key={personne.id} className="flex items-center justify-between gap-4 py-2">
            <span className="text-sm">
              {personne.prenom} {personne.nom}
              <span className="ml-2 text-xs text-texte-faible">{personne.habilitation}</span>
            </span>
            <Bouton
              type="button"
              taille="sm"
              variante="secondaire"
              disabled={enCours}
              onClick={() => regarder(personne.id)}
              data-voir-comme={personne.id}
            >
              {enCours && choisi === personne.id ? <Loader2 className="size-3 animate-spin" /> : <Eye className="size-3" />}
              Voir avec ses yeux
            </Bouton>
          </li>
        ))}
      </ul>
      {erreur ? <p className="mt-3 text-xs text-danger">{erreur}</p> : null}
    </div>
  );
}
