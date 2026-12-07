"use client";

/**
 * LOT « FINANCE AU JOUR ET HNO » — les heures non ouvrées d'une mission :
 * une majoration par type (samedi, dimanche ou férié, nuit, astreinte), côté
 * vente et côté achat, choisie dans une LISTE — aucun texte libre, sauf le
 * montant d'un forfait fixe. Tout est facultatif. Le service vérifie le droit
 * de modifier la mission, la permission du TJM (vente) et celle des coûts
 * (achat), et journalise (règle 15) ; l'écran transmet.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { enregistrerConditionsHno } from "@/app/missions/actions";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton } from "@/components/ui/primitives";
import { COTES_HNO, POURCENTAGES_HNO, TYPES_HNO, UNITES_ASTREINTE } from "@/lib/referentiels";

export type MajorationAffichee = { cote: string; type: string; mode: string; valeur: number };

/** Une cellule : « AUCUNE », « P:25 » (+25 %) ou « MONTANT » (forfait saisi à côté). */
const OPTIONS_MAJORATION: OptionChoix[] = [
  { valeur: "AUCUNE", libelle: "Aucune" },
  ...POURCENTAGES_HNO.map((p) => ({ valeur: `P:${p}`, libelle: `+${p} %` })),
  { valeur: "MONTANT", libelle: "Montant fixe (€)" },
];

const OPTIONS_ASTREINTES: OptionChoix[] = [
  { valeur: "0", libelle: "Aucune planifiée" },
  ...Array.from({ length: 31 }, (_, i) => ({ valeur: String(i + 1), libelle: String(i + 1) })),
];

type Cellule = { choix: string; montant: string };

function celluleDe(majoration: MajorationAffichee | undefined): Cellule {
  if (!majoration || majoration.mode === "AUCUNE") return { choix: "AUCUNE", montant: "" };
  if (majoration.mode === "POURCENT") return { choix: `P:${majoration.valeur / 100}`, montant: "" };
  return { choix: "MONTANT", montant: String(majoration.valeur / 100).replace(".", ",") };
}

export function ConditionsHno({
  missionId,
  majorations,
  uniteAstreinte,
  astreintesPlanifiees,
  voitAchat,
  peutVente,
  peutAchat,
}: {
  missionId: string;
  majorations: readonly MajorationAffichee[];
  uniteAstreinte: string;
  astreintesPlanifiees: number | null;
  voitAchat: boolean;
  peutVente: boolean;
  peutAchat: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const cotes = COTES_HNO.filter((c) => c.valeur === "VENTE" || voitAchat);
  const [cellules, setCellules] = useState<Record<string, Cellule>>(() =>
    Object.fromEntries(
      cotes.flatMap((c) =>
        TYPES_HNO.map((t) => [
          `${c.valeur}:${t.valeur}`,
          celluleDe(majorations.find((m) => m.cote === c.valeur && m.type === t.valeur)),
        ]),
      ),
    ),
  );
  const [unite, setUnite] = useState(uniteAstreinte);
  const [planifiees, setPlanifiees] = useState(String(astreintesPlanifiees ?? 0));

  function changer(cle: string, partiel: Partial<Cellule>) {
    setCellules((avant) => ({ ...avant, [cle]: { ...avant[cle], ...partiel } }));
  }

  function enregistrer() {
    setMessage(null);
    const lignes = Object.entries(cellules).map(([cle, cellule]) => {
      const [cote, type] = cle.split(":");
      if (cellule.choix.startsWith("P:")) return { cote, type, mode: "POURCENT", valeur: cellule.choix.slice(2) };
      if (cellule.choix === "MONTANT") return { cote, type, mode: "MONTANT", valeur: cellule.montant };
      return { cote, type, mode: "AUCUNE", valeur: "" };
    });
    demarrer(async () => {
      const resultat = await enregistrerConditionsHno(missionId, {
        uniteAstreinte: unite,
        astreintesPlanifiees: planifiees,
        majorations: lignes,
      });
      setMessage(resultat.succes ? { ok: true, texte: "Conditions HNO enregistrées." } : { ok: false, texte: resultat.message });
      if (resultat.succes) router.refresh();
    });
  }

  return (
    <div className="space-y-4 p-5" data-conditions-hno>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-texte-faible">
              <th className="pb-2 pr-3 font-medium">Type</th>
              {cotes.map((c) => (
                <th key={c.valeur} className="pb-2 pr-3 font-medium">
                  {c.libelle}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TYPES_HNO.map((t) => (
              <tr key={t.valeur} className="border-t border-bordure">
                <td className="py-2 pr-3 text-texte">
                  {t.libelle}
                  {t.valeur === "NUIT" ? (
                    <span className="block text-xs text-texte-faible">par heure, sur le tarif horaire</span>
                  ) : t.valeur === "ASTREINTE" ? (
                    <span className="block text-xs text-texte-faible">% du TJM ou forfait</span>
                  ) : null}
                </td>
                {cotes.map((c) => {
                  const cle = `${c.valeur}:${t.valeur}`;
                  const modifiable = c.valeur === "VENTE" ? peutVente : peutAchat;
                  const cellule = cellules[cle];
                  return (
                    <td key={cle} className="py-2 pr-3 align-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <ListeChoix
                          aria-label={`${t.libelle} — ${c.libelle}`}
                          options={OPTIONS_MAJORATION}
                          valeur={cellule.choix}
                          surChangement={(choix) => changer(cle, { choix })}
                          desactive={!modifiable || enCours}
                          className="w-40"
                        />
                        {cellule.choix === "MONTANT" ? (
                          <input
                            inputMode="decimal"
                            aria-label={`Montant ${t.libelle} — ${c.libelle} (€)`}
                            value={cellule.montant}
                            placeholder="80"
                            disabled={!modifiable || enCours}
                            onChange={(e) => changer(cle, { montant: e.target.value })}
                            className="h-9 w-24 rounded-md border border-bordure bg-surface-haute px-2 text-right tabular-nums text-texte outline-none focus:border-marque"
                          />
                        ) : null}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs text-texte-doux">
          Astreinte comptée
          <ListeChoix
            aria-label="Astreinte comptée"
            options={UNITES_ASTREINTE}
            valeur={unite}
            surChangement={setUnite}
            desactive={enCours}
            className="w-40"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-texte-doux">
          Astreintes planifiées par mois
          <ListeChoix
            aria-label="Astreintes planifiées par mois"
            options={OPTIONS_ASTREINTES}
            valeur={planifiees}
            surChangement={setPlanifiees}
            desactive={enCours}
            className="w-44"
          />
        </label>
        <Bouton variante="principal" onClick={enregistrer} disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Enregistrer
        </Bouton>
      </div>
      <p className="text-xs text-texte-faible">
        Le prévisionnel ne compte que les jours ouvrés et les astreintes planifiées ; samedis,
        dimanches, fériés et nuits n&apos;entrent qu&apos;avec le CRA réel.
      </p>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-succes" : "text-sm text-danger"}>
          {message.texte}
        </p>
      ) : null}
    </div>
  );
}
