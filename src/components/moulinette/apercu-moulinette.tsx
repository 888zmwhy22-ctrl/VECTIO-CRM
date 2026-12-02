"use client";

/**
 * =============================================================================
 *  L'aperçu de la moulinette sur une fiche (lot « Moulinette TJM »)
 * =============================================================================
 *  Sur la fiche d'un candidat ou d'un consultant, et sur la carte d'un
 *  positionnement : ce que la personne COÛTE par jour, le TARIF DE RÉFÉRENCE
 *  qui tient l'objectif de marge, et la MARGE du prix de vente saisi.
 *
 *  La base (salaire, proposition, prétention ou TJM) est choisie par le
 *  SERVICE, qui applique la règle 19 : l'écran nomme toujours d'où vient le
 *  chiffre, et dit quand le salaire est réservé. Le calcul est celui de la
 *  fenêtre (`src/lib/moulinette.ts`), sur les paramètres en vigueur.
 * =============================================================================
 */

import { useEffect, useState } from "react";
import { Calculator, Loader2 } from "lucide-react";
import { baseMoulinette } from "@/app/moulinette/actions";
import { lireMontantCentimes, lireTauxCentiemes } from "@/lib/finance/valeurs";
import { euros, pourcent } from "@/lib/baremes";
import { coutFreelance, coutSalarie, margeBrute, objectifParDefaut, tarifDeReference, type BaseMoulinette, type OrigineBase } from "@/lib/moulinette";
import { RAISONS_COUT_INCONNU } from "@/lib/cout-employeur";
import { ouvrirMoulinette } from "@/components/moulinette/fenetre-moulinette";
import { cn } from "@/lib/utils";

const ORIGINES: Record<OrigineBase, string> = {
  SALAIRE: "son salaire",
  PROPOSITION: "le salaire proposé à la Propal",
  PRETENTION: "sa prétention salariale",
  TJM_PROPOSE: "le TJM proposé",
  TJM_PRETENTION: "sa prétention en TJM",
};

type Etat = { phase: "chargement" } | { phase: "fermee" } | { phase: "prete"; base: BaseMoulinette };

export function ApercuMoulinette({
  candidatId,
  prixVente,
  compact = false,
}: {
  candidatId: string;
  /** Le prix de vente déjà connu (TJM vendu d'un positionnement), en euros tapés. */
  prixVente?: string;
  compact?: boolean;
}) {
  const [etat, setEtat] = useState<Etat>({ phase: "chargement" });
  const [prixSaisi, setPrixSaisi] = useState("");
  const [objectifSaisi, setObjectifSaisi] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    baseMoulinette(candidatId).then((lu) => {
      if (annule) return;
      setEtat(lu.ouverte ? { phase: "prete", base: lu } : { phase: "fermee" });
    });
    return () => {
      annule = true;
    };
  }, [candidatId]);

  // Fonction éteinte ou fiche invisible : l'aperçu n'existe pas.
  if (etat.phase === "fermee") return null;
  if (etat.phase === "chargement") {
    return (
      <p className={cn("flex items-center gap-2 text-xs text-texte-doux", !compact && "px-5 py-3")}>
        <Loader2 aria-hidden className="size-3.5 animate-spin" /> Moulinette…
      </p>
    );
  }

  const { base, paiement, parametres, salaireReserve } = etat.base;
  const conteneur = cn("text-xs text-texte-doux", !compact && "px-5 py-3");
  if (!paiement) return <p className={conteneur}>Moulinette : statut recherché inconnu, salarié ou freelance ?</p>;
  if (!base) {
    return (
      <p className={conteneur}>
        Moulinette : {paiement === "SALAIRE" ? "aucun salaire, proposition ou prétention" : "aucun TJM"} à partir duquel calculer.
        {salaireReserve ? " Le salaire est réservé à qui voit les coûts." : ""}
      </p>
    );
  }
  if (paiement === "SALAIRE" && !parametres) {
    return <p className={conteneur}>Moulinette : aucun paramètre financier en vigueur.</p>;
  }

  const cout = paiement === "SALAIRE" ? coutSalarie(base.centimes, parametres) : coutFreelance(base.centimes);
  if (!cout.connu) return <p className={conteneur}>Moulinette : {RAISONS_COUT_INCONNU[cout.raison]}.</p>;

  const defaut = parametres ? objectifParDefaut(parametres, paiement) : { mode: "POURCENT" as const, centiemes: paiement === "SALAIRE" ? 4000 : 2500 };
  const objectifCentiemes =
    objectifSaisi !== null ? (lireTauxCentiemes(objectifSaisi) ?? null) : defaut.mode === "POURCENT" ? defaut.centiemes : null;
  const tarif = objectifCentiemes !== null ? tarifDeReference(cout.centimes, { mode: "POURCENT", centiemes: objectifCentiemes }) : null;
  const prixTexte = prixVente ?? prixSaisi;
  const prix = prixTexte.trim() === "" ? null : lireMontantCentimes(prixTexte);
  const marge = prix !== null ? margeBrute(prix, cout.centimes) : null;

  return (
    <div className={cn("space-y-1.5", !compact && "px-5 py-3")}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-texte">
        <Calculator aria-hidden className="size-3.5 self-center text-marque-texte" />
        <span>
          Coût <strong className="tabular-nums">{euros(cout.centimes)} / j</strong>
        </span>
        <span className="text-texte-faible">·</span>
        <span>
          Tarif de référence{" "}
          <strong className="tabular-nums">{tarif !== null ? `${euros(tarif)} / j` : "—"}</strong>
        </span>
        {marge ? (
          <>
            <span className="text-texte-faible">·</span>
            <span className={marge.centimes < 0 ? "text-danger" : undefined}>
              Marge <strong className="tabular-nums">{marge.pourcentCentiemes !== null ? pourcent(marge.pourcentCentiemes) : "—"}</strong> (
              {euros(marge.centimes)} / j)
            </span>
          </>
        ) : null}
      </p>
      <p className="text-xs text-texte-faible">
        Calculé sur {ORIGINES[base.origine]}
        {salaireReserve ? " — le salaire, réservé à qui voit les coûts, n'est pas utilisé" : ""}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-texte-doux">
          Objectif
          <input
            inputMode="decimal"
            value={objectifSaisi ?? (defaut.mode === "POURCENT" ? String(defaut.centiemes / 100).replace(".", ",") : "")}
            onChange={(e) => setObjectifSaisi(e.target.value)}
            className="h-7 w-14 rounded-md border border-attention/40 bg-attention-doux px-1.5 text-xs text-texte focus:border-focus focus:outline-none"
          />
          % du prix
        </label>
        {prixVente === undefined ? (
          <label className="flex items-center gap-1.5 text-xs text-texte-doux">
            Prix de vente
            <input
              inputMode="decimal"
              value={prixSaisi}
              onChange={(e) => setPrixSaisi(e.target.value)}
              className="h-7 w-20 rounded-md border border-attention/40 bg-attention-doux px-1.5 text-xs text-texte focus:border-focus focus:outline-none"
            />
            € / j
          </label>
        ) : null}
        <button type="button" onClick={ouvrirMoulinette} className="text-xs font-semibold text-marque-texte hover:underline">
          Ouvrir la moulinette
        </button>
      </div>
    </div>
  );
}
