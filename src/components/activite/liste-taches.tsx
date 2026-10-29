"use client";

/**
 * =============================================================================
 *  Liste de tâches
 * =============================================================================
 *  Sert aussi bien sur une fiche (les tâches de ce contact) que sur l'écran
 *  « À faire » (toutes les tâches ouvertes).
 *
 *  Une tâche se coche en un clic, sans confirmation ni formulaire : c'est le
 *  geste le plus fréquent de la journée, il doit coûter le moins possible.
 *  L'affichage est optimiste et revient en arrière si le serveur refuse.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Loader2,
  Archive,
  RotateCcw,
  AlertTriangle,
  CalendarClock,
  PenLine,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton, Champ, Selecteur, ZoneTexte, EtatVide } from "@/components/ui/primitives";
import { ChampFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { PRIORITES, lireReferentiel } from "@/lib/referentiels";
import {
  archiverTache,
  basculerTache,
  corrigerTache,
  restaurerTache,
} from "@/app/activites/actions";
import { cn, formaterDateHeure } from "@/lib/utils";

export type TacheAffichee = {
  id: string;
  titre: string;
  description: string | null;
  echeanceLe: Date;
  statut: string;
  priorite: string;
  /** Renseignée si la tâche est archivée : elle s'affiche alors grisée. */
  archiveLe: Date | null;
  contact: { id: string; prenom: string; nom: string } | null;
  compte: { id: string; nom: string } | null;
  besoin: { id: string; titre: string } | null;
  /** Facultatif : seules les fiches du recrutement le chargent. */
  candidat?: { id: string; prenom: string; nom: string } | null;
  assigneA: { prenom: string; nom: string } | null;
};

/**
 * Une tâche est « en retard » dès que son échéance est passée ET qu'elle n'est
 * pas faite. On compare aux millisecondes près : une tâche due à 9 h est en
 * retard à 9 h 01, ce qui est le comportement attendu d'un rappel.
 */
function enRetard(tache: TacheAffichee): boolean {
  return (
    tache.statut === "A_FAIRE" &&
    tache.archiveLe === null &&
    tache.echeanceLe.getTime() < Date.now()
  );
}

export function ListeTaches({
  taches,
  /** Masque le rattachement quand on est déjà sur la fiche concernée. */
  masquerRattachement = false,
  messageVide = "Aucune tâche en cours.",
}: {
  taches: TacheAffichee[];
  masquerRattachement?: boolean;
  messageVide?: string;
}) {
  if (taches.length === 0) {
    return (
      <EtatVide
        icone={<CalendarClock className="size-5" />}
        titre={messageVide}
        description="Programmez une relance en consignant un échange : la tâche apparaîtra ici."
      />
    );
  }

  return (
    <ul className="divide-y divide-bordure">
      {taches.map((tache) => (
        <LigneTache
          key={tache.id}
          tache={tache}
          masquerRattachement={masquerRattachement}
        />
      ))}
    </ul>
  );
}

