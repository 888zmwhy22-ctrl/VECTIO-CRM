"use client";

/**
 * =============================================================================
 *  Candidats positionnés sur un besoin — CV envoyé, RT, R+, refus
 * =============================================================================
 *  Quatre colonnes : CV envoyés (lot 10a), présentés (RT), retenus (R+),
 *  refusés. Chaque carte porte la suite sur place :
 *    - un CV envoyé passe en RT quand le client reçoit le candidat ;
 *    - R+ demande le TJM vendu et la date de démarrage prévue (ce qu'il
 *      faudra au lot 5 pour créer la mission) ;
 *    - un refus demande son motif.
 *  Le service vérifie les mêmes règles : l'écran ne fait que les annoncer.
 *
 *  Sous les colonnes, deux façons de positionner : chercher un candidat, ou
 *  piocher dans les suggestions calculées pour ce besoin — et pour chacun,
 *  envoyer son CV ou le présenter directement en RT.
 * =============================================================================
 */

import { celebrer } from "@/lib/animations";
import { useFonctionActive } from "@/components/fonctions/fonctions-actives";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Search, Sparkles, X } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { ETAPES_POSITIONNEMENT, MOTIFS_REFUS, lireReferentiel } from "@/lib/referentiels";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import {
  changerEtapePositionnement,
  positionnerCandidat,
  reclasserAvecClaude,
  rechercherCandidatsPositionnables,
  type CandidatTrouve,
} from "@/app/positionnements/actions";
import { ListeManques, cleDuManque, plusRienAilleurs } from "@/components/manques/liste-manques";
import { useBrouillon, useDefilerALaReprise, useReprise } from "@/components/manques/brouillon";
import type { ManqueAffiche } from "@/lib/manques";
import { ApercuMoulinette } from "@/components/moulinette/apercu-moulinette";

export type PositionnementAffiche = {
  id: string;
  etape: string;
  motifRefus: string | null;
  tjmVendu: number | null;
  demarragePrevuLe: Date | null;
  candidat: { id: string; prenom: string; nom: string; titre: string | null };
};

export type SuggestionAffichee = {
  candidat: { id: string; prenom: string; nom: string; titre: string | null };
  aUnCv: boolean;
  raisons: string[];
  /** Lot 19 : un consultant salarié sans mission, et depuis quand. */
  intercontrat?: { depuis: Date | null } | null;
};

/** Lot 20 : la place d'un profil dans l'ordre de Claude ; un absent va à la fin. */
type AvisClaude = { raison: string | null; manque: string | null };

function indexDans(ordre: Map<string, AvisClaude>, id: string): number {
  const index = [...ordre.keys()].indexOf(id);
  return index === -1 ? ordre.size : index;
}

/** Lot 19 : les profils montrés d'emblée ; « Voir les N » déplie le reste. */
const PROFILS_D_EMBLEE = 5;

