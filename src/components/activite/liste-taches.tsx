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

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, Archive, RotateCcw, AlertTriangle, CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EtatVide } from "@/components/ui/primitives";
import { PRIORITES, lireReferentiel } from "@/lib/referentiels";
import { archiverTache, basculerTache, restaurerTache } from "@/app/activites/actions";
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
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-marque"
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
                  className="text-texte-doux transition-colors hover:text-marque-300"
                >
                  {tache.contact.prenom} {tache.contact.nom}
                </Link>
              ) : null}
              {tache.compte ? (
                <Link
                  href={`/comptes/${tache.compte.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300"
                >
                  {tache.compte.nom}
                </Link>
              ) : null}
              {tache.besoin ? (
                <Link
                  href={`/besoins/${tache.besoin.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300"
                >
                  {tache.besoin.titre}
                </Link>
              ) : null}
              {tache.candidat ? (
                <Link
                  href={`/candidats/${tache.candidat.id}`}
                  className="text-texte-doux transition-colors hover:text-marque-300"
                >
                  {tache.candidat.prenom} {tache.candidat.nom}
                </Link>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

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
