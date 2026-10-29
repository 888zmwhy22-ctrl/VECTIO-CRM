/**
 * Administration des utilisateurs — réservée au rôle ADMIN.
 *
 * La page ne fait que demander la liste au service, qui refuse si le rôle ne
 * le permet pas : la barrière est là, pas ici. La redirection ci-dessous n'est
 * qu'une politesse, pour ne pas afficher une page vide à quelqu'un qui n'a
 * rien à y faire.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Th,
} from "@/components/ui/tableau";
import { db } from "@/lib/db";
import { listerUtilisateurs } from "@/lib/services/utilisateurs";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { LigneUtilisateur } from "@/app/administration/utilisateurs/ligne-utilisateur";

export const metadata: Metadata = { title: "Utilisateurs" };
export const dynamic = "force-dynamic";

export default async function PageUtilisateurs() {
  const [moi, resultat] = await Promise.all([
    utilisateurCourant(),
    contexteLecture().then(listerUtilisateurs),
  ]);

  // Le service a refusé : la personne n'est pas administratrice. On renvoie un
  // « page introuvable » plutôt qu'un refus détaillé — l'existence de cet
  // écran n'intéresse que ceux qui y ont droit.
  if (!resultat.succes) notFound();

  const utilisateurs = resultat.donnees;
  // Les habilitations ouvertes, pour le sélecteur de chaque ligne. Lues ici
  // plutôt que dans le composant : une liste par ligne, ce serait une requête
  // par ligne.
  const habilitations = await db.habilitation.findMany({
    where: { archiveLe: null },
    select: { id: true, nom: true },
    orderBy: { nom: "asc" },
  });
  const nbActifs = utilisateurs.filter((utilisateur) => utilisateur.actif).length;

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-texte-doux" />
            Utilisateurs
          </span>
        }
        sousTitre={`${nbActifs} actif(s) sur ${utilisateurs.length}. Une fiche se crée toute seule à la première connexion Microsoft, avec le rôle Commercial.`}
      />

      <div className="px-8 py-6">
        <Carte>
          <Tableau>
            <EnTeteTableau>
              <LigneTableau>
                <Th>Compte</Th>
                <Th>Identité et rôle</Th>
                <Th>Dernière connexion</Th>
              </LigneTableau>
            </EnTeteTableau>
            <CorpsTableau>
              {utilisateurs.map((utilisateur) => (
                <LigneUtilisateur
                  key={utilisateur.id}
                  estMoi={utilisateur.id === moi?.id}
                  habilitations={habilitations}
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

        <p className="mt-4 max-w-2xl text-xs leading-relaxed text-texte-faible">
          Retirer l&apos;accès de quelqu&apos;un se fait en deux endroits : ici,
          en décochant « Actif » — ce qui ferme la porte du CRM — et dans le
          groupe Microsoft, ce qui l&apos;empêche de se reconnecter. Sa fiche et
          tout son historique sont conservés : rien ne se supprime.
        </p>
      </div>
    </>
  );
}
