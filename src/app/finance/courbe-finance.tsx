"use client";

/**
 * La courbe de l'espace Finance (Finance v2) : un indicateur, trois traits.
 * « Prévu » en tirets (calculé depuis le CRM), « Réel » en trait plein
 * (factures et CRA saisis, Qonto / Payfit le jour où ils sont allumés) et,
 * depuis le lot « Finance au jour et HNO », « Estimé (CRA théorique) » en
 * pointillés serrés là où aucun CRA réel n'existe encore. Rien au-delà
 * d'aujourd'hui : le serveur envoie `null`, et la courbe s'interrompt au lieu
 * de plonger à zéro.
 *
 * L'écran ne calcule rien (règle 21) : il reçoit des centimes (ou des
 * pourcentages) et ne fait que les diviser pour l'affichage (règle 27). Les
 * couleurs sont des JETONS de `globals.css` (règle 1), lus par `var()` ; le
 * tiret distingue les deux traits sans la couleur.
 */

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type PointCourbe = { libelle: string; prevu: number | null; reel: number | null; estime: number | null };

const COULEUR_PREVU = "var(--color-texte-doux)";
const COULEUR_REEL = "var(--color-marque-texte)";

/** Une valeur exacte, pour le survol : au centime près. */
function exacte(valeur: number, unite: "centimes" | "pourcent"): string {
  if (unite === "pourcent") return `${valeur} %`;
  return `${(valeur / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** Une graduation d'axe : courte (« 120 k€ »), l'exact est au survol. */
function graduation(valeur: number, unite: "centimes" | "pourcent"): string {
  if (unite === "pourcent") return `${valeur} %`;
  const euros = valeur / 100;
  if (Math.abs(euros) >= 1_000_000) return `${(euros / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M€`;
  if (Math.abs(euros) >= 1_000) return `${Math.round(euros / 1_000).toLocaleString("fr-FR")} k€`;
  return `${Math.round(euros).toLocaleString("fr-FR")} €`;
}

type EntreeSurvol = { dataKey?: string | number; value?: number | string | null };

function Survol({
  active,
  label,
  payload,
  unite,
  seulPrevu,
}: {
  seulPrevu?: string;
  active?: boolean;
  label?: string | number;
  payload?: readonly EntreeSurvol[];
  unite: "centimes" | "pourcent";
}) {
  if (!active || !payload || payload.length === 0) return null;
  const valeurDe = (cle: string) => {
    const valeur = payload.find((p) => p.dataKey === cle)?.value;
    return typeof valeur === "number" ? exacte(valeur, unite) : "—";
  };
  if (seulPrevu) {
    return (
      <div className="rounded-lg border border-bordure bg-surface-haute px-3 py-2 text-xs text-texte shadow-md">
        <p className="mb-1 font-semibold">{label}</p>
        <p className="flex items-center gap-2">
          <span className="inline-block w-4 border-t-2 border-marque-texte" aria-hidden />
          {seulPrevu} <span className="ml-auto pl-3 tabular-nums">{valeurDe("prevu")}</span>
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-bordure bg-surface-haute px-3 py-2 text-xs text-texte shadow-md">
      <p className="mb-1 font-semibold">{label}</p>
      <p className="flex items-center gap-2">
        <span className="inline-block w-4 border-t-2 border-dashed border-texte-doux" aria-hidden />
        Prévu <span className="ml-auto pl-3 tabular-nums">{valeurDe("prevu")}</span>
      </p>
      {valeurDe("reel") === "—" && valeurDe("estime") !== "—" ? (
        <p className="flex items-center gap-2">
          <span className="inline-block w-4 border-t-2 border-dotted border-marque-texte" aria-hidden />
          À date (estimé) <span className="ml-auto pl-3 tabular-nums">{valeurDe("estime")}</span>
        </p>
      ) : (
        <p className="flex items-center gap-2">
          <span className="inline-block w-4 border-t-2 border-marque-texte" aria-hidden />
          Réel <span className="ml-auto pl-3 tabular-nums">{valeurDe("reel")}</span>
        </p>
      )}
    </div>
  );
}

export function CourbeFinance({
  points,
  unite,
  titre,
  indicative = false,
  seulPrevu,
}: {
  points: PointCourbe[];
  unite: "centimes" | "pourcent";
  /** Finance indicative (08/12/2026) : aucun réel saisi, la ligne « Réel » ne se montre pas. */
  indicative?: boolean;
  /** Le nom accessible du graphique, lu par les lecteurs d'écran. */
  titre: string;
  /**
   * Lot C : la Finance de chacun n'a qu'une courbe, le CA estimé. Renseigné,
   * c'est son nom, et ni « Réel » ni « À date » ne s'affichent.
   */
  seulPrevu?: string;
}) {
  const unSeulPoint = points.length === 1;
  return (
    <div className="h-72 w-full [&_.recharts-text]:text-xs" role="img" aria-label={titre} data-courbe-finance>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
          <CartesianGrid stroke="var(--color-bordure)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="libelle"
            tick={{ fill: "var(--color-texte-doux)" }}
            tickLine={false}
            axisLine={{ stroke: "var(--color-bordure)" }}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tick={{ fill: "var(--color-texte-doux)" }}
            tickLine={false}
            axisLine={false}
            width={64}
            tickFormatter={(valeur: number) => graduation(valeur, unite)}
          />
          <Tooltip
            cursor={{ stroke: "var(--color-bordure)", strokeWidth: 1 }}
            content={(props) => (
              <Survol
                active={props.active}
                label={props.label as string | number | undefined}
                payload={props.payload as readonly EntreeSurvol[] | undefined}
                unite={unite}
                seulPrevu={seulPrevu}
              />
            )}
          />
          {seulPrevu ? null : <Legend
            verticalAlign="top"
            align="right"
            height={28}
            iconType="plainline"
            formatter={(valeur: string) => <span className="text-xs text-texte">{valeur}</span>}
          />}
          <Line
            name={seulPrevu ?? "Prévu"}
            type="monotone"
            dataKey="prevu"
            // Une seule série (la Finance de chacun) : le trait plein de la
            // marque, avec ses points ; sinon le tiret gris du « Prévu ».
            stroke={seulPrevu ? COULEUR_REEL : COULEUR_PREVU}
            strokeWidth={seulPrevu ? 2.5 : 2}
            strokeDasharray={seulPrevu ? undefined : "6 4"}
            dot={seulPrevu || unSeulPoint ? { r: 3, fill: "var(--color-surface)", strokeWidth: 2 } : false}
            activeDot={{ r: 4, stroke: "var(--color-surface)", strokeWidth: 2 }}
            isAnimationActive={false}
            connectNulls={false}
          />
          {indicative || seulPrevu ? null : <Line
            name="Réel"
            type="monotone"
            dataKey="reel"
            stroke={COULEUR_REEL}
            strokeWidth={2}
            dot={unSeulPoint ? { r: 4 } : false}
            activeDot={{ r: 4, stroke: "var(--color-surface)", strokeWidth: 2 }}
            isAnimationActive={false}
            connectNulls={false}
          />}
          {seulPrevu ? null : <Line
            name="À date (estimé)"
            type="monotone"
            dataKey="estime"
            stroke={COULEUR_REEL}
            strokeWidth={2}
            strokeDasharray="2 3"
            dot={unSeulPoint ? { r: 4 } : false}
            activeDot={{ r: 4, stroke: "var(--color-surface)", strokeWidth: 2 }}
            isAnimationActive={false}
            connectNulls={false}
          />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
