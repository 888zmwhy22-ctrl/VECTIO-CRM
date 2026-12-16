"use client";

/**
 * =============================================================================
 *  La liste des gens à appeler, « comme un tableau Excel » (09/12/2026)
 * =============================================================================
 *  Une ligne par personne : nom, poste, entreprise, téléphone, dernier
 *  résultat, tentatives, date de relance. La ligne en cours est surlignée ;
 *  un clic sur une ligne la charge (c'est un lien : l'adresse reste la
 *  session, `contact=` en plus) ; les appelés du jour sont grisés avec leur
 *  résultat. LA LISTE DÉFILE SEULE : la page, elle, ne bouge pas.
 *
 *  Les lignes viennent de `decrireLignesAppel`, dans l'ordre de la session
 *  (relances du jour, puis jamais appelés, puis les autres).
 * =============================================================================
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { ISSUES_APPEL, libelle } from "@/lib/referentiels";
import { cn } from "@/lib/utils";

export type LigneListeAppel = {
  id: string;
  nom: string;
  poste: string | null;
  entreprise: string | null;
  telephone: string | null;
  dernierResultat: string | null;
  dernierResultatFlunter: string | null;
  tentatives: number;
  /** ISO : traverse la frontière serveur → client sans surprise. */
  relanceLe: string | null;
  appeleAujourdhui: string | null;
  /** Founders (09/12/2026) : le collègue à qui ce contact est réservé. */
  reservePar: string | null;
  /**
   * Revenu au pool mais déjà échangé (16/12/2026) : qui, et la date (ISO) du
   * dernier vrai échange. Vide pour un jamais-contacté.
   */
  dejaContacte: { par: string; le: string } | null;
  href: string;
};

const TON_ISSUE = new Map<string, (typeof ISSUES_APPEL)[number]["ton"]>(ISSUES_APPEL.map((issue) => [issue.valeur, issue.ton]));

function BadgeResultat({ issue }: { issue: string | null }) {
  if (!issue) return <span className="text-texte-faible">—</span>;
  // « Rappeler le… » se lisait comme une date de relance dans la colonne
  // voisine (09/12/2026) : la liste dit « À rappeler », la date est à droite.
  const texte = issue === "RAPPELER" ? "À rappeler" : libelle(ISSUES_APPEL, issue).replace("…", "");
  return (
    <Badge petit ton={TON_ISSUE.get(issue) ?? "neutre"}>
      {texte}
    </Badge>
  );
}

/**
 * LA DATE DE RELANCE PRÉVUE, ET RIEN D'AUTRE (09/12/2026) : « Aujourd'hui »,
 * « 12/12 », en gras quand l'échéance est passée ; vide sans relance. Le
 * dernier résultat a sa propre colonne.
 */
function Relance({ le }: { le: string | null }) {
  if (!le) return <span aria-label="Aucune relance prévue" />;
  const date = new Date(le);
  const aujourdhui = format(new Date(), "yyyy-MM-dd");
  const jour = format(date, "yyyy-MM-dd");
  const texte = jour === aujourdhui ? "Aujourd'hui" : format(date, "dd/MM");
  return <span className={cn("tabular-nums", jour <= aujourdhui ? "font-bold text-attention" : "text-texte")}>{texte}</span>;
}

