/**
 * =============================================================================
 *  Fiche compte
 * =============================================================================
 *  Deux cartographies y sont présentées :
 *    1. la structure du GROUPE (maison-mère, entité courante, filiales) ;
 *    2. la structure HUMAINE (contacts, regroupés par ligne hiérarchique).
 * =============================================================================
 */

import { AnnuaireCompte } from "@/app/comptes/[id]/annuaire-compte";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Globe,
  MapPin,
  Users,
  Network,
  Building2,
  CornerDownRight,
  ShieldOff,
  Target,
  Phone,
} from "lucide-react";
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
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import { JournalActivite } from "@/components/activite/journal-activite";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerCompte } from "@/app/comptes/actions";
import { infosEntite, lireEntite } from "@/lib/entite";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { ReclamationsDeLaFiche } from "@/components/qualite/liste-reclamations";
import { SatisfactionDuCompte } from "@/components/qualite/sections-suivi";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireFicheCompte, lireResumeCompte, type FicheCompte as DonneesFiche, type ResumeCompte } from "@/lib/services/comptes";
import { listerAccesDuCompte, personnesAQuiPartager } from "@/lib/services/acces-comptes";
import { CaseClientHistorique } from "@/app/comptes/[id]/case-client-historique";
import { CaseMarchesPublics } from "@/app/comptes/[id]/case-marches-publics";
import { CaseReferenceCitable } from "@/app/comptes/[id]/case-reference-citable";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireContratsClient } from "@/lib/services/contrats";
import { ContratsClient } from "@/components/contrats/contrats-client";
import { referenceDeFiche, PREFIXES_REFERENCE } from "@/lib/plan-classement";
import { lireCartographie, lireScoreCompte } from "@/lib/services/intelligence-compte";
import { ScoreDuCompte } from "@/components/intelligence/score-du-compte";
import { AssistantCompte } from "@/app/comptes/[id]/assistant-compte";
import { iaAutorisee } from "@/lib/services/ia";
import { CartographieCompte } from "@/app/comptes/[id]/cartographie-compte";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { PartagerCompte, Revoquer } from "@/app/acces/decision-acces";
import { listerCollaborateursAQuiAttribuer } from "@/lib/services/perimetre";
import { aLaPermission, peutReattribuer } from "@/lib/services/droits";
import { BoutonAttribution } from "@/app/comptes/attribution";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterValeurIndicateur } from "@/lib/rythme";
import {
  STATUTS_COMPTE,
  TYPES_COMPTE,
  STATUTS_CONTACT,
  STATUTS_BESOIN,
  SENIORITES,
  PRIORITES,
  TYPES_ACTIVITE,
  libelle,
  lireReferentiel,
} from "@/lib/referentiels";
import {
  cn,
  domaineLisible,
  formaterDate,
  formaterDateHeure,
  formaterNombre,
  initiales,
  nomComplet,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Les onglets de la fiche (lot 10c, maquette FicheCompte.dc.html). */
const ONGLETS = [
  { valeur: "apercu", libelle: "Vue d'ensemble" },
  { valeur: "organigramme", libelle: "Organigramme" },
  { valeur: "besoins", libelle: "Besoins" },
  { valeur: "missions", libelle: "Missions" },
  { valeur: "echanges", libelle: "Échanges et tâches" },
  { valeur: "informations", libelle: "Informations" },
] as const;
type Onglet = (typeof ONGLETS)[number]["valeur"];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const fiche = await lireFicheCompte(id, {}, await contexteLecture());
  return { title: fiche.succes ? fiche.donnees.nom : "Compte introuvable" };
}

