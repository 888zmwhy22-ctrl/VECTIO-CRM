/**
 * =============================================================================
 *  Fiche contact
 * =============================================================================
 */

import { EtiquetteRegionProspect } from "@/components/prospection/etiquette-region";
import { etiquetteRegion, lireReferentsRegions } from "@/lib/services/referents-regions";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Mail,
  Phone,
  Smartphone,
  Building2,
  ShieldOff,
  ArrowUpRight,
  CornerDownRight,
  UserRound,
} from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { RaccourcisFiche } from "@/components/activite/raccourcis-fiche";
import {
  Carte,
  EnTeteCarte,
  Avatar,
  BoutonLien,
  ActionPrincipale,
  LigneInfo,
  Vide,
  EtatVide,
  ActionEtatVide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { lireTerritoireDuContact } from "@/lib/services/reservations-territoire";
import { libelleTerritoire } from "@/lib/territoires";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import { SelecteurStatut } from "@/app/contacts/[id]/selecteur-statut";
import { GestionListes } from "@/app/contacts/[id]/gestion-listes";
import { JournalActivite } from "@/components/activite/journal-activite";
import { auteursPossibles, echangesCorrigeables } from "@/lib/services/activites";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerContact } from "@/app/contacts/actions";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireFicheContact, lireResumeContactAilleurs } from "@/lib/services/contacts";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import { SocietesContact } from "@/components/contacts/societes-contact";
import { lireReservationDuContact } from "@/lib/services/reservations";
import { lireFlunterDuContact } from "@/lib/services/flunter-retour";
import { BandeauReservation } from "@/app/contacts/[id]/bandeau-reservation";
import {
  CE_QUI_EST_EFFACE_CONTACT,
  CE_QUI_RESTE_CONTACT,
  lireConservationDuContact,
  type ConservationDuContact,
} from "@/lib/services/rgpd-contacts";
import { BoutonAnonymiserContact } from "@/app/administration/rgpd/conservation-contacts";
import {
  SENIORITES,
  SOURCES_CONTACT,
  STATUTS_COMPTE,
  lireReferentiel,
  STATUTS_CONTACT,
} from "@/lib/referentiels";
import { formaterDate, formaterDateHeure, initiales, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { aLaPermission } from "@/lib/services/droits";
import { fichesModifiables } from "@/lib/services/perimetre";
import { InterlocuteurRapide } from "@/app/prospection/appel/interlocuteur-rapide";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { BoutonRelancer } from "@/components/contacts/bouton-relancer";
import { modifierChampContactSurPlace } from "@/app/contacts/actions";
import { BoutonExportPersonne } from "@/components/rgpd/bouton-export-personne";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const fiche = await lireFicheContact(id, {}, await contexteLecture());
  return {
    title: fiche.succes
      ? nomComplet(fiche.donnees.prenom, fiche.donnees.nom)
      : "Contact introuvable",
  };
}