function LigneTache({
  tache,
  masquerRattachement,
}: {
  tache: TacheAffichee;
  masquerRattachement: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [faite, setFaite] = useState(tache.statut === "FAITE");
  const [enCorrection, setEnCorrection] = useState(false);

  const priorite = lireReferentiel(PRIORITES, tache.priorite);
  const retard = !faite && enRetard(tache);

  function basculer(nouvelEtat: boolean) {
    setFaite(nouvelEtat);
    demarrerTransition(async () => {
      const resultat = await basculerTache(tache.id, nouvelEtat);
      if (!resultat.succes) {
        setFaite(!nouvelEtat); // Retour arrière : l'écran ne doit pas mentir.
        return;
      }
      router.refresh();
    });
  }

  const archivee = tache.archiveLe !== null;

  if (enCorrection) {
    return (
      <li className="px-5 py-3.5">
        <FormulaireCorrection tache={tache} onTermine={() => setEnCorrection(false)} />
      </li>
    );
  }

  function basculerArchivage() {
    demarrerTransition(async () => {
      await (archivee ? restaurerTache(tache.id) : archiverTache(tache.id));
      router.refresh();
    });
  }

  return (
    <li
      className={cn(
        "group flex items-start gap-3 px-5 py-3.5",
        archivee && "opacity-60",
        enCours && "opacity-60",
      )}
    >
      {/* Une tâche archivée est en lecture seule : on la restaure d'abord. */}
      <input
        type="checkbox"
        checked={faite}
        disabled={enCours || archivee}
        onChange={(evenement) => basculer(evenement.target.checked)}
        aria-label={`Marquer « ${tache.titre} » comme ${faite ? "à faire" : "faite"}`}
        // La case à cocher est le geste le plus fréquent de la journée : au
        // pouce, 16 pixels se manquent une fois sur trois.
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-marque pointer-coarse:size-6"
      />

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm font-medium",
            faite ? "text-texte-faible line-through" : "text-texte",
          )}
        >
          {tache.titre}
        </p>

        {tache.description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-texte-doux">
            {tache.description}
          </p>
        ) : null}

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
          <span
            className={cn(
              "inline-flex items-center gap-1",
              retard ? "font-medium text-danger" : "text-texte-faible",
            )}
          >
            {retard ? <AlertTriangle className="size-3" /> : null}
            {retard ? "En retard — " : ""}
            {formaterDateHeure(tache.echeanceLe)}
          </span>

          {archivee ? (
            <Badge ton="attention" petit>
              Archivée
            </Badge>
          ) : null}

          {tache.priorite !== "NORMALE" ? (
            <Badge ton={priorite.ton} petit>
              {priorite.libelle}
            </Badge>
          ) : null}

          {!masquerRattachement ? (
            <>
              {tache.contact ? (
                <Link
                  href={`/contacts/${tache.contact.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300 pointer-coarse:inline-flex pointer-coarse:min-h-8 pointer-coarse:items-center"
                >
                  {tache.contact.prenom} {tache.contact.nom}
                </Link>
              ) : null}
              {tache.compte ? (
                <Link
                  href={`/comptes/${tache.compte.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300 pointer-coarse:inline-flex pointer-coarse:min-h-8 pointer-coarse:items-center"
                >
                  {tache.compte.nom}
                </Link>
              ) : null}
              {tache.besoin ? (
                <Link
                  href={`/besoins/${tache.besoin.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300 pointer-coarse:inline-flex pointer-coarse:min-h-8 pointer-coarse:items-center"
                >
                  {tache.besoin.titre}
                </Link>
              ) : null}
              {tache.candidat ? (
                <Link
                  href={`/candidats/${tache.candidat.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300 pointer-coarse:inline-flex pointer-coarse:min-h-8 pointer-coarse:items-center"
                >
                  {tache.candidat.prenom} {tache.candidat.nom}
                </Link>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {/* Corriger ce qu'on a mal écrit ou mal daté. Le formulaire ne touche ni
          au rattachement ni à la personne assignée : c'est le service qui le
          décide (`corrigerTache`), pas cet écran. */}
      {!archivee ? (
        <button
          type="button"
          onClick={() => setEnCorrection(true)}
          disabled={enCours}
          title="Corriger cette tâche"
          // Au doigt, le bouton ne se révèle pas au survol : il est toujours
          // visible, et assez grand pour être visé.
          className="size-7 shrink-0 rounded-md text-texte-faible opacity-0 transition-all hover:bg-marque/10 hover:text-marque-300 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100"
        >
          <PenLine className="mx-auto size-3.5" />
        </button>
      ) : null}

      {/* Archiver se fait d'un clic, sans confirmation : c'est réversible.
          Pour une tâche devenue sans objet, le statut « Annulée » reste le
          bon geste ; l'archivage sert à retirer une saisie faite par erreur. */}
      <button
        type="button"
        onClick={basculerArchivage}
        disabled={enCours}
        title={archivee ? "Restaurer cette tâche" : "Archiver cette tâche"}
        className={cn(
          "size-7 shrink-0 rounded-md text-texte-faible transition-all hover:bg-attention/10 hover:text-attention focus-visible:opacity-100",
          "pointer-coarse:size-11 pointer-coarse:opacity-100",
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

/**
 * Corriger une tâche sans la détacher de rien.
 *
 * QUATRE CHAMPS, ET C'EST LE SERVICE QUI LE DÉCIDE. `modifierTache` remplace
 * la fiche entière ; or cette liste s'affiche dans sept écrans, et aucune des
 * requêtes qui la nourrissent ne charge l'identifiant de la personne
 * assignée. Renvoyer « toute » la fiche depuis ici l'aurait donc vidée, en
 * même temps que le rattachement au contact ou au besoin — réparer une faute
 * de frappe aurait fait disparaître la tâche de la fiche où on l'avait
 * programmée. `corrigerTache` n'a pas ces champs dans sa charge : le code qui
 * les effacerait n'existe pas.
 */
function FormulaireCorrection({
  tache,
  onTermine,
}: {
  tache: TacheAffichee;
  onTermine: () => void;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(corrigerTache.bind(null, tache.id), null);
  const [enAttente, demarrerTransition] = useTransition();
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const dejaTraitee = useRef(false);

  useEffect(() => {
    if (!etat?.succes || dejaTraitee.current) return;
    dejaTraitee.current = true;
    demarrerTransition(() => {
      router.refresh();
      onTermine();
    });
  }, [etat, router, onTermine]);

  return (
    <form action={envoyer} className="rounded-lg border border-bordure bg-surface-basse">
      {etat?.succes === false ? (
        <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} />
      ) : null}

      <div className="grid gap-x-4 gap-y-3.5 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <ChampFormulaire
            id={`titre-${tache.id}`}
            libelle="À faire quoi"
            obligatoire
            erreurs={erreurs?.titre}
          >
            <Champ
              id={`titre-${tache.id}`}
              name="titre"
              required
              autoFocus
              maxLength={200}
              defaultValue={tache.titre}
              aria-invalid={Boolean(erreurs?.titre)}
            />
          </ChampFormulaire>
        </div>

        <ChampFormulaire
          id={`echeanceLe-${tache.id}`}
          libelle="Pour quand"
          obligatoire
          erreurs={erreurs?.echeanceLe}
        >
          <Champ
            id={`echeanceLe-${tache.id}`}
            name="echeanceLe"
            // Avec l'heure : une date nue serait relue à l'heure de Greenwich,
            // et corriger le titre d'une tâche en déplacerait l'échéance.
            type="datetime-local"
            required
            defaultValue={pourChampDateHeure(tache.echeanceLe)}
            aria-invalid={Boolean(erreurs?.echeanceLe)}
          />
        </ChampFormulaire>

        <ChampFormulaire id={`priorite-${tache.id}`} libelle="Priorité" erreurs={erreurs?.priorite}>
          <Selecteur id={`priorite-${tache.id}`} name="priorite" defaultValue={tache.priorite}>
            {PRIORITES.map((entree) => (
              <option key={entree.valeur} value={entree.valeur}>
                {entree.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <div className="sm:col-span-2">
          <ChampFormulaire
            id={`description-${tache.id}`}
            libelle="Précision"
            erreurs={erreurs?.description}
          >
            <ZoneTexte
              id={`description-${tache.id}`}
              name="description"
              rows={2}
              defaultValue={tache.description ?? ""}
            />
          </ChampFormulaire>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-bordure px-4 py-2.5">
        <Bouton type="button" taille="sm" onClick={onTermine} disabled={enAttente}>
          Annuler
        </Bouton>
        <Bouton type="submit" taille="sm" variante="principal" disabled={enAttente}>
          {enAttente ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

/**
 * Une date au format d'un `<input type="datetime-local">`, EN HEURE LOCALE :
 * `toISOString()` donnerait Greenwich et reculerait l'échéance d'une heure à
 * chaque correction.
 */
function pourChampDateHeure(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
