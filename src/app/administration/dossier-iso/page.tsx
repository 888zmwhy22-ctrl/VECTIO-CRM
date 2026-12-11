/**
 * =============================================================================
 *  Administration › Dossier ISO 9001 (lot « Qualité ISO 9001 », Q5)
 * =============================================================================
 *  Pour une période : les preuves que le CRM tient, exigence par exigence,
 *  et les pièces tenues ailleurs. Export Excel (une feuille par exigence) ou
 *  CSV par exigence, et la revue de direction prête à présenter. Les
 *  personnes y sont désignées par un identifiant court ; les textes libres
 *  ne sortent que si on le demande. Chaque export est tracé.
 * =============================================================================
 */

import { BoutonSoumettre } from "@/components/ui/bouton-soumettre";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, Download, FileText } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { ActionPrincipale, Bouton, BoutonLien, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { lireDossierIso } from "@/lib/services/dossier-iso";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";
import { archiverPiece } from "@/app/administration/dossier-iso/actions";
import { FormulairePiece } from "@/app/administration/dossier-iso/formulaire-piece";

export const metadata: Metadata = { title: "Dossier ISO 9001" };
export const dynamic = "force-dynamic";

function valeurDate(date: Date): string {
  const local = new Date(date);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

export default async function PageDossierIso({
  searchParams,
}: {
  searchParams: Promise<{ du?: string; au?: string; textes?: string }>;
}) {
  const parametres = await searchParams;
  const resultat = await lireDossierIso(parametres, await contexteLecture());
  if (!resultat.succes) notFound();
  const dossier = resultat.donnees;
  const requete = new URLSearchParams({ du: valeurDate(dossier.du), au: valeurDate(dossier.au), ...(dossier.textes ? { textes: "1" } : {}) });

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Dossier ISO 9001" }]}
        titre="Dossier ISO 9001"
        sousTitre="Les preuves tenues par le CRM, exigence par exigence, et les pièces tenues ailleurs. Correspondance complète : docs/ISO9001-CORRESPONDANCE.md."
        actions={
          <>
            <ActionPrincipale href={`/administration/dossier-iso/export?${requete}&format=xlsx`} prefetch={false}>
              <Download className="size-4" />
              Exporter (Excel)
            </ActionPrincipale>
            <BoutonLien href={`/administration/dossier-iso/revue?${requete}`} variante="secondaire">
              <FileText className="size-4" />
              Revue de direction
            </BoutonLien>
          </>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <Carte>
          <form className="flex flex-wrap items-end gap-4 px-5 py-4" method="get">
            <label className="space-y-1 text-sm">
              <span className="block text-xs text-texte-doux">Du</span>
              <Champ type="date" name="du" defaultValue={valeurDate(dossier.du)} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="block text-xs text-texte-doux">Au</span>
              <Champ type="date" name="au" defaultValue={valeurDate(dossier.au)} />
            </label>
            <label className="flex items-center gap-2 text-sm text-texte">
              <input type="checkbox" name="textes" value="1" defaultChecked={dossier.textes} className="size-4" />
              Inclure les textes libres (titres, descriptions, comptes rendus)
            </label>
            <Bouton type="submit" variante="secondaire">
              Afficher
            </Bouton>
          </form>
        </Carte>

        {dossier.sections.map((section) => (
          <Carte key={section.cle} className="overflow-hidden">
            <EnTeteCarte
              titre={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge ton="neutre" petit>
                    {section.exigence}
                  </Badge>
                  {section.titre}
                </span>
              }
              sousTitre={section.reserve ?? `${section.description} — ${section.lignes.length} ligne(s).`}
              action={
                section.reserve ? null : (
                  <Link
                    href={`/administration/dossier-iso/export?${requete}&format=csv&section=${section.cle}`}
                    prefetch={false}
                    className="text-sm text-marque-texte hover:text-marque-texte-fort"
                  >
                    CSV
                  </Link>
                )
              }
            />
            {section.lignes.length > 0 ? (
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    {section.colonnes.map((colonne) => (
                      <Th key={colonne}>{colonne}</Th>
                    ))}
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {section.lignes.slice(0, 8).map((ligne, index) => (
                    <LigneTableau key={index}>
                      {ligne.map((cellule, colonne) => (
                        <Td key={colonne} className="max-w-[18rem] truncate" title={cellule}>
                          {cellule}
                        </Td>
                      ))}
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            ) : null}
            {section.lignes.length > 8 ? (
              <p className="px-5 py-2 text-xs text-texte-faible">Les huit premières lignes ; l&apos;export les contient toutes.</p>
            ) : null}
          </Carte>
        ))}

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Pièces tenues hors du CRM"
            sousTitre="Politique qualité, cartographie des processus, registre des risques, rapports d'audit interne, comptes rendus de revue de direction…"
          />
          {dossier.piecesHorsCrm.length > 0 ? (
            <ul className="divide-y divide-bordure">
              {dossier.piecesHorsCrm.map((piece) => (
                <li key={piece.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Badge ton="neutre" petit>
                    {piece.exigence}
                  </Badge>
                  <span className="font-medium text-texte">{piece.libelle}</span>
                  <span className="min-w-0 flex-1 truncate text-texte-doux" title={piece.emplacement}>
                    {piece.emplacement}
                  </span>
                  <span className="text-xs text-texte-faible">{piece.revisionLe ? `révisée le ${formaterDate(piece.revisionLe)}` : "révision non datée"}</span>
                  <form action={archiverPiece}>
                    <input type="hidden" name="id" value={piece.id} />
                    <BoutonSoumettre variante="fantome" taille="sm" aria-label={`Archiver ${piece.libelle}`}>
                      <Archive className="size-4" />
                    </BoutonSoumettre>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-texte-doux">Aucune pièce listée.</p>
          )}
          <FormulairePiece />
        </Carte>
      </div>
    </>
  );
}
