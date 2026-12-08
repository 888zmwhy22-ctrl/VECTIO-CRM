/**
 * Fiche d'un besoin client : conditions, suivi des échanges et tâches.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Building2, UserRound, Plus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import {
  Carte,
  EnTeteCarte,
  Avatar,
  BoutonLien,
  ActionPrincipale,
  LigneInfo,
  Vide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { JournalActivite } from "@/components/activite/journal-activite";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerBesoin } from "@/app/besoins/actions";
import { infosEntite, lireEntite } from "@/lib/entite";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireBesoin, lireFicheBesoin } from "@/lib/services/besoins";
import { lireCorrespondances, suggererCandidats } from "@/lib/services/positionnements";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fonctionActive } from "@/lib/interrupteurs";
import { candidatsPourPtc, lirePtfDuBesoin } from "@/lib/services/documents-mission";
import { GenererDocument } from "@/components/documents/generer-document";
import { CandidatsPositionnes } from "@/app/besoins/[id]/candidats-positionnes";
import { etatActivationClaude } from "@/lib/services/activation-claude";
import { ClotureBesoin } from "@/app/besoins/[id]/cloture-besoin";
import {
  MOTIFS_CLOTURE_BESOIN,
  STATUTS_BESOIN,
  STATUTS_BESOIN_ACTIFS,
  STATUTS_DOCUMENT,
  PRIORITES,
  SENIORITES,
  TELETRAVAIL,
  lireReferentiel,
} from "@/lib/referentiels";
import {
  formaterDate,
  formaterDateHeure,
  formaterNombre,
  initiales,
  nomComplet,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // Le titre passe par le service : hors périmètre, même le titre d'un besoin
  // en dit trop sur l'affaire d'une autre équipe.
  const resultat = await lireBesoin(id, await contexteLecture());
  return { title: resultat.succes ? resultat.donnees.titre : "Besoin introuvable" };
}

export default async function FicheBesoin({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archives?: string }>;
}) {
  const { id } = await params;

  // Échanges et tâches archivés : masqués, sauf demande explicite (?archives=tous).
  const afficherArchives = (await searchParams).archives === "tous";
  const contexte = await contexteLecture();

  // La fiche vient du service, qui refuse un besoin hors périmètre (règle 17).
  const [fiche, utilisateurs, journal, suggestions, activation] = await Promise.all([
    lireFicheBesoin(id, { archives: afficherArchives }, contexte),
    listerOptionsUtilisateurs(),
    lireJournalReserve("BESOIN", id, contexte),
    // Lot 19 : allumé, le décompte complet et les vingt premiers profils.
    fonctionActive("CORRESPONDANCE_BESOIN")
      ? lireCorrespondances(id, contexte)
      : suggererCandidats(id, contexte).then((r) => (r.succes ? { ...r, donnees: { total: null, profils: r.donnees } } : r)),
    // Lot 20 : Claude reclasse-t-il les profils ? Activé par le COSMIC FOUNDER.
    etatActivationClaude(),
  ]);
  const claudeProfils = activation.profils;

  // Inexistant ou hors périmètre : la même réponse dans les deux cas.
  // Confirmer l'existence d'un besoin qu'on n'a pas le droit de voir serait
  // déjà une information sur l'affaire d'un collègue.
  if (!fiche.succes) notFound();
  const besoin = fiche.donnees;

  // Lot « Documents de mission » : la PTC, dès le Shooté, pour qui peut
  // modifier le besoin — le service le revérifie à la génération.
  const ptcPossible =
    fonctionActive("DOCUMENTS_MISSION") && !besoin.archiveLe && besoin.statut !== "OUVERT" && STATUTS_BESOIN_ACTIFS.includes(besoin.statut);
  const candidatsPtc = ptcPossible ? await candidatsPourPtc(besoin.id, contexte) : null;
  // Lot 12 : les PTF du besoin se retrouvent ici, pour qui le voit.
  const ptfs = fonctionActive("DOCUMENTS_MISSION") ? await lirePtfDuBesoin(besoin.id, contexte) : [];

  const statut = lireReferentiel(STATUTS_BESOIN, besoin.statut);
  const priorite = lireReferentiel(PRIORITES, besoin.priorite);
  const seniorite = lireReferentiel(SENIORITES, besoin.seniorite);
  const teletravail = lireReferentiel(TELETRAVAIL, besoin.teletravail);
  const entiteDuBesoin = infosEntite(lireEntite(besoin.entite));

  const tachesOuvertes = besoin.taches.filter(
    (t) => t.statut === "A_FAIRE" && t.archiveLe === null,
  );

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins", href: "/besoins" }, { libelle: besoin.titre }]}
        titre={besoin.titre}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={statut.ton} petit title={statut.aide}>
              {statut.libelle}
            </Badge>
            <Badge ton={entiteDuBesoin.ton} petit title="Entité porteuse">
              {entiteDuBesoin.libelle}
            </Badge>
            {besoin.priorite !== "NORMALE" ? (
              <Badge ton={priorite.ton} petit>
                Priorité {priorite.libelle.toLowerCase()}
              </Badge>
            ) : null}
            <Link
              href={`/comptes/${besoin.compte.id}`}
              className="text-marque-texte transition-colors hover:text-marque-texte-fort"
            >
              {besoin.compte.nom}
            </Link>
          </span>
        }
        actions={
          // Une fiche archivée est en lecture seule : aucune action d'écriture.
          besoin.archiveLe ? undefined : (
            <>
              <BoutonLien href={`/besoins/${besoin.id}/modifier`}>Modifier</BoutonLien>
              {/* BOUTONS QUI SAUTENT AUX YEUX (08/12/2026) : sur un besoin
                  qu'on staffe encore, le geste attendu est d'y positionner
                  quelqu'un — la carte des profils qui correspondent. */}
              {STATUTS_BESOIN_ACTIFS.includes(besoin.statut) && suggestions.succes && suggestions.donnees.total !== null ? (
                <ActionPrincipale href="#profils">Positionner un candidat</ActionPrincipale>
              ) : null}
            </>
          )
        }
      />

      {besoin.archiveLe ? (
        <div className="px-8 pt-8">
          <BandeauArchive
            archiveLe={besoin.archiveLe}
            archivePar={besoin.archivePar}
            restaurer={restaurerBesoin.bind(null, besoin.id)}
          />
        </div>
      ) : null}

      <div className="grid gap-6 p-8 lg:grid-cols-3">
        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6 lg:col-span-2">
          {besoin.description ? (
            <Carte>
              <EnTeteCarte titre="Description" />
              <div className="p-5">
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {besoin.description}
                </p>
              </div>
            </Carte>
          ) : null}

          <CandidatsPositionnes
            besoinId={besoin.id}
            positionnements={besoin.positionnements}
            suggestions={suggestions.succes ? suggestions.donnees.profils : []}
            totalCorrespondances={suggestions.succes ? suggestions.donnees.total : null}
            claude={claudeProfils ? { configure: true } : null}
            // On ne staffe ni un besoin archivé, ni un besoin terminé.
            lectureSeule={besoin.archiveLe !== null || !STATUTS_BESOIN_ACTIFS.includes(besoin.statut)}
          />

          <JournalActivite
            activites={besoin.activites}
            rattachements={{ besoinId: besoin.id, compteId: besoin.compte.id }}
            utilisateurs={utilisateurs}
            nombreArchives={besoin._count.activites}
            lectureSeule={besoin.archiveLe !== null}
          />

          {besoin.notes ? (
            <Carte>
              <EnTeteCarte titre="Notes" />
              <div className="p-5">
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {besoin.notes}
                </p>
              </div>
            </Carte>
          ) : null}

          {/* --- Journal des modifications --- */}
          {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
        </div>

        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6">
          {(candidatsPtc?.succes && candidatsPtc.donnees.length > 0) || ptfs.length > 0 ? (
            <Carte data-ptf-besoin>
              <EnTeteCarte titre="PTF" sousTitre="Proposition technique et financière : générée depuis le modèle de la société, rangée sous le besoin." />
              {ptfs.length > 0 ? (
                <ul className="divide-y divide-bordure border-b border-bordure">
                  {ptfs.map((ptf) => (
                    <li key={ptf.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-sm">
                      <a href={`/documents/${ptf.id}`} className="font-semibold text-marque-texte hover:underline">
                        {ptf.nomFichier}
                      </a>
                      {ptf.statut ? (
                        <Badge ton={lireReferentiel(STATUTS_DOCUMENT, ptf.statut).ton} petit>
                          {lireReferentiel(STATUTS_DOCUMENT, ptf.statut).libelle}
                        </Badge>
                      ) : null}
                      <span className="text-xs text-texte-doux">{ptf.genere ? "générée" : "déposée"} le {formaterDate(ptf.creeLe)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {candidatsPtc?.succes && candidatsPtc.donnees.length > 0 ? (
                <div className="p-5">
                  <GenererDocument type="PTC" ficheId={besoin.id} libelle="La PTF" candidats={candidatsPtc.donnees} />
                </div>
              ) : null}
            </Carte>
          ) : null}

          {/* --- Tâches --- */}
          <Carte>
            <EnTeteCarte
              titre="À faire"
              sousTitre={
                tachesOuvertes.length > 0
                  ? `${tachesOuvertes.length} tâche${tachesOuvertes.length > 1 ? "s" : ""} en cours`
                  : undefined
              }
              action={<LienArchives nombre={besoin._count.taches} />}
            />
            <ListeTaches
              taches={besoin.taches}
              masquerRattachement
              messageVide="Aucune tâche sur ce besoin"
            />
          </Carte>

          {/* --- Conditions --- */}
          <Carte>
            <EnTeteCarte titre="Conditions" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="TJM">
                {besoin.tjmMin || besoin.tjmMax ? (
                  <span className="font-semibold tabular-nums">
                    {besoin.tjmMin ? formaterNombre(besoin.tjmMin) : "?"} –{" "}
                    {besoin.tjmMax ? formaterNombre(besoin.tjmMax) : "?"} € / jour
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Séniorité">
                {besoin.seniorite ? (
                  <Badge ton={seniorite.ton} petit>{seniorite.libelle}</Badge>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Compétences">
                {besoin.competences ?? <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Démarrage">
                {besoin.dateDebut ? formaterDate(besoin.dateDebut) : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Durée">
                {besoin.dureeMois ? `${besoin.dureeMois} mois` : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Lieu">{besoin.lieu ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Télétravail">
                {besoin.teletravail ? (
                  <Badge ton={teletravail.ton} petit>{teletravail.libelle}</Badge>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
            </div>
          </Carte>

          {/* --- Pipeline (lot 10a) : le statut se calcule ; seule la
              clôture se décide, avec son motif. --- */}
          <Carte>
            <EnTeteCarte
              titre="Pipeline"
              sousTitre="Ouvert → Shooté → RT → R+ → D+ : l'étape suit les CV envoyés, les RT et les missions."
            />
            <div className="space-y-3 px-5 py-4">
              {besoin.motifCloture ? (
                <p className="text-sm text-danger">
                  {statut.libelle} : {lireReferentiel(MOTIFS_CLOTURE_BESOIN, besoin.motifCloture).libelle}
                  {besoin.commentaireCloture ? (
                    <span className="text-texte-doux"> — {besoin.commentaireCloture}</span>
                  ) : null}
                  {besoin.clotureLe ? (
                    <span className="text-xs text-texte-faible"> · le {formaterDate(besoin.clotureLe)}</span>
                  ) : null}
                </p>
              ) : null}
              {besoin.archiveLe ? null : <ClotureBesoin besoinId={besoin.id} statut={besoin.statut} />}
            </div>
          </Carte>

          {/* --- Interlocuteurs --- */}
          <Carte>
            <EnTeteCarte
              titre="Interlocuteurs"
              action={
                <Link
                  href={`/contacts/nouveau?compte=${besoin.compte.id}`}
                  className="flex items-center gap-1 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
                >
                  <Plus className="size-3" />
                  Ajouter
                </Link>
              }
            />
            <div className="space-y-2 p-5">
              <Link
                href={`/comptes/${besoin.compte.id}`}
                className="group flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
              >
                <Building2 className="size-4 shrink-0 text-texte-doux" />
                <div className="min-w-0">
                  <p className="truncate text-sm text-texte transition-colors group-hover:text-marque-texte">
                    {besoin.compte.nom}
                  </p>
                  <p className="truncate text-xs text-texte-doux">
                    {besoin.compte.secteur ?? "Secteur non renseigné"}
                  </p>
                </div>
              </Link>

              {besoin.contact ? (
                <Link
                  href={`/contacts/${besoin.contact.id}`}
                  className="group flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
                >
                  <Avatar
                    texte={initiales(besoin.contact.prenom, besoin.contact.nom)}
                    taille="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-texte transition-colors group-hover:text-marque-texte">
                      {nomComplet(besoin.contact.prenom, besoin.contact.nom)}
                    </p>
                    <p className="truncate text-xs text-texte-doux">
                      Demandeur · {besoin.contact.intitulePoste ?? "Poste non renseigné"}
                    </p>
                  </div>
                </Link>
              ) : (
                <p className="flex items-center gap-2 px-1 text-xs text-texte-faible">
                  <UserRound className="size-3.5" />
                  Aucun demandeur identifié.
                </p>
              )}
            </div>
          </Carte>

          {/* --- Pilotage --- */}
          <Carte>
            <EnTeteCarte titre="Pilotage" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Pilote">
                {besoin.proprietaire
                  ? nomComplet(besoin.proprietaire.prenom, besoin.proprietaire.nom)
                  : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Créé le">{formaterDateHeure(besoin.creeLe)}</LigneInfo>
              <LigneInfo libelle="Modifié le">
                {formaterDateHeure(besoin.modifieLe)}
              </LigneInfo>
            </div>
          </Carte>
        </div>
      </div>
    </>
  );
}
