"use client";

/**
 * =============================================================================
 *  Le détail d'une carte ou d'une case de « Mon équipe » (09/12/2026)
 * =============================================================================
 *  Le FOURNISSEUR porte les filtres du tableau (période, équipe, société) et
 *  le tiroir ; un BOUTON, posé autour d'une carte ou d'une case, demande au
 *  serveur ce qu'elle compte (`lireDetail`) et l'ouvre. Le serveur relit les
 *  mêmes personnes et la même période que la carte : le détail compte ce
 *  que la case affiche.
 * =============================================================================
 */

import { createContext, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { lireDetail } from "@/app/tableau-de-bord/actions";
import { TiroirDetail, type ContenuTiroir } from "@/components/pilotage/tiroir-detail";
import { cn } from "@/lib/utils";

export type DemandeDetail = {
  bloc: "BUSINESS" | "RECRUTEMENT";
  indicateur: string;
  /** Une case de « Mon équipe » ; absent pour une carte. */
  personneId?: string | null;
  prospectsSeulement?: boolean;
  /** Le titre affiché pendant la lecture. */
  titre: string;
};

type Filtres = { periodicite: string; debutPeriode: string; equipe: string; portee: string };

const ContexteDetail = createContext<((demande: DemandeDetail) => void) | null>(null);

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });

export function FournisseurDetail({ filtres, children }: { filtres: Filtres; children: ReactNode }) {
  const [contenu, setContenu] = useState<ContenuTiroir | null>(null);
  const [, demarrer] = useTransition();
  // La dernière demande gagne : un second clic rapide n'affiche pas l'ancienne réponse.
  const derniere = useRef(0);

  function ouvrir(demande: DemandeDetail) {
    const numero = ++derniere.current;
    setContenu({ etat: "chargement", titre: demande.titre });
    demarrer(async () => {
      const reponse = await lireDetail({
        bloc: demande.bloc,
        indicateur: demande.indicateur,
        personneId: demande.personneId ?? null,
        prospectsSeulement: demande.prospectsSeulement ?? false,
        ...filtres,
      });
      if (numero !== derniere.current) return;
      setContenu(
        reponse.succes
          ? {
              etat: "pret",
              titre: reponse.titre,
              sousTitre: reponse.libellePeriode,
              total: reponse.total,
              lignes: reponse.lignes,
              pointHebdo: reponse.pointHebdo
                ? {
                    href: `/pilotage/point-hebdo?personne=${encodeURIComponent(reponse.pointHebdo.personneId)}&semaine=${reponse.pointHebdo.semaine}`,
                    libelle: `semaine du ${JOUR.format(new Date(`${reponse.pointHebdo.semaine}T12:00:00`))}`,
                  }
                : null,
            }
          : { etat: "erreur", titre: demande.titre, message: reponse.message },
      );
    });
  }

  return (
    <ContexteDetail.Provider value={ouvrir}>
      {children}
      <TiroirDetail
        contenu={contenu}
        surFermeture={() => {
          derniere.current++;
          setContenu(null);
        }}
      />
    </ContexteDetail.Provider>
  );
}

/** Une carte ou une case qui s'ouvre en détail. Hors fournisseur, elle reste une simple case. */
export function BoutonDetail({
  demande,
  children,
  className,
  libelle,
}: {
  demande: DemandeDetail;
  children: ReactNode;
  className?: string;
  libelle: string;
}) {
  const ouvrir = useContext(ContexteDetail);
  if (!ouvrir) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => ouvrir(demande)}
      aria-label={libelle}
      aria-haspopup="dialog"
      data-ouvre-detail={`${demande.bloc}:${demande.indicateur}${demande.personneId ? `:${demande.personneId}` : ""}`}
      className={cn("w-full cursor-pointer rounded-xl text-left transition-colors hover:bg-survol focus-visible:outline-2 focus-visible:outline-marque", className)}
    >
      {children}
    </button>
  );
}
