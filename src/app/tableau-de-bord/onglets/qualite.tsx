/**
 * =============================================================================
 *  Tableau de bord › Qualité (lot « Qualité ISO 9001 », Q4 — 6.2, 9.1.3)
 * =============================================================================
 *  Les indicateurs qualité du périmètre de qui regarde, sur un trimestre ou
 *  une année, face à SES objectifs qualité. Les chiffres viennent du seul
 *  service qui les calcule (`lireTableauQualite`, règle 21). Les entretiens de
 *  parcours en retard ne sont qu'un NOMBRE ici ; la liste nominative suit la
 *  visibilité des bilans (« Bilans et entretiens »).
 * =============================================================================
 */

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { fonctionActive } from "@/lib/interrupteurs";
import { clePeriode, libellePeriode, periodePrecedente } from "@/lib/periodes";
import { objectifQualiteTenu } from "@/lib/qualite";
import { INDICATEURS_OBJECTIF, lireReferentiel, sensIndicateur } from "@/lib/referentiels";
import { formaterValeurIndicateur } from "@/lib/rythme";
import { listerDossiersRh } from "@/lib/services/competences";
import { lireTableauQualite, valeurPourObjectif, type MesuresQualite } from "@/lib/services/indicateurs-qualite";
import { aLaPermission } from "@/lib/services/droits";
import { lireSaisiesQualiteEnRetard } from "@/lib/services/indicateurs-mgt";
import type { Contexte } from "@/lib/services/contexte";

/**
 * LOT D : l'ancien onglet « Qualité » est devenu une SECTION de l'onglet
 * « Alertes », pour qui lit les indicateurs (`voitLesIndicateursQualite`).
 * Les liens vers le registre ne s'offrent qu'à qui pilote la qualité : les
 * Founders lisent les indicateurs, ils n'ouvrent pas le registre (règle 55).
 */
