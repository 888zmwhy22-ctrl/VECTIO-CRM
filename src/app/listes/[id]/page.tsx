/** Détail d'une liste de prospection : ses membres. */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Users, ShieldOff } from "lucide-react";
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
import { cn, formaterDate, formaterNombre, initiales, nomComplet } from "@/lib/utils";
import { ACTIF } from "@/lib/archivage";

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
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const liste = await db.liste.findUnique({
    where: { id },
    include: {
      creePar: { select: { prenom: true, nom: true } },
      // Les contacts archivés sont masqués : ils ne sont plus des cibles.
      // Leur rattachement est conservé pour le jour où ils seraient restaurés.
      membres: {
        where: { contact: { is: ACTIF } },
        orderBy: { ajouteLe: "desc" },
        include: {
          contact: {
            include: { compte: { select: { id: true, nom: true } } },
          },
        },
      },
    },
  });

  if (!liste) notFound();

  const exclus = liste.membres.filter(({ contact }) => contact.optOut).length;
  const demarchables = liste.membres.length - exclus;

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
              {formaterNombre(demarchables)} contact{demarchables > 1 ? "s" : ""} démarchable
              {demarchables > 1 ? "s" : ""}
            </span>
            {exclus > 0 ? (
              <span className="flex items-center gap-1 text-danger">
                <ShieldOff className="size-3.5" />
                {formaterNombre(exclus)} exclu{exclus > 1 ? "s" : ""} (RGPD)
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
          {liste.membres.length === 0 ? (
            <EtatVide
              icone={<Users className="size-5" />}
              titre="Liste vide"
              description="Importez un fichier en choisissant cette liste dans les options de l'assistant : tous les contacts du fichier y seront ajoutés."
              action={
                <BoutonLien href="/import" variante="principal" taille="sm">
                  Aller à l&apos;import
                </BoutonLien>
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
                {liste.membres.map(({ contact, ajouteLe }) => {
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
                            <p
                              className={cn(
                                "truncate font-medium transition-colors group-hover:text-marque-300",
                                contact.optOut
                                  ? "text-texte-faible line-through"
                                  : "text-texte",
                              )}
                            >
                              {nomComplet(contact.prenom, contact.nom)}
                            </p>
                            {contact.optOut ? (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-danger">
                                <ShieldOff className="size-3" />
                                Exclu des campagnes
                              </span>
                            ) : contact.email ? (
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
