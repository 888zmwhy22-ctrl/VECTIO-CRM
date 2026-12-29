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
import { cn } from "@/lib/utils";
import type { PretentionSuivi } from "@/lib/suivi-candidats";

/**
 * DES LIGNES DENSES, COMME « RENDEZ-VOUS À CONFIRMER » (audit du 19/12/2026) :
 * une ligne de tableau tient sur UNE ligne de texte — aucune cellule ne passe
 * à la ligne (`CELLULE`), un nom ou une source trop longs se coupent avec
 * leur texte entier au survol, et les dates sont courtes (« 30/12/26 »).
 * Avant, la carte du tableau de bord faisait trois lignes par candidat.
 */
const CELLULE = "whitespace-nowrap px-1.5 py-1.5";
/** Un en-tête peut passer à la ligne (« Suivi / rencontré par ») : ce sont les LIGNES qui restent denses. */
const ENTETE = "px-1.5 py-1.5 align-bottom leading-tight";
const dateCourte = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }).format(date);

export type LigneSuivi = {
  id: string;
  nom: string;
  etape: { libelle: string; ton: TonBadge };
  dernierEntretien: { le: Date; niveau: number; par: string | null } | null;
  suiviPar: string | null;
  source: string;
  disponibleLe: Date | null;
  /** Vrai quand la date vient d'un délai (« ≈ »). */
  disponibiliteApproximative: boolean;
  issue: { libelle: string; ton: TonBadge } | null;
  /** Le métier du candidat (`titre`), 21/12/2026. */
  poste: string | null;
  /** Déjà masquée par le service pour qui ne la voit pas (règle 55). */
  pretention: PretentionSuivi;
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
                <th className={cn(ENTETE, "pl-3")}>{enTete("Nom", "nom")}</th>
                <th className={ENTETE}>Poste</th>
                <th className={ENTETE}>{enTete("Étape", "etape")}</th>
                <th className={ENTETE}>{enTete("Dernier entretien", "entretien")}</th>
                <th className={ENTETE}>Suivi / rencontré par</th>
                <th className={ENTETE}>{enTete("Source", "source")}</th>
                <th className={ENTETE}>{enTete("Dispo", "dispo")}</th>
                <th className={ENTETE}>Prétention</th>
                <th className={cn(ENTETE, "pr-3")}>Issue</th>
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
                  <td className={cn(CELLULE, "pl-3 font-medium text-texte")}>
                    <Link
                      href={`/candidats/${ligne.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block max-w-[8rem] truncate hover:text-marque-texte"
                      title={ligne.nom}
                    >
                      {ligne.nom}
                    </Link>
                  </td>
                  <td className={cn(CELLULE, "text-texte-doux")} title={ligne.poste ?? undefined} data-suivi-poste="">
                    <span className="block max-w-[6.5rem] truncate">{ligne.poste ?? "—"}</span>
                  </td>
                  <td className={CELLULE}>
                    <Badge ton={ligne.etape.ton} petit>
                      {ligne.etape.libelle}
                    </Badge>
                  </td>
                  <td className={cn(CELLULE, "text-texte-doux")} data-suivi-entretien="">
                    {ligne.dernierEntretien ? `EC${ligne.dernierEntretien.niveau} · ${dateCourte(ligne.dernierEntretien.le)}` : "—"}
                  </td>
                  {(() => {
                    // « rencontré par » sur la MÊME ligne, seulement s'il diffère de qui suit.
                    const rencontre =
                      ligne.dernierEntretien?.par && ligne.dernierEntretien.par !== ligne.suiviPar ? ligne.dernierEntretien.par : null;
                    const texte = `${ligne.suiviPar ?? "—"}${rencontre ? ` / ${rencontre}` : ""}`;
                    return (
                      <td className={cn(CELLULE, "text-texte-doux")} title={rencontre ? `Suivi par ${ligne.suiviPar ?? "personne"}, rencontré par ${rencontre}` : undefined}>
                        <span className="block max-w-[6.5rem] truncate">{texte}</span>
                      </td>
                    );
                  })()}
                  <td className={cn(CELLULE, "text-texte-doux")} title={ligne.source}>
                    <span className="block max-w-[5rem] truncate">{ligne.source}</span>
                  </td>
                  <td className={cn(CELLULE, "text-texte-doux")}>{ligne.disponibleLe ? `${ligne.disponibiliteApproximative ? "≈ " : ""}${dateCourte(ligne.disponibleLe)}` : "—"}</td>
                  <CellulePretention pretention={ligne.pretention} />
                  <td className={cn(CELLULE, "pr-3")}>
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

/**
 * La prétention : l'étiquette du contrat (CDI, Freelance, Porté…), puis le
 * montant — ou « réservé » quand le service l'a masquée, « — » quand elle
 * manque. L'écran ne décide rien : il lit ce que le service a laissé.
 */
function CellulePretention({ pretention }: { pretention: PretentionSuivi }) {
  return (
    <td className={cn(CELLULE, "text-texte-doux")} data-suivi-pretention={pretention.etat}>
      {pretention.etiquette ? <span className="mr-1 text-xs font-semibold text-texte-doux">{pretention.etiquette}</span> : null}
      {pretention.etat === "VISIBLE" ? (
        <span className="tabular-nums text-texte">{pretention.texte}</span>
      ) : pretention.etat === "RESERVEE" ? (
        <span className="italic">réservé</span>
      ) : (
        "—"
      )}
    </td>
  );
}
