/**
 * =============================================================================
 *  Administration › Appels Flunter de l'équipe (lot « Listes par BM » 3)
 * =============================================================================
 *  Décisions de Louis du 16/12/2026 : un Founder relit, d'un bouton, les appels
 *  Flunter de toute l'équipe ; chacun est consigné à son AUTEUR RÉEL. Un appel
 *  dont l'auteur n'est pas reconnu attend ici, jamais attribué par défaut.
 *  La barrière (Founders, interrupteur) est dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerAppelsSansAuteur } from "@/lib/services/flunter-equipe";
import { AppelsAConfirmer, RelectureEquipe } from "@/app/administration/appels-equipe/appels-equipe";

export const metadata: Metadata = { title: "Appels Flunter de l'équipe" };
export const dynamic = "force-dynamic";

export default async function PageAppelsEquipe() {
  const resultat = await listerAppelsSansAuteur(await contexteLecture());
  if (!resultat.succes) notFound();
  const { appels, choix } = resultat.donnees;
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Appels Flunter de l'équipe" }]}
        titre="Appels Flunter de l'équipe"
        sousTitre="Chaque appel est consigné à la personne qui l'a passé. La correspondance Flunter ↔ CRM se règle dans Aide à l'appel."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte titre="Relire" sousTitre="Rien ne se relit tout seul : c'est ce bouton qui va chercher les appels." />
          <RelectureEquipe />
        </Carte>
        <Carte>
          <EnTeteCarte
            titre={`${appels.length} appel(s) à auteur à confirmer`}
            sousTitre="Ils ne comptent dans aucune statistique tant que leur auteur n'est pas confirmé. Une opposition au démarchage, elle, est déjà posée."
          />
          <AppelsAConfirmer appels={appels} choix={choix} />
        </Carte>
      </div>
    </>
  );
}