export async function IndicateursQualite({
  parametres,
  adresse,
  contexte,
}: {
  parametres: { echelle?: string; periode?: string };
  adresse: string;
  contexte: Contexte;
}) {
  const echelle = parametres.echelle === "ANNEE" ? "ANNEE" : "TRIMESTRE";
  const resultat = await lireTableauQualite({ echelle, periode: parametres.periode }, contexte);
  if (!resultat.succes) return null;
  const pilote = aLaPermission(contexte, "QUALITE_PILOTER");
  const saisiesEnAttente = await lireSaisiesQualiteEnRetard(contexte);
  const { mesures, objectifs, periode } = resultat.donnees;

  const dossiers = fonctionActive("BILANS_RH") ? await listerDossiersRh(contexte) : null;
  const entretiensEnRetard = dossiers?.succes
    ? dossiers.donnees.filter((ligne) => ligne.echeance && !ligne.echeance.manque && ligne.echeance.enRetard).length
    : null;
  const bilansEnRetard = dossiers?.succes ? dossiers.donnees.filter((ligne) => ligne.bilan?.enRetard).length : null;

  const maintenant = new Date();
  const trimestre = clePeriode(maintenant, "TRIMESTRE");
  const trimestrePrecedent = periodePrecedente(trimestre, "TRIMESTRE");
  const annee = clePeriode(maintenant, "ANNEE");
  const lien = (e: string, p: string) => `${adresse}&echelle=${e}&periode=${p}#qualite`;
  const choix = [
    { libelle: "Ce trimestre", echelle: "TRIMESTRE", periode: trimestre },
    { libelle: "Trimestre précédent", echelle: "TRIMESTRE", periode: trimestrePrecedent },
    { libelle: "Cette année", echelle: "ANNEE", periode: annee },
  ];

  const indicateurs = INDICATEURS_OBJECTIF.filter((i) => "qualite" in i && i.qualite);

  return (
    <section id="qualite" aria-label="Indicateurs qualité" className="scroll-mt-24 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-texte">Indicateurs qualité ISO 9001</h2>
        <p className="text-sm text-texte-doux">
          {objectifs
            ? "Les indicateurs qualité de votre périmètre (ISO 9001, 6.2 et 9.1.3), face à vos objectifs qualité."
            : "Les indicateurs qualité de votre périmètre (ISO 9001, 6.2 et 9.1.3)."}
        </p>
        {/* 09/12/2026 : le tableau complet MGT-TAB-001, ses 41 indicateurs et son export. */}
        <Link href="/qualite/indicateurs" className="mt-1 inline-block text-sm font-semibold text-marque-texte hover:underline" data-lien-indicateurs-mgt>
          Ouvrir le tableau des indicateurs qualité (MGT-TAB-001) →
        </Link>
        {saisiesEnAttente ? (
          <p className="mt-2 rounded-lg border border-bordure bg-attention-doux px-3 py-2 text-sm text-texte" data-alerte-saisie-qualite>
            {saisiesEnAttente.manquantes} chiffre(s) du mois {saisiesEnAttente.mois} à saisir
            {saisiesEnAttente.enRetard ? " — délai dépassé" : ` avant le ${saisiesEnAttente.limite.toLocaleDateString("fr-FR")}`}.{" "}
            <Link href={`/qualite/indicateurs?mois=${saisiesEnAttente.mois}#saisie`} className="font-semibold text-marque-texte hover:underline">
              Saisir
            </Link>
          </p>
        ) : null}
      </div>
      <div className="space-y-6">
        <nav aria-label="Période" className="flex flex-wrap items-center gap-2 text-sm">
          {choix.map((option) => (
            <Link
              key={option.libelle}
              href={lien(option.echelle, option.periode)}
              aria-current={option.echelle === echelle && option.periode === periode ? "page" : undefined}
              className={
                option.echelle === echelle && option.periode === periode
                  ? "rounded-full border border-marque bg-marque px-3 py-1 text-sur-marque"
                  : "rounded-full border border-bordure px-3 py-1 text-texte-doux hover:text-texte"
              }
            >
              {option.libelle}
            </Link>
          ))}
          <span className="text-texte-faible">· {libellePeriode(periode, echelle)}</span>
        </nav>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {indicateurs.map((indicateur) => {
            const valeur = valeurPourObjectif(mesures, indicateur.valeur);
            // Objectifs null : le jugement est un conseil de direction (lot 11c, C5).
            const cible = objectifs?.[indicateur.valeur] ?? null;
            const tenu = cible !== null ? objectifQualiteTenu(valeur, cible, sensIndicateur(indicateur.valeur)) : null;
            return (
              <Carte key={indicateur.valeur} className="space-y-2 p-4">
                <p className="text-xs font-semibold tracking-wider text-texte-doux uppercase">{indicateur.libelle}</p>
                <p className="text-chiffre text-texte tabular-nums">{valeur === null ? "—" : formaterValeurIndicateur(indicateur.unite, valeur)}</p>
                <p className="text-xs text-texte-doux">{detail(indicateur.valeur, mesures)}</p>
                {cible !== null ? (
                  <Badge ton={tenu === null ? "neutre" : tenu ? "succes" : "danger"} petit>
                    Objectif {sensIndicateur(indicateur.valeur) === "PLUS_BAS" ? "≤" : "≥"} {formaterValeurIndicateur(indicateur.unite, cible)}
                    {tenu === null ? "" : tenu ? " · tenu" : " · non tenu"}
                  </Badge>
                ) : objectifs ? (
                  <p className="text-xs text-texte-faible">Aucun objectif fixé sur la période.</p>
                ) : null}
              </Carte>
            );
          })}
          <Carte className="space-y-2 p-4">
            <p className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Points de suivi en retard</p>
            <p className="text-chiffre text-texte tabular-nums">{mesures.pointsSuiviEnRetard}</p>
            <p className="text-xs text-texte-doux">Aujourd&apos;hui, sur les missions en cours du périmètre.</p>
          </Carte>
          {entretiensEnRetard !== null ? (
            <Carte className="space-y-2 p-4">
              <p className="text-xs font-semibold tracking-wider text-texte-doux uppercase">Entretiens de parcours en retard</p>
              <p className="text-chiffre text-texte tabular-nums">{entretiensEnRetard}</p>
              <p className="text-xs text-texte-doux">
                Et {bilansEnRetard ?? 0} bilan(s) annuel(s) en retard.{" "}
                <Link href="/rh" className="text-marque-texte hover:text-marque-texte-fort">
                  Bilans et entretiens
                </Link>
              </p>
            </Carte>
          ) : null}
        </div>

        {pilote ? (
        <Carte>
          <EnTeteCarte titre="Aller plus loin" />
          <ul className="space-y-1 px-5 py-4 text-sm">
            <li>
              <Link href="/qualite/reclamations" className="text-marque-texte hover:text-marque-texte-fort">
                Registre des réclamations
              </Link>
            </li>
            <li>
              <Link href="/pilotage/objectifs" className="text-marque-texte hover:text-marque-texte-fort">
                Fixer les objectifs qualité
              </Link>{" "}
              <span className="text-texte-faible">— au trimestre ou à l&apos;année</span>
            </li>
            {fonctionActive("BIBLIOTHEQUE_DOCUMENTAIRE") ? (
              <li>
                <Link href="/bibliotheque" className="text-marque-texte hover:text-marque-texte-fort">
                  Bibliothèque documentaire
                </Link>{" "}
                <span className="text-texte-faible">— modèles en vigueur et documents rangés</span>
              </li>
            ) : null}
          </ul>
        </Carte>
        ) : null}
      </div>
    </section>
  );
}

function detail(indicateur: string, mesures: MesuresQualite): string {
  switch (indicateur) {
    case "QUALITE_SATISFACTION":
      return `${mesures.reponses} réponse(s) sur la période.`;
    case "QUALITE_RENOUVELLEMENT":
      return `${mesures.missionsAEcheance} mission(s) arrivée(s) à échéance.`;
    case "QUALITE_DELAI_CV":
      return `Médiane sur ${mesures.besoinsServis} besoin(s) ; ${mesures.besoinsEnAttente} sans CV encore${mesures.besoinsNonMesurables > 0 ? ` ; ${mesures.besoinsNonMesurables} saisi(s) après leur premier CV, non comptés` : ""}.`;
    case "QUALITE_RECLAMATIONS_OUVERTES":
      return "Non closes à la fin de la période.";
    case "QUALITE_ACTIONS_EN_RETARD":
      return "Échéance passée, pas encore faites.";
    default:
      return lireReferentiel(INDICATEURS_OBJECTIF, indicateur).libelle;
  }
}
