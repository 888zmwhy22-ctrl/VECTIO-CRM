"use client";

/**
 * =============================================================================
 *  La relance du lendemain (lot 10a)
 * =============================================================================
 *  Les rendez-vous encore « pris » dont le jour est passé : « Ton RDV avec X
 *  a-t-il eu lieu ? », avec ses trois issues. Rien n'est stocké comme tâche :
 *  la liste se CALCULE à l'affichage (règles 16 et 20), et chaque ligne
 *  disparaît dès qu'on y a répondu.
 * =============================================================================
 */

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConclusionRendezVous } from "@/components/activite/conclusion-rendez-vous";
import { NATURES_COMPTE, lireReferentiel } from "@/lib/referentiels";
import { formaterDateHeure, nomComplet } from "@/lib/utils";

export type RendezVousARelancer = {
  id: string;
  sujet: string;
  dateActivite: Date;
  natureCompte: string | null;
  contact: { id: string; prenom: string; nom: string } | null;
  compte: { id: string; nom: string } | null;
};

export function RelanceRendezVous({ rendezVous }: { rendezVous: RendezVousARelancer[] }) {
  if (rendezVous.length === 0) return null;

  return (
    <div className="border-b border-bordure">
      <p className="flex items-center gap-1.5 px-5 pt-4 pb-1 text-xs font-medium text-attention">
        <CalendarClock className="size-3.5" />
        {rendezVous.length === 1
          ? "Un rendez-vous attend son issue"
          : `${rendezVous.length} rendez-vous attendent leur issue`}
      </p>
      <ul className="divide-y divide-bordure">
        {rendezVous.map((rdv) => {
          const avecQui = rdv.contact
            ? nomComplet(rdv.contact.prenom, rdv.contact.nom)
            : (rdv.compte?.nom ?? rdv.sujet);
          return (
            <li key={rdv.id} className="space-y-2 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-texte">
                  Ton RDV avec{" "}
                  {rdv.contact ? (
                    <Link href={`/contacts/${rdv.contact.id}`} className="font-medium hover:text-marque-300">
                      {avecQui}
                    </Link>
                  ) : (
                    <span className="font-medium">{avecQui}</span>
                  )}
                  {rdv.compte && rdv.contact ? (
                    <>
                      {" "}
                      (
                      <Link href={`/comptes/${rdv.compte.id}`} className="hover:text-marque-300">
                        {rdv.compte.nom}
                      </Link>
                      )
                    </>
                  ) : null}{" "}
                  a-t-il eu lieu ?
                </p>
                {rdv.natureCompte ? (
                  <Badge ton="neutre" petit>
                    {lireReferentiel(NATURES_COMPTE, rdv.natureCompte).libelle.toLowerCase()}
                  </Badge>
                ) : null}
              </div>
              <p className="text-[11px] text-texte-faible">
                {rdv.sujet} · prévu le {formaterDateHeure(rdv.dateActivite)}
              </p>
              <ConclusionRendezVous activiteId={rdv.id} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
