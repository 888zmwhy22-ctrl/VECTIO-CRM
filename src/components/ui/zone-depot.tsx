"use client";

/**
 * =============================================================================
 *  Zone de dépôt de fichier — une seule pour tout le CRM (lot 11b)
 * =============================================================================
 *  Un `<label>` qui enveloppe un `<input type="file">` masqué (`sr-only`) :
 *  le champ reste un VRAI contrôle de formulaire. Il se pilote au clavier
 *  (Tab, puis Espace ou Entrée ouvre le sélecteur), les lecteurs d'écran le
 *  lisent par son libellé, et `FormData.get(name)` le retrouve sans qu'aucune
 *  action serveur n'ait à changer.
 *
 *  LE GLISSER-DÉPOSER ÉCRIT DANS CE MÊME CHAMP (`input.files = …`) : il n'y a
 *  donc qu'une vérité, celle qu'enverra le formulaire. Une copie du fichier
 *  gardée à côté, dans un état React, finirait par différer de ce qui part.
 *
 *  La vérification ne se fait PAS ici : `accept` n'est qu'un filtre du
 *  sélecteur, contourné par un glisser ou un appel d'API. Taille, format et
 *  signature se contrôlent côté serveur (`verifierFichierDocument`, règle 3).
 * =============================================================================
 */

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { FileText, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

/** Un CV : ce que la lecture du sourcing sait lire. */
export const FORMATS_CV = { accept: ".pdf,.doc,.docx", libelle: "PDF ou Word · 10 Mo au plus" } as const;

/** Une pièce d'un dossier : un titre de séjour arrive souvent en photo. */
export const FORMATS_DOCUMENT = {
  accept: ".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png",
  libelle: "PDF, Word, OpenDocument ou image · 10 Mo au plus",
} as const;

export function tailleLisible(octets: number): string {
  return octets >= 1024 * 1024
    ? `${(octets / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`
    : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}

export function ZoneDepot({
  name,
  fichier: fichierControle,
  texte = "Glisse le fichier ici ou clique pour le choisir",
  formats = FORMATS_DOCUMENT,
  surChoix,
  requis = false,
  desactive = false,
  compacte = false,
  multiple = false,
  surChoixMultiple,
  className,
  "aria-label": etiquette,
}: {
  /** Nom du champ dans le formulaire ; facultatif quand l'appelant lit `surChoix`. */
  name?: string;
  /**
   * Fichier affiché, quand l'appelant le tient lui-même (le sourcing oublie
   * tout d'un geste) ; `undefined` : la zone suit son propre champ.
   */
  fichier?: File | null;
  texte?: string;
  formats?: { accept: string; libelle: string };
  /** Appelé à chaque changement : un fichier, ou `null` quand le formulaire est vidé. */
  surChoix?: (fichier: File | null) => void;
  requis?: boolean;
  desactive?: boolean;
  /** Une ligne au lieu d'un bloc, pour une liste de pièces. */
  compacte?: boolean;
  /**
   * PLUSIEURS fichiers d'un coup (import de CV en masse, 18/12/2026) : le
   * même champ, `multiple`, et toute la liste remise à `surChoixMultiple`.
   */
  multiple?: boolean;
  surChoixMultiple?: (fichiers: File[]) => void;
  className?: string;
  "aria-label"?: string;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const identifiant = useId();
  const [fichierChoisi, setFichier] = useState<File | null>(null);
  const [survol, setSurvol] = useState(false);
  const [nombre, setNombre] = useState(0);
  const fichier = fichierControle !== undefined ? fichierControle : fichierChoisi;

  // Oublié par l'appelant : le champ natif se vide aussi, sinon choisir de
  // nouveau LE MÊME fichier ne déclencherait aucun changement.
  useEffect(() => {
    if (fichierControle === null && champ.current) champ.current.value = "";
  }, [fichierControle]);

  // Un formulaire vidé après un envoi réussi (`form.reset()`) vide le champ
  // natif sans prévenir React : on suit l'événement pour ne pas afficher le
  // nom d'un fichier déjà parti.
  useEffect(() => {
    const formulaire = champ.current?.form;
    if (!formulaire) return;
    function surReinitialisation() {
      setFichier(null);
      setNombre(0);
      surChoix?.(null);
      surChoixMultiple?.([]);
    }
    formulaire.addEventListener("reset", surReinitialisation);
    return () => formulaire.removeEventListener("reset", surReinitialisation);
  }, [surChoix, surChoixMultiple]);

  function retenir(liste: FileList | null) {
    const premier = liste?.[0] ?? null;
    setFichier(premier);
    setNombre(liste?.length ?? 0);
    surChoix?.(premier);
    if (multiple) surChoixMultiple?.(Array.from(liste ?? []));
  }

  function surDepot(evenement: DragEvent<HTMLLabelElement>) {
    evenement.preventDefault();
    setSurvol(false);
    if (desactive || !champ.current || evenement.dataTransfer.files.length === 0) return;
    champ.current.files = evenement.dataTransfer.files;
    retenir(champ.current.files);
  }

  return (
    <div className={className}>
      <label
        htmlFor={identifiant}
        onDragOver={(evenement) => {
          evenement.preventDefault();
          if (!desactive) setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={surDepot}
        className={cn(
          "flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed transition-colors",
          "focus-within:border-focus focus-within:ring-2 focus-within:ring-focus-doux",
          compacte ? "px-3 py-2" : "flex-col justify-center px-4 py-5 text-center",
          survol ? "border-marque bg-marque-doux" : "border-bordure-forte bg-surface-basse hover:border-marque",
          desactive && "cursor-not-allowed opacity-60",
          fichier && !compacte && "flex-row text-left",
        )}
      >
        <input
          ref={champ}
          id={identifiant}
          type="file"
          name={name}
          accept={formats.accept}
          required={requis}
          multiple={multiple}
          disabled={desactive}
          aria-label={etiquette}
          onChange={(evenement) => retenir(evenement.target.files)}
          className="sr-only"
        />
        {fichier ? (
          <>
            <FileText aria-hidden className="size-5 shrink-0 text-marque-texte" />
            <span className="min-w-0 flex-1">
              {multiple && nombre > 1 ? (
                <span className="block truncate text-sm font-semibold text-texte">{nombre} fichiers choisis</span>
              ) : (
                <>
                  <span className="block truncate text-sm font-semibold text-texte">{fichier.name}</span>
                  <span className="block text-xs text-texte-doux">{tailleLisible(fichier.size)}</span>
                </>
              )}
            </span>
            {/* Un <span> et non un <button> : le clic remonte au <label>, qui
                rouvre le sélecteur — un bouton dans un label est invalide. */}
            <span className="shrink-0 rounded-md border border-bordure bg-surface px-2 py-1 text-xs font-semibold text-texte">
              Remplacer
            </span>
          </>
        ) : (
          <>
            <UploadCloud aria-hidden className={cn("shrink-0 text-texte-doux", compacte ? "size-4" : "size-6")} />
            <span className={cn("min-w-0", compacte && "flex-1")}>
              <span className="block text-sm font-semibold text-texte">{texte}</span>
              <span className="block text-xs text-texte-doux">{formats.libelle}</span>
            </span>
          </>
        )}
      </label>
    </div>
  );
}
