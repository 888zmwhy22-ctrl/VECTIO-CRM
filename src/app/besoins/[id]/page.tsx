/**
 * Fiche d'un besoin client (refaite au lot I, « Business first ») : un BM la
 * comprend en trois secondes. En haut, un bandeau lisible sans défiler — le
 * statut en clair avec sa phrase, le client et les conditions. Dessous, le
 * suivi des candidats, une ligne chacun. Puis les profils proposés. Plus bas,
 * la description, la PTF, les tâches et les échanges. Rien n'a été retiré :
 * clôture, interlocuteurs, pilotage, notes et journal sont dans la colonne.
 */

import { fichesModifiables } from "@/lib/services/perimetre";
import { peutPlacerEnMission } from "@/lib/services/placement-eclair";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { modifierChampBesoinSurPlace } from "@/app/besoins/actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Building2, UserRound, Plus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BandeauTypeBesoin } from "@/components/besoins/type-de-besoin";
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
import { auteursPossibles, echangesCorrigeables } from "@/lib/services/activites";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerBesoin } from "@/app/besoins/actions";
import { infosEntite, lireEntite } from "@/lib/entite";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireBesoin, lireFicheBesoin } from "@/lib/services/besoins";
import { suggererCandidats } from "@/lib/services/positionnements";
import { lireProfilsDuBesoin } from "@/lib/services/ia";
import { aLaPermission } from "@/lib/services/droits";
import { tarifDuBesoin } from "@/lib/business";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fonctionActive } from "@/lib/interrupteurs";
import { candidatsPourPtc, lirePtfDuBesoin } from "@/lib/services/documents-mission";
import { GenererDocument } from "@/components/documents/generer-document";
import { RedactionDocuments } from "@/app/besoins/[id]/redaction-documents";
import { AppelOffresBesoin } from "@/app/besoins/[id]/appel-offres";
import { enregistrerAppelOffresBesoin } from "@/app/besoins/actions";
import { lireOrigineDeLaFiche } from "@/lib/services/origines-besoin";
import { lireRedactionPourEcran } from "@/lib/services/redaction-documents";
import { CandidatsPositionnes } from "@/app/besoins/[id]/candidats-positionnes";
import { etatActivationClaude } from "@/lib/services/activation-claude";
import { ClotureBesoin } from "@/app/besoins/[id]/cloture-besoin";
import {
  MOTIFS_CLOTURE_BESOIN,
  STATUTS_BESOIN,
  STATUTS_BESOIN_ACTIFS,
  STATUTS_BESOIN_CLOS,
  STATUTS_DOCUMENT,
  PRIORITES,
  SENIORITES,
  TELETRAVAIL,
  RESULTATS_AO,
  libelle,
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
    // Lot 19 : allumé, le décompte complet et les premiers profils ; lot I,
    // avec la recherche de Claude GARDÉE sur le besoin, déjà rangée.
    fonctionActive("CORRESPONDANCE_BESOIN")
      ? lireProfilsDuBesoin(id, contexte)
      : suggererCandidats(id, contexte).then((r) =>
          r.succes ? { ...r, donnees: { total: null, profils: r.donnees, recherche: null } } : r,
        ),
    // Lot 20 : Claude reclasse-t-il les profils ? Activé par le COSMIC FOUNDER.
    etatActivationClaude(),
  ]);
  // Lot I : « Chercher avec Claude » se montre dès que la case « Détection
  // des profils » est cochée ET la clé posée. Sinon, une phrase dit pourquoi,
  // et à qui peut l'allumer, où.
  const pourquoiPasClaude = activation.profils
    ? null
    : !activation.bascules.profils && !activation.clePosee
      ? "la case « Détection des profils » est décochée et la clé de Claude n'est pas posée sur cette installation."
      : !activation.bascules.profils
        ? "la case « Détection des profils » est décochée."
        : "la clé de Claude n'est pas posée sur cette installation.";

  // Inexistant ou hors périmètre : la même réponse dans les deux cas.
  // Confirmer l'existence d'un besoin qu'on n'a pas le droit de voir serait
  // déjà une information sur l'affaire d'un collègue.
  if (!fiche.succes) notFound();
  const besoin = fiche.donnees;

  // Lot « Documents de mission » : la PTC, dès le Shooté, pour qui peut
  // modifier le besoin — le service le revérifie à la génération.
  const ptcPossible =
    !besoin.archiveLe && besoin.statut !== "OUVERT" && STATUTS_BESOIN_ACTIFS.includes(besoin.statut);
  const candidatsPtc = ptcPossible ? await candidatsPourPtc(besoin.id, contexte) : null;
  // Lot 12 : les PTF du besoin se retrouvent ici, pour qui le voit.
  const ptfs = await lirePtfDuBesoin(besoin.id, contexte);
  // 09/12/2026 : les passages libres de la PTF et de l'ordre de mission.
  const redaction = await lireRedactionPourEcran(besoin.id, contexte);

  // 09/12/2026 : d'où vient le besoin, et la suite de son appel d'offres.
  const origine = await lireOrigineDeLaFiche(besoin, contexte);

  const statut = lireReferentiel(STATUTS_BESOIN, besoin.statut);
  const priorite = lireReferentiel(PRIORITES, besoin.priorite);
  const seniorite = lireReferentiel(SENIORITES, besoin.seniorite);
  const teletravail = lireReferentiel(TELETRAVAIL, besoin.teletravail);
  const entiteDuBesoin = infosEntite(lireEntite(besoin.entite));
  const competences = (besoin.competences ?? "")
    .split(/[,;\n]/)
    .map((c) => c.trim())
    .filter(Boolean);
  const tarif = tarifDuBesoin({ tjmMin: besoin.tjmMin, tjmMax: besoin.tjmMax });
  const actif = STATUTS_BESOIN_ACTIFS.includes(besoin.statut);
  // ÉDITION SUR PLACE (10/12/2026) : TJM, démarrage, durée, compétences. Une
  // case ne s'ouvre que si le service l'accepterait — jamais en « voir comme »,
  // ni sur un besoin archivé ou clos. Le statut se calcule : jamais ici.
  const surPlace =
    !besoin.archiveLe &&
    !STATUTS_BESOIN_CLOS.includes(besoin.statut) &&
    (await fichesModifiables(contexte, "BESOIN", [besoin])).has(besoin.id);
  const champSurPlace = (cle: string) => modifierChampBesoinSurPlace.bind(null, besoin.id, cle);
  const debutIso = besoin.dateDebut
    ? `${besoin.dateDebut.getFullYear()}-${String(besoin.dateDebut.getMonth() + 1).padStart(2, "0")}-${String(besoin.dateDebut.getDate()).padStart(2, "0")}`
    : null;
  const claude =
    suggestions.succes && suggestions.donnees.total !== null
      ? {
          disponible: activation.profils,
          pourquoi: pourquoiPasClaude,
          ouAllumer: !activation.profils && aLaPermission(contexte, "ACTIVER_CLAUDE") ? "/administration/ia" : null,
          recherche: suggestions.donnees.recherche,
        }
      : null;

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
            <Badge ton={entiteDuBesoin.ton} petit title="Entité porteuse">
              {entiteDuBesoin.libelle}
            </Badge>
            {besoin.priorite !== "NORMALE" ? (
              <Badge ton={priorite.ton} petit>
                Priorité {priorite.libelle.toLowerCase()}
              </Badge>
            ) : null}
          </span>
        }
        actions={
          // Une fiche archivée est en lecture seule : aucune action d'écriture.
          besoin.archiveLe ? undefined : (
            <>
              <BoutonLien href={`/besoins/${besoin.id}/modifier`}>Modifier</BoutonLien>
              {/* PLACEMENT ÉCLAIR (19/12/2026) : un candidat déjà trouvé ailleurs
                  se place d'un écran — R+, RH+ et D+ en un geste. */}
              {actif && surPlace && peutPlacerEnMission(contexte) ? (
                <BoutonLien href={`/missions/placement?besoin=${besoin.id}`} data-placer-directement="">
                  Placer un candidat directement
                </BoutonLien>
              ) : null}
              {/* BOUTONS QUI SAUTENT AUX YEUX (08/12/2026) : sur un besoin
                  qu'on staffe encore, le geste attendu est d'y positionner
                  quelqu'un — la carte des profils qui correspondent. */}
              {actif && suggestions.succes && suggestions.donnees.total !== null ? (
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
            suppression={<SuppressionDeLaFiche objet="BESOIN" id={besoin.id} redirectionApres="/besoins" />}
          />
        </div>
      ) : null}

      <div className="space-y-6 p-8">
        {/* Le type se lit sur la fiche (24/12/2026) : il ne se convertit pas — une erreur s'archive et se recrée. */}
        <BandeauTypeBesoin type="prestation" />
        {/* --- LE BANDEAU (lot I) : tout ce qu'il faut savoir, sans défiler. --- */}
        <Carte data-bandeau-besoin>
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-bordure px-5 py-4">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2" data-statut-besoin={besoin.statut}>
                <Badge ton={statut.ton}>
                  {statut.libelle}
                </Badge>
                <Link
                  href={`/comptes/${besoin.compte.id}`}
                  className="text-sm font-semibold text-marque-texte transition-colors hover:text-marque-texte-fort"
                >
                  {besoin.compte.nom}
                </Link>
              </p>
              <p className="mt-1.5 text-sm text-texte" data-phrase-statut>
                {statut.aide}
              </p>
              {besoin.motifCloture ? (
                <p className="mt-1 text-sm text-danger">
                  Motif : {lireReferentiel(MOTIFS_CLOTURE_BESOIN, besoin.motifCloture).libelle}
                  {besoin.commentaireCloture ? <span className="text-texte-doux"> — {besoin.commentaireCloture}</span> : null}
                  {besoin.clotureLe ? <span className="text-xs text-texte-faible"> · le {formaterDate(besoin.clotureLe)}</span> : null}
                </p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="text-xs text-texte-doux">TJM</p>
              {surPlace ? (
                <div className="flex items-center justify-end gap-1 text-xl font-bold tabular-nums text-texte" data-tjm-sur-place="">
                  <span className="w-20">
                    <CelluleSurPlace valeur={besoin.tjmMin ? String(besoin.tjmMin) : null} genre="nombre" libelle="TJM minimum" modifiable enregistrer={champSurPlace("tjmMin")} />
                  </span>
                  –
                  <span className="w-20">
                    <CelluleSurPlace valeur={besoin.tjmMax ? String(besoin.tjmMax) : null} genre="nombre" libelle="TJM maximum" modifiable enregistrer={champSurPlace("tjmMax")} />
                  </span>
                  €
                </div>
              ) : (
                <p className="text-xl font-bold tabular-nums text-texte" data-tjm-besoin>
                  {besoin.tjmMin || besoin.tjmMax
                    ? `${besoin.tjmMin ? formaterNombre(besoin.tjmMin) : "?"} – ${besoin.tjmMax ? formaterNombre(besoin.tjmMax) : "?"} €`
                    : "—"}
                </p>
              )}
              <p className="text-xs text-texte-doux">par jour</p>
            </div>
          </div>
          <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <dt className="text-xs text-texte-doux">Démarrage</dt>
              <dd className="font-semibold text-texte">
                {surPlace ? (
                  <CelluleSurPlace
                    valeur={debutIso}
                    genre="date"
                    libelle="Démarrage"
                    modifiable
                    affichage={besoin.dateDebut ? <span>{formaterDate(besoin.dateDebut)}</span> : undefined}
                    enregistrer={champSurPlace("dateDebut")}
                  />
                ) : besoin.dateDebut ? (
                  formaterDate(besoin.dateDebut)
                ) : (
                  <Vide />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-texte-doux">Durée</dt>
              <dd className="font-semibold text-texte">
                {surPlace ? (
                  <CelluleSurPlace
                    valeur={besoin.dureeMois ? String(besoin.dureeMois) : null}
                    genre="nombre"
                    libelle="Durée en mois"
                    modifiable
                    affichage={besoin.dureeMois ? <span>{besoin.dureeMois} mois</span> : undefined}
                    enregistrer={champSurPlace("dureeMois")}
                  />
                ) : besoin.dureeMois ? (
                  `${besoin.dureeMois} mois`
                ) : (
                  <Vide />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-texte-doux">Lieu</dt>
              <dd className="font-semibold text-texte">{besoin.lieu ?? <Vide />}</dd>
            </div>
            <div>
              <dt className="text-xs text-texte-doux">Télétravail</dt>
              <dd className="font-semibold text-texte">{besoin.teletravail ? teletravail.libelle : <Vide />}</dd>
            </div>
            <div>
              <dt className="text-xs text-texte-doux">Séniorité</dt>
              <dd className="font-semibold text-texte">{besoin.seniorite ? seniorite.libelle : <Vide />}</dd>
            </div>
            <div>
              <dt className="text-xs text-texte-doux">Pilote</dt>
              <dd className="font-semibold text-texte">
                {besoin.proprietaire ? nomComplet(besoin.proprietaire.prenom, besoin.proprietaire.nom) : <Vide />}
              </dd>
            </div>
            <div className="sm:col-span-3 lg:col-span-6">
              <dt className="text-xs text-texte-doux">Compétences</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {surPlace ? (
                  <CelluleSurPlace
                    valeur={besoin.competences}
                    libelle="Compétences (séparées par des virgules)"
                    modifiable
                    affichage={
                      competences.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5">
                          {competences.map((c) => (
                            <Badge key={c} ton="neutre" petit>
                              {c}
                            </Badge>
                          ))}
                        </span>
                      ) : undefined
                    }
                    enregistrer={champSurPlace("competences")}
                  />
                ) : competences.length > 0 ? (
                  competences.map((c) => (
                    <Badge key={c} ton="neutre" petit>
                      {c}
                    </Badge>
                  ))
                ) : (
                  <Vide />
                )}
              </dd>
            </div>
          </dl>
        </Carte>

        {/* --- Juste dessous : le suivi des candidats, puis les profils. --- */}
        <CandidatsPositionnes
          besoinId={besoin.id}
          positionnements={besoin.positionnements}
          suggestions={suggestions.succes ? suggestions.donnees.profils : []}
          totalCorrespondances={suggestions.succes ? suggestions.donnees.total : null}
          claude={claude}
          tarifDuBesoin={tarif}
          // On ne staffe ni un besoin archivé, ni un besoin terminé.
          lectureSeule={besoin.archiveLe !== null || !actif}
        />

        <div className="grid gap-6 lg:grid-cols-3">
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-6 lg:col-span-2">
            {besoin.description ? (
              <Carte>
                <EnTeteCarte titre="Description" />
                <div className="p-5">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">{besoin.description}</p>
                </div>
              </Carte>
            ) : null}

            <JournalActivite
              activites={besoin.activites}
            modifiables={await echangesCorrigeables(contexte, besoin.activites)}
            auteursPossibles={await auteursPossibles(contexte)}
              rattachements={{ besoinId: besoin.id, compteId: besoin.compte.id }}
              utilisateurs={utilisateurs}
              nombreArchives={besoin._count.activites}
              lectureSeule={besoin.archiveLe !== null}
            />

            {besoin.notes ? (
              <Carte>
                <EnTeteCarte titre="Notes" />
                <div className="p-5">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">{besoin.notes}</p>
                </div>
              </Carte>
            ) : null}

            {/* --- Journal des modifications --- */}
            {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
          </div>

          {/* ---------------------------------------------------------------- */}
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

            {redaction?.succes && (redaction.donnees.redaction || redaction.donnees.peutModifier) ? (
              <Carte data-redaction-besoin>
                <EnTeteCarte
                  titre="Passages de la PTF et de l'ordre de mission"
                  sousTitre="Contexte, objectifs, méthodologie et objet de la mission : en langage de prestation, jamais de mise à disposition."
                />
                <RedactionDocuments
                  besoinId={besoin.id}
                  redaction={redaction.donnees.redaction}
                  telQueRedige={redaction.donnees.redaction?.telQueRedige ?? false}
                  claudeDisponible={redaction.donnees.claudeDisponible}
                  peutModifier={redaction.donnees.peutModifier}
                />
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

            {/* --- Pipeline (lot 10a) : le statut se calcule ; seule la
                clôture se décide, avec son motif. --- */}
            <Carte>
              <EnTeteCarte
                titre="Pipeline"
                sousTitre="Ouvert → CV envoyé au client → RT → R+ → D+ : l'étape suit les CV envoyés, les RT et les missions. Seuls « Perdu » et « Abandonné » se décident."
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

            {/* --- Origine et appel d'offres (09/12/2026, indicateurs qualité) --- */}
            <Carte data-origine-besoin>
              <EnTeteCarte titre="Origine" sousTitre={origine.appelOffres ? "Appel d'offres" : undefined} />
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Origine">
                  {origine.nonRenseignee ? <span className="text-texte-doux">Non renseigné</span> : origine.origine}
                </LigneInfo>
                {origine.plateforme ? <LigneInfo libelle="Plateforme">{origine.plateforme}</LigneInfo> : null}
                <LigneInfo libelle="Appel d'offres">{origine.appelOffres ? "Oui" : "Non"}</LigneInfo>
                {origine.appelOffres && !origine.peutModifier ? (
                  <LigneInfo libelle="Suite">
                    {origine.aoReponse === "OUI"
                      ? `Répondu${origine.aoReponseLe ? ` le ${formaterDate(origine.aoReponseLe)}` : ""}${origine.aoResultat ? ` · ${libelle(RESULTATS_AO, origine.aoResultat)}` : ""}`
                      : origine.aoReponse === "NON"
                        ? "Pas répondu"
                        : <Vide />}
                  </LigneInfo>
                ) : null}
              </div>
              {origine.appelOffres && origine.peutModifier ? (
                <AppelOffresBesoin
                  action={enregistrerAppelOffresBesoin.bind(null, besoin.id)}
                  aoReponse={origine.aoReponse}
                  aoReponseLe={origine.aoReponseLe}
                  aoResultat={origine.aoResultat}
                />
              ) : null}
            </Carte>
          </div>
        </div>
      </div>
    </>
  );
}
