/**
 * =============================================================================
 *  Mes échanges
 * =============================================================================
 *  L'écran qui consigne ce qu'Outlook sait déjà : principe 2 de la vision,
 *  zéro double saisie.
 *
 *  Rien ne s'y déclenche tout seul (règle 20) : on remonte ses échanges quand
 *  on le demande, et le bouton est le seul moyen de le faire.
 * =============================================================================
 */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { RemonteeOutlook } from "@/app/echanges/remontee-outlook";
import { lireConnexion } from "@/lib/services/connexions";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { JOURS_MAX } from "@/lib/services/outlook";
import { porteeOuverte } from "@/lib/graph/jeton-graph";

export const metadata: Metadata = { title: "Mes échanges" };
export const dynamic = "force-dynamic";

export default async function PageEchanges() {
  const connexion = await lireConnexion(await contexteLecture());
  const configure = connexion.succes && connexion.donnees.configure;
  const connecte = connexion.succes && connexion.donnees.connecte;

  return (
    <>
      <EnTetePage
        titre="Mes échanges"
        sousTitre="Vos emails et rendez-vous avec des contacts connus, consignés sans ressaisie."
      />

      <div className="max-w-4xl space-y-6 p-8">
        <RemonteeOutlook
          configure={configure}
          connecte={connecte}
          emailsOuverts={porteeOuverte("Mail.Read")}
        />

        <Carte>
          <EnTeteCarte titre="Ce que fait cette remontée, et ce qu'elle ne fait pas" />
          <ul className="space-y-3 p-5 text-sm leading-relaxed text-texte-doux">
            <li>
              <strong className="text-texte">Elle ne lit que votre boîte</strong>, sur la période
              choisie ({JOURS_MAX} jours au plus), et ne garde des emails que l&apos;objet, la
              date, le sens et l&apos;interlocuteur. Jamais le contenu du message.
            </li>
            <li>
              <strong className="text-texte">Elle écarte les inconnus.</strong> Un échange dont
              l&apos;interlocuteur n&apos;est pas un contact du CRM n&apos;est pas consigné : le
              rapprochement se fait sur l&apos;adresse email, la seule clé sûre pour une personne.
            </li>
            <li>
              <strong className="text-texte">On peut la relancer sans crainte.</strong> Chaque
              échange porte son identifiant Outlook, et la base en garantit
              l&apos;unicité : deux remontées ne font pas deux lignes.
            </li>
            <li>
              <strong className="text-texte">Elle n&apos;invente pas un compte rendu.</strong> Un
              rendez-vous devient une marche de l&apos;entonnoir — un P+ ou un RDV — et le projet
              exige alors ce qui s&apos;est dit et ce qui suit. Un agenda ne le sait pas ; vous,
              oui.
            </li>
            <li>
              <strong className="text-texte">Rien ne se déclenche tout seul.</strong> Aucune
              synchronisation planifiée, aucun minuteur : l&apos;outil signale, il ne se réveille
              pas.
            </li>
          </ul>
        </Carte>
      </div>
    </>
  );
}
