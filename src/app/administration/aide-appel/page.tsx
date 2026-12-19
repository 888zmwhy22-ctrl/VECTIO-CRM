/**
 * =============================================================================
 *  Administration › Aide à l'appel — les phrases d'accroche
 * =============================================================================
 *  Communes au groupe (décision de Louis du 02/12/2026), réservées à
 *  `GERER_MODELES_ACCROCHE`. La barrière est dans le service ; le « page
 *  introuvable » n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireReglageAccroche } from "@/lib/services/aide-appel";
import { FormulairePhrases } from "@/app/administration/aide-appel/formulaire-phrases";
import { IssuesFlunter } from "@/app/administration/aide-appel/issues-flunter";
import { lireReglageIssuesFlunter } from "@/lib/services/flunter-issues";
import { StatutsFlunter } from "@/app/administration/aide-appel/statuts-flunter";
import { lireReglageStatutsFlunter } from "@/lib/services/flunter-statuts";
import { CorrespondancesFlunter } from "@/app/administration/aide-appel/correspondances-flunter";
import { lireCorrespondancesFlunter } from "@/lib/services/flunter-equipe";
import { lireReglageReferents } from "@/lib/services/referents-regions";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { ReferentsRegions } from "@/app/administration/aide-appel/referents-regions";

export const metadata: Metadata = { title: "Aide à l'appel" };
export const dynamic = "force-dynamic";

export default async function PageAideAppel() {
  const contexte = await contexteLecture();
  const resultat = await lireReglageAccroche(contexte);
  if (!resultat.succes) notFound();
  // Lot « Flunter » : absent si la connexion Flunter est éteinte.
  const issues = await lireReglageIssuesFlunter(contexte);
  const statuts = await lireReglageStatutsFlunter(contexte);
  // Lot « Listes par BM » 3 : les correspondances d'auteurs Flunter.
  const correspondances = await lireCorrespondancesFlunter(contexte);
  // 19/12/2026 (retours de Sophie) : les référents de région.
  const [referents, personnes] = await Promise.all([lireReglageReferents(contexte), listerOptionsUtilisateurs()]);
  return (
    <>
      <EnTetePage
        titre="Aide à l'appel"
        sousTitre="Les phrases proposées dans le panneau « Pour accrocher » du mode appel. Elles ne se remplissent que de faits du CRM."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte titre="Phrases d'accroche" sousTitre="Une phrase n'est proposée que si son appui existe ; trois au plus, de la plus forte à la plus faible." />
          <FormulairePhrases modeles={resultat.donnees} />
        </Carte>
        {referents.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Référents de région"
              sousTitre="La région d'un prospect se déduit du code postal de son compte. Son référent s'affiche sur le prospect, pour information : il ne réserve ni ne ferme rien. Sans code postal, pas de région."
            />
            <ReferentsRegions lignes={referents.donnees} personnes={personnes} />
          </Carte>
        ) : null}
        {issues.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Issues d'appel Flunter"
              sousTitre="L'issue choisie dans Flunter devient celle de l'appel importé. Un rendez-vous ou un besoin se saisissent dans le mode appel : une issue ne les crée pas."
            />
            <IssuesFlunter reglage={issues.donnees} />
          </Carte>
        ) : null}
        {statuts.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Statuts de lead Flunter"
              sousTitre="Le statut d'un lead chez Flunter devient celui du contact dans le CRM, à chaque import d'appels. « Ne rien changer » garde le statut du CRM."
            />
            <StatutsFlunter reglage={statuts.donnees} />
          </Carte>
        ) : null}
        {correspondances.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Utilisateurs Flunter"
              sousTitre="Qui, dans le CRM, a passé les appels de chaque utilisateur Flunter. Proposé par l'adresse e-mail ; un appel dont l'auteur n'est pas reconnu est mis de côté, jamais attribué par défaut."
            />
            <CorrespondancesFlunter {...correspondances.donnees} />
          </Carte>
        ) : null}
      </div>
    </>
  );
}
