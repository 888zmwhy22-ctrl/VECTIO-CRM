/**
 * =============================================================================
 *  Les alertes du placement
 * =============================================================================
 *  Composant serveur : il ne reçoit que des données déjà calculées par
 *  `lireAlertes`. Il sert à l'écran des missions aujourd'hui, et aux tableaux
 *  de bord ensuite — d'où sa place dans `src/components` plutôt que dans une
 *  page.
 *
 *  PARTI PRIS : quand il n'y a rien à signaler, le bloc DISPARAÎT au lieu
 *  d'afficher trois « aucune alerte ». Un encart vide qu'on finit par ne plus
 *  regarder est pire qu'un encart absent.
 * =============================================================================
 */

import Link from "next/link";
import { AlarmClock, CalendarClock, UserMinus } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import type { AlertesPlacement } from "@/lib/services/alertes";
import { formaterDate, nomComplet } from "@/lib/utils";

export function BlocAlertes({ alertes }: { alertes: AlertesPlacement }) {
  if (alertes.total === 0) return null;

  const { demarragesEnRetard, finsProches, intercontrats } = alertes;

  return (
    <Carte className="border-attention/25">
      <EnTeteCarte
        titre={
          <span className="flex items-center gap-2">
            <AlarmClock className="size-4 text-attention" />
            Ce qui appelle une action
          </span>
        }
        sousTitre="Calculé à l'affichage : l'outil signale, vous décidez."
        className="border-attention/20"
      />

      <div className="divide-y divide-bordure">
        {demarragesEnRetard.map((mission) => (
          <LigneAlerte
            key={`retard-${mission.id}`}
            icone={<AlarmClock className="size-4 text-danger" />}
            href={`/missions/${mission.id}`}
            titre={`${nomComplet(mission.candidat.prenom, mission.candidat.nom)} chez ${mission.compte.nom}`}
            precision={`Démarrage prévu le ${formaterDate(mission.demarragePrevuLe)}, toujours sans D+.`}
            badge={
              <Badge ton="danger" petit>
                {mission.joursDeRetard} j de retard
              </Badge>
            }
          />
        ))}

        {finsProches.map((mission) => (
          <LigneAlerte
            key={`fin-${mission.id}`}
            icone={<CalendarClock className="size-4 text-attention" />}
            href={`/missions/${mission.id}`}
            titre={`${nomComplet(mission.candidat.prenom, mission.candidat.nom)} chez ${mission.compte.nom}`}
            precision={
              mission.depassee
                ? `Fin au ${formaterDate(mission.fin)} : la date est passée et la mission est toujours en cours.`
                : `Fin au ${formaterDate(mission.fin)}. Le renouvellement se négocie maintenant.`
            }
            badge={
              <Badge ton={mission.depassee ? "danger" : "attention"} petit>
                {mission.depassee ? "à clore" : `${mission.joursRestants} j`}
              </Badge>
            }
          />
        ))}

        {intercontrats.map((consultant) => (
          <LigneAlerte
            key={`inter-${consultant.id}`}
            icone={<UserMinus className="size-4 text-attention" />}
            href={`/consultants/${consultant.id}`}
            titre={nomComplet(consultant.prenom, consultant.nom)}
            precision={
              consultant.depuis
                ? `En intercontrat depuis le ${formaterDate(consultant.depuis)}.`
                : "Sans mission en cours."
            }
            badge={
              <Badge ton="attention" petit>
                {consultant.jours ? `${consultant.jours} j` : "intercontrat"}
              </Badge>
            }
          />
        ))}
      </div>
    </Carte>
  );
}

function LigneAlerte({
  icone,
  href,
  titre,
  precision,
  badge,
}: {
  icone: React.ReactNode;
  href: string;
  titre: string;
  precision: string;
  badge: React.ReactNode;
}) {
  return (
    <Link href={href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
      <span className="shrink-0">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-texte">{titre}</span>
        <span className="block truncate text-xs text-texte-doux">{precision}</span>
      </span>
      <span className="shrink-0">{badge}</span>
    </Link>
  );
}
