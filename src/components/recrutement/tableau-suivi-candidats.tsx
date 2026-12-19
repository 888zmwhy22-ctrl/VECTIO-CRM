"use client";

/**
 * LE SUIVI DES CANDIDATS (19/12/2026, retours de Sophie) : un tableau dense,
 * une ligne par candidat, présenté comme « Rendez-vous à confirmer » du
 * tableau de bord. Un clic sur la ligne ouvre la fiche. Tout ce qu'il montre
 * vient de `listerSuiviCandidats` (vivier, tri, dernier entretien, issue) :
 * il n'a rien à calculer.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { TonBadge } from "@/lib/referentiels";
import { Carte } from "@/components/ui/primitives";
import { signalerNavigation } from "@/components/layout/barre-navigation";
import { cn, formaterDate } from "@/lib/utils";

export type LigneSuivi = {
  id: string;
  nom: string;
  etape: { libelle: string; ton: TonBadge };
  dernierEntretien: { le: Date; niveau: number; par: string | null } | null;
  suiviPar: string | null;
  source: string;
  disponibleLe: Date | null;
  issue: { libelle: string; ton: TonBadge } | null;
};

export type ColonneTriable = "nom" | "etape" | "entretien" | "dispo" | "source";

export function TableauSuiviCandidats({
  lignes,
  total,
  titre = "Suivi des candidats",
  voirTout,
  tris,
}: {
  lignes: LigneSuivi[];
  total: number;
  titre?: string;
  /** Sur le tableau de bord : le lien vers le tableau entier. */
  voirTout?: string;
  /** Sur la page : l'adresse de chaque tri, et le tri en cours. */
  tris?: { href: Record<ColonneTriable, string>; actuel: ColonneTriable; croissant: boolean };
}) {
  const router = useRouter();
  const enTete = (libelle: string, colonne?: ColonneTriable) => {
    if (!tris || !colonne) return libelle;
    const actif = tris.actuel === colonne;
    return (
      <Link href={tris.href[colonne]} className="inline-flex items-center gap-1 hover:text-texte" data-tri-suivi={colonne} aria-sort={actif ? (tris.croissant ? "ascending" : "descending") : undefined}>
        {libelle}
        {actif ? tris.croissant ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden /> : null}
      </Link>
    );
  };
  return (
    <Carte aria-label={titre} data-suivi-candidats="" className="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-bordure px-4 py-3">
        <UsersRound className="h-4 w-4 text-marque-texte" aria-hidden />
        <h3 className="text-sm font-semibold text-texte">{titre}</h3>
        <span className="text-xs text-texte-doux" data-suivi-total={total}>
          {total} candidat{total > 1 ? "s" : ""}
        </span>
        {voirTout ? (
          <Link href={voirTout} className="ml-auto text-xs font-semibold text-marque-texte hover:underline" data-suivi-voir-tout="">
            Voir tout le suivi
          </Link>
        ) : null}
      </div>
      {lignes.length === 0 ? (
        <p className="px-4 py-3 text-sm text-texte-doux">Aucun candidat ne correspond.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bordure text-left text-xs font-semibold text-texte-doux">
                <th className="px-4 py-2">{enTete("Nom", "nom")}</th>
                <th className="px-3 py-2">{enTete("Étape", "etape")}</th>
                <th className="px-3 py-2">{enTete("Dernier entretien", "entretien")}</th>
                <th className="px-3 py-2">Suivi / rencontré par</th>
                <th className="px-3 py-2">{enTete("Source", "source")}</th>
                <th className="px-3 py-2">{enTete("Disponibilité", "dispo")}</th>
                <th className="px-4 py-2">Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bordure">
              {lignes.map((ligne) => (
                <tr
                  key={ligne.id}
                  data-suivi-ligne={ligne.id}
                  className="cursor-pointer hover:bg-surface-basse"
                  onClick={() => {
                    signalerNavigation();
                    router.push(`/candidats/${ligne.id}`);
                  }}
                >
                  <td className="px-4 py-2 font-medium text-texte">
                    <Link href={`/candidats/${ligne.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-marque-texte">
                      {ligne.nom}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <Badge ton={ligne.etape.ton} petit>
                      {ligne.etape.libelle}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-texte-doux" data-suivi-entretien="">
                    {ligne.dernierEntretien ? `EC${ligne.dernierEntretien.niveau} · ${formaterDate(ligne.dernierEntretien.le)}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-texte-doux">
                    {ligne.suiviPar ?? "—"}
                    {ligne.dernierEntretien?.par && ligne.dernierEntretien.par !== ligne.suiviPar ? (
                      <span className="block text-xs text-texte-faible">rencontré par {ligne.dernierEntretien.par}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-texte-doux">{ligne.source}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-texte-doux">{ligne.disponibleLe ? formaterDate(ligne.disponibleLe) : "—"}</td>
                  <td className={cn("px-4 py-2")}>
                    {ligne.issue ? (
                      <Badge ton={ligne.issue.ton} petit>
                        {ligne.issue.libelle}
                      </Badge>
                    ) : (
                      <span className="text-texte-faible">En cours</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Carte>
  );
}
