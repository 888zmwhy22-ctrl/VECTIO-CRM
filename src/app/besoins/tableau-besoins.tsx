"use client";

/**
 * =============================================================================
 *  RT & besoins — les colonnes, le glisser-déposer et les fenêtres de passage
 * =============================================================================
 *  Une carte ne CHANGE PAS de colonne : elle y est portée par ce qui s'est
 *  passé (règle du lot 10a, le statut d'un besoin se calcule). Lâcher une
 *  carte sur une colonne ouvre donc la fenêtre du GESTE qui la fait avancer —
 *  quel candidat envoyer, présenter ou retenir, quelle mission démarrer,
 *  pourquoi le besoin est perdu — puis appelle l'action serveur qui existait
 *  déjà. Le service refuse ce qui manque et dit quoi ; la fenêtre reste alors
 *  ouverte avec son message. Annuler remet la carte à sa place.
 *
 *  LE CLAVIER ET LE TACTILE ont le même chemin : → avance d'une colonne, ×
 *  envoie vers « Perdu / abandonné ». Le glisser natif du navigateur ne
 *  fonctionne pas au doigt ; les deux boutons, si.
 *
 *  LA FENÊTRE N'EST PAS UN `<dialog>` MODAL : `showModal()` rend inerte tout
 *  ce qui est hors de lui, y compris le portail où `Flottant` ouvre les listes
 *  à choix (règle 28) — le motif de perte ne se choisirait plus. C'est une
 *  couche fixe, sous le portail (z-90 contre z-100), qui garde le focus en
 *  s'ouvrant et se ferme à Échap.
 * =============================================================================
 */

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type DragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, RotateCcw, X } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { MOTIFS_ABANDON_BESOIN, MOTIFS_PERTE_BESOIN } from "@/lib/referentiels";
import { cn, formaterNombre } from "@/lib/utils";
import { changerStatutBesoin } from "@/app/besoins/actions";
import {
  changerEtapePositionnement,
  positionnerCandidat,
  rechercherCandidatsPositionnables,
  type CandidatTrouve,
} from "@/app/positionnements/actions";
import { demarrer, deposerPieceDeMission } from "@/app/missions/actions";
import type { CarteBesoin, ColonneBesoins, ColonneDuTableau } from "@/lib/services/tableau-besoins";

/**
 * Les passages que l'écran PROPOSE, depuis chaque colonne. Chacun correspond
 * à UNE écriture d'un service existant ; un saut que deux écritures seulement
 * feraient (Ouvert → R+) n'est pas proposé — on enverrait un CV et on
 * retiendrait le candidat d'un même geste, sans RT ni retour client. Revenir
 * en arrière non plus : on corrige depuis la fiche du besoin.
 *
 * Ce n'est pas une règle de passage : les règles vivent dans les services, et
 * c'est eux qui refusent. C'est un aiguillage.
 */
const PASSAGES: Record<ColonneBesoins, readonly ColonneBesoins[]> = {
  OUVERT: ["SHOOTE", "RT", "CLOS"],
  SHOOTE: ["RT", "R_PLUS", "CLOS"],
  RT: ["R_PLUS", "CLOS"],
  R_PLUS: ["D_PLUS", "CLOS"],
  D_PLUS: [],
  CLOS: [],
};

const SUIVANTE: Partial<Record<ColonneBesoins, ColonneBesoins>> = {
  OUVERT: "SHOOTE",
  SHOOTE: "RT",
  RT: "R_PLUS",
  R_PLUS: "D_PLUS",
};

/** Les tons de colonne, en jetons de la charte (règle 1). */
const TONS: Record<ColonneBesoins, string> = {
  OUVERT: "bg-marque-doux text-marque-texte-fort",
  SHOOTE: "bg-marque-doux text-marque-texte-fort",
  RT: "bg-accent-vif-doux text-accent-vif",
  R_PLUS: "bg-attention-doux text-attention",
  D_PLUS: "bg-succes-doux text-succes",
  CLOS: "bg-danger-doux text-danger",
};

function euros(montant: number): string {
  return montant >= 1000
    ? `${formaterNombre(Math.round(montant / 100) / 10).replace(".", ",")} k€`
    : `${formaterNombre(montant)} €`;
}

