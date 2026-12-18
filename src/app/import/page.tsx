/**
 * Écran d'import : l'assistant en haut, l'historique en dessous.
 *
 * L'historique n'est pas décoratif : il répond à « d'où vient ce contact ? »,
 * une question que le RGPD impose de pouvoir traiter.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { FileSpreadsheet } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { AssistantImport } from "@/app/import/assistant-import";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { societesPorteusesDe } from "@/lib/services/societes";
import { OBJETS_IMPORT, STATUTS_IMPORT, lireObjetImport, lireReferentiel } from "@/lib/referentiels";
import { formaterDateHeure, formaterNombre, nomComplet } from "@/lib/utils";

export const metadata: Metadata = { title: "Import" };
export const dynamic = "force-dynamic";

export default async function PageImport({
  searchParams,
}: {
  searchParams: Promise<{ objet?: string }>;
}) {
  // L'objet se choisit par l'adresse : « Importer » depuis la liste des
  // candidats arrive directement sur le bon assistant.
  const { objet: objetDemande } = await searchParams;
  const objet = lireObjetImport(objetDemande);

  const contexte = await contexteLecture();
  const [utilisateurs, listesBrutes, historique, societes] = await Promise.all([
    listerOptionsUtilisateurs(),
    db.liste.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true } }),
    db.importBatch.findMany({
      where: { statut: { not: "EN_COURS" } },
      orderBy: { creeLe: "desc" },
      take: 15,
      include: { realisePar: { select: { prenom: true, nom: true } } },
    }),
    // Les sociétés où l'on peut faire naître une fiche : jamais le Groupe.
    societesPorteusesDe(contexte),
  ]);
  const optionsSocietes = societes.map((societe) => ({ id: societe.code, libelle: societe.nom }));
  // Pré-choisie seulement quand il n'y en a qu'une. Sinon on DEMANDE : la
  // reprendre du logo actif, c'était décider à la place de qui importe.
  const societeParDefaut = societes.length === 1 ? societes[0].code : "";

  const listes = listesBrutes.map((liste) => ({ id: liste.id, libelle: liste.nom }));

  return (
    <>
      <EnTetePage
        titre="Import de fichiers"
        sousTitre="Versez vos exports de prospection, votre fichier de suivi des candidats ou les signaux de votre outil de veille."
        actions={
          // 18/12/2026 : un paquet de CV (PDF, Word), à part de l'import Excel.
          <BoutonLien href="/import/cv">Importer des CV</BoutonLien>
        }
      />

      <div className="max-w-5xl space-y-6 p-8">
        {/* La clé force un assistant neuf quand on change d'objet. */}
        <AssistantImport
          key={objet}
          objet={objet}
          utilisateurs={utilisateurs}
          listes={listes}
          societes={optionsSocietes}
          societeParDefaut={societeParDefaut}
        />

        <Carte>
          <EnTeteCarte
            titre="Historique des imports"
            sousTitre="Conservé pour retracer l'origine de chaque donnée personnelle"
          />
          {historique.length === 0 ? (
            <EtatVide
              icone={<FileSpreadsheet className="size-5" />}
              titre="Aucun import réalisé"
              description="Déposez votre premier fichier dans l'assistant ci-dessus : son bilan détaillé apparaîtra ici."
              rienAFaire
            />
          ) : (
            <ul className="divide-y divide-bordure">
              {historique.map((batch) => {
                const statut = lireReferentiel(STATUTS_IMPORT, batch.statut);
                const objetLot = lireReferentiel(OBJETS_IMPORT, batch.objet);
                return (
                  <li key={batch.id}>
                    <Link
                      href={`/import/${batch.id}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-survol"
                    >
                      <FileSpreadsheet className="size-4 shrink-0 text-texte-faible" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-texte">
                          {batch.nomFichier}
                        </p>
                        <p className="text-xs text-texte-doux">
                          {formaterDateHeure(batch.creeLe)}
                          {batch.realisePar
                            ? ` · ${nomComplet(batch.realisePar.prenom, batch.realisePar.nom)}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-4 text-xs tabular-nums">
                        <Badge ton={objetLot.ton} petit>
                          {objetLot.libelle}
                        </Badge>
                        <span className="text-succes">
                          +{formaterNombre(batch.fichesCreees)} créés
                        </span>
                        <span className="hidden text-marque-texte sm:inline">
                          {formaterNombre(batch.fichesCompletees)} complétés
                        </span>
                        {batch.lignesIgnorees > 0 ? (
                          <span className="text-attention">
                            {formaterNombre(batch.lignesIgnorees)} ignorées
                          </span>
                        ) : null}
                      </div>
                      <Badge ton={statut.ton} petit>
                        {statut.libelle}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>
      </div>
    </>
  );
}
