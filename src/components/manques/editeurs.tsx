"use client";

/**
 * =============================================================================
 *  Les éditeurs « sur place » (lot « Débloquer en un clic »)
 * =============================================================================
 *  Un éditeur par façon de lever un manque dans la fenêtre même du blocage.
 *  Chacun appelle l'ACTION SERVEUR ORDINAIRE de ce qu'il complète — donc le
 *  service ordinaire, ses validations, ses droits et son journal : rien
 *  n'est écrit par un chemin qui lui serait propre.
 *
 *  `EDITEURS` est un `Record` sur la liste du catalogue : un éditeur déclaré
 *  sans composant ne compile pas, et le test d'architecture le vérifie aussi.
 * =============================================================================
 */

import { ChampSalaire } from "@/components/ui/champ-salaire";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { FORMATS_CV, FORMATS_DOCUMENT, ZoneDepot } from "@/components/ui/zone-depot";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  AVIS_ENTRETIEN,
  LEVIERS,
  MOTIFS_NO_GO,
  NIVEAUX_ACCES,
  TYPES_CONTRAT,
} from "@/lib/referentiels";
import type { EditeurSurPlace, ManqueAffiche } from "@/lib/manques";
import type { OptionSimple } from "@/lib/options-formulaire";
import type { ResultatAction } from "@/lib/validations";
import {
  completerCandidat,
  deposerDocument,
  enregistrerEntretien,
  remettreEnProcess,
} from "@/app/candidats/actions";
import { restaurerPositionnement } from "@/app/positionnements/actions";
import { accorder } from "@/app/acces/actions";

/** Ce que certains éditeurs ont besoin de connaître, fourni par l'écran. */
export type DonneesEditeurs = {
  /** Les personnes qui peuvent avoir mené un entretien. */
  utilisateurs?: OptionSimple[];
};

export type ProprietesEditeur = {
  manque: ManqueAffiche;
  donnees: DonneesEditeurs;
  /** Le manque est levé : l'écran relit ce qui reste. */
  surLeve: () => void;
  /** Pour un champ de l'action elle-même : l'écran le rend. */
  champAction?: (champ: string) => ReactNode;
};

function champDe(manque: ManqueAffiche): string | undefined {
  return manque.resolution?.mode === "SUR_PLACE" ? manque.resolution.champ : undefined;
}

function Erreur({ resultat }: { resultat: ResultatAction | null }) {
  if (!resultat || resultat.succes) return null;
  return (
    <p role="alert" className="mt-1 text-xs text-danger">
      {resultat.message}
    </p>
  );
}

// -----------------------------------------------------------------------------
//  Une pièce jointe : envoyée DÈS qu'elle est choisie
// -----------------------------------------------------------------------------

/**
 * Le fichier part sur la fiche aussitôt choisi, par le dépôt ordinaire
 * (taille, format, signature vérifiés côté serveur, dépôt journalisé). Rien
 * n'est gardé dans le navigateur : au retour d'un « aller à », la pièce est
 * déjà sur la fiche.
 */
