/**
 * Fiche d'un consultant : son parcours de missions, ses périodes
 * d'intercontrat, et sa rémunération pour qui y a droit.
 */

import { euros } from "@/lib/baremes";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ApercuMoulinette } from "@/components/moulinette/apercu-moulinette";
import { Briefcase, Lock, UserMinus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, LigneInfo, Vide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { ReclamationsDeLaFiche } from "@/components/qualite/liste-reclamations";
import { SuiviDuConsultant } from "@/components/qualite/sections-suivi";
import { EvaluationsDuPrestataire } from "@/components/qualite/evaluations-prestataire";
import { LienDossierRh } from "@/components/rh/lien-dossier-rh";
import { SupportsEntretien } from "@/components/rh/supports-entretien";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireFicheConsultant, lireNomConsultant, type FicheConsultant } from "@/lib/services/consultants";
import { listerSocietes } from "@/lib/services/societes";
import { fichesModifiables } from "@/lib/services/perimetre";
import { ChampSurPlace } from "@/components/ui/champ-sur-place";
import { modifierChampCandidatSurPlace } from "@/app/candidats/actions";
import { FormulaireSalaire } from "@/app/consultants/[id]/formulaire-salaire";
import { CoutsSaisis } from "@/app/consultants/[id]/couts-saisis";
import {
  SENIORITES,
  STATUTS_MISSION,
  TYPES_CONTRAT,
  lireReferentiel,
} from "@/lib/referentiels";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { libellePermission } from "@/lib/permissions";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { aLaPermission } from "@/lib/services/droits";
import { BoutonExportPersonne } from "@/components/rgpd/bouton-export-personne";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { BoutonDossierCompetences } from "@/components/dossier/bouton-dossier-competences";
import { changerStatutPersonne } from "@/app/candidats/actions";
import { NATIONALITES, STATUTS_PERSONNE, libelle, nationalitesSaisissables, remunerationDe, statutPersonneDe } from "@/lib/referentiels";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // 17/12/2026 : un consultant en mission ne se voit que de ceux qui le
  // suivent — son nom non plus, même dans le titre de l'onglet.
  const nom = await lireNomConsultant(id, await contexteLecture());
  return { title: nom ?? "Consultant introuvable" };
}

