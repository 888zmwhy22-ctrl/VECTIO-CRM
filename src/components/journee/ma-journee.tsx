/**
 * =============================================================================
 *  Ma journée (lot 10b, maquette Main.dc.html)
 * =============================================================================
 *  « Un écran d'accueil par rôle » (principe 4 de la vision) : chacun arrive
 *  là où il AGIT. Pour un ingénieur d'affaires, c'est sa journée — où il en
 *  est, ce qui l'attend, et dans quel ordre :
 *
 *    1. RT à closer — une réponse client attendue rapporte plus que tout ;
 *    2. besoins à staffer — le plus urgent d'abord ;
 *    3. rendez-vous à préparer ;
 *    4. ma prospection du jour — sa TAILLE et sa PLACE suivent la charge :
 *       en tête et doublée quand l'agenda est à remplir, en pause quand les
 *       besoins débordent.
 *
 *  L'ÉCRAN NE DÉCIDE RIEN : la charge, la bannière, l'ordre des besoins,
 *  « fixés par » et la part de chacun viennent de `lireMaJournee`
 *  (`src/lib/services/ma-journee.ts`), qui lit les seuils du lot 10a. Le
 *  même service répond à l'API.
 *
 *  Monté par `src/app/ma-journee/page.tsx` (le menu) et par
 *  `src/app/page.tsx` (l'accueil, quand c'est celui de la personne).
 * =============================================================================
 */

import { EnvoiPointEnUnClic } from "@/components/journee/envoi-point-en-un-clic";
import { ConfirmerRdvFlunter } from "@/components/journee/confirmer-rdv-flunter";
import { RdvDejaBookes } from "@/components/journee/rdv-deja-bookes";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import {
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  FileWarning,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  ListChecks,
  Phone,
  PhoneCall,
  ShieldAlert,
  Users,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { RelanceRendezVous } from "@/components/activite/relance-rendez-vous";
import { DemandesAccord } from "@/components/demarrage/decision-accord";
import { cn, formaterNombre } from "@/lib/utils";
import { dollarsEnClair } from "@/lib/ia/tarifs";
import { RELANCES_QUALITE, RELANCES_RH, RELANCES_SUIVI, lireReferentiel } from "@/lib/referentiels";
import { adresseDossierRh } from "@/lib/entretiens-parcours";
import { lireMaJournee, type MaJournee } from "@/lib/services/ma-journee";
import { relectureFlunterPossible } from "@/lib/services/flunter-envoi";
import { RelectureFlunter } from "@/components/flunter/relecture-flunter";
import { RdvOutlookAConfirmer } from "@/components/journee/rdv-outlook-a-confirmer";
import { agendaOutlookPossible } from "@/lib/services/rdv-outlook";
import { ValiderPointEnUnClic } from "@/components/journee/valider-point-en-un-clic";
import { famillesDuSuivi, regrouperPointsAValider, type FamilleSuivi } from "@/lib/journee-refondue";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import type { RappelsPointHebdo } from "@/lib/services/points-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";

const JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" });
const DATE_COURTE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });
const HEURE = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

function pluriel(n: number, mot: string, motPluriel = `${mot}s`): string {
  return `${formaterNombre(n)} ${n > 1 ? motPluriel : mot}`;
}

/**
 * L'écran « Ma journée », premier onglet du tableau de bord depuis le lot
 * 10h (`/tableau-de-bord?onglet=journee`).
 */