export function CandidatsPositionnes({
  besoinId,
  positionnements,
  suggestions,
  totalCorrespondances = null,
  claude = null,
  lectureSeule,
}: {
  besoinId: string;
  positionnements: PositionnementAffiche[];
  suggestions: SuggestionAffichee[];
  /**
   * Lot 19 (interrupteur `CORRESPONDANCE_BESOIN`) : le nombre de profils qui
   * correspondent. `null` : l'ancienne carte « Candidats suggérés ».
   */
  totalCorrespondances?: number | null;
  /** Lot 20 : `null` = fonction éteinte ; sinon, Claude est-il configuré ? */
  claude?: { configure: boolean } | null;
  lectureSeule: boolean;
}) {
  const [tousLesProfils, setTousLesProfils] = useState(false);
  // Lot 20 : l'ordre de Claude et ses raisons, tant que la carte est ouverte.
  // Rien n'est gardé : recharger la page rend l'ordre du calcul.
  const [ordreClaude, setOrdreClaude] = useState<Map<string, AvisClaude> | null>(null);
  const [messageClaude, setMessageClaude] = useState<string | null>(null);
  const [coutClaude, setCoutClaude] = useState<string | null>(null);
  const [reclassement, demarrerReclassement] = useTransition();
  const profils = ordreClaude
    ? [...suggestions].sort(
        (a, b) => indexDans(ordreClaude, a.candidat.id) - indexDans(ordreClaude, b.candidat.id),
      )
    : suggestions;

  function reclasser() {
    setMessageClaude(null);
    demarrerReclassement(async () => {
      const resultat = await reclasserAvecClaude(besoinId);
      if (!resultat.succes) {
        setMessageClaude(`${resultat.message} L'ordre du calcul reste affiché.`);
        return;
      }
      setOrdreClaude(new Map(resultat.donnees.profils.map((p) => [p.candidatId, { raison: p.raison, manque: p.manque }])));
      setCoutClaude(resultat.donnees.cout);
    });
  }
  // Décision de Louis du 08/12/2026 : l'intercontrat est une priorité
  // absolue, dans une section à part, en premier. Le service les rend déjà en
  // tête ; l'écran les sépare.
  const enIntercontrat = profils.filter((p) => p.intercontrat);
  const autresProfils = profils.filter((p) => !p.intercontrat);

  function ligneProfil(suggestion: SuggestionAffichee) {
    return (
      <li key={suggestion.candidat.id} data-profil className="flex items-center justify-between gap-3 px-5 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/candidats/${suggestion.candidat.id}`}
              className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
            >
              {nomComplet(suggestion.candidat.prenom, suggestion.candidat.nom)}
            </Link>
            {suggestion.intercontrat ? (
              <Badge ton="attention" petit>
                {suggestion.intercontrat.depuis
                  ? `Intercontrat depuis le ${formaterDate(suggestion.intercontrat.depuis)}`
                  : "Intercontrat"}
              </Badge>
            ) : null}
            {suggestion.candidat.titre ? (
              <span className="text-xs text-texte-doux">{suggestion.candidat.titre}</span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-texte-doux" title={suggestion.raisons.join(" · ")}>
            {suggestion.raisons.join(" · ")}
          </p>
          {ordreClaude?.get(suggestion.candidat.id)?.raison ? (
            <p className="mt-0.5 text-xs text-texte" data-raison-claude>
              Claude : {ordreClaude.get(suggestion.candidat.id)?.raison}
            </p>
          ) : null}
          {ordreClaude?.get(suggestion.candidat.id)?.manque ? (
            <p className="mt-0.5 text-xs text-texte-doux" data-manque-claude>
              Manque : {ordreClaude.get(suggestion.candidat.id)?.manque}
            </p>
          ) : null}
        </div>
        <Bouton
          type="button"
          taille="sm"
          variante="principal"
          disabled={enCours}
          title={
            suggestion.aUnCv
              ? "Envoie son CV au client : il passe en « CV envoyé »."
              : "Son CV manque : vous pourrez le joindre au moment de l'envoi."
          }
          onClick={() => presenter(suggestion.candidat.id, "SHOOTE")}
        >
          <Plus className="size-3.5" />
          Positionner
        </Bouton>
      </li>
    );
  }
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  // Lot « Débloquer en un clic » : l'envoi bloqué (un CV absent, un
  // positionnement archivé…) se complète ici, puis se refait d'un clic.
  const [blocage, setBlocage] = useState<{ candidatId: string; etape: "SHOOTE" | "RT"; manques: ManqueAffiche[] } | null>(
    null,
  );
  const [leves, setLeves] = useState<ReadonlySet<string>>(new Set());

  function presenter(candidatId: string, etape: "SHOOTE" | "RT") {
    setErreur(null);
    demarrer(async () => {
      const resultat = await positionnerCandidat(besoinId, candidatId, etape);
      if (!resultat.succes) {
        setErreur(resultat.message);
        setBlocage(resultat.manques?.length ? { candidatId, etape, manques: resultat.manques } : null);
        setLeves(new Set());
        return;
      }
      setBlocage(null);
      router.refresh();
    });
  }

  return (
    <>
      {/* L'ancre que vise « Positionner un candidat » de la bulle d'actions. */}
      <Carte id="positionner" className="scroll-mt-20">
        <EnTeteCarte
          titre="Candidats positionnés"
          sousTitre={
            positionnements.length > 0
              ? // Le total compte tous les CV partis, quelle que soit leur
                // issue : « 1 RT » resterait faux une fois le R+ obtenu.
                `${positionnements.length} CV envoyé${positionnements.length > 1 ? "s" : ""} au client`
              : "Aucun CV envoyé pour l'instant"
          }
        />

        {erreur ? (
          <p role="alert" className="border-b border-bordure px-5 py-2.5 text-xs text-danger">
            {erreur}
          </p>
        ) : null}

        {blocage ? (
          <div className="space-y-2 border-b border-bordure px-5 py-3">
            <ListeManques
              manques={blocage.manques}
              cleAction={`positionner:${besoinId}:${blocage.candidatId}:${blocage.etape}`}
              leves={leves}
              surLeve={(manque) => setLeves((avant) => new Set([...avant, cleDuManque(manque)]))}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setBlocage(null);
                  setErreur(null);
                }}
                className="text-xs text-texte-doux hover:text-texte"
              >
                Abandonner
              </button>
              {plusRienAilleurs(blocage.manques, leves) ? (
                <Bouton
                  type="button"
                  taille="sm"
                  variante="principal"
                  disabled={enCours}
                  onClick={() => presenter(blocage.candidatId, blocage.etape)}
                >
                  {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  {blocage.etape === "SHOOTE" ? "Envoyer le CV" : "Présenter en RT"}
                </Bouton>
              ) : null}
            </div>
          </div>
        ) : null}

        {positionnements.length > 0 ? (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {ETAPES_POSITIONNEMENT.map((etape) => {
              const dansEtape = positionnements.filter((p) => p.etape === etape.valeur);
              return (
                <section key={etape.valeur} className="flex min-w-0 flex-col gap-2">
                  <header className="flex items-center justify-between px-1">
                    <Badge ton={etape.ton} petit title={etape.aide}>
                      {etape.libelle}
                    </Badge>
                    <span className="text-xs text-texte-faible tabular-nums">{dansEtape.length}</span>
                  </header>
                  {dansEtape.map((positionnement) => (
                    <CartePositionnement
                      key={positionnement.id}
                      positionnement={positionnement}
                      lectureSeule={lectureSeule}
                      besoinId={besoinId}
                    />
                  ))}
                </section>
              );
            })}
          </div>
        ) : null}

        {lectureSeule ? null : (
          <RechercheCandidat besoinId={besoinId} onChoisir={presenter} enCours={enCours} />
        )}
      </Carte>

      {lectureSeule || totalCorrespondances === null ? null : (
        <Carte id="profils" className="scroll-mt-20" data-profils-total={totalCorrespondances}>
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                <Sparkles className="size-4 text-marque-texte" />
                {totalCorrespondances === 0
                  ? "Aucun profil ne correspond"
                  : `${totalCorrespondances} profil${totalCorrespondances > 1 ? "s correspondent" : " correspond"}`}
              </span>
            }
            sousTitre={
              totalCorrespondances === 0
                ? "Aucun candidat du vivier ni consultant en intercontrat ne cite une compétence de ce besoin."
                : ordreClaude
                  ? `Claude a lu les CV, sans nom ni coordonnées, des vingt premiers et les a reclassés pour ce besoin${coutClaude ? ` · coût de cet appel : ${coutClaude}` : ""}. Recharger la page rend l'ordre du calcul.`
                  : "L'intercontrat d'abord, puis par les compétences du besoin — fiche, CV et commentaires —, la disponibilité, la séniorité et le tarif."
            }
            action={
              claude && suggestions.length > 1 ? (
                <Bouton
                  type="button"
                  taille="sm"
                  variante="secondaire"
                  onClick={reclasser}
                  disabled={reclassement || !claude.configure}
                  title={
                    claude.configure
                      ? "Claude ordonne ces profils pour ce besoin, sur leur fiche et un extrait de leur CV. Il ne reçoit ni nom, ni coordonnées, ni rémunération, ni commentaire."
                      : "Claude n'est pas configuré sur cette installation."
                  }
                  data-reclasser-claude
                >
                  {reclassement ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                  {reclassement ? "Claude reclasse…" : "Reclasser avec Claude"}
                </Bouton>
              ) : undefined
            }
          />
          {messageClaude ? (
            <p role="alert" className="border-b border-bordure px-5 py-2 text-xs text-danger">
              {messageClaude}
            </p>
          ) : null}
          {enIntercontrat.length > 0 ? (
            <section data-section-intercontrat aria-label="Consultants en intercontrat">
              <h3 className="border-b border-bordure bg-surface-basse px-5 py-2 text-xs font-semibold text-texte">
                En intercontrat · {enIntercontrat.length} — à proposer en premier
              </h3>
              <ul className="divide-y divide-bordure">{enIntercontrat.map(ligneProfil)}</ul>
            </section>
          ) : null}
          {autresProfils.length > 0 ? (
            <section aria-label="Autres profils">
              {enIntercontrat.length > 0 ? (
                <h3 className="border-y border-bordure bg-surface-basse px-5 py-2 text-xs font-semibold text-texte">
                  Autres profils · {autresProfils.length}
                </h3>
              ) : null}
              <ul className="divide-y divide-bordure">
                {(tousLesProfils ? autresProfils : autresProfils.slice(0, PROFILS_D_EMBLEE)).map(ligneProfil)}
              </ul>
            </section>
          ) : null}
          {!tousLesProfils && autresProfils.length > PROFILS_D_EMBLEE ? (
            <button
              type="button"
              onClick={() => setTousLesProfils(true)}
              className="block w-full border-t border-bordure px-5 py-3 text-left text-sm font-semibold text-marque-texte hover:text-marque-texte-fort"
            >
              {totalCorrespondances > suggestions.length
                ? `Voir les ${suggestions.length} premiers sur ${totalCorrespondances}`
                : `Voir les ${totalCorrespondances}`}
            </button>
          ) : null}
          {tousLesProfils && totalCorrespondances > suggestions.length ? (
            <p className="border-t border-bordure px-5 py-3 text-xs text-texte-doux">
              Les {suggestions.length} premiers sur {totalCorrespondances} : précisez les compétences du besoin pour
              resserrer.
            </p>
          ) : null}
        </Carte>
      )}

      {lectureSeule || totalCorrespondances !== null || suggestions.length === 0 ? null : (
        <Carte>
          <EnTeteCarte
            titre={
              <span className="flex items-center gap-2">
                <Sparkles className="size-4 text-marque-texte" />
                Candidats suggérés
              </span>
            }
            sousTitre="Rapprochés par les compétences du besoin, puis la disponibilité, la séniorité et le tarif."
          />
          <ul className="divide-y divide-bordure">
            {suggestions.map((suggestion) => (
              <li key={suggestion.candidat.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/candidats/${suggestion.candidat.id}`}
                    className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                  >
                    {nomComplet(suggestion.candidat.prenom, suggestion.candidat.nom)}
                  </Link>
                  {suggestion.candidat.titre ? (
                    <span className="text-xs text-texte-doux"> · {suggestion.candidat.titre}</span>
                  ) : null}
                  <p className="mt-0.5 text-xs text-texte-doux">{suggestion.raisons.join(" · ")}</p>
                </div>
                <BoutonsPositionner
                  desactive={enCours}
                  titre={suggestion.aUnCv ? undefined : "Son CV manque : vous pourrez le joindre au moment de l'envoi."}
                  onChoisir={(etape) => presenter(suggestion.candidat.id, etape)}
                />
              </li>
            ))}
          </ul>
        </Carte>
      )}
    </>
  );
}

// -----------------------------------------------------------------------------

type Saisie = "R_PLUS" | "REFUSE" | null;

function CartePositionnement({
  positionnement,
  lectureSeule,
  besoinId,
}: {
  positionnement: PositionnementAffiche;
  lectureSeule: boolean;
  besoinId: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [saisie, setSaisie] = useState<Saisie>(null);
  const [tjm, setTjm] = useState(positionnement.tjmVendu ? String(positionnement.tjmVendu) : "");
  const [demarrage, setDemarrage] = useState("");
  // Lot S3 : vides, le TJM et la date se reprennent du besoin et du candidat.
  const defautsDuRPlus = useFonctionActive("RAPPELS_PLUTOT_QUE_BLOCAGES");
  const [motif, setMotif] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);
  /** L'étape tentée, pour la refaire d'un clic au retour d'un « aller à ». */
  const [etapeVisee, setEtapeVisee] = useState<string>("");

  // LE BROUILLON (lot « Débloquer en un clic ») : quitter un R+ demande
  // d'annuler la mission sur sa fiche ; au retour, la saisie est là et
  // l'action se refait d'un clic. Du texte seulement, effacé à l'issue.
  const cleAction = `positionnement:${positionnement.id}`;
  const { brouillon } = useReprise(cleAction);
  const [brouillonApplique, setBrouillonApplique] = useState(false);
  if (brouillon && !brouillonApplique) {
    setBrouillonApplique(true);
    setEtapeVisee(brouillon.etapeVisee ?? "");
    setSaisie(brouillon.saisie === "R_PLUS" || brouillon.saisie === "REFUSE" ? brouillon.saisie : null);
    setTjm(brouillon.tjm ?? "");
    setDemarrage(brouillon.demarrage ?? "");
    setMotif(brouillon.motif ?? "");
    setCommentaire(brouillon.commentaire ?? "");
  }
  const effacerLeBrouillon = useBrouillon(
    cleAction,
    { etapeVisee, saisie: saisie ?? "", tjm, demarrage, motif, commentaire },
    manques.length > 0,
  );
  const carte = useDefilerALaReprise<HTMLElement>(brouillonApplique);

  function enregistrer(etape: string, details: Parameters<typeof changerEtapePositionnement>[2] = {}) {
    setErreur(null);
    setEtapeVisee(etape);
    demarrer(async () => {
      const resultat = await changerEtapePositionnement(positionnement.id, etape, details);
      if (!resultat.succes) {
        setErreur(resultat.message);
        setManques(resultat.manques ?? []);
        return;
      }
      effacerLeBrouillon();
      setManques([]);
      setEtapeVisee("");
      setSaisie(null);
      // Lot G : l'animation du R+, à l'auteur seulement (rien si aucune n'est réglée).
      if (etape === "R_PLUS") {
        celebrer({ evenement: "R_PLUS", titre: "R+ !", detail: nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom) });
      }
      router.refresh();
    });
  }

  function abandonner() {
    effacerLeBrouillon();
    setManques([]);
    setEtapeVisee("");
    setErreur(null);
    setSaisie(null);
  }

  const motifAffiche = positionnement.motifRefus
    ? lireReferentiel(MOTIFS_REFUS, positionnement.motifRefus).libelle
    : null;

  return (
    <article ref={carte} className="rounded-lg border border-bordure bg-surface-haute p-2.5">
      <Link
        href={`/candidats/${positionnement.candidat.id}`}
        className="block truncate text-sm font-medium text-texte transition-colors hover:text-marque-texte"
      >
        {nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom)}
      </Link>
      {positionnement.candidat.titre ? (
        <p className="truncate text-xs text-texte-doux">{positionnement.candidat.titre}</p>
      ) : null}
      {/* Lot E : le dossier de compétences, orienté vers ce besoin. Toujours
          visible ; fermé, la page dit comment l'ouvrir. */}
      <Link
        href={`/candidats/${positionnement.candidat.id}/dossier-competences?besoin=${encodeURIComponent(besoinId)}`}
        className="text-xs text-marque-texte hover:underline"
        data-dossier-competences
      >
        Dossier de compétences
      </Link>
      {positionnement.etape === "R_PLUS" ? (
        <p className="text-xs text-succes tabular-nums">
          {positionnement.tjmVendu ? `${formaterNombre(positionnement.tjmVendu)} € / jour` : null}
          {positionnement.demarragePrevuLe ? ` · démarrage le ${formaterDate(positionnement.demarragePrevuLe)}` : null}
        </p>
      ) : null}
      {motifAffiche ? <p className="mt-1 text-xs text-danger">{motifAffiche}</p> : null}

      {lectureSeule ? null : (
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {positionnement.etape === "SHOOTE" ? (
            <>
              <button type="button" disabled={enCours} onClick={() => enregistrer("RT")} className="rounded border border-marque-texte/30 px-1.5 py-0.5 text-marque-texte hover:bg-marque/10">
                Passer en RT
              </button>
              <button type="button" onClick={() => setSaisie("REFUSE")} className="rounded border border-danger/30 px-1.5 py-0.5 text-danger hover:bg-danger-doux">
                Refus
              </button>
            </>
          ) : positionnement.etape === "RT" ? (
            <>
              <button type="button" onClick={() => setSaisie("R_PLUS")} className="rounded border border-succes/30 px-1.5 py-0.5 text-succes hover:bg-succes-doux">
                R+
              </button>
              <button type="button" onClick={() => setSaisie("REFUSE")} className="rounded border border-danger/30 px-1.5 py-0.5 text-danger hover:bg-danger-doux">
                Refus
              </button>
            </>
          ) : (
            <button type="button" disabled={enCours} onClick={() => enregistrer("RT")} className="rounded border border-bordure px-1.5 py-0.5 text-texte-doux hover:text-texte">
              Revenir au RT
            </button>
          )}
          {enCours ? <Loader2 className="size-3.5 animate-spin text-marque-texte" /> : null}
        </div>
      )}

      {saisie === "R_PLUS" ? (
        <div className="mt-2 space-y-1.5 rounded-md border border-succes/25 bg-succes/[0.05] p-2">
          <Champ aria-label="TJM vendu" type="number" min={0} value={tjm} onChange={(e) => setTjm(e.target.value)} placeholder={defautsDuRPlus ? "TJM vendu (€) — vide : tarif du besoin" : "TJM vendu (€)"} className="h-7 text-xs" />
          <Champ aria-label="Démarrage prévu" type="date" value={demarrage} onChange={(e) => setDemarrage(e.target.value)} className="h-7 text-xs" />
          {defautsDuRPlus ? (
            <p className="text-xs text-texte-faible">Date vide : la disponibilité du candidat (aujourd&apos;hui s&apos;il est libre).</p>
          ) : null}
          {/* Lot « Moulinette TJM » : la marge du TJM tapé, avant de valider.
              Se tait d'elle-même si la fonction est éteinte. */}
          <ApercuMoulinette candidatId={positionnement.candidat.id} prixVente={tjm} compact />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={abandonner} className="text-xs text-texte-doux hover:text-texte">Annuler</button>
            <Bouton
              type="button"
              taille="sm"
              disabled={enCours}
              onClick={() => enregistrer("R_PLUS", { tjmVendu: tjm, demarragePrevuLe: demarrage })}
              className="h-7 px-2 text-xs"
            >
              Valider le R+
            </Bouton>
          </div>
        </div>
      ) : null}

      {saisie === "REFUSE" ? (
        <div className="mt-2 space-y-1.5 rounded-md border border-danger/25 bg-danger/[0.05] p-2">
          <ListeChoix
            aria-label="Motif du refus"
            options={MOTIFS_REFUS}
            valeur={motif}
            surChangement={setMotif}
            placeholder="Motif du refus…"
          />
          <Champ aria-label="Commentaire" value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Précision (facultatif)" className="h-7 text-xs" />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={abandonner} className="text-xs text-texte-doux hover:text-texte">Annuler</button>
            <Bouton
              type="button"
              taille="sm"
              disabled={!motif || enCours}
              onClick={() => enregistrer("REFUSE", { motifRefus: motif, commentaireRefus: commentaire || undefined })}
              className="h-7 px-2 text-xs"
            >
              Enregistrer le refus
            </Bouton>
          </div>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="mt-1.5 text-xs text-danger">
          {erreur}
        </p>
      ) : null}

      <ListeManques
        className="mt-2"
        manques={manques}
        cleAction={cleAction}
        surLeve={() => router.refresh()}
        // Le TJM et la date du R+ se saisissent juste au-dessus.
        champAction={() => null}
      />

      {/* De retour d'un « aller à » sans saisie à rouvrir (« Revenir au RT ») :
          l'action interrompue se refait d'un clic. */}
      {brouillonApplique && etapeVisee === "RT" && saisie === null && manques.length === 0 ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-marque-texte/30 p-2 text-xs">
          <span className="text-texte">Reprendre : revenir au RT</span>
          <span className="flex gap-2">
            <button type="button" onClick={abandonner} className="text-texte-doux hover:text-texte">
              Abandonner
            </button>
            <Bouton type="button" taille="sm" disabled={enCours} onClick={() => enregistrer("RT")} className="h-7 px-2 text-xs">
              Revenir au RT
            </Bouton>
          </span>
        </div>
      ) : null}
    </article>
  );
}

// -----------------------------------------------------------------------------

/**
 * Les deux façons de positionner un candidat (lot 10a) : envoyer son CV —
 * le besoin passe « shooté » — ou le présenter directement en RT.
 */
function BoutonsPositionner({
  desactive,
  titre,
  onChoisir,
}: {
  desactive: boolean;
  titre?: string;
  onChoisir: (etape: "SHOOTE" | "RT") => void;
}) {
  return (
    <span className="flex shrink-0 gap-1.5">
      <Bouton type="button" taille="sm" variante="secondaire" disabled={desactive} title={titre} onClick={() => onChoisir("SHOOTE")}>
        Envoyer le CV
      </Bouton>
      <Bouton type="button" taille="sm" variante="principal" disabled={desactive} title={titre} onClick={() => onChoisir("RT")}>
        <Plus className="size-3.5" />
        RT
      </Bouton>
    </span>
  );
}

function RechercheCandidat({
  besoinId,
  onChoisir,
  enCours,
}: {
  besoinId: string;
  onChoisir: (candidatId: string, etape: "SHOOTE" | "RT") => void;
  enCours: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState<CandidatTrouve[]>([]);

  // Recherche différée : on interroge le serveur quand la frappe marque une
  // pause, pas à chaque lettre.
  useEffect(() => {
    if (!ouvert) return;
    const minuterie = setTimeout(async () => {
      setResultats(await rechercherCandidatsPositionnables(besoinId, recherche));
    }, 300);
    return () => clearTimeout(minuterie);
  }, [besoinId, recherche, ouvert]);

  if (!ouvert) {
    return (
      <div className="border-t border-bordure px-5 py-3">
        <button
          type="button"
          onClick={() => setOuvert(true)}
          className="flex items-center gap-1.5 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
        >
          <Plus className="size-3.5" />
          Positionner un candidat (CV ou RT)
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-bordure px-5 py-3">
      <div className="flex items-center gap-2">
        <Search className="size-4 shrink-0 text-texte-doux" />
        <Champ
          autoFocus
          value={recherche}
          onChange={(evenement) => setRecherche(evenement.target.value)}
          placeholder="Nom, poste ou compétence…"
          aria-label="Rechercher un candidat à positionner"
          className="h-8 text-sm"
        />
        <button
          type="button"
          aria-label="Fermer la recherche"
          onClick={() => {
            setOuvert(false);
            setRecherche("");
            setResultats([]);
          }}
          className="text-texte-doux hover:text-texte"
        >
          <X className="size-4" />
        </button>
      </div>

      {recherche.trim().length >= 2 ? (
        resultats.length === 0 ? (
          <p className="mt-2 text-xs text-texte-faible">
            Aucun candidat présentable ne correspond.{" "}
            <Link href="/candidats/nouveau" className="text-marque-texte hover:text-marque-texte-fort">
              Le créer
            </Link>
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-bordure rounded-lg border border-bordure">
            {resultats.map((candidat) => (
              <li key={candidat.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate text-sm">
                  {candidat.libelle}
                  {candidat.detail ? <span className="text-xs text-texte-doux"> · {candidat.detail}</span> : null}
                </span>
                <BoutonsPositionner desactive={enCours} onChoisir={(etape) => onChoisir(candidat.id, etape)} />
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
