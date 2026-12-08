"use client";

/**
 * Les filtres du tableau de bord : période, équipe, société. Ils vivent dans
 * l'ADRESSE (comme partout dans le CRM) : un lien se partage, « Précédent »
 * fonctionne, et la mise à jour en direct les garde. Les options viennent du
 * service — une équipe qu'on ne voit pas n'est pas proposée, et le service
 * la refuserait si on la tapait.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { PERIODICITES_OBJECTIF } from "@/lib/referentiels";

export function FiltresTableauDeBord({
  periodicite,
  libellePeriode,
  precedente,
  suivante,
  equipe,
  portee,
  equipes,
  portees,
}: {
  periodicite: string;
  libellePeriode: string;
  precedente: string;
  suivante: string;
  equipe: string;
  portee: string;
  equipes: readonly OptionChoix[];
  portees: readonly OptionChoix[];
}) {
  const router = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const [enCours, demarrer] = useTransition();

  function adresse(changements: Record<string, string | null>): string {
    const suivants = new URLSearchParams(parametres.toString());
    for (const [cle, valeur] of Object.entries(changements)) {
      if (valeur) suivants.set(cle, valeur);
      else suivants.delete(cle);
    }
    const texte = suivants.toString();
    return texte ? `${chemin}?${texte}` : chemin;
  }

  function appliquer(changements: Record<string, string | null>) {
    demarrer(() => router.replace(adresse(changements), { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Période</span>
        <div className="flex items-center gap-1.5">
          <ListeChoix
            aria-label="Périodicité"
            options={PERIODICITES_OBJECTIF}
            valeur={periodicite}
            // Changer de périodicité revient à la période EN COURS : le
            // « début » d'un mois n'est pas celui d'une semaine.
            surChangement={(valeur) => appliquer({ periodicite: valeur, debut: null })}
            className="w-[8.5rem]"
          />
          <Link
            href={adresse({ debut: precedente })}
            aria-label="Période précédente"
            className="flex size-9 items-center justify-center rounded-lg border border-bordure text-texte-doux hover:border-bordure-forte hover:text-texte"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          <span className="min-w-[8rem] text-center text-sm font-medium text-texte">{libellePeriode}</span>
          <Link
            href={adresse({ debut: suivante })}
            aria-label="Période suivante"
            className="flex size-9 items-center justify-center rounded-lg border border-bordure text-texte-doux hover:border-bordure-forte hover:text-texte"
          >
            <ChevronRight aria-hidden className="size-4" />
          </Link>
          {/* LOT E : n'importe quelle semaine (ou période), passée comprise —
              un jour choisi mène à SA période, le service la recadre. */}
          <input
            type="date"
            aria-label="Aller à la période du"
            title="Aller à la période qui contient ce jour"
            data-choix-periode
            onChange={(e) => {
              if (e.target.value) appliquer({ debut: e.target.value });
            }}
            className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm text-texte-doux hover:border-bordure-forte focus:border-marque focus:outline-none"
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Équipe</span>
        <ListeChoix
          aria-label="Équipe"
          options={equipes}
          valeur={equipe}
          surChangement={(valeur) => appliquer({ equipe: valeur })}
          className="w-[14rem]"
        />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Société</span>
        <ListeChoix
          aria-label="Société"
          options={portees}
          valeur={portee}
          surChangement={(valeur) => appliquer({ portee: valeur })}
          className="w-[12rem]"
        />
      </div>
      {enCours ? <Loader2 aria-hidden className="mb-2.5 size-4 animate-spin text-marque-texte" /> : null}
    </div>
  );
}
