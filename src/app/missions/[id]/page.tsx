/**
 * Fiche d'une mission : le consultant, le client, les conditions, le cycle de
 * vie, les avenants et le journal des modifications.
 */

import { FormulaireMission } from "@/app/missions/[id]/formulaire-mission";
import { cleJour } from "@/lib/periodes";
import { aLaPermission } from "@/lib/services/droits";
import { fichesModifiables } from "@/lib/services/perimetre";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Briefcase, Building2, Contact, Euro, Gauge, House, Target, UserRound } from "lucide-react";
import { CADRE_CARTE_CHIFFRE, CarteChiffre } from "@/components/ui/carte-chiffre";
import { avancementMission, type AvancementMission } from "@/lib/missions";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, LigneInfo, Vide, BoutonLien } from "@/components/ui/primitives";
import { FormulairePieceMission } from "./pieces-mission";
import { GenererDocument } from "@/components/documents/generer-document";
import { AvenantsMission } from "./avenants-mission";
import { Badge } from "@/components/ui/badge";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { ReclamationsDeLaFiche } from "@/components/qualite/liste-reclamations";
import { SuiviDeLaMission } from "@/components/qualite/sections-suivi";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";
import { lireJournalReserve } from "@/lib/services/journal";
import { lireFicheMission, lireMission } from "@/lib/services/missions";
import { lireDemarrage } from "@/lib/services/demarrage";
import { CycleMission } from "@/app/missions/[id]/cycle-mission";
import { RepriseEnCours } from "@/components/manques/reprise-en-cours";
import { modifierChampMissionSurPlace, restaurer } from "@/app/missions/actions";
import { infosEntite, lireEntite } from "@/lib/entite";
import {
  MOTIFS_ANNULATION_MISSION,
  MOTIFS_FIN_MISSION,
  STATUTS_MISSION,
  TELETRAVAIL,
  libelle,
  lireReferentiel,
  remunerationDe,
} from "@/lib/referentiels";
import { cn, formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fonctionActive } from "@/lib/interrupteurs";
import { TauxOccupation } from "@/app/missions/[id]/taux-occupation";
import { HnoMission } from "@/app/missions/[id]/hno-mission";
import { lireContrats, lireVigilance } from "@/lib/services/contrats";
import { ContratsDeLaFiche } from "@/components/contrats/contrats-de-la-fiche";
import { VigilanceMission } from "@/components/contrats/vigilance-mission";
import { referenceMission } from "@/lib/plan-classement";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resultat = await lireMission(id, await contexteLecture());
  return { title: resultat.succes ? resultat.donnees.intitule : "Mission introuvable" };
}

/**
 * Les mois où des HNO peuvent se saisir, du plus récent au plus ancien : du
 * démarrage jusqu'au mois en cours (ou jusqu'à la fin réelle), deux ans au
 * plus — au-delà, une correction relève de la comptabilité.
 */
function moisDeLaMission(debut: Date | null, fin: Date | null): string[] {
  if (!debut) return [];
  const aujourdhui = new Date();
  const borne = fin && fin < aujourdhui ? fin : aujourdhui;
  const mois: string[] = [];
  const curseur = new Date(borne.getFullYear(), borne.getMonth(), 1);
  const premier = new Date(debut.getFullYear(), debut.getMonth(), 1);
  while (curseur >= premier && mois.length < 24) {
    mois.push(`${curseur.getFullYear()}-${String(curseur.getMonth() + 1).padStart(2, "0")}`);
    curseur.setMonth(curseur.getMonth() - 1);
  }
  return mois;
}

