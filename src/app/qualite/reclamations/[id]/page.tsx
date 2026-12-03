/**
 * =============================================================================
 *  La fiche d'une réclamation (lot « Qualité ISO 9001 », exigence 10.2)
 * =============================================================================
 *  Dans l'ordre de la norme : ce qui s'est passé, la cause, les actions et la
 *  vérification de leur efficacité, la clôture. L'historique en bas est le
 *  journal : c'est lui que l'auditeur lira.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import type { ReactNode } from "react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { JournalModifications } from "@/components/journal/journal-modifications";
import {
  ETAPES_RECLAMATION,
  GRAVITES_RECLAMATION,
  ORIGINES_RECLAMATION,
  TYPES_RECLAMATION,
  lireReferentiel,
} from "@/lib/referentiels";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireJournalDesActions, listerPersonnesQualite, lireReclamation } from "@/lib/services/reclamations";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate, formaterDateHeure } from "@/lib/utils";
import { PanneauxReclamation } from "@/app/qualite/reclamations/[id]/panneaux";

export const metadata: Metadata = { title: "Réclamation" };
export const dynamic = "force-dynamic";

export default async function PageReclamation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexte = await contexteLecture();
  const resultat = await lireReclamation(id, contexte);
  if (!resultat.succes) notFound();
  const fiche = resultat.donnees;
  const [personnes, journal, journalActions] = await Promise.all([
    listerPersonnesQualite(contexte),
    lireJournalReserve("RECLAMATION", id, contexte),
    lireJournalDesActions(id, contexte),
  ]);
  const etape = lireReferentiel(ETAPES_RECLAMATION, fiche.etape);
  const gravite = lireReferentiel(GRAVITES_RECLAMATION, fiche.gravite);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Qualité" }, { libelle: "Réclamations", href: "/qualite/reclamations" }, { libelle: fiche.numero }]}
        titre={`${fiche.numero} · ${fiche.titre}`}
        sousTitre={
          <span className="flex flex-wrap items-center gap-2">
            <Badge ton={etape.ton}>{etape.libelle}</Badge>
            <Badge ton={gravite.ton}>{gravite.libelle}</Badge>
            {fiche.archivee ? <Badge ton="neutre">Archivée</Badge> : null}
          </span>
        }
      />
      <div className="grid gap-6 p-4 sm:p-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Carte>
            <EnTeteCarte titre="Ce qui s'est passé" sousTitre={`Constaté le ${formaterDate(fiche.constateeLe)}`} />
            <p className="px-5 py-4 text-sm break-words whitespace-pre-wrap text-texte">{fiche.description}</p>
          </Carte>

          <PanneauxReclamation
            fiche={fiche}
            personnes={personnes.succes ? personnes.donnees : []}
          />
        </div>

        <div className="space-y-6">
          <Carte>
            <EnTeteCarte titre="Qualification" />
            <dl className="space-y-3 px-5 py-4">
              <Info libelle="Type">{lireReferentiel(TYPES_RECLAMATION, fiche.type).libelle}</Info>
              <Info libelle="Origine">{lireReferentiel(ORIGINES_RECLAMATION, fiche.origine).libelle}</Info>
              <Info libelle="Rattachée à">
                {fiche.rattachement?.href ? (
                  <Link href={fiche.rattachement.href} className="text-marque-texte hover:text-marque-texte-fort">
                    {fiche.rattachement.libelle}
                  </Link>
                ) : fiche.rattachement ? (
                  <span className="text-texte-doux">{fiche.rattachement.libelle}</span>
                ) : (
                  "Aucune fiche"
                )}
              </Info>
              <Info libelle="Pilote">{fiche.pilote ?? "—"}</Info>
              <Info libelle="Déclarée par">
                {fiche.declareePar ?? "—"} · {formaterDateHeure(fiche.creeLe)}
              </Info>
              {fiche.clotureLe ? (
                <Info libelle="Close">
                  {formaterDateHeure(fiche.clotureLe)}
                  {fiche.cloturePar ? ` · ${fiche.cloturePar}` : ""}
                </Info>
              ) : null}
            </dl>
          </Carte>
          {journal ? <JournalModifications titre="Journal de la réclamation" evenements={journal.evenements} total={journal.total} /> : null}
          {journalActions ? <JournalModifications titre="Journal des actions" evenements={journalActions.evenements} total={journalActions.total} /> : null}
        </div>
      </div>
    </>
  );
}

/** Une ligne de la colonne étroite : le libellé AU-DESSUS de la valeur, qui garde toute la largeur. */
function Info({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-texte-doux">{libelle}</dt>
      <dd className="text-sm break-words text-texte">{children}</dd>
    </div>
  );
}
