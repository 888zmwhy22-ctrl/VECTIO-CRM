"use client";

/**
 * =============================================================================
 *  Entrer dans le mode « voir comme »
 * =============================================================================
 *  Deux champs, et le second n'est pas une formalité : le MOTIF est ce que la
 *  trace devra expliquer le jour où quelqu'un demandera « pourquoi es-tu entré
 *  dans mes dossiers ? ». Depuis le lot 10·0, il se CHOISIT dans une liste
 *  courte : un texte libre obligatoire finissait en « test ».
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
import { ListeChoix } from "@/components/ui/liste-choix";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { commencer } from "@/app/administration/voir-comme/actions";

export function FormulaireVoirComme({
  observables,
  motifs,
}: {
  observables: { id: string; prenom: string; nom: string; habilitation: string }[];
  motifs: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function soumettre(donnees: FormData) {
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await commencer(donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      // On arrive sur l'accueil DE LA PERSONNE REGARDÉE : c'est là que le mode
      // se juge, et c'est aussi le premier écran dont on lui demande des
      // nouvelles. Y aller tout seul évite de revenir chercher le lien.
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
    <form action={soumettre} className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <ChampFormulaire
          id="voir-comme-utilisateur"
          libelle="Personne à observer"
          obligatoire
          aide="Seules apparaissent celles dont l'habilitation ne dépasse pas la vôtre."
        >
          <ListeChoix
            id="voir-comme-utilisateur"
            name="utilisateurId"
            options={observables.map((personne) => ({
              valeur: personne.id,
              libelle: `${personne.prenom} ${personne.nom}`,
              aide: personne.habilitation,
            }))}
            placeholder="— Choisir —"
            messageVide="Personne d'observable : votre périmètre ne contient que vous."
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="voir-comme-motif"
          libelle="Pourquoi"
          obligatoire
          aide="Consigné au journal de sa fiche, avec votre nom et l'heure."
        >
          <ListeChoix
            id="voir-comme-motif"
            name="motif"
            options={motifs}
            placeholder="— Choisir —"
          />
        </ChampFormulaire>
      </div>

      {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}

      <Bouton type="submit" disabled={enCours} taille="sm">
        {enCours ? <Loader2 className="size-3 animate-spin" /> : <Eye className="size-3" />}
        {enCours ? "Activation…" : "Voir avec ses yeux"}
      </Bouton>
    </form>
  );
}
