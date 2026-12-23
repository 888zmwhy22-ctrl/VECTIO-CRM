/**
 * =============================================================================
 *  La Finance de chacun (lot C, décision de Louis du 08/12/2026)
 * =============================================================================
 *  OUVERTE À TOUS : le chiffre d'affaires ESTIMÉ de son périmètre — missions,
 *  TJM vendu, jours facturables, HNO facturées —, mois par mois et sur l'année,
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
import { BoutonLien } from "@/components/ui/primitives";
import { CADRE_CARTE_CHIFFRE, CarteChiffre, TitreSection } from "@/components/ui/carte-chiffre";
import { Briefcase, Euro, Handshake } from "lucide-react";
import { cn } from "@/lib/utils";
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
        sousTitre={`Le chiffre d'affaires estimé de votre périmètre en ${ca.annee} : missions, TJM vendu, jours facturables et HNO facturées.`}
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
        {/* Le langage des cartes Missions (décision de Louis du 10/12/2026). */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CarteChiffre
            libelle={`CA estimé ${ca.annee}`}
            icone={Euro}
            ton="marque"
            valeur={<span data-export-chiffre="CA estimé">≈ {montant(ca.caCentimes)}</span>}
            precision={
              ca.repliJoursOuvres
                ? "Jours ouvrés × TJM vendu, plus les HNO facturées — « jours facturables par an » non saisis (Paramètres financiers)."
                : "Jours facturables × TJM vendu, plus les HNO facturées."
            }
            data-carte-ca-estime
            data-repli-jours-ouvres={ca.repliJoursOuvres ? "" : undefined}
          />
          <CarteChiffre
            libelle="Missions comptées"
            icone={Briefcase}
            ton="neutre"
            valeur={ca.missions}
            precision={
              ca.missionsSansFin > 0
                ? `Dont ${ca.missionsSansFin} sans fin connue, comptée${ca.missionsSansFin > 1 ? "s" : ""} jusqu'au 31 décembre.`
                : "Toutes ont une fin connue."
            }
          />
          {/* 23/12/2026 : le CA RECRUTEMENT — les fees des recrutements chez un
              client conclus dans l'année. Une source DISTINCTE : jamais dans le
              CA estimé des missions, jamais lue dans les factures. */}
          <CarteChiffre
            libelle={`CA recrutement ${ca.annee}`}
            icone={Handshake}
            ton="neutre"
            valeur={<span data-export-chiffre="CA recrutement" data-ca-recrutement={ca.caRecrutementCentimes}>{montant(ca.caRecrutementCentimes)}</span>}
            precision={
              ca.recrutementsConclus > 0
                ? `${ca.recrutementsConclus} recrutement${ca.recrutementsConclus > 1 ? "s" : ""} chez un client, fee payé en une fois — à part du CA des missions.`
                : "Aucun recrutement chez un client conclu cette année."
            }
          />
        </div>

        <section className={cn(CADRE_CARTE_CHIFFRE, "space-y-3")}>
          <TitreSection>Chiffre d&apos;affaires estimé, mois par mois</TitreSection>
          <CourbeFinance points={points} unite="centimes" titre={`Chiffre d'affaires estimé ${ca.annee}, mois par mois`} seulPrevu="CA estimé" />
        </section>

        <section className={cn(CADRE_CARTE_CHIFFRE, "overflow-hidden p-0")}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bordure text-left">
                <th className="label-vectio px-5 py-3">Mois</th>
                <th className="label-vectio px-5 py-3 text-right">CA estimé</th>
              </tr>
            </thead>
            <tbody>
              {ca.mois.map((ligne) => (
                <tr key={ligne.mois} className="h-11 border-b border-bordure last:border-0 hover:bg-survol/50">
                  <td className="px-5 text-texte">
                    {NOMS_DES_MOIS[ligne.mois - 1]} {ca.annee}
                  </td>
                  <td className="px-5 text-right text-texte italic tabular-nums" data-estime>
                    ≈ {montant(ligne.caCentimes)}
                  </td>
                </tr>
              ))}
              <tr className="h-11 bg-surface-basse font-semibold">
                <td className="px-5 text-texte">Année {ca.annee}</td>
                <td className="px-5 text-right text-texte italic tabular-nums">≈ {montant(ca.caCentimes)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
