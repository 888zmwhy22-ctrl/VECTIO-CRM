/**
 * Fiche d'un candidat : processus de recrutement et ce qu'il manque pour
 * avancer, entretiens, documents, RT, échanges et relances, conservation
 * RGPD, et journal des modifications.
 */

import { adresseDuChoix } from "@/lib/choix-type-besoin";
import { fichesModifiables } from "@/lib/services/perimetre";
import { peutPlacerEnMission } from "@/lib/services/placement-eclair";
import { listerBesoinsOuPresenter } from "@/lib/services/positionnements";
import { avancementPresentation } from "@/lib/presentation-candidat";
import { PresenterAUnClient } from "./presenter-a-un-client";
import { libelleDisponibilite } from "@/lib/disponibilite";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { ChampSurPlace } from "@/components/ui/champ-sur-place";
import { listerSocietes } from "@/lib/services/societes";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ApercuMoulinette } from "@/components/moulinette/apercu-moulinette";
import { Mail, Phone, ShieldOff, UserX } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, EnTeteCarte, BoutonLien, LigneInfo, Vide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { JournalActivite } from "@/components/activite/journal-activite";
import { auteursPossibles, echangesCorrigeables } from "@/lib/services/activites";
import { ListeTaches } from "@/components/activite/liste-taches";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";
import { LienArchives } from "@/components/archivage/lien-archives";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { changerStatutCandidat, changerStatutPersonne, ecarterEtRepondre, modifierChampCandidatSurPlace, ouvrirMailNoGo, restaurerCandidat } from "@/app/candidats/actions";
import { lireMentionsRecrutement } from "@/lib/services/recrutements-clients";
import { lireMailNoGoDuCandidat } from "@/lib/services/mails-no-go";
import { BoutonEcarterEtRepondre, CarteMailNoGo } from "@/components/recrutement/mail-no-go";
import { ProcessusCandidat } from "@/app/candidats/[id]/processus-candidat";
import { BoutonDossierCompetences } from "@/components/dossier/bouton-dossier-competences";
import { RepriseEnCours } from "@/components/manques/reprise-en-cours";
import { EntretiensCandidat } from "@/app/candidats/[id]/entretiens-candidat";
import { DocumentsCandidat } from "@/app/candidats/[id]/documents-candidat";
import { AjoutExperience, ExperiencesCandidat } from "@/app/candidats/[id]/experiences-candidat";
import { listerExperiences } from "@/lib/services/experiences";
import { listerReferencesDuCandidat } from "@/lib/services/references-candidat";
import { CarteReferences } from "@/components/recrutement/references-candidat";
import { listerDiplomesDuCandidat } from "@/lib/services/diplomes-candidat";
import { CarteDiplomes } from "@/components/recrutement/diplomes-candidat";
import { etatConservation, finDeConservation } from "@/lib/conservation";
import { etatInformationRgpd } from "@/lib/information-rgpd";
import { InformationRgpd } from "@/app/candidats/information-rgpd";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireFicheCandidat } from "@/lib/services/candidats";
import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { montantPropose, verifierPassage } from "@/lib/services/recrutement";
import { euros } from "@/lib/baremes";
import { lireAccordsDuCandidat } from "@/lib/services/demarrage";
import { DemandesAccord } from "@/components/demarrage/decision-accord";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { lireContrats } from "@/lib/services/contrats";
import { ContratsDeLaFiche } from "@/components/contrats/contrats-de-la-fiche";
import { DonneesContrat } from "@/components/contrats/donnees-contrat";
import { cleJour } from "@/lib/periodes";
import { aLaPermission, peut, VALEUR_MASQUEE } from "@/lib/services/droits";
import { BoutonExportPersonne } from "@/components/rgpd/bouton-export-personne";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  NATIONALITES,
  nationalitesSaisissables,
  TYPES_ACQUISITION,
  ETAPES_POSITIONNEMENT,
  ETAPES_RECRUTEMENT,
  LEVIERS,
  MOBILITES,
  SENIORITES,
  statutsCandidatSaisissables,
  TELETRAVAIL,
  TYPES_CONTRAT,
  remunerationDe,
  libelle,
  libelleEtapeRecrutement,
  lireReferentiel,
  STATUTS_PERSONNE,
  statutPersonneDe,
} from "@/lib/referentiels";
import { formaterDate, formaterDateHeure, formaterNombre, nomComplet } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const fiche = await lireFicheCandidat(id, {}, await contexteLecture());
  return {
    title: fiche.succes
      ? nomComplet(fiche.donnees.prenom, fiche.donnees.nom)
      : "Candidat introuvable",
  };
}

const TONS_CONSERVATION = {
  SANS_OBJET: { ton: "neutre", libelle: "Sans objet" },
  EN_COURS: { ton: "succes", libelle: "En cours" },
  BIENTOT: { ton: "attention", libelle: "Échéance proche" },
  ECHUE: { ton: "danger", libelle: "Échue — à traiter" },
} as const;

