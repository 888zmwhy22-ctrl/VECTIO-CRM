"use client";

/**
 * =============================================================================
 *  La bulle d'actions (lot 10c)
 * =============================================================================
 *  EN BAS À DROITE, SUR CHAQUE ÉCRAN, ET LE SEUL BOUTON FLOTTANT DU CRM. Elle
 *  porte trois choses :
 *
 *    · les ACTIONS RAPIDES de la page — sur un compte, « Noter un appel »
 *      ouvre le mode appel sur CE compte, « Créer un besoin » arrive
 *      pré-rempli. Le compte est reconnu dans l'adresse, puis RELU par le
 *      service (`lireContexteBulle`) : une fiche qu'on ne voit pas ne prête
 *      pas son nom ;
 *    · la RECHERCHE UNIVERSELLE, au clavier par ⌘K (Ctrl+K), qui rappelle les
 *      listes de chaque objet avec leur périmètre ;
 *    · la place de l'ASSISTANT IA, annoncée et rien de plus : aucun appel ne
 *      part tant que rien n'est autorisé (règle 23).
 *
 *  DÉPLAÇABLE (décision de Louis du 14/12/2026) : elle se saisit et se
 *  glisse (souris et tactile), sa place est mémorisée par navigateur et
 *  ramenée dans l'écran à chaque reprise ou redimensionnement
 *  (`src/lib/position-bulle.ts`). Un clic sans glisser ouvre le menu comme
 *  avant ; un glissé n'ouvre rien. Double-clic, ou « Remettre la bulle à sa
 *  place » dans son menu, la ramène en bas à droite.
 *
 *  MONTÉE UNE FOIS DANS `layout.tsx`, comme l'annonce d'ouverture : elle ne
 *  remonte pas en changeant de page, et ne provoque aucun rendu de la page
 *  au-dessous — une saisie en cours ne se perd pas en l'ouvrant.
 * =============================================================================
 */

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Building2,
  Calculator,
  ClipboardCheck,
  CalendarPlus,
  Contact,
  GripVertical,
  LifeBuoy,
  Loader2,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ContexteBulle, ResultatRecherche } from "@/lib/services/recherche";
import { cn } from "@/lib/utils";
import { ADRESSE_DU_CHOIX, adresseDuChoix } from "@/lib/choix-type-besoin";
import { Flottant } from "@/components/ui/flottant";
import { challengeAMettreEnAvant, contexteDeLaPage, rechercher } from "@/app/recherche/actions";
import { ouvrirMoulinette } from "@/components/moulinette/fenetre-moulinette";
import {
  CLE_POSITION_BULLE,
  estUnGlisse,
  lirePositionMemorisee,
  ramenerDansLEcran,
  type PositionBulle,
} from "@/lib/position-bulle";

/**
 * Lot « Moulinette TJM » : un OUTIL, pas une page — il s'ouvre en fenêtre
 * par-dessus l'écran (décision de Louis : pas d'entrée de menu). La bulle le
 * propose toujours, et la recherche ⌘K le retrouve par ces mots.
 */
const MOTS_MOULINETTE = /moulin|tjm|cjm|marge|tarif|salaire|cout|coût|augment/i;

type Action = { libelle: string; href: string; icone: LucideIcon };

/**
 * 09/12/2026 (décision de Louis) : créer un candidat, c'est le sourcing
 * éclair, et c'est la PREMIÈRE action de la bulle sur toutes les pages. Sur
 * un besoin, il part avec ce besoin, pour proposer le positionnement.
 */
function nouveauCandidat(besoinId?: string): Action {
  return {
    libelle: "+ Nouveau candidat",
    href: besoinId ? `/candidats/sourcing?besoin=${besoinId}` : "/candidats/sourcing",
    icone: UserPlus,
  };
}

/**
 * Lot 10f : le point hebdo n'a pas d'entrée de menu (règle 34). La bulle
 * l'ouvre — sur MA semaine écoulée ; le service décide du reste.
 */
const POINT_HEBDO: Action = { libelle: "Mon point hebdo", href: "/pilotage/point-hebdo", icone: ClipboardCheck };


