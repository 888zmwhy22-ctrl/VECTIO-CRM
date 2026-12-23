"use client";

/**
 * =============================================================================
 *  Journal d'activité
 * =============================================================================
 *  Affiche l'historique des échanges et permet d'en consigner un nouveau.
 *  Le même composant sert sur une fiche contact, une fiche entreprise et une
 *  fiche besoin : seuls les identifiants de rattachement changent.
 *
 *  PARTI PRIS D'ERGONOMIE : le formulaire de saisie est replié par défaut mais
 *  s'ouvre en un clic, et il propose de programmer la relance dans la foulée.
 *  Un commercial qui vient de raccrocher a trente secondes d'attention : si
 *  consigner l'appel et programmer le rappel demandent deux écrans, le second
 *  ne sera jamais fait.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import {
  Phone,
  Mail,
  CalendarDays,
  Video,
  StickyNote,
  MessageSquare,
  Plus,
  Loader2,
  Archive,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  UserRoundPen,
  type LucideIcon,
} from "lucide-react";
import { Carte, EnTeteCarte, Bouton, Champ, ZoneTexte, EtatVide } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { rendezVousAffiche } from "@/lib/rendez-vous-affichage";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import {
  ChampFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  ETAPES_BUSINESS,
  NATURES_COMPTE,
  TYPES_ACTIVITE,
  SENS_ACTIVITE,
  ISSUES_APPEL,
  SOURCES_ECHANGE,
  lireReferentiel,
} from "@/lib/referentiels";
import { ConclusionRendezVous } from "@/components/activite/conclusion-rendez-vous";
import {
  archiverActivite,
  changerAuteurActivite,
  corrigerActivite,
  creerActivite,
  restaurerActivite,
} from "@/app/activites/actions";
import { estUnRendezVous as typeDeRendezVous } from "@/lib/business";
import { LienArchives } from "@/components/archivage/lien-archives";
import { cn, formaterDateHeure, nomComplet } from "@/lib/utils";

export type ActiviteAffichee = {
  id: string;
  type: string;
  sens: string | null;
  sujet: string;
  compteRendu: string | null;
  dateActivite: Date;
  /** Marche de l'entonnoir business, posée à la saisie. */
  etapeBusiness?: string | null;
  /** Lot 10a : pris, réalisé, annulé, non honoré — pour un rendez-vous. */
  etatRendezVous?: string | null;
  /** Lot 10a : prospect ou client, figé à la prise du rendez-vous. */
  natureCompte?: string | null;
  /** Renseignée si l'échange est archivé : il s'affiche alors grisé. */
  archiveLe: Date | null;
  auteur: { prenom: string; nom: string } | null;
  /** L'auteur, pour « Changer l'auteur » : sa ligne est retirée du menu. */
  auteurId?: string | null;
  contact: { id: string; prenom: string; nom: string } | null;
  besoin: { id: string; titre: string } | null;
  /** Facultatif : seules les fiches du recrutement le chargent. */
  candidat?: { id: string; prenom: string; nom: string } | null;
  /** Un échange REMONTÉ (Flunter, Outlook) : lecture seule, jamais corrigé ici. */
  sourceExterne?: string | null;
  /** Ce qu'a donné un appel (`ISSUES_APPEL`). */
  issueAppel?: string | null;
  lieu?: string | null;
  /** La transcription d'un appel Flunter et son résumé (15/12/2026, règle 25). */
  transcriptFlunter?: string | null;
  resumeTranscriptFlunter?: string | null;
  /** Lot « Listes par BM » 3 : la liste et son BM au moment d'un appel Flunter. */
  provenanceFlunter?: { listeNom: string | null; bm: { prenom: string; nom: string } | null } | null;
};

/** Rattachements de l'écran courant, transmis au formulaire. */
export type Rattachements = {
  contactId?: string;
  compteId?: string;
  besoinId?: string;
  candidatId?: string;
};

const ICONES: Record<string, LucideIcon> = {
  APPEL: Phone,
  EMAIL: Mail,
  RDV: CalendarDays,
  VISIO: Video,
  NOTE: StickyNote,
  AUTRE: MessageSquare,
};

