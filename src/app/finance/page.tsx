/**
 * =============================================================================
 *  L'espace Finance (lot 17)
 * =============================================================================
 *  UN SEUL ÉCRAN (décision de Louis du 07/12/2026) : l'année mois par mois,
 *  prévu et réel ; les missions du mois avec leur CRA et leurs factures ; les
 *  créances par client. Réservé à `VOIR_FINANCE` ; la saisie à
 *  `SAISIR_FINANCE`. Tout fonctionne SANS Qonto ni Payfit : ils ne font, s'ils
 *  sont allumés, que remplir les mêmes champs.
 *
 *  L'écran ne calcule rien (règle 21) : `lireEspaceFinance` lui donne chaque
 *  chiffre, et le Groupe y est déjà la somme de ses sociétés.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireEspaceFinance, SOCIETE_GROUPE, type LigneEspaceFinance } from "@/lib/services/pilotage";
import { aLaPermission } from "@/lib/services/droits";
import { LigneMissionFinance } from "@/app/finance/ligne-mission";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Finance" };
export const dynamic = "force-dynamic";

const NOMS_MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const NOMS_MOIS_LONGS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

type Parametres = { societe?: string | string[]; annee?: string | string[]; mois?: string | string[] };
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

/** Un montant en euros entiers, sans décimales : un tableau de douze mois se lit mieux ainsi. */
const montant = (centimes: number | null) =>
  centimes === null ? "—" : `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;
const taux = (valeur: number | null) => (valeur === null ? "—" : `${valeur} %`);

type Indicateur = {
  libelle: string;
  source: string;
  valeur: (ligne: LigneEspaceFinance) => string;
  /** Pourquoi une case vaut « — », dit au survol. */
  pourquoi?: (ligne: LigneEspaceFinance) => string | undefined;
  separateur?: boolean;
};

export default async function PageFinance({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const maintenant = new Date();
  const anneeDemandee = Number(premier(parametres.annee));
  const annee = Number.isInteger(anneeDemandee) && anneeDemandee >= 2000 && anneeDemandee <= 2100 ? anneeDemandee : maintenant.getFullYear();
  const moisDemande = Number(premier(parametres.mois));
  const mois = Number.isInteger(moisDemande) && moisDemande >= 1 && moisDemande <= 12 ? moisDemande : maintenant.getMonth() + 1;

  const resultat = await lireEspaceFinance({ societe: premier(parametres.societe), annee, mois }, contexte, maintenant);
  if (!resultat.succes) notFound();
  const espace = resultat.donnees;
  const peutSaisir = aLaPermission(contexte, "SAISIR_FINANCE");

  const adresse = (changements: Partial<{ societe: string; annee: number; mois: number }>) => {
    const cible = { societe: espace.societe, annee, mois, ...changements };
    return `/finance?societe=${encodeURIComponent(cible.societe)}&annee=${cible.annee}&mois=${cible.mois}`;
  };

  const coutsManquants = (ligne: LigneEspaceFinance) =>
    !ligne.clos
      ? "Le mois n'est pas clos."
      : !espace.voitLesCouts
        ? "Réservé à « voir toutes les rémunérations »."
        : ligne.coutsManquants > 0
          ? `${ligne.coutsManquants} coût(s) non renseigné(s) : la marge n'est pas comptée à zéro.`
          : undefined;
  const sansCharges = (ligne: LigneEspaceFinance) => (ligne.chargesSaisies ? undefined : "Charges du mois non saisies.");

  const indicateurs: Indicateur[] = [
    { libelle: "CA prévu", source: "missions", valeur: (l) => montant(l.caPrevuCentimes) },
    { libelle: "CA réalisé", source: "CRA validés × TJM", valeur: (l) => montant(l.caRealiseCentimes) },
    { libelle: "CA facturé", source: "factures (HT)", valeur: (l) => montant(l.caFactureCentimes) },
    {
      libelle: "Marge prévue",
      source: "TJM − coût journalier",
      separateur: true,
      valeur: (l) => `${montant(l.margePrevueCentimes)}${l.margePrevueComplete ? "" : " *"}`,
      pourquoi: (l) => (l.margePrevueComplete ? undefined : "Des missions sans coût connu : leur CA n'y est pas."),
    },
    { libelle: "Marge réelle", source: "facturé − coûts réels", valeur: (l) => montant(l.margeReelleCentimes), pourquoi: coutsManquants },
    { libelle: "Occupation prévue", source: "jours prévus", separateur: true, valeur: (l) => taux(l.occupationPrevue) },
    { libelle: "Occupation réelle", source: "jours des CRA", valeur: (l) => taux(l.occupationReelle) },
    {
      libelle: "EBITDA prévu",
      source: "marge prévue − charges",
      separateur: true,
      valeur: (l) => montant(l.ebitdaPrevuCentimes),
      pourquoi: (l) => sansCharges(l) ?? (l.margePrevueComplete ? undefined : "Marge prévue incomplète."),
    },
    {
      libelle: "EBITDA réel",
      source: "marge réelle − charges",
      valeur: (l) => montant(l.ebitdaReelCentimes),
      pourquoi: (l) => coutsManquants(l) ?? sansCharges(l),
    },
    {
      libelle: "EBIT prévu",
      source: "EBITDA − amortissements",
      separateur: true,
      valeur: (l) => montant(l.ebitPrevuCentimes),
      pourquoi: (l) => sansCharges(l),
    },
    {
      libelle: "EBIT réel",
      source: "EBITDA − amortissements",
      valeur: (l) => montant(l.ebitReelCentimes),
      pourquoi: (l) => coutsManquants(l) ?? sansCharges(l),
    },
  ];

  const nomSociete =
    espace.societe === SOCIETE_GROUPE ? "Groupe" : (espace.societes.find((s) => s.code === espace.societe)?.nom ?? espace.societe);

  return (
    <>
      <EnTetePage
        titre="Finance"
        sousTitre="Prévu et réel, mois par mois ; CRA et factures du mois ; créances clients. Tout se saisit ici, sans Qonto ni Payfit."
        actions={
          peutSaisir ? (
            <BoutonLien href="/administration/charges-mensuelles" taille="sm">
              Charges mensuelles
            </BoutonLien>
          ) : null
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        {/* Sélecteurs : société (ou Groupe = somme), année, mois. */}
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
          <span className="mx-2 h-5 w-px bg-bordure" aria-hidden />
          <BoutonLien href={adresse({ annee: annee - 1 })} taille="sm" aria-label="Année précédente">
            ← {annee - 1}
          </BoutonLien>
          <span className="px-1 text-sm font-semibold text-texte">{annee}</span>
          <BoutonLien href={adresse({ annee: annee + 1 })} taille="sm" aria-label="Année suivante">
            {annee + 1} →
          </BoutonLien>
        </div>

        {/* ------------------------------------------------------------------ */}
        {/*  1. L'année, mois par mois                                         */}
        {/* ------------------------------------------------------------------ */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={`${nomSociete} · ${annee}`}
            sousTitre={
              espace.societe === SOCIETE_GROUPE
                ? "Le Groupe est la somme de ses sociétés. Le réel s'arrête au mois en cours ; la marge réelle et l'EBITDA réel, au dernier mois clos."
                : "Le réel s'arrête au mois en cours ; la marge réelle et l'EBITDA réel, au dernier mois clos."
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[72rem] text-sm" data-espace-finance-annee>
              <thead className="border-b border-bordure bg-surface-basse">
                <tr>
                  <th scope="col" className="px-3.5 py-3 text-left text-xs font-semibold text-texte-doux uppercase">
                    Indicateur
                  </th>
                  {espace.lignes.map((ligne, i) => (
                    <th key={ligne.mois} scope="col" className="px-2 py-3 text-right text-xs font-semibold text-texte-doux uppercase">
                      <Link href={adresse({ mois: i + 1 })} className={cn("hover:text-texte", i + 1 === mois && "text-marque-texte underline")}>
                        {NOMS_MOIS[i]}
                      </Link>
                    </th>
                  ))}
                  <th scope="col" className="px-3.5 py-3 text-right text-xs font-semibold text-texte uppercase">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {indicateurs.map((indicateur) => (
                  <tr key={indicateur.libelle} className={cn("hover:bg-survol", indicateur.separateur && "border-t border-bordure")}>
                    <th scope="row" className="px-3.5 py-2 text-left font-medium whitespace-nowrap text-texte">
                      {indicateur.libelle}
                      <span className="block text-xs font-normal text-texte-doux">{indicateur.source}</span>
                    </th>
                    {espace.lignes.map((ligne) => (
                      <td
                        key={ligne.mois}
                        title={indicateur.pourquoi?.(ligne)}
                        className={cn("px-2 py-2 text-right whitespace-nowrap tabular-nums", !ligne.commence && "text-texte-doux")}
                        data-mois={ligne.mois}
                        data-indicateur={indicateur.libelle}
                      >
                        {indicateur.valeur(ligne)}
                      </td>
                    ))}
                    <td
                      className="px-3.5 py-2 text-right font-semibold whitespace-nowrap tabular-nums"
                      data-mois="total"
                      data-indicateur={indicateur.libelle}
                      title={indicateur.pourquoi?.(espace.total)}
                      data-export-chiffre={`${indicateur.libelle} ${annee}`}
                    >
                      {indicateur.valeur(espace.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-1 border-t border-bordure px-5 py-3 text-xs text-texte-doux">
            <p>
              « — » : rien à dire encore (mois à venir, non clos) ou une donnée manque — le survol dit laquelle. Un coût
              inconnu n&apos;est jamais compté à zéro ; « * » : marge prévue sans les missions dont le coût est inconnu.
            </p>
            {espace.missionsSansFin > 0 ? (
              <p>{espace.missionsSansFin} mission(s) sans fin connue : comptées jusqu&apos;au 31 décembre.</p>
            ) : null}
            {espace.lignes.some((ligne) => ligne.commence && !ligne.chargesSaisies) ? (
              <p>
                Des charges mensuelles manquent : l&apos;EBITDA et l&apos;EBIT de ces mois ne sont pas calculés.{" "}
                {peutSaisir ? (
                  <Link href="/administration/charges-mensuelles" className="text-marque-texte underline">
                    Les saisir
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  2. Les missions du mois                                            */}
        {/* ------------------------------------------------------------------ */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={`Missions de ${NOMS_MOIS_LONGS[mois - 1]} ${annee}`}
            sousTitre={
              peutSaisir
                ? "CRA et factures du mois. La saisie s'ouvre sur la ligne ; ce qui vient de Payfit ou de Qonto se lit sans se modifier."
                : "CRA et factures du mois."
            }
          />
          {/* Sous l'en-tête, pas dans son coin : douze pastilles y écrasaient
              le sous-titre sur un écran étroit. */}
          <div className="flex flex-wrap gap-1 border-b border-bordure px-5 pb-3">
            {NOMS_MOIS.map((nom, i) => (
              <Pastille key={nom} href={adresse({ mois: i + 1 })} active={i + 1 === mois} petite>
                {nom}
              </Pastille>
            ))}
          </div>
          {espace.missions.length === 0 ? (
            <EtatVide titre="Aucune mission ce mois-ci" description="Ni jours prévus, ni CRA, ni facture pour ce mois." />
          ) : (
            <Tableau enCartes data-espace-finance-missions>
              <EnTeteTableau>
                <tr>
                  <Th>Consultant · client</Th>
                  <Th className="text-right">Jours prévus</Th>
                  <Th>CRA</Th>
                  <Th>Factures</Th>
                  <Th className="text-right">{peutSaisir ? "Saisir" : ""}</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {espace.missions.map((mission) => (
                  <LigneMissionFinance key={mission.id} mission={mission} mois={espace.mois} peutSaisir={peutSaisir} colonnes={5} />
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>

        {/* ------------------------------------------------------------------ */}
        {/*  3. Les créances clients                                            */}
        {/* ------------------------------------------------------------------ */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Créances clients"
            sousTitre="Ce qui reste à encaisser aujourd'hui (TTC), échu ou non, toutes années confondues."
            action={
              <Badge ton={espace.creancesTotal.echuCentimes > 0 ? "attention" : "succes"}>
                {montant(espace.creancesTotal.echuCentimes)} échu
              </Badge>
            }
          />
          {espace.creances.length === 0 ? (
            <EtatVide titre="Aucune créance" description="Toutes les factures sont réglées." />
          ) : (
            <Tableau enCartes>
              <EnTeteTableau>
                <tr>
                  <Th>Client</Th>
                  <Th className="text-right">Échu</Th>
                  <Th className="text-right">Non échu</Th>
                  <Th className="text-right">Total</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {espace.creances.map((creance) => (
                  <LigneTableau key={creance.client}>
                    <Td libelle="Client">
                      {creance.client}
                      <span className="block text-xs text-texte-doux">{creance.factures} facture(s)</span>
                    </Td>
                    <Td libelle="Échu" className={cn("text-right tabular-nums", creance.echuCentimes > 0 && "font-semibold text-danger")}>
                      {montant(creance.echuCentimes)}
                    </Td>
                    <Td libelle="Non échu" className="text-right tabular-nums">
                      {montant(creance.nonEchuCentimes)}
                    </Td>
                    <Td libelle="Total" className="text-right tabular-nums">
                      {montant(creance.echuCentimes + creance.nonEchuCentimes)}
                    </Td>
                  </LigneTableau>
                ))}
                <LigneTableau>
                  <Td className="font-semibold">Total</Td>
                  <Td className="text-right font-semibold tabular-nums" data-export-chiffre="Créances échues">
                    {montant(espace.creancesTotal.echuCentimes)}
                  </Td>
                  <Td className="text-right font-semibold tabular-nums" data-export-chiffre="Créances non échues">
                    {montant(espace.creancesTotal.nonEchuCentimes)}
                  </Td>
                  <Td className="text-right font-semibold tabular-nums">
                    {montant(espace.creancesTotal.echuCentimes + espace.creancesTotal.nonEchuCentimes)}
                  </Td>
                </LigneTableau>
              </CorpsTableau>
            </Tableau>
          )}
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
