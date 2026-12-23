/**
 * =============================================================================
 *  Administration › Modèles de mail no go (23/12/2026, décision de Louis)
 * =============================================================================
 *  Les réponses négatives pré-enregistrées que la fiche d'un candidat en no go
 *  ouvre dans la messagerie (`mailto:`). Le CRM n'envoie rien. Gérés par
 *  `GERER_MODELES_MAILS` ; la barrière est dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireAdministrationModelesMail } from "@/lib/services/mails-no-go";
import { GestionModeles } from "@/app/administration/modeles-mails/gestion-modeles";

export const metadata: Metadata = { title: "Modèles de mail no go" };
export const dynamic = "force-dynamic";

export default async function PageModelesMails() {
  const resultat = await lireAdministrationModelesMail(await contexteLecture());
  if (!resultat.succes) notFound();
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Modèles de mail no go" }]}
        titre="Modèles de mail no go"
        sousTitre="Les réponses négatives que la fiche d'un candidat en no go ouvre dans la messagerie, pré-remplies. Le CRM n'envoie rien."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte data-gestion-modeles-mails="">
          <EnTeteCarte titre="Les modèles" sousTitre="{prénom}, {poste} et {entreprise} se remplacent par ceux du candidat. Un modèle archivé n'est plus proposé." />
          <GestionModeles modeles={resultat.donnees} />
        </Carte>
      </div>
    </>
  );
}