/** Date du jour au format attendu par <input type="datetime-local">. */
function maintenantPourChamp(): string {
  const maintenant = new Date();
  // On retire le décalage UTC : `toISOString` renverrait l'heure de Greenwich,
  // et le champ afficherait une ou deux heures de moins qu'il ne faut.
  const local = new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/** Échéance proposée par défaut pour une relance : dans une semaine, à 9 h. */
function dansUneSemainePourChamp(): string {
  const cible = new Date();
  cible.setDate(cible.getDate() + 7);
  cible.setHours(9, 0, 0, 0);
  const local = new Date(cible.getTime() - cible.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function JournalActivite({
  activites,
  rattachements,
  utilisateurs,
  titre = "Historique des échanges",
  nombreArchives = 0,
  lectureSeule = false,
  saisieInitiale = null,
  modifiables = [],
  transcriptions = false,
  auteursPossibles = null,
}: {
  activites: ActiviteAffichee[];
  rattachements: Rattachements;
  utilisateurs: { id: string; libelle: string }[];
  titre?: string;
  /** Échanges archivés de la fiche, pour le lien « Afficher les archives ». */
  nombreArchives?: number;
  /** Fiche archivée : on consulte l'historique, on n'y ajoute rien. */
  lectureSeule?: boolean;
  /**
   * LOT 10c — le formulaire s'ouvre déjà, sur ce type d'échange : c'est la
   * bulle d'actions qui l'a demandé (« Créer un rendez-vous »).
   */
  saisieInitiale?: string | null;
  /**
   * 15/12/2026 : montrer la transcription d'un appel Flunter, repliée. Sur la
   * fiche CONTACT seulement — c'est la personne qui a parlé.
   */
  transcriptions?: boolean;
  /**
   * Les échanges que le service accepterait de CORRIGER (`fichesModifiables`,
   * saisis à la main, actifs) : seuls ceux-là portent « Modifier ». L'écran ne
   * décide rien, `modifierActivite` revérifie (règle 15).
   */
  modifiables?: readonly string[];
  /**
   * 23/12/2026 — « Changer l'auteur » : les personnes à qui recréditer un
   * échange (`auteursPossibles`), `null` sans la permission — le bouton
   * n'apparaît pas. `reassignerAuteurActivite` revérifie tout (règle 15).
   */
  auteursPossibles?: readonly { id: string; libelle: string }[] | null;
}) {
  const [formulaireOuvert, setFormulaireOuvert] = useState(!lectureSeule && !!saisieInitiale);
  // Le compteur ne parle que des échanges actifs : les archives affichées à
  // la demande ne doivent pas gonfler le chiffre.
  const nombreActifs = activites.filter((activite) => !activite.archiveLe).length;

  return (
    <Carte id="echanges" className="scroll-mt-24">
      <EnTeteCarte
        titre={titre}
        sousTitre={
          nombreActifs > 0
            ? `${nombreActifs} échange${nombreActifs > 1 ? "s" : ""} consigné${nombreActifs > 1 ? "s" : ""}`
            : undefined
        }
        action={
          <div className="flex items-center gap-3">
            <LienArchives nombre={nombreArchives} />
            {lectureSeule ? null : (
              <Bouton
                taille="sm"
                variante={formulaireOuvert ? "fantome" : "principal"}
                onClick={() => setFormulaireOuvert((o) => !o)}
              >
                {formulaireOuvert ? (
                  "Annuler"
                ) : (
                  <>
                    <Plus className="size-3.5" />
                    Consigner un échange
                  </>
                )}
              </Bouton>
            )}
          </div>
        }
      />

      {formulaireOuvert ? (
        <FormulaireActivite
          rattachements={rattachements}
          utilisateurs={utilisateurs}
          typeInitial={saisieInitiale ?? "APPEL"}
          onTermine={() => setFormulaireOuvert(false)}
        />
      ) : null}

      {activites.length === 0 ? (
        <EtatVide
          icone={<MessageSquare className="size-5" />}
          titre="Aucun échange consigné"
          description="Notez vos appels, emails et rendez-vous : c'est l'historique qui permet de reprendre une discussion trois mois plus tard sans repartir de zéro."
          rienAFaire
        />
      ) : (
        <ol className="divide-y divide-bordure">
          {activites.map((activite) => (
            <LigneActivite
              key={activite.id}
              activite={activite}
              modifiable={!lectureSeule && modifiables.includes(activite.id)}
              auteursPossibles={lectureSeule ? null : auteursPossibles}
              surUnCandidat={Boolean(rattachements.candidatId)}
              transcription={transcriptions}
            />
          ))}
        </ol>
      )}
    </Carte>
  );
}

// -----------------------------------------------------------------------------
//  Une entrée du journal
// -----------------------------------------------------------------------------

function LigneActivite({
  activite,
  modifiable,
  surUnCandidat,
  transcription = false,
  auteursPossibles = null,
}: {
  activite: ActiviteAffichee;
  modifiable: boolean;
  auteursPossibles?: readonly { id: string; libelle: string }[] | null;
  transcription?: boolean;
  surUnCandidat: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [enCorrection, setEnCorrection] = useState(false);
  const [changementAuteur, setChangementAuteur] = useState(false);
  // Un échange archivé est en lecture seule : on ne le recrédite pas.
  const auteurChangeable = auteursPossibles !== null && activite.archiveLe === null;
  // Un échange remonté ne se corrige jamais ici, même si la liste le disait.
  const corrigeable = modifiable && !activite.sourceExterne && activite.archiveLe === null;
  // Un échange REMONTÉ (22/12/2026) : seul son compte rendu, note tapée dans
  // le CRM, se corrige — le service refuse tout autre champ.
  const compteRenduSeul = modifiable && Boolean(activite.sourceExterne) && activite.archiveLe === null;

  const type = lireReferentiel(TYPES_ACTIVITE, activite.type);
  const Icone =
    activite.type === "LINKEDIN" ? null : (ICONES[activite.type] ?? MessageSquare);

  const archivee = activite.archiveLe !== null;
  // Un rendez-vous réalisé s'affiche « RDV » : c'est la marche qu'il compte.
  const marcheAffichee =
    activite.etapeBusiness === "P_PLUS" && activite.etatRendezVous === "REALISE"
      ? "RDV"
      : (activite.etapeBusiness ?? "");
  // 18/12/2026 : un rendez-vous a UN badge d'état et sa date en évidence,
  // au lieu de « Rendez-vous / P+ / Pris ».
  const rdv = rendezVousAffiche(activite.etatRendezVous, activite.dateActivite);
  // Un rendez-vous encore « pris » dont l'heure est passée attend son issue.
  const issueAttendue =
    !archivee && activite.etatRendezVous === "PRIS" && new Date(activite.dateActivite) < new Date();

  function basculerArchivage() {
    demarrerTransition(async () => {
      await (archivee ? restaurerActivite(activite.id) : archiverActivite(activite.id));
      router.refresh();
    });
  }

  return (
    <li
      className={cn(
        "group flex gap-3.5 px-5 py-4",
        archivee && "opacity-60",
        enCours && "opacity-50",
      )}
    >
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
        {Icone ? <Icone className="size-4" /> : <IconeLinkedin className="size-3.5" />}
      </span>

      <div className="min-w-0 flex-1" data-echange={activite.id} data-echange-rdv={rdv ? rdv.etat : undefined}>
        {rdv ? (
          <p className="mb-1 flex flex-wrap items-center gap-2">
            <Badge ton={rdv.ton} title={rdv.aide} className="font-semibold">
              <span data-rdv-etat={rdv.etat}>{rdv.libelle}</span>
            </Badge>
            <span className="text-sm font-semibold text-texte" data-rdv-date="">
              {rdv.date}
            </span>
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-texte">{activite.sujet}</p>
          {rdv ? null : (
            <Badge ton={type.ton} petit>
              {type.libelle}
            </Badge>
          )}
          {/* La marche de l'entonnoir : c'est elle qui compte dans les taux
              de transformation, et la voir ici évite de se demander si
              l'échange a bien été pris en compte. Sur un rendez-vous, le
              badge d'état la dit déjà (planifié = P+, effectué = RDV). */}
          {activite.etapeBusiness && !rdv ? (
            <Badge
              ton={lireReferentiel(ETAPES_BUSINESS, marcheAffichee).ton}
              petit
              title={lireReferentiel(ETAPES_BUSINESS, marcheAffichee).aide}
            >
              {lireReferentiel(ETAPES_BUSINESS, marcheAffichee).libelle}
            </Badge>
          ) : null}
          {/* Lot 10a : l'état d'un rendez-vous, et l'étiquette figée à sa
              prise. Un P+ « réalisé » est un RDV ; annulé, il reste un P+. */}
          {activite.natureCompte && !rdv ? (
            <Badge ton="neutre" petit title={lireReferentiel(NATURES_COMPTE, activite.natureCompte).aide}>
              {lireReferentiel(NATURES_COMPTE, activite.natureCompte).libelle.toLowerCase()}
            </Badge>
          ) : null}
          {archivee ? (
            <Badge ton="attention" petit>
              Archivé
            </Badge>
          ) : null}
          {activite.issueAppel ? (
            <Badge ton={lireReferentiel(ISSUES_APPEL, activite.issueAppel).ton} petit>
              {lireReferentiel(ISSUES_APPEL, activite.issueAppel).libelle}
            </Badge>
          ) : null}
          {activite.sourceExterne ? (
            <Badge ton="neutre" petit title="Remonté d'un outil : il se corrige dans l'outil d'origine, sauf son compte rendu.">
              {lireReferentiel(SOURCES_ECHANGE, activite.sourceExterne).libelle}
            </Badge>
          ) : null}
          {activite.sens && !rdv ? (
            <span
              title={lireReferentiel(SENS_ACTIVITE, activite.sens).aide}
              className={cn(
                "inline-flex items-center gap-0.5 text-xs",
                activite.sens === "ENTRANT" ? "text-succes" : "text-texte-doux",
              )}
            >
              {activite.sens === "ENTRANT" ? (
                <ArrowDownLeft className="size-3" />
              ) : (
                <ArrowUpRight className="size-3" />
              )}
              {lireReferentiel(SENS_ACTIVITE, activite.sens).libelle}
            </span>
          ) : null}
        </div>

        {activite.compteRendu ? (
          <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
            {activite.compteRendu}
          </p>
        ) : null}

        {/* La transcription d'un appel Flunter (15/12/2026) : repliée, lue
            seulement si on l'ouvre. Rien quand Flunter n'en a pas rendu, et
            jamais de lecteur audio — l'enregistrement n'entre pas au CRM. */}
        {transcription && (activite.resumeTranscriptFlunter || activite.transcriptFlunter) ? (
          <details className="mt-2 rounded-md border border-bordure bg-surface-basse px-3 py-2" data-transcription-flunter={activite.id}>
            <summary className="cursor-pointer text-xs font-semibold text-texte-doux">Transcription Flunter</summary>
            {activite.resumeTranscriptFlunter ? (
              <div className="mt-2">
                <p className="text-xs font-semibold text-texte-doux">Résumé</p>
                <p className="mt-0.5 text-sm leading-relaxed whitespace-pre-wrap text-texte">{activite.resumeTranscriptFlunter}</p>
              </div>
            ) : null}
            {activite.transcriptFlunter ? (
              <div className="mt-2">
                <p className="text-xs font-semibold text-texte-doux">Transcription</p>
                <p className="mt-0.5 text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">{activite.transcriptFlunter}</p>
              </div>
            ) : null}
          </details>
        ) : null}

        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-texte-faible">
          {/* Un rendez-vous a déjà sa date en évidence : ici, le sens et
              l'étiquette prospect / client, discrets. */}
          {rdv ? (
            <span data-rdv-details="">
              {[
                activite.sens ? lireReferentiel(SENS_ACTIVITE, activite.sens).libelle : null,
                activite.natureCompte ? lireReferentiel(NATURES_COMPTE, activite.natureCompte).libelle.toLowerCase() : null,
                activite.auteur ? `par ${nomComplet(activite.auteur.prenom, activite.auteur.nom)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : (
            <span>{formaterDateHeure(activite.dateActivite)}</span>
          )}
          {activite.auteur && !rdv ? (
            <span>· {nomComplet(activite.auteur.prenom, activite.auteur.nom)}</span>
          ) : null}
          {activite.provenanceFlunter?.listeNom ? (
            <span data-provenance-flunter={activite.id}>
              · liste « {activite.provenanceFlunter.listeNom} »
              {activite.provenanceFlunter.bm ? ` (BM ${nomComplet(activite.provenanceFlunter.bm.prenom, activite.provenanceFlunter.bm.nom)})` : ""}
            </span>
          ) : null}
          {activite.contact ? (
            <Link
              href={`/contacts/${activite.contact.id}`}
              className="transition-colors hover:text-marque-texte"
            >
              · {nomComplet(activite.contact.prenom, activite.contact.nom)}
            </Link>
          ) : null}
          {activite.besoin ? (
            <Link
              href={`/besoins/${activite.besoin.id}`}
              className="transition-colors hover:text-marque-texte"
            >
              · {activite.besoin.titre}
            </Link>
          ) : null}
          {activite.candidat ? (
            <Link
              href={`/candidats/${activite.candidat.id}`}
              className="transition-colors hover:text-marque-texte"
            >
              · {nomComplet(activite.candidat.prenom, activite.candidat.nom)}
            </Link>
          ) : null}
        </p>

        {enCorrection && corrigeable ? (
          <FormulaireCorrection
            activite={activite}
            surUnCandidat={surUnCandidat}
            onTermine={() => setEnCorrection(false)}
          />
        ) : null}
        {enCorrection && compteRenduSeul ? (
          <FormulaireCompteRendu activite={activite} onTermine={() => setEnCorrection(false)} />
        ) : null}

        {changementAuteur && auteurChangeable ? (
          <ChangementAuteur
            activite={activite}
            auteurs={auteursPossibles ?? []}
            onTermine={() => setChangementAuteur(false)}
          />
        ) : null}

        {issueAttendue ? (
          <div className="mt-2.5">
            <p className="mb-1.5 text-xs text-attention">Ce rendez-vous a-t-il eu lieu ?</p>
            <ConclusionRendezVous activiteId={activite.id} compact />
          </div>
        ) : null}
      </div>

      {corrigeable && !enCorrection ? (
        <Bouton
          type="button"
          variante="fantome"
          taille="sm"
          onClick={() => setEnCorrection(true)}
          data-corriger-echange={activite.id}
          className="mt-0.5 shrink-0"
        >
          <Pencil className="size-3.5" />
          Modifier
        </Bouton>
      ) : null}
      {compteRenduSeul && !enCorrection ? (
        <Bouton
          type="button"
          variante="fantome"
          taille="sm"
          onClick={() => setEnCorrection(true)}
          data-corriger-compte-rendu={activite.id}
          className="mt-0.5 shrink-0"
        >
          <Pencil className="size-3.5" />
          Compte rendu
        </Bouton>
      ) : null}

      {auteurChangeable && !changementAuteur ? (
        <Bouton
          type="button"
          variante="fantome"
          taille="sm"
          onClick={() => setChangementAuteur(true)}
          data-changer-auteur={activite.id}
          className="mt-0.5 shrink-0"
        >
          <UserRoundPen className="size-3.5" />
          Changer l&apos;auteur
        </Bouton>
      ) : null}

      {/* Archiver un échange se fait d'un clic, sans confirmation : l'action
          est réversible, et un échange archivé reste à un clic de revenir. */}
      <button
        type="button"
        onClick={basculerArchivage}
        disabled={enCours}
        title={archivee ? "Restaurer cet échange" : "Archiver cet échange"}
        className={cn(
          "mt-0.5 size-7 shrink-0 rounded-md text-texte-faible transition-all hover:bg-attention-doux hover:text-attention focus-visible:opacity-100",
          // Un échange archivé montre toujours son bouton : c'est le seul
          // geste utile sur lui. Un échange actif ne le montre qu'au survol.
          archivee ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        {enCours ? (
          <Loader2 className="mx-auto size-3.5 animate-spin" />
        ) : archivee ? (
          <RotateCcw className="mx-auto size-3.5" />
        ) : (
          <Archive className="mx-auto size-3.5" />
        )}
      </button>
    </li>
  );
}

// -----------------------------------------------------------------------------
//  Changer l'auteur d'un échange (23/12/2026)
// -----------------------------------------------------------------------------

/**
 * Recréditer un échange à la bonne personne. Rien n'est anticipé (règle 78) :
 * le service range aussi le contact dans « Déjà rencontré » et peut lui
 * donner un porteur — l'écran se rafraîchit sur sa réponse.
 */
function ChangementAuteur({
  activite,
  auteurs,
  onTermine,
}: {
  activite: ActiviteAffichee;
  auteurs: readonly { id: string; libelle: string }[];
  onTermine: () => void;
}) {
  const router = useRouter();
  const [choisi, setChoisi] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const options = optionsDeFiches(auteurs.filter((auteur) => auteur.id !== activite.auteurId));

  function valider() {
    if (!choisi) {
      setErreur("Choisissez la personne à qui recréditer cet échange.");
      return;
    }
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerAuteurActivite(activite.id, choisi);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      onTermine();
      router.refresh();
    });
  }

  return (
    <div
      className="mt-2.5 rounded-md border border-bordure bg-surface-basse p-3"
      data-changement-auteur={activite.id}
    >
      <p className="mb-2 text-xs text-texte-doux">
        {activite.auteur
          ? `Aujourd'hui crédité à ${nomComplet(activite.auteur.prenom, activite.auteur.nom)}. `
          : "Aucun auteur aujourd'hui. "}
        Le contact suit : il entre dans « Déjà rencontré » de la nouvelle personne et, s&apos;il n&apos;a pas de porteur, lui est attribué.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <ListeChoix
          options={options}
          valeur={choisi}
          surChangement={setChoisi}
          placeholder="Recréditer à…"
          messageVide="Personne d'autre dans votre équipe."
          aria-label="Nouvel auteur de l'échange"
          messageErreur={erreur ?? undefined}
          className="min-w-56"
        />
        <Bouton type="button" taille="sm" onClick={valider} disabled={enCours} data-valider-auteur={activite.id}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Recréditer
        </Bouton>
        <Bouton type="button" taille="sm" variante="fantome" onClick={onTermine} disabled={enCours}>
          Annuler
        </Bouton>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Correction d'un échange saisi à la main (14/12/2026)
// -----------------------------------------------------------------------------

/** Une date au format attendu par <input type="datetime-local">, en heure locale. */
function dateHeurePourChamp(date: Date): string {
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Les issues qu'une correction peut poser : celles qui n'ont rien créé d'autre. */
const ISSUES_CORRIGEABLES = ISSUES_APPEL.filter((issue) => issue.valeur !== "RDV_PRIS" && issue.valeur !== "BESOIN");

/**
 * Le formulaire de correction, dans la ligne. Il ne propose que ce que le
 * service accepterait — même famille de type, issues sans suite —, mais c'est
 * `modifierActivite` qui tranche et dit pourquoi s'il refuse.
 */
function FormulaireCorrection({
  activite,
  surUnCandidat,
  onTermine,
}: {
  activite: ActiviteAffichee;
  surUnCandidat: boolean;
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(corrigerActivite.bind(null, activite.id), null);
  const [enAttente, demarrerTransition] = useTransition();
  const [type, setType] = useState(activite.type);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const traite = useRef<ResultatCorrection>(null);

  useEffect(() => {
    if (!etat?.succes || traite.current === etat) return;
    traite.current = etat;
    demarrerTransition(() => {
      router.refresh();
      onTermine();
    });
  }, [etat, router, onTermine]);

  // MÊME REGISTRE : un rendez-vous reste un rendez-vous, un autre échange ne
  // le devient pas (sauf avec un candidat, où aucun n'est un P+).
  const types = surUnCandidat
    ? TYPES_ACTIVITE
    : TYPES_ACTIVITE.filter((t) => typeDeRendezVous(t.valeur) === typeDeRendezVous(activite.type));
  // L'issue d'un appel ne se corrige que si elle n'a rien créé d'autre.
  const issueFigee = Boolean(activite.issueAppel && !ISSUES_CORRIGEABLES.some((i) => i.valeur === activite.issueAppel));
  const rendezVous = !surUnCandidat && typeDeRendezVous(activite.type);

  return (
    <form action={envoyer} className="mt-3 rounded-lg border border-bordure bg-surface-basse" data-correction-echange={activite.id}>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-x-4 gap-y-3.5 p-4 sm:grid-cols-2">
        <ChampFormulaire id={`type-${activite.id}`} libelle="Type d'échange" obligatoire erreurs={erreurs?.type}>
          <ListeChoix id={`type-${activite.id}`} name="type" options={types} valeur={type} surChangement={setType} />
        </ChampFormulaire>
        <ChampFormulaire id={`sens-${activite.id}`} libelle="Sens" erreurs={erreurs?.sens}>
          <ListeChoix
            id={`sens-${activite.id}`}
            name="sens"
            options={SENS_ACTIVITE}
            valeurInitiale={activite.sens ?? ""}
            libelleVide="Non précisé"
          />
        </ChampFormulaire>
        {type === "APPEL" && !issueFigee ? (
          <ChampFormulaire id={`issueAppel-${activite.id}`} libelle="Résultat de l'appel" erreurs={erreurs?.issueAppel}>
            <ListeChoix
              id={`issueAppel-${activite.id}`}
              name="issueAppel"
              options={ISSUES_CORRIGEABLES}
              valeurInitiale={activite.issueAppel ?? ""}
              libelleVide="Non précisé"
            />
          </ChampFormulaire>
        ) : null}
        {/* Un appel devenu un autre échange perd son résultat d'appel. */}
        {type !== "APPEL" && activite.issueAppel ? <input type="hidden" name="issueAppel" value="" /> : null}
        <ChampFormulaire id={`dateActivite-${activite.id}`} libelle={rendezVous ? "Date du rendez-vous" : "Date de l'échange"} obligatoire erreurs={erreurs?.dateActivite}>
          <Champ
            id={`dateActivite-${activite.id}`}
            name="dateActivite"
            type="datetime-local"
            required
            defaultValue={dateHeurePourChamp(activite.dateActivite)}
          />
        </ChampFormulaire>
        <ChampFormulaire id={`sujet-${activite.id}`} libelle="Objet" obligatoire className="sm:col-span-2" erreurs={erreurs?.sujet}>
          <Champ id={`sujet-${activite.id}`} name="sujet" required defaultValue={activite.sujet} aria-invalid={Boolean(erreurs?.sujet)} />
        </ChampFormulaire>
        <ChampFormulaire id={`compteRendu-${activite.id}`} libelle="Compte rendu" className="sm:col-span-2" erreurs={erreurs?.compteRendu}>
          <ZoneTexte id={`compteRendu-${activite.id}`} name="compteRendu" rows={3} defaultValue={activite.compteRendu ?? ""} />
        </ChampFormulaire>
        {rendezVous ? (
          <ChampFormulaire id={`lieu-${activite.id}`} libelle="Lieu" className="sm:col-span-2" erreurs={erreurs?.lieu}>
            <Champ id={`lieu-${activite.id}`} name="lieu" defaultValue={activite.lieu ?? ""} />
          </ChampFormulaire>
        ) : null}
      </div>
      <div className="flex items-center justify-end gap-2.5 border-t border-bordure px-4 py-3">
        <Bouton type="button" variante="fantome" taille="sm" onClick={onTermine}>
          Annuler
        </Bouton>
        <BoutonEnvoi enAttenteRafraichissement={enAttente} />
      </div>
    </form>
  );
}

type ResultatCorrection = Awaited<ReturnType<typeof corrigerActivite>> | null;

/**
 * Le compte rendu SEUL d'un échange remonté (RDV Outlook confirmé, appel
 * Flunter…). Même action que la correction complète (`corrigerActivite` →
 * `modifierActivite`) : aucun second chemin d'écriture.
 */
function FormulaireCompteRendu({ activite, onTermine }: { activite: ActiviteAffichee; onTermine: () => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(corrigerActivite.bind(null, activite.id), null);
  const [enAttente, demarrerTransition] = useTransition();
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const traite = useRef<ResultatCorrection>(null);

  useEffect(() => {
    if (!etat?.succes || traite.current === etat) return;
    traite.current = etat;
    demarrerTransition(() => {
      router.refresh();
      onTermine();
    });
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="mt-3 rounded-lg border border-bordure bg-surface-basse" data-correction-compte-rendu={activite.id}>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="p-4">
        <ChampFormulaire id={`compteRenduSeul-${activite.id}`} libelle="Compte rendu" erreurs={erreurs?.compteRendu}>
          <ZoneTexte id={`compteRenduSeul-${activite.id}`} name="compteRendu" rows={3} defaultValue={activite.compteRendu ?? ""} />
        </ChampFormulaire>
        <p className="mt-2 text-xs text-texte-doux">Le reste de cet échange vient de l&apos;outil d&apos;origine et s&apos;y corrige.</p>
      </div>
      <div className="flex items-center justify-end gap-2.5 border-t border-bordure px-4 py-3">
        <Bouton type="button" variante="fantome" taille="sm" onClick={onTermine}>
          Annuler
        </Bouton>
        <BoutonEnvoi enAttenteRafraichissement={enAttente} />
      </div>
    </form>
  );
}

// -----------------------------------------------------------------------------
//  Formulaire de saisie
// -----------------------------------------------------------------------------

function FormulaireActivite({
  rattachements,
  utilisateurs,
  typeInitial = "APPEL",
  onTermine,
}: {
  rattachements: Rattachements;
  utilisateurs: { id: string; libelle: string }[];
  typeInitial?: string;
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(creerActivite, null);
  const [enAttente, demarrerTransition] = useTransition();

  /**
   * Le type choisi pilote l'affichage, parce qu'un RENDEZ-VOUS est une marche
   * de l'entonnoir. Depuis le lot 10a, on dit s'il est PRIS (un P+ : la date
   * est celle du rendez-vous à venir, rien d'autre n'est exigé) ou RÉALISÉ
   * (un RDV : compte rendu ET prochaine action datée). L'écran l'annonce ;
   * c'est le service qui l'impose (règle 15), et un rendez-vous daté dans le
   * futur est toujours « pris ».
   */
  const [type, setType] = useState(typeInitial);
  // Un entretien avec un CANDIDAT n'est pas un rendez-vous business : il n'a
  // ni P+, ni état, ni compte rendu exigé.
  const estUnRendezVous = (type === "RDV" || type === "VISIO") && !rattachements.candidatId;
  const [etatRendezVous, setEtatRendezVous] = useState("PRIS");
  const exigeCompteRendu = estUnRendezVous && etatRendezVous === "REALISE";

  // La prochaine action fait maintenant partie du MÊME formulaire : elle est
  // créée dans la même transaction que l'échange. Jusqu'au lot 5, un second
  // appel la créait après coup, et une panne entre les deux laissait un P+
  // sans sa prochaine action — exactement ce que la règle interdit.
  const [avecRelance, setAvecRelance] = useState(false);
  const relanceVisible = avecRelance || exigeCompteRendu;

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  const lotTraite = useRef<string | null>(null);

  useEffect(() => {
    if (!etat?.succes || !etat.id || lotTraite.current === etat.id) return;
    lotTraite.current = etat.id;

    demarrerTransition(() => {
      router.refresh();
      onTermine();
    });
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="border-b border-bordure bg-surface-basse">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

      {/* Rattachements transmis en champs cachés : l'écran sait à quoi il se
          rapporte, l'utilisateur n'a pas à le redire. */}
      {rattachements.contactId ? (
        <input type="hidden" name="contactId" value={rattachements.contactId} />
      ) : null}
      {rattachements.compteId ? (
        <input type="hidden" name="compteId" value={rattachements.compteId} />
      ) : null}
      {rattachements.besoinId ? (
        <input type="hidden" name="besoinId" value={rattachements.besoinId} />
      ) : null}
      {rattachements.candidatId ? (
        <input type="hidden" name="candidatId" value={rattachements.candidatId} />
      ) : null}

      <div className="grid gap-x-4 gap-y-3.5 p-5 sm:grid-cols-2">
        <ChampFormulaire id="type" libelle="Type d'échange" obligatoire erreurs={erreurs?.type}>
          <ListeChoix
            id="type"
            name="type"
            options={TYPES_ACTIVITE}
            valeur={type}
            surChangement={setType}
          />
        </ChampFormulaire>

        {estUnRendezVous ? (
          <ChampFormulaire
            id="etatRendezVous"
            libelle="Ce rendez-vous"
            obligatoire
            className="sm:col-span-2"
            aide="Pris : il est posé, il aura lieu (P+). Réalisé : il a eu lieu (RDV), compte rendu exigé."
            erreurs={erreurs?.etatRendezVous}
          >
            <ListeChoix
              id="etatRendezVous"
              name="etatRendezVous"
              options={[
                { valeur: "PRIS", libelle: "Est pris — il aura lieu" },
                { valeur: "REALISE", libelle: "A eu lieu" },
              ]}
              valeur={etatRendezVous}
              surChangement={setEtatRendezVous}
            />
          </ChampFormulaire>
        ) : null}

        <ChampFormulaire id="sens" libelle="Sens" erreurs={erreurs?.sens}>
          <ListeChoix
            id="sens"
            name="sens"
            options={SENS_ACTIVITE}
            valeurInitiale="SORTANT"
            libelleVide="Non précisé"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="sujet"
          libelle="Objet"
          obligatoire
          className="sm:col-span-2"
          erreurs={erreurs?.sujet}
        >
          <Champ
            id="sujet"
            name="sujet"
            required
            placeholder="Point sur le besoin Data Engineer"
            aria-invalid={Boolean(erreurs?.sujet)}
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="compteRendu"
          libelle="Compte rendu"
          obligatoire={exigeCompteRendu}
          aide={
            exigeCompteRendu
              ? "Obligatoire sur un rendez-vous réalisé : c'est lui qui rend le pilotage possible."
              : undefined
          }
          className="sm:col-span-2"
          erreurs={erreurs?.compteRendu}
        >
          <ZoneTexte
            id="compteRendu"
            name="compteRendu"
            rows={3}
            required={exigeCompteRendu}
            aria-invalid={Boolean(erreurs?.compteRendu)}
            placeholder="Ce qui s'est dit, ce qui a été décidé, ce qu'il reste à faire…"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="dateActivite"
          libelle={estUnRendezVous ? "Date du rendez-vous" : "Date de l'échange"}
          obligatoire
          aide={
            estUnRendezVous && etatRendezVous === "PRIS"
              ? "Le jour et l'heure où il aura lieu. Le lendemain, on vous demandera s'il a eu lieu."
              : "Pas la date de saisie : celle où l'échange a réellement eu lieu."
          }
          erreurs={erreurs?.dateActivite}
        >
          <Champ
            id="dateActivite"
            name="dateActivite"
            type="datetime-local"
            required
            defaultValue={maintenantPourChamp()}
          />
        </ChampFormulaire>

        <ChampFormulaire id="auteurId" libelle="Saisi par" erreurs={erreurs?.auteurId}>
          {/* Laissé vide, l'auteur est la personne qui consigne l'échange. */}
          <ListeChoix
            id="auteurId"
            name="auteurId"
            options={optionsDeFiches(utilisateurs)}
            libelleVide="Vous-même (par défaut)"
          />
        </ChampFormulaire>
      </div>

      {/* --- La prochaine action, dans le même enregistrement --- */}
      <div className="border-t border-bordure px-5 py-4">
        {exigeCompteRendu ? (
          <p className="text-sm font-medium text-texte">
            Prochaine action
            <span className="ml-2 text-xs font-normal text-attention">
              obligatoire sur un rendez-vous réalisé
            </span>
          </p>
        ) : (
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={avecRelance}
              onChange={(evenement) => setAvecRelance(evenement.target.checked)}
              className="size-4 cursor-pointer accent-marque"
            />
            <span className="text-sm font-medium text-texte">Programmer une relance</span>
            <span className="text-xs text-texte-faible">
              — la tâche apparaîtra dans « À faire »
            </span>
          </label>
        )}

        {relanceVisible ? (
          <div className="mt-3.5 grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
            <ChampFormulaire
              id="prochaineActionTitre"
              libelle="À faire"
              obligatoire
              erreurs={erreurs?.prochaineActionTitre}
            >
              {/* Ces deux champs font partie du formulaire de l'échange : la
                  tâche est créée dans la MÊME transaction, et ne peut donc
                  pas manquer. */}
              <Champ
                id="prochaineActionTitre"
                name="prochaineActionTitre"
                defaultValue="Relancer"
                required={exigeCompteRendu}
                aria-invalid={Boolean(erreurs?.prochaineActionTitre)}
                placeholder="Rappeler pour la proposition"
              />
            </ChampFormulaire>

            <ChampFormulaire
              id="prochaineActionEcheanceLe"
              libelle="Échéance"
              obligatoire
              erreurs={erreurs?.prochaineActionEcheanceLe}
            >
              <Champ
                id="prochaineActionEcheanceLe"
                name="prochaineActionEcheanceLe"
                type="datetime-local"
                defaultValue={dansUneSemainePourChamp()}
                required={exigeCompteRendu}
                aria-invalid={Boolean(erreurs?.prochaineActionEcheanceLe)}
              />
            </ChampFormulaire>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-bordure px-5 py-3.5">
        <Bouton type="button" variante="fantome" taille="sm" onClick={onTermine}>
          Annuler
        </Bouton>
        <BoutonEnvoi enAttenteRafraichissement={enAttente} />
      </div>
    </form>
  );
}

function BoutonEnvoi({ enAttenteRafraichissement }: { enAttenteRafraichissement: boolean }) {
  const { pending } = useFormStatus();
  const occupe = pending || enAttenteRafraichissement;

  return (
    <Bouton type="submit" variante="principal" taille="sm" disabled={occupe}>
      {occupe ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          Enregistrement…
        </>
      ) : (
        "Enregistrer"
      )}
    </Bouton>
  );
}
