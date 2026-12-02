/**
 * =============================================================================
 *  Le contexte d'un prospect : son compte, ses collègues, l'accroche (lot 10c)
 * =============================================================================
 *  Le même encart à droite de la base de prospection et du mode appel : ce
 *  qu'il faut avoir sous les yeux avant de décrocher. Tout vient de
 *  `lireProspect`, qui ne lit que dans le périmètre — les collègues qu'on ne
 *  voit pas sont annoncés en nombre (règle 17).
 * =============================================================================
 */

import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { Carte } from "@/components/ui/primitives";
import type { Prospect } from "@/lib/services/prospection";
import { formaterDate } from "@/lib/utils";

const TITRE = "text-xs font-bold tracking-wider text-texte-doux uppercase";

const APPUIS: Record<Prospect["accroche"]["appui"], string> = {
  CONSULTANT: "D'après la mission en cours chez eux",
  COLLEGUE: "D'après un rendez-vous récent avec un collègue",
  INFORMATION: "D'après ce que vous aviez noté",
  GENERIQUE: "Question d'ouverture générique, faute d'élément sur ce compte",
};

export function ContexteProspect({ prospect, sansAccroche = false }: { prospect: Prospect; sansAccroche?: boolean }) {
  const compte = prospect.compte;
  return (
    <div className="flex flex-col gap-4">
      {compte ? (
        <Carte className="flex flex-col gap-2.5 p-4">
          <span className={TITRE}>Le compte</span>
          <Link href={`/comptes/${compte.id}`} className="text-base font-extrabold text-texte hover:text-marque-texte">
            {compte.nom}
          </Link>
          <span className="text-sm text-texte-doux">
            {[
              prospect.client
                ? compte.clientDepuis
                  ? `Client depuis le ${formaterDate(compte.clientDepuis)}`
                  : "Client"
                : "Prospect",
              compte.suiviPar ? `suivi par ${compte.suiviPar}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {prospect.missions.map((mission) => (
            <div key={mission.id} className="flex flex-col gap-0.5 rounded-lg bg-surface-haute px-3 py-2.5">
              <span className="text-xs text-texte-doux">
                {mission.statut === "A_DEMARRER" ? "Mission à démarrer" : "En mission"}
              </span>
              <span className="text-sm font-semibold text-texte">
                {mission.consultant} · {mission.poste}
              </span>
              <span className="text-xs text-texte-doux">
                {mission.statut === "A_DEMARRER"
                  ? `démarre le ${formaterDate(mission.demarrageLe)}`
                  : mission.finLe
                    ? `fin prévue le ${formaterDate(mission.finLe)}`
                    : "sans date de fin"}
              </span>
            </div>
          ))}
        </Carte>
      ) : null}

      {compte ? (
        <Carte className="flex flex-col gap-2.5 p-4">
          <span className={TITRE}>Autres contacts du compte</span>
          {prospect.collegues.length === 0 ? (
            <span className="text-sm text-texte-doux">Aucun autre contact dans votre périmètre.</span>
          ) : (
            prospect.collegues.map((collegue) => (
              <div key={collegue.id} className="flex items-baseline justify-between gap-3 text-sm">
                <Link href={`/contacts/${collegue.id}`} className="min-w-0 truncate text-texte hover:text-marque-texte">
                  {collegue.nom}
                  {collegue.poste ? <span className="text-texte-doux"> · {collegue.poste}</span> : null}
                </Link>
                <span className={collegue.etat.startsWith("RDV") ? "shrink-0 text-xs text-succes" : "shrink-0 text-xs text-texte-doux"}>
                  {collegue.rdvLe ? `${collegue.etat} le ${formaterDate(collegue.rdvLe)}` : collegue.etat}
                </span>
              </div>
            ))
          )}
          {prospect.colleguesCaches > 0 ? (
            <span className="text-xs text-texte-doux">
              + {prospect.colleguesCaches} suivi{prospect.colleguesCaches > 1 ? "s" : ""} par une autre équipe
            </span>
          ) : null}
        </Carte>
      ) : null}

      {/* Aide à l'appel : le panneau « Pour accrocher » la remplace. */}
      {sansAccroche ? null : (
      <Carte className="flex flex-col gap-2 border-accent-profond/40 bg-accent-profond/5 p-4">
        <span className="flex items-center gap-2 text-xs font-bold tracking-wider text-accent-profond uppercase">
          <Lightbulb aria-hidden className="size-4" />
          Accroche suggérée
        </span>
        <p className="text-sm leading-relaxed text-texte">{prospect.accroche.texte}</p>
        <span className="text-xs text-texte-doux">{APPUIS[prospect.accroche.appui]}</span>
      </Carte>
      )}
    </div>
  );
}
