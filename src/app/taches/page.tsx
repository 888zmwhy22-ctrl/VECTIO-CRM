/**
 * =============================================================================
 *  À faire
 * =============================================================================
 *  L'écran qu'un commercial ouvre en arrivant le matin.
 *
 *  Les tâches sont regroupées par urgence — en retard, aujourd'hui, à venir —
 *  et non triées par simple date : c'est la distinction « en retard / pas en
 *  retard » qui dicte l'ordre de traitement, pas l'écart de quelques heures.
 * =============================================================================
 */

import type { Metadata } from "next";
import { AlertTriangle, CalendarClock, CalendarDays, CheckCircle2 } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { ListeTaches } from "@/components/activite/liste-taches";
import { NouvelleTache } from "./nouvelle-tache";
import { formaterNombre } from "@/lib/utils";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { listerTachesDuJour } from "@/lib/services/taches";
import { libellePortee, lirePortee } from "@/lib/entite";

export const metadata: Metadata = { title: "À faire" };
export const dynamic = "force-dynamic";

export default async function PageTaches({
  searchParams,
}: {
  searchParams: Promise<{ portee?: string }>;
}) {
  // Les tâches d'un besoin suivent l'entité de ce besoin ; les autres (sur un
  // compte ou un contact, partagés) restent visibles quelle que soit la portée.
  const entite = await entiteActive();
  const portee = lirePortee((await searchParams).portee, entite);

  // Les quatre groupes viennent du SERVICE : c'est lui qui décide où passe la
  // frontière « en retard / aujourd'hui / à venir ».
  const { enRetard, aujourdhui, aVenir, faitesRecemment } = await listerTachesDuJour(
    { portee },
    await contexteLecture(),
  );

  const total = enRetard.length + aujourdhui.length + aVenir.length;

  return (
    <>
      <EnTetePage
        titre="À faire"
        actions={<SelecteurPortee portee={portee} entiteActive={entite} />}
        sousTitre={`${
          total === 0
            ? "Rien en attente. Tout est à jour."
            : `${formaterNombre(total)} tâche${total > 1 ? "s" : ""} en cours${
                enRetard.length > 0
                  ? `, dont ${formaterNombre(enRetard.length)} en retard`
                  : ""
              }.`
        } Portée : ${libellePortee(portee)}.`}
      />

      <div className="max-w-4xl space-y-6 p-8">
        {/*
            POSER UNE TÂCHE SE FAIT ICI, et c'est un correctif. Les tâches
            n'arrivaient que des alertes de fin de mission, de la prochaine
            action d'un échange, ou de l'API : l'écran du matin se lisait et
            se cochait, mais n'acceptait rien de ce qu'on a en tête en
            l'ouvrant.
        */}
        <NouvelleTache />

        {total === 0 && faitesRecemment.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<CheckCircle2 className="size-5" />}
              titre="Aucune tâche"
              description="Posez une tâche avec « Nouvelle tâche » ci-dessus, ou programmez une relance en consignant un échange. C'est ce qui évite qu'une piste chaude refroidisse par oubli."
              rienAFaire
            />
          </Carte>
        ) : null}

        {enRetard.length > 0 ? (
          <Carte className="border-danger/30">
            <EnTeteCarte
              className="border-danger/20"
              titre={
                <span className="flex items-center gap-2 text-danger">
                  <AlertTriangle className="size-4" />
                  En retard
                </span>
              }
              sousTitre="L'échéance est passée. À traiter en priorité."
            />
            <ListeTaches taches={enRetard} />
          </Carte>
        ) : null}

        {aujourdhui.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre={
                <span className="flex items-center gap-2">
                  <CalendarClock className="size-4 text-marque-texte" />
                  Aujourd&apos;hui
                </span>
              }
            />
            <ListeTaches taches={aujourdhui} />
          </Carte>
        ) : null}

        {aVenir.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre={
                <span className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-texte-doux" />
                  À venir
                </span>
              }
              sousTitre={aVenir.length === 50 ? "50 prochaines échéances" : undefined}
            />
            <ListeTaches taches={aVenir} />
          </Carte>
        ) : null}

        {faitesRecemment.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre={
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-succes" />
                  Faites récemment
                </span>
              }
              sousTitre="Décochez pour rouvrir une tâche."
            />
            <ListeTaches taches={faitesRecemment} />
          </Carte>
        ) : null}
      </div>
    </>
  );
}
