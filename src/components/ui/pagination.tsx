/**
 * Pagination. Composant serveur : il ne fait que produire des liens, et c'est
 * la navigation Next.js qui recharge la page avec le bon paramètre.
 */

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, formaterNombre } from "@/lib/utils";

export function Pagination({
  page,
  nombrePages,
  total,
  parPage,
  /** Paramètres d'URL courants, à conserver lors du changement de page. */
  parametres,
}: {
  page: number;
  nombrePages: number;
  total: number;
  parPage: number;
  parametres: Record<string, string | undefined>;
}) {
  function lienVers(pageCible: number) {
    const suivants = new URLSearchParams();
    for (const [cle, valeur] of Object.entries(parametres)) {
      if (valeur) suivants.set(cle, valeur);
    }
    if (pageCible > 1) suivants.set("page", String(pageCible));
    else suivants.delete("page");
    const chaine = suivants.toString();
    return chaine ? `?${chaine}` : "?";
  }

  const premier = total === 0 ? 0 : (page - 1) * parPage + 1;
  const dernier = Math.min(page * parPage, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bordure px-5 py-3">
      <p className="text-xs text-texte-doux tabular-nums">
        {total === 0 ? (
          "Aucun résultat"
        ) : (
          <>
            <span className="text-texte">{formaterNombre(premier)}</span>–
            <span className="text-texte">{formaterNombre(dernier)}</span> sur{" "}
            <span className="text-texte">{formaterNombre(total)}</span>
          </>
        )}
      </p>

      {nombrePages > 1 ? (
        <div className="flex items-center gap-1.5">
          <LienPage href={lienVers(page - 1)} desactive={page <= 1} libelle="Page précédente">
            <ChevronLeft className="size-4" />
          </LienPage>
          <span className="px-2 text-xs text-texte-doux tabular-nums">
            Page <span className="text-texte">{page}</span> / {nombrePages}
          </span>
          <LienPage
            href={lienVers(page + 1)}
            desactive={page >= nombrePages}
            libelle="Page suivante"
          >
            <ChevronRight className="size-4" />
          </LienPage>
        </div>
      ) : null}
    </div>
  );
}

function LienPage({
  href,
  desactive,
  libelle,
  children,
}: {
  href: string;
  desactive: boolean;
  libelle: string;
  children: React.ReactNode;
}) {
  const classes =
    "inline-flex size-8 items-center justify-center rounded-lg border border-bordure transition-colors";

  if (desactive) {
    return (
      <span
        aria-disabled="true"
        className={cn(classes, "cursor-not-allowed text-texte-faible/40")}
      >
        {children}
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-label={libelle}
      scroll={false}
      className={cn(classes, "text-texte-doux hover:bg-surface-haute hover:text-texte")}
    >
      {children}
    </Link>
  );
}
