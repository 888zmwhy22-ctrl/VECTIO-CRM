/**
 * =============================================================================
 *  Liste des candidats — le vivier
 * =============================================================================
 *  Même mécanique que la liste des contacts : tous les filtres passent par
 *  l'URL, donc toute vue se partage par copier-coller du lien. La recherche
 *  porte aussi sur les compétences, pour répondre d'un coup à « qui fait du
 *  Spark ? ».
 * =============================================================================
 */

import { fichesModifiables } from "@/lib/services/perimetre";
import { libelleDisponibilite } from "@/lib/disponibilite";
import { listerSocietes } from "@/lib/services/societes";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { changerStatutCandidat, modifierChampCandidatSurPlace } from "@/app/candidats/actions";
import { NoterEchange } from "@/app/candidats/noter-echange";
import Link from "next/link";
import { Columns3, List, Plus, ShieldOff, UserSearch } from "lucide-react";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, Avatar, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Pagination } from "@/components/ui/pagination";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  NATIONALITES,
  libelle,
  nationalitesSaisissables,
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  MOBILITES,
  SENIORITES,
  STATUTS_CANDIDAT,
  TYPES_CONTRAT,
  libelleEtapeRecrutement,
  lireReferentiel,
  type EntreeReferentiel,
} from "@/lib/referentiels";
import { etatConservation, PREAVIS_CONSERVATION_JOURS } from "@/lib/conservation";
import { AUTORISATION_NON_RENSEIGNEE, listerCandidats, listerPipelineCandidats } from "@/lib/services/candidats";
import { listerAgences } from "@/lib/services/agences";
import { lireMonProfil } from "@/lib/services/utilisateurs";
import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { ColonnesCandidats } from "@/app/candidats/colonnes";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, initiales, nomComplet } from "@/lib/utils";
import type { ReactNode } from "react";
import { lireVueArchives } from "@/lib/archivage";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";

export const metadata: Metadata = { title: "Candidats" };
export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

