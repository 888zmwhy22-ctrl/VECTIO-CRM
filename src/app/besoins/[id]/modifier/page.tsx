/** Modification et archivage d'un besoin client. */

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { societesPorteusesDe } from "@/lib/services/societes";
import { lireListesBesoin, optionsDeValeurs } from "@/lib/services/origines-besoin";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireBesoin } from "@/app/besoins/formulaire-besoin";
import { archiverBesoin, modifierBesoin } from "@/app/besoins/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonArchivage } from "@/components/archivage/bouton-archivage";
import { lireBesoin, lireBesoinAModifier } from "@/lib/services/besoins";
import {
  listerOptionsComptes,
  listerOptionsContacts,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { formaterNombre } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resultat = await lireBesoin(id, await contexteLecture());
  return {
    title: resultat.succes ? `Modifier ${resultat.donnees.titre}` : "Besoin introuvable",
  };
}

export default async function PageModifierBesoin({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Le service refuse un besoin hors périmètre (règle 17) : inutile de
  // distinguer « inexistant » de « pas à vous » à l'écran.
  const resultat = await lireBesoinAModifier(id, await contexteLecture());
  if (!resultat.succes) notFound();
  const besoin = resultat.donnees;

  // Une fiche archivée est en lecture seule : sa fiche propose de la restaurer.
  if (besoin.archiveLe) redirect(`/besoins/${id}`);

  // Les menus ne proposent que ce que la personne voit (lot 9d, règle 32).
  const contexte = await contexteLecture();
  const perimetre = await perimetreDe(contexte);
  // Les sociétés où l'on peut faire naître un besoin : les siennes (règle 32).
  const societes = (await societesPorteusesDe(contexte)).map((societe) => ({
    valeur: societe.code,
    libelle: societe.nom,
  }));
  const [comptes, contacts, utilisateurs, entite, listes] = await Promise.all([
    listerOptionsComptes(perimetre, [besoin.compteId]),
    listerOptionsContacts(perimetre, null, [besoin.contactId]),
    listerOptionsUtilisateurs(),
    entiteActive(),
    lireListesBesoin(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Besoins", href: "/besoins" },
          { libelle: besoin.titre, href: `/besoins/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier « ${besoin.titre} »`}
      />
      <div className="max-w-4xl space-y-6 p-8">
        <FormulaireBesoin
          action={modifierBesoin.bind(null, id)}
          besoin={besoin}
          comptes={comptes}
          contacts={contacts}
          utilisateurs={utilisateurs}
          entiteActive={entite}
          societes={societes}
          origines={optionsDeValeurs(listes.origines, besoin.origine)}
          plateformes={optionsDeValeurs(listes.plateformes, besoin.plateformeCode)}
        />

        <Carte className="border-attention/25">
          <EnTeteCarte
            titre="Archiver ce besoin"
            sousTitre="Retire le besoin du pipeline. Réversible à tout moment."
            className="border-attention/20"
            action={
              <BoutonArchivage
                action={archiverBesoin.bind(null, id)}
                titre={`Archiver « ${besoin.titre} » ?`}
                description="Le besoin disparaît du pipeline, des compteurs et des menus. Rien n'est effacé : il reste consultable via le filtre « Archives » et peut être restauré."
                consequences={[
                  besoin._count.activites > 0
                    ? `Ses ${formaterNombre(besoin._count.activites)} échange(s) consigné(s) sont conservés.`
                    : "Aucun échange n'est rattaché à ce besoin.",
                  besoin._count.taches > 0
                    ? `Ses ${formaterNombre(besoin._count.taches)} tâche(s) restent actives : archivez-les à part si nécessaire.`
                    : "Aucune tâche n'est rattachée.",
                  "Si ce besoin a été perdu, préférez le statut « Perdu » : il le garde dans l'analyse de vos échecs, ce que l'archivage ne fait pas.",
                ]}
                redirectionApres="/besoins"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
