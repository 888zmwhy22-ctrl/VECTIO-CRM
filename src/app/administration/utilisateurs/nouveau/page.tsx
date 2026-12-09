/**
 * =============================================================================
 *  Administration — Nouvel utilisateur
 * =============================================================================
 *  Une page à elle plutôt qu'un volet dépliable au-dessus de la liste : le
 *  bouton se voit dans l'en-tête, et un panneau ouvert depuis l'en-tête serait
 *  coupé par son `overflow-hidden` (voir les pièges connus).
 *
 *  `?comme=<id>` arrive du lien « Créer comme… » d'une ligne : le formulaire
 *  part alors du rattachement de ce collègue.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { listerAgences } from "@/lib/services/agences";
import { listerSocietes } from "@/lib/services/societes";
import { listerHabilitations } from "@/lib/services/habilitations";
import { listerUtilisateurs } from "@/lib/services/utilisateurs";
import { nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulaireInvitation } from "@/app/administration/utilisateurs/formulaire-invitation";
import { ETOILE_CREATEUR, etoileVisible } from "@/lib/habilitations-affichage";

export const metadata: Metadata = { title: "Nouvel utilisateur" };
export const dynamic = "force-dynamic";

export default async function PageNouvelUtilisateur({
  searchParams,
}: {
  searchParams: Promise<{ comme?: string }>;
}) {
  const { comme } = await searchParams;
  const contexte = await contexteLecture();

  const [resultat, habilitations, agences] = await Promise.all([
    listerUtilisateurs(contexte, { etat: "actifs" }),
    listerHabilitations(contexte),
    listerAgences(),
  ]);
  if (!resultat.succes) notFound();

  const actifs = resultat.donnees;
  const libelle = (personne: (typeof actifs)[number]) =>
    `${nomComplet(personne.prenom, personne.nom)} — ${personne.habilitation.nomAffiche}${
      personne.createurDuCrm && etoileVisible(contexte) ? ` ${ETOILE_CREATEUR}` : ""
    }`;

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Utilisateurs", href: "/administration/utilisateurs" },
          { libelle: "Nouveau" },
        ]}
        titre="Nouvel utilisateur"
        sousTitre="Sept champs suffisent. La personne entre à sa première connexion Microsoft, avec cette adresse."
      />
      <div className="max-w-4xl px-8 py-6">
        <FormulaireInvitation
          habilitations={(habilitations.succes ? habilitations.donnees : []).map(
            (habilitation) => ({
              id: habilitation.id,
              // Les deux noms là où l'on attribue (passation 5.4.2).
              nom: habilitation.libelleAttribution,
              attribuable: habilitation.attribuable,
            }),
          )}
          responsables={actifs.map((personne) => ({
            id: personne.id,
            libelle: libelle(personne),
            societes: [...personne.societes.codes],
          }))}
          agences={agences
            .filter((agence) => agence.actif)
            .map((agence) => ({ id: agence.id, libelle: agence.nom }))}
          modeles={actifs.map((personne) => ({
            id: personne.id,
            libelle: libelle(personne),
            habilitationId: personne.habilitationId,
            agenceId: personne.agenceId,
            responsableId: personne.responsableId,
            societes: [...personne.societes.codes],
          }))}
          modeleInitial={comme}
          societes={(await listerSocietes()).map((societe) => ({
            valeur: societe.code,
            libelle: societe.nom,
            groupe: societe.couvreLeGroupe,
            // Ce que le service refuserait se grise ici (règle 15) : on ne
            // rattache qu'aux sociétés qu'on a soi-même, sauf depuis le Groupe.
            attribuable:
              contexte.societes.toutLeGroupe ||
              (!societe.couvreLeGroupe && contexte.societes.codes.includes(societe.code)),
          }))}
          societesDuCreateur={[...contexte.societes.codes]}
        />
      </div>
    </>
  );
}
