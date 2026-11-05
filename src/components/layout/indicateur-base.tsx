/**
 * =============================================================================
 *  « Base réelle » / « Base démo » — en permanence, en bas à droite
 * =============================================================================
 *  Le poste porte deux bases et l'écran est le même : sans ce repère, on
 *  saisit un vrai rendez-vous dans la démo, ou l'on « essaie un import » dans
 *  la base qui partira en production. Discret, parce qu'il est là tout le
 *  temps ; jamais masquable, pour la même raison que le bandeau « voir comme »
 *  — un rappel qu'on peut fermer finit fermé.
 *
 *  `pointer-events-none` : il ne recouvre aucun clic. En ligne, il n'existe
 *  pas (`lireBaseActive` rend `null`).
 * =============================================================================
 */

import { Database } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { IdentiteDeBase } from "@/lib/garde-base-reelle";

const LIBELLES: Record<IdentiteDeBase["nature"], string> = {
  reelle: "Base réelle",
  demo: "Base démo",
  test: "Base de test",
  autre: "Base",
};

export function IndicateurBase({ base }: { base: IdentiteDeBase }) {
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-40">
      <Badge
        petit
        ton={base.nature === "reelle" ? "danger" : "neutre"}
        title={`Base de données : ${base.nom}`}
        className="bg-surface-basse/90 backdrop-blur-sm"
      >
        <Database className="size-3" />
        {base.nature === "autre" ? `Base ${base.nom}` : LIBELLES[base.nature]}
      </Badge>
    </div>
  );
}
