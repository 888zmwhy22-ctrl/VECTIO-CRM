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
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import {
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  FileWarning,
  ArrowRight,
  CalendarCheck,
  ListChecks,
  Phone,
  PauseCircle,
  Rocket,
  ShieldAlert,
  Target,
  Users,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { RelanceRendezVous } from "@/components/activite/relance-rendez-vous";
import { ChecklistDemarrage } from "@/components/journee/checklist-demarrage";
import { DemandesAccord } from "@/components/demarrage/decision-accord";
import { cn, formaterNombre } from "@/lib/utils";
import { dollarsEnClair } from "@/lib/ia/tarifs";
import { RELANCES_QUALITE, RELANCES_RH, RELANCES_SUIVI, lireReferentiel } from "@/lib/referentiels";
import { adresseDossierRh } from "@/lib/entretiens-parcours";
import { lireMaJournee, type MaJournee } from "@/lib/services/ma-journee";
import { relireAvantAffichage } from "@/lib/services/flunter-envoi";
import { classerAlertes, type AlerteJournee } from "@/lib/alertes-journee";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireComptesATravailler } from "@/lib/services/intelligence-compte";
import { ComptesATravailler } from "@/components/intelligence/comptes-a-travailler";
import type { ComptesATravailler as DonneesComptesATravailler } from "@/lib/services/intelligence-compte";
import { ValiderPointEnUnClic } from "@/components/journee/valider-point-en-un-clic";
import { famillesDuSuivi, regrouperPointsAValider, type FamilleSuivi } from "@/lib/journee-refondue";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import type { RappelsPointHebdo } from "@/lib/services/points-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";
import type { EtatDeCharge } from "@/lib/rythme";

const JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" });
const DATE_COURTE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });
const HEURE = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Les trois états, et ce qu'ils disent. Les couleurs sont des jetons. */
const BANNIERES: Record<EtatDeCharge, { titre: string; classes: string; accent: string; barre: string }> = {
  EQUILIBRE: {
    titre: "Équilibré",
    classes: "border-equilibre/40 bg-equilibre-doux",
    accent: "text-equilibre",
    barre: "bg-equilibre",
  },
  AGENDA_A_REMPLIR: {
    titre: "Agenda à remplir",
    classes: "border-attention/40 bg-attention-doux",
    accent: "text-attention",
    barre: "bg-attention",
  },
  FOCUS_BESOINS: {
    titre: "Focus besoins",
    classes: "border-focus/40 bg-focus-doux",
    accent: "text-focus",
    barre: "bg-focus",
  },
};

const LIBELLES_NIVEAU = { FAIBLE: "Charge faible", NORMALE: "Charge normale", FORTE: "Charge forte", MAXIMALE: "Charge maximale" };

function pluriel(n: number, mot: string, motPluriel = `${mot}s`): string {
  return `${formaterNombre(n)} ${n > 1 ? motPluriel : mot}`;
}

function texteBanniere(journee: MaJournee): string {
  const { charge, agenda, seuils, besoinsOuverts } = journee;
  switch (charge.etat) {
    case "FOCUS_BESOINS":
      return `${pluriel(besoinsOuverts, "besoin ouvert", "besoins ouverts")} : la prospection est en pause, concentre-toi sur le staffing.`;
    case "AGENDA_A_REMPLIR":
      return charge.premiereSemaineVide !== null
        ? `Aucun rendez-vous planifié à partir du ${DATE_COURTE.format(agenda[charge.premiereSemaineVide].debut)} : ta priorité aujourd'hui, c'est de poser des RDV.`
        : `${pluriel(agenda.reduce((s, a) => s + a.rdv, 0), "RDV planifié", "RDV planifiés")} sur trois semaines, pour ${seuils.seuilRdvTroisSemaines} attendus : ta priorité aujourd'hui, c'est d'en poser.`;
    case "EQUILIBRE":
      return "Traite tes RT et tes besoins, puis ton bloc d'appels du jour pour garder ton agenda plein.";
  }
}

/**
 * L'écran « Ma journée », premier onglet du tableau de bord depuis le lot
 * 10h (`/tableau-de-bord?onglet=journee`).
 */