export default async function FicheCandidat({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const parametres = await searchParams;

  // Ce que « archives » recouvre est décidé par le service, pas ici.
  const afficherArchives = parametres.archives === "tous";

  const contexte = await contexteLecture();
  const [fiche, utilisateurs, journal, passage, moi, accords] = await Promise.all([
    lireFicheCandidat(id, { archives: afficherArchives }, contexte),
    listerOptionsUtilisateurs(),
    lireJournalReserve("CANDIDAT", id, contexte),
    verifierPassage(id, contexte),
    utilisateurCourant(),
    // Lot 11b : toute personne de la ligne de qui suit ce candidat peut
    // décider ici, à tout moment ; les autres ne voient rien.
    lireAccordsDuCandidat(id, contexte),
  ]);
  // Lot « Intelligence de compte » : son parcours passé, derrière
  // l'interrupteur (règle 40) — éteint, la carte n'existe pas.
  // 09/12/2026 : la liste des sources vit en base.
  const sources = await lireSourcesCandidat();
  // 11/12/2026 : la société qui porte le candidat — toutes, sauf le Groupe.
  const societes = (await listerSocietes()).filter((societe) => !societe.couvreLeGroupe);
  const experiences = await listerExperiences(id, contexte);
  // 21/12/2026 : les références qu'il a données, lues comme sa fiche.
  const references = await listerReferencesDuCandidat(id, contexte);
  // 22/12/2026 : ses diplômes, lus comme sa fiche — jamais par le dossier RH.
  const diplomes = await listerDiplomesDuCandidat(id, contexte);
  // Lot 11b : les contrats du candidat (Propal, RH+, puis le consultant),
  // derrière leur interrupteur (règle 40).
  const contrats = await lireContrats({ source: "CANDIDAT", id }, contexte);
  // 23/12/2026 : ses recrutements chez un client (la mention, sans chiffre) et,
  // s'il est en no go, le mail de réponse négative à ouvrir.
  const [mentionsRecrutement, mailNoGo] = await Promise.all([
    lireMentionsRecrutement({ candidatId: id }, contexte),
    lireMailNoGoDuCandidat(id, contexte),
  ]);

  // La barrière est dans le service ; `notFound()` est la politesse due au
  // navigateur.
  if (!fiche.succes) notFound();
  const candidat = fiche.donnees;

  const nom = nomComplet(candidat.prenom, candidat.nom);
  const lectureSeule = candidat.archiveLe !== null || candidat.anonymiseLe !== null;
  // ÉDITION SUR PLACE (10/12/2026) : poste, disponibilité, localisation,
  // prétention. Une case ne s'ouvre que si le service l'accepterait — jamais
  // en « voir comme » ; la prétention seulement pour qui la voit (règle 55).
  // Une pièce de candidat se dépose par QUICONQUE VOIT la fiche (décision du
  // 10/12/2026) : la page ne s'affiche qu'à lui. Restent la permission et le
  // refus de « voir comme » — le service revérifie tout (règle 15).
  const depotPermis = !lectureSeule && !contexte.observateur && peut(contexte, "creer", "DOCUMENT");
  const surPlace = !lectureSeule && (await fichesModifiables(contexte, "CANDIDAT", [candidat])).has(candidat.id);
  const champSurPlace = (cle: string) => modifierChampCandidatSurPlace.bind(null, candidat.id, cle);
  const jourIso = (date: Date | null) =>
    date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` : null;
  const seniorite = lireReferentiel(SENIORITES, candidat.seniorite);
  const fin = finDeConservation(candidat);
  const conservation = TONS_CONSERVATION[etatConservation(candidat)];
  const etatInformation = etatInformationRgpd(candidat);
  const tachesOuvertes = candidat.taches.filter(
    (tache) => tache.statut === "A_FAIRE" && tache.archiveLe === null,
  );
  // Niveau d'entretien de l'étape courante : 1 en EC1, 0 avant (Sourcing).
  const niveauCourant = /^EC(\d)$/.exec(candidat.etape)?.[1];
  const niveauParDefaut = niveauCourant
    ? Number(niveauCourant)
    : ["PROPAL", "RH_PLUS"].includes(candidat.etape)
      ? 2
      : 0;

  // Lot E : le CV le plus récent, montré en tête de fiche (les documents
  // arrivent déjà filtrés par la visibilité, du plus récent au plus ancien).
  const cvRecent = candidat.documents.find((document) => document.type === "CV" && !document.fichierEffaceLe) ?? null;
  // Lot 20 : le dossier s'ouvre par son interrupteur ou par « Activer Claude ».
  // La prochaine étape, dite par un verbe : le D+ d'une mission à démarrer,
  // sinon le passage d'étape d'un candidat en process, sinon — recrutement
  // abouti — chercher le besoin où le présenter.
  const etapeVisee = passage.succes ? passage.donnees.etapeSuivante : null;
  // « PRÉSENTER À UN CLIENT » (22/12/2026) : positionner sur un besoin, depuis
  // la fiche, par le service ordinaire. Ouvert à qui peut positionner, jamais
  // en « voir comme », ni sur une fiche archivée, anonymisée ou opposée.
  const presentable =
    !lectureSeule && !contexte.observateur && !candidat.optOut && peut(contexte, "creer", "POSITIONNEMENT");
  const besoinsAPresenter = presentable ? await listerBesoinsOuPresenter(candidat.id, contexte) : [];
  const actionPresenter = { href: "#presenter", libelle: "Présenter à un client" };
  // Une seule action principale (règle 64) : le D+, sinon la prochaine étape
  // du recrutement, sinon présenter le candidat à un client.
  const actionPrincipale =
    candidat.missionsADemarrer.length > 0
      ? { href: "#processus", libelle: "Démarrer (D+)" }
      : candidat.statut === "EN_PROCESS" && etapeVisee
        ? { href: "#processus", libelle: etapeVisee === "PROPAL" ? "Faire la Propal" : `Passer en ${libelleEtapeRecrutement(etapeVisee, candidat.propositionContrat ?? candidat.typeContrat)}` }
        : presentable
          ? actionPresenter
          : null;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Candidats", href: "/candidats" }, { libelle: nom }]}
        titre={nom}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={lireReferentiel(ETAPES_RECRUTEMENT, candidat.etape).ton} petit>
              {libelleEtapeRecrutement(candidat.etape, candidat.propositionContrat ?? candidat.typeContrat)}
            </Badge>
            {candidat.titre ? <span className="text-texte-doux">{candidat.titre}</span> : null}
            {candidat.seniorite ? (
              <Badge ton={seniorite.ton} petit>
                {seniorite.libelle}
              </Badge>
            ) : null}
            {candidat.optOut ? (
              <Badge ton="danger" petit>
                Opposé au démarchage
              </Badge>
            ) : null}
            {conservation === TONS_CONSERVATION.ECHUE ? (
              <Badge ton="danger" petit>
                Conservation échue
              </Badge>
            ) : null}
          </span>
        }
        actions={
          lectureSeule ? undefined : (
            <div className="flex flex-wrap items-start justify-end gap-3">
              {/* Lot E : le statut de la personne se voit et se change d'un clic. */}
              <SelecteurRapide
                valeurInitiale={statutPersonneDe(candidat) ?? ""}
                options={STATUTS_PERSONNE}
                libelle="Statut de la personne"
                enregistrer={changerStatutPersonne.bind(null, candidat.id)}
                largeur="w-[15rem]"
                invite="Statut à préciser"
              />
              <SelecteurRapide
                valeurInitiale={candidat.statut}
                options={statutsCandidatSaisissables(candidat.statut)}
                libelle="Statut du candidat"
                enregistrer={changerStatutCandidat.bind(null, candidat.id)}
              />
              <BoutonLien href={`/candidats/${candidat.id}/modifier`}>Modifier</BoutonLien>
              {/* PLACEMENT ÉCLAIR (19/12/2026) : client, poste, TJM, contrat et
                  dates en un écran ; la chaîne s'écrit en une transaction. */}
              {surPlace && !candidat.optOut && ["EN_PROCESS", "EN_VEILLE", "CONSULTANT"].includes(candidat.statut) && peutPlacerEnMission(contexte) ? (
                <BoutonLien href={`/missions/placement?candidat=${candidat.id}`} data-mettre-en-mission="">
                  Mettre en mission
                </BoutonLien>
              ) : null}
              {/* BOUTONS QUI SAUTENT AUX YEUX (08/12/2026) : l'action
                  principale est la PROCHAINE ÉTAPE, pas « Modifier ». Elle
                  mène au panneau du processus, qui fait le passage par son
                  service et dit ce qui manque. */}
              {/* Présenter reste à portée quand l'action principale est
                  une autre étape : les actions d'une fiche se voient. */}
              {/* 23/12/2026 (décision de Louis) : DEUX BOUTONS SÉPARÉS — la
                  prestation (positionner sur un besoin, le pipeline) et le
                  recrutement chez un client (chasse de tête, hors chiffres). */}
              {presentable ? (
                <BoutonLien href={actionPresenter.href} data-presenter-lien="" data-bouton-besoin-rt="">
                  Besoin de prestation
                </BoutonLien>
              ) : null}
              {presentable && peut(contexte, "creer", "RECRUTEMENT_CLIENT") ? (
                <BoutonLien href={adresseDuChoix({ candidat: candidat.id })} data-bouton-recrutement="">
                  Recrutement
                </BoutonLien>
              ) : null}
              {/* 24/12/2026 : écarter et ouvrir le mail de no go, en un geste. */}
              {mailNoGo && !mailNoGo.ecarte && surPlace && !contexte.observateur ? (
                <BoutonEcarterEtRepondre mail={mailNoGo} ecarter={ecarterEtRepondre.bind(null, candidat.id)} />
              ) : null}
              {actionPrincipale ? <ActionPrincipale href={actionPrincipale.href}>{actionPrincipale.libelle}</ActionPrincipale> : null}
            </div>
          )
        }
      />
      {/* Arrivé ici par « aller à » depuis un D+ : le bandeau ramène. */}
      <RepriseEnCours parametres={parametres} />

      {candidat.anonymiseLe ? (
        <div className="px-8 pt-8">
          <div className="flex items-start gap-3 rounded-lg border border-bordure bg-surface-haute p-4">
            <UserX className="mt-0.5 size-4 shrink-0 text-texte-doux" />
            <p className="text-sm leading-relaxed text-texte-doux">
              Fiche anonymisée le {formaterDate(candidat.anonymiseLe)}
              {candidat.anonymisePar
                ? ` par ${nomComplet(candidat.anonymisePar.prenom, candidat.anonymisePar.nom)}`
                : ""}
              . Ses données personnelles et ses documents ont été effacés ; ses entretiens et
              positionnements restent, sans rien de personnel, pour que les statistiques restent
              justes.
            </p>
            <div className="ml-auto shrink-0">
              <SuppressionDeLaFiche objet="CANDIDAT" id={candidat.id} redirectionApres="/candidats" />
            </div>
          </div>
        </div>
      ) : candidat.archiveLe ? (
        <div className="px-8 pt-8">
          <BandeauArchive
            archiveLe={candidat.archiveLe}
            archivePar={candidat.archivePar}
            restaurer={restaurerCandidat.bind(null, candidat.id)}
            suppression={<SuppressionDeLaFiche objet="CANDIDAT" id={candidat.id} redirectionApres="/candidats" />}
          />
        </div>
      ) : null}

      <div className="grid gap-6 p-8 lg:grid-cols-3">
        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6 lg:col-span-2">
          {mentionsRecrutement.length > 0 ? (
            <Carte data-mentions-recrutement="">
              <EnTeteCarte titre="Recrutement chez un client" sousTitre="Hors pipeline et hors statistiques : le client recrute en interne." />
              <ul className="divide-y divide-bordure px-5 text-sm">
                {mentionsRecrutement.map((mention) => (
                  <li key={mention.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span data-mention-recrutement="">
                      Recrutement — {mention.statut === "RECRUTE" ? "recruté" : mention.statut === "ABANDONNE" ? "abandonné" : "présenté"} chez {mention.compte.nom}
                      {mention.recrutePar ? ` par ${mention.recrutePar}` : ""} · {mention.poste}
                      {mention.recruteLe ? ` · le ${formaterDate(mention.recruteLe)}` : ""}
                    </span>
                    <Link href={`/besoins/recrutements/${mention.id}`} className="text-marque-texte hover:underline">Ouvrir</Link>
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}
          {mailNoGo?.ecarte ? (
            <CarteMailNoGo
              mail={mailNoGo}
              ouvrir={ouvrirMailNoGo.bind(null, candidat.id)}
              peutTracer={surPlace && !contexte.observateur}
            />
          ) : null}
          {/* LOT E (décision de Louis du 08/12/2026) : « Pour passer en EC1 »
              en tête de fiche — identité, poste, compétences, disponibilité,
              prétention et CV se lisent sans défiler. La prétention garde son
              masque (règle 55). */}
          <Carte data-pour-ec1>
            <EnTeteCarte
              titre="Pour passer en EC1"
              action={
                lectureSeule ? undefined : (
                  <BoutonLien href={`/candidats/${candidat.id}/modifier`} variante="secondaire" taille="sm">
                    Compléter
                  </BoutonLien>
                )
              }
            />
            <div className="grid gap-x-8 px-5 py-1 xl:grid-cols-2">
              <div className="divide-y divide-bordure">
                <LigneInfo libelle="Identité">
                  <span className="text-right">
                    {nom}
                    {candidat.email ? <span className="block text-xs text-texte-doux">{candidat.email}</span> : null}
                    {candidat.telephone ? <span className="block text-xs text-texte-doux">{candidat.telephone}</span> : null}
                  </span>
                </LigneInfo>
                <LigneInfo libelle="Poste">
                  {surPlace ? (
                    <CelluleSurPlace valeur={candidat.titre} libelle={`Poste de ${nom}`} modifiable enregistrer={champSurPlace("titre")} />
                  ) : candidat.titre ? (
                    <span className="text-right">
                      {candidat.titre}
                      {candidat.anneesExperience !== null ? (
                        <span className="block text-xs text-texte-doux">{candidat.anneesExperience} an(s) d&apos;expérience</span>
                      ) : null}
                    </span>
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                {/* 29/12/2026 : la disponibilité se dit d'abord en DÉLAI ; la date
                    précise, facultative, prime quand elle est connue. */}
                <LigneInfo libelle="Disponibilité">
                  <span
                    data-disponibilite-candidat={candidat.id}
                    data-delais-proposes={DELAIS_DISPONIBILITE.map((entree) => entree.valeur).join(" ")}
                    className="text-right"
                  >
                    {surPlace ? (
                      <SelecteurRapide
                        valeurInitiale={candidat.delaiDisponibilite ?? ""}
                        options={DELAIS_DISPONIBILITE}
                        libelle={`Délai de disponibilité de ${nom}`}
                        enregistrer={champSurPlace("delaiDisponibilite")}
                        largeur="w-[11rem]"
                        invite="Délai ?"
                      />
                    ) : candidat.delaiDisponibilite ? (
                      libelle(DELAIS_DISPONIBILITE, candidat.delaiDisponibilite)
                    ) : null}
                    {!surPlace && !candidat.delaiDisponibilite && !candidat.disponibleLe ? <Vide /> : null}
                    {libelleDisponibilite(candidat) ? (
                      <span className="block text-xs text-texte-doux" data-disponibilite-affichee>
                        {libelleDisponibilite(candidat)}
                      </span>
                    ) : null}
                  </span>
                </LigneInfo>
                <LigneInfo libelle="Date précise (facultative)">
                  {surPlace ? (
                    <CelluleSurPlace
                      valeur={jourIso(candidat.disponibleLe)}
                      genre="date"
                      libelle={`Date de disponibilité de ${nom}`}
                      modifiable
                      affichage={candidat.disponibleLe ? <span>{formaterDate(candidat.disponibleLe)}</span> : undefined}
                      enregistrer={champSurPlace("disponibleLe")}
                    />
                  ) : candidat.disponibleLe ? (
                    formaterDate(candidat.disponibleLe)
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Prétention">
                  {!candidat.remunerationRecrutementVisible ? (
                    <span className="text-texte-doux">{VALEUR_MASQUEE}</span>
                  ) : surPlace ? (
                    <span className="flex flex-col items-end gap-0.5 text-right tabular-nums" data-pretention-sur-place="">
                      <span className="flex items-center gap-1">
                        <CelluleSurPlace
                          valeur={candidat.pretentionSalaireCentimes ? String(Math.round(candidat.pretentionSalaireCentimes / 100)) : null}
                          genre="nombre"
                          libelle={`Prétention salariale de ${nom} (brut annuel, €)`}
                          modifiable
                          affichage={candidat.pretentionSalaireCentimes ? <span>{euros(candidat.pretentionSalaireCentimes)}</span> : undefined}
                          enregistrer={champSurPlace("pretentionSalaire")}
                        />
                        <span className="text-xs text-texte-doux">brut / an</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <CelluleSurPlace
                          valeur={candidat.pretentionTjm ? String(candidat.pretentionTjm) : null}
                          genre="nombre"
                          libelle={`TJM souhaité par ${nom} (€)`}
                          modifiable
                          enregistrer={champSurPlace("pretentionTjm")}
                        />
                        <span className="text-xs text-texte-doux">€ / jour</span>
                      </span>
                    </span>
                  ) : candidat.pretentionSalaireCentimes || candidat.pretentionTjm ? (
                    <span className="text-right tabular-nums">
                      {candidat.pretentionSalaireCentimes ? (
                        <span className="block">{euros(candidat.pretentionSalaireCentimes)} brut / an</span>
                      ) : null}
                      {candidat.pretentionTjm ? <span className="block">{formaterNombre(candidat.pretentionTjm)} € / jour</span> : null}
                    </span>
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="CV">
                  {cvRecent ? (
                    <a href={`/documents/${cvRecent.id}`} className="block max-w-[14rem] truncate text-right text-marque-texte hover:underline">
                      {cvRecent.nomFichier}
                    </a>
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
              </div>
              <div className="py-2">
                <p className="mb-1 text-xs text-texte-doux">Compétences</p>
                {candidat.competences ? (
                  <p className="text-sm whitespace-pre-wrap text-texte">{candidat.competences}</p>
                ) : (
                  <Vide />
                )}
              </div>
            </div>
          </Carte>

          <ProcessusCandidat
            candidatId={candidat.id}
            etape={candidat.etape}
            statut={candidat.statut}
            etapeSuivante={passage.succes ? passage.donnees.etapeSuivante : null}
            manques={passage.succes ? passage.donnees.manques : []}
            sauts={passage.succes ? passage.donnees.sauts : []}
            propal={
              candidat.etape === "PROPAL"
                ? {
                    contrat: candidat.propositionContrat ?? "",
                    salaireCentimes: candidat.propositionSalaireCentimes,
                    tjm: candidat.propositionTjm,
                    faiteLe: candidat.propositionLe ? formaterDate(candidat.propositionLe) : null,
                    // Promesse d'embauche et contrat se génèrent dans la carte « Contrat ».
                    versLesContrats: contrats?.succes ? "#contrat" : null,
                  }
                : null
            }
            utilisateurs={utilisateurs}
            lectureSeule={lectureSeule}
            contratVise={candidat.propositionContrat ?? candidat.typeContrat}
            aDemarrer={candidat.missionsADemarrer}
          />

          <EntretiensCandidat
            candidatId={candidat.id}
            entretiens={candidat.entretiens.map((entretien) => ({
              id: entretien.id,
              niveau: entretien.niveau,
              dateEntretien: entretien.dateEntretien,
              compteRendu: entretien.compteRendu,
              avis: entretien.avis,
              motifNoGo: entretien.motifNoGo,
              intervieweur: entretien.intervieweur
                ? nomComplet(entretien.intervieweur.prenom, entretien.intervieweur.nom)
                : null,
              intervieweurId: entretien.intervieweurId,
            }))}
            // Corriger un EC : le droit de modifier la fiche, jamais en « voir comme ».
            corrigeable={surPlace && !contexte.observateur}
            utilisateurs={utilisateurs}
            niveauParDefaut={niveauParDefaut}
            utilisateurCourantId={moi?.id ?? null}
            lectureSeule={lectureSeule}
            // Pendant l'entretien, le candidat raconte son parcours : la
            // rubrique « Expériences » s'ouvre sous le formulaire de l'EC.
            ajoutExperience={experiences?.succes && !lectureSeule ? <AjoutExperience candidatId={candidat.id} /> : null}
          />

          {experiences?.succes ? (
            <ExperiencesCandidat candidatId={candidat.id} experiences={experiences.donnees} lectureSeule={lectureSeule} />
          ) : null}

          {/* 22/12/2026 : le diplôme, l'école, l'année — une information de
              sourcing, lue comme la fiche, à part du dossier RH. */}
          {diplomes.succes ? (
            <CarteDiplomes
              candidatId={candidat.id}
              diplomes={diplomes.donnees}
              modifiable={surPlace && !contexte.observateur && !lectureSeule}
            />
          ) : null}

          {references.succes ? (
            <CarteReferences
              candidatId={candidat.id}
              references={references.donnees}
              // Le droit de modifier la fiche, jamais en « voir comme » (règle 15).
              modifiable={surPlace && !contexte.observateur && !lectureSeule}
            />
          ) : null}

          <Carte id="presenter" className="scroll-mt-24">
            <EnTeteCarte
              titre="Présentations aux clients"
              sousTitre={candidat.positionnements.length > 0 ? `${candidat.positionnements.length} besoin(s)` : undefined}
            />
            {presentable ? (
              <div className="border-b border-bordure">
                <p className="px-5 pt-4 text-sm font-semibold text-texte">Présenter à un client</p>
                <PresenterAUnClient candidatId={candidat.id} besoins={besoinsAPresenter} />
              </div>
            ) : null}
            {candidat.positionnements.length === 0 ? (
              <p className="p-5 text-sm text-texte-faible">
                {candidat.positionnementsHorsPerimetre > 0
                  ? "Ce candidat est présenté sur des besoins suivis par une autre équipe : chez qui, et sur quoi, ne vous est pas accessible. Vérifiez auprès de son responsable avant de le proposer."
                  : "Présenté sur aucun besoin. Depuis la fiche d'un besoin, les « Candidats suggérés » le proposeront si ses compétences correspondent."}
              </p>
            ) : (
              <ul className="divide-y divide-bordure">
                {candidat.positionnements.map((positionnement) => {
                  const etape = lireReferentiel(ETAPES_POSITIONNEMENT, positionnement.etape);
                  return (
                    <li key={positionnement.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <Link href={`/besoins/${positionnement.besoin.id}`} className="min-w-0 transition-colors hover:text-marque-texte">
                        <p className="truncate text-sm text-texte">{positionnement.besoin.titre}</p>
                        <p className="truncate text-xs text-texte-doux">{positionnement.besoin.compte.nom}</p>
                        {/* Les mots du business (22/12/2026) : « CV envoyé
                            le … · RT le … · R+ le … · D+ le … ». */}
                        <p className="text-xs text-texte-doux" data-avancement-presentation="">
                          {avancementPresentation(positionnement).join(" · ")}
                        </p>
                      </Link>
                      <Badge ton={etape.ton} petit title={etape.aide}>
                        {etape.libelle}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* Savoir qu'il est DÉJÀ pris ailleurs évite de le proposer deux
                fois ; savoir chez qui est une information commerciale. */}
            {candidat.positionnements.length > 0 && candidat.positionnementsHorsPerimetre > 0 ? (
              <p className="border-t border-bordure px-5 py-3 text-xs leading-relaxed text-texte-faible">
                {candidat.positionnementsHorsPerimetre} autre(s) présentation(s) de ce candidat
                sont suivies par une autre équipe.
              </p>
            ) : null}
          </Carte>

          <JournalActivite
            activites={candidat.activites}
            modifiables={await echangesCorrigeables(contexte, candidat.activites)}
            auteursPossibles={await auteursPossibles(contexte)}
            rattachements={{ candidatId: candidat.id }}
            utilisateurs={utilisateurs}
            titre="Échanges avec le candidat"
            nombreArchives={candidat._count.activites}
            lectureSeule={lectureSeule}
          />

          {candidat.notes ? (
            <Carte>
              <EnTeteCarte titre="Notes" />
              <div className="p-5">
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">{candidat.notes}</p>
              </div>
            </Carte>
          ) : null}

          {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
        </div>

        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6">
          <DemandesAccord demandes={accords.demandes} titre="Demandes de démarrage à décider" />
          {/* Lot « Dossier de compétences » : le CV mis en forme VECTIO, anonymisé. */}
          {/* Lot E : toujours visible ; fermé, la page dit comment l'ouvrir. */}
          {!lectureSeule && !candidat.anonymiseLe ? (
            <BoutonDossierCompetences candidatId={candidat.id} />
          ) : null}
          <DocumentsCandidat
            candidatId={candidat.id}
            documents={candidat.documents.map((document) => ({
              id: document.id,
              type: document.type,
              nomFichier: document.nomFichier,
              tailleOctets: document.tailleOctets,
              creeLe: document.creeLe,
              fichierEffaceLe: document.fichierEffaceLe,
            }))}
            lectureSeule={lectureSeule}
            depotPermis={depotPermis}
          />

          <Carte>
            <EnTeteCarte
              titre="À faire"
              sousTitre={
                tachesOuvertes.length > 0
                  ? `${tachesOuvertes.length} tâche${tachesOuvertes.length > 1 ? "s" : ""} en cours`
                  : undefined
              }
              action={<LienArchives nombre={candidat._count.taches} />}
            />
            <ListeTaches taches={candidat.taches} masquerRattachement messageVide="Aucune relance programmée" />
          </Carte>

          <Carte>
            <EnTeteCarte titre="Coordonnées" />
            <div className="space-y-2 p-5">
              {candidat.optOut ? (
                <p className="mb-2 flex items-start gap-2 text-xs leading-relaxed text-danger">
                  <ShieldOff className="mt-0.5 size-3.5 shrink-0" />
                  Opposé au démarchage : ne pas le solliciter.
                </p>
              ) : null}
              <Coordonnee icone={<Mail className="size-4" />} valeur={candidat.email} lien={candidat.optOut || !candidat.email ? null : `mailto:${candidat.email}`} />
              <Coordonnee icone={<Phone className="size-4" />} valeur={candidat.telephone} lien={candidat.optOut || !candidat.telephone ? null : `tel:${candidat.telephone.replace(/\s/g, "")}`} />
              <Coordonnee icone={<IconeLinkedin className="size-4" />} valeur={candidat.linkedinUrl ? "Profil LinkedIn" : null} lien={candidat.linkedinUrl} externe />
            </div>
          </Carte>

          {/* Lot E : l'essentiel pour l'EC1 est en haut de la fiche ; ici, le reste. */}
          <Carte>
            <EnTeteCarte titre="Situation et souhaits" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Autorisation de travail">
                {candidat.autorisationTravail ? (
                  <span className="text-right">
                    {libelle(AUTORISATIONS_TRAVAIL, candidat.autorisationTravail)}
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Statut recherché">{candidat.typeContrat ? libelle(TYPES_CONTRAT, candidat.typeContrat) : <Vide />}</LigneInfo>
              <LigneInfo libelle="Leviers">
                {candidat.leviers.length > 0 ? (
                  <span className="flex flex-wrap justify-end gap-1">
                    {candidat.leviers.map((ligne) => (
                      <Badge key={ligne.levier} ton="neutre" petit>
                        {libelle(LEVIERS, ligne.levier)}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              {candidat.levierCommentaire ? (
                <p className="py-2 text-xs leading-relaxed text-texte-doux">{candidat.levierCommentaire}</p>
              ) : null}
              <LigneInfo libelle="Société">
                <span data-societe-candidat={candidat.entite}>
                  <ChampSurPlace
                    libelle={`Société de ${nom}`}
                    valeur={candidat.entite}
                    affichage={societes.find((societe) => societe.code === candidat.entite)?.nom ?? candidat.entite}
                    options={societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom, ton: "neutre" as const }))}
                    enregistrer={champSurPlace("entite")}
                    desactive={!surPlace}
                  />
                </span>
              </LigneInfo>
              <LigneInfo libelle="Localisation">
                {surPlace ? (
                  <CelluleSurPlace valeur={candidat.localisation} libelle={`Localisation de ${nom}`} modifiable enregistrer={champSurPlace("localisation")} />
                ) : (
                  candidat.localisation ?? <Vide />
                )}
              </LigneInfo>
              {/* 29/12/2026 (décision de Louis) : un CHOIX — Française, UE, Hors UE —,
                  visible de qui voit la fiche. Le texte libre d'avant reste
                  lisible dessous. L'autorisation de travail est un champ à part. */}
              <LigneInfo libelle="Nationalité">
                <span
                  data-nationalite-candidat={candidat.id}
                  data-nationalite-choix={candidat.nationaliteCategorie ?? ""}
                  data-nationalites-proposees={nationalitesSaisissables(candidat.nationaliteCategorie).map((entree) => entree.valeur).join(" ")}
                  className="text-right"
                >
                  {surPlace ? (
                    <SelecteurRapide
                      valeurInitiale={candidat.nationaliteCategorie ?? ""}
                      options={nationalitesSaisissables(candidat.nationaliteCategorie)}
                      libelle={`Nationalité de ${nom}`}
                      enregistrer={champSurPlace("nationaliteCategorie")}
                      largeur="w-[11rem]"
                      invite="Nationalité ?"
                    />
                  ) : candidat.nationaliteCategorie ? (
                    libelle(NATIONALITES, candidat.nationaliteCategorie)
                  ) : (
                    <Vide />
                  )}
                  {candidat.nationalite ? (
                    <span className="block text-xs text-texte-doux" data-nationalite-origine>
                      Saisie d&apos;origine : {candidat.nationalite}
                    </span>
                  ) : null}
                </span>
              </LigneInfo>
              <LigneInfo libelle="Mobilité">
                {candidat.mobilite ? (
                  <span className="text-right">
                    {libelle(MOBILITES, candidat.mobilite)}
                    {candidat.mobiliteDetail ? <span className="block text-xs text-texte-doux">{candidat.mobiliteDetail}</span> : null}
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Télétravail">{candidat.teletravail ? libelle(TELETRAVAIL, candidat.teletravail) : <Vide />}</LigneInfo>
            </div>
          </Carte>

          {/* Lot « Moulinette TJM » : coût, tarif de référence et marge, sur la
              base que le service choisit (règle 19). Absent si éteint. */}
          <Carte>
            <EnTeteCarte titre="Moulinette TJM" />
            <ApercuMoulinette candidatId={candidat.id} />
          </Carte>

          {montantPropose(candidat) !== null ? (
            <Carte>
              <EnTeteCarte titre="Propal" />
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Statut proposé">{candidat.propositionContrat ? libelle(TYPES_CONTRAT, candidat.propositionContrat) : <Vide />}</LigneInfo>
                <LigneInfo libelle="Montant">
                  {remunerationDe(candidat.propositionContrat) === "TJM"
                    ? `${formaterNombre(candidat.propositionTjm ?? 0)} € / jour`
                    : `${euros(candidat.propositionSalaireCentimes ?? 0)} brut / an`}
                </LigneInfo>
                {candidat.propositionLe ? <LigneInfo libelle="Faite le">{formaterDate(candidat.propositionLe)}</LigneInfo> : null}
                {candidat.rhPlusLe ? <LigneInfo libelle="RH+ le">{formaterDate(candidat.rhPlusLe)}</LigneInfo> : null}
              </div>
            </Carte>
          ) : null}

          {contrats?.succes ? (
            <Carte id="contrat">
              <EnTeteCarte
                titre="Contrat"
                sousTitre="Les données que les modèles attendent, puis les documents à générer à chaque étape. Seule la version signée compte au RH+."
              />
              <DonneesContrat
                candidatId={candidat.id}
                portage={candidat.typeContrat === "PORTAGE" || candidat.propositionContrat === "PORTAGE"}
                modifiable={contrats.donnees.peutEcrire && !lectureSeule}
                valeurs={{
                  statutCadre: candidat.statutCadre,
                  contratTravail: candidat.contratTravail,
                  cddFinLe: candidat.cddFinLe ? cleJour(candidat.cddFinLe) : null,
                  cddMotif: candidat.cddMotif,
                  essaiDureeMois: candidat.essaiDureeMois,
                  essaiFinLe: candidat.essaiFinLe ? cleJour(candidat.essaiFinLe) : null,
                  essaiRenouvelleJusquAu: candidat.essaiRenouvelleJusquAu ? cleJour(candidat.essaiRenouvelleJusquAu) : null,
                  adressePostale: candidat.adressePostale,
                  portageRaisonSociale: candidat.portageRaisonSociale,
                  portageSiren: candidat.portageSiren,
                  portageAdresse: candidat.portageAdresse,
                  syntecPosition: candidat.syntecPosition,
                  syntecCoefficient: candidat.syntecCoefficient,
                }}
              />
              {lectureSeule ? null : (
                <div className="border-t border-bordure">
                  <ContratsDeLaFiche source="CANDIDAT" ficheId={candidat.id} donnees={contrats.donnees} />
                </div>
              )}
            </Carte>
          ) : null}

          <Carte>
            <EnTeteCarte titre="Données personnelles" sousTitre="RGPD — conservation 2 ans après le dernier contact" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Source">
                <span data-source-candidat={candidat.source}>{libelleDeSource(candidat.source, sources)}</span>
              </LigneInfo>
              {/* 21/12/2026 : Annonce / Sourcing, orthogonal à la source (l'outil). */}
              <LigneInfo libelle="Arrivé par">
                <span data-type-acquisition-candidat={candidat.typeAcquisition}>
                  <ChampSurPlace
                    libelle={`Type d'acquisition de ${nom}`}
                    valeur={candidat.typeAcquisition}
                    options={TYPES_ACQUISITION}
                    enregistrer={champSurPlace("typeAcquisition")}
                    desactive={!surPlace}
                  />
                </span>
              </LigneInfo>
              {candidat.source === "COOPTATION" ? (
                <LigneInfo libelle="Coopté par">
                  {candidat.coopteParUtilisateur ? (
                    `${nomComplet(candidat.coopteParUtilisateur.prenom, candidat.coopteParUtilisateur.nom)} (collègue)`
                  ) : candidat.coopteParCandidat ? (
                    <Link href={`/candidats/${candidat.coopteParCandidat.id}`} className="text-marque-texte hover:underline">
                      {nomComplet(candidat.coopteParCandidat.prenom, candidat.coopteParCandidat.nom)} (consultant)
                    </Link>
                  ) : candidat.coopteParNom ? (
                    candidat.coopteParNom
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
              ) : null}
              <LigneInfo libelle="Collecté le">{formaterDate(candidat.dateCollecte)}</LigneInfo>
              <LigneInfo libelle="Dernier contact">{candidat.dernierContactLe ? formaterDate(candidat.dernierContactLe) : "Jamais"}</LigneInfo>
              <LigneInfo libelle="Consentement">
                {candidat.consentementLe
                  ? `${formaterDate(candidat.consentementLe)}${candidat.consentementMoyen ? ` · ${candidat.consentementMoyen}` : ""}`
                  : <Vide />}
              </LigneInfo>
              {candidat.conservationJusquau ? (
                <LigneInfo libelle="Prolongé jusqu'au">
                  <span className="text-right">
                    {formaterDate(candidat.conservationJusquau)}
                    {candidat.conservationMotif ? <span className="block text-xs text-texte-doux">{candidat.conservationMotif}</span> : null}
                  </span>
                </LigneInfo>
              ) : null}
              <LigneInfo libelle="Fin de conservation">
                <span className="flex flex-col items-end gap-1">
                  {fin ? formaterDate(fin) : "—"}
                  <Badge ton={conservation.ton} petit>
                    {conservation.libelle}
                  </Badge>
                </span>
              </LigneInfo>
              {candidat.optOut && candidat.optOutLe ? (
                <LigneInfo libelle="Opposition depuis">{formaterDate(candidat.optOutLe)}</LigneInfo>
              ) : null}
            </div>
            {/* Lot 10e : l'information de l'article 14, avec son aperçu. Une
                fiche sans échéance (antérieure au sourcing) n'affiche le bloc
                que si un email est déjà parti. */}
            {etatInformation !== "NON_CONCERNE" || candidat.informationRgpdEnvoyeeLe ? (
              <div className="border-t border-bordure px-5 py-3">
                <InformationRgpd
                  candidatId={candidat.id}
                  etat={etatInformation}
                  avantLe={candidat.informationRgpdAvantLe}
                  envoyeeLe={candidat.informationRgpdEnvoyeeLe}
                  envoyeeA={candidat.informationRgpdEnvoyeeA}
                  lectureSeule={lectureSeule}
                  compact
                />
              </div>
            ) : null}
            {/* Droit d'accès (audit I7) : l'archive de tout ce que le CRM
                détient sur la personne. Le service revérifie tout. */}
            {aLaPermission(contexte, "EXPORTER_DONNEES_PERSONNE") ? (
              <div className="border-t border-bordure px-5 py-3">
                <BoutonExportPersonne genre="CANDIDAT" id={candidat.id} />
              </div>
            ) : null}
            {/* La décision se prend à un seul endroit, réservé à l'ADMIN :
                rien ne s'anonymise tout seul, ni depuis la fiche. */}
            {moi?.habilitation.permissions.has("GERER_RGPD") &&
            !candidat.anonymiseLe &&
            (conservation === TONS_CONSERVATION.ECHUE || conservation === TONS_CONSERVATION.BIENTOT) ? (
              <div className="border-t border-bordure px-5 py-3">
                <BoutonLien href="/administration/rgpd" taille="sm">
                  Décider : renouveler, prolonger ou anonymiser
                </BoutonLien>
              </div>
            ) : null}
          </Carte>

          <Carte>
            <EnTeteCarte titre="Suivi" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Suivi par">
                {candidat.proprietaire ? nomComplet(candidat.proprietaire.prenom, candidat.proprietaire.nom) : <Vide />}
              </LigneInfo>
              {/* 09/12/2026 : qui a sourcé, distinct de qui suit. Posé à la
                  création ; seul un Founder le corrige (« Modifier »). */}
              <LigneInfo libelle="Sourcé par">
                <span data-source-par={candidat.sourceParId ?? ""}>
                  {candidat.sourcePar ? nomComplet(candidat.sourcePar.prenom, candidat.sourcePar.nom) : <Vide />}
                </span>
              </LigneInfo>
              <LigneInfo libelle="Créé le">{formaterDateHeure(candidat.creeLe)}</LigneInfo>
              <LigneInfo libelle="Modifié le">{formaterDateHeure(candidat.modifieLe)}</LigneInfo>
            </div>
          </Carte>
        </div>
      </div>
    </>
  );
}

function Coordonnee({
  icone,
  valeur,
  lien,
  externe = false,
}: {
  icone: React.ReactNode;
  valeur: string | null;
  lien: string | null;
  externe?: boolean;
}) {
  if (!valeur) {
    return (
      <p className="flex items-center gap-2.5 text-sm text-texte-faible">
        {icone}
        <span>Non renseigné</span>
      </p>
    );
  }

  return lien ? (
    <a
      href={lien}
      {...(externe ? { target: "_blank", rel: "noreferrer" } : {})}
      className="flex items-center gap-2.5 text-sm text-texte transition-colors hover:text-marque-texte"
    >
      <span className="text-texte-doux">{icone}</span>
      <span className="truncate">{valeur}</span>
    </a>
  ) : (
    <p className="flex items-center gap-2.5 text-sm text-texte-faible">
      {icone}
      <span className="truncate">{valeur}</span>
    </p>
  );
}
