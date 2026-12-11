/**
 * =============================================================================
 *  L'espace Finance (lot 17, Finance v2 du 07/12/2026)
 * =============================================================================
 *  UN SEUL ÉCRAN, LISIBLE D'UN COUP D'ŒIL (décision de Louis) : en haut, la
 *  société (ou le Groupe), la période et l'indicateur, puis la
 *  courbe ; puis le tableau, une ligne par période. Les CRA, factures et
 *  créances ne se saisissent plus (lot 0, 08/12/2026) : tout est estimé.
 *
 *  LOT « FINANCE AU JOUR ET HNO » : toutes les vues portent tous les
 *  indicateurs. Là où aucun CRA réel n'existe, la valeur réelle est le CRA
 *  THÉORIQUE et s'affiche « estimé » (≈, en italique) ; la carte
 *  « Aujourd'hui » dit la marge et l'EBITDA du jour et du mois à date.
 *
 *  FINANCE LISIBLE (décision de Louis du 08/12/2026) : quatre grandes cartes
 *  (CA, marge brute en € et en %, occupation, EBITDA), qui choisissent
 *  l'indicateur ; la courbe ; puis un tableau COURT, celui de l'indicateur
 *  choisi seulement — Période | Prévu | À date | Écart —, en k€. Le tableau de
 *  tous les indicateurs, à l'euro, reste replié dessous : rien n'est retiré.
 *
 *  Réservé à `VOIR_FINANCE`. L'écran ne calcule rien (règle 21) :
 *  `lireEspaceFinance` lui donne chaque chiffre, et le Groupe y est déjà la
 *  somme de ses sociétés. Il ne fait que diviser pour afficher (règle 27).
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien } from "@/components/ui/primitives";
import { CADRE_CARTE_CHIFFRE, CarteChiffre, SelecteurSegmente, TitreSection, type TonCarte } from "@/components/ui/carte-chiffre";
import { Activity, CalendarDays, Euro, Landmark, TrendingUp, type LucideIcon } from "lucide-react";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { aLaPermission } from "@/lib/services/droits";
import { lireEspaceFinance, SOCIETE_GROUPE, type LigneEspaceFinance } from "@/lib/services/pilotage";
import {
  ecrireDateFin,
  finDecalee,
  LIBELLES_VUES,
  libellePlage,
  lireDateFin,
  PLAGES,
  PLAGE_PAR_DEFAUT,
  sensDeLEcart,
  VUES_FINANCE,
  type VueFinance,
} from "@/lib/periodes-finance";
import { CourbeFinance, type PointCourbe } from "@/app/finance/courbe-finance";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Direction" };
export const dynamic = "force-dynamic";

type Parametres = Record<"societe" | "vue" | "plage" | "fin" | "indicateur", string | string[] | undefined>;
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

/** Un montant en euros entiers : un tableau se lit mieux sans centimes ; l'exact est au survol de la courbe. */
const montant = (centimes: number | null) =>
  centimes === null ? "—" : `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;
const taux = (valeur: number | null) => (valeur === null ? "—" : `${valeur} %`);

/**
 * En k€, pour les cartes et le tableau court : on lit un ordre de grandeur, pas
 * un relevé. Sous 10 k€, une décimale — sinon une journée de 1 200 € se lirait
 * « 1 k€ », comme une de 800 €. Le tableau détaillé garde l'euro.
 */
const enKiloEuros = (centimes: number | null, signe = false) => {
  if (centimes === null) return "—";
  const k = centimes / 100_000;
  const texte = k.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(k) < 10 ? 1 : 0 });
  return `${signe && k > 0 ? "+" : ""}${texte} k€`;
};
/** La part de la marge dans le CA, pour l'afficher : « — » sans CA ou sans marge. */
const partDuCa = (marge: number | null, ca: number | null) =>
  marge === null || ca === null || ca === 0 ? null : Math.round((marge * 100) / ca);

/** Les grandes cartes : elles disent le total de la plage et choisissent l'indicateur. */
const CARTES: CleIndicateur[] = ["CA", "MARGE", "OCCUPATION", "EBITDA"];

/** L'icône et le ton de chaque carte : le langage des cartes Missions (10/12/2026). */
const APPARENCE: Record<CleIndicateur, { icone: LucideIcon; ton: TonCarte }> = {
  CA: { icone: Euro, ton: "marque" },
  MARGE: { icone: TrendingUp, ton: "succes" },
  OCCUPATION: { icone: Activity, ton: "attention" },
  EBITDA: { icone: Landmark, ton: "premium" },
  EBIT: { icone: Landmark, ton: "neutre" },
};

/** Les indicateurs de la courbe : tous, dans toutes les vues. */
const INDICATEURS = {
  CA: { libelle: "CA", unite: "centimes" },
  MARGE: { libelle: "Marge brute", unite: "centimes" },
  OCCUPATION: { libelle: "Taux d'occupation", unite: "pourcent" },
  EBITDA: { libelle: "EBITDA", unite: "centimes" },
  EBIT: { libelle: "EBIT", unite: "centimes" },
} as const;

const ESTIME = "estimé (CRA théorique)";
type CleIndicateur = keyof typeof INDICATEURS;

function valeursDe(cle: CleIndicateur, ligne: LigneEspaceFinance): { prevu: number | null; reel: number | null } {
  switch (cle) {
    case "CA":
      return { prevu: ligne.caPrevuCentimes, reel: ligne.caRealiseCentimes };
    case "MARGE":
      // Une marge prévue à laquelle il manque des missions n'est pas tracée :
      // un creux qui ne serait qu'un coût non saisi se lirait comme une baisse.
      return {
        prevu: ligne.margePrevueComplete ? ligne.margePrevueCentimes : null,
        reel: ligne.margeReelleComplete ? ligne.margeReelleCentimes : null,
      };
    case "OCCUPATION":
      return { prevu: ligne.occupationPrevue, reel: ligne.occupationReelle };
    case "EBITDA":
      return { prevu: ligne.ebitdaPrevuCentimes, reel: ligne.ebitdaReelCentimes };
    case "EBIT":
      return { prevu: ligne.ebitPrevuCentimes, reel: ligne.ebitReelCentimes };
  }
}

/**
 * Les valeurs des cartes et du tableau court : comme `valeursDe`, sauf la
 * marge, qui s'y montre même INCOMPLÈTE, marquée « * » — une grande carte
 * vide dirait moins que « 67 k€ * ». La courbe, elle, garde `valeursDe`.
 */
function valeursLisibles(cle: CleIndicateur, ligne: LigneEspaceFinance) {
  if (cle !== "MARGE") return { ...valeursDe(cle, ligne), prevuIncomplet: false, reelIncomplet: false };
  return {
    prevu: ligne.margePrevueCentimes,
    reel: ligne.margeReelleCentimes,
    prevuIncomplet: !ligne.margePrevueComplete,
    reelIncomplet: ligne.margeReelleCentimes !== null && !ligne.margeReelleComplete,
  };
}

export default async function PageDirection({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const resultat = await lireEspaceFinance(
    {
      societe: premier(parametres.societe),
      vue: premier(parametres.vue),
      plage: premier(parametres.plage),
      fin: premier(parametres.fin),
    },
    contexte,
  );
  if (!resultat.succes) notFound();
  const espace = resultat.donnees;

  const demande = premier(parametres.indicateur) as CleIndicateur | undefined;
  const indicateur: CleIndicateur = demande && demande in INDICATEURS ? demande : "CA";

  const etat = { societe: espace.societe, vue: espace.vue, plage: espace.plage, fin: espace.finitAujourdhui ? null : espace.fin, indicateur };
  const adresse = (changements: Partial<typeof etat>) => {
    const cible = { ...etat, ...changements };
    const requete = new URLSearchParams({ societe: cible.societe, vue: cible.vue, plage: String(cible.plage), indicateur: cible.indicateur });
    if (cible.fin) requete.set("fin", cible.fin);
    return `/direction?${requete.toString()}`;
  };
  const finActuelle = lireDateFin(espace.fin) ?? new Date();
  const decalee = (sens: -1 | 1) => ecrireDateFin(finDecalee(espace.vue, espace.plage, finActuelle, sens));
  // Le Groupe n'a pas de charges à lui : l'écran s'ouvre sur la première société.
  const charges = `/direction/charges${espace.societe === SOCIETE_GROUPE ? "" : `?societe=${encodeURIComponent(espace.societe)}`}`;

  // Le réel en trait plein, l'estimé en pointillés ; au passage de l'un à
  // l'autre, le point est dans les deux séries pour que le trait ne se coupe pas.
  const estimeDe = (ligne: LigneEspaceFinance) =>
    ligne.reelEstime || ((indicateur === "EBITDA" || indicateur === "EBIT") && ligne.chargesReellesProposees);
  const points: PointCourbe[] = espace.periodes.map((ligne, i) => {
    const { prevu, reel } = valeursDe(indicateur, ligne);
    const avecReel = espace.premierePeriodeReelle >= 0 && i >= espace.premierePeriodeReelle && i <= espace.dernierePeriodeReelle;
    const valeur = avecReel ? reel : null;
    return { libelle: ligne.libelle, prevu, reel: estimeDe(ligne) ? null : valeur, estime: estimeDe(ligne) ? valeur : null };
  });
  points.forEach((point, i) => {
    const suivant = points[i + 1];
    if (point.reel !== null && suivant && suivant.estime !== null) point.estime = point.reel;
  });
  const courbeVide = points.every((p) => p.prevu === null && p.reel === null && p.estime === null);
  const nomSociete =
    espace.societe === SOCIETE_GROUPE ? "Groupe" : (espace.societes.find((s) => s.code === espace.societe)?.nom ?? espace.societe);

  type Colonne = {
    titre: string;
    valeur: (l: LigneEspaceFinance) => string;
    pourquoi?: (l: LigneEspaceFinance) => string | undefined;
    /** La valeur est-elle (au moins en partie) estimée ? Elle s'affiche alors à part. */
    estime?: (l: LigneEspaceFinance) => boolean;
  };
  const sansCoutsReels = (l: LigneEspaceFinance) =>
    !espace.voitLesCouts
      ? "Réservé à « voir toutes les rémunérations »."
      : l.margeReelleComplete
        ? undefined
        : "Des missions sans coût connu : leur CA n'y est pas (un coût inconnu n'est jamais compté zéro).";
  const sansCharges = (l: LigneEspaceFinance) =>
    !l.chargesSaisies
      ? "Aucune charge mensuelle saisie, ni pour ce mois ni avant."
      : l.ebitdaHors.length > 0
        ? `Hors ${l.ebitdaHors.join(", ")} : aucune charge saisie.`
        : undefined;
  /** Une valeur du Groupe qui laisse une société de côté porte « * », comme une marge incomplète. */
  const horsSocietes = (l: LigneEspaceFinance, texte: string) => (texte !== "—" && l.ebitdaHors.length > 0 ? `${texte} *` : texte);
  const reelEstime = (l: LigneEspaceFinance) => l.reelEstime;
  const ebitdaReelEstime = (l: LigneEspaceFinance) => l.reelEstime || l.chargesReellesProposees;
  // FINANCE INDICATIVE (08/12/2026) : « à date » remplace « réel », et le CA
  // facturé disparaît — aucune facture ne se saisit plus dans le CRM.
  const indicative = espace.indicative;
  const reel = (feminin: boolean) => (indicative ? "à date" : feminin ? "réelle" : "réel");
  const colonnesCompletes: (Colonne | null)[] = [
    { titre: "CA prévu", valeur: (l) => montant(l.caPrevuCentimes) },
    { titre: indicative ? "CA à date" : "CA réalisé", valeur: (l) => montant(l.caRealiseCentimes), estime: reelEstime },
    indicative ? null : { titre: "CA facturé", valeur: (l) => montant(l.caFactureCentimes) },
    {
      titre: "Marge prévue",
      valeur: (l) => `${montant(l.margePrevueCentimes)}${l.margePrevueComplete ? "" : " *"}`,
      pourquoi: (l) => (l.margePrevueComplete ? undefined : "Des missions sans coût connu : leur CA n'y est pas."),
    },
    {
      titre: `Marge ${reel(true)}`,
      valeur: (l) => (l.margeReelleCentimes === null ? "—" : `${montant(l.margeReelleCentimes)}${l.margeReelleComplete ? "" : " *"}`),
      pourquoi: sansCoutsReels,
      estime: reelEstime,
    },
    { titre: "Occup. prévue", valeur: (l) => taux(l.occupationPrevue) },
    { titre: `Occup. ${reel(true)}`, valeur: (l) => taux(l.occupationReelle), estime: reelEstime },
    {
      titre: "EBITDA prévu",
      valeur: (l) => horsSocietes(l, montant(l.ebitdaPrevuCentimes)),
      // « ≈ » est réservé à l'estimé du RÉEL : un prévu est toujours calculé,
      // le survol dit seulement d'où viennent ses charges.
      pourquoi: (l) =>
        sansCharges(l) ??
        (l.margePrevueComplete ? (l.chargesPrevuesProposees ? "Charges reprises du dernier mois saisi." : undefined) : "Marge prévue incomplète."),
    },
    { titre: `EBITDA ${reel(false)}`, valeur: (l) => horsSocietes(l, montant(l.ebitdaReelCentimes)), pourquoi: (l) => sansCoutsReels(l) ?? sansCharges(l), estime: ebitdaReelEstime },
    {
      titre: "EBIT prévu",
      valeur: (l) => horsSocietes(l, montant(l.ebitPrevuCentimes)),
      pourquoi: (l) => sansCharges(l) ?? (l.chargesPrevuesProposees ? "Charges reprises du dernier mois saisi." : undefined),
    },
    { titre: `EBIT ${reel(false)}`, valeur: (l) => horsSocietes(l, montant(l.ebitReelCentimes)), pourquoi: (l) => sansCoutsReels(l) ?? sansCharges(l), estime: ebitdaReelEstime },
  ];
  const colonnes = colonnesCompletes.filter((c): c is Colonne => c !== null);
  /** Une cellule : estimée, elle porte « ≈ », l'italique et le survol qui le dit. */
  const cellule = (colonne: Colonne, ligne: LigneEspaceFinance) => {
    const texte = colonne.valeur(ligne);
    const estimee = texte !== "—" && (colonne.estime?.(ligne) ?? false);
    return { texte: estimee ? `≈ ${texte}` : texte, estimee, titre: [estimee ? ESTIME : null, colonne.pourquoi?.(ligne)].filter(Boolean).join(" · ") || undefined };
  };
  const aujourdhui = espace.aujourdhui;
  const quiGagne = espace.societe === SOCIETE_GROUPE ? "le groupe" : nomSociete;

  return (
    <>
      <EnTetePage
        titre="Direction"
        sousTitre={
          indicative
            ? "Indicatif, calculé depuis le CRM : « Prévu » sur toute la période, « À date » estimé jusqu'à aujourd'hui."
            : "Prévu (calculé depuis le CRM) et réel (CRA et factures saisis), par période."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {/* Lot S1 : l'explorateur quitte le menu court ; il s'ouvre d'ici. */}
            {aLaPermission(contexte, "FINANCE_EXPLORER") ? (
              <BoutonLien href="/pilotage/explorateur" taille="sm">
                Explorateur
              </BoutonLien>
            ) : null}
            <BoutonLien href={charges} taille="sm">
              Charges
            </BoutonLien>
          </div>
        }
      />
      <div className="space-y-5 p-4 sm:p-8">
        {/* ---------------------------------------------------------------- */}
        {/*  En haut : société, période, indicateur ; les créances.          */}
        {/* ---------------------------------------------------------------- */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <SelecteurSegmente
              libelle="Société"
              data-espace-finance-societe={espace.societe}
              options={[
                ...(espace.societes.length > 1
                  ? [{ cle: SOCIETE_GROUPE, libelle: "Groupe", href: adresse({ societe: SOCIETE_GROUPE }), actif: espace.societe === SOCIETE_GROUPE }]
                  : []),
                ...espace.societes.map((societe) => ({
                  cle: societe.code,
                  libelle: societe.nom,
                  href: adresse({ societe: societe.code }),
                  actif: espace.societe === societe.code,
                })),
              ]}
            />
            <SelecteurSegmente
              libelle="Vue"
              data-espace-finance-vue={espace.vue}
              options={VUES_FINANCE.map((vue: VueFinance) => ({
                cle: vue,
                libelle: LIBELLES_VUES[vue],
                href: adresse({ vue, plage: PLAGE_PAR_DEFAUT[vue], fin: null }),
                actif: espace.vue === vue,
              }))}
            />
          </div>

          {/* ← la plage → : sur sa ligne, pour que la flèche ne parte jamais seule à la ligne. */}
          <div className="flex flex-wrap items-center gap-2">
            <BoutonLien href={adresse({ fin: decalee(-1) })} taille="sm" aria-label="Période précédente">
              ←
            </BoutonLien>
            <span className="px-1 text-sm font-semibold text-texte" data-plage>
              {libellePlage(espace.vue, espace.plage, espace.finitAujourdhui)}
              {espace.finitAujourdhui ? null : (
                <span className="font-normal text-texte-doux">
                  {" "}
                  · {espace.periodes[0].libelle} – {espace.periodes[espace.periodes.length - 1].libelle}
                </span>
              )}
            </span>
            <BoutonLien href={adresse({ fin: decalee(1) })} taille="sm" aria-label="Période suivante">
              →
            </BoutonLien>
            {espace.finitAujourdhui ? null : (
              <Link href={adresse({ fin: null })} className="text-sm text-marque-texte underline">
                Aujourd&apos;hui
              </Link>
            )}
            <span className="mx-1 h-5 w-px bg-bordure" aria-hidden />
            <SelecteurSegmente
              libelle="Plage"
              options={PLAGES[espace.vue].map((plage) => ({
                cle: String(plage),
                libelle: libellePlage(espace.vue, plage, true),
                href: adresse({ plage }),
                actif: espace.plage === plage,
              }))}
            />
          </div>

        </div>

        {/* ---------------------------------------------------------------- */}
        {/*  Les grandes cartes : le total de la plage, à date et prévu.      */}
        {/*  Un clic choisit l'indicateur de la courbe et du tableau court.   */}
        {/* ---------------------------------------------------------------- */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-cartes-finance data-espace-finance-indicateur={indicateur}>
          {CARTES.map((cle) => {
            const t = espace.total;
            const { prevu, reel: aDate, prevuIncomplet, reelIncomplet } = valeursLisibles(cle, t);
            const pourcent = INDICATEURS[cle].unite === "pourcent";
            const grand = (pourcent ? taux(aDate) : enKiloEuros(aDate)) + (reelIncomplet ? " *" : "");
            const petit = (pourcent ? taux(prevu) : enKiloEuros(prevu)) + (prevuIncomplet ? " *" : "");
            // Un taux de marge incomplet mentirait : son CA compte des missions
            // dont la marge n'est pas comptée.
            const partADate = cle === "MARGE" && !reelIncomplet ? partDuCa(aDate, t.caRealiseCentimes) : null;
            const partPrevue = cle === "MARGE" && !prevuIncomplet ? partDuCa(prevu, t.caPrevuCentimes) : null;
            // Une carte vide dit pourquoi, en clair, et non au seul survol.
            const pourquoi =
              aDate === null && t.commence
                ? cle === "MARGE" || (cle === "EBITDA" && !espace.voitLesCouts)
                  ? !espace.voitLesCouts
                    ? "Réservé à « voir toutes les rémunérations »."
                    : "Des missions sans coût connu."
                  : cle === "EBITDA"
                    ? !t.chargesSaisies || t.ebitdaHors.length > 0
                      ? `Charges mensuelles à saisir${t.ebitdaHors.length > 0 ? ` (${t.ebitdaHors.join(", ")})` : ""}.`
                      : t.margeReelleComplete
                        ? "Une donnée manque."
                        : "Des missions sans coût connu : la marge est incomplète."
                    : "Une donnée manque."
                : reelIncomplet
                  ? "* hors missions sans coût connu."
                  : undefined;
            return (
              <CarteChiffre
                key={cle}
                href={adresse({ indicateur: cle })}
                active={indicateur === cle}
                data-carte-finance={cle}
                libelle={INDICATEURS[cle].libelle}
                icone={APPARENCE[cle].icone}
                ton={APPARENCE[cle].ton}
                valeur={<span data-export-chiffre={`${INDICATEURS[cle].libelle} à date`}>{grand}</span>}
                suffixe={partADate !== null ? `${partADate} %` : undefined}
                precision={
                  <span className="tabular-nums">
                    {indicative ? "À date" : "Réel"}
                    {t.reelEstime ? " (estimé)" : ""} · prévu {petit}
                    {partPrevue !== null ? ` · ${partPrevue} %` : ""}
                  </span>
                }
              >
                {pourquoi ? (
                  <span className="mt-1 block text-xs text-texte-doux" data-carte-pourquoi>
                    {pourquoi}
                  </span>
                ) : null}
              </CarteChiffre>
            );
          })}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/*  Aujourd'hui : la marge et l'EBITDA du jour, le mois à date        */}
        {/* ---------------------------------------------------------------- */}
        {aujourdhui ? (
          <section className={cn(CADRE_CARTE_CHIFFRE, "flex items-start gap-4")} data-aujourdhui>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-marque/25 bg-marque/10 text-marque-texte">
              <CalendarDays className="size-4" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
            <p className="label-vectio">Aujourd&apos;hui</p>
            {aujourdhui.jourOuvre ? (
              <p className="text-sm text-texte">
                Aujourd&apos;hui, {quiGagne} gagne{" "}
                <strong className="tabular-nums" data-export-chiffre="Marge brute du jour">
                  {montant(aujourdhui.margeCentimes)}
                </strong>{" "}
                de marge brute et{" "}
                <strong className="tabular-nums" data-export-chiffre="EBITDA du jour">
                  {montant(aujourdhui.ebitdaCentimes)}
                </strong>{" "}
                d&apos;EBITDA <span className="italic text-texte-doux">(estimé)</span>.
              </p>
            ) : (
              <p className="text-sm text-texte">Aujourd&apos;hui n&apos;est pas un jour ouvré : rien ne se produit, les charges ne s&apos;y répartissent pas.</p>
            )}
            <p className="text-sm text-texte-doux">
              Depuis le 1<sup>er</sup> du mois :{" "}
              <span className="tabular-nums text-texte" data-export-chiffre="CA du mois à date">
                {montant(aujourdhui.caMoisCentimes)}
              </span>{" "}
              de CA,{" "}
              <span className="tabular-nums text-texte" data-export-chiffre="Marge du mois à date">
                {montant(aujourdhui.margeMoisCentimes)}
              </span>{" "}
              de marge,{" "}
              <span className="tabular-nums text-texte" data-export-chiffre="EBITDA du mois à date">
                {montant(aujourdhui.ebitdaMoisCentimes)}
              </span>{" "}
              d&apos;EBITDA à date{aujourdhui.estime ? <span className="italic"> ({ESTIME})</span> : null}.
            </p>
            {aujourdhui.reserve ? (
              <p className="text-xs text-texte-doux">« — » : la marge et l&apos;EBITDA sont réservés à « voir toutes les rémunérations ».</p>
            ) : aujourdhui.margeCentimes === null || aujourdhui.margeMoisCentimes === null ? (
              <p className="text-xs text-texte-doux">« — » : des missions sans coût connu — un coût inconnu n&apos;est jamais compté zéro.</p>
            ) : aujourdhui.ebitdaCentimes === null || aujourdhui.ebitdaMoisCentimes === null ? (
              <p className="text-xs text-texte-doux">« — » : aucune charge mensuelle saisie, l&apos;EBITDA ne se calcule pas.</p>
            ) : aujourdhui.ebitdaHors.length > 0 ? (
              <p className="text-xs text-texte-doux" data-ebitda-hors>
                EBITDA hors {aujourdhui.ebitdaHors.join(", ")} : aucune charge mensuelle saisie pour cette société.
              </p>
            ) : aujourdhui.chargesProposees ? (
              <p className="text-xs text-texte-doux">Charges du mois reprises du dernier mois saisi, au prorata des jours ouvrés.</p>
            ) : null}
            </div>
          </section>
        ) : null}

        {/* ---------------------------------------------------------------- */}
        {/*  La courbe                                                        */}
        {/* ---------------------------------------------------------------- */}
        <section className={cn(CADRE_CARTE_CHIFFRE, "space-y-3")}>
          <TitreSection>
            {INDICATEURS[indicateur].libelle} · {nomSociete}
          </TitreSection>
          {courbeVide ? (
            // Une courbe sans aucun point serait un cadre muet : on dit pourquoi.
            <p className="flex h-40 items-center justify-center px-4 text-center text-sm text-texte-doux" data-courbe-vide>
              {indicateur === "EBITDA" || indicateur === "EBIT"
                ? "Aucune valeur sur cette période : les charges mensuelles ne sont pas saisies."
                : "Aucune valeur sur cette période."}
            </p>
          ) : (
            <CourbeFinance
              points={points}
              unite={INDICATEURS[indicateur].unite}
              titre={`${INDICATEURS[indicateur].libelle}, prévu et ${indicative ? "à date" : "réel"}, ${nomSociete}`}
              indicative={indicative}
            />
          )}
        </section>

        {/* ---------------------------------------------------------------- */}
        {/*  Le tableau court : l'indicateur choisi, prévu, à date, écart     */}
        {/* ---------------------------------------------------------------- */}
        <section className={cn(CADRE_CARTE_CHIFFRE, "overflow-hidden p-0")}>
          <table className="w-full text-sm" data-tableau-indicateur={indicateur}>
            <caption className="px-5 pt-5 pb-3 text-left text-sm font-semibold text-texte">
              {INDICATEURS[indicateur].libelle} · {nomSociete}
            </caption>
            <thead className="border-b border-bordure bg-surface-basse">
              <tr>
                {["Période", "Prévu", indicative ? "À date" : "Réel", "Écart"].map((titre, i) => (
                  <th key={titre} scope="col" className={cn("label-vectio px-5 py-3", i === 0 ? "text-left" : "text-right")}>
                    {titre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...espace.periodes, espace.total].map((ligne) => {
                const total = ligne === espace.total;
                const { prevu, reel: aDate, prevuIncomplet, reelIncomplet } = valeursLisibles(indicateur, ligne);
                const pourcent = INDICATEURS[indicateur].unite === "pourcent";
                const affiche = (v: number | null, signe = false, incomplet = false) =>
                  (pourcent ? (v === null ? "—" : `${signe && v > 0 ? "+" : ""}${v}${signe ? " pt" : " %"}`) : enKiloEuros(v, signe)) +
                  (incomplet && v !== null ? " *" : "");
                // L'écart ne se lit que sur une période CLOSE : une période en
                // cours n'a fait qu'une partie de son prévu, l'écart y serait
                // toujours rouge sans rien dire.
                // Ni sur une marge incomplète : deux « * » ne se comparent pas.
                const brut = ligne.clos && prevu !== null && aDate !== null && !prevuIncomplet && !reelIncomplet ? aDate - prevu : null;
                const sens = sensDeLEcart(brut, !pourcent);
                const ecart = sens === "nul" ? 0 : brut;
                const estimee = aDate !== null && estimeDe(ligne);
                return (
                  <tr key={ligne.cle} className={cn("border-b border-bordure/60", total ? "bg-surface-basse font-semibold" : "hover:bg-survol", !ligne.commence && "text-texte-doux")} data-ligne-courte={ligne.cle}>
                    <th scope="row" className="px-3.5 py-2 text-left font-medium">
                      {total ? "Total" : ligne.libelle}
                    </th>
                    <td className="px-3.5 py-2 text-right tabular-nums">{affiche(prevu, false, prevuIncomplet)}</td>
                    <td className={cn("px-3.5 py-2 text-right tabular-nums", estimee && "italic text-texte-doux")} title={estimee ? ESTIME : undefined}>
                      {estimee ? `≈ ${affiche(aDate, false, reelIncomplet)}` : affiche(aDate, false, reelIncomplet)}
                    </td>
                    <td
                      className={cn("px-3.5 py-2 text-right font-semibold tabular-nums", sens === "positif" && "text-succes", sens === "negatif" && "text-danger")}
                      data-ecart={sens ?? undefined}
                    >
                      {ecart !== null ? affiche(ecart, true) : ligne.commence && !ligne.clos ? <span className="font-normal text-texte-doux">en cours</span> : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/*  Le détail, replié : tous les indicateurs, à l'euro               */}
        {/* ---------------------------------------------------------------- */}
        <section className={cn(CADRE_CARTE_CHIFFRE, "overflow-hidden p-0")}>
          <details data-detail-indicateurs>
            <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-marque-texte">
              Tous les indicateurs, à l&apos;euro près
            </summary>
          <div className="overflow-x-auto">
            <table className="w-full text-xs" data-espace-finance-periodes>
              <thead className="border-b border-bordure bg-surface-basse">
                <tr>
                  <th scope="col" className="px-3.5 py-3 text-left text-xs font-semibold text-texte-doux uppercase">
                    Période
                  </th>
                  {colonnes.map((colonne) => (
                    <th key={colonne.titre} scope="col" className="px-1.5 py-3 text-right text-xs font-semibold text-texte-doux uppercase">
                      {colonne.titre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {espace.periodes.map((ligne) => (
                  <tr key={ligne.cle} className={cn("border-b border-bordure/60 hover:bg-survol", !ligne.commence && "text-texte-doux")} data-periode={ligne.cle}>
                    <th scope="row" className="px-3.5 py-2 text-left font-medium whitespace-nowrap">
                      {ligne.libelle}
                    </th>
                    {colonnes.map((colonne) => {
                      const c = cellule(colonne, ligne);
                      return (
                        <td
                          key={colonne.titre}
                          title={c.titre}
                          className={cn("px-1.5 py-2 text-right whitespace-nowrap tabular-nums", c.estimee && "italic text-texte-doux")}
                          data-indicateur={colonne.titre}
                          data-estime={c.estimee ? "" : undefined}
                        >
                          {c.texte}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="bg-surface-basse font-semibold" data-periode="total">
                  <th scope="row" className="px-3.5 py-2 text-left">
                    Total
                  </th>
                  {colonnes.map((colonne) => {
                    const c = cellule(colonne, espace.total);
                    return (
                      <td
                        key={colonne.titre}
                        title={c.titre}
                        className={cn("px-1.5 py-2 text-right whitespace-nowrap tabular-nums", c.estimee && "italic")}
                        data-indicateur={colonne.titre}
                        data-estime={c.estimee ? "" : undefined}
                        data-export-chiffre={`${colonne.titre} · total`}
                      >
                        {c.texte}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          </details>
          <div className="space-y-1 border-t border-bordure px-5 py-3 text-xs text-texte-doux">
            <p>
              « — » : rien encore (période à venir) ou une donnée manque — le survol dit laquelle. Un coût inconnu
              n&apos;est jamais compté zéro ; « * » : marge sans les missions dont le coût est inconnu.
              {espace.societe === SOCIETE_GROUPE ? " Le Groupe est la somme de ses sociétés." : ""}
            </p>
            {indicative ? (
              <p data-note-indicative>
                D&apos;où viennent les chiffres : les missions, leur TJM vendu et leur coût journalier, chaque jour ouvré
                (fériés exclus), les astreintes PLANIFIÉES et les charges mensuelles pour l&apos;EBITDA. Aucun CRA ni facture
                n&apos;est saisi : <strong>sans CRA, seules les astreintes planifiées comptent dans les HNO</strong> (nuits,
                samedis, dimanches et fériés travaillés n&apos;y sont pas).
              </p>
            ) : null}
            {espace.periodes.some((l) => l.reelEstime) ? (
              <p data-note-estime>
                <span className="italic">≈ en italique</span> : {ESTIME} — les jours facturables des missions (jours ouvrés,
                fériés exclus, ramenés aux jours facturables par an des Paramètres financiers), au TJM vendu et au coût
                journalier. Les autres HNO n&apos;entrent qu&apos;avec le
                CRA réel, qui remplace l&apos;estimation pour son mois. Les charges se répartissent au prorata des jours ouvrés.
              </p>
            ) : null}
            {espace.repliJoursOuvres ? (
              <p data-repli-jours-ouvres>
                « Jours facturables par an » non saisis dans les Paramètres financiers : le prévu et l&apos;estimé sont
                comptés en jours ouvrés, sans retirer congés ni absences.
              </p>
            ) : null}
            {espace.missionsSansFin > 0 ? (
              <p>{espace.missionsSansFin} mission(s) sans fin connue : comptées jusqu&apos;au bout de la plage.</p>
            ) : null}
            {espace.total.ebitdaHors.length > 0 ? (
              <p data-ebitda-hors>
                « * » sur l&apos;EBITDA et l&apos;EBIT : le Groupe les additionne hors {espace.total.ebitdaHors.join(", ")}, faute de
                charges saisies pour elle — son EBITDA n&apos;est pas compté zéro.{" "}
                <Link href={charges} className="text-marque-texte underline">
                  Charges
                </Link>
              </p>
            ) : null}
            {espace.periodes.some((l) => !l.chargesSaisies) ? (
              <p>
                Aucune charge saisie pour certaines périodes : leur EBITDA et leur EBIT ne sont pas calculés.{" "}
                <Link href={charges} className="text-marque-texte underline">
                  Charges
                </Link>
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </>
  );
}