export default async function FicheContact({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archives?: string; saisie?: string }>;
}) {
  const { id } = await params;
  const { archives, saisie } = await searchParams;
  const afficherArchives = archives === "tous";

  const contexte = await contexteLecture();
  const [fiche, toutesLesListes, utilisateurs, journal, conservationLue, reservation, flunter, choixSocietes] = await Promise.all([
    lireFicheContact(id, { archives: afficherArchives }, contexte),
    db.liste.findMany({
      orderBy: { nom: "asc" },
      select: { id: true, nom: true, couleur: true },
    }),
    listerOptionsUtilisateurs(),
    lireJournalReserve("CONTACT", id, contexte),
    // Lot I6 : l'échéance et l'anonymisation, pour qui en décide seulement.
    lireConservationDuContact(id, contexte),
    // Lot 14 : qui le suit, et si l'on peut le libérer.
    lireReservationDuContact(id, contexte),
    // 10/12/2026 : ce que Flunter dit de ce lead (statut, dernier résultat, appels).
    lireFlunterDuContact(id, contexte),
    // 11/12/2026 : les sociétés proposables, et celles que l'on porte.
    lireChoixSocietesContact(contexte),
  ]);

  // La barrière est dans le service ; `notFound()` n'est que la politesse due
  // au navigateur. Sans lui, un identifiant erroné planterait sur `prenom`.
  if (!fiche.succes) {
    // 18/12/2026 : le contact d'un collègue, dans l'une de ses sociétés — son
    // nom, son entreprise, qui le suit, et « Demander l'accès ». Rien d'autre :
    // le service ne rend pas plus.
    const resume = await lireResumeContactAilleurs(id, contexte);
    if (!resume) notFound();
    const nom = nomComplet(resume.prenom, resume.nom);
    return (
      <>
        <EnTetePage
          filAriane={[{ libelle: "Contacts", href: "/comptes?onglet=contacts" }, { libelle: nom }]}
          titre={nom}
          sousTitre={[resume.intitulePoste, resume.compte?.nom].filter(Boolean).join(" · ") || undefined}
        />
        <div className="max-w-2xl space-y-4 px-8 py-6" data-resume-ailleurs>
          {/* 21/12/2026 (règle 97) : la fiche d'un collègue se LIT — qui il
              est, qui le suit, ce qui se passe chez son client. Ses
              coordonnées n'arrivent pas jusqu'ici : le service ne les lit pas. */}
          <p className="text-sm text-texte-doux" data-coordonnees-masquees="">
            Suivi par {resume.suiviPar ?? "personne"}. Ses coordonnées et ses échanges restent à qui le suit.
          </p>
          <Carte>
            <EnTeteCarte titre="Qui est-ce" />
            <div className="space-y-1 px-5 pb-4">
              <LigneInfo libelle="Poste">{resume.intitulePoste ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Métier">{resume.metier ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Séniorité">{resume.seniorite ? lireReferentiel(SENIORITES, resume.seniorite).libelle : <Vide />}</LigneInfo>
              <LigneInfo libelle="Entreprise">
                {resume.compte ? (
                  <Link href={`/comptes/${resume.compte.id}`} className="text-marque-texte hover:text-marque-texte-fort">
                    {resume.compte.nom}
                  </Link>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Département">{resume.departementGeo ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Suivi par">{resume.suiviPar ?? <Vide />}</LigneInfo>
            </div>
          </Carte>
          {resume.missions.length > 0 ? (
            <Carte data-missions-du-compte="">
              <EnTeteCarte titre="Missions en cours chez ce client" />
              <ul className="space-y-1 px-5 pb-4 text-sm">
                {resume.missions.map((mission) => (
                  <li key={`${mission.consultant}-${mission.intitule}`}>
                    {mission.consultant} · {mission.intitule} <span className="text-texte-doux">({mission.societe})</span>
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}
          {resume.compte ? (
            <DemanderAcces compteId={resume.compte.id} phrase={`${nom} est suivi par ${resume.suiviPar ?? "un collègue"}, chez ${resume.compte.nom}.`} />
          ) : null}
        </div>
      </>
    );
  }
  const contact = fiche.donnees;
  const conservation = conservationLue.succes ? conservationLue.donnees : null;

  const seniorite = lireReferentiel(SENIORITES, contact.seniorite);
  // ÉDITION SUR PLACE (10/12/2026) : LinkedIn, département, séniorité. Une
  // case ne s'ouvre que si le service l'accepterait — jamais en « voir
  // comme », sur une fiche archivée ou anonymisée. L'opposition et le porteur
  // ne se modifient JAMAIS sur place.
  const surPlace =
    !contact.archiveLe && !contact.anonymiseLe && (await fichesModifiables(contexte, "CONTACT", [contact])).has(contact.id);
  const champSurPlace = (cle: string) => modifierChampContactSurPlace.bind(null, contact.id, cle);
  const nomContact = nomComplet(contact.prenom, contact.nom);
  const source = lireReferentiel(SOURCES_CONTACT, contact.source);
  const regionDuContact = etiquetteRegion(contact, contact.compte, await lireReferentsRegions());
  const territoires = await lireTerritoireDuContact(contact.id);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Contacts", href: "/comptes?onglet=contacts" },
          { libelle: nomComplet(contact.prenom, contact.nom) },
        ]}
        titre={
          <span className="flex items-center gap-3">
            <Avatar texte={initiales(contact.prenom, contact.nom)} taille="lg" />
            <span className={contact.optOut ? "line-through opacity-60" : undefined}>
              {nomComplet(contact.prenom, contact.nom)}
            </span>
          </span>
        }
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* LE STATUT CRM, EN BADGE (10/12/2026) : celui que l'import
                Flunter a posé par la correspondance se lit d'un coup d'œil,
                pas seulement dans la carte Flunter. */}
            <span data-statut-contact={contact.statut} title="Statut du contact dans le CRM">
              <Badge ton={lireReferentiel(STATUTS_CONTACT, contact.statut).ton}>
                {lireReferentiel(STATUTS_CONTACT, contact.statut).libelle}
              </Badge>
            </span>
            {contact.intitulePoste ?? "Poste non renseigné"}
            {/* « PAS LE BON INTERLOCUTEUR » (18/12/2026) : le geste qui suit est
                de créer le vrai décideur chez ce compte — par le même service
                que le Mode appel (`creerInterlocuteur`, règle 67). */}
            {contact.statut === "PAS_BON_INTERLOCUTEUR" && contact.compte && surPlace ? (
              <span data-creer-bon-interlocuteur="">
                <InterlocuteurRapide
                  compteId={contact.compte.id}
                  compteNom={contact.compte.nom}
                  libelle={`Créer le bon interlocuteur chez ${contact.compte.nom}`}
                />
              </span>
            ) : null}
            {contact.compte ? (
              <>
                <span className="text-texte-faible">·</span>
                <Link
                  href={`/comptes/${contact.compte.id}`}
                  className="text-marque-texte transition-colors hover:text-marque-texte-fort"
                >
                  {contact.compte.nom}
                </Link>
              </>
            ) : null}
            {/* 19/12/2026 : la région et ses référents (information) ; depuis
                le 21/12/2026, celle du CONTACT (son code postal, sinon le siège). */}
            {regionDuContact ? <EtiquetteRegionProspect etiquette={regionDuContact} /> : null}
            {/* 21/12/2026 (règle 96) : la zone réservée à un BM — un badge,
                jamais un masquage. */}
            {territoires.map((territoire) => (
              <span key={`${territoire.parNom}-${territoire.zone}`} data-territoire-reserve="">
                <Badge ton="attention" petit>
                  {libelleTerritoire(territoire.parNom, territoire.zone)}
                </Badge>
              </span>
            ))}
          </span>
        }
        actions={
          // Une fiche archivée est en lecture seule : aucune action d'écriture.
          contact.archiveLe ? undefined : (
            <>
              <SelecteurStatut contactId={contact.id} statutInitial={contact.statut} />
              {surPlace && !contact.optOut ? <BoutonRelancer contactId={contact.id} nom={nomContact} /> : null}
              <BoutonLien href={`/contacts/${contact.id}/modifier`}>Modifier</BoutonLien>
              {/* BOUTONS QUI SAUTENT AUX YEUX (08/12/2026) : le geste attendu
                  sur un contact est de l'appeler — son numéro, composé d'un
                  clic ; l'appel se note dans l'historique de la fiche. Pas le
                  Mode appel : il écarte les clients et les contacts suivis par
                  un collègue (règle 54), et s'ouvrirait vide. Un contact
                  opposé au démarchage n'en a pas (règle 4). */}
              {contact.optOut || !(contact.mobile ?? contact.telephone) ? null : (
                <ActionPrincipale href={`tel:${(contact.mobile ?? contact.telephone)!.replace(/\s/g, "")}`}>
                  <Phone aria-hidden className="size-4" />
                  Appeler
                </ActionPrincipale>
              )}
            </>
          )
        }
      />

      <div className="p-8">
        {contact.anonymiseLe ? (
          // Lot I6 : une fiche anonymisée ne se restaure pas — il n'y a plus
          // personne derrière (le service refuse aussi).
          <div
            role="status"
            data-contact-anonymise
            className="mb-6 flex items-start gap-3 rounded-xl border border-bordure bg-surface-basse px-5 py-4"
          >
            <ShieldOff className="mt-0.5 size-5 shrink-0 text-texte-doux" />
            <div>
              <p className="text-sm font-semibold text-texte">Contact anonymisé le {formaterDate(contact.anonymiseLe)}</p>
              <p className="mt-1 text-xs leading-relaxed text-texte-doux">
                Son identité, ses coordonnées et les textes qui le concernaient ont été effacés (RGPD).
                La fiche reste pour que les chiffres restent justes ; elle ne se restaure pas.
              </p>
            </div>
            <div className="ml-auto">
              <SuppressionDeLaFiche objet="CONTACT" id={contact.id} redirectionApres="/comptes" />
            </div>
          </div>
        ) : contact.archiveLe ? (
          <BandeauArchive
            className="mb-6"
            archiveLe={contact.archiveLe}
            archivePar={contact.archivePar}
            restaurer={restaurerContact.bind(null, contact.id)}
            suppression={<SuppressionDeLaFiche objet="CONTACT" id={contact.id} redirectionApres="/comptes" />}
          />
        ) : null}

        {/* ------------------------------------------------------------------ */}
        {/*  Avertissement RGPD, en tête et impossible à manquer                */}
        {/* ------------------------------------------------------------------ */}
        {contact.optOut ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-doux px-5 py-4"
          >
            <ShieldOff className="mt-0.5 size-5 shrink-0 text-danger" />
            <div>
              <p className="text-sm font-semibold text-danger">
                Cette personne s&apos;est opposée au démarchage
              </p>
              <p className="mt-1 text-xs leading-relaxed text-texte-doux">
                Opposition enregistrée le {formaterDate(contact.optOutLe)}. Aucun email
                ni appel de prospection ne doit lui être adressé, et elle est exclue
                automatiquement de toutes les listes de campagne.
              </p>
            </div>
          </div>
        ) : null}

        {/* Lot 14 : l'opposition prime — un opposé n'a pas de « suivi par ». */}
        {reservation && !contact.optOut && !contact.archiveLe ? (
          <BandeauReservation contactId={contact.id} {...reservation} />
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* ---------------------------------------------------------------- */}
          {/*  Colonne principale                                              */}
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-6 lg:col-span-2">
            {/* --- Coordonnées --- */}
            <Carte>
              <EnTeteCarte titre="Coordonnées" />
              <div className="grid gap-2 p-5 sm:grid-cols-2">
                <BlocContact
                  icone={<Mail className="size-4" />}
                  libelle="Email professionnel"
                  valeur={contact.email}
                  href={contact.email ? `mailto:${contact.email}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Mail className="size-4" />}
                  libelle="Email secondaire"
                  valeur={contact.emailPerso}
                  href={contact.emailPerso ? `mailto:${contact.emailPerso}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Phone className="size-4" />}
                  libelle="Téléphone fixe"
                  valeur={contact.telephone}
                  href={contact.telephone ? `tel:${contact.telephone.replace(/\s/g, "")}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Smartphone className="size-4" />}
                  libelle="Mobile"
                  valeur={contact.mobile}
                  href={contact.mobile ? `tel:${contact.mobile.replace(/\s/g, "")}` : null}
                  bloque={contact.optOut}
                />
                {/* Correctif « import des panels » : distingué seulement quand le
                    fichier d'origine disait « Perso : … / Pro : … ». */}
                {contact.mobilePerso ? (
                  <BlocContact
                    icone={<Smartphone className="size-4" />}
                    libelle="Mobile personnel"
                    valeur={contact.mobilePerso}
                    href={`tel:${contact.mobilePerso.replace(/\s/g, "")}`}
                    bloque={contact.optOut}
                  />
                ) : null}
                {surPlace ? (
                  <div className="flex items-center gap-3 rounded-lg px-2 py-2" data-linkedin-sur-place="">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
                      <IconeLinkedin className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-texte-faible">LinkedIn</span>
                      <CelluleSurPlace
                        valeur={contact.linkedinUrl}
                        genre="url"
                        libelle={`LinkedIn de ${nomContact}`}
                        modifiable
                        affichage={
                          contact.linkedinUrl ? (
                            <a href={contact.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-marque-texte hover:text-marque-texte-fort">
                              Voir le profil
                            </a>
                          ) : undefined
                        }
                        enregistrer={champSurPlace("linkedinUrl")}
                      />
                    </span>
                  </div>
                ) : (
                  <BlocContact
                    icone={<IconeLinkedin className="size-4" />}
                    libelle="LinkedIn"
                    valeur={contact.linkedinUrl ? "Voir le profil" : null}
                    href={contact.linkedinUrl}
                    externe
                  />
                )}
              </div>
              {/* Le « x » de FullEnrich : on le garde pour ne pas repayer de
                  crédits sur la même personne. */}
              {contact.enrichiSansResultatLe ? (
                <p className="border-t border-bordure px-5 py-3 text-xs text-texte-doux">
                  Enrichissement FullEnrich tenté sans résultat le{" "}
                  {formaterDate(contact.enrichiSansResultatLe)}.
                </p>
              ) : null}
            </Carte>

            {/* --- Organigramme --- */}
            <Carte>
              <EnTeteCarte
                titre="Position hiérarchique"
                sousTitre="Reconstituée à partir du champ « Reporte à » de chaque contact"
              />
              <div className="p-5">
                {!contact.manager && contact.equipe.length === 0 ? (
                  <EtatVide
                    icone={<UserRound className="size-5" />}
                    titre="Aucun lien hiérarchique renseigné"
                    description="Renseignez le champ « Reporte à » pour commencer à cartographier la ligne de décision chez ce client."
                    action={!contact.archiveLe ? <ActionEtatVide href={`/contacts/${contact.id}/modifier`}>Renseigner « Reporte à »</ActionEtatVide> : undefined}
                  />
                ) : (
                  <div className="space-y-1">
                    {/* Niveau supérieur */}
                    {contact.manager ? (
                      <NoeudOrganigramme
                        id={contact.manager.id}
                        nom={nomComplet(contact.manager.prenom, contact.manager.nom)}
                        poste={contact.manager.intitulePoste}
                        role="Manager"
                        niveau={0}
                      />
                    ) : null}

                    {/* La personne courante */}
                    <NoeudOrganigramme
                      nom={nomComplet(contact.prenom, contact.nom)}
                      poste={contact.intitulePoste}
                      role="Ce contact"
                      niveau={contact.manager ? 1 : 0}
                      courant
                    />

                    {/* Subordonnés directs */}
                    {contact.equipe.map((membre) => (
                      <NoeudOrganigramme
                        key={membre.id}
                        id={membre.id}
                        nom={nomComplet(membre.prenom, membre.nom)}
                        poste={membre.intitulePoste}
                        role="Reporte à ce contact"
                        niveau={(contact.manager ? 1 : 0) + 1}
                      />
                    ))}
                  </div>
                )}
              </div>
            </Carte>

            {/* --- Journal des échanges --- */}
            <JournalActivite
              activites={contact.activites}
            modifiables={await echangesCorrigeables(contexte, contact.activites)}
            auteursPossibles={await auteursPossibles(contexte)}
              rattachements={{
                contactId: contact.id,
                compteId: contact.compte?.id,
              }}
              utilisateurs={utilisateurs}
              nombreArchives={contact._count.activites}
              lectureSeule={contact.archiveLe !== null}
              // La bulle d'actions (lot 10c) ouvre la saisie d'un rendez-vous.
              saisieInitiale={saisie === "RDV" || saisie === "APPEL" ? saisie : null}
              // 15/12/2026 : la transcription d'un appel Flunter, repliée.
              transcriptions
            />

            {/* --- Notes --- */}
            <Carte>
              <EnTeteCarte titre="Notes" />
              <div className="p-5">
                {contact.notes ? (
                  // `whitespace-pre-wrap` conserve les retours à la ligne saisis
                  // dans le champ, qui seraient sinon écrasés par le HTML.
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                    {contact.notes}
                  </p>
                ) : (
                  <p className="text-sm text-texte-faible">Aucune note pour l&apos;instant.</p>
                )}
              </div>
            </Carte>

            {/* --- Journal des modifications --- */}
            {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
          </div>

          {/* ---------------------------------------------------------------- */}
          {/*  Colonne latérale                                                */}
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-6">
            <RaccourcisFiche />
            {/* --- Tâches --- */}
            <Carte>
              <EnTeteCarte
                titre="À faire"
                sousTitre="Programmez une relance en consignant un échange."
                action={<LienArchives nombre={contact._count.taches} />}
              />
              <ListeTaches
                taches={contact.taches}
                masquerRattachement
                messageVide="Aucune relance programmée"
              />
            </Carte>

            {/* --- Entreprise --- */}
            <Carte>
              <EnTeteCarte titre="Entreprise" />
              <div className="p-5">
                {contact.compte ? (
                  <Link
                    href={`/comptes/${contact.compte.id}`}
                    className="group flex items-start gap-3"
                  >
                    <Avatar texte={contact.compte.nom.slice(0, 2).toUpperCase()} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-texte transition-colors group-hover:text-marque-texte">
                        {contact.compte.nom}
                      </p>
                      <p className="truncate text-xs text-texte-doux">
                        {contact.compte.secteur ?? "Secteur non renseigné"}
                        {contact.compte.ville ? ` · ${contact.compte.ville}` : ""}
                      </p>
                      <Badge
                        ton={lireReferentiel(STATUTS_COMPTE, contact.compte.statut).ton}
                        petit
                        className="mt-2"
                      >
                        {lireReferentiel(STATUTS_COMPTE, contact.compte.statut).libelle}
                      </Badge>
                    </div>
                  </Link>
                ) : (
                  <EtatVide
                    icone={<Building2 className="size-5" />}
                    titre="Non rattaché"
                    description="Rattachez ce contact à une entreprise pour l'intégrer aux organigrammes."
                    action={!contact.archiveLe ? <ActionEtatVide href={`/contacts/${contact.id}/modifier`}>Rattacher à une entreprise</ActionEtatVide> : undefined}
                  />
                )}
              </div>
            </Carte>

            {/* --- Qualification --- */}
            <Carte>
              <EnTeteCarte titre="Qualification" />
              <div className="divide-y divide-bordure px-5 py-1">
                {/* 11/12/2026 : UNE OU PLUSIEURS sociétés — c'est par elles
                    que le contact se voit. Elles ne suivent pas le compte. */}
                <LigneInfo libelle="Sociétés">
                  <SocietesContact
                    contactId={contact.id}
                    societes={contact.societes.map((societe) => societe.societeCode)}
                    choix={choixSocietes}
                    modifiable={surPlace}
                    libelle={`Sociétés de ${nomContact}`}
                  />
                </LigneInfo>
                <LigneInfo libelle="Séniorité">
                  {surPlace ? (
                    <SelecteurRapide
                      valeurInitiale={contact.seniorite ?? ""}
                      options={SENIORITES}
                      libelle={`Séniorité de ${nomContact}`}
                      enregistrer={champSurPlace("seniorite")}
                      invite="Séniorité à préciser"
                      largeur="w-[12rem]"
                    />
                  ) : contact.seniorite ? (
                    <Badge ton={seniorite.ton} petit>{seniorite.libelle}</Badge>
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Département">
                  {surPlace ? (
                    <CelluleSurPlace
                      valeur={contact.departement}
                      libelle={`Département de ${nomContact}`}
                      modifiable
                      enregistrer={champSurPlace("departement")}
                    />
                  ) : (
                    contact.departement ?? <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Code postal">
                  {surPlace ? (
                    <CelluleSurPlace
                      valeur={contact.codePostal}
                      libelle={`Code postal de ${nomContact}`}
                      modifiable
                      enregistrer={champSurPlace("codePostal")}
                    />
                  ) : (
                    contact.codePostal ?? <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Score ICP">
                  {contact.scoreIcp === null ? (
                    <Vide />
                  ) : (
                    <span className="font-semibold tabular-nums">{contact.scoreIcp} / 100</span>
                  )}
                </LigneInfo>
                <LigneInfo libelle="Propriétaire">
                  {contact.proprietaire
                    ? nomComplet(contact.proprietaire.prenom, contact.proprietaire.nom)
                    : <Vide />}
                </LigneInfo>
              </div>
            </Carte>

            {/* --- Flunter (10/12/2026) : le reflet de l'état du lead --- */}
            {flunter ? (
              <Carte data-flunter-contact="">
                <EnTeteCarte titre="Flunter" sousTitre="Repris à chaque import d'appels." />
                <div className="divide-y divide-bordure px-5 py-1">
                  <LigneInfo libelle="Statut du lead">{flunter.statut ?? <Vide />}</LigneInfo>
                  <LigneInfo libelle="Dernier résultat">
                    {flunter.dernierResultat ? <span data-resultat-flunter="">{flunter.dernierResultat}</span> : <Vide />}
                  </LigneInfo>
                  <LigneInfo libelle="Statut CRM">
                    <Badge petit ton={lireReferentiel(STATUTS_CONTACT, contact.statut).ton}>
                      {lireReferentiel(STATUTS_CONTACT, contact.statut).libelle}
                    </Badge>
                  </LigneInfo>
                  <LigneInfo libelle="Appels">
                    <span className="tabular-nums">{flunter.appels}</span>
                  </LigneInfo>
                  <LigneInfo libelle="Dernier appel">
                    {flunter.dernierAppelLe ? formaterDateHeure(flunter.dernierAppelLe) : <Vide />}
                  </LigneInfo>
                </div>
              </Carte>
            ) : null}

            {/* --- Étiquettes --- */}
            {contact.tags.length > 0 ? (
              <Carte>
                <EnTeteCarte titre="Étiquettes" />
                <div className="space-y-4 p-5">
                  {contact.tags.length > 0 ? (
                    <div>
                      <p className="label-vectio mb-2">Étiquettes</p>
                      <div className="flex flex-wrap gap-1.5">
                        {contact.tags.map(({ tag }) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-texte"
                            style={{
                              // Couleur libre choisie par l'utilisateur : elle ne
                              // peut pas venir d'un jeton de charte, d'où le style
                              // en ligne, limité à ce cas précis. Elle teinte la
                              // bordure et le fond, JAMAIS le texte (lot 11a) : un
                              // pastel choisi sur fond sombre tombait à 2,5:1 sur
                              // le fond clair. Le texte suit la charte.
                              borderColor: `${tag.couleur}88`,
                              backgroundColor: `${tag.couleur}1a`,
                            }}
                          >
                            {tag.nom}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                </div>
              </Carte>
            ) : null}

            {/* --- Listes de prospection, modifiables directement --- */}
            <Carte>
              <EnTeteCarte
                titre="Listes de prospection"
                sousTitre="Cochez pour ajouter ou retirer ce contact."
                action={
                  <Link
                    href="/listes/nouveau"
                    className="text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
                  >
                    Nouvelle liste
                  </Link>
                }
              />
              <div className="p-5">
                <GestionListes
                  contactId={contact.id}
                  optOut={contact.optOut}
                  archive={contact.archiveLe !== null}
                  listes={toutesLesListes.map((liste) => ({
                    ...liste,
                    present: contact.listes.some((l) => l.listeId === liste.id),
                  }))}
                />
              </div>
            </Carte>

            {/* --- Traçabilité RGPD --- */}
            <Carte>
              <EnTeteCarte
                titre="Origine de la donnée"
                sousTitre="Informations exigées par le RGPD"
              />
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Source">
                  <Badge ton={source.ton} petit title={source.aide}>
                    {source.libelle}
                  </Badge>
                </LigneInfo>
                <LigneInfo libelle="Collectée le">
                  {formaterDate(contact.dateCollecte)}
                </LigneInfo>
                {contact.importBatch ? (
                  <LigneInfo libelle="Fichier d'origine">
                    <Link
                      href={`/import/${contact.importBatch.id}`}
                      className="text-marque-texte transition-colors hover:text-marque-texte-fort"
                    >
                      {contact.importBatch.nomFichier}
                    </Link>
                  </LigneInfo>
                ) : null}
                <LigneInfo libelle="Créée le">
                  {formaterDateHeure(contact.creeLe)}
                </LigneInfo>
                <LigneInfo libelle="Modifiée le">
                  {formaterDateHeure(contact.modifieLe)}
                </LigneInfo>
                {conservation ? (
                  <LigneConservation conservation={conservation} />
                ) : null}
              </div>
              {conservation && !conservation.anonymiseLe ? (
                <div className="flex items-center justify-between gap-3 border-t border-bordure px-5 py-3">
                  <p className="text-xs leading-relaxed text-texte-doux">
                    {conservation.missionOuverte
                      ? "Interlocuteur d'une mission en cours : pas d'anonymisation tant qu'elle dure."
                      : "Droit à l'effacement : la personne peut le demander à tout moment."}
                  </p>
                  {conservation.missionOuverte ? null : (
                    <BoutonAnonymiserContact
                      contact={{ id: contact.id, nom: nomComplet(contact.prenom, contact.nom), optOut: contact.optOut }}
                      ceQuiEstEfface={CE_QUI_EST_EFFACE_CONTACT}
                      ceQuiReste={CE_QUI_RESTE_CONTACT}
                    />
                  )}
                </div>
              ) : null}
              {/* Droit d'accès (audit I7) : l'archive de tout ce que le CRM
                  détient sur la personne. Le service revérifie tout. */}
              {aLaPermission(contexte, "EXPORTER_DONNEES_PERSONNE") ? (
                <div className="border-t border-bordure px-5 py-3">
                  <BoutonExportPersonne genre="CONTACT" id={contact.id} />
                </div>
              ) : null}
            </Carte>
          </div>
        </div>
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
//  Composants locaux
// -----------------------------------------------------------------------------

/** Lot I6 : l'échéance de conservation, telle que la calcule le service. */
function LigneConservation({ conservation }: { conservation: ConservationDuContact }) {
  if (conservation.anonymiseLe) {
    return <LigneInfo libelle="Anonymisé le">{formaterDate(conservation.anonymiseLe)}</LigneInfo>;
  }
  const { depart } = conservation;
  const origine = !depart
    ? "pas d'échéance pendant une mission en cours"
    : depart.nature === "ECHANGE"
      ? `dernier échange venu de lui le ${formaterDate(depart.le)}`
      : depart.nature === "FIN_MISSION"
        ? `fin de mission le ${formaterDate(depart.le)}`
        : `collecté le ${formaterDate(depart.le)}, jamais répondu`;
  return (
    <LigneInfo libelle="Conservation">
      <span className="flex flex-col items-end gap-0.5 text-right" data-conservation-contact={conservation.etat}>
        <span>
          {conservation.fin ? `jusqu'au ${formaterDate(conservation.fin)}` : "sans échéance"}
          {conservation.etat === "ECHUE" ? " — échue" : conservation.etat === "BIENTOT" ? " — bientôt" : ""}
        </span>
        <span className="text-xs text-texte-faible">
          {conservation.dureeMois} mois · {origine}
          {conservation.prolongation ? ` · prolongée : ${conservation.prolongation.motif ?? "sans motif"}` : ""}
        </span>
      </span>
    </LigneInfo>
  );
}

/** Ligne de coordonnée cliquable (mail, téléphone, LinkedIn). */
function BlocContact({
  icone,
  libelle,
  valeur,
  href,
  externe,
  bloque,
}: {
  icone: React.ReactNode;
  libelle: string;
  valeur: string | null;
  href?: string | null;
  externe?: boolean;
  bloque?: boolean;
}) {
  const contenu = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-texte-faible">{libelle}</span>
        <span className="block truncate text-sm text-texte">
          {valeur ?? <span className="text-texte-faible">Non renseigné</span>}
        </span>
      </span>
      {href && !bloque ? (
        <ArrowUpRight className="ml-auto size-3.5 shrink-0 text-texte-faible opacity-0 transition-opacity group-hover:opacity-100" />
      ) : null}
    </>
  );

  if (!valeur || !href || bloque) {
    return (
      <div
        title={bloque ? "Contact en opposition RGPD : ne pas démarcher" : undefined}
        className="flex items-center gap-3 rounded-lg px-2 py-2 opacity-60"
      >
        {contenu}
      </div>
    );
  }

  return (
    <a
      href={href}
      target={externe ? "_blank" : undefined}
      rel={externe ? "noopener noreferrer" : undefined}
      className="group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-survol"
    >
      {contenu}
    </a>
  );
}

/**
 * Nœud de l'organigramme. Le décalage horizontal encode le niveau hiérarchique,
 * ce qui rend la lecture immédiate sans avoir à dessiner un vrai arbre.
 */
function NoeudOrganigramme({
  id,
  nom,
  poste,
  role,
  niveau,
  courant,
}: {
  id?: string;
  nom: string;
  poste?: string | null;
  role: string;
  niveau: number;
  courant?: boolean;
}) {
  const contenu = (
    <div
      className={
        courant
          ? "flex items-center gap-3 rounded-lg border border-marque/35 bg-marque/10 px-3 py-2.5"
          : "flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
      }
    >
      <Avatar texte={initiales(...nom.split(" "))} taille="sm" />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm ${courant ? "font-semibold text-texte" : "text-texte"}`}>
          {nom}
        </p>
        <p className="truncate text-xs text-texte-doux">{poste ?? "Poste non renseigné"}</p>
      </div>
      <span className="label-vectio shrink-0 text-xs">{role}</span>
    </div>
  );

  return (
    <div className="flex items-center gap-1" style={{ paddingLeft: `${niveau * 24}px` }}>
      {niveau > 0 ? (
        <CornerDownRight className="size-3.5 shrink-0 text-texte-faible" />
      ) : null}
      <div className="min-w-0 flex-1">
        {id ? (
          <Link href={`/contacts/${id}`} className="block">
            {contenu}
          </Link>
        ) : (
          contenu
        )}
      </div>
    </div>
  );
}