/** Les actions rapides, pré-remplies selon la fiche affichée. */
function actionsDe(contexte: ContexteBulle | null, chemin: string): Action[] {
  const besoinId = contexte?.besoin && !contexte.archive ? contexte.besoin.id : undefined;
  return [nouveauCandidat(besoinId), ...autresActionsDe(contexte, chemin)];
}

function autresActionsDe(contexte: ContexteBulle | null, chemin: string): Action[] {
  // Lot 18 : sans base de prospection, la bulle ouvre le Mode appel.
  const PROSPECTER: Action = { libelle: "Mode appel", href: "/prospection/appel", icone: Phone };
  // Lot 10h : le tableau de bord unique remplace `/pilotage` et `/ma-journee`
  // — sans lui, « Mon point hebdo » disparaissait de la bulle sur l'écran
  // même d'où on l'ouvre.
  if (/^\/(tableau-de-bord|pilotage)(\/|$)/.test(chemin) && !contexte?.compte) {
    return [
      POINT_HEBDO,
      PROSPECTER,
      { libelle: "Créer un besoin", href: ADRESSE_DU_CHOIX, icone: Target },
    ];
  }
  if (/^\/(candidats|consultants)(\/|$)/.test(chemin) && !contexte?.compte) {
    return [
      { libelle: "Pipeline du recrutement", href: "/candidats?affichage=colonnes", icone: Contact },
    ];
  }
  const compte = contexte?.compte;
  if (contexte?.archive) return [];
  if (contexte?.contact && compte) {
    const contact = contexte.contact;
    return [
      ...(contact.optOut
        ? []
        : [{ libelle: `Appeler ${contact.nom}`, href: `/prospection/appel?compte=${compte.id}&statut=TOUS&contact=${contact.id}`, icone: Phone }]),
      { libelle: "Créer un rendez-vous", href: `/contacts/${contact.id}?saisie=RDV`, icone: CalendarPlus },
      { libelle: "Créer un besoin", href: adresseDuChoix({ compte: compte.id }), icone: Target },
      { libelle: `Ouvrir ${compte.nom}`, href: `/comptes/${compte.id}`, icone: Building2 },
    ];
  }
  if (contexte?.besoin && compte) {
    return [
      { libelle: "Positionner un candidat", href: `/besoins/${contexte.besoin.id}#positionner`, icone: UserPlus },
      { libelle: "Noter un appel", href: `/prospection/appel?compte=${compte.id}&statut=TOUS`, icone: Phone },
      { libelle: `Ouvrir ${compte.nom}`, href: `/comptes/${compte.id}`, icone: Building2 },
    ];
  }
  if (compte) {
    return [
      { libelle: "Noter un appel", href: `/prospection/appel?compte=${compte.id}&statut=TOUS`, icone: Phone },
      { libelle: "Créer un rendez-vous", href: `/comptes/${compte.id}?onglet=echanges&saisie=RDV`, icone: CalendarPlus },
      { libelle: "Créer un besoin", href: adresseDuChoix({ compte: compte.id }), icone: Target },
      { libelle: "Positionner un candidat", href: `/comptes/${compte.id}?onglet=besoins`, icone: UserPlus },
      { libelle: "Ajouter un contact", href: `/contacts/nouveau?compte=${compte.id}`, icone: Users },
    ];
  }
  return [
    PROSPECTER,
    { libelle: "Nouveau compte", href: "/comptes/nouveau", icone: Building2 },
    { libelle: "Nouveau contact", href: "/contacts/nouveau", icone: Users },
    { libelle: "Créer un besoin", href: ADRESSE_DU_CHOIX, icone: Target },
    POINT_HEBDO,
  ];
}

const ICONES: Record<ResultatRecherche["type"], LucideIcon> = {
  PAGE: ArrowRight,
  COMPTE: Building2,
  CONTACT: Users,
  BESOIN: Target,
  MISSION: Briefcase,
  CANDIDAT: Contact,
  CHALLENGE: Trophy,
};

const LIBELLES: Record<ResultatRecherche["type"], string> = {
  PAGE: "Aller à",
  COMPTE: "Comptes",
  CONTACT: "Contacts",
  BESOIN: "Besoins",
  MISSION: "Missions",
  CANDIDAT: "Candidats",
  CHALLENGE: "Challenges",
};