export default async function FicheCompte({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archives?: string; onglet?: string; saisie?: string }>;
}) {
  const { id } = await params;
  const { onglet: ongletDemande, saisie } = await searchParams;
  // LOT 10c : la fiche se lit par onglets. Une valeur inconnue ramène à la vue
  // d'ensemble plutôt qu'à une page vide.
  // Lot « Intelligence de compte » : allumée, l'onglet « Organigramme »
  // devient la CARTOGRAPHIE du compte, et s'adresse aussi par ce nom.
  const intelligence = fonctionActive("INTELLIGENCE_COMPTE");
  const ongletLu = ongletDemande === "cartographie" ? "organigramme" : ongletDemande;
  const onglet = ONGLETS.some((o) => o.valeur === ongletLu) ? (ongletLu as Onglet) : "apercu";

  // Échanges et tâches archivés : masqués, sauf demande explicite
  // (?archives=tous). Ce que « archives » recouvre exactement est décidé par
  // le service, pas ici.
  const afficherArchives = (await searchParams).archives === "tous";

  const contexte = await contexteLecture();
  const peutAttribuer = peutReattribuer(contexte);
  const [fiche, utilisateurs, journal, collaborateurs, resume, carte, score] = await Promise.all([
    lireFicheCompte(id, { archives: afficherArchives }, contexte),
    listerOptionsUtilisateurs(),
    lireJournalReserve("COMPTE", id, contexte),
    // On n'interroge pas la base pour une liste qu'on n'affichera pas.
    peutAttribuer ? listerCollaborateursAQuiAttribuer(contexte) : Promise.resolve([]),
    lireResumeCompte(id, contexte),
    // La carte ne se lit que pour son onglet : elle relit tout le groupe.
    intelligence && onglet === "organigramme" ? lireCartographie(id, contexte) : Promise.resolve(null),
    intelligence && onglet === "organigramme" ? lireScoreCompte(id, contexte) : Promise.resolve(null),
  ]);

  // UN COMPTE D'UNE AUTRE SOCIÉTÉ (lot 9d, règle 32) : on dit chez qui il est
  // ouvert, et on offre de demander l'accès — rien d'autre. Toute autre
  // barrière est dans le service ; le « page introuvable » n'est qu'une
  // politesse pour le navigateur.
  if (!fiche.succes) {
    if (!fiche.compteDejaOuvert) notFound();
    return (
      <>
        <EnTetePage
          filAriane={[{ libelle: "Comptes", href: "/comptes" }, { libelle: "Autre société" }]}
          titre="Compte d'une autre société"
          sousTitre="Ses contacts, ses affaires et son historique appartiennent à sa société. Un Founder peut vous l'ouvrir."
        />
        <div className="max-w-2xl px-8 py-6">
          <DemanderAcces compteId={fiche.compteDejaOuvert.id} phrase={fiche.compteDejaOuvert.phrase} />
        </div>
      </>
    );
  }
  const compte = fiche.donnees;
  // Les accès partagés de ce compte, pour qui voit le compte par sa société
  // et peut l'ouvrir à d'autres : le service rend une liste vide aux autres.
  // Lot 11b : les contrats du client ne se lisent que pour leur onglet.
  const [accesDuCompte, aQuiPartager, contratsClient] = await Promise.all([
    listerAccesDuCompte(compte.id, contexte),
    personnesAQuiPartager(compte.id, contexte),
    fonctionActive("CONTRATS_VIGILANCE") && onglet === "informations" ? lireContratsClient(compte.id, contexte) : null,
  ]);

  const statut = lireReferentiel(STATUTS_COMPTE, compte.statut);
  const type = lireReferentiel(TYPES_COMPTE, compte.typeCompte);
  // « Référence citable » (aide à l'appel) : un client seulement — le D+ pose
  // le statut client —, cochée par son porteur ou avec la permission. Le
  // service revérifie tout (règle 15).
  const estClient = compte.dejaClientAvantCrm || compte.statut.startsWith("CLIENT");
  const referenceCitableVisible = fonctionActive("AIDE_APPEL") && estClient;
  const referenceCitableModifiable =
    !compte.archiveLe && (compte.proprietaireId === contexte.utilisateurId || aLaPermission(contexte, "DECLARER_REFERENCE_CITABLE"));

  /**
   * Sépare les contacts en deux groupes : ceux dont le manager n'est pas
   * lui-même dans ce compte (les « racines »), et les autres. Cela permet
   * d'afficher un arbre à deux niveaux sans requête supplémentaire.
   */
  const identifiantsInternes = new Set(compte.contacts.map((c) => c.id));
  const racines = compte.contacts.filter(
    (c) => !c.managerId || !identifiantsInternes.has(c.managerId),
  );
  const subordonnesPar = new Map<string, typeof compte.contacts>();
  for (const contact of compte.contacts) {
    if (contact.managerId && identifiantsInternes.has(contact.managerId)) {
      const existants = subordonnesPar.get(contact.managerId) ?? [];
      existants.push(contact);
      subordonnesPar.set(contact.managerId, existants);
    }
  }

  const blocInterlocuteurs = (
    <>
          {/* --- Cartographie des interlocuteurs --- */}
          <Carte>
            <EnTeteCarte
              titre="Interlocuteurs"
              sousTitre={
                /* « 0 contact identifié » au-dessus de « ils sont suivis par
                   une autre équipe » se contredisait : le sous-titre compte ce
                   qu'on montre, il doit donc dire ce qu'il ne montre pas. */
                compte.contactsHorsPerimetre > 0
                  ? `${formaterNombre(compte.contacts.length)} dans votre périmètre, ${formaterNombre(compte.contactsHorsPerimetre)} suivi(s) par une autre équipe`
                  : `${formaterNombre(compte.contacts.length)} contact${compte.contacts.length > 1 ? "s" : ""} identifié${compte.contacts.length > 1 ? "s" : ""}, organisés par ligne hiérarchique`
              }
              action={
                compte.contacts.length > 0 ? (
                  <Link
                    href={`/comptes?onglet=contacts&compte=${compte.id}`}
                    className="text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
                  >
                    Vue tableau
                  </Link>
                ) : null
              }
            />
            <div className="p-5">
              {compte.contacts.length === 0 ? (
                <EtatVide
                  icone={<Users className="size-5" />}
                  titre={
                    compte.contactsHorsPerimetre > 0
                      ? "Aucun interlocuteur dans votre périmètre"
                      : "Aucun contact identifié"
                  }
                  description={
                    compte.contactsHorsPerimetre > 0
                      ? "Cette entreprise a des interlocuteurs connus, mais ils sont suivis par une autre équipe. Dire « aucun contact » serait faux, et quelqu'un rappellerait ce client pour rien."
                      : "Ajoutez les interlocuteurs de cette entreprise pour construire la cartographie de décision."
                  }
                  action={
                    compte.archiveLe ? undefined : (
                      <ActionEtatVide href={`/contacts/nouveau?compte=${compte.id}`}>
                        Ajouter un contact
                      </ActionEtatVide>
                      
                    )
                  }
                />
              ) : (
                <ul className="space-y-1.5">
                  {racines.map((contact) => (
                    <li key={contact.id}>
                      <CarteContact contact={contact} />
                      {/* Un seul niveau d'imbrication est affiché : au-delà, la
                          lecture devient illisible dans une colonne étroite. */}
                      {(subordonnesPar.get(contact.id) ?? []).length > 0 ? (
                        <ul className="mt-1.5 space-y-1.5 pl-6">
                          {subordonnesPar.get(contact.id)!.map((subordonne) => (
                            <li key={subordonne.id} className="flex items-start gap-1.5">
                              <CornerDownRight className="mt-3.5 size-3.5 shrink-0 text-texte-faible" />
                              <div className="min-w-0 flex-1">
                                <CarteContact contact={subordonne} />
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              {compte.contacts.length > 0 && compte.contactsHorsPerimetre > 0 ? (
                <p className="mt-4 border-t border-bordure pt-4 text-xs text-texte-faible">
                  {compte.contactsHorsPerimetre} autre(s) interlocuteur(s) de cette
                  entreprise sont suivis par une autre équipe.
                </p>
              ) : null}
            </div>
          </Carte>
    </>
  );
  const blocBesoins = (
    <>
          {/* --- Besoins du compte --- */}
          <Carte>
            <EnTeteCarte
              titre="Besoins en cours"
              sousTitre="Les recherches de profils exprimées par ce client"
              action={
                compte.archiveLe ? undefined : (
                  <Link
                    href={`/besoins/nouveau?compte=${compte.id}`}
                    className="text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
                  >
                    Ajouter
                  </Link>
                )
              }
            />
            {compte.besoins.length === 0 ? (
              <EtatVide
                icone={<Target className="size-5" />}
                titre={
                  compte.besoinsHorsPerimetre > 0
                    ? "Aucun besoin dans votre périmètre"
                    : "Aucun besoin enregistré"
                }
                description={
                  compte.besoinsHorsPerimetre > 0
                    ? "Ce compte a des besoins en cours, mais ils sont suivis par une autre équipe. Dire « aucun besoin » serait faux, et quelqu'un rappellerait ce client pour rien."
                    : "Dès qu'un interlocuteur évoque une recherche de profil, enregistrez-la : c'est le point de départ d'une mission."
                }
                action={compte.besoinsHorsPerimetre === 0 && !compte.archiveLe ? <ActionEtatVide href={`/besoins/nouveau?compte=${compte.id}`}>Créer un besoin</ActionEtatVide> : undefined}
              />
            ) : (
              <ul className="divide-y divide-bordure">
                {compte.besoins.map((besoin) => {
                  const statutBesoin = lireReferentiel(STATUTS_BESOIN, besoin.statut);
                  const prioriteBesoin = lireReferentiel(PRIORITES, besoin.priorite);
                  return (
                    <li key={besoin.id}>
                      <Link
                        href={`/besoins/${besoin.id}`}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5 transition-colors hover:bg-survol"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-texte">
                            {besoin.titre}
                          </p>
                          <p className="text-xs text-texte-doux tabular-nums">
                            {besoin.tjmMin || besoin.tjmMax
                              ? `${besoin.tjmMin ?? "?"}–${besoin.tjmMax ?? "?"} €/j`
                              : "TJM non précisé"}
                          </p>
                        </div>
                        {/* Un compte est partagé par le groupe : ses besoins
                            peuvent relever de l'une ou l'autre entité. */}
                        <Badge ton={infosEntite(lireEntite(besoin.entite)).ton} petit>
                          {infosEntite(lireEntite(besoin.entite)).baseline}
                        </Badge>
                        {besoin.priorite !== "NORMALE" ? (
                          <Badge ton={prioriteBesoin.ton} petit>
                            {prioriteBesoin.libelle}
                          </Badge>
                        ) : null}
                        <Badge ton={statutBesoin.ton} petit title={statutBesoin.aide}>
                          {statutBesoin.libelle}
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* Un compte est partagé, ses besoins sont cloisonnés : ce qui
                n'est pas montré est annoncé, sinon la fiche mentirait par
                omission. */}
            {compte.besoins.length > 0 && compte.besoinsHorsPerimetre > 0 ? (
              <p className="border-t border-bordure px-5 py-3 text-xs leading-relaxed text-texte-faible">
                {compte.besoinsHorsPerimetre} autre(s) besoin(s) de ce compte sont suivis par une
                autre équipe : ils ne vous sont pas accessibles.
              </p>
            ) : null}
          </Carte>
    </>
  );
  const blocEchanges = (
    <>
          {/* --- Journal des échanges --- */}
          <JournalActivite
            activites={compte.activites}
            rattachements={{ compteId: compte.id }}
            utilisateurs={utilisateurs}
            titre="Historique des échanges du compte"
            saisieInitiale={saisie === "RDV" || saisie === "APPEL" ? saisie : null}
            nombreArchives={compte._count.activites}
            lectureSeule={compte.archiveLe !== null}
          />
    </>
  );
  const blocNotes = (
    <>
          {/* --- Notes --- */}
          <Carte>
            <EnTeteCarte titre="Notes" />
            <div className="p-5">
              {compte.notes ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {compte.notes}
                </p>
              ) : (
                <p className="text-sm text-texte-faible">Aucune note pour l&apos;instant.</p>
              )}
            </div>
          </Carte>
    </>
  );
  const blocAcces = (
    <>
          {/* --- Accès partagés (lot 9d, règle 32) --- */}
          {aQuiPartager.length > 0 || accesDuCompte.length > 0 ? (
            <Carte>
              <EnTeteCarte
                titre="Accès partagés"
                sousTitre="Ouvrir ce compte à quelqu'un d'une autre société : ses contacts, échanges, tâches, besoins et missions en cours — jamais leurs chiffres."
              />
              <div className="space-y-4 border-t border-bordure p-5">
                {accesDuCompte.length > 0 ? (
                  <ul className="space-y-2 text-sm">
                    {accesDuCompte.map((acces) => (
                      <li key={acces.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {acces.utilisateur.prenom} {acces.utilisateur.nom}{" "}
                          <span className="text-xs text-texte-faible">
                            {acces.statut === "DEMANDE"
                              ? "· demande en attente (à décider dans « Demandes d'accès »)"
                              : `· ${acces.niveau === "ECRITURE" ? "lecture et écriture" : "lecture seule"}${
                                  acces.expireLe ? ` jusqu'au ${acces.expireLe.toLocaleDateString("fr-FR")}` : ""
                                }`}
                          </span>
                        </span>
                        {acces.statut === "ACCORDE" ? <Revoquer id={acces.id} /> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {aQuiPartager.length > 0 ? (
                  <PartagerCompte compteId={compte.id} personnes={aQuiPartager} />
                ) : null}
              </div>
            </Carte>
          ) : null}
    </>
  );
  const blocJournalModifs = (
    <>
          {/* --- Journal des modifications --- */}
          {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
    </>
  );
  const blocTaches = (
    <>
          {/* --- Tâches --- */}
          <Carte>
            <EnTeteCarte
              titre="À faire sur ce compte"
              action={<LienArchives nombre={compte._count.taches} />}
            />
            <ListeTaches
              taches={compte.taches}
              messageVide="Aucune tâche en cours"
            />
          </Carte>
    </>
  );
  const blocStructure = (
    <>
          {/* --- Structure du groupe --- */}
          {compte.compteParent || compte.filiales.length > 0 ? (
            <Carte>
              <EnTeteCarte
                titre="Structure du groupe"
                sousTitre="Maison-mère et filiales rattachées"
              />
              <div className="space-y-1.5 p-5">
                {compte.compteParent ? (
                  <NoeudCompte
                    id={compte.compteParent.id}
                    nom={compte.compteParent.nom}
                    statut={compte.compteParent.statut}
                    role="Maison-mère"
                  />
                ) : null}

                <div style={{ paddingLeft: compte.compteParent ? "20px" : "0" }}>
                  <NoeudCompte nom={compte.nom} statut={compte.statut} role="Ici" courant />
                </div>

                {compte.filiales.map((filiale) => (
                  <div
                    key={filiale.id}
                    style={{ paddingLeft: compte.compteParent ? "40px" : "20px" }}
                  >
                    <NoeudCompte
                      id={filiale.id}
                      nom={filiale.nom}
                      statut={filiale.statut}
                      role={`${filiale._count.contacts} contact${filiale._count.contacts > 1 ? "s" : ""}`}
                    />
                  </div>
                ))}
              </div>
            </Carte>
          ) : (
            <Carte>
              <EnTeteCarte titre="Structure du groupe" />
              <EtatVide
                icone={<Network className="size-5" />}
                titre="Entité indépendante"
                description="Renseignez une maison-mère, ou rattachez d'autres entreprises à celle-ci, pour construire l'organigramme du groupe."
                action={!compte.archiveLe ? <ActionEtatVide href={`/comptes/${compte.id}/modifier`}>Renseigner la maison-mère</ActionEtatVide> : undefined}
              />
            </Carte>
          )}
    </>
  );
  const blocInformations = (
    <>
          {/* --- Informations --- */}
          <Carte>
            <EnTeteCarte titre="Informations" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Site web">
                {compte.siteWeb ? (
                  <a
                    href={compte.siteWeb}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-marque-texte transition-colors hover:text-marque-texte-fort"
                  >
                    <Globe className="size-3.5" />
                    {domaineLisible(compte.siteWeb)}
                  </a>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="LinkedIn">
                {compte.linkedinUrl ? (
                  <a
                    href={compte.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-marque-texte transition-colors hover:text-marque-texte-fort"
                  >
                    <IconeLinkedin className="size-3.5" />
                    Page entreprise
                  </a>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="SIREN">{compte.siren ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Effectif">
                {compte.effectif ? `${compte.effectif} salariés` : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Chiffre d'affaires">
                {compte.chiffreAffaires ?? <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Adresse">
                {compte.adresse || compte.ville ? (
                  <span className="inline-flex items-start gap-1.5">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-texte-faible" />
                    <span>
                      {compte.adresse ? (
                        <>
                          {compte.adresse}
                          <br />
                        </>
                      ) : null}
                      {[compte.codePostal, compte.ville].filter(Boolean).join(" ")}
                      {compte.pays ? `, ${compte.pays}` : ""}
                    </span>
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Propriétaire">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {compte.proprietaire ? (
                    nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom)
                  ) : (
                    <Vide />
                  )}
                  {/* ICI, ET NON DANS L'EN-TÊTE DE PAGE : c'est la ligne qu'on
                      lit pour savoir qui suit le compte, donc celle d'où l'on
                      veut le confier. Et le <header> de `EnTetePage` porte
                      `overflow-hidden` — le panneau y était purement et
                      simplement coupé, ce que seul l'écran dit.

                      L'ATTRIBUTION N'EST PROPOSÉE QU'À QUI PEUT RÉPARTIR, et
                      seulement s'il a quelqu'un à qui confier la fiche. Le
                      service revérifie (règle 15) : cacher un bouton ne
                      protège rien, mais un bouton offert à qui ne peut pas
                      s'en servir est un bouton qui ment. */}
                  {peutAttribuer && collaborateurs.length > 0 && !compte.archiveLe ? (
                    <BoutonAttribution
                      compteId={compte.id}
                      nom={compte.nom}
                      collaborateurs={collaborateurs}
                    />
                  ) : null}
                </span>
              </LigneInfo>
              {/* Lot 10a : un client d'avant le CRM n'a aucun D+ ici ; cette
                  case fait étiqueter ses rendez-vous « client ». */}
              <LigneInfo libelle="Déjà client avant le CRM">
                <CaseClientHistorique
                  compteId={compte.id}
                  coche={compte.dejaClientAvantCrm}
                  modifiable={!compte.archiveLe && aLaPermission(contexte, "DECLARER_CLIENT_HISTORIQUE")}
                />
              </LigneInfo>
              {/* Aide à l'appel : un client coché peut être NOMMÉ à un prospect
                  du même secteur. Le porteur du compte ou la permission. */}
              {referenceCitableVisible ? (
                <LigneInfo libelle="Référence citable">
                  <CaseReferenceCitable compteId={compte.id} coche={compte.referenceCitable} modifiable={referenceCitableModifiable} />
                </LigneInfo>
              ) : null}
              {/* Lot « Intelligence de compte » : un compte public s'achète par
                  appel d'offres — il sort du classement, sauf exception. */}
              {fonctionActive("INTELLIGENCE_COMPTE") ? (
                <>
                  <LigneInfo libelle="Secteur public ou marchés publics">
                    <CaseMarchesPublics
                      compteId={compte.id}
                      champ="marchesPublics"
                      coche={compte.marchesPublics}
                      modifiable={!compte.archiveLe && aLaPermission(contexte, "PROSPECTION_MODIFIER")}
                    />
                  </LigneInfo>
                  {compte.marchesPublics ? (
                    <LigneInfo libelle="Exception : à travailler quand même">
                      <CaseMarchesPublics
                        compteId={compte.id}
                        champ="exceptionMarchesPublics"
                        coche={compte.exceptionMarchesPublics}
                        modifiable={!compte.archiveLe && aLaPermission(contexte, "PROSPECTION_MODIFIER")}
                      />
                    </LigneInfo>
                  ) : null}
                </>
              ) : null}
              <LigneInfo libelle="Modifié le">
                {formaterDateHeure(compte.modifieLe)}
              </LigneInfo>
            </div>
          </Carte>
    </>
  );
  const blocEtiquettes = (
    <>
          {/* --- Étiquettes --- */}
          {compte.tags.length > 0 ? (
            <Carte>
              <EnTeteCarte titre="Étiquettes" />
              <div className="flex flex-wrap gap-1.5 p-5">
                {compte.tags.map(({ tag }) => (
                  <span
                    key={tag.id}
                    className="inline-flex items-center rounded-full border px-2.5 py-1 text-xs text-texte"
                    style={{
                      // Le texte suit la charte, la couleur choisie teinte la
                      // bordure et le fond (lot 11a, voir la fiche contact).
                      borderColor: `${tag.couleur}88`,
                      backgroundColor: `${tag.couleur}1a`,
                    }}
                  >
                    {tag.nom}
                  </span>
                ))}
              </div>
            </Carte>
          ) : null}
    </>
  );

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Comptes", href: "/comptes" }, { libelle: compte.nom }]}
        titre={
          <span className="flex items-center gap-3">
            <Avatar texte={compte.nom.slice(0, 2).toUpperCase()} taille="lg" />
            {compte.nom}
          </span>
        }
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={statut.ton} petit title={statut.aide}>
              {statut.libelle}
            </Badge>
            <Badge ton={type.ton} petit title={type.aide}>
              {type.libelle}
            </Badge>
            {compte.secteur ? <span>{compte.secteur}</span> : null}
            {compte.codeNaf ? <span>NAF {compte.codeNaf}</span> : null}
          </span>
        }
        actions={
          <>
            {/* La préparation est une LECTURE : elle reste offerte sur une
                fiche archivée, où tout le reste est refusé. */}
            <BoutonLien href={`/comptes/${compte.id}/preparation`}>
              Préparer un rendez-vous
            </BoutonLien>
            {/* Une fiche archivée est en lecture seule : aucune action d'écriture.
                BOUTONS QUI SAUTENT AUX YEUX (08/12/2026) : l'action principale
                est le geste attendu — un nouveau besoin chez un CLIENT, un
                appel chez un prospect —, en bleu, la dernière à droite ;
                « Modifier » passe en secondaire. « Noter un appel » OUVRE LE
                MODE APPEL sur ce compte (lot 10c). */}
            {compte.archiveLe ? null : (
            <>
              {estClient ? (
                <BoutonLien href={`/prospection/appel?compte=${compte.id}&statut=TOUS`}>
                  <Phone aria-hidden className="size-4" />
                  Noter un appel
                </BoutonLien>
              ) : (
                <BoutonLien href={`/besoins/nouveau?compte=${compte.id}`}>
                  Nouveau besoin
                </BoutonLien>
              )}
              <BoutonLien href={`/contacts/nouveau?compte=${compte.id}`}>
                Ajouter un contact
              </BoutonLien>
              <BoutonLien href={`/comptes/${compte.id}/modifier`}>
                Modifier
              </BoutonLien>
              {estClient ? (
                <ActionPrincipale href={`/besoins/nouveau?compte=${compte.id}`}>
                  Nouveau besoin
                </ActionPrincipale>
              ) : (
                <ActionPrincipale href={`/prospection/appel?compte=${compte.id}&statut=TOUS`}>
                  <Phone aria-hidden className="size-4" />
                  Noter un appel
                </ActionPrincipale>
              )}
            </>
            )}
          </>
        }
      >
        {resume ? <BandeResume resume={resume} /> : null}
        <nav aria-label="Sections du compte" className="mt-5 -mb-6 flex gap-1 overflow-x-auto">
          {ONGLETS.map((entree) => {
            const actif = entree.valeur === onglet;
            const nombre =
              entree.valeur === "besoins"
                ? compte.besoins.length
                : entree.valeur === "missions"
                  ? (resume?.missions.length ?? 0)
                  : entree.valeur === "organigramme"
                    ? compte.contacts.length
                    : null;
            const carto = intelligence && entree.valeur === "organigramme";
            return (
              <Link
                key={entree.valeur}
                href={
                  entree.valeur === "apercu"
                    ? `/comptes/${compte.id}`
                    : `/comptes/${compte.id}?onglet=${carto ? "cartographie" : entree.valeur}`
                }
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "border-b-2 px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap",
                  actif ? "border-marque text-texte" : "border-transparent text-texte-doux hover:text-texte",
                )}
              >
                {carto ? "Cartographie" : entree.libelle}
                {nombre !== null ? ` (${nombre})` : ""}
              </Link>
            );
          })}
        </nav>
      </EnTetePage>

      {compte.archiveLe ? (
        <div className="px-8 pt-8">
          <BandeauArchive
            archiveLe={compte.archiveLe}
            archivePar={compte.archivePar}
            restaurer={restaurerCompte.bind(null, compte.id)}
          />
        </div>
      ) : null}

      {/* Corrections terrain V1, point 10 : un client a un SIRET. Rappel
          visible ; le service l'exige à la prochaine modification. */}
      {resume?.client && !compte.siret && !compte.archiveLe ? (
        <div className="px-8 pt-6">
          <p role="status" className="rounded-lg border border-attention bg-attention-doux px-4 py-3 text-sm text-texte">
            Ce compte est client mais n&apos;a pas de <span className="font-semibold">SIRET</span>. Renseignez celui de
            l&apos;établissement facturé : il sera exigé à la prochaine modification de la fiche.
          </p>
        </div>
      ) : null}

      {fonctionActive("ANNUAIRE_ENTREPRISES") && !compte.archiveLe && (compte.siret || compte.siren) ? (
        <div className="px-8 pt-6">
          <AnnuaireCompte compteId={compte.id} />
        </div>
      ) : null}

      <div className="px-8 pt-6 pb-28">
        {onglet === "apercu" ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <BesoinsOuverts compte={compte} />
              <ApercuOrganigramme compteId={compte.id} racines={racines} subordonnesPar={subordonnesPar} horsPerimetre={compte.contactsHorsPerimetre} />
            </div>
            <div className="space-y-6">
              {/* Recette du 04/12/2026 : la case vivait seulement dans l'onglet
                  Informations, où personne ne la trouvait. Sur la vue
                  d'ensemble d'un CLIENT, pour qui peut la cocher. */}
              {referenceCitableVisible && referenceCitableModifiable ? (
                <Carte data-reference-citable>
                  <EnTeteCarte
                    titre="Aide à l'appel"
                    sousTitre="Coché, ce client peut être NOMMÉ à un prospect du même secteur (même code NAF) dans « Pour accrocher », en mode appel. Sinon : « un acteur de votre secteur »."
                  />
                  <div className="px-5 py-3 text-sm">
                    <LigneInfo libelle="Référence citable">
                      <CaseReferenceCitable compteId={compte.id} coche={compte.referenceCitable} modifiable />
                    </LigneInfo>
                  </div>
                </Carte>
              ) : null}
              <Carte className="border-marque/40">
                <EnTeteCarte titre="Prochaine action" sousTitre="La plus proche des relances ouvertes sur ce compte et ses contacts" />
                {/* « Reporter » est la correction de la tâche, offerte par sa ligne. */}
                <ListeTaches
                  taches={resume?.prochaineAction ? [resume.prochaineAction] : []}
                  messageVide="Aucune prochaine action datée"
                />
                {resume?.contactAppelable && !compte.archiveLe ? (
                  <div className="border-t border-bordure px-5 py-3">
                    <BoutonLien
                      href={`/prospection/appel?compte=${compte.id}&statut=TOUS&contact=${resume.contactAppelable.id}`}
                      variante="principal"
                      taille="sm"
                    >
                      <Phone aria-hidden className="size-3.5" />
                      Appeler {resume.contactAppelable.nom}
                    </BoutonLien>
                  </div>
                ) : null}
              </Carte>
              <MissionsEnCours resume={resume} />
              <DerniersEchanges compteId={compte.id} activites={compte.activites} />
            </div>
          </div>
        ) : null}

        {onglet === "organigramme" && carte?.succes ? (
          <CartographieCompte
            carte={carte.donnees}
            peutModifier={!compte.archiveLe && aLaPermission(contexte, "PROSPECTION_MODIFIER")}
            enTete={
              <>
                {score?.succes ? <ScoreDuCompte {...score.donnees} /> : null}
                {/* L'assistant n'apparaît que branché : interrupteur ET service d'IA autorisé. */}
                {fonctionActive("ASSISTANT_COMPTE") && iaAutorisee() ? <AssistantCompte compteId={compte.id} /> : null}
              </>
            }
          />
        ) : null}
        {onglet === "organigramme" && !carte?.succes ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">{blocInterlocuteurs}</div>
            <div className="space-y-6">{blocStructure}</div>
          </div>
        ) : null}

        {onglet === "besoins" ? <div className="max-w-5xl">{blocBesoins}</div> : null}

        {onglet === "missions" ? (
          <div className="max-w-5xl space-y-6">
            <MissionsEnCours resume={resume} detaille />
            {/* Lot « Qualité ISO 9001 » : la satisfaction, puis le registre — le compte et ses missions. */}
            <SatisfactionDuCompte contexte={contexte} compteId={compte.id} />
            <ReclamationsDeLaFiche
              contexte={contexte}
              filtre={{ compteId: compte.id }}
              adresseDeclarer={`/qualite/reclamations/nouvelle?compte=${compte.id}`}
              modifiable={!compte.archiveLe}
              messageVide="Aucune réclamation sur ce compte ni sur ses missions."
            />
          </div>
        ) : null}

        {onglet === "echanges" ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {blocEchanges}
              {blocNotes}
            </div>
            <div className="space-y-6">
              {blocTaches}
              <RaccourcisFiche />
            </div>
          </div>
        ) : null}

        {onglet === "informations" ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {contratsClient?.succes ? (
                <Carte id="contrats-client" className="scroll-mt-24">
                  <EnTeteCarte
                    titre="Contrats client"
                    sousTitre={`Contrat-cadre, référencement : rangés sous ${referenceDeFiche(PREFIXES_REFERENCE.compte, compte.numero)}. Deux mois avant l'échéance, le porteur du compte est prévenu dans Ma journée.`}
                  />
                  <ContratsClient compteId={compte.id} donnees={contratsClient.donnees} />
                </Carte>
              ) : null}
              {blocAcces}
              {blocJournalModifs}
            </div>
            <div className="space-y-6">
              {blocInformations}
              {blocEtiquettes}
              <RaccourcisFiche acces />
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
//  Composants locaux
// -----------------------------------------------------------------------------

type ContactResume = {
  id: string;
  prenom: string;
  nom: string;
  intitulePoste: string | null;
  seniorite: string | null;
  statut: string;
  email: string | null;
  optOut: boolean;
};

function CarteContact({ contact }: { contact: ContactResume }) {
  const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
  const seniorite = lireReferentiel(SENIORITES, contact.seniorite);

  return (
    <Link
      href={`/contacts/${contact.id}`}
      className="group flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
    >
      <Avatar texte={initiales(contact.prenom, contact.nom)} />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm font-medium transition-colors group-hover:text-marque-texte",
            contact.optOut ? "text-texte-faible line-through" : "text-texte",
          )}
        >
          {nomComplet(contact.prenom, contact.nom)}
        </p>
        <p className="truncate text-xs text-texte-doux">
          {contact.intitulePoste ?? "Poste non renseigné"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {contact.optOut ? (
          <span title="Opposition au démarchage (RGPD)">
            <ShieldOff className="size-3.5 text-danger" />
          </span>
        ) : null}
        {contact.seniorite ? (
          <Badge ton={seniorite.ton} petit className="hidden sm:inline-flex">
            {seniorite.libelle}
          </Badge>
        ) : null}
        <Badge ton={statut.ton} petit title={statut.aide}>
          {statut.libelle}
        </Badge>
      </div>
    </Link>
  );
}

function NoeudCompte({
  id,
  nom,
  statut,
  role,
  courant,
}: {
  id?: string;
  nom: string;
  statut: string;
  role: string;
  courant?: boolean;
}) {
  const entree = lireReferentiel(STATUTS_COMPTE, statut);

  const contenu = (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors",
        courant
          ? "border-marque/35 bg-marque/10"
          : "border-bordure bg-surface-haute hover:border-bordure-forte",
      )}
    >
      <Building2 className="size-4 shrink-0 text-texte-doux" />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm",
            courant ? "font-semibold text-texte" : "text-texte",
          )}
        >
          {nom}
        </p>
        <p className="truncate text-xs text-texte-doux">{role}</p>
      </div>
      <Badge ton={entree.ton} petit>
        {entree.libelle}
      </Badge>
    </div>
  );

  return id ? (
    <Link href={`/comptes/${id}`} className="block">
      {contenu}
    </Link>
  ) : (
    contenu
  );
}

// -----------------------------------------------------------------------------
//  Lot 10c — résumé et vue d'ensemble
// -----------------------------------------------------------------------------

const TITRE_BANDE = "text-xs font-bold tracking-wider text-texte-doux uppercase";

/** Les cinq cases du haut : ce qu'on veut savoir avant d'appeler ce client. */
function BandeResume({ resume }: { resume: ResumeCompte }) {
  const enMission = resume.missions.filter((m) => m.statut === "EN_COURS").length;
  const cases = [
    {
      libelle: "Statut",
      valeur: resume.client ? "Client" : "Prospect",
      detail: resume.clientDepuis ? `depuis le ${formaterDate(resume.clientDepuis)} (1er D+)` : resume.client ? "déclaré client avant le CRM" : "aucun D+ pour l'instant",
      ton: resume.client ? "text-succes" : "text-texte",
    },
    {
      libelle: "Dernier contact",
      valeur: resume.dernierContact ? formaterDate(resume.dernierContact.le) : "Jamais",
      detail: resume.dernierContact
        ? [libelle(TYPES_ACTIVITE, resume.dernierContact.type).toLowerCase(), resume.dernierContact.avec].filter(Boolean).join(" · ")
        : "aucun échange consigné",
      ton: "text-texte",
    },
    {
      libelle: "En mission",
      valeur: `${enMission} consultant${enMission > 1 ? "s" : ""}`,
      detail: `${resume.rtEnCours} RT en cours${resume.missions.length > enMission ? ` · ${resume.missions.length - enMission} à démarrer` : ""}`,
      ton: "text-texte",
    },
    {
      libelle: "CA du mois",
      valeur: resume.caDuMois ? formaterValeurIndicateur("CENTIMES", resume.caDuMois.caRealiseCentimes) : "—",
      detail: resume.caDuMois
        ? resume.caDuMois.margePourcent !== null
          ? `marge ${resume.caDuMois.margePourcent.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
          : "réalisé, d'après les CRA"
        : "réservé à la société qui suit ce compte",
      ton: "text-texte",
    },
  ];
  return (
    <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cases.map((c) => (
        <div key={c.libelle} className="flex flex-col gap-0.5 rounded-xl border border-bordure bg-surface px-4 py-3">
          <span className={TITRE_BANDE}>{c.libelle}</span>
          <span className={cn("text-lg font-extrabold", c.ton)}>{c.valeur}</span>
          <span className="truncate text-xs text-texte-doux">{c.detail}</span>
        </div>
      ))}
    </div>
  );
}

/** Les besoins ouverts, et ce qu'il faut faire de chacun : positionner, ou relancer le RT. */
function BesoinsOuverts({ compte }: { compte: DonneesFiche }) {
  const ouverts = compte.besoins.filter((b) => !["PERDU", "ANNULE", "D_PLUS"].includes(b.statut));
  return (
    <Carte>
      <EnTeteCarte
        titre={`Besoins ouverts (${ouverts.length})`}
        action={
          compte.archiveLe ? undefined : (
            <Link href={`/besoins/nouveau?compte=${compte.id}`} className="text-xs text-marque-texte hover:text-marque-texte-fort">
              Nouveau besoin
            </Link>
          )
        }
      />
      {ouverts.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">
          {compte.besoinsHorsPerimetre > 0
            ? "Aucun besoin dans votre périmètre : ceux de ce compte sont suivis par une autre équipe."
            : "Aucun besoin ouvert sur ce compte."}
        </p>
      ) : (
        <ul className="divide-y divide-bordure">
          {ouverts.map((besoin) => {
            const rt = besoin.positionnements.filter((p) => p.etape === "RT").length;
            const positionnes = besoin.positionnements.length;
            return (
              <li key={besoin.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Link href={`/besoins/${besoin.id}`} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-texte hover:text-marque-texte">{besoin.titre}</span>
                  <span className="block truncate text-xs text-texte-doux">
                    {[
                      besoin.tjmMax ? `${besoin.tjmMax} €/j` : null,
                      besoin.dateDebut ? `démarrage ${formaterDate(besoin.dateDebut)}` : null,
                      besoin.contact ? `demandé par ${nomComplet(besoin.contact.prenom, besoin.contact.nom)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Détails à compléter"}
                  </span>
                </Link>
                <span className={cn("text-xs font-semibold", rt > 0 ? "text-attention" : "text-texte-doux")}>
                  {rt > 0 ? `${rt} RT en cours` : `${positionnes} candidat${positionnes > 1 ? "s" : ""}`}
                </span>
                <BoutonLien href={`/besoins/${besoin.id}`} taille="sm" variante={rt > 0 ? "secondaire" : "principal"}>
                  {rt > 0 ? "Voir le RT" : "Positionner"}
                </BoutonLien>
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
  );
}

/** L'aperçu de l'organigramme : deux niveaux, le reste dans l'onglet. */
function ApercuOrganigramme({
  compteId,
  racines,
  subordonnesPar,
  horsPerimetre,
}: {
  compteId: string;
  racines: DonneesFiche["contacts"];
  subordonnesPar: Map<string, DonneesFiche["contacts"]>;
  horsPerimetre: number;
}) {
  return (
    <Carte>
      <EnTeteCarte
        titre="Organigramme"
        action={
          <Link href={`/comptes/${compteId}?onglet=organigramme`} className="text-xs text-marque-texte hover:text-marque-texte-fort">
            Ouvrir l&apos;organigramme
          </Link>
        }
      />
      {racines.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">
          {horsPerimetre > 0 ? "Les interlocuteurs de ce compte sont suivis par une autre équipe." : "Aucun interlocuteur identifié."}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-4 p-5">
          {racines.slice(0, 4).map((racine) => (
            <li key={racine.id} className="flex flex-col gap-2">
              <NoeudPersonne contact={racine} />
              {(subordonnesPar.get(racine.id) ?? []).slice(0, 3).map((sub) => (
                <div key={sub.id} className="ml-4 flex items-start gap-1.5">
                  <CornerDownRight aria-hidden className="mt-2.5 size-3.5 shrink-0 text-texte-faible" />
                  <NoeudPersonne contact={sub} />
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

function NoeudPersonne({ contact }: { contact: DonneesFiche["contacts"][number] }) {
  return (
    <Link
      href={`/contacts/${contact.id}`}
      className="flex min-w-[10rem] flex-col rounded-lg border border-bordure bg-surface-haute px-3 py-2 hover:border-marque/60"
    >
      <span className="text-sm font-semibold text-texte">{nomComplet(contact.prenom, contact.nom)}</span>
      <span className="text-xs text-texte-doux">{contact.intitulePoste ?? "Poste non renseigné"}</span>
    </Link>
  );
}

/** Les missions en cours et à démarrer. Le TJM est masqué sur un compte vu par un partage (règle 32). */
function MissionsEnCours({ resume, detaille = false }: { resume: ResumeCompte | null; detaille?: boolean }) {
  const missions = resume?.missions ?? [];
  return (
    <Carte>
      <EnTeteCarte titre="En mission" />
      {missions.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucune mission en cours dans votre périmètre.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {missions.map((mission) => (
            <li key={mission.id}>
              <Link href={`/missions/${mission.id}`} className="flex flex-col gap-0.5 px-5 py-3 hover:bg-survol">
                <span className="text-sm font-semibold text-texte">
                  {mission.consultant} · {mission.poste}
                </span>
                <span className="text-xs text-texte-doux">
                  {[
                    mission.tjmVendu !== null ? `${mission.tjmVendu} €/j` : detaille ? "TJM réservé à la société du compte" : null,
                    mission.statut === "A_DEMARRER" ? `démarre le ${formaterDate(mission.depuisLe)}` : `depuis le ${formaterDate(mission.depuisLe)}`,
                    mission.finLe ? `fin prévue le ${formaterDate(mission.finLe)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

/** Les trois derniers échanges, et le chemin vers tout l'historique. */
function DerniersEchanges({ compteId, activites }: { compteId: string; activites: DonneesFiche["activites"] }) {
  const maintenant = new Date();
  const passes = activites.filter((a) => a.dateActivite <= maintenant).slice(0, 3);
  return (
    <Carte>
      <EnTeteCarte titre="Derniers échanges" />
      {passes.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucun échange consigné.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {passes.map((a) => (
            <li key={a.id} className="flex flex-col gap-0.5 px-5 py-3">
              <span className="text-sm font-semibold text-texte">
                {libelle(TYPES_ACTIVITE, a.type)}
                {a.contact ? ` — ${nomComplet(a.contact.prenom, a.contact.nom)}` : ""}
              </span>
              <span className="truncate text-xs text-texte-doux">
                {formaterDate(a.dateActivite)} · {a.sujet}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/comptes/${compteId}?onglet=echanges`} className="block border-t border-bordure px-5 py-3 text-xs font-semibold text-marque-texte hover:text-marque-texte-fort">
        Tout l&apos;historique
      </Link>
    </Carte>
  );
}
