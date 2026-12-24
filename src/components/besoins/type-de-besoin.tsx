/**
 * Le TYPE d'un besoin, montré partout où l'on pourrait se tromper
 * (décision de Louis du 24/12/2026, `src/lib/choix-type-besoin.ts`) : les deux
 * cartes du choix, et le bandeau permanent en tête de chaque formulaire et de
 * chaque fiche. Une prestation est bleue (la marque), un recrutement doré :
 * deux jetons de la charte (règle 1), le texte garde ses jetons AA.
 */

import Link from "next/link";
import { Briefcase, Handshake } from "lucide-react";
import { DESCRIPTION_DES_TYPES, type TypeDeBesoin } from "@/lib/choix-type-besoin";
import { cn } from "@/lib/utils";

const HABILLAGE: Record<TypeDeBesoin, { cadre: string; icone: string; Icone: typeof Briefcase }> = {
  prestation: { cadre: "border-marque bg-marque-doux", icone: "text-marque-texte", Icone: Briefcase },
  recrutement: { cadre: "border-dore bg-dore-doux", icone: "text-dore-texte", Icone: Handshake },
};

/** Le bandeau en tête d'un formulaire ou d'une fiche : il nomme le type, il ne le change pas. */
export function BandeauTypeBesoin({ type, className }: { type: TypeDeBesoin; className?: string }) {
  const { cadre, icone, Icone } = HABILLAGE[type];
  const description = DESCRIPTION_DES_TYPES[type];
  return (
    <div
      role="note"
      data-type-besoin={type}
      className={cn("flex items-start gap-3 rounded-xl border-2 px-4 py-3", cadre, className)}
    >
      <Icone aria-hidden className={cn("mt-0.5 size-5 shrink-0", icone)} />
      <div className="min-w-0">
        <p className="text-sm font-extrabold tracking-wide text-texte uppercase">{description.bandeau}</p>
        <p className="text-xs text-texte">
          {description.cEstQuoi} {description.ceQueCaFait}
        </p>
      </div>
    </div>
  );
}

/** Une des deux grandes cartes du choix : rien n'est coché, on clique l'une ou l'autre. */
export function CarteTypeBesoin({ type, href }: { type: TypeDeBesoin; href: string }) {
  const { cadre, icone, Icone } = HABILLAGE[type];
  const description = DESCRIPTION_DES_TYPES[type];
  return (
    <Link
      href={href}
      data-choix-type={type}
      className={cn(
        "group flex flex-col gap-3 rounded-2xl border-2 p-6 transition-shadow hover:shadow-md focus-visible:shadow-md",
        cadre,
      )}
    >
      <span className="flex items-center gap-3">
        <Icone aria-hidden className={cn("size-7 shrink-0", icone)} />
        <span className="text-titre leading-none font-extrabold text-texte">{description.titre}</span>
      </span>
      <span className="space-y-1">
        <span className="block text-xs font-semibold tracking-wide text-texte-doux uppercase">C&apos;est quoi</span>
        <span className="block text-sm text-texte">{description.cEstQuoi}</span>
      </span>
      <span className="space-y-1">
        <span className="block text-xs font-semibold tracking-wide text-texte-doux uppercase">Ce que ça fait</span>
        <span className="block text-sm text-texte">{description.ceQueCaFait}</span>
      </span>
      <span className="mt-auto text-sm font-semibold text-texte group-hover:underline">
        Choisir « {description.titre} » →
      </span>
    </Link>
  );
}
