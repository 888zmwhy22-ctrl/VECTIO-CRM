"use client";

/**
 * =============================================================================
 *  Liste à choix — un seul composant pour tout le CRM
 * =============================================================================
 *  Il remplace le `<select>` natif et le `<select multiple>`, partout. Les
 *  deux posaient le même problème : ce qu'on a choisi n'est lisible qu'au
 *  survol ou au déroulement. Un `<select multiple>` affiche deux lignes et
 *  demie d'une liste de quinze, et la seule façon de savoir ce qui est
 *  sélectionné est de faire défiler. Ici, les choix sont des ÉTIQUETTES
 *  posées sur le bouton : on les lit sans rien ouvrir.
 *
 *  POURQUOI PAS UNE BIBLIOTHÈQUE. Le besoin tient en quatre points — jetons de
 *  la charte, recherche, clavier, pouce — et chacun d'eux est précisément ce
 *  qu'une bibliothèque de composants impose à sa façon. On aurait passé plus
 *  de temps à la contraindre qu'à écrire ces trois cents lignes, pour un
 *  mégaoctet de plus à charger.
 *
 *  CE N'EST PAS UN `<select>` DÉGUISÉ, et c'est volontaire : le motif suivi est
 *  celui de l'ARIA (« select-only combobox »), un conteneur `role="combobox"`
 *  qui ouvre une `role="listbox"`. Mais LE FORMULAIRE NE VOIT AUCUNE
 *  DIFFÉRENCE : chaque valeur retenue est écrite dans un `<input type="hidden"
 *  name="…">`, donc `FormData` la retrouve — `get()` pour un choix simple,
 *  `getAll()` pour un choix multiple. Aucune action serveur n'a eu à changer.
 *
 *  LES DEUX MODES SONT UN SEUL COMPOSANT (`multiple`), pas deux : les touches,
 *  la recherche, le placement du panneau et les états vides sont les mêmes, et
 *  deux copies auraient divergé au premier correctif.
 * =============================================================================
 */

import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as EvenementClavier,
} from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { cn, normaliser } from "@/lib/utils";
import { Flottant } from "@/components/ui/flottant";

/**
 * Un choix proposé. La forme est celle des référentiels
 * (`src/lib/referentiels.ts`) : on passe donc `options={STATUTS_CANDIDAT}`
 * sans rien convertir. Pour une liste venue de la base (`OptionSimple`),
 * `optionsDeFiches` fait la traduction.
 */
export type OptionChoix = {
  readonly valeur: string;
  readonly libelle: string;
  /** Précision affichée sous le libellé : le champ `aide` des référentiels. */
  readonly aide?: string;
  /**
   * Proposé mais pas choisissable, et c'est une information : « hors de votre
   * habilitation » explique pourquoi, là où une option absente laisserait
   * chercher. Les flèches l'enjambent — s'arrêter sur un choix impossible
   * donne l'impression que le clavier ne répond plus.
   */
  readonly desactive?: boolean;
  /**
   * Intitulé du groupe sous lequel ranger l'option, quand la liste est longue
   * et hétérogène (les champs du CRM, dans l'assistant d'import). L'ancien
   * `<optgroup>`, en somme.
   */
  readonly groupe?: string;
};

/** `{ id, libelle }` (une fiche de la base) → une option de cette liste. */
export function optionsDeFiches(
  fiches: readonly { readonly id: string; readonly libelle: string }[],
): OptionChoix[] {
  return fiches.map((fiche) => ({ valeur: fiche.id, libelle: fiche.libelle }));
}

