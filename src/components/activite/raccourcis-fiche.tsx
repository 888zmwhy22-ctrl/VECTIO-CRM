/**
 * =============================================================================
 *  Raccourcis d'une fiche compte ou contact (lot 10h)
 * =============================================================================
 *  « Mes échanges » et « Demandes d'accès » ont quitté le menu
 *  (règle 34). Ils se rattachent à un compte ou à un contact : c'est donc sur
 *  ces fiches qu'on les retrouve, en plus de la bulle d'actions et de ⌘K.
 * =============================================================================
 */

import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";

export function RaccourcisFiche({ acces = false }: { acces?: boolean }) {
  const liens = [
    ...(acces ? [{ href: "/acces", libelle: "Demandes d'accès aux comptes", icone: KeyRound }] : []),
  ];
  if (liens.length === 0) return null;
  return (
    <Carte>
      <EnTeteCarte titre="Aller plus loin" />
      <ul className="border-t border-bordure">
        {liens.map(({ href, libelle, icone: Icone }) => (
          <li key={href} className="border-b border-bordure last:border-b-0">
            <Link
              href={href}
              className="flex items-center gap-3 px-5 py-3 text-sm text-texte-doux transition-colors hover:text-texte"
            >
              <Icone className="size-4 shrink-0 text-marque-texte" />
              <span className="flex-1">{libelle}</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </li>
        ))}
      </ul>
    </Carte>
  );
}