export default async function FicheConsultantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexte = await contexteLecture();

  const [resultat, journal] = await Promise.all([
    lireFicheConsultant(id, contexte),
    lireJournalReserve("CANDIDAT", id, contexte),
  ]);

  if (!resultat.succes) notFound();
  const {
    consultant,
    salaireVisible,
    peutSaisirSalaire,
    coutsSaisis,
    occupe,
    intercontrats,
    missions,
    missionsHorsPerimetre,
    rattachement,
  } = resultat.donnees;

  // 11/12/2026 : la société qui le porte, modifiable sur place par qui peut
  // modifier sa fiche (le service revérifie, jamais en « voir comme »).
  const societes = (await listerSocietes()).filter((societe) => !societe.couvreLeGroupe);
  const societeSurPlace =
    !consultant.archiveLe && (await fichesModifiables(contexte, "CANDIDAT", [consultant])).has(consultant.id);
  const seniorite = lireReferentiel(SENIORITES, consultant.seniorite);
  const contrat = lireReferentiel(TYPES_CONTRAT, consultant.typeContrat);
  const intercontratEnCours = intercontrats.find((periode) => periode.fin === null) ?? null;
  const passes = intercontrats.filter((periode) => periode.fin !== null);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Consultants", href: "/consultants" },
          { libelle: nomComplet(consultant.prenom, consultant.nom) },
        ]}
        titre={nomComplet(consultant.prenom, consultant.nom)}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {occupe ? (
              <Badge ton="succes" petit>
                En mission
              </Badge>
            ) : (
              <Badge ton="attention" petit>
                Intercontrat
                {intercontratEnCours?.jours ? ` · ${intercontratEnCours.jours} jours` : ""}
              </Badge>
            )}
            <span>{consultant.titre ?? "Poste non renseigné"}</span>
          </span>
        }
        actions={
          <>
            {aLaPermission(contexte, "EXPORTER_DONNEES_PERSONNE") ? (
              <BoutonExportPersonne genre="CANDIDAT" id={consultant.id} />
            ) : null}
            {/* Lot E : le statut de la personne se change d'un clic ; le service
                juge le droit sur la fiche. */}
            {consultant.archiveLe || consultant.anonymiseLe ? null : (
              <SelecteurRapide
                valeurInitiale={statutPersonneDe(consultant) ?? ""}
                options={STATUTS_PERSONNE}
                libelle="Statut de la personne"
                enregistrer={changerStatutPersonne.bind(null, consultant.id)}
                largeur="w-[15rem]"
                invite="Statut à préciser"
              />
            )}
            <BoutonLien href={`/candidats/${consultant.id}`} variante="secondaire">
              Fiche de recrutement
            </BoutonLien>
            {consultant.anonymiseLe ? null : (
              <BoutonDossierCompetences candidatId={consultant.id} taille="md" />
            )}
          </>
        }
      />

      <div className="space-y-6 p-8">
        <div className="grid gap-6 xl:grid-cols-3">
          <Carte className="xl:col-span-2">
            <EnTeteCarte titre="Le consultant" />
            <div className="grid gap-x-8 gap-y-1 p-5 sm:grid-cols-2">
              <LigneInfo libelle="Séniorité">
                {consultant.seniorite ? seniorite.libelle : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Type de contrat">
                {consultant.typeContrat ? contrat.libelle : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Société">
                <span data-societe-candidat={consultant.entite}>
                  <ChampSurPlace
                    libelle={`Société de ${nomComplet(consultant.prenom, consultant.nom)}`}
                    valeur={consultant.entite}
                    affichage={societes.find((societe) => societe.code === consultant.entite)?.nom ?? consultant.entite}
                    options={societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom, ton: "neutre" as const }))}
                    enregistrer={modifierChampCandidatSurPlace.bind(null, consultant.id, "entite")}
                    desactive={!societeSurPlace}
                  />
                </span>
              </LigneInfo>
              {/* À qui il est rattaché (17/12/2026) : qui le suit, et son manager. */}
              <LigneInfo libelle="Suivi par">
                <span data-rattachement-consultant={consultant.id}>
                  {rattachement.suiviPar ?? <Vide />}
                </span>
              </LigneInfo>
              <LigneInfo libelle="Manager">
                {rattachement.manager ?? <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Localisation">
                {consultant.localisation ?? <Vide />}
              </LigneInfo>
              {/* 29/12/2026 : le même CHOIX que la fiche candidat (même enregistrement). */}
              <LigneInfo libelle="Nationalité">
                <span data-nationalite-candidat={consultant.id} data-nationalite-choix={consultant.nationaliteCategorie ?? ""} className="text-right">
                  {societeSurPlace ? (
                    <SelecteurRapide
                      valeurInitiale={consultant.nationaliteCategorie ?? ""}
                      options={nationalitesSaisissables(consultant.nationaliteCategorie)}
                      libelle={`Nationalité de ${nomComplet(consultant.prenom, consultant.nom)}`}
                      enregistrer={modifierChampCandidatSurPlace.bind(null, consultant.id, "nationaliteCategorie")}
                      largeur="w-[11rem]"
                      invite="Nationalité ?"
                    />
                  ) : consultant.nationaliteCategorie ? (
                    libelle(NATIONALITES, consultant.nationaliteCategorie)
                  ) : (
                    <Vide />
                  )}
                  {consultant.nationalite ? (
                    <span className="block text-xs text-texte-doux" data-nationalite-origine>
                      Saisie d&apos;origine : {consultant.nationalite}
                    </span>
                  ) : null}
                </span>
              </LigneInfo>
              <LigneInfo libelle="Consultant depuis">
                {consultant.consultantDepuisLe ? (
                  formaterDate(consultant.consultantDepuisLe)
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Compétences" className="sm:col-span-2">
                {consultant.competences ?? <Vide />}
              </LigneInfo>
            </div>
          </Carte>

          {/* ---------------------------------------------------------------- */}
          {/*  Rémunération — la seule donnée réservée du CRM                   */}
          {/* ---------------------------------------------------------------- */}
          <Carte>
            <EnTeteCarte
              titre={
                <span className="flex items-center gap-2">
                  <Lock className="size-4 text-texte-faible" />
                  Rémunération
                </span>
              }
              sousTitre={`Réservé à la permission « ${libellePermission("FINANCE_VOIR_COUTS")} », dans votre périmètre.`}
            />
            <div className="p-5">
              {salaireVisible ? (
                <div className="space-y-6">
                  {/* Le coût journalier calculé a quitté la fiche (10/12/2026) :
                      la finance vit dans Finance et Direction. */}
                  {peutSaisirSalaire ? (
                    <>
                      <FormulaireSalaire
                        consultantId={consultant.id}
                        salaireAnnuelCentimes={consultant.salaireAnnuelCentimes}
                      />
                      <CoutsSaisis consultantId={consultant.id} couts={coutsSaisis} />
                    </>
                  ) : (
                    // Le porteur de sa mission le VOIT, sans le saisir.
                    <div>
                      <p className="text-xs text-texte-doux">Rémunération brute</p>
                      <p className="text-sm font-semibold text-texte">
                        {consultant.salaireAnnuelCentimes !== null
                          ? `${euros(consultant.salaireAnnuelCentimes)} par an`
                          : "Non renseignée"}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-texte-doux">
                  La rémunération d&apos;un consultant n&apos;est pas visible depuis votre rôle.
                  Le TJM vendu de vos missions, lui, l&apos;est : c&apos;est lui qui pilote
                  votre activité.
                </p>
              )}
            </div>
          </Carte>
        </div>

        {/* Lot « Moulinette TJM » : le service choisit la base (règle 19). */}
        <Carte>
          <EnTeteCarte titre="Moulinette TJM" />
          <ApercuMoulinette candidatId={consultant.id} />
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  Le parcours                                                        */}
        {/* ------------------------------------------------------------------ */}
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <BlocMissions titre="Missions en cours" missions={missions.enCours} />
            <BlocMissions titre="À venir" missions={missions.aVenir} />
            <BlocMissions titre="Passées" missions={missions.passees} />

            {missionsHorsPerimetre > 0 ? (
              <p className="text-xs leading-relaxed text-texte-faible">
                {missionsHorsPerimetre} mission(s) de ce consultant sont portées par une autre
                équipe : ses périodes d&apos;occupation et d&apos;intercontrat en tiennent compte,
                mais leur détail ne vous est pas accessible.
              </p>
            ) : null}
          </div>

          <Carte>
            <EnTeteCarte
              titre="Intercontrat"
              sousTitre="Les périodes sans mission, toutes missions confondues."
            />
            {intercontrats.length === 0 ? (
              <p className="px-5 py-4 text-sm text-texte-doux">
                Aucune période d&apos;intercontrat : ce consultant a enchaîné ses missions.
              </p>
            ) : (
              <ul className="divide-y divide-bordure">
                {intercontratEnCours ? (
                  <li className="flex items-center gap-3 px-5 py-3">
                    <UserMinus className="size-4 shrink-0 text-attention" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-texte">En cours</p>
                      <p className="text-xs text-texte-doux">
                        Depuis le {formaterDate(intercontratEnCours.debut)}
                      </p>
                    </div>
                    <Badge ton="attention" petit>
                      {intercontratEnCours.jours} j
                    </Badge>
                  </li>
                ) : null}
                {passes.map((periode) => (
                  <li
                    key={periode.debut.toISOString()}
                    className="flex items-center gap-3 px-5 py-3"
                  >
                    <UserMinus className="size-4 shrink-0 text-texte-faible" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-texte">
                        Du {formaterDate(periode.debut)} au {formaterDate(periode.fin!)}
                      </p>
                    </div>
                    <Badge ton="neutre" petit>
                      {periode.jours} j
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </div>

        {/* Lot « Qualité ISO 9001 » : ce qui porte sur la personne elle-même.
            Une réclamation sur l'une de ses missions reste sur la mission :
            elle parle du client. */}
        <SuiviDuConsultant contexte={contexte} candidatId={consultant.id} />

        <EvaluationsDuPrestataire contexte={contexte} candidatId={consultant.id} />

        <LienDossierRh contexte={contexte} candidatId={consultant.id} />

        <SupportsEntretien contexte={contexte} candidatId={consultant.id} salarie={remunerationDe(consultant.propositionContrat ?? consultant.typeContrat) === "SALAIRE"} />

        <ReclamationsDeLaFiche
          contexte={contexte}
          filtre={{ candidatId: consultant.id }}
          adresseDeclarer={`/qualite/reclamations/nouvelle?candidat=${consultant.id}`}
          modifiable={!consultant.archiveLe}
          messageVide="Aucune réclamation sur ce consultant."
        />

        {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
      </div>
    </>
  );
}

/** Un groupe de missions du parcours : en cours, à venir, ou passées. */
function BlocMissions({
  titre,
  missions,
}: {
  titre: string;
  missions: FicheConsultant["missions"]["enCours"];
}) {
  if (missions.length === 0) return null;

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte titre={titre} />
      <ul className="divide-y divide-bordure">
        {missions.map((mission) => {
          const statut = lireReferentiel(STATUTS_MISSION, mission.statut);
          return (
            <li key={mission.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Briefcase className="size-4 shrink-0 text-texte-faible" />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/missions/${mission.id}`}
                  className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                >
                  {mission.compte.nom}
                </Link>
                <p className="truncate text-xs text-texte-doux">
                  {mission.besoin.titre}
                  {mission.agence ? ` · ${mission.agence.nom}` : ""}
                </p>
              </div>
              <span className="whitespace-nowrap text-xs text-texte-doux tabular-nums">
                {formaterDate(mission.demarrageReelLe ?? mission.demarragePrevuLe)}
                {mission.finQuiFaitFoi ? ` → ${formaterDate(mission.finQuiFaitFoi)}` : ""}
              </span>
              <span className="whitespace-nowrap text-xs text-texte tabular-nums">
                {/* Une mission vue par un accès partagé : chiffres réservés à sa société (règle 32). */}
                {mission.tjmVendu === null ? (
                  <span className="text-texte-faible">chiffres réservés à sa société</span>
                ) : (
                  <>{formaterNombre(mission.tjmVendu)} €</>
                )}
              </span>
              <Badge ton={statut.ton} petit>
                {statut.libelle}
              </Badge>
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}
