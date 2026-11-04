/**
 * =============================================================================
 *  Détail d'une liste de prospection : ses membres
 * =============================================================================
 *  LES MEMBRES VIENNENT DU SERVICE. Jusqu'au lot 9b, cette page lisait
 *  `db.liste.findUnique` avec ses `membres` : elle remontait donc TOUS les
 *  contacts rattachés, alors qu'ils suivent le périmètre depuis le lot 8
 *  (règle 17). Le cloisonnement vit dans `services/listes.ts`, où il vaut
 *  aussi pour l'API et l'assistant IA, qui n'ont pas d'écran.
 * =============================================================================
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Users, ShieldOff, EyeOff } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, Avatar, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import { STATUTS_CONTACT, lireReferentiel } from "@/lib/referentiels";
import { formaterDate, formaterNombre, initiales, nomComplet } from "@/lib/utils";
import { lireFicheListe } from "@/lib/services/listes";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const liste = await db.liste.findUnique({ where: { id }, select: { nom: true } });
  return { title: liste?.nom ?? "Liste introuvable" };
}

export default async function DetailListe({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ id }, parametres] = await Promise.all([params, searchParams]);

  const resultat = await lireFicheListe(
    id,
    { page: Math.max(1, Number(parametres.page) || 1) },
    await contexteLecture(),
  );
  if (!resultat.succes) notFound();

  const liste = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Listes", href: "/listes" }, { libelle: liste.nom }]}
        titre={
          <span className="flex items-center gap-3">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: liste.couleur }}
            />
            {liste.nom}
          </span>
        }
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {formaterNombre(liste.demarchables)} contact
              {liste.demarchables > 1 ? "s" : ""} démarchable
              {liste.demarchables > 1 ? "s" : ""}
            </span>
            {/* Une opposition se voit TOUJOURS, même quand la personne est
                suivie par une autre équipe : ce n'est pas une information
                commerciale, c'est une protection (règle 4). */}
            {liste.opposes > 0 ? (
              <span className="flex items-center gap-1 text-danger">
                <ShieldOff className="size-3.5" />
                {formaterNombre(liste.opposes)} exclu{liste.opposes > 1 ? "s" : ""} (RGPD)
              </span>
            ) : null}
            {liste.horsPerimetre > 0 ? (
              <span
                title="Contacts suivis par des collaborateurs qui ne sont pas dans votre périmètre. Demandez-leur un transfert."
                className="flex items-center gap-1 text-texte-faible"
              >
                <EyeOff className="size-3.5" />
                {formaterNombre(liste.horsPerimetre)} hors de votre périmètre
              </span>
            ) : null}
            <span className="text-texte-faible">
              · créée le {formaterDate(liste.creeLe)}
              {liste.creePar
                ? ` par ${nomComplet(liste.creePar.prenom, liste.creePar.nom)}`
                : ""}
            </span>
          </span>
        }
        actions={
          <BoutonLien href="/import" variante="principal">
            Alimenter par import
          </BoutonLien>
        }
      />

      <div className="p-8">
        {liste.description ? (
          <p className="mb-6 max-w-3xl text-sm leading-relaxed text-texte-doux">
            {liste.description}
          </p>
        ) : null}

        <Carte className="overflow-hidden">
          {liste.lignes.length === 0 ? (
            <EtatVide
              icone={<Users className="size-5" />}
              titre={liste.horsPerimetre > 0 ? "Rien à travailler ici" : "Liste vide"}
              description={
                liste.horsPerimetre > 0
                  ? "Cette liste contient des contacts, mais ils sont tous suivis par des collaborateurs hors de votre périmètre. Demandez un transfert plutôt que de recréer les fiches."
                  : "Importez un fichier en choisissant cette liste dans les options de l'assistant : tous les contacts du fichier y seront ajoutés."
              }
              action={
                liste.horsPerimetre > 0 ? undefined : (
                  <BoutonLien href="/import" variante="principal" taille="sm">
                    Aller à l&apos;import
                  </BoutonLien>
                )
              }
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Contact</Th>
                  <Th>Entreprise</Th>
                  <Th>Poste</Th>
                  <Th>Statut</Th>
                  <Th className="text-right">Ajouté le</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {liste.lignes.map(({ contact, ajouteLe }) => {
                  const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
                  return (
                    <LigneTableau key={contact.id}>
                      <Td>
                        <Link
                          href={`/contacts/${contact.id}`}
                          className="group flex items-center gap-3"
                        >
                          <Avatar texte={initiales(contact.prenom, contact.nom)} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-texte transition-colors group-hover:text-marque-300">
                              {nomComplet(contact.prenom, contact.nom)}
                            </p>
                            {contact.email ? (
                              <p className="truncate text-xs text-texte-doux">
                                {contact.email}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      </Td>
                      <Td>
                        {contact.compte ? (
                          <Link
                            href={`/comptes/${contact.compte.id}`}
                            className="text-texte-doux transition-colors hover:text-marque-300"
                          >
                            {contact.compte.nom}
                          </Link>
                        ) : (
                          <span className="text-texte-faible">—</span>
                        )}
                      </Td>
                      <Td className="max-w-[240px]">
                        <p className="truncate text-texte-doux">
                          {contact.intitulePoste ?? "—"}
                        </p>
                      </Td>
                      <Td>
                        <Badge ton={statut.ton} petit title={statut.aide}>
                          {statut.libelle}
                        </Badge>
                      </Td>
                      <Td className="text-right text-xs text-texte-doux">
                        {formaterDate(ajouteLe)}
                      </Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