export async function MaJournee({ onglets }: { onglets?: ReactNode } = {}) {
  const contexte = await contexteLecture();
  const [resultat, demandesEnAttente] = await Promise.all([
    lireMaJournee(contexte),
    // Lot 10h : les demandes d'accès n'ont plus d'entrée de menu. Celui qui
    // doit en décider les voit ici, dès le matin — et le service ne compte
    // que celles qui l'attendent, LUI.
    compterDemandesEnAttente(contexte),
  ]);
  const journee = resultat.succes ? resultat.donnees : null;

  if (!journee) {
    return (
      <>
        <EnTetePage onglets={onglets} titre="Ma journée" sousTitre="Connectez-vous pour voir votre journée." />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Personne n'est connecté" description="Votre journée apparaît dès que vous êtes identifié." action={<ActionEtatVide href="/connexion">Se connecter</ActionEtatVide>} />
        </div>
      </>
    );
  }


  const alerteAcces = demandesEnAttente > 0 ? (
      <Link
        href="/acces"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-attention/40 bg-attention-doux px-4 py-3 text-sm text-texte transition-colors hover:border-attention"
      >
        <ShieldAlert className="size-4 shrink-0 text-attention" />
        <span className="font-semibold">
          {pluriel(demandesEnAttente, "demande d'accès", "demandes d'accès")} à un compte
          {demandesEnAttente > 1 ? " attendent" : " attend"} votre décision
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-marque-texte">
          Décider <ArrowRight className="size-3.5" />
        </span>
      </Link>
    ) : null;
  const alerteRgpd = journee.informationsRgpdEnRetard.length > 0 ? (
      <Carte aria-label="Information RGPD en retard" className="border-danger/40 p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <ShieldAlert className="h-4 w-4 text-danger" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Information RGPD en retard</h2>
          <span className="ml-auto text-xs text-texte-doux">
            {pluriel(journee.informationsRgpdEnRetard.length, "candidat")} à informer
          </span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.informationsRgpdEnRetard.map((candidat) => (
            <li key={candidat.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <Link href={`/candidats/${candidat.id}#information-rgpd`} className="font-semibold text-texte hover:text-marque-texte">
                {candidat.prenom} {candidat.nom}
              </Link>
              <span className="text-xs text-danger">
                dû le {candidat.informationRgpdAvantLe ? DATE_COURTE.format(candidat.informationRgpdAvantLe) : "—"}
              </span>
              <span className="text-xs text-texte-doux">{candidat.email ?? "aucune adresse email sur la fiche"}</span>
            </li>
          ))}
        </ul>
      </Carte>
    ) : null;
  const alerteIa = journee.alerteIa ? (
      <Carte aria-label="Appels à Claude" data-alerte-ia={journee.alerteIa.etat} className="flex flex-wrap items-center gap-3 p-4">
        <Badge ton={journee.alerteIa.etat === "ATTEINT" ? "danger" : "attention"} petit>
          {journee.alerteIa.etat === "ATTEINT" ? "Plafond atteint" : "Alerte"}
        </Badge>
        <p className="flex-1 text-sm text-texte">
          Appels à Claude : {dollarsEnClair(journee.alerteIa.consommeMicrodollars)} ce mois-ci, sur un plafond de{" "}
          {journee.alerteIa.plafondDollars} $.
          {journee.alerteIa.etat === "ATTEINT" ? " Plus aucun appel ne part : le CRM lit par les règles." : ""}
        </p>
        <Link href="/administration/ia" className="text-sm font-semibold text-marque-texte hover:underline">
          Voir les appels
        </Link>
      </Carte>
    ) : null;
  const alerteSuivi = journee.relancesSuivi.length + journee.relancesEvaluation.length > 0 ? (
      <Carte aria-label="Suivi des missions" className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <ShieldAlert className="h-4 w-4 text-marque-texte" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Suivi des missions</h2>
          <span className="ml-auto text-xs text-texte-doux">{pluriel(journee.relancesSuivi.length + journee.relancesEvaluation.length, "geste")} à faire</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.relancesSuivi.map((relance) => {
            const quoi = lireReferentiel(RELANCES_SUIVI, relance.quoi);
            return (
              <li key={`${relance.missionId}-${relance.quoi}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/missions/${relance.missionId}`} className="font-semibold text-texte hover:text-marque-texte">
                  {relance.libelle}
                </Link>
                <Badge ton={relance.enRetard ? "danger" : quoi.ton} petit>
                  {quoi.libelle}
                </Badge>
                <span className={cn("text-xs", relance.enRetard ? "text-danger" : "text-texte-doux")}>
                  {relance.enRetard ? "en retard depuis le" : "pour le"} {DATE_COURTE.format(relance.dueLe)}
                </span>
              </li>
            );
          })}
          {journee.relancesEvaluation.map((relance) => {
            const quoi = lireReferentiel(RELANCES_SUIVI, relance.quoi);
            return (
              <li key={`${relance.candidatId}-${relance.quoi}-${relance.dueLe.getTime()}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/consultants/${relance.candidatId}`} className="font-semibold text-texte hover:text-marque-texte">
                  {relance.libelle}
                </Link>
                <Badge ton={relance.enRetard ? "danger" : quoi.ton} petit>
                  {quoi.libelle}
                </Badge>
                <span className={cn("text-xs", relance.enRetard ? "text-danger" : "text-texte-doux")}>
                  {relance.enRetard ? "en retard depuis le" : "pour le"} {DATE_COURTE.format(relance.dueLe)}
                </span>
              </li>
            );
          })}
        </ul>
      </Carte>
    ) : null;
  const alerteRh = journee.relancesRh.length > 0 ? (
      <Carte aria-label="Bilans et entretiens" className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <ShieldAlert className="h-4 w-4 text-marque-texte" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Bilans et entretiens</h2>
          <span className="ml-auto text-xs text-texte-doux">{pluriel(journee.relancesRh.length, "geste")} à faire</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.relancesRh.map((relance) => {
            const quoi = lireReferentiel(RELANCES_RH, relance.quoi);
            return (
              <li key={`${relance.personne.id}-${relance.quoi}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={adresseDossierRh(relance.personne)} className="font-semibold text-texte hover:text-marque-texte">
                  {relance.nom}
                </Link>
                <Badge ton={relance.enRetard ? "danger" : quoi.ton} petit>
                  {quoi.libelle}
                </Badge>
                {relance.dueLe ? (
                  <span className={cn("text-xs", relance.enRetard ? "text-danger" : "text-texte-doux")}>
                    {relance.enRetard ? "en retard depuis le" : "pour le"} {DATE_COURTE.format(relance.dueLe)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Carte>
    ) : null;
  const alerteDocuments = journee.actionsDocuments.length > 0 ? (
      <Carte aria-label="Actions requises : documents" className="p-0" data-actions-documents>
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <FileWarning className="h-4 w-4 text-attention" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Action requise : documents</h2>
          <span className="ml-auto text-xs text-texte-doux">{pluriel(journee.actionsDocuments.length, "geste")} à faire</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.actionsDocuments.map((action) =>
            action.quoi === "VIGILANCE" ? (
              <li key={`v-${action.missionId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/missions/${action.missionId}#vigilance`} className="font-semibold text-texte hover:text-marque-texte">
                  {action.reference} · {action.client}
                </Link>
                <Badge ton={action.echue ? "danger" : "attention"} petit>
                  Vigilance sous-traitant
                </Badge>
                <span className="text-xs text-texte-doux">{action.pieces.join(", ")}</span>
              </li>
            ) : (
              <li key={`c-${action.compteId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/comptes/${action.compteId}?onglet=informations#contrats-client`} className="font-semibold text-texte hover:text-marque-texte">
                  {action.compte}
                </Link>
                <Badge ton={action.echu ? "danger" : "attention"} petit>
                  Contrat client
                </Badge>
                <span className={cn("text-xs", action.echu ? "text-danger" : "text-texte-doux")}>
                  {action.echu ? "échu le" : "à renouveler avant le"} {DATE_COURTE.format(new Date(`${action.echeanceLe}T12:00:00`))}
                </span>
              </li>
            ),
          )}
        </ul>
      </Carte>
    ) : null;
  const alerteQualite = journee.relancesQualite.length > 0 ? (
      <Carte aria-label="Registre qualité" className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <ShieldAlert className="h-4 w-4 text-attention" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Registre qualité</h2>
          <span className="ml-auto text-xs text-texte-doux">{pluriel(journee.relancesQualite.length, "geste")} à faire</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.relancesQualite.map((relance, index) => {
            const quoi = lireReferentiel(RELANCES_QUALITE, relance.quoi);
            return (
              <li key={`${relance.reclamationId}-${relance.quoi}-${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/qualite/reclamations/${relance.reclamationId}`} className="font-semibold text-texte hover:text-marque-texte">
                  {relance.numero} · {relance.titre}
                </Link>
                <Badge ton={relance.enRetard ? "danger" : quoi.ton} petit>
                  {quoi.libelle}
                </Badge>
                {relance.echeanceLe ? (
                  <span className={cn("text-xs", relance.enRetard ? "text-danger" : "text-texte-doux")}>
                    {relance.enRetard ? "en retard depuis le" : "pour le"} {DATE_COURTE.format(relance.echeanceLe)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Carte>
    ) : null;
  const alerteAccords = journee.accordsADonner.length > 0 ? <DemandesAccord demandes={journee.accordsADonner} /> : null;
  const alerteVenteCroisee = journee.avisVenteCroisee.length > 0 ? (
      <Carte className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <Users className="h-4 w-4 text-marque-texte" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">Sur tes besoins</h2>
          <span className="ml-auto text-xs text-texte-doux">7 derniers jours</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.avisVenteCroisee.map((avis, index) => (
            <li key={`${avis.besoinId}-${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="text-texte">
                <strong className="font-semibold">{avis.auteur}</strong>{" "}
                {avis.geste === "CV" ? "a envoyé le CV de" : "a présenté en RT"}{" "}
                <strong className="font-semibold">{avis.candidat}</strong> sur ton besoin{" "}
                <Link href={`/besoins/${avis.besoinId}`} className="text-marque-texte hover:text-marque-texte-fort">
                  {avis.reference}
                </Link>
              </span>
              <span className="text-xs text-texte-doux">
                {avis.titre} · {DATE_COURTE.format(avis.date)}
              </span>
            </li>
          ))}
        </ul>
      </Carte>
    ) : null;
  // Ma journée (refondue le 10/12/2026) : le business d'abord, toujours
  // visible ; suivi et administration dans UNE section repliée. Les mêmes
  // blocs qu'avant : rien n'est lu ni montré à qui ne le voyait pas déjà.
  // Lot « Flunter » : les appels passés dans Flunter se relisent à
  // l'ouverture (au plus une fois toutes les cinq minutes, jamais en « voir
  // comme »), pour que les cold calls du jour soient comptés sans bouton.
  // DEPUIS LE 11/12/2026, APRÈS l'affichage : la page ne les attend plus,
  // `RelectureFlunter` la rafraîchit quand ils sont lus.
  return (
    <>
      {relectureFlunterPossible(contexte) ? <RelectureFlunter /> : null}
      <JourneeRefondue
        journee={journee}
        onglets={onglets}
        demandesEnAttente={demandesEnAttente}
        business={{
          accords: alerteAccords,
          venteCroisee: alerteVenteCroisee,
          // 18/12/2026 : les rendez-vous de l'agenda Outlook, lus APRÈS
          // l'affichage (comme la relecture Flunter), jamais en « voir comme ».
          agendaOutlook: agendaOutlookPossible(contexte) ? <RdvOutlookAConfirmer /> : null,
        }}
        administration={{
          rh: alerteRh,
          documents: alerteDocuments,
          qualite: alerteQualite,
          suivi: alerteSuivi,
          rgpd: alerteRgpd,
          acces: alerteAcces,
          ia: alerteIa,
        }}
      />
    </>
  );
}

/* =============================================================================
 *  MA JOURNÉE (refondue le 10/12/2026)
 * =============================================================================
 *  Décision de Louis : « voici ce qui rapporte le plus aujourd'hui ». De haut
 *  en bas : trois cartes business TOUJOURS visibles (RDV Flunter à
 *  confirmer, clients à rappeler, pipeline), puis UNE section repliée
 *  « Suivi & administration » qui annonce ses compteurs fermée.
 *
 *  SEULEMENT L'ACTIONNABLE (décision de Louis du 14/12/2026) : la priorité
 *  du jour (conseil « N appels pour poser N RDV », état de charge, « Démarrer
 *  mes appels »), la carte des objectifs du mois et les comptes à travailler
 *  ont quitté l'écran. Rien n'est recalculé à leur place : leurs lectures
 *  restent dans `lireMaJournee` et servent ailleurs (objectifs, Mode appel,
 *  intelligence de compte).
 *
 *  Rien n'est lu ici : tout vient de `lireMaJournee` et des blocs déjà
 *  construits plus haut (mêmes permissions, mêmes visibilités). Les replis
 *  sont des <details> natifs : ni script, ni minuteur (règle 20).
 * ============================================================================= */

type BlocsBusiness = { accords: ReactNode; venteCroisee: ReactNode; agendaOutlook: ReactNode };
type BlocsAdministration = {
  rh: ReactNode;
  documents: ReactNode;
  qualite: ReactNode;
  suivi: ReactNode;
  rgpd: ReactNode;
  acces: ReactNode;
  ia: ReactNode;
};

function JourneeRefondue({
  journee,
  onglets,
  demandesEnAttente,
  business,
  administration,
}: {
  journee: MaJournee;
  onglets?: ReactNode;
  demandesEnAttente: number;
  business: BlocsBusiness;
  administration: BlocsAdministration;
}) {
  const familles = famillesDuSuivi({
    pointsHebdo: journee.pointHebdo
      ? {
          mesPoints: journee.pointHebdo.mesPoints.length,
          aValider: journee.pointHebdo.aValider.length,
          enRetard: journee.pointHebdo.mesPoints.some((point) => point.etat === "EN_RETARD"),
        }
      : null,
    bilans: { nombre: journee.relancesRh.length, enRetard: journee.relancesRh.some((r) => r.enRetard) },
    documents: {
      nombre: journee.actionsDocuments.length,
      enRetard: journee.actionsDocuments.some((action) => (action.quoi === "VIGILANCE" ? action.echue : action.echu)),
    },
    qualite: { nombre: journee.relancesQualite.length, enRetard: journee.relancesQualite.some((r) => r.enRetard) },
    suiviMissions: {
      nombre: journee.relancesSuivi.length + journee.relancesEvaluation.length,
      enRetard: [...journee.relancesSuivi, ...journee.relancesEvaluation].some((r) => r.enRetard),
    },
    rgpd: journee.informationsRgpdEnRetard.length,
    acces: demandesEnAttente,
    ia: journee.alerteIa ? (journee.alerteIa.etat === "ATTEINT" ? "ATTEINT" : "ALERTE") : null,
    aCompleter: journee.aCompleter.total,
    references: journee.referencesAPrendre.total,
  });
  const contenus: Record<FamilleSuivi, ReactNode> = {
    POINTS_HEBDO: journee.pointHebdo ? <PointsHebdoRegroupes rappel={journee.pointHebdo} /> : null,
    BILANS: administration.rh,
    DOCUMENTS: administration.documents,
    QUALITE: administration.qualite,
    SUIVI_MISSIONS: administration.suivi,
    RGPD: administration.rgpd,
    ACCES: administration.acces,
    IA: administration.ia,
    REFERENCES: <ReferencesEnLignes references={journee.referencesAPrendre} />,
    A_COMPLETER: <ACompleterEnLignes aCompleter={journee.aCompleter} />,
  };

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre={journee.prenom ? `Bonjour ${journee.prenom}` : "Ma journée"}
        sousTitre={`${JOUR.format(journee.maintenant).replace(/^./, (c) => c.toUpperCase())} · voici ce qui rapporte le plus aujourd'hui`}
      />

      <div className="space-y-6 p-4 sm:p-8" data-journee-refondue="">
        {/* --- À traiter maintenant : trois cartes, jamais repliées ---------- */}
        <section aria-label="À traiter maintenant" className="space-y-4" data-journee-a-traiter="">
          <h2 className="text-xs font-semibold tracking-wider text-texte-doux uppercase">À traiter maintenant</h2>
          <div className="grid gap-4 lg:grid-cols-3">
            <CarteRdvAConfirmer rdvFlunter={journee.rdvFlunter} />
            <CarteClientsARappeler clients={journee.clientsSansNouvelles} />
            <CartePipeline journee={journee} />
          </div>
          {business.agendaOutlook}
          <CarteARecontacter aRecontacter={journee.aRecontacter} />
          {/* Un rendez-vous dont on ne sait pas s'il a eu lieu fausse les
              chiffres de la semaine : il se conclut ici, dans le business. */}
          {journee.relance.length > 0 ? (
            <Carte>
              <RelanceRendezVous rendezVous={journee.relance} />
            </Carte>
          ) : null}
          {business.accords}
          {business.venteCroisee}
        </section>

        {/* --- Suivi & administration : UNE section, repliée ----------------- */}
        {familles.length > 0 ? (
          <details className="group rounded-xl border border-bordure bg-surface" data-suivi-administration="">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
              <span className="font-semibold text-texte">Suivi &amp; administration</span>
              <span className="flex flex-wrap gap-2">
                {familles.map((famille) => (
                  <span
                    key={famille.famille}
                    data-compteur-famille={famille.famille}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs",
                      famille.urgent ? "border-danger/40 bg-danger-doux text-danger" : "border-bordure text-texte-doux",
                    )}
                  >
                    {famille.libelle} <strong className="font-semibold tabular-nums">{famille.nombre}</strong>
                  </span>
                ))}
              </span>
              <ChevronDown aria-hidden className="ml-auto size-4 text-texte-doux transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-bordure p-4">
              {familles.map((famille) => (
                <Fragment key={famille.famille}>{contenus[famille.famille]}</Fragment>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </>
  );
}

/** L'en-tête commun des trois cartes « À traiter maintenant ». */
function EnTeteBusiness({ icone, titre, nombre }: { icone: ReactNode; titre: string; nombre: number | null }) {
  return (
    <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
      {icone}
      <h3 className="text-sm font-semibold text-texte">{titre}</h3>
      {nombre !== null ? (
        <span className={cn("ml-auto text-sm font-bold tabular-nums", nombre > 0 ? "text-marque-texte" : "text-texte-faible")}>
          {nombre}
        </span>
      ) : null}
    </div>
  );
}

/** a. Les rendez-vous pris via Flunter, à consigner en P+ — visibles sans rien déplier. */
function CarteRdvAConfirmer({ rdvFlunter }: { rdvFlunter: MaJournee["rdvFlunter"] }) {
  return (
    <Carte aria-label="Rendez-vous à confirmer" data-bloc-business="rdv-flunter" data-rdv-flunter="" className="p-0">
      <EnTeteBusiness
        icone={<CalendarCheck className="h-4 w-4 text-marque-texte" aria-hidden />}
        titre="Rendez-vous à confirmer"
        nombre={rdvFlunter.total}
      />
      {rdvFlunter.total === 0 ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Aucun rendez-vous pris via Flunter en attente de son P+.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {rdvFlunter.lignes.map((rdv) => (
            <li key={rdv.contactId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="flex min-w-0 flex-col">
                <Link href={`/contacts/${rdv.contactId}`} className="font-semibold text-texte hover:text-marque-texte">
                  {rdv.nom}
                </Link>
                <span className="text-xs text-texte-doux">
                  {rdv.compte ? `${rdv.compte.nom} · ` : ""}appel du {DATE_COURTE.format(rdv.appelLe)}
                </span>
                {/* 19/12/2026 : ce qui est déjà booké avec ce contact, sans ouvrir la fiche. */}
                <RdvDejaBookes bookes={rdv.dejaBookes} autres={rdv.autresBookes} marque={rdv.contactId} />
              </span>
              <span className="ml-auto">
                <ConfirmerRdvFlunter contactId={rdv.contactId} nom={rdv.nom} dejaBooke={rdv.dejaBookes.some((booke) => booke.proche)} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {rdvFlunter.total > rdvFlunter.lignes.length ? (
        <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
          + {rdvFlunter.total - rdvFlunter.lignes.length} autres
        </p>
      ) : null}
    </Carte>
  );
}

/**
 * À recontacter (15/12/2026) : mes relances DATÉES convenues, hors RDV pris à
 * venir (`lireContactsARecontacter`), la date en face — le retard en rouge.
 * Jamais repliée : rien ne doit être oublié.
 */
function CarteARecontacter({ aRecontacter }: { aRecontacter: MaJournee["aRecontacter"] }) {
  return (
    <Carte aria-label="À recontacter" data-bloc-business="a-recontacter" data-a-recontacter="" className="p-0">
      <EnTeteBusiness
        icone={<CalendarClock className="h-4 w-4 text-marque-texte" aria-hidden />}
        titre="À recontacter"
        nombre={aRecontacter.total}
      />
      {aRecontacter.total === 0 ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Aucune relance datée ne vous attend.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {aRecontacter.lignes.map((ligne) => (
            <li
              key={ligne.contactId}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm"
              data-a-recontacter-ligne={ligne.contactId}
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold text-texte">{ligne.nom}</span>
                {ligne.compte ? <span className="text-xs text-texte-doux">{ligne.compte.nom}</span> : null}
              </span>
              <span
                className={cn("text-xs tabular-nums", ligne.enRetard ? "font-semibold text-danger" : "text-texte")}
                data-relance={ligne.relanceLe.toISOString()}
              >
                {`${ligne.enRetard ? "en retard · " : ""}relance le ${DATE_COURTE.format(ligne.relanceLe)}`}
              </span>
              <span className="ml-auto flex items-center gap-3 text-xs font-semibold">
                <Link href={ligne.adresseAppel} className="inline-flex items-center gap-1 text-marque-texte hover:underline">
                  <Phone className="h-3.5 w-3.5" aria-hidden />
                  Appeler
                </Link>
                <Link href={`/contacts/${ligne.contactId}`} className="text-texte-doux hover:text-marque-texte">
                  Voir la fiche
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
      {aRecontacter.total > 0 ? (
        <div className="flex items-center gap-3 border-t border-bordure px-4 py-2.5 text-xs">
          {aRecontacter.total > aRecontacter.lignes.length ? (
            <span className="text-texte-doux" data-a-recontacter-autres="">
              + {aRecontacter.total - aRecontacter.lignes.length} autres
            </span>
          ) : null}
          {/* Le Mode appel montre TOUT « À relancer » : le bloc n'en garde que les relances datées. */}
          <Link
            href={aRecontacter.adresseTous}
            className="ml-auto flex items-center gap-1 font-semibold text-marque-texte hover:underline"
            data-a-recontacter-tous=""
          >
            Ouvrir « À relancer » dans le Mode appel
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      ) : null}
    </Carte>
  );
}

/** b. Mes clients sans nouvelles depuis trente jours : le compteur, les deux premiers, « + N ». */
function CarteClientsARappeler({ clients }: { clients: MaJournee["clientsSansNouvelles"] }) {
  const premiers = clients?.lignes.slice(0, 2) ?? [];
  return (
    <Carte aria-label="Clients à rappeler" data-bloc-business="clients" data-clients-sans-nouvelles="" className="p-0">
      <EnTeteBusiness
        icone={<Phone className="h-4 w-4 text-marque-texte" aria-hidden />}
        titre="Clients à rappeler"
        nombre={clients ? clients.total : null}
      />
      {!clients ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Le suivi des clients silencieux n&apos;est pas activé.</p>
      ) : clients.total === 0 ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Aucun client sans nouvelles depuis {clients.jours} jours.</p>
      ) : (
        <>
          <p className="px-4 pt-3 text-xs text-texte-doux">Sans nouvelles depuis {clients.jours} jours</p>
          <ul className="divide-y divide-bordure">
            {premiers.map((contact) => (
              <li key={contact.id} className="flex flex-col px-4 py-2.5 text-sm">
                <Link href={`/contacts/${contact.id}`} className="font-semibold text-texte hover:text-marque-texte">
                  {contact.nom}
                </Link>
                <span className="text-xs text-texte-doux">
                  {contact.compte ? `${contact.compte} · ` : ""}
                  {contact.dernierContactLe ? `dernier échange le ${DATE_COURTE.format(contact.dernierContactLe)}` : "aucun échange consigné"}
                </span>
              </li>
            ))}
          </ul>
          {clients.total > premiers.length ? (
            <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">+ {clients.total - premiers.length}</p>
          ) : null}
        </>
      )}
    </Carte>
  );
}

/** c. Mon pipeline : RT à closer, besoins à staffer, RDV à préparer, tâches dues — chacun avec son nombre. */
function CartePipeline({ journee }: { journee: MaJournee }) {
  const lignes: { cle: string; libelle: string; nombre: number; href: string; detail: ReactNode }[] = [
    {
      cle: "rt",
      libelle: "RT à closer",
      nombre: journee.rtACloser.length,
      href: "/besoins",
      detail: journee.rtACloser.slice(0, 3).map((rt) => (
        <Link key={rt.id} href={`/besoins/${rt.besoin.id}`} className="block truncate text-xs text-texte-doux hover:text-marque-texte">
          {rt.candidat.prenom} {rt.candidat.nom} → {rt.besoin.compte.nom}
          {rt.joursDAttente >= 3 ? <span className="text-attention"> · relancer ({pluriel(rt.joursDAttente, "jour")})</span> : null}
        </Link>
      )),
    },
    {
      cle: "besoins",
      libelle: "Besoins à staffer",
      nombre: journee.besoinsAStafferTotal,
      href: "/besoins",
      detail: journee.besoinsAStaffer.map((besoin) => (
        <span key={besoin.id} className="block truncate text-xs text-texte-doux">
          <Link href={`/besoins/${besoin.id}`} className="hover:text-marque-texte">
            {besoin.titre} · {besoin.compte}
          </Link>
          {/* Lot 19 : des profils correspondent — l'alerte mène à eux. */}
          {besoin.profilsQuiCorrespondent ? (
            <Link href={`/besoins/${besoin.id}#profils`} className="text-attention hover:text-marque-texte">
              {" "}· {pluriel(besoin.profilsQuiCorrespondent, "profil correspond", "profils correspondent")}
            </Link>
          ) : null}
        </span>
      )),
    },
    {
      cle: "rdv",
      libelle: "RDV à préparer (7 j)",
      nombre: journee.rdvAPreparer.length,
      href: "/tableau-de-bord?onglet=activite",
      detail: journee.rdvAPreparer.slice(0, 3).map((rdv, index) => (
        <Link
          key={`${rdv.lien}-${index}`}
          href={rdv.lien.startsWith("/comptes/") ? `${rdv.lien}/preparation` : rdv.lien}
          className="block truncate text-xs text-texte-doux hover:text-marque-texte"
        >
          <span className="capitalize">{JOUR_COURT.format(rdv.date)}</span> {HEURE.format(rdv.date)} · {rdv.compte ?? rdv.precision}
        </Link>
      )),
    },
    { cle: "taches", libelle: "Tâches dues aujourd'hui", nombre: journee.tachesDues, href: "/taches", detail: null },
  ];
  return (
    <Carte aria-label="Mon pipeline" data-bloc-business="pipeline" className="p-0">
      <EnTeteBusiness icone={<Briefcase className="h-4 w-4 text-marque-texte" aria-hidden />} titre="Mon pipeline" nombre={null} />
      <ul className="divide-y divide-bordure">
        {lignes.map((ligne) => (
          <li key={ligne.cle} className="flex flex-col gap-1 px-4 py-2.5" data-pipeline={ligne.cle}>
            <Link href={ligne.href} className="flex items-center gap-2 text-sm text-texte hover:text-marque-texte">
              <span className="truncate">{ligne.libelle}</span>
              <span className={cn("ml-auto font-bold tabular-nums", ligne.nombre > 0 ? "text-texte" : "text-texte-faible")}>
                {ligne.nombre}
              </span>
            </Link>
            {ligne.detail}
          </li>
        ))}
      </ul>
    </Carte>
  );
}

/** Le point hebdo dans « Suivi & administration » : mes points, puis ceux à valider REGROUPÉS PAR PERSONNE. */
function PointsHebdoRegroupes({ rappel }: { rappel: RappelsPointHebdo }) {
  const groupes = regrouperPointsAValider(rappel.aValider);
  return (
    <Carte aria-label="Points hebdo" className="p-0" data-points-hebdo-regroupes="">
      <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
        <ClipboardCheck aria-hidden className="size-4 text-attention" />
        <h3 className="text-sm font-semibold text-texte">Points hebdo</h3>
      </div>
      <ul className="divide-y divide-bordure text-sm">
        {rappel.mesPoints.slice(0, 2).map((point) => (
          <li key={point.semaine} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
            <Link href={`/pilotage/point-hebdo?semaine=${point.semaine}`} className="font-semibold text-texte hover:text-marque-texte">
              Mon point · {point.libelle.replace(/ \(.*\)$/, "")}
            </Link>
            <span className={cn("text-xs", point.etat === "EN_RETARD" ? "text-danger" : "text-texte-doux")}>
              {point.etat === "EN_RETARD"
                ? `en retard · attendu le ${DATE_COURTE.format(point.echeance)}`
                : `à envoyer avant le ${DATE_COURTE.format(point.echeance)}`}
            </span>
            <EnvoiPointEnUnClic semaine={point.semaine} />
          </li>
        ))}
        {rappel.mesPoints.length > 2 ? (
          <li className="px-4 py-2.5 text-xs text-danger">
            et {pluriel(rappel.mesPoints.length - 2, "autre semaine", "autres semaines")} sans point (historique dans le point hebdo)
          </li>
        ) : null}
        {groupes.map((groupe) => (
          <li key={groupe.personneId}>
            <details className="group/personne" data-points-de={groupe.personneId}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-survol">
                <span className="font-semibold text-texte">À valider · {groupe.nom}</span>
                <span className="text-xs text-texte-doux">
                  {pluriel(groupe.semaines.length, "semaine à valider", "semaines à valider")}
                </span>
                {groupe.nonRelu ? <span className="text-xs text-attention">dont envoi automatique non relu</span> : null}
                <ChevronDown aria-hidden className="ml-auto size-4 text-texte-doux transition-transform group-open/personne:rotate-180" />
              </summary>
              <ul className="border-t border-bordure bg-surface-basse">
                {groupe.semaines.map((point) => (
                  <li key={point.semaine} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pr-4 pl-8 text-sm">
                    <Link
                      href={`/pilotage/point-hebdo?personne=${encodeURIComponent(groupe.personneId)}&semaine=${point.semaine}`}
                      className="text-texte hover:text-marque-texte"
                    >
                      {point.libelle.replace(/ \(.*\)$/, "")}
                    </Link>
                    {point.envoiAutomatique ? <span className="text-xs text-attention">envoyé automatiquement, non relu</span> : null}
                    <span className="ml-auto">
                      <ValiderPointEnUnClic personneId={groupe.personneId} semaine={point.semaine} />
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
        {rappel.enRetard > 0 ? (
          <li className="px-4 py-2.5">
            <Link href={`/pilotage/point-hebdo?semaine=${rappel.semaineEcoulee}`} className="text-xs text-danger hover:text-marque-texte">
              {pluriel(rappel.enRetard, "point")} en retard dans mon équipe (quatre dernières semaines)
            </Link>
          </li>
        ) : null}
      </ul>
    </Carte>
  );
}

/**
 * « Références à prendre » (21/12/2026) : les références de MES candidats qui
 * attendent un appel. Calculé à l'affichage ; « Prendre les références »
 * ouvre la séance dédiée, où l'on appelle et consigne.
 */
function ReferencesEnLignes({ references }: { references: MaJournee["referencesAPrendre"] }) {
  const STATUTS = { A_PRENDRE: "À prendre", A_RELANCER: "À relancer" } as Record<string, string>;
  return (
    <Carte aria-label="Références à prendre" className="p-0" data-references-a-prendre={references.total}>
      <div className="flex flex-wrap items-center gap-2 border-b border-bordure px-4 py-3">
        <PhoneCall aria-hidden className="size-4 text-texte-doux" />
        <h3 className="text-sm font-semibold text-texte">Références à prendre</h3>
        <Link href="/candidats/references" className="ml-auto text-sm font-medium text-marque-texte hover:underline">
          Prendre les références
        </Link>
      </div>
      <ul className="divide-y divide-bordure">
        {references.lignes.slice(0, 8).map((ligne) => (
          <li key={ligne.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-sm" data-reference-a-prendre={ligne.id}>
            <span className="text-texte">{ligne.nom}</span>
            <span className="text-xs text-texte-doux">
              pour{" "}
              <Link href={`/candidats/${ligne.candidatId}#references`} className="hover:text-marque-texte">
                {ligne.candidat}
              </Link>
              {" · "}
              {STATUTS[ligne.statut] ?? ligne.statut}
            </span>
          </li>
        ))}
      </ul>
      {references.total > 8 ? (
        <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">… et {references.total - 8} de plus.</p>
      ) : null}
    </Carte>
  );
}

/** « À compléter » en lignes compactes, dans la section déjà repliée. */
function ACompleterEnLignes({ aCompleter }: { aCompleter: MaJournee["aCompleter"] }) {
  return (
    <Carte aria-label="À compléter" className="p-0" data-a-completer={aCompleter.total}>
      <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
        <ListChecks aria-hidden className="size-4 text-texte-doux" />
        <h3 className="text-sm font-semibold text-texte">À compléter</h3>
        <span className="ml-auto text-xs text-texte-doux">{pluriel(aCompleter.total, "fiche")} — quand vous avez une minute</span>
      </div>
      <ul className="divide-y divide-bordure">
        {aCompleter.lignes.map((ligne) => (
          <li key={ligne.cle} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-sm">
            <Link href={ligne.href} className="text-texte hover:text-marque-texte">
              {ligne.quoi}
            </Link>
            <span className="text-xs text-texte-doux">{ligne.ou}</span>
          </li>
        ))}
      </ul>
      {aCompleter.total > aCompleter.lignes.length ? (
        <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
          … et {aCompleter.total - aCompleter.lignes.length} de plus.
        </p>
      ) : null}
    </Carte>
  );
}