function EditeurDepot({ manque, surLeve }: ProprietesEditeur) {
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const typeDocument = manque.resolution?.mode === "SUR_PLACE" ? manque.resolution.typeDocument : undefined;
  const candidatId = manque.ficheId;
  if (!candidatId || !typeDocument) return null;

  function envoyer(fichier: File | null) {
    if (!fichier || !candidatId || !typeDocument) return;
    const donnees = new FormData();
    donnees.set("fichier", fichier);
    donnees.set("type", typeDocument);
    setResultat(null);
    demarrer(async () => {
      const reponse = await deposerDocument(candidatId, null, donnees);
      setResultat(reponse);
      if (reponse.succes) surLeve();
    });
  }

  return (
    <div>
      <ZoneDepot
        compacte
        formats={typeDocument === "CV" ? FORMATS_CV : FORMATS_DOCUMENT}
        texte={enCours ? "Envoi en cours…" : "Glisse le fichier ici ou clique pour le choisir"}
        desactive={enCours}
        surChoix={envoyer}
        aria-label={manque.libelle}
      />
      <Erreur resultat={resultat} />
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Un champ de la fiche candidat
// -----------------------------------------------------------------------------

function EditeurChampCandidat({ manque, surLeve }: ProprietesEditeur) {
  const champ = champDe(manque);
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [leviers, setLeviers] = useState<string[]>([]);
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const candidatId = manque.ficheId;
  if (!candidatId || !champ) return null;

  const fixer = (cle: string) => (valeur: string) => setValeurs((actuelles) => ({ ...actuelles, [cle]: valeur }));
  const valeur = (cle: string) => valeurs[cle] ?? "";

  function enregistrer() {
    if (!candidatId) return;
    setResultat(null);
    demarrer(async () => {
      const reponse = await completerCandidat(candidatId, champ === "leviers" ? { leviers } : valeurs);
      setResultat(reponse);
      if (reponse.succes) surLeve();
    });
  }

  const saisie = (() => {
    switch (champ) {
      case "delaiDisponibilite":
        return (
          <ListeChoix
            aria-label="Délai de disponibilité"
            options={DELAIS_DISPONIBILITE}
            valeur={valeur("delaiDisponibilite")}
            surChangement={fixer("delaiDisponibilite")}
            placeholder="Choisir…"
            className="w-56"
          />
        );
      case "disponibleLe":
      case "titreSejourJusquau":
        return (
          <Champ
            type="date"
            aria-label={manque.libelle}
            value={valeur(champ)}
            onChange={(evenement) => fixer(champ)(evenement.target.value)}
            className="h-8 w-44 text-xs"
          />
        );
      case "autorisationTravail":
        return (
          <>
            <ListeChoix
              aria-label="Autorisation de travail"
              options={AUTORISATIONS_TRAVAIL.filter((option) => option.valeur !== "A_VERIFIER" && option.valeur !== "NON")}
              valeur={valeur("autorisationTravail")}
              surChangement={fixer("autorisationTravail")}
              placeholder="Choisir…"
              className="w-56"
            />
            {/* Un titre de séjour sans échéance est refusé : on la demande
                dans le même geste. */}
            {valeur("autorisationTravail") === "TITRE_SEJOUR" ? (
              <Champ
                type="date"
                aria-label="Titre de séjour valide jusqu'au"
                value={valeur("titreSejourJusquau")}
                onChange={(evenement) => fixer("titreSejourJusquau")(evenement.target.value)}
                className="h-8 w-44 text-xs"
              />
            ) : null}
          </>
        );
      case "typeContrat":
        return (
          <ListeChoix
            aria-label="Statut recherché"
            options={TYPES_CONTRAT}
            valeur={valeur("typeContrat")}
            surChangement={fixer("typeContrat")}
            placeholder="Choisir…"
            className="w-48"
          />
        );
      case "pretentionSalaire":
      case "pretentionTjm":
      case "pretention":
        return (
          <>
            {champ !== "pretentionTjm" ? (
              <ChampSalaire
                aria-label="Prétention salariale"
                name="pretentionSalaireEcran"
                valeurInitialeCentimes={valeur("pretentionSalaireCentimes") ? Number(valeur("pretentionSalaireCentimes")) : null}
                surChangement={(centimes) => fixer("pretentionSalaireCentimes")(centimes === null ? "" : String(centimes))}
                compact
              />
            ) : null}
            {champ !== "pretentionSalaire" ? (
              <Champ
                type="number"
                min={0}
                aria-label="Prétention en TJM (€)"
                placeholder="TJM (€)"
                value={valeur("pretentionTjm")}
                onChange={(evenement) => fixer("pretentionTjm")(evenement.target.value)}
                className="h-8 w-32 text-xs"
              />
            ) : null}
          </>
        );
      case "leviers":
        return (
          <ListeChoix
            multiple
            aria-label="Leviers"
            options={LEVIERS}
            valeur={leviers}
            surChangement={setLeviers}
            placeholder="Choisir…"
            className="min-w-56"
          />
        );
      default:
        return (
          <Champ
            aria-label={manque.libelle}
            value={valeur(champ)}
            onChange={(evenement) => fixer(champ)(evenement.target.value)}
            className="h-8 w-56 text-xs"
          />
        );
    }
  })();

  const vide = champ === "leviers" ? leviers.length === 0 : Object.values(valeurs).every((texte) => !texte.trim());

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {saisie}
        <Bouton type="button" taille="sm" disabled={enCours || vide} onClick={enregistrer}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Enregistrer
        </Bouton>
      </div>
      <Erreur resultat={resultat} />
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Un entretien qui a eu lieu
// -----------------------------------------------------------------------------

/**
 * ON ENREGISTRE UN ENTRETIEN QUI A EU LIEU, ON N'EN SAUTE JAMAIS UN (décision
 * de Louis). Qui l'a mené et sa date sont obligatoires, comme sur la fiche —
 * et, à la différence de la fiche, rien n'est pré-rempli : ni « moi », ni
 * « maintenant ». Un formulaire déjà rempli s'envoie d'un réflexe, et
 * fabriquerait un EC qui n'a pas eu lieu. La date ne peut pas être dans le
 * futur : le service le refuse.
 */
function EditeurEntretien({ manque, donnees, surLeve }: ProprietesEditeur) {
  const candidatId = manque.ficheId ?? "";
  const [etat, envoyer] = useActionState(enregistrerEntretien.bind(null, candidatId), null);
  const [avis, setAvis] = useState("GO");
  const [ouvert, setOuvert] = useState(false);

  // `surLeve` peut changer à chaque rendu de l'écran : on ne réagit qu'à un
  // NOUVEAU résultat, jamais deux fois au même.
  const surLeveCourant = useRef(surLeve);
  useEffect(() => {
    surLeveCourant.current = surLeve;
  });
  useEffect(() => {
    if (etat?.succes) surLeveCourant.current();
  }, [etat]);

  if (!manque.ficheId || !manque.niveau) return null;
  if (!ouvert) {
    return (
      <Bouton type="button" taille="sm" onClick={() => setOuvert(true)}>
        Enregistrer l&apos;EC{manque.niveau} mené
      </Bouton>
    );
  }

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="space-y-2 rounded-lg border border-bordure bg-surface-basse p-3">
      <input type="hidden" name="niveau" value={manque.niveau} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-texte-doux">
          <span>Mené le</span>
          <Champ type="datetime-local" name="dateEntretien" required className="h-8 text-xs" />
          {erreurs?.dateEntretien ? <span className="text-danger">{erreurs.dateEntretien[0]}</span> : null}
        </label>
        <div className="space-y-1 text-xs text-texte-doux">
          <span>Mené par</span>
          <ListeChoix
            name="intervieweurId"
            aria-label="Mené par"
            options={optionsDeFiches(donnees.utilisateurs ?? [])}
            placeholder="Choisir…"
          />
          {erreurs?.intervieweurId ? <span className="text-danger">{erreurs.intervieweurId[0]}</span> : null}
        </div>
        <div className="space-y-1 text-xs text-texte-doux">
          <span>Avis</span>
          <ListeChoix name="avis" aria-label="Avis" options={AVIS_ENTRETIEN} valeur={avis} surChangement={setAvis} />
        </div>
        {avis === "NO_GO" ? (
          <div className="space-y-1 text-xs text-texte-doux">
            <span>Motif du no go</span>
            <ListeChoix name="motifNoGo" aria-label="Motif du no go" options={MOTIFS_NO_GO} placeholder="Choisir…" />
          </div>
        ) : null}
      </div>
      <label className="block space-y-1 text-xs text-texte-doux">
        <span>Compte rendu</span>
        <ZoneTexte name="compteRendu" rows={3} required />
      </label>
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOuvert(false)} className="text-xs text-texte-doux hover:text-texte">
          Annuler
        </button>
        <Bouton type="submit" taille="sm" variante="principal">
          Enregistrer l&apos;EC{manque.niveau}
        </Bouton>
      </div>
    </form>
  );
}

// -----------------------------------------------------------------------------
//  Remettre en process, avec confirmation
// -----------------------------------------------------------------------------

function EditeurRemettreEnProcess({ manque, surLeve }: ProprietesEditeur) {
  const [confirmation, setConfirmation] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const candidatId = manque.ficheId;
  if (!candidatId) return null;

  if (!confirmation) {
    return (
      <Bouton type="button" taille="sm" onClick={() => setConfirmation(true)}>
        Remettre en process
      </Bouton>
    );
  }
  return (
    <div className="rounded-lg border border-attention/30 bg-attention-doux p-2.5">
      <p className="text-xs text-texte">
        Le candidat reprend son processus de recrutement, à l&apos;étape où il s&apos;était arrêté. Le changement est
        consigné dans son historique.
      </p>
      <div className="mt-2 flex gap-2">
        <Bouton
          type="button"
          taille="sm"
          variante="principal"
          disabled={enCours}
          onClick={() =>
            demarrer(async () => {
              const reponse = await remettreEnProcess(candidatId);
              setResultat(reponse);
              if (reponse.succes) surLeve();
            })
          }
        >
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Confirmer
        </Bouton>
        <button type="button" onClick={() => setConfirmation(false)} className="text-xs text-texte-doux hover:text-texte">
          Annuler
        </button>
      </div>
      <Erreur resultat={resultat} />
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Restaurer un positionnement archivé
// -----------------------------------------------------------------------------

function EditeurRestaurerPositionnement({ manque, surLeve }: ProprietesEditeur) {
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const positionnementId = manque.ficheId;
  if (!positionnementId) return null;
  return (
    <div>
      <Bouton
        type="button"
        taille="sm"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const reponse = await restaurerPositionnement(positionnementId);
            setResultat(reponse);
            if (reponse.succes) surLeve();
          })
        }
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
        Restaurer le positionnement
      </Bouton>
      <Erreur resultat={resultat} />
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Donner un accès partagé à un compte d'une autre société
// -----------------------------------------------------------------------------

/**
 * Plutôt que de DÉPLACER le compte vers quelqu'un qui n'est pas de sa société
 * (refusé, règle 32), on lui ouvre l'accès par le geste ordinaire
 * (`accorderAcces`) : le compte reste où il est, et la personne y travaille.
 */
function EditeurAccesPartage({ manque, surLeve }: ProprietesEditeur) {
  const [enCours, demarrer] = useTransition();
  const [niveau, setNiveau] = useState("ECRITURE");
  const [resultat, setResultat] = useState<ResultatAction | null>(null);
  const compteId = manque.ficheId;
  const utilisateurId = manque.personneId;
  if (!compteId || !utilisateurId) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ListeChoix aria-label="Niveau d'accès" options={NIVEAUX_ACCES} valeur={niveau} surChangement={setNiveau} className="w-48" />
      <Bouton
        type="button"
        taille="sm"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const donnees = new FormData();
            donnees.set("compteId", compteId);
            donnees.set("utilisateurId", utilisateurId);
            donnees.set("niveau", niveau);
            const reponse = await accorder(donnees);
            setResultat(reponse);
            if (reponse.succes) surLeve();
          })
        }
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
        Donner un accès partagé
      </Bouton>
      <Erreur resultat={resultat} />
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Un champ de l'action elle-même
// -----------------------------------------------------------------------------

function EditeurChampAction({ manque, champAction }: ProprietesEditeur) {
  const champ = champDe(manque);
  return champ && champAction ? <>{champAction(champ)}</> : null;
}

export const EDITEURS: Record<EditeurSurPlace, (proprietes: ProprietesEditeur) => ReactNode> = {
  DEPOT_DOCUMENT: EditeurDepot,
  CHAMP_CANDIDAT: EditeurChampCandidat,
  ENTRETIEN: EditeurEntretien,
  REMETTRE_EN_PROCESS: EditeurRemettreEnProcess,
  RESTAURER_POSITIONNEMENT: EditeurRestaurerPositionnement,
  CHAMP_ACTION: EditeurChampAction,
  ACCES_PARTAGE: EditeurAccesPartage,
};

/** La coche d'un manque levé dans la fenêtre. */
export function MarqueLeve() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-succes">
      <Check className="size-3.5" />
      Complété
    </span>
  );
}
