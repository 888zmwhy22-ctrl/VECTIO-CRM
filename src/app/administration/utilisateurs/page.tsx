/**
 * =============================================================================
 *  Administration — Les utilisateurs
 * =============================================================================
 *  L'ACCÈS SE DONNE SUR INVITATION (lot 8). Microsoft Entra prouve QUI est là ;
 *  cet écran décide si cette personne entre. Il n'y a plus de création
 *  automatique à la première connexion : le groupe partage son annuaire avec
 *  des sociétés qui n'ont rien à voir avec le CRM, et « qui peut se
 *  connecter » n'est pas « qui travaille ici ».
 *
 *  La page ne décide rien : elle demande au service, qui refuse si
 *  l'habilitation ne le permet pas. Le `notFound()` n'est qu'une politesse,
 *  pour ne pas afficher une page vide à quelqu'un qui n'a rien à y faire.
 *
 *  LE RATTACHEMENT (responsable, agence) S'AFFICHE ICI MAIS SE CHANGE DANS
 *  L'ORGANIGRAMME : c'est là que vit le refus des cycles
 *  (`verifierResponsable`, règle 17), et un second formulaire d'écriture
 *  finirait par l'oublier. L'invitation, elle, le renseigne — une personne
 *  qu'on vient d'inviter n'a encore personne sous elle, donc aucun cycle
 *  possible.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Network, ShieldCheck, UserPlus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Th,
} from "@/components/ui/tableau";
import { listerAgences } from "@/lib/services/agences";
import { listerHabilitations } from "@/lib/services/habilitations";
import { listerUtilisateurs, SANS_VALEUR } from "@/lib/services/utilisateurs";
import { nomComplet } from "@/lib/utils";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { FormulaireInvitation } from "@/app/administration/utilisateurs/formulaire-invitation";
import { LigneUtilisateur } from "@/app/administration/utilisateurs/ligne-utilisateur";

export const metadata: Metadata = { title: "Utilisateurs" };
export const dynamic = "force-dynamic";

type ParametresRecherche = {
  q?: string;
  habilitation?: string;
  agence?: string;
};

export default async function PageUtilisateurs({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();

  const [moi, resultat, habilitations, agences] = await Promise.all([
    utilisateurCourant(),
    listerUtilisateurs(contexte, {
      habilitationId: parametres.habilitation,
      agenceId: parametres.agence,
      recherche: parametres.q,
    }),
    // « tous » : une habilitation archivée ne se propose plus, mais elle doit
    // rester LISIBLE sur la fiche de qui la porte encore — sinon le menu
    // reviendrait à vide et le simple enregistrement d'un intitulé de poste
    // retirerait son accès à la personne (voir les pièges connus).
    listerHabilitations(contexte, "tous"),
    listerAgences(),
  ]);

  if (!resultat.succes) notFound();

  const utilisateurs = resultat.donnees;
  const toutes = habilitations.succes ? habilitations.donnees : [];
  const ouvertes = toutes.filter((habilitation) => habilitation.archiveLe === null);

  const nomsParId = new Map(
    utilisateurs.map((utilisateur) => [
      utilisateur.id,
      nomComplet(utilisateur.prenom, utilisateur.nom),
    ]),
  );
  const agencesParId = new Map(agences.map((agence) => [agence.id, agence.nom]));

  const nbActifs = utilisateurs.filter((utilisateur) => utilisateur.actif).length;
  const sansHabilitation = utilisateurs.filter(
    (utilisateur) => utilisateur.actif && !utilisateur.habilitationId,
  ).length;

  /** Les habilitations proposées dans une ligne : les ouvertes, plus la sienne. */
  function optionsPour(habilitationId: string | null) {
    const sienne = habilitationId
      ? toutes.find((habilitation) => habilitation.id === habilitationId)
      : undefined;
    const liste = ouvertes.map((habilitation) => ({
      id: habilitation.id,
      nom: habilitation.nom,
      attribuable: habilitation.attribuable,
    }));

    if (sienne && sienne.archiveLe !== null) {
      liste.push({ id: sienne.id, nom: `${sienne.nom} (archivée)`, attribuable: false });
    }
    return liste;
  }

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-texte-doux" />
            Utilisateurs
          </span>
        }
        sousTitre={`${nbActifs} actif(s) sur ${utilisateurs.length}. L'accès se donne sur invitation : sans fiche active et sans habilitation, la réponse est « Accès non autorisé ».`}
      />

      <div className="space-y-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                <UserPlus className="size-4 text-texte-doux" />
                Inviter quelqu&apos;un
              </span>
            }
            sousTitre="L'adresse doit être celle de son compte Microsoft : c'est par elle que sa fiche et sa connexion se rejoindront, au premier passage."
          />
          <details className="border-t border-bordure">
            <summary className="cursor-pointer px-5 py-3 text-xs text-texte-doux transition-colors hover:text-texte">
              Nouvelle invitation
            </summary>
            <div className="border-t border-bordure p-5">
              <FormulaireInvitation
                habilitations={ouvertes.map((habilitation) => ({
                  id: habilitation.id,
                  nom: habilitation.nom,
                  attribuable: habilitation.attribuable,
                }))}
                responsables={utilisateurs
                  .filter((utilisateur) => utilisateur.actif)
                  .map((utilisateur) => ({
                    id: utilisateur.id,
                    libelle: `${nomComplet(utilisateur.prenom, utilisateur.nom)} — ${utilisateur.habilitation.nom}`,
                  }))}
                agences={agences
                  .filter((agence) => agence.actif)
                  .map((agence) => ({ id: agence.id, libelle: agence.nom }))}
              />
            </div>
          </details>
        </Carte>

        <BarreFiltres
          placeholderRecherche="Nom, prénom ou adresse…"
          filtres={[
            {
              parametre: "habilitation",
              libelle: "Habilitation",
              options: [
                ...ouvertes.map((habilitation) => ({
                  valeur: habilitation.id,
                  libelle: habilitation.nom,
                  ton: "neutre" as const,
                })),
                // LE FILTRE LE PLUS UTILE DES DEUX : les personnes sans
                // habilitation n'ont aucun accès, et se perdent dans la liste.
                { valeur: SANS_VALEUR, libelle: "Sans habilitation", ton: "attention" as const },
              ],
            },
            {
              parametre: "agence",
              libelle: "Agence",
              options: [
                ...agences.map((agence) => ({
                  valeur: agence.id,
                  libelle: agence.nom,
                  ton: "neutre" as const,
                })),
                { valeur: SANS_VALEUR, libelle: "Sans agence", ton: "attention" as const },
              ],
            },
          ]}
        />

        {sansHabilitation > 0 ? (
          <p className="rounded-xl border border-attention/30 bg-attention/5 px-4 py-3 text-xs leading-relaxed text-texte-doux">
            {sansHabilitation} personne(s) active(s) n&apos;ont aucune habilitation :
            elles sont invitées, mais le CRM leur répond « Accès non autorisé ».
            Choisissez-leur une habilitation, ou désactivez-les.
          </p>
        ) : null}

        <Carte>
          <Tableau>
            <EnTeteTableau>
              <LigneTableau>
                <Th>Compte</Th>
                <Th>Identité et habilitation</Th>
                <Th>Rattachement</Th>
                <Th>Dernière connexion</Th>
              </LigneTableau>
            </EnTeteTableau>
            <CorpsTableau>
              {utilisateurs.map((utilisateur) => (
                <LigneUtilisateur
                  key={utilisateur.id}
                  estMoi={utilisateur.id === moi?.id}
                  habilitations={optionsPour(utilisateur.habilitationId)}
                  rattachement={{
                    responsable: utilisateur.responsableId
                      ? (nomsParId.get(utilisateur.responsableId) ?? "hors liste")
                      : null,
                    agence: utilisateur.agenceId
                      ? (agencesParId.get(utilisateur.agenceId) ?? "hors liste")
                      : null,
                  }}
                  utilisateur={{
                    id: utilisateur.id,
                    email: utilisateur.email,
                    prenom: utilisateur.prenom,
                    nom: utilisateur.nom,
                    habilitationId: utilisateur.habilitationId,
                    habilitationNom: utilisateur.habilitation.nom,
                    intitulePoste: utilisateur.intitulePoste,
                    actif: utilisateur.actif,
                    // Les dates traversent la frontière serveur → client en
                    // texte : un objet Date ne se sérialise pas.
                    derniereConnexionLe:
                      utilisateur.derniereConnexionLe?.toISOString() ?? null,
                  }}
                />
              ))}
            </CorpsTableau>
          </Tableau>
        </Carte>

        <p className="flex max-w-2xl items-start gap-2 text-xs leading-relaxed text-texte-faible">
          <Network className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Le responsable et l&apos;agence se changent dans{" "}
            <a className="text-marque-300 hover:underline" href="/administration/organigramme">
              l&apos;organigramme
            </a>
            , qui refuse les cycles de hiérarchie et propose la réattribution d&apos;un
            portefeuille. Retirer l&apos;accès de quelqu&apos;un se fait en deux endroits :
            ici, en décochant « Actif » — ce qui ferme la porte du CRM dès sa requête
            suivante — et dans le groupe Microsoft, ce qui l&apos;empêche de se
            reconnecter. Sa fiche et tout son historique sont conservés : rien ne se
            supprime.
          </span>
        </p>
      </div>
    </>
  );
}