export function ListeAppel({
  lignes,
  courantId,
  tronquee,
}: {
  lignes: LigneListeAppel[];
  courantId: string | null;
  tronquee: boolean;
}) {
  const router = useRouter();
  const courante = useRef<HTMLTableRowElement>(null);

  // La ligne en cours reste visible : la liste défile jusqu'à elle, sans
  // jamais faire défiler la page (`block: "nearest"`).
  useEffect(() => {
    courante.current?.scrollIntoView({ block: "nearest" });
  }, [courantId]);

  if (lignes.length === 0) {
    return <p className="px-4 py-6 text-sm text-texte-doux">Personne dans cette sélection.</p>;
  }

  return (
    <table className="w-full table-fixed border-collapse text-sm" data-liste-appel={lignes.length}>
      <thead className="sticky top-0 z-10 bg-surface-haute text-left text-xs font-semibold text-texte-doux">
        <tr className="border-b border-bordure">
          <th className="w-[40%] px-3 py-2">Nom · poste · entreprise</th>
          <th className="w-[21%] px-2 py-2">Téléphone</th>
          <th className="w-[19%] px-2 py-2">Dernier résultat</th>
          <th className="w-[8%] px-1 py-2 text-right" title="Tentatives d'appel">
            Tent.
          </th>
          <th className="w-[12%] px-2 py-2" title="Date de la relance prévue">
            Relance
          </th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((ligne) => {
          const enCours = ligne.id === courantId;
          const appele = ligne.appeleAujourdhui !== null;
          return (
            <tr
              key={ligne.id}
              ref={enCours ? courante : undefined}
              data-ligne-appel={ligne.id}
              data-en-cours={enCours ? "" : undefined}
              data-appele-aujourdhui={ligne.appeleAujourdhui ?? undefined}
              aria-current={enCours ? "true" : undefined}
              onClick={() => router.push(ligne.href, { scroll: false })}
              className={cn(
                "cursor-pointer border-b border-bordure/60 align-middle",
                enCours ? "bg-marque/15 shadow-[inset_3px_0_0_var(--color-marque)]" : "hover:bg-surface-haute",
                appele && !enCours && "text-texte-faible",
              )}
            >
              <td className="px-3 py-1.5" title={[ligne.poste, ligne.entreprise].filter(Boolean).join(" · ") || undefined}>
                <Link
                  href={ligne.href}
                  scroll={false}
                  className={cn("block truncate font-semibold", appele && !enCours ? "text-texte-doux" : "text-texte", "hover:text-marque-texte")}
                >
                  {ligne.nom}
                </Link>
                {ligne.reservePar ? (
                  <span data-reserve-par={ligne.reservePar} className="mt-0.5 block">
                    <Badge petit ton="attention" title={`Réservé par ${ligne.reservePar}`}>
                      Réservé · {ligne.reservePar}
                    </Badge>
                  </span>
                ) : null}
                {ligne.dejaContacte ? (
                  <span data-deja-contacte={ligne.dejaContacte.par} className="mt-0.5 block min-w-0">
                    {/* Tenu dans sa cellule, sur deux lignes au besoin : la date est
                        l'information utile, elle ne se coupe pas. */}
                    <Badge
                      petit
                      ton="info"
                      className="max-w-full rounded-lg whitespace-normal leading-snug"
                      title={`Déjà contacté par ${ligne.dejaContacte.par} · dernier échange le ${format(new Date(ligne.dejaContacte.le), "dd/MM/yyyy")}`}
                    >
                      <span>
                        Déjà contacté par {ligne.dejaContacte.par} · dernier échange le {format(new Date(ligne.dejaContacte.le), "dd/MM")}
                      </span>
                    </Badge>
                  </span>
                ) : null}
                {/* Le poste et l'entreprise sous le nom : à 1 280 px, sept colonnes
                    côte à côte coupaient chacune au milieu d'un mot. */}
                <span className="block truncate text-xs text-texte-doux">
                  {[ligne.poste, ligne.entreprise].filter(Boolean).join(" · ") || "—"}
                </span>
              </td>
              <td className="truncate px-2 py-2 tabular-nums">{ligne.telephone ?? "—"}</td>
              <td className="truncate px-2 py-2">
                {!ligne.appeleAujourdhui && ligne.dernierResultatFlunter ? (
                  // Le résultat Flunter tel quel (10/12/2026) : plus riche que
                  // les issues du Mode appel, il ne se ramène pas à elles.
                  <span data-resultat-flunter="">
                    <Badge petit ton={TON_ISSUE.get(ligne.dernierResultat ?? "") ?? "neutre"} title="Résultat Flunter">
                      {ligne.dernierResultatFlunter}
                    </Badge>
                  </span>
                ) : (
                  <BadgeResultat issue={ligne.appeleAujourdhui ?? ligne.dernierResultat} />
                )}
              </td>
              <td className="px-1 py-2 text-right tabular-nums">{ligne.tentatives}</td>
              <td className="truncate px-2 py-2" data-colonne-relance="">
                <Relance le={ligne.relanceLe} />
              </td>
            </tr>
          );
        })}
      </tbody>
      {tronquee ? (
        <tfoot>
          <tr>
            <td colSpan={5} className="px-3 py-2 text-xs text-texte-doux">
              Les 500 premières lignes sont affichées : affinez la sélection pour voir la suite.
            </td>
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}
