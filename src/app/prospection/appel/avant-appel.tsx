/**
 * « Avant d'appeler » (08/12/2026) : tentatives, trois derniers échanges et
 * dernier échange avec le compte, posés AVANT le numéro. Lu par
 * `lireAvantAppel` ; ce composant ne fait qu'afficher.
 */

import Link from "next/link";
import { format } from "date-fns";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { phraseTentatives } from "@/lib/avant-appel";
import type { AvantAppel } from "@/lib/services/avant-appel";

const jourCourt = (date: Date) => format(date, "dd/MM");

export function AvantAppelCarte({ contactId, avant }: { contactId: string; avant: AvantAppel }) {
  return (
    <section aria-label="Avant d'appeler" data-avant-appel="" className="flex flex-col gap-2 rounded-xl border border-bordure bg-surface-basse px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-bold text-texte">
          <History aria-hidden className="size-4 text-marque-texte" />
          <span data-tentatives={avant.tentatives.nombre}>{phraseTentatives(avant.tentatives, jourCourt)}</span>
        </span>
        {avant.echanges.length > 0 ? (
          <Link href={`/contacts/${contactId}#echanges`} className="text-xs font-semibold text-marque-texte hover:text-marque-texte-fort">
            Tout voir{avant.autresEchanges > 0 ? ` (${avant.echanges.length + avant.autresEchanges})` : ""}
          </Link>
        ) : null}
      </div>

      {avant.echanges.length === 0 ? (
        <p className="text-sm text-texte-doux">Aucun échange consigné avec ce contact.</p>
      ) : (
        <ul className="flex flex-col gap-1.5" data-derniers-echanges={avant.echanges.length}>
          {avant.echanges.map((echange) => (
            <li key={echange.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-texte">
              <span className="tabular-nums text-texte-doux">{jourCourt(echange.le)}</span>
              <span aria-hidden className="text-texte-faible">—</span>
              <span className="font-semibold">{echange.qui ?? "—"}</span>
              <Badge petit ton={echange.resultat.ton}>
                {echange.resultat.libelle}
              </Badge>
              {echange.note ? <span className="min-w-0 text-texte-doux">— {echange.note}</span> : null}
            </li>
          ))}
        </ul>
      )}

      {avant.compte ? (
        <p className="border-t border-bordure pt-2.5 text-sm text-texte" data-dernier-echange-compte="">
          <span className="font-semibold">Chez {avant.compte.nom} :</span>{" "}
          {avant.compte.interlocuteur ?? "un autre interlocuteur"},{" "}
          {avant.compte.echange.rendezVous
            ? `RDV le ${jourCourt(avant.compte.echange.le)}`
            : `${avant.compte.echange.resultat.libelle.toLowerCase()} le ${jourCourt(avant.compte.echange.le)}`}
          {avant.compte.par ? ` avec ${avant.compte.par}` : ""}
        </p>
      ) : null}
    </section>
  );
}