/** « AAAA-MM-JJ » pour un champ date, à partir d'une date locale. */
function versChampDate(date: Date | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Passage = { carte: CarteBesoin; cible: ColonneBesoins };

export function TableauBesoins({ colonnes }: { colonnes: ColonneDuTableau[] }) {
  const router = useRouter();
  const [glissee, setGlissee] = useState<string | null>(null);
  const [survol, setSurvol] = useState<ColonneBesoins | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrerTransition] = useTransition();

  const toutes = colonnes.flatMap((colonne) => colonne.cartes);

  function proposer(carte: CarteBesoin, cible: ColonneBesoins) {
    setMessage(null);
    if (carte.colonne === cible) return;
    if (carte.archive) {
      setMessage(`${carte.reference} est archivé : restaurez-le depuis sa fiche avant de le faire avancer.`);
      return;
    }
    if (!PASSAGES[carte.colonne].includes(cible)) {
      setMessage(
        carte.colonne === "D_PLUS"
          ? `${carte.reference} a démarré : l'affaire est faite. Une fin de mission se gère depuis la mission.`
          : carte.colonne === "CLOS"
            ? `${carte.reference} est clos : rouvrez-le d'abord, il reprendra l'étape que ses candidats lui donnent.`
            : COLONNES_ORDRE.indexOf(cible) < COLONNES_ORDRE.indexOf(carte.colonne)
              ? `Un besoin ne recule pas d'une colonne : corrigez le positionnement depuis la fiche de ${carte.reference}.`
              : `De « ${libelleColonne(colonnes, carte.colonne)} » à « ${libelleColonne(colonnes, cible)} », il y a une étape entre les deux : faites-la d'abord.`,
      );
      return;
    }
    setPassage({ carte, cible });
  }

  function rouvrir(carte: CarteBesoin) {
    setMessage(null);
    demarrerTransition(async () => {
      const resultat = await changerStatutBesoin(carte.id, "OUVERT");
      if (!resultat.succes) setMessage(resultat.message);
      else router.refresh();
    });
  }

  function surDepot(evenement: DragEvent, cible: ColonneBesoins) {
    evenement.preventDefault();
    setSurvol(null);
    const id = evenement.dataTransfer.getData("text/plain") || glissee;
    setGlissee(null);
    const carte = toutes.find((c) => c.id === id);
    if (carte) proposer(carte, cible);
  }

  return (
    <>
      {message ? (
        <div role="alert" className="mb-4 flex items-start gap-3 rounded-lg border border-attention/40 bg-attention-doux px-4 py-3 text-sm text-texte">
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label="Fermer le message" className="text-texte-doux hover:text-texte">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      {/* Le tableau défile DANS son cadre : la page, elle, ne défile jamais en largeur. */}
      <div className="overflow-x-auto pb-4">
        <div className="grid min-w-[1320px] grid-cols-6 items-start gap-3">
          {colonnes.map((colonne) => {
            // Pendant un passage, la carte se montre déjà dans sa colonne
            // d'arrivée ; Annuler la rend à la sienne.
            const cartes = [
              ...colonne.cartes.filter((carte) => passage?.carte.id !== carte.id),
              ...(passage && passage.cible === colonne.colonne ? [passage.carte] : []),
            ];
            return (
              <section
                key={colonne.colonne}
                aria-label={colonne.libelle}
                onDragOver={(evenement) => {
                  evenement.preventDefault();
                  setSurvol(colonne.colonne);
                }}
                onDragLeave={() => setSurvol((actuel) => (actuel === colonne.colonne ? null : actuel))}
                onDrop={(evenement) => surDepot(evenement, colonne.colonne)}
                className={cn(
                  "flex min-h-[60vh] flex-col gap-2.5 rounded-xl border p-3 transition-colors",
                  glissee ? "bg-surface-haute/40" : "bg-surface-basse",
                  survol === colonne.colonne ? "border-marque" : glissee ? "border-bordure-forte" : "border-bordure",
                )}
              >
                <header className="flex flex-col gap-1 border-b border-bordure px-1 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", TONS[colonne.colonne])}>
                      {colonne.libelle}
                    </span>
                    <span className="ml-auto text-sm font-bold text-texte-doux">{colonne.cartes.length}</span>
                  </div>
                  <span className="text-xl font-extrabold tabular-nums text-texte">
                    {euros(colonne.mensuel)} <span className="text-xs font-medium text-texte-doux">/ mois</span>
                  </span>
                  <span className="text-xs text-texte-doux">
                    pondéré {euros(colonne.pondere)} ({colonne.probabilite} %)
                    {colonne.sansTarif > 0 ? ` · ${colonne.sansTarif} sans TJM` : ""}
                  </span>
                </header>

                {cartes.map((carte) => (
                  <CarteDeBesoin
                    key={carte.id}
                    carte={carte}
                    enAttente={passage?.carte.id === carte.id}
                    surGlisser={(evenement) => {
                      evenement.dataTransfer.setData("text/plain", carte.id);
                      evenement.dataTransfer.effectAllowed = "move";
                      setGlissee(carte.id);
                    }}
                    surFinGlisser={() => {
                      setGlissee(null);
                      setSurvol(null);
                    }}
                    surSuivante={() => {
                      const suivante = SUIVANTE[carte.colonne];
                      if (suivante) proposer(carte, suivante);
                    }}
                    surPerdre={() => proposer(carte, "CLOS")}
                    surRouvrir={() => rouvrir(carte)}
                    rouvertureEnCours={enCours}
                  />
                ))}

                {cartes.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-bordure px-3 py-6 text-center text-sm text-texte-faible">
                    {PASSAGES_VERS(colonne.colonne) ? "Dépose un besoin ici" : "Aucun besoin"}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>

      {passage ? (
        <FenetrePassage
          passage={passage}
          surAnnuler={() => setPassage(null)}
          surReussite={() => {
            setPassage(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

const COLONNES_ORDRE: readonly ColonneBesoins[] = ["OUVERT", "SHOOTE", "RT", "R_PLUS", "D_PLUS", "CLOS"];

/** Une colonne reçoit-elle des cartes ? Toutes sauf « Besoin ouvert ». */
function PASSAGES_VERS(colonne: ColonneBesoins): boolean {
  return Object.values(PASSAGES).some((cibles) => cibles.includes(colonne));
}

function libelleColonne(colonnes: ColonneDuTableau[], colonne: ColonneBesoins): string {
  return colonnes.find((c) => c.colonne === colonne)?.libelle ?? colonne;
}

// -----------------------------------------------------------------------------
//  Une carte
// -----------------------------------------------------------------------------

function CarteDeBesoin({
  carte,
  enAttente,
  surGlisser,
  surFinGlisser,
  surSuivante,
  surPerdre,
  surRouvrir,
  rouvertureEnCours,
}: {
  carte: CarteBesoin;
  enAttente: boolean;
  surGlisser: (evenement: DragEvent) => void;
  surFinGlisser: () => void;
  surSuivante: () => void;
  surPerdre: () => void;
  surRouvrir: () => void;
  rouvertureEnCours: boolean;
}) {
  const mobile = !carte.archive && PASSAGES[carte.colonne].length > 0;
  return (
    <article
      draggable={mobile}
      onDragStart={surGlisser}
      onDragEnd={surFinGlisser}
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border border-bordure bg-surface p-3",
        mobile && "cursor-grab active:cursor-grabbing",
        enAttente && "border-marque opacity-80",
        carte.archive && "opacity-70",
      )}
    >
      <div className="flex items-center gap-2">
        <Link href={`/besoins/${carte.id}`} className="text-xs text-texte-faible hover:text-marque-texte">
          {carte.reference}
        </Link>
        {carte.archive ? <span className="text-xs text-texte-faible">· archivé</span> : null}
        {carte.tarif !== null ? (
          <span
            className="ml-auto rounded-md bg-attention-doux px-2 py-0.5 text-xs font-bold tabular-nums text-attention"
            title={carte.tarifVendu ? "TJM vendu" : "TJM visé (haut de fourchette)"}
          >
            {formaterNombre(carte.tarif)} €/j
          </span>
        ) : null}
      </div>
      <Link href={`/besoins/${carte.id}`} className="font-bold leading-snug text-texte hover:text-marque-texte-fort">
        {carte.titre}
      </Link>
      <Link href={`/comptes/${carte.compte.id}`} className="text-xs text-texte-doux hover:text-texte">
        {carte.compte.nom}
      </Link>
      <span className="text-xs text-texte">{carte.etat}</span>
      {carte.positionnePar.length > 0 ? (
        <span className="text-xs text-texte-doux">Positionné par {carte.positionnePar.join(", ")}</span>
      ) : null}
      {carte.alertes.map((alerte) => (
        <span
          key={alerte.code}
          className="self-start rounded-md bg-danger-doux px-2 py-0.5 text-xs font-bold text-danger"
        >
          {alerte.libelle}
        </span>
      ))}
      {carte.repere ?? carte.relance ? (
        <span className="text-xs text-texte-doux">{carte.repere ?? carte.relance}</span>
      ) : null}
      {/* Le pied : le BM, puis les gestes. La relance a sa ligne au-dessus —
          sur la même, le nom du BM se réduisait à son initiale. */}
      <div className="mt-1 flex items-center gap-2 border-t border-bordure pt-2">
        <span className="min-w-0 flex-1 truncate text-xs text-texte-doux" title={carte.bm?.nom}>
          {carte.bm?.nom ?? "Sans BM"}
        </span>
        {mobile ? (
          <>
            <button
              type="button"
              onClick={surPerdre}
              aria-label={`Marquer ${carte.reference} perdu ou abandonné`}
              title="Perdu ou abandonné"
              className="flex size-7 shrink-0 items-center justify-center rounded-md border border-danger/40 bg-surface-haute text-danger hover:bg-danger-doux"
            >
              <X className="size-4" />
            </button>
            <button
              type="button"
              onClick={surSuivante}
              aria-label={`Faire passer ${carte.reference} à l'étape suivante`}
              title="Étape suivante"
              className="flex size-7 shrink-0 items-center justify-center rounded-md border border-bordure bg-surface-haute text-texte hover:border-marque"
            >
              <ArrowRight className="size-4" />
            </button>
          </>
        ) : carte.colonne === "CLOS" && !carte.archive ? (
          <button
            type="button"
            onClick={surRouvrir}
            disabled={rouvertureEnCours}
            title="Rouvrir : il reprend l'étape que ses candidats lui donnent"
            className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-bordure bg-surface-haute px-2 text-xs text-texte hover:border-marque"
          >
            <RotateCcw className="size-3.5" /> Rouvrir
          </button>
        ) : null}
      </div>
    </article>
  );
}

// -----------------------------------------------------------------------------
//  La fenêtre de passage
// -----------------------------------------------------------------------------

const TITRES: Record<ColonneBesoins, string> = {
  OUVERT: "",
  SHOOTE: "ENVOI DE CV",
  RT: "PASSAGE EN RT",
  R_PLUS: "PASSAGE EN R+",
  D_PLUS: "PASSAGE EN D+",
  CLOS: "PERDU OU ABANDONNÉ",
};

function FenetrePassage({
  passage,
  surAnnuler,
  surReussite,
}: {
  passage: Passage;
  surAnnuler: () => void;
  surReussite: () => void;
}) {
  const { carte, cible } = passage;
  const fenetre = useRef<HTMLDivElement>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  // Ce que chaque passage demande. Un seul état par champ, lu selon la cible.
  const candidatsEnvoyes = carte.positionnements.filter((p) => p.etape === "SHOOTE");
  const retenables = carte.positionnements.filter((p) => p.etape === "SHOOTE" || p.etape === "RT");
  const [positionnementId, setPositionnementId] = useState<string>(() =>
    cible === "RT" ? (candidatsEnvoyes[0]?.id ?? "") : cible === "R_PLUS" ? (retenables.find((p) => p.etape === "RT")?.id ?? retenables[0]?.id ?? "") : "",
  );
  const [candidat, setCandidat] = useState<CandidatTrouve | null>(null);
  const [tjmVendu, setTjmVendu] = useState(carte.tarif ? String(carte.tarif) : "");
  const [demarragePrevu, setDemarragePrevu] = useState("");
  const [missionId, setMissionId] = useState(carte.missionsADemarrer[0]?.id ?? "");
  const [demarrageReel, setDemarrageReel] = useState(() => versChampDate(new Date()));
  const [ordreDeMission, setOrdreDeMission] = useState<File | null>(null);
  // Déposé lors d'un essai précédent, même si le D+ a ensuite été refusé :
  // le fichier est bien sur la mission, on ne le redemande pas.
  const [ordreDepose, setOrdreDepose] = useState(false);
  const [cloture, setCloture] = useState<"PERDU" | "ANNULE">("PERDU");
  const [motif, setMotif] = useState("");
  const [commentaire, setCommentaire] = useState("");

  const mission = carte.missionsADemarrer.find((m) => m.id === missionId) ?? null;

  useEffect(() => {
    fenetre.current?.querySelector<HTMLElement>("input, button:not([data-fermer])")?.focus();
    function surTouche(evenement: KeyboardEvent) {
      // Une liste à choix ouverte se ferme d'abord : Échap est à elle.
      if (evenement.key !== "Escape" || document.querySelector("[data-flottant]")) return;
      surAnnuler();
    }
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [surAnnuler]);

  function valider() {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await executer();
      if (resultat && !resultat.succes) setErreur(resultat.message);
      else if (resultat) surReussite();
    });
  }

  /** Une écriture, par l'action qui existait déjà. Rien n'est décidé ici. */
  async function executer() {
    switch (cible) {
      case "SHOOTE":
        if (!candidat) return { succes: false as const, message: "Choisissez le candidat dont le CV part chez le client." };
        return positionnerCandidat(carte.id, candidat.id, "SHOOTE");
      case "RT":
        if (positionnementId) return changerEtapePositionnement(positionnementId, "RT");
        if (!candidat) return { succes: false as const, message: "Choisissez le candidat présenté au client." };
        return positionnerCandidat(carte.id, candidat.id, "RT");
      case "R_PLUS":
        if (!positionnementId) return { succes: false as const, message: "Choisissez le candidat retenu par le client." };
        return changerEtapePositionnement(positionnementId, "R_PLUS", {
          tjmVendu,
          demarragePrevuLe: demarragePrevu,
        });
      case "D_PLUS": {
        if (!mission) return { succes: false as const, message: "Aucune mission « à démarrer » n'est née de ce R+." };
        if (ordreDeMission) {
          const donnees = new FormData();
          donnees.set("fichier", ordreDeMission);
          donnees.set("type", "ORDRE_MISSION");
          const depot = await deposerPieceDeMission(mission.id, mission.candidatId, null, donnees);
          if (!depot.succes) return depot;
          setOrdreDeMission(null);
          setOrdreDepose(true);
        }
        const donnees = new FormData();
        donnees.set("demarrageReelLe", demarrageReel);
        return demarrer(mission.id, donnees);
      }
      case "CLOS":
        return changerStatutBesoin(carte.id, cloture, {
          motifCloture: motif || undefined,
          commentaireCloture: commentaire || undefined,
        });
      default:
        return null;
    }
  }

  let texte: string;
  let corps: ReactNode;
  switch (cible) {
    case "SHOOTE":
      texte = "Le CV d'un candidat part chez le client. Il faut que sa fiche porte un CV.";
      corps = <RechercheCandidat besoinId={carte.id} choisi={candidat} surChoix={setCandidat} />;
      break;
    case "RT":
      texte = "Un candidat est présenté au client sur ce besoin.";
      corps = (
        <>
          {candidatsEnvoyes.length > 0 ? (
            <ChoixPositionnement
              legende="Candidat dont le CV est déjà parti"
              options={candidatsEnvoyes.map((p) => ({ valeur: p.id, libelle: p.candidat, detail: p.positionnePar ? `envoyé par ${p.positionnePar}` : null }))}
              valeur={positionnementId}
              surChoix={(valeur) => {
                setPositionnementId(valeur);
                setCandidat(null);
              }}
              autre="Un autre candidat"
            />
          ) : null}
          {!positionnementId ? (
            <RechercheCandidat besoinId={carte.id} choisi={candidat} surChoix={setCandidat} />
          ) : null}
        </>
      );
      break;
    case "R_PLUS":
      texte = "Le client retient le consultant. La mission naîtra « À démarrer » : le TJM vendu et la date prévue sont obligatoires.";
      corps = (
        <>
          <ChoixPositionnement
            legende="Candidat retenu"
            options={retenables.map((p) => ({ valeur: p.id, libelle: p.candidat, detail: p.etape === "RT" ? "en RT" : "CV envoyé" }))}
            valeur={positionnementId}
            surChoix={setPositionnementId}
          />
          <ChampEtiquete libelle="TJM vendu (€/j)">
            <Champ inputMode="numeric" value={tjmVendu} onChange={(e) => setTjmVendu(e.target.value)} />
          </ChampEtiquete>
          <ChampEtiquete libelle="Date de démarrage prévue">
            <Champ type="date" value={demarragePrevu} onChange={(e) => setDemarragePrevu(e.target.value)} />
          </ChampEtiquete>
        </>
      );
      break;
    case "D_PLUS":
      texte = "Le consultant démarre. Le compte devient client s'il ne l'est pas, et l'ouverture est annoncée si c'est son premier D+.";
      corps = (
        <>
          {carte.missionsADemarrer.length > 1 ? (
            <ChoixPositionnement
              legende="Mission qui démarre"
              options={carte.missionsADemarrer.map((m) => ({ valeur: m.id, libelle: m.candidat, detail: null }))}
              valeur={missionId}
              surChoix={setMissionId}
            />
          ) : null}
          {mission ? (
            <ul className="space-y-1.5 rounded-lg border border-bordure bg-surface-basse p-3 text-sm">
              <Piece ok={mission.pieces.ordreDeMission || ordreDepose || ordreDeMission !== null}>
                Ordre de mission
                {!mission.pieces.ordreDeMission && !ordreDepose ? (
                  <input
                    type="file"
                    aria-label="Joindre l'ordre de mission"
                    onChange={(e) => setOrdreDeMission(e.target.files?.[0] ?? null)}
                    className="mt-1 block w-full text-xs text-texte-doux file:mr-2 file:rounded-md file:border file:border-bordure file:bg-surface-haute file:px-2 file:py-1 file:text-texte"
                  />
                ) : null}
              </Piece>
              <Piece ok={mission.pieces.rhPlusOuContrat}>
                {mission.pieces.estFreelance ? "Contrat freelance signé" : "Candidat en RH+"}
                {!mission.pieces.rhPlusOuContrat ? (
                  <Link href={`/candidats/${mission.candidatId}`} className="ml-1 text-marque-texte hover:text-marque-texte-fort">
                    — à compléter sur la fiche de {mission.candidat}
                  </Link>
                ) : null}
              </Piece>
            </ul>
          ) : (
            <p className="text-sm text-danger">Aucune mission « à démarrer » n&apos;est attachée à ce R+.</p>
          )}
          <ChampEtiquete libelle="Date de démarrage réelle">
            <Champ type="date" value={demarrageReel} onChange={(e) => setDemarrageReel(e.target.value)} />
          </ChampEtiquete>
        </>
      );
      break;
    default:
      texte = "Le besoin sort du pipeline. Le motif sert à analyser les échecs et reste dans l'historique.";
      corps = (
        <>
          <fieldset className="flex gap-2">
            <legend className="sr-only">Perdu ou abandonné</legend>
            {(["PERDU", "ANNULE"] as const).map((valeur) => (
              <button
                key={valeur}
                type="button"
                aria-pressed={cloture === valeur}
                onClick={() => {
                  setCloture(valeur);
                  setMotif("");
                }}
                className={cn(
                  "h-9 flex-1 rounded-lg border text-sm font-semibold",
                  cloture === valeur ? "border-danger bg-danger-doux text-texte" : "border-bordure text-texte-doux hover:text-texte",
                )}
              >
                {valeur === "PERDU" ? "Perdu" : "Abandonné"}
              </button>
            ))}
          </fieldset>
          <ChampEtiquete libelle="Motif">
            <ListeChoix
              aria-label="Motif"
              options={cloture === "PERDU" ? MOTIFS_PERTE_BESOIN : MOTIFS_ABANDON_BESOIN}
              valeur={motif}
              surChangement={setMotif}
              placeholder={cloture === "PERDU" ? "Pourquoi est-il perdu ?" : "Pourquoi est-il abandonné ?"}
            />
          </ChampEtiquete>
          <ChampEtiquete libelle="Précision (facultatif)">
            <Champ value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
          </ChampEtiquete>
        </>
      );
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-fond/70 p-4">
      <div
        ref={fenetre}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-passage"
        className="flex max-h-[90vh] w-[460px] max-w-full flex-col gap-3.5 overflow-y-auto rounded-2xl border border-bordure-forte bg-surface p-5 shadow-2xl"
      >
        <span className="text-xs font-bold tracking-wider text-marque-texte">{TITRES[cible]}</span>
        <h2 id="titre-passage" className="text-lg font-extrabold text-texte">
          {carte.titre} · {carte.compte.nom}
        </h2>
        <p className="text-sm text-texte-doux">{texte}</p>
        {corps}
        {erreur ? (
          <p role="alert" className="rounded-lg border border-danger/40 bg-danger-doux px-3 py-2 text-sm text-texte">
            {erreur}
          </p>
        ) : null}
        <div className="flex justify-end gap-2.5 pt-1">
          <Bouton type="button" data-fermer onClick={surAnnuler} disabled={enCours}>
            Annuler
          </Bouton>
          <Bouton type="button" variante="principal" onClick={valider} disabled={enCours}>
            {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
            Valider le passage
          </Bouton>
        </div>
      </div>
    </div>
  );
}

function ChampEtiquete({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
      {libelle}
      {children}
    </label>
  );
}

function Piece({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <Check className="mt-0.5 size-4 shrink-0 text-succes" aria-label="présent" />
      ) : (
        <X className="mt-0.5 size-4 shrink-0 text-danger" aria-label="manquant" />
      )}
      <span className="flex-1 text-texte">{children}</span>
    </li>
  );
}

/** Choisir parmi les candidats déjà positionnés, en boutons radio lisibles. */
function ChoixPositionnement({
  legende,
  options,
  valeur,
  surChoix,
  autre,
}: {
  legende: string;
  options: { valeur: string; libelle: string; detail: string | null }[];
  valeur: string;
  surChoix: (valeur: string) => void;
  /** Libellé d'un dernier choix « aucun de ceux-là », s'il existe. */
  autre?: string;
}) {
  const choix = autre ? [...options, { valeur: "", libelle: autre, detail: null }] : options;
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-xs font-semibold text-texte-doux">{legende}</legend>
      {choix.length === 0 ? <p className="text-sm text-danger">Aucun candidat à cette étape.</p> : null}
      {choix.map((option) => (
        <label
          key={option.valeur || "autre"}
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm",
            valeur === option.valeur ? "border-marque bg-marque/10 text-texte" : "border-bordure text-texte-doux hover:text-texte",
          )}
        >
          <input
            type="radio"
            name={legende}
            checked={valeur === option.valeur}
            onChange={() => surChoix(option.valeur)}
            className="accent-marque"
          />
          <span className="font-semibold">{option.libelle}</span>
          {option.detail ? <span className="ml-auto text-xs text-texte-faible">{option.detail}</span> : null}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Trouver un candidat à positionner, pendant la frappe — la même recherche
 * que la fiche du besoin : actifs, non opposés, pas déjà sur ce besoin.
 */
function RechercheCandidat({
  besoinId,
  choisi,
  surChoix,
}: {
  besoinId: string;
  choisi: CandidatTrouve | null;
  surChoix: (candidat: CandidatTrouve | null) => void;
}) {
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState<CandidatTrouve[]>([]);

  useEffect(() => {
    // Un anti-rebond : on attend une courte pause de frappe avant d'interroger.
    const attente = setTimeout(async () => {
      setResultats(await rechercherCandidatsPositionnables(besoinId, recherche));
    }, 300);
    return () => clearTimeout(attente);
  }, [besoinId, recherche]);

  if (choisi) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-marque bg-marque/10 px-3 py-2 text-sm">
        <span className="font-semibold text-texte">{choisi.libelle}</span>
        {choisi.detail ? <span className="text-xs text-texte-doux">{choisi.detail}</span> : null}
        <button type="button" onClick={() => surChoix(null)} className="ml-auto text-xs text-texte-doux hover:text-texte">
          Changer
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <ChampEtiquete libelle="Candidat">
        <Champ
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Nom, titre ou compétence (2 lettres au moins)"
        />
      </ChampEtiquete>
      {resultats.length > 0 ? (
        <ul className="max-h-48 overflow-y-auto rounded-lg border border-bordure">
          {resultats.map((resultat) => (
            <li key={resultat.id}>
              <button
                type="button"
                onClick={() => surChoix(resultat)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-haute"
              >
                <span className="font-semibold text-texte">{resultat.libelle}</span>
                {resultat.detail ? <span className="truncate text-xs text-texte-doux">{resultat.detail}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : recherche.trim().length >= 2 ? (
        <p className="text-xs text-texte-doux">Aucun candidat positionnable ne correspond.</p>
      ) : null}
    </div>
  );
}