/** Filtres propres au vivier, qui ne sont pas des référentiels du modèle. */
const DISPONIBILITES = [
  { valeur: "30", libelle: "Disponible sous 30 jours", ton: "succes" },
  { valeur: "90", libelle: "Disponible sous 3 mois", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

const CONSERVATION = [
  { valeur: "echue", libelle: "Conservation échue", ton: "danger" },
  { valeur: "bientot", libelle: `Échéance sous ${PREAVIS_CONSERVATION_JOURS} jours`, ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];

type ParametresRecherche = {
  societe?: string;
  affichage?: string;
  agence?: string;
  q?: string;
  etape?: string;
  statut?: string;
  seniorite?: string;
  typeContrat?: string;
  source?: string;
  sourcePar?: string;
  dispo?: string;
  conservation?: string;
  archives?: string;
  autorisation?: string;
  mobilite?: string;
  page?: string;
};

/** « Tous les statuts » : sans lui, le défaut « En process » ne s'enlèverait pas. */
const TOUS = "TOUS";

export default async function PageCandidats({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const page = Math.max(1, Number(parametres.page) || 1);
  const maintenant = new Date();
  const contexte = await contexteLecture();
  const colonnes = parametres.affichage === "colonnes";

  const vue = lireVueArchives(parametres.archives);

  /**
   * LOT 10h — PAR DÉFAUT, « EN PROCESS · MON AGENCE ». Un défaut et non un
   * filtre forcé : la liste à choix affiche le défaut comme son « vide », et
   * « Tous les statuts » ou « Toutes les agences » l'enlèvent. Sans agence
   * (la direction), il n'y a pas d'agence à retenir : tout le groupe.
   */
  const [profil, agences, sources, personnes] = await Promise.all([
    lireMonProfil(contexte),
    listerAgences(),
    lireSourcesCandidat(),
    listerOptionsUtilisateurs(),
  ]);
  // 09/12/2026 : les sources se règlent dans l'administration ; le filtre
  // les propose toutes, archivées comprises (« Job board » à reclasser).
  const optionsSources = [
    ...sources.map((source) => ({
      valeur: source.code,
      libelle: source.archivee ? `${source.libelle} (archivée)` : source.libelle,
      ton: "neutre" as const,
    })),
    { valeur: "IMPORT_EXCEL", libelle: "Import Excel", ton: "neutre" as const },
    { valeur: "SAISIE_MANUELLE", libelle: "Saisie manuelle", ton: "neutre" as const },
  ];
  // 11/12/2026 : filtre société FACULTATIF (règle 17 : le vivier reste ouvert).
  const societes = (await listerSocietes()).filter((societe) => !societe.couvreLeGroupe);
  const societeFiltree = societes.some((societe) => societe.code === parametres.societe) ? parametres.societe : null;
  const optionsSocietes = societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom, ton: "neutre" as const }));
  const optionsSourcePar = personnes.map((personne) => ({ valeur: personne.id, libelle: personne.libelle, ton: "neutre" as const }));
  const monAgenceId = profil.succes ? (profil.donnees.agence?.id ?? null) : null;
  const statut = parametres.statut === TOUS ? null : (parametres.statut ?? "EN_PROCESS");
  const agenceId = parametres.agence === TOUS ? null : (parametres.agence ?? monAgenceId);

  const optionsAgences = [
    { valeur: TOUS, libelle: "Toutes les agences", ton: "neutre" as const },
    ...agences
      .filter((agence) => agence.actif)
      .map((agence) => ({ valeur: agence.id, libelle: agence.nom, ton: "neutre" as const })),
  ];
  const libelleMonAgence = monAgenceId
    ? `Mon agence (${agences.find((agence) => agence.id === monAgenceId)?.nom ?? "—"})`
    : "Toutes les agences";

  const entete = (sousTitre: string, lienArchives?: ReactNode) => (
    <EnTetePage
      titre="Candidats"
      sousTitre={sousTitre}
      actions={
        <>
          {/* Lot 10h : la liste et le pipeline sont deux affichages d'une
              même page, et les filtres valent pour les deux. */}
          <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-bordure p-0.5">
            <Link
              href={adresse(parametres, { affichage: null })}
              aria-current={colonnes ? undefined : "page"}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-semibold",
                colonnes ? "text-texte-doux hover:text-texte" : "bg-marque-doux text-texte",
              )}
            >
              <List className="size-4" /> Liste
            </Link>
            <Link
              href={adresse(parametres, { affichage: "colonnes", page: null })}
              aria-current={colonnes ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-semibold",
                colonnes ? "bg-marque-doux text-texte" : "text-texte-doux hover:text-texte",
              )}
            >
              <Columns3 className="size-4" /> Colonnes
            </Link>
          </div>
          <BoutonLien href="/candidats/suivi">Suivi des candidats</BoutonLien>
          <BoutonLien href="/import?objet=CANDIDAT">Importer</BoutonLien>
          {/* 09/12/2026 : créer un candidat, c'est le sourcing éclair — il
              dit d'abord si la personne existe déjà. */}
          <ActionPrincipale href="/candidats/sourcing">
            <Plus className="size-4" aria-hidden />
            Nouveau candidat
          </ActionPrincipale>
        </>
      }
    >
      <BarreFiltres
        placeholderRecherche="Rechercher un nom, un email, un poste, une compétence…"
        filtres={[
          ...(colonnes ? [] : [{ parametre: "etape", libelle: "Étape", options: ETAPES_RECRUTEMENT_EN_USAGE }]),
          ...(colonnes
            ? []
            : [
                {
                  parametre: "statut",
                  libelle: "Statut",
                  libelleVide: "En process",
                  options: [{ valeur: TOUS, libelle: "Tous les statuts", ton: "neutre" as const }, ...STATUTS_CANDIDAT],
                },
              ]),
          { parametre: "agence", libelle: "Agence", libelleVide: libelleMonAgence, options: optionsAgences },
          { parametre: "societe", libelle: "Société", libelleVide: "Toutes", options: optionsSocietes },
          ...(colonnes
            ? []
            : [
                { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
                { parametre: "typeContrat", libelle: "Contrat", options: TYPES_CONTRAT },
                { parametre: "dispo", libelle: "Disponibilité", options: DISPONIBILITES },
                // 22/12/2026 : la mobilité déclarée sur la fiche.
                { parametre: "mobilite", libelle: "Mobilité", options: MOBILITES },
                { parametre: "source", libelle: "Source", options: optionsSources },
                { parametre: "sourcePar", libelle: "Sourcé par", options: optionsSourcePar },
                { parametre: "conservation", libelle: "RGPD", options: CONSERVATION },
                // 19/12/2026 (retours de Sophie) : la nationalité se cherche
                // dans la recherche ; l'autorisation se filtre ici.
                {
                  parametre: "autorisation",
                  libelle: "Autorisation de travail",
                  options: [...AUTORISATIONS_TRAVAIL, { valeur: AUTORISATION_NON_RENSEIGNEE, libelle: "Non renseignée", ton: "neutre" as const }],
                },
              ]),
        ]}
      />
      {lienArchives ? <div className="mt-3">{lienArchives}</div> : null}
    </EnTetePage>
  );

  if (colonnes) {
    const enProcess = await listerPipelineCandidats(contexte, { agenceId, recherche: parametres.q, societe: societeFiltree });
    return (
      <>
        {entete(`${enProcess.length} candidat(s) en process, de Sourcing / Préqual à RH+.`)}
        <ColonnesCandidats candidats={enProcess} />
      </>
    );
  }

  // La liste vient du SERVICE : c'est lui qui porte les filtres, le plafond de
  // pagination et le masque de la rémunération (règle 19).
  const filtresListe = {
    recherche: parametres.q,
    etape: parametres.etape,
    statut,
    agenceId,
    seniorite: parametres.seniorite,
    typeContrat: parametres.typeContrat,
    source: parametres.source,
    sourceParId: parametres.sourcePar,
    societe: societeFiltree,
    autorisationTravail: parametres.autorisation,
    mobilite: parametres.mobilite,
    disponibleSousJours: parametres.dispo === "30" || parametres.dispo === "90" ? Number(parametres.dispo) : null,
    conservation:
      parametres.conservation === "echue" || parametres.conservation === "bientot"
        ? (parametres.conservation as "echue" | "bientot")
        : null,
  };
  // Lot J : le nombre d'archivés, pour « Voir les archivés (n) ».
  const { total: archives } = await listerCandidats({ vue: "archives", ...filtresListe, page: 1, parPage: 1 }, contexte, maintenant);
  const { lignes: candidats, total } = await listerCandidats(
    {
      vue,
      recherche: parametres.q,
      etape: parametres.etape,
      statut,
      agenceId,
      seniorite: parametres.seniorite,
      typeContrat: parametres.typeContrat,
      source: parametres.source,
      sourceParId: parametres.sourcePar,
      societe: societeFiltree,
      autorisationTravail: parametres.autorisation,
      mobilite: parametres.mobilite,
      disponibleSousJours:
        parametres.dispo === "30" || parametres.dispo === "90" ? Number(parametres.dispo) : null,
      conservation:
        parametres.conservation === "echue" || parametres.conservation === "bientot"
          ? parametres.conservation
          : null,
      page,
      parPage: PAR_PAGE,
    },
    contexte,
    maintenant,
  );

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));
  // ÉDITION SUR PLACE (10/12/2026) : statut et disponibilité dans la case,
  // « Noter » un échange depuis la ligne. Une case ne s'ouvre que si le service
  // l'accepterait — jamais en « voir comme », ni sur une fiche archivée ou
  // anonymisée. Le statut CONSULTANT se pose au RH+ : il ne se choisit pas ici.
  const modifiables = await fichesModifiables(contexte, "CANDIDAT", candidats);
  const modifiable = (candidat: (typeof candidats)[number]) =>
    !candidat.archiveLe && !candidat.anonymiseLe && modifiables.has(candidat.id);
  const statutsSaisissables = STATUTS_CANDIDAT.filter((entree) => entree.valeur !== "CONSULTANT");

  return (
    <>
      {entete("Le vivier du groupe : chaque personne sourcée, et où elle en est.", <LienVoirArchives nombre={archives} />)}

      <div className="p-8">
        <Carte className="overflow-hidden">
          {candidats.length === 0 ? (
            <EtatVide
              icone={<UserSearch className="size-5" />}
              titre="Aucun candidat ne correspond"
              description={
                // Lot 10h : le filtre par défaut (« En process · mon agence »)
                // peut vider la liste à lui seul — ne pas annoncer alors un
                // vivier vide.
                statut || agenceId
                  ? "Aucun candidat en process suivi par votre agence. Choisissez « Tous les statuts » ou « Toutes les agences » pour élargir."
                  : total === 0 && !parametres.q && vue === "actifs"
                    ? "Le vivier est vide. Saisissez un premier candidat, ou importez votre fichier de suivi."
                    : "Essayez d'élargir votre recherche ou de réinitialiser les filtres."
              }
              action={
                <ActionEtatVide href="/candidats/sourcing">
                  Nouveau candidat
                </ActionEtatVide>
              }
            />
          ) : (
            <>
              <Tableau enCartes>
                <EnTeteTableau>
                  <tr>
                    <Th>Candidat</Th>
                    <Th>Compétences</Th>
                    <Th>Séniorité</Th>
                    <Th>Disponible</Th>
                    <Th>Autorisation de travail</Th>
                    <Th>Où il en est</Th>
                    <Th>Sourcé par</Th>
                    <Th>Suivi par</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {candidats.map((candidat) => {
                    const statut = lireReferentiel(STATUTS_CANDIDAT, candidat.statut);
                    const seniorite = lireReferentiel(SENIORITES, candidat.seniorite);
                    const conservation = etatConservation(candidat, maintenant);
                    const peutEcrire = modifiable(candidat);
                    const nom = nomComplet(candidat.prenom, candidat.nom);
                    const disponibilite = libelleDisponibilite(candidat);
                    return (
                      <LigneTableau key={candidat.id}>
                        <Td>
                          <Link
                            href={`/candidats/${candidat.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={initiales(candidat.prenom, candidat.nom)} />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "truncate font-medium transition-colors group-hover:text-marque-texte",
                                  candidat.optOut ? "text-texte-faible line-through" : "text-texte",
                                )}
                              >
                                {nomComplet(candidat.prenom, candidat.nom)}
                              </p>
                              {candidat.optOut ? (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-danger">
                                  <ShieldOff className="size-3" />
                                  Opposé au démarchage
                                </span>
                              ) : (
                                <p className="truncate text-xs text-texte-doux">
                                  {candidat.titre ?? candidat.email ?? "—"}
                                </p>
                              )}
                            </div>
                          </Link>
                        </Td>
                        <Td libelle="Compétences" className="max-w-[15rem]">
                          <p className="truncate text-texte-doux">{candidat.competences ?? "—"}</p>
                        </Td>
                        <Td libelle="Séniorité">
                          {candidat.seniorite ? (
                            <Badge ton={seniorite.ton} petit>
                              {seniorite.libelle}
                            </Badge>
                          ) : (
                            <span className="text-texte-faible">—</span>
                          )}
                        </Td>
                        {/* 29/12/2026 : le DÉLAI se choisit dans la case ; la date
                            précise, facultative, se saisit sur la fiche et prime. */}
                        <Td libelle="Disponible" className="whitespace-nowrap text-texte-doux" data-disponibilite-candidat={candidat.id}>
                          {peutEcrire ? (
                            <SelecteurRapide
                              valeurInitiale={candidat.delaiDisponibilite ?? ""}
                              options={DELAIS_DISPONIBILITE}
                              libelle={`Délai de disponibilité de ${nom}`}
                              enregistrer={modifierChampCandidatSurPlace.bind(null, candidat.id, "delaiDisponibilite")}
                              largeur="w-[10rem]"
                              aligne="debut"
                              invite="Délai ?"
                            />
                          ) : null}
                          {disponibilite ? (
                            <span className="block text-xs" data-disponibilite-affichee>{disponibilite}</span>
                          ) : peutEcrire ? null : (
                            <span className="text-texte-faible">—</span>
                          )}
                        </Td>
                        {/* 19/12/2026 (retours de Sophie) : nationalité et
                            autorisation de travail, modifiées dans la case. */}
                        <Td libelle="Autorisation de travail" data-autorisation-candidat={candidat.autorisationTravail ?? ""}>
                          {peutEcrire ? (
                            <SelecteurRapide
                              valeurInitiale={candidat.autorisationTravail ?? ""}
                              options={AUTORISATIONS_TRAVAIL}
                              libelle={`Autorisation de travail de ${nom}`}
                              enregistrer={modifierChampCandidatSurPlace.bind(null, candidat.id, "autorisationTravail")}
                              largeur="w-[10rem]"
                              aligne="debut"
                            />
                          ) : candidat.autorisationTravail ? (
                            <Badge ton={lireReferentiel(AUTORISATIONS_TRAVAIL, candidat.autorisationTravail).ton} petit>
                              {lireReferentiel(AUTORISATIONS_TRAVAIL, candidat.autorisationTravail).libelle}
                            </Badge>
                          ) : (
                            <span className="text-texte-faible">—</span>
                          )}
                          {/* 29/12/2026 : la nationalité est un CHOIX (Française, UE,
                              Hors UE) ; elle ne remplit jamais l'autorisation. */}
                          <div className="mt-1 text-xs text-texte-doux" data-nationalite-choix={candidat.nationaliteCategorie ?? ""}>
                            {peutEcrire ? (
                              <SelecteurRapide
                                valeurInitiale={candidat.nationaliteCategorie ?? ""}
                                options={nationalitesSaisissables(candidat.nationaliteCategorie)}
                                libelle={`Nationalité de ${nom}`}
                                enregistrer={modifierChampCandidatSurPlace.bind(null, candidat.id, "nationaliteCategorie")}
                                largeur="w-[10rem]"
                                aligne="debut"
                                invite="Nationalité ?"
                              />
                            ) : candidat.nationaliteCategorie ? (
                              libelle(NATIONALITES, candidat.nationaliteCategorie)
                            ) : (
                              "—"
                            )}
                          </div>
                        </Td>
                        <Td libelle="Où il en est">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <Badge ton={lireReferentiel(ETAPES_RECRUTEMENT, candidat.etape).ton} petit>
                              {libelleEtapeRecrutement(candidat.etape, candidat.propositionContrat ?? candidat.typeContrat)}
                            </Badge>
                            {peutEcrire && candidat.statut !== "CONSULTANT" ? (
                              <SelecteurRapide
                                valeurInitiale={candidat.statut}
                                options={statutsSaisissables}
                                libelle={`Statut de ${nom}`}
                                enregistrer={changerStatutCandidat.bind(null, candidat.id)}
                                largeur="w-[10rem]"
                                aligne="debut"
                              />
                            ) : candidat.statut !== "EN_PROCESS" ? (
                              <Badge ton={statut.ton} petit title={statut.aide}>
                                {statut.libelle}
                              </Badge>
                            ) : null}
                            {candidat.anonymiseLe ? (
                              <Badge ton="neutre" petit>
                                Anonymisé
                              </Badge>
                            ) : null}
                            {candidat.archiveLe ? (
                              <Badge ton="attention" petit>
                                Archivé
                              </Badge>
                            ) : null}
                            {/* « Noter » un échange depuis la ligne (10/12/2026) : dans
                                cette case, pour ne pas ajouter une colonne qui déborderait. */}
                            {peutEcrire && !candidat.optOut ? <NoterEchange candidatId={candidat.id} nom={nom} /> : null}
                            {conservation === "ECHUE" ? (
                              <Badge ton="danger" petit title="Échéance RGPD dépassée : à traiter">
                                Conservation échue
                              </Badge>
                            ) : null}
                          </span>
                        </Td>
                        {/* 09/12/2026 : qui a sourcé, et d'où — distinct de qui suit. */}
                        <Td libelle="Sourcé par" className="text-texte-doux" data-source-par={candidat.sourceParId ?? ""}>
                          {candidat.sourcePar ?? "—"}
                          <p className="text-xs text-texte-faible">{libelleDeSource(candidat.source, sources)}</p>
                        </Td>
                        <Td libelle="Suivi par" className="text-texte-doux">
                          {candidat.suiviPar ?? "—"}
                          <p className="text-xs text-texte-faible" data-societe-candidat={candidat.entite}>
                            {candidat.societe.nom}
                          </p>
                          {/* Le vivier est commun au groupe : il dit d'où vient
                              chacun (lot 9d, règle 32). */}
                          {candidat.placePar ? (
                            <p className="text-xs text-texte-faible">
                              placé par {candidat.placePar} ({candidat.placeChez})
                            </p>
                          ) : candidat.intercontratChez ? (
                            <p className="text-xs text-texte-faible">
                              intercontrat chez {candidat.intercontratChez.societe}
                              {candidat.intercontratChez.porteur ? `, ${candidat.intercontratChez.porteur}` : ""}
                            </p>
                          ) : null}
                        </Td>
                      </LigneTableau>
                    );
                  })}
                </CorpsTableau>
              </Tableau>
              <Pagination
                page={page}
                nombrePages={nombrePages}
                total={total}
                parPage={PAR_PAGE}
                parametres={parametres}
              />
            </>
          )}
        </Carte>
      </div>
    </>
  );
}

/** L'adresse de la page avec quelques paramètres changés, les autres gardés. */
function adresse(parametres: ParametresRecherche, changements: Partial<Record<keyof ParametresRecherche, string | null>>) {
  const suivants = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(parametres)) if (typeof valeur === "string" && valeur) suivants.set(cle, valeur);
  for (const [cle, valeur] of Object.entries(changements)) {
    if (valeur) suivants.set(cle, valeur);
    else suivants.delete(cle);
  }
  const texte = suivants.toString();
  return texte ? `/candidats?${texte}` : "/candidats";
}
