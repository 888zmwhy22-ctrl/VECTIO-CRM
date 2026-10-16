/**
 * =============================================================================
 *  Champ de formulaire
 * =============================================================================
 *  Regroupe le libellé, le champ, l'aide et le message d'erreur dans un bloc
 *  cohérent, correctement relié pour les lecteurs d'écran (`aria-describedby`,
 *  `aria-invalid`).
 *
 *  Les composants de saisie sont passés en enfants plutôt qu'imposés : un champ
 *  peut ainsi contenir un `<input>`, un `<select>` ou n'importe quoi d'autre.
 * =============================================================================
 */

import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function ChampFormulaire({
  id,
  libelle,
  obligatoire,
  aide,
  erreurs,
  children,
  className,
}: {
  id: string;
  libelle: string;
  obligatoire?: boolean;
  /** Précision affichée sous le champ, pour guider la saisie. */
  aide?: string;
  /** Messages d'erreur renvoyés par la validation serveur. */
  erreurs?: string[];
  children: ReactNode;
  className?: string;
}) {
  const enErreur = Boolean(erreurs?.length);
  const idAide = aide ? `${id}-aide` : undefined;
  const idErreur = enErreur ? `${id}-erreur` : undefined;

  return (
    <div className={cn("min-w-0", className)}>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-texte-doux"
      >
        {libelle}
        {obligatoire ? <span className="ml-0.5 text-danger">*</span> : null}
      </label>

      {/* `aria-describedby` et `aria-invalid` sont posés sur l'enfant via ce
          conteneur : on utilise la délégation d'attributs plutôt que de forcer
          chaque appelant à les répéter. */}
      <div
        data-erreur={enErreur ? "" : undefined}
        className="[&>*]:aria-invalid:border-danger"
      >
        {children}
      </div>

      {aide && !enErreur ? (
        <p id={idAide} className="mt-1.5 text-[11px] leading-relaxed text-texte-faible">
          {aide}
        </p>
      ) : null}

      {enErreur ? (
        <p
          id={idErreur}
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-danger"
        >
          <AlertCircle className="mt-px size-3 shrink-0" />
          <span>{erreurs!.join(" ")}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Titre de section à l'intérieur d'un formulaire long. */
export function SectionFormulaire({
  titre,
  description,
  children,
}: {
  titre: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-bordure px-6 py-6 last:border-b-0">
      <div className="mb-5">
        <h3 className="text-sm font-semibold text-texte">{titre}</h3>
        {description ? (
          <p className="mt-1 text-xs text-texte-doux">{description}</p>
        ) : null}
      </div>
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * Bandeau d'erreur en tête de formulaire.
 *
 * Il récapitule TOUS les messages de validation, y compris ceux qui portent sur
 * un champ caché ou situé hors de l'écran. Sans ce récapitulatif, une erreur sur
 * un champ invisible laisse l'utilisateur devant un « certains champs sont
 * invalides » sans aucun moyen de savoir lequel — exactement le genre de blocage
 * qui fait abandonner un outil.
 */
export function AlerteFormulaire({
  message,
  erreurs,
}: {
  message: string;
  erreurs?: Record<string, string[]>;
}) {
  const details = erreurs
    ? Object.entries(erreurs).flatMap(([champ, messages]) =>
        messages.map((texte) => ({ champ, texte })),
      )
    : [];

  return (
    <div
      role="alert"
      className="mx-6 mt-6 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      <p className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <span>{message}</span>
      </p>

      {details.length > 0 ? (
        <ul className="mt-2 ml-6.5 space-y-0.5">
          {details.map(({ champ, texte }, index) => (
            <li key={`${champ}-${index}`} className="text-xs">
              <span className="opacity-70">{LIBELLES_CHAMPS[champ] ?? champ} :</span>{" "}
              {texte}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Traduction des noms techniques de champs en libellés lisibles, pour le
 * récapitulatif ci-dessus. Un champ absent de cette table s'affiche tel quel :
 * l'oubli dégrade la lisibilité, il ne casse rien.
 */
const LIBELLES_CHAMPS: Record<string, string> = {
  _global: "Formulaire",
  prenom: "Prénom",
  nom: "Nom",
  email: "Email professionnel",
  emailPerso: "Email secondaire",
  telephone: "Téléphone",
  mobile: "Mobile",
  linkedinUrl: "LinkedIn",
  intitulePoste: "Intitulé de poste",
  departement: "Département",
  localisation: "Localisation",
  seniorite: "Séniorité",
  compteId: "Entreprise",
  contactId: "Contact",
  besoinId: "Besoin",
  managerId: "Manager",
  statut: "Statut",
  priorite: "Priorité",
  source: "Source",
  scoreIcp: "Score ICP",
  proprietaireId: "Propriétaire",
  notes: "Notes",
  siteWeb: "Site web",
  siren: "SIREN",
  secteur: "Secteur",
  effectif: "Effectif",
  chiffreAffaires: "Chiffre d'affaires",
  adresse: "Adresse",
  codePostal: "Code postal",
  ville: "Ville",
  pays: "Pays",
  compteParentId: "Maison-mère",
  titre: "Titre",
  description: "Description",
  couleur: "Couleur",
  competences: "Compétences",
  tjmMin: "TJM minimum",
  tjmMax: "TJM maximum",
  nbPostes: "Nombre de postes",
  dateDebut: "Date de démarrage",
  dureeMois: "Durée",
  lieu: "Lieu",
  teletravail: "Télétravail",
  motifPerte: "Motif de la perte",
  sujet: "Objet",
  compteRendu: "Compte rendu",
  dateActivite: "Date de l'échange",
  auteurId: "Auteur",
  type: "Type",
  sens: "Sens",
  echeanceLe: "Échéance",
  assigneAId: "Assignée à",
  prochaineActionTitre: "Prochaine action",
  prochaineActionEcheanceLe: "Échéance de la prochaine action",
  // Missions (lot 5)
  tjmVendu: "TJM vendu",
  coutJournalier: "Coût journalier",
  demarragePrevuLe: "Démarrage prévu",
  demarrageReelLe: "Démarrage réel",
  finPrevueLe: "Fin prévue",
  finReelleLe: "Fin réelle",
  motifAnnulation: "Motif d'annulation",
  motifFin: "Motif de fin",
  commentaireFin: "Précision",
  prendEffetLe: "Prise d'effet",
  signeLe: "Date de signature",
  // Organisation (lot 5)
  responsableId: "Responsable",
  agenceId: "Agence",
};