export default async function FicheMission({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const parametres = await searchParams;
  const contexte = await contexteLecture();

  // Lot 11b : contrats et vigilance, seulement si la fonction est allumée
  // (règle 40) — le service le revérifie de lui-même.
  const contratsActifs = fonctionActive("CONTRATS_VIGILANCE");
  const [fiche, journal, manques, contrats, vigilance] = await Promise.all([
    lireFicheMission(id, contexte),
    lireJournalReserve("MISSION", id, contexte),
    lireDemarrage(id, contexte),
    contratsActifs ? lireContrats({ source: "MISSION", id }, contexte) : null,
    contratsActifs ? lireVigilance(id, contexte) : null,
  ]);

  // Inexistante ou hors périmètre : la même réponse dans les deux cas.
  if (!fiche.succes) notFound();
  const mission = fiche.donnees;
  // 09/12/2026 : l'ordre de mission n'est proposé qu'à un SALARIÉ de VECTIO
  // (CDI, CDD) ; un statut inconnu le précise d'abord (le service refuse aussi).
  const salarie = remunerationDe(mission.candidat.propositionContrat ?? mission.candidat.typeContrat) === "SALAIRE";

  // CORRIGER SUR PLACE (audit « moins de clics », ligne 12) : démarrages,
  // fin prévue, lieu, télétravail — la décision même du service, rien en
  // « voir comme » ni sur une mission archivée, terminée ou annulée. Les
  // chiffres restent au formulaire ; le statut a ses gestes, le consultant
  // et le porteur ne changent pas ici.
  const surPlace =
    mission.archiveLe === null &&
    !mission.chiffresMasques &&
    mission.statut !== "TERMINEE" &&
    mission.statut !== "ANNULEE_AVANT_DEMARRAGE" &&
    (await fichesModifiables(contexte, "MISSION", [mission])).has(mission.id);
  const champSurPlace = (cle: string) => modifierChampMissionSurPlace.bind(null, mission.id, cle);

  const statut = lireReferentiel(STATUTS_MISSION, mission.statut);
  const entite = infosEntite(lireEntite(mission.entite));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Missions", href: "/missions" }, { libelle: mission.candidat.nom }]}
        titre={`Mission chez ${mission.compte.nom}`}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={entite.ton} petit title="Entité porteuse">
              {entite.libelle}
            </Badge>
            {/* La référence de la mission nomme son dossier de documents. */}
            <span className="font-mono text-xs" title="Référence de la mission">
              {referenceMission(mission.numero)}
            </span>
          </span>
        }
      />
      {/* Arrivé ici par « aller à » depuis un blocage : le bandeau ramène. */}
      <RepriseEnCours parametres={parametres} />

      <div className="space-y-6 p-8">
        {mission.archiveLe ? (
          <BandeauArchive
            archiveLe={mission.archiveLe}
            archivePar={mission.archivePar}
            restaurer={restaurer.bind(null, mission.id)}
            suppression={<SuppressionDeLaFiche objet="MISSION" id={mission.id} redirectionApres="/missions" />}
          />
        ) : null}

        {/* ---------------------------------------------------------------- */}
        {/*  Bandeau d'identité (fiche réorganisée, 10/12/2026) : qui, où,     */}
        {/*  quand, et « Corriger » en action SECONDAIRE (règle 64).           */}
        {/* ---------------------------------------------------------------- */}
        <section data-bandeau-mission="" className={cn(CADRE_CARTE_CHIFFRE, "flex flex-wrap items-center gap-x-5 gap-y-3")}>
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-full border border-marque/25 bg-marque/10 text-base font-bold text-marque-texte"
          >
            {initiales(mission.candidat.prenom, mission.candidat.nom)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold text-texte">
                <Link href={`/candidats/${mission.candidat.id}`} className="hover:text-marque-texte">
                  {nomComplet(mission.candidat.prenom, mission.candidat.nom)}
                </Link>
              </h2>
              <Badge ton={statut.ton} petit title={statut.aide}>
                {statut.libelle}
              </Badge>
            </div>
            <p className="truncate text-sm text-texte-doux">
              {[mission.candidat.titre ?? "Consultant", mission.compte.nom, mission.agence?.nom].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="text-right">
            <p className="label-vectio">Période</p>
            <p className="text-sm font-semibold text-texte tabular-nums">
              {formaterDate(mission.demarrageReelLe ?? mission.demarragePrevuLe)}
              {" → "}
              {mission.finReelleLe
                ? formaterDate(mission.finReelleLe)
                : mission.finQuiFaitFoi
                  ? formaterDate(mission.finQuiFaitFoi)
                  : "fin non fixée"}
            </p>
          </div>
          {/* Corrections terrain V1, point 7 : la mission se corrige. Le
              service décide qui (porteur et sa ligne) et quoi (TJM, coût).
              Ouvert, le formulaire prend toute la largeur du bandeau. */}
          {mission.archiveLe || mission.chiffresMasques ? null : (
            <FormulaireMission
              mission={{
                id: mission.id,
                compteId: mission.compteId,
                contactId: mission.contactId,
                agenceId: mission.agenceId,
                proprietaireId: mission.proprietaireId,
                entite: mission.entite,
                tjmVendu: mission.tjmVendu,
                coutJournalier: mission.coutJournalier,
                demarragePrevuLe: cleJour(mission.demarragePrevuLe),
                demarrageReelLe: mission.demarrageReelLe ? cleJour(mission.demarrageReelLe) : null,
                finPrevueLe: mission.finPrevueLe ? cleJour(mission.finPrevueLe) : null,
                lieu: mission.lieu,
                notes: mission.notes,
                fraisTransportsEnCommun: mission.fraisTransportsEnCommun,
                fraisForfaitSite: mission.fraisForfaitSite,
                fraisTicketRestaurant: mission.fraisTicketRestaurant,
              }}
              peutCorrigerTjm={aLaPermission(contexte, "PLACEMENT_SAISIR_TJM_VENDU")}
              peutCorrigerCout={aLaPermission(contexte, "FINANCE_MODIFIER_COUTS")}
            />
          )}
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* -------------------------------------------------------------- */}
          {/*  GAUCHE : les conditions, puis les heures non ouvrées           */}
          {/* -------------------------------------------------------------- */}
          <div className="min-w-0 space-y-6">
            <Carte data-conditions-mission="">
              <EnTeteCarte
                titre="Conditions"
                sousTitre={
                  mission.chiffresMasques
                    ? "Vous voyez cette mission par un accès partagé à son compte : ses chiffres restent à sa société."
                    : "Ce qui est vendu, et quand."
                }
              />
              {/* Ni coût ni marge sur la fiche, Founders compris (règle 55) :
                  la marge se lit dans Direction. Seul le TJM vendu reste. */}
              <div className="grid gap-3 px-5 pt-1 sm:grid-cols-3">
                <CarteChiffre
                  libelle="TJM vendu"
                  icone={Euro}
                  ton="marque"
                  valeur={mission.tjmVendu === null ? <Reserve /> : formaterNombre(mission.tjmVendu)}
                  suffixe={mission.tjmVendu === null ? undefined : "€ / jour"}
                />
                {/* Le taux sert à l'estimation du variable et à la vigilance ;
                    les ETP en mission comptent des personnes entières (lot 16). */}
                <CarteChiffre
                  libelle="Occupation"
                  icone={Gauge}
                  valeur={mission.tauxOccupation === null ? "100" : formaterNombre(mission.tauxOccupation)}
                  suffixe="%"
                  precision="Taux d'occupation"
                >
                  {mission.archiveLe === null ? (
                    <div className="mt-2 flex justify-start">
                      <TauxOccupation missionId={mission.id} taux={mission.tauxOccupation} modifiable />
                    </div>
                  ) : null}
                </CarteChiffre>
                <CarteChiffre
                  libelle="Télétravail"
                  icone={House}
                  valeur={
                    <span className="text-lg font-bold">
                      {mission.teletravail ? libelle(TELETRAVAIL, mission.teletravail) : "À préciser"}
                    </span>
                  }
                >
                  {surPlace ? (
                    <div className="mt-2">
                      <SelecteurRapide
                        valeurInitiale={mission.teletravail ?? ""}
                        options={TELETRAVAIL}
                        libelle="Télétravail de la mission"
                        enregistrer={champSurPlace("teletravail")}
                        invite="À préciser"
                        largeur="w-36"
                        aligne="debut"
                      />
                    </div>
                  ) : null}
                </CarteChiffre>
              </div>

              <div className="grid gap-x-8 px-5 pt-3 sm:grid-cols-2">
                <LigneInfo libelle="Démarrage prévu">
                  {surPlace && mission.demarrageReelLe === null ? (
                    <span data-mission-sur-place="">
                      <CelluleSurPlace
                        valeur={cleJour(mission.demarragePrevuLe)}
                        genre="date"
                        libelle="Démarrage prévu de la mission"
                        modifiable
                        affichage={<span>{formaterDate(mission.demarragePrevuLe)}</span>}
                        enregistrer={champSurPlace("demarragePrevuLe")}
                      />
                    </span>
                  ) : (
                    formaterDate(mission.demarragePrevuLe)
                  )}
                </LigneInfo>
                <LigneInfo libelle="Démarrage réel">
                  {/* Le D+ passe par « Démarrer » : la date réelle se corrige ensuite. */}
                  {surPlace && mission.demarrageReelLe ? (
                    <CelluleSurPlace
                      valeur={cleJour(mission.demarrageReelLe)}
                      genre="date"
                      libelle="Démarrage réel de la mission"
                      modifiable
                      affichage={<span>{formaterDate(mission.demarrageReelLe)}</span>}
                      enregistrer={champSurPlace("demarrageReelLe")}
                    />
                  ) : mission.demarrageReelLe ? (
                    formaterDate(mission.demarrageReelLe)
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Fin prévue">
                  {surPlace ? (
                    <CelluleSurPlace
                      valeur={mission.finPrevueLe ? cleJour(mission.finPrevueLe) : null}
                      genre="date"
                      libelle="Fin prévue de la mission"
                      modifiable
                      affichage={mission.finPrevueLe ? <span>{formaterDate(mission.finPrevueLe)}</span> : undefined}
                      enregistrer={champSurPlace("finPrevueLe")}
                    />
                  ) : mission.finPrevueLe ? (
                    formaterDate(mission.finPrevueLe)
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Fin qui fait foi">
                  {mission.finQuiFaitFoi ? formaterDate(mission.finQuiFaitFoi) : <Vide />}
                </LigneInfo>
                <LigneInfo libelle="Lieu">
                  {surPlace ? (
                    <CelluleSurPlace valeur={mission.lieu} libelle="Lieu de la mission" modifiable enregistrer={champSurPlace("lieu")} />
                  ) : (
                    (mission.lieu ?? <Vide />)
                  )}
                </LigneInfo>
                {mission.finReelleLe ? (
                  <LigneInfo libelle="Fin réelle">{formaterDate(mission.finReelleLe)}</LigneInfo>
                ) : null}
                {mission.motifAnnulation ? (
                  <LigneInfo libelle="Motif d'annulation">
                    {libelle(MOTIFS_ANNULATION_MISSION, mission.motifAnnulation)}
                  </LigneInfo>
                ) : null}
                {mission.motifFin ? (
                  <LigneInfo libelle="Motif de fin">{libelle(MOTIFS_FIN_MISSION, mission.motifFin)}</LigneInfo>
                ) : null}
              </div>

              <FriseAvancement
                avancement={
                  mission.statut === "TERMINEE" || mission.statut === "ANNULEE_AVANT_DEMARRAGE"
                    ? null
                    : avancementMission(mission.demarrageReelLe ?? mission.demarragePrevuLe, mission.finQuiFaitFoi, new Date())
                }
              />
              {mission.commentaireFin ? (
                <p className="border-t border-bordure px-5 py-3 text-sm text-texte-doux">{mission.commentaireFin}</p>
              ) : null}
            </Carte>

            {/* Lot A : les HNO, deux montants par mois. La finance de la
                mission, donc aux Founders (règle 55). */}
            {mission.financeMasquee ? null : (
              <HnoMission
                missionId={mission.id}
                lignes={mission.hnoMensuels}
                moisPossibles={moisDeLaMission(mission.demarrageReelLe ?? mission.demarragePrevuLe, mission.finReelleLe)}
                peutSaisir={!mission.archiveLe}
              />
            )}
          </div>

          {/* -------------------------------------------------------------- */}
          {/*  DROITE : d'où vient cette mission                              */}
          {/* -------------------------------------------------------------- */}
          <Carte className="h-fit" data-origine-mission="">
            <EnTeteCarte titre="D'où elle vient" sousTitre="Une mission naît toujours d'un besoin." />
            <div className="space-y-3 p-5">
              <LienFiche
                icone={<UserRound className="size-4" />}
                libelle="Consultant"
                href={`/candidats/${mission.candidat.id}`}
                titre={nomComplet(mission.candidat.prenom, mission.candidat.nom)}
                precision={mission.candidat.titre ?? "Consultant"}
              />
              <LienFiche
                icone={<Building2 className="size-4" />}
                libelle="Compte"
                href={`/comptes/${mission.compte.id}`}
                titre={mission.compte.nom}
                precision="Le client"
              />
              {/* L'interlocuteur client : le demandeur du besoin d'origine. Hors
                  de vue (règle 17), on montre le compte sans nommer personne. */}
              {mission.interlocuteur?.visible ? (
                <LienFiche
                  icone={<Contact className="size-4" />}
                  libelle="Interlocuteur client"
                  href={`/contacts/${mission.interlocuteur.id}`}
                  titre={nomComplet(mission.interlocuteur.prenom, mission.interlocuteur.nom)}
                  precision={mission.interlocuteur.intitulePoste ?? "Fonction non renseignée"}
                />
              ) : (
                <div data-interlocuteur-masque="" className="flex items-center gap-3 rounded-lg border border-dashed border-bordure px-3 py-2">
                  <span className="text-texte-faible">
                    <Contact className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="label-vectio block">Interlocuteur client</span>
                    <span className="block truncate text-sm text-texte-doux">
                      {mission.interlocuteur
                        ? `Un interlocuteur chez ${mission.compte.nom}`
                        : "Contact client non renseigné"}
                    </span>
                  </span>
                </div>
              )}
              <LienFiche
                icone={<Target className="size-4" />}
                libelle="Besoin"
                href={`/besoins/${mission.besoin.id}`}
                titre={mission.besoin.titre}
                precision={
                  mission.positionnement?.rPlusLe ? `R+ du ${formaterDate(mission.positionnement.rPlusLe)}` : "Besoin d'origine"
                }
              />
              <div className="border-t border-bordure pt-2">
                <LigneInfo libelle="Portée par">
                  {mission.proprietaire ? nomComplet(mission.proprietaire.prenom, mission.proprietaire.nom) : <Vide />}
                </LigneInfo>
                <LigneInfo libelle="Agence">{mission.agence?.nom ?? <Vide />}</LigneInfo>
              </div>
            </div>
          </Carte>
        </div>

        {/* ---------------------------------------------------------------- */}
        {/*  Le cycle de vie                                                  */}
        {/* ---------------------------------------------------------------- */}
        {mission.archiveLe ? null : (
          <Carte>
            <EnTeteCarte
              titre="Cycle de vie"
              sousTitre="Ce que vous pouvez faire avancer depuis ici."
            />
            <CycleMission
              missionId={mission.id}
              statut={mission.statut}
              manquesPourLeDPlus={manques.succes && manques.donnees.statutMission === "A_DEMARRER" ? manques.donnees.manquesHorsPanneau.map((manque) => manque.libelle) : []}
            />
          </Carte>
        )}

        {/* ---------------------------------------------------------------- */}
        {/*  Avenants et pièces jointes                                       */}
        {/* ---------------------------------------------------------------- */}
        <div className="grid gap-6 xl:grid-cols-2">
          <Carte>
            <EnTeteCarte
              titre="Renouvellements"
              sousTitre="Seul un avenant signé repousse l'échéance."
            />
            <AvenantsMission
              missionId={mission.id}
              avenants={mission.renouvellements}
              archives={mission.renouvellementsArchives}
              modifiable={mission.archiveLe === null}
              financeVisible={!mission.financeMasquee}
            />
          </Carte>

          <Carte id="documents" className="scroll-mt-24">
            {/*
                LE DÉPÔT SE FAIT ICI, et c'est un correctif. L'en-tête renvoyait
                auparavant vers la fiche du consultant — où le formulaire
                n'envoie qu'un `candidatId`, jamais le `missionId` que le D+
                exige. On y déposait donc un ordre de mission que le contrôle
                ne voyait pas, et le D+ restait inatteignable pour toujours.
            */}
            <EnTeteCarte
              titre="Pièces jointes"
              sousTitre="L'ordre de mission et les avenants se déposent ici. Le CV et le contrat de travail, eux, vivent sur la fiche du consultant."
              action={
                <BoutonLien
                  href={`/candidats/${mission.candidat.id}`}
                  variante="fantome"
                  taille="sm"
                >
                  Ouvrir sa fiche
                </BoutonLien>
              }
            />
            {mission.documents.length === 0 ? (
              <p className="px-5 py-4 text-sm text-texte-doux">
                Aucune pièce rattachée à cette mission. L&apos;ordre de mission se dépose au D+ ou après : il est rappelé dans « À compléter » tant qu&apos;il manque.
              </p>
            ) : (
              <ul className="divide-y divide-bordure">
                {mission.documents.map((document) => (
                  <li key={document.id} className="flex items-center gap-3 px-5 py-3">
                    <Briefcase className="size-4 shrink-0 text-texte-faible" />
                    <Link
                      href={`/documents/${document.id}`}
                      className="min-w-0 flex-1 truncate text-sm text-texte transition-colors hover:text-marque-texte"
                    >
                      {document.nomFichier}
                    </Link>
                    {/* Généré par le CRM : pas signé, il ne vaut pas la pièce du D+. */}
                    {document.modeleVersionId ? (
                      <Badge ton="neutre" petit>
                        Généré, non signé
                      </Badge>
                    ) : null}
                    <span className="shrink-0 text-xs text-texte-doux">
                      {formaterDate(document.creeLe)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {/* Lot « Documents de mission » : l'ordre et le suivi se GÉNÈRENT
                ici ; la version signée se dépose ensuite, juste en dessous. */}
            {mission.archiveLe || !fonctionActive("DOCUMENTS_MISSION") ? null : (
              <div className="flex flex-wrap items-start gap-2 border-t border-bordure px-5 py-3">
                {/* Lot A : l'ordre de mission ne concerne qu'un salarié. */}
                {salarie ? <GenererDocument type="ORDRE_MISSION" ficheId={mission.id} libelle="L'ordre de mission" /> : null}
                <GenererDocument type="SUIVI_MISSION" ficheId={mission.id} libelle="Le suivi de mission" />
              </div>
            )}
            {/* Une mission archivée est en lecture seule (règle 8). */}
            {mission.archiveLe ? null : (
              <FormulairePieceMission
                missionId={mission.id}
                candidatId={mission.candidat.id}
                typeParDefaut={mission.statut === "A_DEMARRER" && salarie ? "ORDRE_MISSION" : "AVENANT"}
              />
            )}
          </Carte>
        </div>

        {contrats?.succes || vigilance?.succes ? (
          <div className="grid gap-6 xl:grid-cols-2">
            {contrats?.succes ? (
              <Carte>
                <EnTeteCarte
                  titre="Contrats de la mission"
                  sousTitre="Pour un freelance ou un porté, le contrat de sous-traitance au D+ ; l'avenant au renouvellement. Le document généré est un brouillon : seule sa version signée compte."
                />
                <ContratsDeLaFiche source="MISSION" ficheId={mission.id} donnees={contrats.donnees} />
              </Carte>
            ) : null}
            {vigilance?.succes ? (
              <Carte id="vigilance" className="scroll-mt-24">
                <EnTeteCarte
                  titre="Vigilance du sous-traitant"
                  sousTitre="Code du travail, L8222-1 : à partir de 5 000 € HT, les pièces à la conclusion, puis tous les six mois."
                />
                <VigilanceMission missionId={mission.id} vigilance={vigilance.donnees} aujourdhui={cleJour(new Date())} />
              </Carte>
            ) : null}
          </div>
        ) : null}

        {mission.notes ? (
          <Carte>
            <EnTeteCarte titre="Notes" />
            <p className="whitespace-pre-wrap px-5 py-4 text-sm text-texte-doux">{mission.notes}</p>
          </Carte>
        ) : null}

        <SuiviDeLaMission contexte={contexte} missionId={mission.id} />

        <ReclamationsDeLaFiche
          contexte={contexte}
          filtre={{ missionId: mission.id }}
          adresseDeclarer={`/qualite/reclamations/nouvelle?mission=${mission.id}`}
          modifiable={!mission.archiveLe}
          messageVide="Aucune réclamation sur cette mission."
        />

        {journal ? <JournalModifications evenements={journal.evenements} total={journal.total} /> : null}
      </div>
    </>
  );
}

/** Une fiche liée, avec son icône : consultant, client, besoin. */
function LienFiche({
  icone,
  libelle,
  href,
  titre,
  precision,
}: {
  icone: React.ReactNode;
  libelle: string;
  href: string;
  titre: string;
  precision: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-lg border border-bordure px-3 py-2 transition-colors hover:border-bordure-forte hover:bg-survol"
    >
      <span className="text-texte-faible">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="label-vectio block">{libelle}</span>
        <span className="block truncate text-sm font-medium text-texte">{titre}</span>
        <span className="block truncate text-xs text-texte-doux">{precision}</span>
      </span>
    </Link>
  );
}

/** « Jean Dupont » → « JD » : l'avatar du bandeau, sans photo. */
function initiales(prenom: string | null, nom: string | null): string {
  return `${(prenom ?? "").trim().charAt(0)}${(nom ?? "").trim().charAt(0)}`.toUpperCase() || "?";
}

/** La frise d'avancement : du démarrage à la fin qui fait foi (calcul pur, `avancementMission`). */
function FriseAvancement({ avancement }: { avancement: AvancementMission | null }) {
  if (!avancement) return null;
  const pourcentage = avancement.etat === "EN_COURS" ? avancement.pourcentage : avancement.etat === "TERMINEE" ? 100 : 0;
  const legende =
    avancement.etat === "A_VENIR"
      ? `Démarre dans ${avancement.joursAvantDebut} jour${avancement.joursAvantDebut > 1 ? "s" : ""}`
      : avancement.etat === "EN_COURS"
        ? `${avancement.pourcentage} % écoulé · ${avancement.joursRestants} jour${avancement.joursRestants > 1 ? "s" : ""} restant${avancement.joursRestants > 1 ? "s" : ""}`
        : avancement.etat === "SANS_FIN"
          ? `En cours depuis ${avancement.joursEcoules} jour${avancement.joursEcoules > 1 ? "s" : ""} · fin non fixée`
          : "Échéance atteinte";
  return (
    <div data-frise-mission="" className="border-t border-bordure px-5 py-4">
      <div className="flex items-center justify-between gap-3 text-xs text-texte-doux">
        <span className="label-vectio">Avancement</span>
        <span>{legende}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Avancement de la mission"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pourcentage}
        className="mt-2 h-2 overflow-hidden rounded-full bg-survol"
      >
        <div className="h-full rounded-full bg-marque" style={{ width: `${pourcentage}%` }} />
      </div>
    </div>
  );
}

/** Un chiffre masqué n'est pas un chiffre vide : on dit pourquoi (règle 32). */
function Reserve() {
  return <span className="text-texte-faible">Réservé à sa société</span>;
}