type ProprietesCommunes = {
  /** Relie le composant au `<label for>` de `ChampFormulaire`. */
  id?: string;
  /** Nom du champ envoyé au serveur. Absent : la liste ne pilote qu'un état. */
  name?: string;
  options: readonly OptionChoix[];
  desactive?: boolean;
  /** Ce qu'affiche le bouton quand rien n'est choisi. */
  placeholder?: string;
  /**
   * État vide : ce qu'on lit quand la liste n'a RIEN à proposer. Le défaut
   * convient rarement — « aucun collaborateur actif » et « aucune agence »
   * n'appellent pas la même suite.
   */
  messageVide?: string;
  /** Message d'erreur affiché sous la liste (refus du serveur, par exemple). */
  messageErreur?: string;
  /** Souligne la liste en rouge, sans message : l'erreur est affichée ailleurs. */
  enErreur?: boolean;
  /**
   * Nombre d'options à partir duquel la recherche apparaît. En dessous, un
   * champ de recherche est du bruit : on voit la liste entière d'un coup.
   */
  rechercheDesLe?: number;
  /**
   * Ce qu'on peut faire quand la recherche ne trouve RIEN (15/12/2026) :
   * « Créer l'entreprise « X » ». L'état vide dit alors quoi faire, et le
   * propose d'un clic ou d'Entrée ; la liste se ferme. Absent : le message
   * seul, comme avant.
   */
  actionSansCorrespondance?: { libelle: (recherche: string) => string; surChoix: (recherche: string) => void };
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

type ProprietesSimple = ProprietesCommunes & {
  multiple?: false;
  /** Choix piloté par l'appelant (composant contrôlé). */
  valeur?: string;
  /** Choix de départ, ensuite tenu par le composant (non contrôlé). */
  valeurInitiale?: string;
  surChangement?: (valeur: string) => void;
  /**
   * Libellé de l'option « aucun choix ». Son ABSENCE retire cette option :
   * c'est ainsi qu'une liste obligatoire se déclare, et le champ ne peut plus
   * revenir à vide une fois rempli.
   */
  libelleVide?: string;
};

type ProprietesMultiple = ProprietesCommunes & {
  multiple: true;
  valeur?: readonly string[];
  valeurInitiale?: readonly string[];
  surChangement?: (valeurs: string[]) => void;
  libelleVide?: never;
};

export type ProprietesListeChoix = ProprietesSimple | ProprietesMultiple;

export function ListeChoix(proprietes: ProprietesListeChoix) {
  const {
    id,
    name,
    options,
    desactive = false,
    placeholder,
    messageVide = "Aucun choix disponible.",
    messageErreur,
    enErreur,
    rechercheDesLe = 8,
    actionSansCorrespondance,
    className,
  } = proprietes;

  const multiple = proprietes.multiple === true;
  const identifiant = useId();
  const idBouton = id ?? `liste-${identifiant}`;
  const idPanneau = `${idBouton}-panneau`;

  // Non contrôlé : le composant garde lui-même la sélection, comme le faisait
  // `defaultValue` sur un `<select>`. Contrôlé : `valeur` est la vérité, et
  // l'état local n'est jamais lu (voir `choisies`).
  const controle = proprietes.valeur !== undefined;
  const [selectionLocale, setSelectionLocale] = useState<string[]>(() =>
    enTableau(proprietes.valeurInitiale),
  );
  const choisies = controle ? enTableau(proprietes.valeur) : selectionLocale;

  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [indexActif, setIndexActif] = useState(0);

  const bouton = useRef<HTMLDivElement>(null);
  const champRecherche = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLUListElement>(null);

  const avecRecherche = options.length > rechercheDesLe;
  const libelleVide = multiple ? undefined : proprietes.libelleVide;

  /**
   * Les options affichées. La recherche compare des chaînes NORMALISÉES — sans
   * accents ni casse —, sinon chercher « societe » ne trouverait pas
   * « Société Générale », ce qui est précisément le cas qu'on veut servir.
   */
  const filtrees = useMemo(() => {
    const terme = normaliser(recherche);
    if (!terme) return options;
    return options.filter((option) =>
      normaliser(`${option.libelle} ${option.aide ?? ""}`).includes(terme),
    );
  }, [options, recherche]);

  /** Ce qui s'affiche sur le bouton : les options retenues, dans l'ordre de la liste. */
  const retenues = useMemo(
    () => options.filter((option) => choisies.includes(option.valeur)),
    [options, choisies],
  );

  /**
   * L'option réellement active. Elle ne se confond pas avec `indexActif` : en
   * tapant dans la recherche, l'option qu'on survolait peut disparaître de la
   * liste, et « Entrée » retiendrait alors un choix que l'écran n'affiche
   * plus. Quand cela arrive, l'activité retombe sur la première option
   * visible.
   */
  const indexEffectif = useMemo(() => {
    const active = options[indexActif];
    if (active && filtrees.includes(active) && !active.desactive) return indexActif;
    const premiere = filtrees.find((option) => !option.desactive);
    return premiere ? options.indexOf(premiere) : -1;
  }, [options, filtrees, indexActif]);

  /** Les options que les flèches et « Entrée » peuvent atteindre. */
  const navigables = useMemo(
    () => filtrees.filter((option) => !option.desactive),
    [filtrees],
  );

  // --- Fermer sur un clic ailleurs : c'est le panneau partagé qui écoute
  // (`Flottant`), parce que le panneau vit désormais hors de ce conteneur.

  // Le focus va dans le panneau dès qu'il s'ouvre : au champ de recherche s'il
  // existe, à la liste sinon. Sans cela, les flèches continueraient de piloter
  // le bouton et le panneau serait inatteignable au clavier.
  useEffect(() => {
    if (!ouvert) return;
    if (avecRecherche) champRecherche.current?.focus();
    else liste.current?.focus();
  }, [ouvert, avecRecherche]);

  // L'option active reste visible quand on la rejoint aux flèches.
  useEffect(() => {
    if (!ouvert) return;
    liste.current
      ?.querySelector<HTMLElement>(`[data-index="${indexEffectif}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [ouvert, indexEffectif]);

  function ouvrir() {
    if (desactive) return;
    // Le côté (au-dessous, ou au-dessus faute de place) est décidé par le
    // panneau partagé, à l'ouverture, d'après la place réellement disponible.
    setRecherche("");
    // On arrive sur le premier choix retenu : c'est là qu'on veut repartir.
    const depart = options.findIndex((option) => choisies.includes(option.valeur));
    setIndexActif(depart < 0 ? 0 : depart);
    setOuvert(true);
  }

  function fermer(rendreLeFocus = true) {
    setOuvert(false);
    setRecherche("");
    if (rendreLeFocus) bouton.current?.focus();
  }

  function proposerSansCorrespondance() {
    const texte = recherche.trim();
    fermer(true);
    actionSansCorrespondance?.surChoix(texte);
  }

  function prevenir(suivantes: string[]) {
    if (!controle) setSelectionLocale(suivantes);
    // Une seule conversion, ici : les deux modes n'annoncent pas la même
    // chose (une valeur, ou une liste), et l'union des types ne se réduit pas
    // toute seule à l'intérieur du composant.
    if (multiple) {
      (proprietes.surChangement as ((valeurs: string[]) => void) | undefined)?.(suivantes);
    } else {
      (proprietes.surChangement as ((valeur: string) => void) | undefined)?.(
        suivantes[0] ?? "",
      );
    }
  }

  function basculer(valeur: string) {
    if (!multiple) {
      prevenir(valeur ? [valeur] : []);
      fermer();
      return;
    }
    // En choix multiple, le panneau RESTE OUVERT : on en choisit rarement un
    // seul, et se voir refermer la liste à chaque clic est épuisant.
    prevenir(
      choisies.includes(valeur)
        ? choisies.filter((retenue) => retenue !== valeur)
        : [...choisies, valeur],
    );
  }

  function retirer(valeur: string) {
    prevenir(choisies.filter((retenue) => retenue !== valeur));
  }

  /**
   * Un seul gestionnaire de touches pour tout le composant : l'événement
   * remonte du bouton comme du panneau, et deux gestionnaires auraient fini
   * par ne pas répondre pareil à la même touche.
   */
  function surTouche(evenement: EvenementClavier<HTMLElement>) {
    const touche = evenement.key;

    if (!ouvert) {
      if (["Enter", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes(touche)) {
        evenement.preventDefault();
        ouvrir();
      }
      return;
    }

    if (touche === "Escape") {
      evenement.preventDefault();
      fermer(true);
      return;
    }
    if (touche === "Tab") {
      // LE PANNEAU VIT DANS UN PORTAIL, en fin de page : laissé à lui-même,
      // Tab partirait de là. On rend donc le focus au bouton AVANT que le
      // navigateur n'avance — Tab continue vers le champ suivant du
      // formulaire, comme avant. Maj+Tab s'arrête sur le bouton, qui est le
      // champ précédent du panneau.
      if (evenement.shiftKey) evenement.preventDefault();
      fermer(true);
      return;
    }

    if (touche === "ArrowDown" || touche === "ArrowUp") {
      evenement.preventDefault();
      if (navigables.length === 0) return;
      const pas = touche === "ArrowDown" ? 1 : -1;
      const position = navigables.indexOf(options[indexEffectif]);
      const depart = position < 0 ? (pas > 0 ? -1 : 0) : position;
      const suivant = (depart + pas + navigables.length) % navigables.length;
      setIndexActif(options.indexOf(navigables[suivant]));
      return;
    }

    if (touche === "Home" || touche === "End") {
      evenement.preventDefault();
      if (navigables.length === 0) return;
      const cible =
        touche === "Home" ? navigables[0] : navigables[navigables.length - 1];
      setIndexActif(options.indexOf(cible));
      return;
    }

    if (touche === "Enter" || (touche === " " && !avecRecherche)) {
      // L'espace ne valide QUE sans champ de recherche : ailleurs, c'est un
      // espace qu'on tape dans « Marie Dupont ».
      evenement.preventDefault();
      // Rien ne correspond : Entrée fait ce que propose l'état vide.
      if (touche === "Enter" && filtrees.length === 0 && actionSansCorrespondance && recherche.trim()) {
        proposerSansCorrespondance();
        return;
      }
      const active = options[indexEffectif];
      if (active && !active.desactive) basculer(active.valeur);
      return;
    }
  }

  const idOptionActive =
    ouvert && options[indexEffectif] ? `${idPanneau}-${indexEffectif}` : undefined;

  return (
    <div className={cn("relative", className)}>
      {/* --- Ce que le formulaire enverra ---
          Un champ caché par valeur retenue : `FormData.getAll(name)` en
          choix multiple, `get(name)` en choix simple. En choix simple, le
          champ existe même vide, pour que le serveur reçoive bien « rien
          choisi » plutôt que l'absence du champ — un `<select>` se comportait
          ainsi, et les schémas Zod comptent dessus. */}
      {name
        ? multiple
          ? choisies.map((valeur) => (
              <input key={valeur} type="hidden" name={name} value={valeur} />
            ))
          : <input type="hidden" name={name} value={choisies[0] ?? ""} />
        : null}

      {/* --- Le bouton ---
          Un `div` et non un `button` : en choix multiple, chaque étiquette
          porte sa croix, et un bouton dans un bouton n'est pas du HTML
          valide. C'est aussi ce que décrit le motif ARIA « select-only
          combobox » : un conteneur focalisable qui annonce sa liste. */}
      <div
        ref={bouton}
        id={idBouton}
        role="combobox"
        tabIndex={desactive ? -1 : 0}
        aria-expanded={ouvert}
        aria-haspopup="listbox"
        aria-controls={ouvert ? idPanneau : undefined}
        aria-activedescendant={idOptionActive}
        aria-label={proprietes["aria-label"]}
        aria-describedby={proprietes["aria-describedby"]}
        aria-disabled={desactive || undefined}
        aria-invalid={enErreur || Boolean(messageErreur) || undefined}
        onClick={() => (ouvert ? fermer() : ouvrir())}
        onKeyDown={surTouche}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte transition-colors",
          // Une liste à choix multiple GRANDIT avec ses étiquettes : la
          // hauteur est un minimum, jamais un maximum. C'est tout le propos —
          // lire ses choix sans survol ni défilement.
          "min-h-9 pointer-coarse:min-h-11 py-1.5",
          "hover:border-bordure-forte focus:border-marque focus:outline-none",
          "aria-invalid:border-danger",
          ouvert && "border-marque",
          desactive && "pointer-events-none opacity-50",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {retenues.length === 0 ? (
            <span className="text-texte-faible">
              {placeholder ?? libelleVide ?? "Choisir…"}
            </span>
          ) : multiple ? (
            retenues.map((option) => (
              <span
                key={option.valeur}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-marque/30 bg-marque/12 py-0.5 pr-1 pl-2 text-xs text-marque-texte"
              >
                <span className="truncate">{option.libelle}</span>
                <button
                  type="button"
                  // `stopPropagation` : la croix retire l'étiquette, elle
                  // n'ouvre pas la liste par la même occasion.
                  onClick={(evenement) => {
                    evenement.stopPropagation();
                    retirer(option.valeur);
                  }}
                  aria-label={`Retirer ${option.libelle}`}
                  className="flex size-4 shrink-0 items-center justify-center rounded transition-colors hover:bg-marque-doux hover:text-texte"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))
          ) : (
            <span className="truncate">{retenues[0].libelle}</span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-texte-faible transition-transform",
            ouvert && "rotate-180",
          )}
        />
      </div>

      {/* --- Le panneau --- */}
      {/* --- Le panneau ---
          Dans le portail partagé (règle 28), jamais en `absolute` ici : un
          en-tête de page, une carte ou un tableau qui coupe ce qui dépasse le
          rognait sans erreur. */}
      {ouvert ? (
        <Flottant
          ancre={bouton}
          id={idPanneau}
          onKeyDown={surTouche}
          surFermeture={() => {
            // Clic ailleurs : on ferme SANS rendre le focus au bouton — le
            // clic avait une cible, et la lui reprendre serait désobligeant.
            setOuvert(false);
            setRecherche("");
          }}
          // Échap est déjà traité par `surTouche`, qui rend le focus.
          fermerAEchap={false}
          className="min-w-[14rem] overflow-hidden rounded-lg border border-bordure-forte bg-surface shadow-[0_18px_40px_-12px] shadow-fond"
        >
          {avecRecherche ? (
            <div className="relative shrink-0 border-b border-bordure">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-texte-faible" />
              <input
                ref={champRecherche}
                type="text"
                value={recherche}
                onChange={(evenement) => {
                  setRecherche(evenement.target.value);
                  setIndexActif(0);
                }}
                placeholder="Rechercher…"
                aria-label="Rechercher dans la liste"
                aria-controls={`${idPanneau}-liste`}
                aria-activedescendant={idOptionActive}
                className="h-10 w-full bg-transparent pr-3 pl-9 text-sm text-texte placeholder:text-texte-faible focus:outline-none"
              />
            </div>
          ) : null}

          <ul
            ref={liste}
            id={`${idPanneau}-liste`}
            role="listbox"
            aria-multiselectable={multiple || undefined}
            aria-label={proprietes["aria-label"]}
            // Focalisable UNIQUEMENT sans champ de recherche : c'est alors la
            // liste qui reçoit les touches.
            tabIndex={avecRecherche ? -1 : 0}
            // `min-h-0 flex-1` : quand la place manque, c'est la liste qui
            // raccourcit et défile, jamais le champ de recherche.
            className="max-h-72 min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 focus:outline-none"
          >
            {/* L'option « aucun » n'est pas une option du métier : elle efface.
                Elle n'existe qu'en choix simple — en multiple, on retire les
                étiquettes une à une, ou toutes d'un coup par la croix. */}
            {!multiple && libelleVide && !recherche ? (
              <LigneOption
                idPanneau={idPanneau}
                index={-1}
                libelle={libelleVide}
                retenue={choisies.length === 0}
                active={false}
                sourde
                surChoix={() => basculer("")}
              />
            ) : null}

            {filtrees.length === 0 ? (
              <li className="px-3 py-3 text-xs leading-relaxed text-texte-faible">
                {options.length === 0 && !recherche
                  ? messageVide
                  : `Aucun choix ne correspond à « ${recherche} ».`}
                {actionSansCorrespondance && recherche.trim() ? (
                  <button
                    type="button"
                    onClick={proposerSansCorrespondance}
                    className="mt-2 flex w-full items-center gap-1.5 rounded-md border border-bordure-forte px-2.5 py-1.5 text-left text-sm font-semibold text-marque-texte hover:bg-surface-basse"
                    data-action-sans-correspondance=""
                  >
                    <Plus className="size-3.5 shrink-0" aria-hidden />
                    {actionSansCorrespondance.libelle(recherche.trim())}
                  </button>
                ) : null}
              </li>
            ) : (
              filtrees.map((option, rang) => {
                const index = options.indexOf(option);
                // Un intitulé de groupe n'apparaît qu'au CHANGEMENT de groupe :
                // la liste filtrée peut très bien ne retenir que deux champs
                // du même groupe, et répéter son nom sur chaque ligne ne dirait
                // rien de plus.
                const changeDeGroupe =
                  Boolean(option.groupe) && option.groupe !== filtrees[rang - 1]?.groupe;
                return (
                  <Fragment key={option.valeur}>
                    {changeDeGroupe ? (
                      <li
                        role="presentation"
                        className="px-3 pt-2.5 pb-1 text-xs font-semibold tracking-wider text-texte-faible uppercase"
                      >
                        {option.groupe}
                      </li>
                    ) : null}
                    <LigneOption
                      idPanneau={idPanneau}
                      index={index}
                      libelle={option.libelle}
                      aide={option.aide}
                      groupe={option.groupe}
                      desactive={option.desactive}
                      retenue={choisies.includes(option.valeur)}
                      active={index === indexEffectif}
                      surChoix={() => basculer(option.valeur)}
                      surSurvol={() => setIndexActif(index)}
                    />
                  </Fragment>
                );
              })
            )}
          </ul>
        </Flottant>
      ) : null}

      {messageErreur ? (
        <p role="alert" className="mt-1.5 text-xs leading-relaxed text-danger">
          {messageErreur}
        </p>
      ) : null}
    </div>
  );
}

function LigneOption({
  idPanneau,
  index,
  libelle,
  aide,
  groupe,
  desactive,
  retenue,
  active,
  sourde,
  surChoix,
  surSurvol,
}: {
  idPanneau: string;
  index: number;
  libelle: string;
  aide?: string;
  groupe?: string;
  desactive?: boolean;
  retenue: boolean;
  active: boolean;
  /** L'option « aucun » : présente, mais sans le poids d'un vrai choix. */
  sourde?: boolean;
  surChoix: () => void;
  surSurvol?: () => void;
}) {
  return (
    <li
      id={`${idPanneau}-${index}`}
      data-index={index}
      role="option"
      aria-selected={retenue}
      aria-disabled={desactive || undefined}
      // L'intitulé du groupe est répété dans le nom accessible de l'option :
      // le bandeau de groupe est décoratif (`role="presentation"`), un lecteur
      // d'écran ne l'annoncerait donc jamais, et « Nom » tout seul ne dit pas
      // s'il s'agit du compte ou du contact.
      aria-label={groupe ? `${libelle}, ${groupe}` : undefined}
      onClick={desactive ? undefined : surChoix}
      onMouseMove={desactive ? undefined : surSurvol}
      className={cn(
        "flex items-start gap-2 px-3 py-2 text-sm transition-colors",
        "min-h-9 pointer-coarse:min-h-11",
        desactive ? "cursor-not-allowed text-texte-faible/60" : "cursor-pointer",
        active && !desactive ? "bg-marque/12 text-texte" : null,
        !active && !desactive && "text-texte-doux",
        retenue && !desactive && "font-medium text-texte",
        sourde && !retenue && "text-texte-faible",
      )}
    >
      <Check
        className={cn(
          "mt-0.5 size-3.5 shrink-0 text-marque-texte",
          retenue ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="min-w-0">
        <span className="block">{libelle}</span>
        {aide ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-texte-faible">
            {aide}
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** Une valeur, une liste ou rien → toujours une liste. */
function enTableau(valeur: string | readonly string[] | undefined): string[] {
  if (valeur === undefined || valeur === null) return [];
  if (Array.isArray(valeur)) return [...valeur];
  return valeur === "" ? [] : [valeur as string];
}