export function BulleActions({
  actif,
}: {
  actif: boolean;
}) {
  const chemin = usePathname();
  const router = useRouter();
  const [ouverte, setOuverte] = useState(false);
  const [contexte, setContexte] = useState<ContexteBulle | null>(null);
  const [challenge, setChallenge] = useState<Awaited<ReturnType<typeof challengeAMettreEnAvant>>>(null);
  const [requete, setRequete] = useState("");
  const [resultats, setResultats] = useState<Awaited<ReturnType<typeof rechercher>> | null>(null);
  const [indexActif, setIndexActif] = useState(0);
  const [enCours, demarrer] = useTransition();
  const champ = useRef<HTMLInputElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const conteneur = useRef<HTMLDivElement>(null);

  // --- La place de la bulle --------------------------------------------------
  // `null` : sa place par défaut (en bas à droite, par les classes). Sinon le
  // coin haut-gauche, en pixels, toujours ramené dans l'écran.
  const [position, setPosition] = useState<PositionBulle | null>(null);
  // `derniere` : la place calculée au dernier mouvement — c'est elle qu'on
  // mémorise, jamais le DOM, qui peut ne pas être encore redessiné.
  const geste = useRef<{ depart: PositionBulle; origine: PositionBulle; glisse: boolean; derniere: PositionBulle | null } | null>(null);
  const clicIgnore = useRef(false);

  const tailleDeLaBulle = () => {
    const rect = conteneur.current?.getBoundingClientRect();
    return { largeur: rect?.width ?? 0, hauteur: rect?.height ?? 0 };
  };
  const tailleEcran = () => ({ largeur: window.innerWidth, hauteur: window.innerHeight });

  // À la reprise : la place mémorisée, ramenée dans l'écran du moment.
  useEffect(() => {
    if (!actif) return;
    let memorisee: PositionBulle | null = null;
    try {
      memorisee = lirePositionMemorisee(window.localStorage.getItem(CLE_POSITION_BULLE));
    } catch {
      // Stockage refusé (navigation privée stricte) : la place par défaut.
    }
    if (!memorisee) return;
    const ramenee = ramenerDansLEcran(memorisee, tailleDeLaBulle(), tailleEcran());
    // Une lecture du navigateur, qui n'existe pas au rendu serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosition(ramenee);
  }, [actif]);

  // La fenêtre change de taille : la bulle déplacée y revient.
  useEffect(() => {
    if (!position) return;
    function surRedimensionnement() {
      setPosition((p) => (p ? ramenerDansLEcran(p, tailleDeLaBulle(), tailleEcran()) : p));
    }
    window.addEventListener("resize", surRedimensionnement);
    return () => window.removeEventListener("resize", surRedimensionnement);
  }, [position]);

  function memoriser(p: PositionBulle | null) {
    try {
      if (p) window.localStorage.setItem(CLE_POSITION_BULLE, JSON.stringify(p));
      else window.localStorage.removeItem(CLE_POSITION_BULLE);
    } catch {
      // Sans stockage, la place vaut pour la page ; rien d'autre ne casse.
    }
  }

  function remettreEnPlace() {
    setPosition(null);
    memoriser(null);
  }

  function surAppui(evenement: React.PointerEvent<HTMLButtonElement>) {
    if (evenement.button !== 0) return;
    const rect = conteneur.current?.getBoundingClientRect();
    if (!rect) return;
    geste.current = {
      depart: { x: evenement.clientX, y: evenement.clientY },
      origine: { x: rect.left, y: rect.top },
      glisse: false,
      derniere: null,
    };
  }

  function surDeplacement(evenement: React.PointerEvent<HTMLButtonElement>) {
    const enCoursDeGeste = geste.current;
    if (!enCoursDeGeste) return;
    const dx = evenement.clientX - enCoursDeGeste.depart.x;
    const dy = evenement.clientY - enCoursDeGeste.depart.y;
    if (!enCoursDeGeste.glisse) {
      if (!estUnGlisse(dx, dy)) return;
      enCoursDeGeste.glisse = true;
      // Le doigt ou la souris restent à la bulle même s'ils la dépassent.
      evenement.currentTarget.setPointerCapture(evenement.pointerId);
      // Glisser ferme le menu : il se rouvre ancré à la nouvelle place.
      setOuverte(false);
    }
    const nouvelle = ramenerDansLEcran({ x: enCoursDeGeste.origine.x + dx, y: enCoursDeGeste.origine.y + dy }, tailleDeLaBulle(), tailleEcran());
    enCoursDeGeste.derniere = nouvelle;
    setPosition(nouvelle);
  }

  function surRelachement(evenement: React.PointerEvent<HTMLButtonElement>) {
    const fini = geste.current;
    geste.current = null;
    if (!fini?.glisse) return;
    // Le navigateur enverra un « click » juste après : ce n'en est pas un.
    clicIgnore.current = true;
    if (fini.derniere) memoriser(fini.derniere);
    if (evenement.currentTarget.hasPointerCapture(evenement.pointerId)) {
      evenement.currentTarget.releasePointerCapture(evenement.pointerId);
    }
  }

  // ⌘K / Ctrl+K ouvre ou ferme la bulle, Échap la ferme.
  useEffect(() => {
    if (!actif) return;
    function auClavier(evenement: KeyboardEvent) {
      // Échap et le clic ailleurs sont écoutés par le panneau partagé.
      if ((evenement.metaKey || evenement.ctrlKey) && evenement.key.toLowerCase() === "k") {
        evenement.preventDefault();
        setOuverte((o) => !o);
      }
    }
    window.addEventListener("keydown", auClavier);
    return () => window.removeEventListener("keydown", auClavier);
  }, [actif]);

  // À l'ouverture : la fiche de la page (relue par le service) et le curseur
  // dans la recherche. On ne relit rien tant que la bulle est fermée.
  useEffect(() => {
    if (!ouverte) return;
    champ.current?.focus();
    let annule = false;
    contexteDeLaPage(chemin).then((lu) => {
      if (!annule) setContexte(lu);
    });
    challengeAMettreEnAvant().then((lu) => {
      if (!annule) setChallenge(lu);
    });
    return () => {
      annule = true;
    };
  }, [ouverte, chemin]);

  // Changer de page referme la bulle : elle a fait son travail.
  const [cheminPrecedent, setCheminPrecedent] = useState(chemin);
  if (cheminPrecedent !== chemin) {
    setCheminPrecedent(chemin);
    setOuverte(false);
    setRequete("");
    setResultats(null);
  }

  // La recherche suit la frappe, après une courte pause.
  useEffect(() => {
    const terme = requete.trim();
    if (terme.length < 2) return;
    const pause = setTimeout(() => {
      demarrer(async () => {
        const trouves = await rechercher(terme);
        setResultats(trouves);
        setIndexActif(0);
      });
    }, 250);
    return () => clearTimeout(pause);
  }, [requete]);

  if (!actif) return null;

  // Lot 10g : le challenge en cours est mis en avant ; depuis le lot 10h, la
  // liste des challenges a aussi son entrée de menu.
  // Lot 3b : « Signaler un problème » ferme la liste, sur chaque page, avec
  // la page d'où l'on vient.
  const signaler: Action = {
    libelle: "Signaler un problème",
    href: `/signaler?depuis=${encodeURIComponent(chemin)}`,
    icone: LifeBuoy,
  };
  const actions = [
    ...(challenge
      ? [{ libelle: `Challenge · ${challenge.nom}`, href: `/challenges/${challenge.id}`, icone: Trophy }]
      : []),
    ...actionsDe(contexte, chemin),
    signaler,
  ];
  const recherche = requete.trim().length >= 2 && resultats?.q === requete.trim() ? resultats : null;
  // L'outil en tête de la recherche quand un mot l'appelle ; en fin de liste
  // sinon. Il n'a pas d'adresse : Entrée l'ouvre au lieu de naviguer.
  const outilTrouve = requete.trim().length >= 2 && MOTS_MOULINETTE.test(requete);
  const liens: (string | null)[] = recherche
    ? [...(outilTrouve ? [null] : []), ...recherche.resultats.map((r) => r.href)]
    : [...actions.map((a) => a.href), null];

  function lancerMoulinette() {
    setOuverte(false);
    ouvrirMoulinette();
  }

  function auClavierDansLaRecherche(evenement: React.KeyboardEvent<HTMLInputElement>) {
    if (evenement.key === "ArrowDown") {
      evenement.preventDefault();
      setIndexActif((i) => Math.min(i + 1, liens.length - 1));
    } else if (evenement.key === "ArrowUp") {
      evenement.preventDefault();
      setIndexActif((i) => Math.max(i - 1, 0));
    } else if (evenement.key === "Enter" && indexActif < liens.length) {
      evenement.preventDefault();
      const lien = liens[indexActif];
      if (lien === null) lancerMoulinette();
      else router.push(lien);
    }
  }

  return (
    <div
      ref={conteneur}
      data-bulle-actions={position ? "deplacee" : "par-defaut"}
      className={cn("fixed z-40 flex flex-col items-end gap-3", !position && "right-6 bottom-12")}
      style={position ? { left: position.x, top: position.y } : undefined}
    >
      {/* Le panneau passe par le portail partagé (règle 28), comme toute
          liste ou tout menu : au-dessus du bouton, aligné sur son bord droit,
          et sa hauteur se règle sur la place qui reste. */}
      {ouverte ? (
        <Flottant
          ancre={bouton}
          cotePrefere="haut"
          alignement="fin"
          largeurDuBouton={false}
          hauteurMax={Math.round(typeof window === "undefined" ? 600 : window.innerHeight * 0.7)}
          surFermeture={() => setOuverte(false)}
          role="dialog"
          aria-label="Actions rapides et recherche"
          className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-bordure-forte bg-surface-haute shadow-2xl shadow-ombre/50"
        >
          <label className="flex shrink-0 items-center gap-2.5 border-b border-bordure px-4">
            <Search aria-hidden className="size-4 shrink-0 text-texte-faible" />
            <span className="sr-only">Rechercher</span>
            <input
              ref={champ}
              type="search"
              value={requete}
              onChange={(e) => setRequete(e.target.value)}
              onKeyDown={auClavierDansLaRecherche}
              placeholder="Rechercher un compte, un contact, un besoin…"
              className="h-12 min-w-0 flex-1 bg-transparent text-sm text-texte placeholder:text-texte-faible focus:outline-none"
            />
            {enCours ? <Loader2 aria-hidden className="size-4 animate-spin text-marque-texte" /> : null}
          </label>

          <div className="min-h-0 flex-1 overflow-y-auto py-2">
            {recherche && outilTrouve ? (
              <div className="py-1">
                <span className="block px-4 py-1 text-xs font-bold tracking-wider text-texte-doux uppercase">Outils</span>
                <button
                  type="button"
                  onClick={lancerMoulinette}
                  onMouseEnter={() => setIndexActif(0)}
                  className={cn("flex w-full items-center gap-3 px-4 py-2 text-left", indexActif === 0 && "bg-marque-doux")}
                >
                  <Calculator aria-hidden className="size-4 shrink-0 text-texte-doux" />
                  <span className="text-sm font-semibold text-texte">Moulinette TJM</span>
                </button>
              </div>
            ) : null}
            {recherche ? (
              recherche.resultats.length === 0 && recherche.ailleurs.length === 0 && !outilTrouve ? (
                <p className="px-4 py-3 text-sm text-texte-doux">Rien ne correspond dans ce que vous voyez.</p>
              ) : (
                <>
                  {(Object.keys(LIBELLES) as ResultatRecherche["type"][]).map((type) => {
                    const duType = recherche.resultats.filter((r) => r.type === type);
                    if (duType.length === 0) return null;
                    return (
                      <div key={type} className="py-1">
                        <span className="block px-4 py-1 text-xs font-bold tracking-wider text-texte-doux uppercase">{LIBELLES[type]}</span>
                        {duType.map((resultat) => {
                          const index = recherche.resultats.indexOf(resultat) + (outilTrouve ? 1 : 0);
                          const Icone = ICONES[type];
                          return (
                            <Link
                              key={`${type}-${resultat.id}`}
                              href={resultat.href}
                              onMouseEnter={() => setIndexActif(index)}
                              className={cn("flex items-center gap-3 px-4 py-2", index === indexActif && "bg-marque-doux")}
                            >
                              <Icone aria-hidden className="size-4 shrink-0 text-texte-doux" />
                              <span className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-semibold text-texte">{resultat.titre}</span>
                                {resultat.detail ? <span className="truncate text-xs text-texte-doux">{resultat.detail}</span> : null}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    );
                  })}
                  {recherche.ailleurs.map((compte) => (
                    <p key={compte.id} className="px-4 py-2 text-xs text-attention">
                      {compte.phrase}
                    </p>
                  ))}
                </>
              )
            ) : (
              <>
                <span className="block px-4 py-1 text-xs text-texte-doux">
                  {contexte?.compte ? (
                    <>
                      Sur <strong className="font-semibold text-texte">{contexte.contact?.nom ?? contexte.besoin?.titre ?? contexte.compte.nom}</strong>
                    </>
                  ) : (
                    "Actions rapides"
                  )}
                </span>
                {actions.map((action, index) => (
                  <Link
                    key={action.href}
                    href={action.href}
                    onMouseEnter={() => setIndexActif(index)}
                    className={cn("flex items-center gap-3 px-4 py-2.5 text-sm font-semibold text-texte", index === indexActif && "bg-marque-doux")}
                  >
                    <span aria-hidden className="flex size-7 items-center justify-center rounded-lg bg-marque-doux text-marque-texte">
                      <action.icone className="size-4" />
                    </span>
                    {action.libelle}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={lancerMoulinette}
                  onMouseEnter={() => setIndexActif(actions.length)}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-texte",
                    indexActif === actions.length && "bg-marque-doux",
                  )}
                >
                  <span aria-hidden className="flex size-7 items-center justify-center rounded-lg bg-marque-doux text-marque-texte">
                    <Calculator className="size-4" />
                  </span>
                  Moulinette TJM
                </button>
                {position ? (
                  <button
                    type="button"
                    data-remettre-bulle=""
                    onClick={() => {
                      remettreEnPlace();
                      setOuverte(false);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left text-xs font-semibold text-texte-doux hover:text-texte"
                  >
                    <RotateCcw aria-hidden className="size-3.5" />
                    Remettre la bulle à sa place
                  </button>
                ) : null}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
            <Sparkles aria-hidden className="size-3.5 text-accent-profond" />
            Bientôt : l&apos;assistant IA (« Prépare mon RDV avec… »)
          </div>
        </Flottant>
      ) : null}

      <button
        ref={bouton}
        type="button"
        aria-label="Actions rapides et recherche"
        aria-expanded={ouverte}
        aria-describedby="bulle-actions-aide"
        title="Glisser pour déplacer · double-clic pour la remettre en place"
        data-poignee-bulle=""
        onPointerDown={surAppui}
        onPointerMove={surDeplacement}
        onPointerUp={surRelachement}
        onPointerCancel={() => {
          geste.current = null;
        }}
        onClick={() => {
          if (clicIgnore.current) {
            clicIgnore.current = false;
            return;
          }
          setOuverte((o) => !o);
        }}
        onDoubleClick={() => {
          remettreEnPlace();
          setOuverte(false);
        }}
        className="inline-flex h-13 cursor-grab touch-none items-center gap-2.5 rounded-full bg-marque pr-5 pl-3 font-bold text-sur-marque shadow-[0_10px_30px] shadow-ombre/50 select-none hover:bg-marque-survol active:cursor-grabbing"
      >
        <GripVertical aria-hidden className="-mr-1 size-4 opacity-70" />
        {ouverte ? <X aria-hidden className="size-5" /> : <Plus aria-hidden className="size-5" />}
        {ouverte ? "Fermer" : "Actions"}
        <kbd className="rounded-md border border-sur-marque/45 px-1.5 py-px text-xs font-semibold opacity-90">⌘K</kbd>
      </button>
      <span id="bulle-actions-aide" className="sr-only">
        Se déplace en la glissant ; un double-clic la remet en bas à droite.
      </span>
    </div>
  );
}
