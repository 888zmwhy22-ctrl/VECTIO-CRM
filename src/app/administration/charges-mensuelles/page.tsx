/**
 * =============================================================================
 *  Charges mensuelles (lot 17)
 * =============================================================================
 *  Deux montants par société et par mois — charges d'exploitation et
 *  amortissements — qui font l'EBITDA et l'EBIT de l'espace Finance. Saisis
 *  par les Founders (`SAISIR_FINANCE`) ; le Groupe n'en a pas à lui, il est la
 *  somme de ses sociétés. La barrière est dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireChargesDeLAnnee, peutSaisirFinance } from "@/lib/services/finance-saisie";
import { societesPorteusesDe } from "@/lib/services/societes";
import { LigneCharges } from "@/app/administration/charges-mensuelles/ligne-charges";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Charges mensuelles" };
export const dynamic = "force-dynamic";

const NOMS_MOIS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

type Parametres = { societe?: string | string[]; annee?: string | string[] };
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

export default async function PageChargesMensuelles({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const societes = await societesPorteusesDe(contexte);
  if (societes.length === 0) notFound();
  const demandee = premier(parametres.societe);
  const societe = societes.find((s) => s.code === demandee) ?? societes[0];
  const anneeDemandee = Number(premier(parametres.annee));
  const annee = Number.isInteger(anneeDemandee) && anneeDemandee >= 2000 && anneeDemandee <= 2100 ? anneeDemandee : new Date().getFullYear();

  const resultat = await lireChargesDeLAnnee({ entite: societe.code, annee }, contexte);
  if (!resultat.succes) notFound();
  const lectureSeule = !peutSaisirFinance(contexte);
  const adresse = (code: string, an: number) => `/administration/charges-mensuelles?societe=${encodeURIComponent(code)}&annee=${an}`;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Charges mensuelles" }]}
        titre="Charges mensuelles"
        sousTitre="Par société et par mois : ce qui fait l'EBITDA (marge − charges d'exploitation) et l'EBIT (EBITDA − amortissements) de l'espace Finance."
        actions={
          <BoutonLien href="/finance" taille="sm">
            Espace Finance
          </BoutonLien>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          {societes.map((s) => (
            <Link
              key={s.code}
              href={adresse(s.code, annee)}
              aria-current={s.code === societe.code ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                s.code === societe.code ? "border-marque bg-marque text-sur-marque" : "border-bordure bg-surface-haute text-texte hover:bg-survol",
              )}
            >
              {s.nom}
            </Link>
          ))}
          <span className="mx-2 h-5 w-px bg-bordure" aria-hidden />
          <BoutonLien href={adresse(societe.code, annee - 1)} taille="sm" aria-label="Année précédente">
            ← {annee - 1}
          </BoutonLien>
          <span className="px-1 text-sm font-semibold text-texte">{annee}</span>
          <BoutonLien href={adresse(societe.code, annee + 1)} taille="sm" aria-label="Année suivante">
            {annee + 1} →
          </BoutonLien>
        </div>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={`${societe.nom} · ${annee}`}
            sousTitre={
              lectureSeule
                ? "En lecture seule. « — » : mois non saisi, inconnu et jamais compté zéro."
                : "Un mois vide reprend les montants du précédent : vérifiez, puis enregistrez. Un champ vide reste inconnu, jamais zéro."
            }
          />
          <div className="divide-y divide-bordure">
            {resultat.donnees.map((ligne, i) => (
              <LigneCharges
                key={`${societe.code}-${ligne.mois}`}
                entite={societe.code}
                mois={ligne.mois}
                libelleMois={NOMS_MOIS[i]}
                chargesExploitationCentimes={ligne.chargesExploitationCentimes}
                amortissementsCentimes={ligne.amortissementsCentimes}
                reprise={ligne.reprise}
                premiere={i === 0}
                lectureSeule={lectureSeule}
              />
            ))}
          </div>
        </Carte>
      </div>
    </>
  );
}