export async function MaJournee({
  onglets,
  prospectsSeulement = false,
}: { onglets?: ReactNode; prospectsSeulement?: boolean } = {}) {
  const contexte = await contexteLecture();
  // Lot « Flunter » : les appels passés dans Flunter se relisent à
  // l'ouverture (au plus une fois toutes les cinq minutes, jamais en « voir
  // comme »), pour que les cold calls du jour soient comptés sans bouton.
  await relireAvantAffichage(contexte, new Date());
  const [resultat, demandesEnAttente, aTravailler] = await Promise.all([
    lireMaJournee(contexte),
    // Lot 10h : les demandes d'accès n'ont plus d'entrée de menu. Celui qui
    // doit en décider les voit ici, dès le matin — et le service ne compte
    // que celles qui l'attendent, LUI.
    compterDemandesEnAttente(contexte),
    // Lot « Intelligence de compte » : derrière l'interrupteur (règle 40).
    fonctionActive("INTELLIGENCE_COMPTE") ? lireComptesATravailler(contexte, { prospectsSeulement }) : Promise.resolve(null),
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

  const banniere = BANNIERES[journee.charge.etat];
  const maxAgenda = Math.max(journee.seuils.seuilRdvTroisSemaines / 3, ...journee.agenda.map((s) => s.rdv), 1);
  const prospectionEnTete = journee.charge.etat === "AGENDA_A_REMPLIR";
  const prospectionEnPause = journee.charge.etat === "FOCUS_BESOINS";

  // Lot S2 (« Simplification ») : chaque alerte est un bloc nommé. Éteinte,
  // Ma journée les montre à leur place d'avant ; allumée, `classerAlertes`
  // les range (la loi, une décision attendue, l'argent) et en montre trois.
  const essentielle = journee.essentielle;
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
  const alertePointHebdo = journee.pointHebdo ? <RappelPointHebdo rappel={journee.pointHebdo} /> : null;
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
  // 10/12/2026 : les rendez-vous notés dans Flunter attendent leur P+. Un clic
  // l'ouvre prérempli ; la ligne disparaît quand il est consigné (règle 20).
  const alerteRdvFlunter = journee.rdvFlunter.total > 0 ? (
      <Carte aria-label="Rendez-vous pris via Flunter à confirmer" data-rdv-flunter="" className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <CalendarCheck className="h-4 w-4 text-marque-texte" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">
            {journee.rdvFlunter.total} rendez-vous pris via Flunter à confirmer
          </h2>
          <span className="ml-auto text-xs text-texte-doux">un clic pour consigner le P+</span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.rdvFlunter.lignes.map((rdv) => (
            <li key={rdv.contactId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <Link href={`/contacts/${rdv.contactId}`} className="font-semibold text-texte hover:text-marque-texte">
                {rdv.nom}
              </Link>
              {rdv.compte ? <span className="text-xs text-texte-doux">{rdv.compte.nom}</span> : null}
              <span className="text-xs text-texte-doux">
                {rdv.resultat} · appel du {DATE_COURTE.format(rdv.appelLe)}
              </span>
              <span className="ml-auto">
                <ConfirmerRdvFlunter contactId={rdv.contactId} nom={rdv.nom} />
              </span>
            </li>
          ))}
        </ul>
        {journee.rdvFlunter.total > journee.rdvFlunter.lignes.length ? (
          <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
            + {journee.rdvFlunter.total - journee.rdvFlunter.lignes.length} autres
          </p>
        ) : null}
      </Carte>
    ) : null;
  const alerteClients = journee.clientsSansNouvelles && journee.clientsSansNouvelles.total > 0 ? (
      <Carte aria-label="Mes clients sans nouvelles" data-clients-sans-nouvelles="" className="p-0">
        <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
          <Phone className="h-4 w-4 text-marque-texte" aria-hidden />
          <h2 className="text-sm font-semibold text-texte">
            Mes clients sans nouvelles depuis {journee.clientsSansNouvelles.jours} jours
          </h2>
          <span className="ml-auto text-xs text-texte-doux">
            {pluriel(journee.clientsSansNouvelles.total, "contact")} à rappeler
          </span>
        </div>
        <ul className="divide-y divide-bordure">
          {journee.clientsSansNouvelles.lignes.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <Link href={`/contacts/${contact.id}`} className="font-semibold text-texte hover:text-marque-texte">
                {contact.nom}
              </Link>
              {contact.compte ? <span className="text-xs text-texte-doux">{contact.compte}</span> : null}
              <span className="ml-auto text-xs text-texte-doux">
                {contact.dernierContactLe
                  ? `dernier échange le ${DATE_COURTE.format(contact.dernierContactLe)}`
                  : "aucun échange consigné"}
              </span>
            </li>
          ))}
        </ul>
        {journee.clientsSansNouvelles.total > journee.clientsSansNouvelles.lignes.length ? (
          <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
            + {journee.clientsSansNouvelles.total - journee.clientsSansNouvelles.lignes.length} autres
          </p>
        ) : null}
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
  // Lot 11b : mes candidats démarrés par un autre, et mes D+ de la semaine —
  // vides quand Ma journée essentielle est allumée (le service ne les lit pas).
  const blocAvisDemarrage = journee.avisDemarrage.length > 0 ? (
          <Carte className="p-0">
            <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
              <Rocket className="h-4 w-4 text-marque-texte" aria-hidden />
              <h2 className="text-sm font-semibold text-texte">Tes candidats qui démarrent</h2>
              <span className="ml-auto text-xs text-texte-doux">7 derniers jours</span>
            </div>
            <ul className="divide-y divide-bordure">
              {journee.avisDemarrage.map((avis) => (
                <li key={avis.missionId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <span className="text-texte">
                    <Link href={`/candidats/${avis.candidatId}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                      {avis.candidat}
                    </Link>{" "}
                    démarre chez <strong className="font-semibold">{avis.compte}</strong>
                    {avis.passePar ? (
                      <>
                        , passé par <strong className="font-semibold">{avis.passePar}</strong>
                      </>
                    ) : null}
                  </span>
                  <span className="text-xs text-texte-doux">{DATE_COURTE.format(avis.demarreLe)}</span>
                </li>
              ))}
            </ul>
          </Carte>
        ) : null;
  const blocsDemarrages = journee.demarrages.map((demarrage) => (
          <Carte
            key={demarrage.missionId}
            aria-label="Démarrage cette semaine"
            className="flex flex-col gap-4 border-atteint/40 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex shrink-0 flex-col items-center rounded-lg bg-atteint-doux px-3 py-2 text-atteint">
              <Rocket aria-hidden className="size-4" />
              <span className="text-xs font-semibold capitalize">{JOUR_COURT.format(demarrage.date)}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs font-semibold tracking-wider text-atteint uppercase">
                D+ cette semaine{demarrage.demarre ? " · démarré" : ""}
              </span>
              <Link href={`/missions/${demarrage.missionId}`} className="text-sm font-semibold text-texte hover:text-marque-texte">
                {demarrage.consultant} démarre chez {demarrage.compte} · {demarrage.besoin} ·{" "}
                {formaterNombre(demarrage.tjmVendu)} €/j
              </Link>
              <span className="text-xs text-texte-doux">
                Pense à appeler {demarrage.consultant.split(" ")[0]} la veille et le client le jour même pour sécuriser
                le démarrage.
              </span>
            </div>
            <ChecklistDemarrage
              missionId={demarrage.missionId}
              ordreDeMission={demarrage.pieces.ordreDeMission}
              rhPlusOuContrat={demarrage.pieces.rhPlusOuContrat}
              estFreelance={demarrage.pieces.estFreelance}
              accueilClientConfirme={demarrage.accueilClientConfirme}
              demarre={demarrage.demarre}
            />
          </Carte>
        ));
  const alertes: AlerteJournee<ReactNode>[] = (
    [
      { cle: "rgpd", priorite: "LOI", enRetard: true, contenu: alerteRgpd },
      {
        cle: "documents",
        priorite: "LOI",
        enRetard: journee.actionsDocuments.some((action) => (action.quoi === "VIGILANCE" ? action.echue : action.echu)),
        contenu: alerteDocuments,
      },
      { cle: "acces", priorite: "DECISION", enRetard: false, contenu: alerteAcces },
      { cle: "accords", priorite: "DECISION", enRetard: false, contenu: alerteAccords },
      { cle: "point-hebdo", priorite: "DECISION", enRetard: false, contenu: alertePointHebdo },
      { cle: "rh", priorite: "DECISION", enRetard: journee.relancesRh.some((r) => r.enRetard), contenu: alerteRh },
      { cle: "qualite", priorite: "DECISION", enRetard: journee.relancesQualite.some((r) => r.enRetard), contenu: alerteQualite },
      { cle: "rdv-flunter", priorite: "DECISION", enRetard: false, contenu: alerteRdvFlunter },
      { cle: "clients", priorite: "ARGENT", enRetard: false, contenu: alerteClients },
      {
        cle: "suivi",
        priorite: "ARGENT",
        enRetard: [...journee.relancesSuivi, ...journee.relancesEvaluation].some((r) => r.enRetard),
        contenu: alerteSuivi,
      },
      { cle: "vente-croisee", priorite: "ARGENT", enRetard: false, contenu: alerteVenteCroisee },
      { cle: "ia", priorite: "ARGENT", enRetard: journee.alerteIa?.etat === "ATTEINT", contenu: alerteIa },
    ] satisfies AlerteJournee<ReactNode>[]
  ).filter((alerte) => alerte.contenu !== null);

  // 10/12/2026 : « business d'abord » (interrupteur JOURNEE_REFONDUE). Les
  // mêmes blocs, rangés autrement : rien n'est lu ni montré à qui ne le
  // voyait pas déjà.
  if (journee.refondue) {
    return (
      <JourneeRefondue
        journee={journee}
        onglets={onglets}
        aTravailler={aTravailler?.succes ? aTravailler.donnees : null}
        demandesEnAttente={demandesEnAttente}
        business={{ accords: alerteAccords, venteCroisee: alerteVenteCroisee, avisDemarrage: blocAvisDemarrage, demarrages: blocsDemarrages }}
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
    );
  }

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre={journee.prenom ? `Bonjour ${journee.prenom}` : "Ma journée"}
        sousTitre={`${JOUR.format(journee.maintenant).replace(/^./, (c) => c.toUpperCase())} · voici ce qui rapporte le plus aujourd'hui`}
      />

      <div className="space-y-5 p-4 sm:p-8">
        {essentielle ? null : alerteAcces}
        {/* --- La bannière d'état ------------------------------------------ */}
        <div role="status" className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border px-4 py-3", banniere.classes)}>
          <span className={cn("text-sm font-bold", banniere.accent)}>{banniere.titre}</span>
          <span className="text-sm text-texte">{texteBanniere(journee)}</span>
        </div>

        {/* La relance du lendemain (lot 10a), en tête quand il y en a : un
            rendez-vous dont on ne sait pas s'il a eu lieu fausse les chiffres
            de la semaine — et la charge de cet écran. */}
        {journee.relance.length > 0 ? (
          <Carte>
            <RelanceRendezVous rendezVous={journee.relance} />
          </Carte>
        ) : null}

        {/* Lot S2 : trois alertes, rangées ; les autres derrière « + N ». */}
        {essentielle ? <AlertesRangees alertes={alertes} /> : null}

        {/* Lot 10f : le point hebdo. Mon point à remplir (ou en retard), les
            points envoyés qui attendent MA validation, les retards de mon
            équipe. Rien n'est posé en tâche : tout se calcule ici. */}
        {essentielle ? null : alertePointHebdo}

        {/* Lot 10e : l'information RGPD d'un candidat sourcé est due dans le
            mois (article 14). En retard, elle remonte ici, en rouge, chez qui
            le suit — c'est une obligation légale, pas une relance. */}
        {essentielle ? null : alerteRgpd}

        {/* Lot 20 : le plafond des appels à Claude approche, ou est atteint.
            Calculé à l'affichage (règle 20), pour qui gère les utilisateurs. */}
        {essentielle ? null : alerteIa}

        {/* Lot 14 : mes clients silencieux depuis trente jours. Ils ne sont plus
            dans le mode appel — ni le mien, ni celui d'un collègue : c'est le
            porteur du compte qui les rappelle, depuis leur fiche. */}
        {essentielle ? null : alerteRdvFlunter}
        {essentielle ? null : alerteClients}

        {essentielle ? null : alerteSuivi}

        {essentielle ? null : alerteRh}

        {/* --- Lot 11b : actions requises sur les documents (règle 20) ----- */}
        {essentielle ? null : alerteDocuments}

        {essentielle ? null : alerteQualite}

        {/* --- Les comptes à travailler (lot « Intelligence de compte ») ----- */}
        {aTravailler?.succes ? (
          <ComptesATravailler
            donnees={aTravailler.donnees}
            adresseTous="/tableau-de-bord?onglet=journee"
            adresseProspects="/tableau-de-bord?onglet=journee&travailler=prospects"
          />
        ) : null}

        {/* --- Charge, agenda, objectifs ------------------------------------ */}
        {/* Lot S2 : Ma journée essentielle ne garde que les objectifs, sur une ligne. */}
        {essentielle ? (
          <ObjectifsEnUneLigne objectifs={journee.objectifs} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <Carte className="flex flex-col gap-3 p-4">
              <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Ma charge business</span>
              <span className={cn("text-lg font-bold", banniere.accent)}>{LIBELLES_NIVEAU[journee.charge.niveau]}</span>
              <div
                role="meter"
                aria-label="Charge business"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={journee.charge.pourcentage}
                className="h-2 overflow-hidden rounded-full bg-piste"
              >
                <div className={cn("h-full rounded-full", banniere.barre)} style={{ width: `${journee.charge.pourcentage}%` }} />
              </div>
              <span className="text-xs text-texte-doux">
                {pluriel(journee.rtEnCours, "RT")} · {pluriel(journee.besoinsOuverts, "besoin")} ·{" "}
                {pluriel(journee.rdvAPreparer.length, "RDV à préparer", "RDV à préparer")}
              </span>
              <span className="text-xs text-texte-faible">
                Pause de la prospection à {journee.seuils.seuilBesoinsPause} besoins
                {journee.seuils.personnalises ? " (seuils personnels)" : ""}.
              </span>
            </Carte>

            <Carte className="flex flex-col gap-3 p-4" aria-label="Agenda à trois semaines">
              <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">
                RDV planifiés · 3 semaines
              </span>
              <div className="flex h-20 items-end gap-4">
                {journee.agenda.map((semaine) => {
                  const sous = semaine.rdv < journee.seuils.seuilRdvTroisSemaines / 3;
                  return (
                    <div key={semaine.cle} className="flex flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-sm font-bold text-texte tabular-nums">{semaine.rdv}</span>
                      <div
                        className={cn("w-full rounded-t-md", sous ? "bg-attention" : "bg-marque")}
                        style={{ height: `${Math.max(4, Math.round((semaine.rdv / maxAgenda) * 56))}px` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-4">
                {journee.agenda.map((semaine) => (
                  <span key={semaine.cle} className="flex-1 text-center text-xs text-texte-doux">
                    {semaine.libelle}
                  </span>
                ))}
              </div>
            </Carte>

            <Carte className="flex flex-col gap-2.5 p-4" aria-label="Objectifs du mois">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">
                  Mes objectifs · {journee.objectifs.libelleMois.toLowerCase()}
                </span>
                {journee.objectifs.fixePar ? (
                  <span className="text-xs text-texte-faible">fixés par {journee.objectifs.fixePar}</span>
                ) : null}
              </div>
              {journee.objectifs.lignes.length === 0 ? (
                <p className="text-xs text-texte-doux">
                  Aucun objectif fixé pour {journee.objectifs.libelleMois.toLowerCase()}.
                </p>
              ) : (
                journee.objectifs.lignes.map((ligne) => {
                  const ratio = ligne.cible > 0 ? Math.min(1, ligne.realise / ligne.cible) : 1;
                  return (
                    <div key={ligne.indicateur} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-texte">{ligne.libelle}</span>
                        <span className="text-texte-doux tabular-nums">
                          {ligne.realise} / {ligne.cible}
                          {ligne.reparti > 0 ? <span className="text-texte-faible"> · ma part perso</span> : null}
                        </span>
                      </div>
                      <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-piste">
                        <div
                          className={cn("h-full rounded-full", ratio >= 1 ? "bg-atteint" : "bg-marque")}
                          style={{ width: `${Math.round(ratio * 100)}%` }}
                        />
                      </div>
                      <span className="text-xs text-texte-faible tabular-nums">
                        cette semaine : {ligne.realiseSemaine}
                        {ligne.cibleSemaine !== null ? ` / ${ligne.cibleSemaine}${ligne.semaineProposee ? " (proposé)" : ""}` : ""} · reste à faire ce mois : {Math.max(0, ligne.cible - ligne.realise)}
                      </span>
                    </div>
                  );
                })
              )}
            </Carte>
          </div>
        )}

        {/* --- Lot 11b : accords de démarrage à donner ------------------------ */}
        {essentielle ? null : alerteAccords}

        {blocAvisDemarrage}

        {blocsDemarrages}

        {/* --- Vente croisée : ce que d'autres ont fait sur mes besoins ------ */}
        {essentielle ? null : alerteVenteCroisee}

        {/* --- Prospection EN TÊTE quand l'agenda est à remplir ------------- */}
        {prospectionEnTete ? <BlocProspection journee={journee} enTete /> : null}

        {/* --- Les files numérotées ----------------------------------------- */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <File numero={1} titre="RT à closer" compte={pluriel(journee.rtACloser.length, "en cours", "en cours")}>
              {journee.rtACloser.length === 0 ? (
                <p className="px-4 py-3 text-sm text-texte-doux">Aucun RT en attente de réponse.</p>
              ) : (
                journee.rtACloser.map((rt) => (
                  <LigneFile
                    key={rt.id}
                    titre={`${rt.candidat.prenom} ${rt.candidat.nom} → ${rt.besoin.compte.nom}`}
                    detail={rt.besoin.titre}
                    alerte={
                      rt.joursDAttente >= 3
                        ? { texte: `Retour client attendu depuis ${pluriel(rt.joursDAttente, "jour")}`, ton: "attention" }
                        : { texte: rt.joursDAttente === 0 ? "RT fait aujourd'hui" : `RT il y a ${pluriel(rt.joursDAttente, "jour")}`, ton: "doux" }
                    }
                    action={{ libelle: rt.joursDAttente >= 3 ? "Relancer le client" : "Voir", href: `/besoins/${rt.besoin.id}` }}
                  />
                ))
              )}
            </File>

            <File
              numero={2}
              titre="Besoins à staffer"
              compte={pluriel(journee.besoinsAStafferTotal, "ouvert", "ouverts")}
            >
              {journee.besoinsAStaffer.length === 0 ? (
                <p className="px-4 py-3 text-sm text-texte-doux">Aucun besoin à staffer.</p>
              ) : (
                journee.besoinsAStaffer.map((besoin) => (
                  <LigneFile
                    key={besoin.id}
                    titre={besoin.titre}
                    detail={`${besoin.compte} · ${
                      besoin.dateDebut ? `démarrage ${DATE_COURTE.format(besoin.dateDebut)}` : besoin.ouvertDepuisJours === 0 ? "ouvert aujourd'hui" : `ouvert il y a ${pluriel(besoin.ouvertDepuisJours, "jour")}`
                    }`}
                    badge={
                      besoin.candidatsActifs === 0 ? (
                        <Badge ton="danger" petit>0 candidat</Badge>
                      ) : (
                        <Badge ton="info" petit>{pluriel(besoin.cvEnvoyes, "CV envoyé", "CV envoyés")}</Badge>
                      )
                    }
                    // Lot 19 : des profils correspondent — l'alerte mène à eux.
                    alerte={
                      besoin.profilsQuiCorrespondent
                        ? {
                            texte: `${pluriel(besoin.profilsQuiCorrespondent, "profil correspond", "profils correspondent")}`,
                            ton: "attention",
                          }
                        : undefined
                    }
                    action={
                      besoin.profilsQuiCorrespondent
                        ? { libelle: "Positionner", href: `/besoins/${besoin.id}#profils` }
                        : {
                            libelle: besoin.candidatsActifs === 0 ? "Sourcer" : "Positionner",
                            href: `/besoins/${besoin.id}`,
                          }
                    }
                  />
                ))
              )}
              {journee.besoinsAStafferTotal > journee.besoinsAStaffer.length ? (
                <Link href="/besoins" className="block px-4 py-2.5 text-xs text-marque-texte hover:text-marque-texte-fort">
                  + {journee.besoinsAStafferTotal - journee.besoinsAStaffer.length} autres besoins, classés par urgence
                </Link>
              ) : null}
            </File>
          </div>

          <div className="space-y-5">
            <File numero={3} titre="Rendez-vous à préparer" compte="7 prochains jours">
              {journee.rdvAPreparer.length === 0 ? (
                <p className="px-4 py-3 text-sm text-texte-doux">Aucun rendez-vous dans les sept prochains jours.</p>
              ) : (
                journee.rdvAPreparer.map((rdv, index) => (
                  <div key={`${rdv.lien}-${index}`} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex w-14 shrink-0 flex-col text-center">
                      <span className="text-xs font-semibold text-texte capitalize">{JOUR_COURT.format(rdv.date)}</span>
                      <span className="text-xs text-texte-doux tabular-nums">{HEURE.format(rdv.date)}</span>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2 truncate text-sm font-medium text-texte">
                        {rdv.compte ?? rdv.precision}
                        {rdv.nature ? (
                          <Badge ton={rdv.nature === "PROSPECT" ? "attention" : "succes"} petit>
                            {rdv.nature === "PROSPECT" ? "prospect" : "client"}
                          </Badge>
                        ) : null}
                      </span>
                      <span className="truncate text-xs text-texte-doux">{rdv.contact ?? rdv.precision}</span>
                    </div>
                    <Link
                      href={rdv.lien.startsWith("/comptes/") ? `${rdv.lien}/preparation` : rdv.lien}
                      className="shrink-0 rounded-md border border-bordure px-2.5 py-1 text-xs text-marque-texte hover:border-marque hover:text-marque-texte-fort"
                    >
                      Préparer
                    </Link>
                  </div>
                ))
              )}
            </File>

            {prospectionEnPause ? (
              <Carte aria-label="Prospection en pause" className="flex flex-col gap-2 border-focus/40 p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-focus">
                  <PauseCircle aria-hidden className="size-4" />
                  Prospection en pause
                </h2>
                <span className="text-sm text-texte-doux">
                  Tes besoins passent avant. Reprise automatique dès que tu repasses sous{" "}
                  {journee.seuils.seuilBesoinsPause} besoins ouverts.
                </span>
                <Link href="/listes" className="text-xs text-marque-texte hover:text-marque-texte-fort">
                  Faire quand même un bloc d&apos;appels
                </Link>
              </Carte>
            ) : null}
            {!prospectionEnTete && !prospectionEnPause ? <BlocProspection journee={journee} numero={4} /> : null}

            {journee.tachesDues > 0 ? (
              <Link
                href="/taches"
                className="flex items-center gap-2 rounded-lg border border-bordure px-4 py-3 text-sm text-texte-doux hover:border-bordure-forte hover:text-texte"
              >
                <ListChecks aria-hidden className="size-4" />
                {pluriel(journee.tachesDues, "tâche due", "tâches dues")} aujourd&apos;hui ou en retard
                <ArrowRight aria-hidden className="ml-auto size-3.5" />
              </Link>
            ) : null}

            <ACompleterReplie aCompleter={journee.aCompleter} />
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * LES ALERTES RANGÉES (lot S2) : trois visibles, les autres repliées — jamais
 * retirées. L'ordre est `classerAlertes`, une fonction pure testée.
 */
function AlertesRangees({ alertes }: { alertes: AlerteJournee<ReactNode>[] }) {
  if (alertes.length === 0) return null;
  const { visibles, autres } = classerAlertes(alertes);
  return (
    <div className="space-y-5" data-alertes-visibles={visibles.length} data-alertes-autres={autres.length}>
      {visibles.map((alerte) => (
        <Fragment key={alerte.cle}>{alerte.contenu}</Fragment>
      ))}
      {autres.length > 0 ? (
        <details className="rounded-lg border border-bordure bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer list-none font-semibold text-texte-doux hover:text-texte">
            + {pluriel(autres.length, "autre alerte", "autres alertes")}
          </summary>
          <div className="mt-4 space-y-5">
            {autres.map((alerte) => (
              <Fragment key={alerte.cle}>{alerte.contenu}</Fragment>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

/**
 * LES OBJECTIFS SUR UNE LIGNE (lot S2) : réalisé sur cible, indicateur par
 * indicateur ; le détail est au tableau de bord.
 */
function ObjectifsEnUneLigne({ objectifs }: { objectifs: MaJournee["objectifs"] }) {
  return (
    <Link
      href="/tableau-de-bord?onglet=activite"
      aria-label="Objectifs du mois"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-bordure bg-surface px-4 py-3 text-sm text-texte-doux hover:border-bordure-forte hover:text-texte"
    >
      <span className="font-semibold text-texte">Objectifs · {objectifs.libelleMois.toLowerCase()}</span>
      {objectifs.lignes.length === 0 ? (
        <span>aucun objectif fixé</span>
      ) : (
        objectifs.lignes.map((ligne) => (
          <span key={ligne.indicateur} className="tabular-nums">
            {ligne.libelle} <strong className={cn("font-semibold", ligne.realise >= ligne.cible ? "text-atteint" : "text-texte")}>{ligne.realise}</strong> / {ligne.cible}
            {/* Lot C : l'objectif de la semaine, saisi ou proposé depuis le mois. */}
            {ligne.cibleSemaine !== null ? (
              <span className="text-texte-faible" data-objectif-semaine>
                {" "}· semaine {ligne.realiseSemaine} / {ligne.cibleSemaine}
                {ligne.semaineProposee ? " (proposé)" : ""}
              </span>
            ) : null}
          </span>
        ))
      )}
      <ArrowRight aria-hidden className="ml-auto size-3.5" />
    </Link>
  );
}

/**
 * « À COMPLÉTER » (chantier « Simplification », lot S3) : ce que les rappels
 * ont laissé passer, replié — on y va quand on a une minute. Rien n'est
 * stocké : la donnée saisie, la ligne disparaît.
 */
function ACompleterReplie({ aCompleter }: { aCompleter: MaJournee["aCompleter"] }) {
  if (aCompleter.total === 0) return null;
  return (
    <details className="group rounded-lg border border-bordure bg-surface px-4 py-3 text-sm" data-a-completer={aCompleter.total}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-texte-doux hover:text-texte">
        <ListChecks aria-hidden className="size-4" />
        <span>
          <span className="font-semibold text-texte">À compléter</span> · {pluriel(aCompleter.total, "fiche")} — quand
          vous avez une minute
        </span>
        <ArrowRight aria-hidden className="ml-auto size-3.5 transition-transform group-open:rotate-90" />
      </summary>
      <ul className="mt-2 divide-y divide-bordure">
        {aCompleter.lignes.map((ligne) => (
          <li key={ligne.cle} className="flex flex-wrap items-baseline gap-x-2 py-2">
            <Link href={ligne.href} className="text-texte hover:text-marque-texte">
              {ligne.quoi}
            </Link>
            <span className="text-xs text-texte-doux">{ligne.ou}</span>
          </li>
        ))}
      </ul>
      {aCompleter.total > aCompleter.lignes.length ? (
        <p className="mt-1 text-xs text-texte-doux">
          … et {aCompleter.total - aCompleter.lignes.length} de plus.
        </p>
      ) : null}
    </details>
  );
}

function File({
  numero,
  titre,
  compte,
  children,
}: {
  numero: number;
  titre: string;
  compte?: string;
  children: React.ReactNode;
}) {
  return (
    <Carte aria-label={titre}>
      <div className="flex items-center gap-3 border-b border-bordure px-4 py-3">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-marque-doux text-xs font-bold text-marque-texte">
          {numero}
        </span>
        <h2 className="text-sm font-semibold text-texte">{titre}</h2>
        {compte ? <span className="ml-auto text-xs text-texte-doux">{compte}</span> : null}
      </div>
      <div className="divide-y divide-bordure">{children}</div>
    </Carte>
  );
}

function LigneFile({
  titre,
  detail,
  alerte,
  badge,
  action,
}: {
  titre: string;
  detail: string;
  alerte?: { texte: string; ton: "attention" | "doux" };
  badge?: React.ReactNode;
  action: { libelle: string; href: string };
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium text-texte">{titre}</span>
        <span className="truncate text-xs text-texte-doux">{detail}</span>
        {alerte ? (
          <span className={cn("text-xs", alerte.ton === "attention" ? "text-attention" : "text-texte-faible")}>
            {alerte.texte}
          </span>
        ) : null}
      </div>
      {badge}
      <Link
        href={action.href}
        className="shrink-0 rounded-md border border-bordure px-2.5 py-1 text-xs text-marque-texte hover:border-marque hover:text-marque-texte-fort"
      >
        {action.libelle}
      </Link>
    </div>
  );
}

/**
 * Le bloc de prospection. EN TÊTE (agenda à remplir), il prend toute la
 * largeur et double les appels ; sinon il est la file n° 4.
 */
function BlocProspection({ journee, enTete = false, numero }: { journee: MaJournee; enTete?: boolean; numero?: number }) {
  const { prospection, charge } = journee;
  const objectifDuBloc = `${pluriel(charge.appelsDuJour, "appel")} pour poser ${pluriel(charge.rdvAPoser, "RDV", "RDV")}`;
  // LA MÊME SÉLECTION QUE LE MODE APPEL (lot 10c) : mes contacts à appeler ou
  // à rappeler, comptés par `selectionnerProspects`. Le nombre annoncé ici
  // est celui de la session que « Démarrer mes appels » ouvre.
  const sources = [
    { cle: "clients", libelle: "Mes clients à rappeler", n: prospection.clients, href: prospection.adresses.clients },
    { cle: "prospects", libelle: "Mes prospects à appeler", n: prospection.prospects, href: prospection.adresses.prospects },
  ].filter((source) => source.n > 0);
  const premiere = prospection.adresses.appel;

  if (enTete) {
    return (
      <Carte aria-label="Ma prospection du jour" className="flex flex-col gap-4 border-attention/40 p-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-semibold tracking-wider text-attention uppercase">
            Priorité du jour · ma prospection
          </span>
          <span className="text-lg font-bold text-texte">{objectifDuBloc}</span>
          <span className="text-sm text-texte-doux">
            {sources.length === 0
              ? "Personne à appeler ni à rappeler aujourd'hui dans tes contacts : élargis les critères du Mode appel pour en choisir."
              : sources.map((source, index) => `${index === 0 ? "D'abord" : "puis"} ${source.libelle.toLowerCase()} (${source.n})`).join(", ")}
          </span>
        </div>
        <BoutonLien href={premiere} variante="principal" className="shrink-0">
          <Phone aria-hidden className="size-4" />
          Démarrer mes appels
          <ArrowRight aria-hidden className="size-4" />
        </BoutonLien>
      </Carte>
    );
  }

  return (
    <File numero={numero ?? 4} titre="Ma prospection du jour" compte={objectifDuBloc}>
      {sources.length === 0 ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Personne à appeler ni à rappeler dans tes contacts.</p>
      ) : (
        sources.map((source) => (
          <Link key={source.cle} href={source.href} className="flex justify-between px-4 py-2.5 text-sm text-texte hover:bg-survol">
            <span className="truncate">{source.libelle}</span>
            <span className="font-semibold tabular-nums text-texte-doux">{source.n}</span>
          </Link>
        ))
      )}
      <div className="px-4 py-3">
        <BoutonLien href={premiere} variante="principal" taille="sm">
          <Phone aria-hidden className="size-3.5" />
          Démarrer mes appels
          <ArrowRight aria-hidden className="size-3.5" />
        </BoutonLien>
      </div>
    </File>
  );
}

/** Le rappel du point hebdo (lot 10f) : ce que j'ai à remplir, ce que j'ai à valider. */
function RappelPointHebdo({ rappel }: { rappel: RappelsPointHebdo }) {
  const enRetard = rappel.mesPoints.some((point) => point.etat === "EN_RETARD");
  return (
    <Carte
      aria-label="Point hebdo"
      className={cn("flex flex-col gap-2 p-4", enRetard ? "border-danger/40" : "border-attention/40")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ClipboardCheck aria-hidden className={cn("size-4", enRetard ? "text-danger" : "text-attention")} />
        <h2 className="text-sm font-semibold text-texte">Point hebdo</h2>
      </div>
      <ul className="flex flex-col gap-1.5 text-sm">
        {rappel.mesPoints.slice(0, 2).map((point) => (
          <li key={point.semaine} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/pilotage/point-hebdo?semaine=${point.semaine}`} className="font-semibold text-texte hover:text-marque-texte">
              Mon point · {point.libelle.replace(/ \(.*\)$/, "")}
            </Link>
            <span className={cn("text-xs", point.etat === "EN_RETARD" ? "text-danger" : "text-texte-doux")}>
              {point.etat === "EN_RETARD"
                ? `en retard · attendu le ${DATE_COURTE.format(point.echeance)}`
                : rappel.envoiEnUnClic
                  ? `prêt · à envoyer avant le ${DATE_COURTE.format(point.echeance)}`
                  : `à remplir avant le ${DATE_COURTE.format(point.echeance)}`}
            </span>
            {rappel.envoiEnUnClic ? <EnvoiPointEnUnClic semaine={point.semaine} /> : null}
          </li>
        ))}
        {rappel.mesPoints.length > 2 ? (
          <li className="text-xs text-danger">
            et {pluriel(rappel.mesPoints.length - 2, "autre semaine", "autres semaines")} sans point (historique dans le point hebdo)
          </li>
        ) : null}
        {rappel.aValider.map((point) => (
          <li key={`${point.personneId}-${point.semaine}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              href={`/pilotage/point-hebdo?personne=${encodeURIComponent(point.personneId)}&semaine=${point.semaine}`}
              className="font-semibold text-texte hover:text-marque-texte"
            >
              À valider · {point.nom}
            </Link>
            <span className="text-xs text-texte-doux">{point.libelle.replace(/ \(.*\)$/, "")}</span>
            {point.envoiAutomatique ? (
              <span className="text-xs text-attention">envoyé automatiquement, non relu</span>
            ) : null}
          </li>
        ))}
        {rappel.enRetard > 0 ? (
          <li>
            <Link
              href={`/pilotage/point-hebdo?semaine=${rappel.semaineEcoulee}`}
              className="text-xs text-danger hover:text-marque-texte"
            >
              {pluriel(rappel.enRetard, "point")} en retard dans mon équipe (quatre dernières semaines)
            </Link>
          </li>
        ) : null}
      </ul>
    </Carte>
  );
}

/* =============================================================================
 *  MA JOURNÉE REFONDUE (interrupteur JOURNEE_REFONDUE, 10/12/2026)
 * =============================================================================
 *  Décision de Louis : « voici ce qui rapporte le plus aujourd'hui ». De haut
 *  en bas : la priorité du jour (prospection et objectifs du mois), trois
 *  cartes business TOUJOURS visibles (RDV Flunter à confirmer, clients à
 *  rappeler, pipeline), les comptes à travailler, puis UNE section repliée
 *  « Suivi & administration » qui annonce ses compteurs fermée.
 *
 *  Rien n'est lu ici : tout vient de `lireMaJournee` et des blocs déjà
 *  construits plus haut (mêmes permissions, mêmes visibilités). Les replis
 *  sont des <details> natifs : ni script, ni minuteur (règle 20).
 * ============================================================================= */

type BlocsBusiness = { accords: ReactNode; venteCroisee: ReactNode; avisDemarrage: ReactNode; demarrages: ReactNode[] };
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
  aTravailler,
  demandesEnAttente,
  business,
  administration,
}: {
  journee: MaJournee;
  onglets?: ReactNode;
  aTravailler: DonneesComptesATravailler | null;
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
        <PrioriteDuJour journee={journee} />

        {/* --- À traiter maintenant : trois cartes, jamais repliées ---------- */}
        <section aria-label="À traiter maintenant" className="space-y-4" data-journee-a-traiter="">
          <h2 className="text-xs font-semibold tracking-wider text-texte-doux uppercase">À traiter maintenant</h2>
          <div className="grid gap-4 lg:grid-cols-3">
            <CarteRdvAConfirmer rdvFlunter={journee.rdvFlunter} />
            <CarteClientsARappeler clients={journee.clientsSansNouvelles} />
            <CartePipeline journee={journee} />
          </div>
          {/* Un rendez-vous dont on ne sait pas s'il a eu lieu fausse les
              chiffres de la semaine : il se conclut ici, dans le business. */}
          {journee.relance.length > 0 ? (
            <Carte>
              <RelanceRendezVous rendezVous={journee.relance} />
            </Carte>
          ) : null}
          {business.accords}
          {business.avisDemarrage}
          {business.demarrages}
          {business.venteCroisee}
        </section>

        {/* --- Les comptes à travailler (lot « Intelligence de compte ») ----- */}
        {aTravailler ? (
          <ComptesATravailler
            donnees={aTravailler}
            limite={4}
            adresseTous="/tableau-de-bord?onglet=journee"
            adresseProspects="/tableau-de-bord?onglet=journee&travailler=prospects"
          />
        ) : null}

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

/** Le bloc « Ta priorité aujourd'hui » : la prospection du jour, et les objectifs du mois. */
function PrioriteDuJour({ journee }: { journee: MaJournee }) {
  const { prospection, charge } = journee;
  const banniere = BANNIERES[charge.etat];
  const enPause = charge.etat === "FOCUS_BESOINS";
  const sources = [
    { libelle: "mes clients à rappeler", n: prospection.clients },
    { libelle: "mes prospects à appeler", n: prospection.prospects },
  ].filter((source) => source.n > 0);
  return (
    <Carte aria-label="Ta priorité aujourd'hui" data-journee-priorite="" className="grid gap-6 border-marque/30 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="flex min-w-0 flex-col gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold tracking-wider text-marque-texte uppercase">
          <Target aria-hidden className="size-4" />
          Ta priorité aujourd&apos;hui
        </span>
        {/* L'état de charge, en simple phrase (plus de bannière) : son titre
            reste une ligne à lui, que `test:ecrans` lit (contrôle 12). */}
        <p role="status" className="flex flex-wrap items-baseline gap-x-2 text-sm text-texte-doux">
          <span className={cn("font-semibold", banniere.accent)}>{banniere.titre}</span>
          <span>{texteBanniere(journee)}</span>
        </p>
        {enPause ? (
          <>
            <span className="flex items-center gap-2 text-lg font-bold text-focus">
              <PauseCircle aria-hidden className="size-5" />
              Prospection en pause
            </span>
            <span className="text-sm text-texte-doux">
              Tes besoins passent avant. Reprise automatique dès que tu repasses sous {journee.seuils.seuilBesoinsPause} besoins
              ouverts.
            </span>
            <Link href="/listes" className="text-xs text-marque-texte hover:text-marque-texte-fort">
              Faire quand même un bloc d&apos;appels
            </Link>
          </>
        ) : (
          <>
            <span className="text-titre font-bold text-texte">
              {pluriel(charge.appelsDuJour, "appel")} pour poser {pluriel(charge.rdvAPoser, "RDV", "RDV")}
            </span>
            <span className="text-sm text-texte-doux">
              {sources.length === 0
                ? "Personne à appeler ni à rappeler aujourd'hui dans tes contacts : élargis les critères du Mode appel pour en choisir."
                : sources.map((source, index) => `${index === 0 ? "D'abord" : "puis"} ${source.libelle} (${source.n})`).join(", ")}
            </span>
            <div className="pt-1">
              <BoutonLien href={prospection.adresses.appel} variante="principal">
                <Phone aria-hidden className="size-4" />
                Démarrer mes appels
                <ArrowRight aria-hidden className="size-4" />
              </BoutonLien>
            </div>
          </>
        )}
      </div>
      <ObjectifsCompacts objectifs={journee.objectifs} />
    </Carte>
  );
}

/** Les objectifs du mois déjà fixés, en jauges compactes (aucun indicateur ajouté, règle 21). */
function ObjectifsCompacts({ objectifs }: { objectifs: MaJournee["objectifs"] }) {
  return (
    <Link
      href="/tableau-de-bord?onglet=activite"
      aria-label="Objectifs du mois"
      className="flex flex-col gap-2.5 rounded-lg border border-bordure p-3 hover:border-bordure-forte"
    >
      <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">
        Objectifs · {objectifs.libelleMois.toLowerCase()}
      </span>
      {objectifs.lignes.length === 0 ? (
        <span className="text-xs text-texte-doux">Aucun objectif fixé ce mois-ci.</span>
      ) : (
        objectifs.lignes.map((ligne) => {
          const ratio = ligne.cible > 0 ? Math.min(1, ligne.realise / ligne.cible) : 1;
          return (
            <div key={ligne.indicateur} className="flex flex-col gap-1">
              <div className="flex justify-between gap-2 text-xs">
                <span className="truncate text-texte">{ligne.libelle}</span>
                <span className="text-texte-doux tabular-nums">
                  <strong className={cn("font-semibold", ratio >= 1 ? "text-atteint" : "text-texte")}>{ligne.realise}</strong> /{" "}
                  {ligne.cible}
                </span>
              </div>
              <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-piste">
                <div
                  className={cn("h-full rounded-full", ratio >= 1 ? "bg-atteint" : "bg-marque")}
                  style={{ width: `${Math.round(ratio * 100)}%` }}
                />
              </div>
            </div>
          );
        })
      )}
    </Link>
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
              </span>
              <span className="ml-auto">
                <ConfirmerRdvFlunter contactId={rdv.contactId} nom={rdv.nom} />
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
            {rappel.envoiEnUnClic ? <EnvoiPointEnUnClic semaine={point.semaine} /> : null}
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
