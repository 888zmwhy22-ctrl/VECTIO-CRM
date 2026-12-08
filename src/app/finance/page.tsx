/**
 * =============================================================================
 *  La Finance de chacun (lot C, décision de Louis du 08/12/2026)
 * =============================================================================
 *  OUVERTE À TOUS : le chiffre d'affaires ESTIMÉ de son périmètre — missions,
 *  TJM vendu, jours ouvrés, HNO facturées —, mois par mois et sur l'année,
 *  avec sa courbe. Ni marge, ni coût, ni EBITDA : ils sont à la Direction
 *  (`/direction`, Founders seulement).
 *
 *  L'écran ne calcule rien (règle 21) : `lireCaEstime` relit le prévisionnel
 *  (`previsionMensuelle`). Il ne fait que diviser pour afficher (règle 27).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireCaEstime } from "@/lib/services/pilotage";
import { CourbeFinance, type PointCourbe } from "@/app/finance/courbe-finance";

export const metadata: Metadata = { title: "Finance" };
export const dynamic = "force-dynamic";

const NOMS_DES_MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

/** Un montant en euros entiers : on lit un ordre de grandeur, l'exact est au survol de la courbe. */
const montant = (centimes: number) => `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;

export default async function PageFinance({ searchParams }: { searchParams: Promise<{ annee?: string | string[] }> }) {
  const parametres = await searchParams;
  const brute = Array.isArray(parametres.annee) ? parametres.annee[0] : parametres.annee;
  const contexte = await contexteLecture();
  const resultat = await lireCaEstime({ annee: brute && /^\d{4}$/.test(brute) ? Number(brute) : null }, contexte);
  if (!resultat.succes) notFound();
  const ca = resultat.donnees;
  const anneeCourante = new Date().getFullYear();

  const points: PointCourbe[] = ca.mois.map((ligne) => ({
    libelle: NOMS_DES_MOIS[ligne.mois - 1].slice(0, 3) + ".",
    prevu: ligne.caCentimes,
    reel: null,
    estime: null,
  }));

  return (
    <>
      <EnTetePage
        titre="Finance"
        sousTitre={`Le chiffre d'affaires estimé de votre périmètre en ${ca.annee} : missions, TJM vendu, jours ouvrés et HNO facturées.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <BoutonLien href={`/finance?annee=${ca.annee - 1}`} taille="sm">
              ← {ca.annee - 1}
            </BoutonLien>
            {ca.annee !== anneeCourante ? (
              <BoutonLien href="/finance" taille="sm">
                Cette année
              </BoutonLien>
            ) : null}
            <BoutonLien href={`/finance?annee=${ca.annee + 1}`} taille="sm">
              {ca.annee + 1} →
            </BoutonLien>
          </div>
        }
      />

      <div className="space-y-6 p-4 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <Carte className="p-5">
            <p className="text-xs font-semibold tracking-wider text-texte-doux uppercase">CA estimé {ca.annee}</p>
            <p className="mt-1 text-chiffre text-texte tabular-nums" data-export-chiffre="CA estimé">
              ≈ {montant(ca.caCentimes)}
            </p>
            <p className="mt-1 text-xs text-texte-doux">Estimé : jours ouvrés × TJM vendu, plus les HNO facturées.</p>
          </Carte>
          <Carte className="p-5">
            <p className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Missions comptées</p>
            <p className="mt-1 text-chiffre text-texte tabular-nums">{ca.missions}</p>
            <p className="mt-1 text-xs text-texte-doux">
              {ca.missionsSansFin > 0
                ? `Dont ${ca.missionsSansFin} sans fin connue, comptée${ca.missionsSansFin > 1 ? "s" : ""} jusqu'au 31 décembre.`
                : "Toutes ont une fin connue."}
            </p>
          </Carte>
        </div>

        <Carte className="p-5">
          <p className="mb-2 text-sm font-semibold text-texte">Chiffre d&apos;affaires estimé, mois par mois</p>
          <CourbeFinance points={points} unite="centimes" titre={`Chiffre d'affaires estimé ${ca.annee}, mois par mois`} seulPrevu="CA estimé" />
        </Carte>

        <Carte className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bordure text-left text-xs text-texte-doux">
                <th className="px-5 py-2 font-semibold">Mois</th>
                <th className="px-5 py-2 text-right font-semibold">CA estimé</th>
              </tr>
            </thead>
            <tbody>
              {ca.mois.map((ligne) => (
                <tr key={ligne.mois} className="border-b border-bordure last:border-0">
                  <td className="px-5 py-2 text-texte">
                    {NOMS_DES_MOIS[ligne.mois - 1]} {ca.annee}
                  </td>
                  <td className="px-5 py-2 text-right text-texte italic tabular-nums" data-estime>
                    ≈ {montant(ligne.caCentimes)}
                  </td>
                </tr>
              ))}
              <tr className="bg-surface-basse font-semibold">
                <td className="px-5 py-2 text-texte">Année {ca.annee}</td>
                <td className="px-5 py-2 text-right text-texte italic tabular-nums">≈ {montant(ca.caCentimes)}</td>
              </tr>
            </tbody>
          </table>
        </Carte>
      </div>
    </>
  );
}
