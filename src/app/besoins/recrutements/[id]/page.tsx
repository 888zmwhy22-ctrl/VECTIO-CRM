/**
 * Un recrutement chez un client (23/12/2026) : ce qui a été convenu, où il en
 * est, et ses gestes — l'étape, la victoire (salaire et fees), l'abandon,
 * l'archivage. Lu comme sa liste : la pyramide du porteur et sa société.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BandeauTypeBesoin } from "@/components/besoins/type-de-besoin";
import { Carte, EnTeteCarte, LigneInfo, Vide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireRecrutementClient } from "@/lib/services/recrutements-clients";
import { pourcentageLisible } from "@/lib/recrutements-clients";
import { ETAPES_RECRUTEMENT_CLIENT, STATUTS_RECRUTEMENT_CLIENT, lireReferentiel } from "@/lib/referentiels";
import { euros } from "@/lib/baremes";
import { cleJour } from "@/lib/periodes";
import { formaterDate, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { changerEtapeRecrutement } from "@/app/besoins/recrutements/actions";
import { AbandonEtArchivage, ConclusionRecrutement } from "@/app/besoins/recrutements/[id]/gestes-recrutement";

export const metadata: Metadata = { title: "Recrutement chez un client" };
export const dynamic = "force-dynamic";

export default async function PageRecrutementClient({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexte = await contexteLecture();
  const [lu, journal] = await Promise.all([lireRecrutementClient(id, contexte), lireJournalReserve("RECRUTEMENT_CLIENT", id, contexte)]);
  if (!lu.succes) notFound();
  const recrutement = lu.donnees;
  const statut = lireReferentiel(STATUTS_RECRUTEMENT_CLIENT, recrutement.statut);
  const enCours = recrutement.statut === "EN_COURS";
  const modifiable = !contexte.observateur && recrutement.archiveLe === null;
  const fourchette =
    recrutement.fourchetteMinCentimes || recrutement.fourchetteMaxCentimes
      ? `${recrutement.fourchetteMinCentimes ? euros(recrutement.fourchetteMinCentimes) : "?"} – ${recrutement.fourchetteMaxCentimes ? euros(recrutement.fourchetteMaxCentimes) : "?"}`
      : null;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins & RT", href: "/besoins" }, { libelle: "Recrutement", href: "/besoins?onglet=recrutement" }, { libelle: recrutement.poste }]}
        titre={recrutement.poste}
        sousTitre={
          <span className="flex flex-wrap items-center gap-2">
            <Badge ton={statut.ton} petit>{statut.libelle}</Badge>
            <span className="text-texte-doux">Recrutement chez {recrutement.compte.nom} — hors pipeline, hors statistiques</span>
          </span>
        }
        actions={
          modifiable && enCours ? (
            <SelecteurRapide
              valeurInitiale={recrutement.etape}
              options={ETAPES_RECRUTEMENT_CLIENT}
              libelle="Étape du recrutement"
              enregistrer={changerEtapeRecrutement.bind(null, recrutement.id)}
            />
          ) : undefined
        }
      />
      <div className="px-8 pt-8">
        {/* Le type se lit sur la fiche (24/12/2026) : il ne se convertit pas — une erreur s'archive et se recrée. */}
        <BandeauTypeBesoin type="recrutement" />
      </div>
      <div className="grid gap-6 p-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Carte data-fiche-recrutement="">
            <EnTeteCarte titre="Le recrutement" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Client">
                <Link href={`/comptes/${recrutement.compte.id}`} className="text-marque-texte hover:underline">{recrutement.compte.nom}</Link>
              </LigneInfo>
              <LigneInfo libelle="Qui recrute">
                {recrutement.contact ? (
                  <Link href={`/contacts/${recrutement.contact.id}`} className="text-marque-texte hover:underline">{nomComplet(recrutement.contact.prenom, recrutement.contact.nom)}</Link>
                ) : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Candidat présenté">
                {recrutement.candidat ? (
                  <Link href={`/candidats/${recrutement.candidat.id}`} className="text-marque-texte hover:underline">{nomComplet(recrutement.candidat.prenom, recrutement.candidat.nom)}</Link>
                ) : recrutement.candidatMasque ? <span className="text-texte-doux">Un candidat suivi ailleurs</span> : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Étape">{lireReferentiel(ETAPES_RECRUTEMENT_CLIENT, recrutement.etape).libelle}</LigneInfo>
              <LigneInfo libelle="Fourchette (brut annuel)">{fourchette ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Porteur">{recrutement.proprietaire ? nomComplet(recrutement.proprietaire.prenom, recrutement.proprietaire.nom) : <Vide />}</LigneInfo>
              {recrutement.statut === "RECRUTE" ? (
                <>
                  <LigneInfo libelle="Recruté le">{formaterDate(recrutement.recruteLe)}</LigneInfo>
                  <LigneInfo libelle="Salaire d'embauche">{recrutement.salaireRecruteCentimes ? euros(recrutement.salaireRecruteCentimes) : <Vide />}</LigneInfo>
                  <LigneInfo libelle="Fees">{pourcentageLisible(recrutement.pourcentageFeesCentiemes)}</LigneInfo>
                  <LigneInfo libelle="CA recrutement">
                    <span data-fee-recrutement={recrutement.feeCentimes ?? ""}>{recrutement.feeCentimes !== null ? euros(recrutement.feeCentimes) : <Vide />}</span>
                  </LigneInfo>
                </>
              ) : null}
              {recrutement.statut === "ABANDONNE" ? <LigneInfo libelle="Motif d'abandon">{recrutement.motifAbandon ?? <Vide />}</LigneInfo> : null}
              {recrutement.notes ? <LigneInfo libelle="Notes"><span className="whitespace-pre-wrap text-right">{recrutement.notes}</span></LigneInfo> : null}
            </div>
          </Carte>
          {modifiable && enCours ? (
            <Carte>
              <EnTeteCarte titre="Recruté chez le client ?" sousTitre="Le candidat passe « Recruté chez le client » ; aucune mission n'est créée." />
              <div className="px-5 py-4">
                <ConclusionRecrutement id={recrutement.id} aujourdhui={cleJour(new Date())} />
              </div>
            </Carte>
          ) : null}
          {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
        </div>
        <div className="space-y-6">
          {!contexte.observateur ? (
            <Carte>
              <EnTeteCarte titre="Autres gestes" />
              <div className="px-5 py-4">
                <AbandonEtArchivage id={recrutement.id} enCours={enCours} archive={recrutement.archiveLe !== null} />
              </div>
            </Carte>
          ) : null}
        </div>
      </div>
    </>
  );
}
