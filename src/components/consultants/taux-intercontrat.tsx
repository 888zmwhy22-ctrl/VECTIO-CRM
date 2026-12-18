/**
 * Le taux d'intercontrat, en POURCENTAGE (décision de Louis du 19/12/2026) :
 * le sien en grand, puis le groupe et chaque société. Une donnée RH, sans
 * aucun montant (règle 55). Au-delà du seuil de vigilance, le chiffre passe en
 * danger — un jeton de couleur, jamais une couleur en dur (règle 1).
 *
 * Le lien mène à la liste filtrée « intercontrat », qui suit le vivier : les
 * personnes de son périmètre y sont nommées, ailleurs seul l'agrégat existe.
 */

import Link from "next/link";
import { UserMinus } from "lucide-react";
import { CADRE_CARTE_CHIFFRE } from "@/components/ui/carte-chiffre";
import { cn } from "@/lib/utils";
import { SEUIL_VIGILANCE_INTERCONTRAT, tonDuTauxIntercontrat } from "@/lib/intercontrat";
import type { EffectifConsultants, TauxIntercontrat } from "@/lib/services/consultants";

function Taux({ cle, effectif, grand = false }: { cle: string; effectif: EffectifConsultants; grand?: boolean }) {
  const ton = tonDuTauxIntercontrat(effectif.tauxIntercontrat);
  return (
    <span
      data-taux-intercontrat={cle}
      data-ton={ton}
      title={`${effectif.enIntercontrat} salarié(s) sans mission sur ${effectif.salaries}`}
      className={cn("tabular-nums", grand ? "text-chiffre font-extrabold tracking-tight" : "font-semibold", ton === "danger" ? "text-danger" : "text-texte")}
    >
      {effectif.salaries === 0 ? "—" : `${effectif.tauxIntercontrat} %`}
    </span>
  );
}

export function TauxIntercontratCarte({ taux }: { taux: TauxIntercontrat }) {
  return (
    <Link
      href="/consultants?disponibilite=intercontrat"
      data-export-chiffre="Taux d'intercontrat"
      data-export-valeur={taux.groupe.tauxIntercontrat}
      data-export-unite="%"
      data-export-precision="groupe"
      className={cn(CADRE_CARTE_CHIFFRE, "group block transition-colors hover:border-bordure-forte hover:bg-surface-haute")}
    >
      <div className="flex items-start justify-between">
        <p className="label-vectio">Intercontrat</p>
        <span className="flex size-8 items-center justify-center rounded-lg border border-bordure text-texte-doux">
          <UserMinus className="size-4" strokeWidth={2} />
        </span>
      </div>
      <p className="mt-3 text-texte">
        <span className="text-sm text-texte-doux">Toi : </span>
        <Taux cle="soi" effectif={taux.soi} grand />
      </p>
      <p className="mt-1 text-sm text-texte-doux">
        Groupe : <Taux cle="groupe" effectif={taux.groupe} />
        {taux.parSociete.map((ligne) => (
          <span key={ligne.societe}>
            {" · "}
            {ligne.societeNom} : <Taux cle={ligne.societe} effectif={ligne.effectif} />
          </span>
        ))}
      </p>
      <p className="mt-1 text-xs text-texte-doux">
        Part des salariés sans mission aujourd&apos;hui · vigilance au-delà de {SEUIL_VIGILANCE_INTERCONTRAT} %
      </p>
    </Link>
  );
}
