"use client";

/**
 * L'aperçu de la conversion : une ligne par personne et indicateur. Le
 * bouton n'écrit qu'après une confirmation — la conversion ne se défait pas.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { Bouton, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ApercuConversion as Apercu } from "@/lib/services/conversion-objectifs";
import { convertirObjectifs } from "@/app/administration/pilotage/actions";

export function ApercuConversion({ apercu }: { apercu: Apercu }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [confirme, setConfirme] = useState(false);
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function convertir() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await convertirObjectifs();
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Conversion faite." }
          : { ton: "danger", texte: resultat.message },
      );
      setConfirme(false);
      router.refresh();
    });
  }

  if (apercu.lignes.length === 0) {
    return (
      <Carte>
        <EtatVide titre="Aucun objectif à convertir" description="L'ancienne table ne contient aucun objectif actif." rienAFaire />
      </Carte>
    );
  }

  return (
    <Carte>
      <EnTeteCarte
        titre={
          apercu.convertisLe
            ? `Conversion faite le ${new Date(apercu.convertisLe).toLocaleString("fr-FR")}`
            : `${apercu.lignes.length} objectif${apercu.lignes.length > 1 ? "s" : ""} à convertir`
        }
        sousTitre={
          apercu.convertisLe
            ? "Le tableau rappelle ce qui a été converti. La conversion ne se refait pas."
            : `Vérifiez l'avant et l'après. ${apercu.conflits} valeur${apercu.conflits > 1 ? "s" : ""} écartée${apercu.conflits > 1 ? "s" : ""}, listée${apercu.conflits > 1 ? "s" : ""} ligne par ligne. En cas de conflit, l'objectif hebdo gagne.`
        }
        action={
          apercu.convertisLe ? undefined : confirme ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-texte-doux">Elle ne se défait pas.</span>
              <Bouton type="button" taille="sm" variante="principal" disabled={enCours} onClick={convertir}>
                {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Confirmer la conversion
              </Bouton>
              <Bouton type="button" taille="sm" disabled={enCours} onClick={() => setConfirme(false)}>
                Annuler
              </Bouton>
            </div>
          ) : (
            <Bouton type="button" taille="sm" variante="principal" onClick={() => setConfirme(true)}>
              Convertir
            </Bouton>
          )
        }
      />
      {message ? (
        <p
          role={message.ton === "danger" ? "alert" : "status"}
          className={cn("border-b border-bordure px-5 py-2.5 text-xs", message.ton === "danger" ? "text-danger" : "text-succes")}
        >
          {message.texte}
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-bordure text-left text-xs font-medium tracking-wide text-texte-faible uppercase">
              <th className="px-4 py-2">Personne · indicateur</th>
              <th className="px-3 py-2">Avant (repris tel quel)</th>
              <th className="px-3 py-2">Suite de l&apos;année</th>
              <th className="px-3 py-2 text-right">Ce mois-ci</th>
              <th className="px-3 py-2 text-right">Mois suivant</th>
              <th className="px-3 py-2 text-right">Année</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure align-top">
            {apercu.lignes.map((ligne) => (
              <tr key={`${ligne.personne}-${ligne.indicateur}`}>
                <td className="px-4 py-2">
                  <span className="font-medium text-texte">{ligne.personne}</span>
                  <span className="block text-xs text-texte-faible">{ligne.libelleIndicateur}</span>
                  {ligne.apres.identique === true ? (
                    <span className="block text-xs text-succes">passé identique</span>
                  ) : ligne.apres.identique === false ? (
                    <span className="block text-xs text-danger">passé différent — à signaler</span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-xs text-texte-doux">
                  {ligne.avant.length > 0 ? ligne.avant.map((texte) => <p key={texte}>{texte}</p>) : "—"}
                  {ligne.ecartes.map((texte) => (
                    <p key={texte} className="mt-1 flex gap-1 text-attention">
                      <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                      Écarté : {texte}
                    </p>
                  ))}
                  {ligne.anneesDejaSaisies.length > 0 ? (
                    <p className="mt-1 text-texte-faible">
                      Déjà saisi dans le nouveau modèle pour {ligne.anneesDejaSaisies.join(", ")} : laissé tel quel.
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-xs text-texte-doux">{ligne.suite ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{ligne.apres.moisCourant}</td>
                <td className="px-3 py-2 text-right tabular-nums">{ligne.apres.moisSuivant}</td>
                <td className="px-3 py-2 text-right tabular-nums">{ligne.apres.annee}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Carte>
  );
}
