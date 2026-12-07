/**
 * =============================================================================
 *  L'espace Finance (lot 17, Finance v2 du 07/12/2026)
 * =============================================================================
 *  UN SEUL ÉCRAN, LISIBLE D'UN COUP D'ŒIL (décision de Louis) : en haut, la
 *  société (ou le Groupe), la période et l'indicateur, avec les créances
 *  échues et non échues ; puis la courbe ; puis le tableau, une ligne par
 *  période. Rien d'autre : les CRA, les factures et le détail des créances
 *  vivent sur la page « Saisie » (`/finance/saisie`).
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
import { BoutonLien, Carte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireEspaceFinance, SOCIETE_GROUPE, type LigneEspaceFinance } from "@/lib/services/pilotage";
import {
  ecrireDateFin,
  finDecalee,
  LIBELLES_VUES,
  libellePlage,
  lireDateFin,
  PLAGES,
  PLAGE_PAR_DEFAUT,
  VUES_FINANCE,
  type VueFinance,
} from "@/lib/periodes-finance";
import { CourbeFinance, type PointCourbe } from "@/app/finance/courbe-finance";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Finance" };
export const dynamic = "force-dynamic";

type Parametres = Record<"societe" | "vue" | "plage" | "fin" | "indicateur", string | string[] | undefined>;
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

/** Un montant en euros entiers : un tableau se lit mieux sans centimes ; l'exact est au survol de la courbe. */
const montant = (centimes: number | null) =>
  centimes === null ? "—" : `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;
const taux = (valeur: number | null) => (valeur === null ? "—" : `${valeur} %`);

/** Les indicateurs de la courbe. EBITDA et EBIT n'existent qu'en mois entiers. */
const INDICATEURS = {
  CA: { libelle: "CA", unite: "centimes", mensuelSeulement: false },
  MARGE: { libelle: "Marge brute", unite: "centimes", mensuelSeulement: false },
  OCCUPATION: { libelle: "Taux d'occupation", unite: "pourcent", mensuelSeulement: false },
  EBITDA: { libelle: "EBITDA", unite: "centimes", mensuelSeulement: true },
  EBIT: { libelle: "EBIT", unite: "centimes", mensuelSeulement: true },
} as const;
type CleIndicateur = keyof typeof INDICATEURS;

function valeursDe(cle: CleIndicateur, ligne: LigneEspaceFinance): { prevu: number | null; reel: number | null } {
  switch (cle) {
    case "CA":
      return { prevu: ligne.caPrevuCentimes, reel: ligne.caRealiseCentimes };
    case "MARGE":
      // Une marge prévue à laquelle il manque des missions n'est pas tracée :
      // un creux qui ne serait qu'un coût non saisi se lirait comme une baisse.
      return { prevu: ligne.margePrevueComplete ? ligne.margePrevueCentimes : null, reel: ligne.margeReelleCentimes };
    case "OCCUPATION":
      return { prevu: ligne.occupationPrevue, reel: ligne.occupationReelle };
    case "EBITDA":
      return { prevu: ligne.ebitdaPrevuCentimes, reel: ligne.ebitdaReelCentimes };
    case "EBIT":
      return { prevu: ligne.ebitPrevuCentimes, reel: ligne.ebitReelCentimes };
  }
}

export default async function PageFinance({ searchParams }: { searchParams: Promise<Parametres> }) {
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
  const mensuel = espace.enMoisEntiers;

  const demande = premier(parametres.indicateur) as CleIndicateur | undefined;
  const indicateur: CleIndicateur =
    demande && demande in INDICATEURS && (mensuel || !INDICATEURS[demande].mensuelSeulement) ? demande : "CA";

  const etat = { societe: espace.societe, vue: espace.vue, plage: espace.plage, fin: espace.finitAujourdhui ? null : espace.fin, indicateur };
  const adresse = (changements: Partial<typeof etat>) => {
    const cible = { ...etat, ...changements };
    const requete = new URLSearchParams({ societe: cible.societe, vue: cible.vue, plage: String(cible.plage), indicateur: cible.indicateur });
    if (cible.fin) requete.set("fin", cible.fin);
    return `/finance?${requete.toString()}`;
  };
  const finActuelle = lireDateFin(espace.fin) ?? new Date();
  const decalee = (sens: -1 | 1) => ecrireDateFin(finDecalee(espace.vue, espace.plage, finActuelle, sens));
  const saisie = `/finance/saisie?societe=${encodeURIComponent(espace.societe)}`;

  const points: PointCourbe[] = espace.periodes.map((ligne, i) => {
    const { prevu, reel } = valeursDe(indicateur, ligne);
    const avecReel = i >= espace.premierePeriodeReelle && i <= espace.dernierePeriodeReelle;
    return { libelle: ligne.libelle, prevu, reel: avecReel ? reel : null };
  });
  const courbeVide = points.every((p) => p.prevu === null && p.reel === null);
  const nomSociete =
    espace.societe === SOCIETE_GROUPE ? "Groupe" : (espace.societes.find((s) => s.code === espace.societe)?.nom ?? espace.societe);

  type Colonne = { titre: string; valeur: (l: LigneEspaceFinance) => string; pourquoi?: (l: LigneEspaceFinance) => string | undefined };
  const sansCoutsReels = (l: LigneEspaceFinance) =>
    !l.clos ? "Période non close." : !espace.voitLesCouts ? "Réservé à « voir toutes les rémunérations »." : l.coutsManquants > 0 ? `${l.coutsManquants} coût(s) non renseigné(s) : la marge n'est pas comptée à zéro.` : undefined;
  const sansCharges = (l: LigneEspaceFinance) => (l.chargesSaisies ? undefined : "Charges mensuelles non saisies pour au moins un mois.");
  const colonnes: Colonne[] = [
    { titre: "CA prévu", valeur: (l) => montant(l.caPrevuCentimes) },
    ...(mensuel ? [{ titre: "CA réalisé", valeur: (l: LigneEspaceFinance) => montant(l.caRealiseCentimes) }] : []),
    { titre: "CA facturé", valeur: (l) => montant(l.caFactureCentimes) },
    {
      titre: "Marge prévue",
      valeur: (l) => `${montant(l.margePrevueCentimes)}${l.margePrevueComplete ? "" : " *"}`,
      pourquoi: (l) => (l.margePrevueComplete ? undefined : "Des missions sans coût connu : leur CA n'y est pas."),
    },
    ...(mensuel ? [{ titre: "Marge réelle", valeur: (l: LigneEspaceFinance) => montant(l.margeReelleCentimes), pourquoi: sansCoutsReels }] : []),
    { titre: "Occup. prévue", valeur: (l) => taux(l.occupationPrevue) },
    ...(mensuel
      ? [
          { titre: "Occup. réelle", valeur: (l: LigneEspaceFinance) => taux(l.occupationReelle) },
          {
            titre: "EBITDA prévu",
            valeur: (l: LigneEspaceFinance) => montant(l.ebitdaPrevuCentimes),
            pourquoi: (l: LigneEspaceFinance) => sansCharges(l) ?? (l.margePrevueComplete ? undefined : "Marge prévue incomplète."),
          },
          { titre: "EBITDA réel", valeur: (l: LigneEspaceFinance) => montant(l.ebitdaReelCentimes), pourquoi: (l: LigneEspaceFinance) => sansCoutsReels(l) ?? sansCharges(l) },
          { titre: "EBIT prévu", valeur: (l: LigneEspaceFinance) => montant(l.ebitPrevuCentimes), pourquoi: sansCharges },
          { titre: "EBIT réel", valeur: (l: LigneEspaceFinance) => montant(l.ebitReelCentimes), pourquoi: (l: LigneEspaceFinance) => sansCoutsReels(l) ?? sansCharges(l) },
        ]
      : []),
  ];

  return (
    <>
      <EnTetePage
        titre="Finance"
        sousTitre="Prévu (calculé depuis le CRM) et réel (CRA et factures saisis), par période."
        actions={
          <BoutonLien href={saisie} taille="sm">
            Saisie
          </BoutonLien>
        }
      />
      <div className="space-y-5 p-4 sm:p-8">
        {/* ---------------------------------------------------------------- */}
        {/*  En haut : société, période, indicateur ; les créances.          */}
        {/* ---------------------------------------------------------------- */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" data-espace-finance-societe={espace.societe}>
              {espace.societes.length > 1 ? (
                <Pastille href={adresse({ societe: SOCIETE_GROUPE })} active={espace.societe === SOCIETE_GROUPE}>
                  Groupe
                </Pastille>
              ) : null}
              {espace.societes.map((societe) => (
                <Pastille key={societe.code} href={adresse({ societe: societe.code })} active={espace.societe === societe.code}>
                  {societe.nom}
                </Pastille>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" data-creances>
              <Link href={`${saisie}#creances`} className="rounded-lg border border-bordure bg-surface-haute px-3 py-1.5 hover:bg-survol">
                <span className="block text-xs text-texte-doux">Créances échues</span>
                <span className={cn("text-sm font-semibold tabular-nums", espace.creancesTotal.echuCentimes > 0 ? "text-danger" : "text-texte")} data-export-chiffre="Créances échues">
                  {montant(espace.creancesTotal.echuCentimes)}
                </span>
              </Link>
              <Link href={`${saisie}#creances`} className="rounded-lg border border-bordure bg-surface-haute px-3 py-1.5 hover:bg-survol">
                <span className="block text-xs text-texte-doux">Créances non échues</span>
                <span className="text-sm font-semibold text-texte tabular-nums" data-export-chiffre="Créances non échues">
                  {montant(espace.creancesTotal.nonEchuCentimes)}
                </span>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" data-espace-finance-vue={espace.vue}>
            {VUES_FINANCE.map((vue: VueFinance) => (
              <Pastille key={vue} href={adresse({ vue, plage: PLAGE_PAR_DEFAUT[vue], fin: null })} active={espace.vue === vue}>
                {LIBELLES_VUES[vue]}
              </Pastille>
            ))}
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
            {PLAGES[espace.vue].map((plage) => (
              <Pastille key={plage} href={adresse({ plage })} active={espace.plage === plage} petite>
                {libellePlage(espace.vue, plage, true)}
              </Pastille>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2" data-espace-finance-indicateur={indicateur}>
            {(Object.keys(INDICATEURS) as CleIndicateur[])
              .filter((cle) => mensuel || !INDICATEURS[cle].mensuelSeulement)
              .map((cle) => (
                <Pastille key={cle} href={adresse({ indicateur: cle })} active={indicateur === cle}>
                  {INDICATEURS[cle].libelle}
                </Pastille>
              ))}
          </div>
          {mensuel ? null : (
            <p className="text-sm text-texte-doux" data-sans-ebitda>
              En vue {LIBELLES_VUES[espace.vue].toLowerCase()}, l&apos;EBITDA, l&apos;EBIT et le réel issu des CRA ne s&apos;affichent pas : charges, coûts et CRA sont mensuels.
            </p>
          )}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/*  La courbe                                                        */}
        {/* ---------------------------------------------------------------- */}
        <Carte className="px-3 pt-4 pb-2 sm:px-5">
          <p className="px-2 text-sm font-semibold text-texte">
            {INDICATEURS[indicateur].libelle} · {nomSociete}
          </p>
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
              titre={`${INDICATEURS[indicateur].libelle}, prévu et réel, ${nomSociete}`}
            />
          )}
        </Carte>

        {/* ---------------------------------------------------------------- */}
        {/*  Le tableau : une ligne par période                               */}
        {/* ---------------------------------------------------------------- */}
        <Carte className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-sm" data-espace-finance-periodes>
              <thead className="border-b border-bordure bg-surface-basse">
                <tr>
                  <th scope="col" className="px-3.5 py-3 text-left text-xs font-semibold text-texte-doux uppercase">
                    Période
                  </th>
                  {colonnes.map((colonne) => (
                    <th key={colonne.titre} scope="col" className="px-2.5 py-3 text-right text-xs font-semibold whitespace-nowrap text-texte-doux uppercase">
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
                    {colonnes.map((colonne) => (
                      <td key={colonne.titre} title={colonne.pourquoi?.(ligne)} className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums" data-indicateur={colonne.titre}>
                        {colonne.valeur(ligne)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-surface-basse font-semibold" data-periode="total">
                  <th scope="row" className="px-3.5 py-2 text-left">
                    Total
                  </th>
                  {colonnes.map((colonne) => (
                    <td
                      key={colonne.titre}
                      title={colonne.pourquoi?.(espace.total)}
                      className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums"
                      data-indicateur={colonne.titre}
                      data-export-chiffre={`${colonne.titre} · total`}
                    >
                      {colonne.valeur(espace.total)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="space-y-1 border-t border-bordure px-5 py-3 text-xs text-texte-doux">
            <p>
              « — » : rien encore (période à venir ou non close) ou une donnée manque — le survol dit laquelle. Un coût
              inconnu n&apos;est jamais compté zéro ; « * » : marge prévue sans les missions dont le coût est inconnu.
              {espace.societe === SOCIETE_GROUPE ? " Le Groupe est la somme de ses sociétés." : ""}
            </p>
            {espace.missionsSansFin > 0 ? (
              <p>{espace.missionsSansFin} mission(s) sans fin connue : comptées jusqu&apos;au bout de la plage.</p>
            ) : null}
            {mensuel && espace.periodes.some((l) => l.commence && !l.chargesSaisies) ? (
              <p>
                Des charges mensuelles manquent : l&apos;EBITDA et l&apos;EBIT de ces périodes ne sont pas calculés.{" "}
                <Link href="/administration/charges-mensuelles" className="text-marque-texte underline">
                  Charges mensuelles
                </Link>
              </p>
            ) : null}
          </div>
        </Carte>
      </div>
    </>
  );
}

function Pastille({ href, active, petite, children }: { href: string; active: boolean; petite?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 font-medium transition-colors",
        petite ? "py-0.5 text-xs" : "py-1 text-sm",
        active ? "border-marque bg-marque text-sur-marque" : "border-bordure bg-surface-haute text-texte hover:bg-survol",
      )}
    >
      {children}
    </Link>
  );
}
