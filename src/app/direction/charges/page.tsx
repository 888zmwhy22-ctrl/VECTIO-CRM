/**
 * =============================================================================
 *  Finance › Charges (lot « Charges détaillées »)
 * =============================================================================
 *  Les charges d'une société, POSTE PAR POSTE : loyer, voitures, honoraires…
 *  Chaque poste est d'exploitation (il fait l'EBITDA) ou d'amortissement (il
 *  ne fait que l'EBIT). Deux vues : le MOIS, où l'on saisit dans la ligne, et
 *  l'ANNÉE, les postes en lignes et les douze mois en colonnes.
 *
 *  Un mois non saisi PROPOSE les montants du dernier mois saisi : rien n'est
 *  écrit tant qu'on ne les confirme pas ou qu'on n'en tape pas un. Toutes les
 *  barrières sont dans le service (`services/charges.ts`).
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionEtatVide, ActionPrincipale, BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { peutSaisirFinance } from "@/lib/services/finance-acces";
import {
  lireChargesDeLAnneeDetaillees,
  lireChargesDuMois,
  type LignePosteDuMois,
} from "@/lib/services/charges";
import { societesPorteusesDe } from "@/lib/services/societes";
import { decalerMois, estMoisValide, moisDe, type Mois } from "@/lib/finance/valeurs";
import { TYPES_POSTE_CHARGE } from "@/lib/referentiels";
import {
  AjoutPoste,
  ConfirmerMois,
  CorbeillePoste,
  LibellePoste,
  MontantPoste,
  RecopierJusquEnDecembre,
} from "@/app/direction/charges/charges-client";
import { cn } from "@/lib/utils";

import { SuppressionDeLaFiche } from "@/components/suppression/suppression-de-la-fiche";

export const metadata: Metadata = { title: "Charges" };
export const dynamic = "force-dynamic";

const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const NOMS_MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const libelleMois = (mois: Mois) => `${NOMS_MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
/** Un montant en euros, à l'euro près : la vue se lit d'un coup d'œil, la saisie garde les centimes. */
const euros = (centimes: number) => `${Math.round(centimes / 100).toLocaleString("fr-FR")} €`;
const eurosCourts = (centimes: number) => Math.round(centimes / 100).toLocaleString("fr-FR");

type Parametres = { societe?: string | string[]; mois?: string | string[]; vue?: string | string[] };
const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur);

export default async function PageCharges({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const societes = await societesPorteusesDe(contexte);
  if (societes.length === 0) notFound();
  const demandee = premier(parametres.societe);
  const societe = societes.find((s) => s.code === demandee) ?? societes[0];
  const moisDemande = premier(parametres.mois);
  const mois: Mois = estMoisValide(moisDemande) ? moisDemande : moisDe(new Date());
  const vueAnnee = premier(parametres.vue) === "annee";
  const lectureSeule = !peutSaisirFinance(contexte);

  const adresse = (changements: { societe?: string; mois?: Mois; annee?: boolean }) => {
    const p = new URLSearchParams({
      societe: changements.societe ?? societe.code,
      mois: changements.mois ?? mois,
    });
    if (changements.annee ?? vueAnnee) p.set("vue", "annee");
    return `/direction/charges?${p.toString()}`;
  };
  const pas = vueAnnee ? 12 : 1;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Direction", href: "/direction" }, { libelle: "Charges" }]}
        titre="Charges"
        sousTitre="Poste par poste et par société : l'exploitation fait l'EBITDA (marge − charges d'exploitation), l'amortissement ne fait que l'EBIT."
        actions={
          <>
            <BoutonLien href="/direction" taille="sm">
              Espace Finance
            </BoutonLien>
            {lectureSeule || vueAnnee ? null : <ActionPrincipale href="#ajouter-poste">Ajouter un poste</ActionPrincipale>}
          </>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          {societes.map((s) => (
            <Link
              key={s.code}
              href={adresse({ societe: s.code })}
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
          <BoutonLien href={adresse({ mois: decalerMois(mois, -pas) })} taille="sm" aria-label={vueAnnee ? "Année précédente" : "Mois précédent"}>
            ←
          </BoutonLien>
          <span className="min-w-36 px-1 text-center text-sm font-semibold text-texte first-letter:uppercase" data-mois-charges={mois}>
            {vueAnnee ? mois.slice(0, 4) : libelleMois(mois)}
          </span>
          <BoutonLien href={adresse({ mois: decalerMois(mois, pas) })} taille="sm" aria-label={vueAnnee ? "Année suivante" : "Mois suivant"}>
            →
          </BoutonLien>
          <span className="mx-2 h-5 w-px bg-bordure" aria-hidden />
          <div className="flex rounded-lg border border-bordure bg-surface-haute p-0.5" role="group" aria-label="Vue">
            {[
              { annee: false, libelle: "Mois" },
              { annee: true, libelle: "Année" },
            ].map((choix) => (
              <Link
                key={choix.libelle}
                href={adresse({ annee: choix.annee })}
                aria-current={choix.annee === vueAnnee ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 text-sm font-medium transition-colors",
                  choix.annee === vueAnnee ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte",
                )}
              >
                {choix.libelle}
              </Link>
            ))}
          </div>
        </div>

        {vueAnnee ? (
          <VueAnnee entite={societe.code} nomSociete={societe.nom} annee={Number(mois.slice(0, 4))} />
        ) : (
          <VueMois entite={societe.code} nomSociete={societe.nom} mois={mois} lectureSeule={lectureSeule} />
        )}
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
//  La vue « Mois »
// -----------------------------------------------------------------------------

function GrandeCarte({ libelle, centimes, aide, fort }: { libelle: string; centimes: number; aide: string; fort?: boolean }) {
  return (
    <div className={cn("rounded-xl border bg-surface-haute px-5 py-4", fort ? "border-marque" : "border-bordure")}>
      <span className="block text-sm font-semibold text-texte-doux">{libelle}</span>
      <span className="mt-1 block text-chiffre text-texte tabular-nums" data-export-chiffre={libelle}>
        {euros(centimes)}
      </span>
      <span className="mt-1 block text-sm text-texte-doux">{aide}</span>
    </div>
  );
}

async function VueMois({ entite, nomSociete, mois, lectureSeule }: { entite: string; nomSociete: string; mois: Mois; lectureSeule: boolean }) {
  const contexte = await contexteLecture();
  const resultat = await lireChargesDuMois({ entite, mois }, contexte);
  if (!resultat.succes) notFound();
  const lu = resultat.donnees;
  const vide = lu.postes.length === 0;
  const aucunMontant = lu.postes.every((p) => p.montantCentimes === null);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <GrandeCarte libelle="Charges d'exploitation" centimes={lu.totaux.exploitationCentimes} aide="descendent l'EBITDA" />
        <GrandeCarte libelle="Amortissements" centimes={lu.totaux.amortissementsCentimes} aide="descendent l'EBIT seulement" />
        <GrandeCarte libelle="Total" centimes={lu.totaux.totalCentimes} aide={`${nomSociete} · ${libelleMois(mois)}`} fort />
      </div>

      {lu.propose && lu.proposeDepuis ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-marque bg-surface-haute px-5 py-3" data-charges-proposees="">
          <p className="text-sm text-texte">
            Ce mois n&apos;est pas encore saisi : les montants sont ceux de <strong>{libelleMois(lu.proposeDepuis)}</strong>, en
            italique. Ils comptent déjà, comme « estimés », dans l&apos;EBITDA de l&apos;espace Finance.
          </p>
          {lectureSeule ? null : <ConfirmerMois entite={entite} mois={mois} />}
        </div>
      ) : null}

      <Carte className="overflow-hidden">
        <EnTeteCarte
          titre={`Postes de ${nomSociete}`}
          sousTitre={
            lectureSeule
              ? "En lecture seule."
              : "Tapez un montant dans sa ligne : il s'enregistre en quittant la case. Cliquez un libellé pour le renommer. La corbeille retire le poste à partir de ce mois ; les mois d'avant le gardent."
          }
        />
        {vide ? (
          <EtatVide
            titre="Aucun poste de charges pour cette société"
            description={
              lectureSeule
                ? "Les Founders ajoutent les postes : loyer, voitures, salaires de direction, outils, honoraires…"
                : "Ajoutez vos postes : loyer, voitures, salaires de direction, outils, honoraires, amortissement du matériel…"
            }
            {...(lectureSeule
              ? { rienAFaire: true as const }
              : { action: <ActionEtatVide href="#ajouter-poste">Ajouter un poste</ActionEtatVide> })}
          />
        ) : (
          <div className="divide-y divide-bordure">
            {TYPES_POSTE_CHARGE.map((type) => {
              const postes = lu.postes.filter((p) => p.type === type.valeur);
              if (postes.length === 0) return null;
              return (
                <section key={type.valeur} aria-label={type.libelle}>
                  <h3 className="bg-surface-basse px-5 py-2 text-xs font-semibold uppercase tracking-wide text-texte-doux">
                    {type.valeur === "EXPLOITATION" ? "Exploitation · compte dans l'EBITDA" : "Amortissement · compte dans l'EBIT"}
                  </h3>
                  <ul className="divide-y divide-bordure">
                    {postes.map((poste) => (
                      <LignePoste key={poste.id} poste={poste} mois={mois} propose={lu.propose} lectureSeule={lectureSeule} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        {lu.postesRetires > 0 ? (
          <p className="border-t border-bordure px-5 py-2 text-xs text-texte-doux">
            {lu.postesRetires} poste{lu.postesRetires > 1 ? "s" : ""} retiré{lu.postesRetires > 1 ? "s" : ""} : ne compte
            {lu.postesRetires > 1 ? "nt" : ""} plus à partir de ce mois ; les mois d&apos;avant gardent leurs montants (vue « Année »).
          </p>
        ) : null}
        {lu.retiresSansMontant.length > 0 && !lectureSeule ? (
          <ul className="divide-y divide-bordure border-t border-bordure" data-postes-retires-sans-montant>
            {lu.retiresSansMontant.map((poste) => (
              <li key={poste.id} className="flex flex-wrap items-center gap-3 px-5 py-2 text-xs text-texte-doux">
                <span>
                  « {poste.libelle} », retiré sans avoir jamais porté de montant
                </span>
                <span className="ml-auto">
                  <SuppressionDeLaFiche objet="POSTE_CHARGE" id={poste.id} />
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Carte>

      {lectureSeule ? null : (
        <div className="space-y-4">
          {!vide && !aucunMontant && mois.slice(5, 7) !== "12" ? <RecopierJusquEnDecembre entite={entite} mois={mois} /> : null}
          <AjoutPoste entite={entite} />
        </div>
      )}
    </>
  );
}

function LignePoste({ poste, mois, propose, lectureSeule }: { poste: LignePosteDuMois; mois: Mois; propose: boolean; lectureSeule: boolean }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2" data-poste-charge={poste.id}>
      {lectureSeule ? (
        <>
          <span className="min-w-0 flex-1 text-sm font-medium text-texte">{poste.libelle}</span>
          <span className={cn("text-sm tabular-nums", propose ? "italic text-texte-doux" : "text-texte")}>
            {poste.montantCentimes === null ? "—" : euros(poste.montantCentimes)}
          </span>
        </>
      ) : (
        <>
          <LibellePoste posteId={poste.id} libelle={poste.libelle} />
          <MontantPoste posteId={poste.id} mois={mois} montantCentimes={poste.montantCentimes} propose={propose} libelle={poste.libelle} />
          <CorbeillePoste posteId={poste.id} mois={mois} libelle={poste.libelle} libelleMois={libelleMois(mois)} />
        </>
      )}
    </li>
  );
}

// -----------------------------------------------------------------------------
//  La vue « Année »
// -----------------------------------------------------------------------------

async function VueAnnee({ entite, nomSociete, annee }: { entite: string; nomSociete: string; annee: number }) {
  const contexte = await contexteLecture();
  const resultat = await lireChargesDeLAnneeDetaillees({ entite, annee }, contexte);
  if (!resultat.succes) notFound();
  const lu = resultat.donnees;
  const cellule = (valeur: number | null | undefined) => (valeur === undefined ? "" : valeur === null ? "—" : eurosCourts(valeur));
  const ligneTotal = (libelle: string, cle: "exploitationCentimes" | "amortissementsCentimes" | "totalCentimes", fort = false) => (
    <tr className={cn("border-t border-bordure", fort ? "bg-surface-haute font-semibold text-texte" : "text-texte")}>
      <th scope="row" className="px-3 py-2 text-left font-semibold">
        {libelle}
      </th>
      {lu.totaux.map((t, i) => (
        <td key={lu.mois[i]} className={cn("px-2 py-2 text-right", lu.proposes[i] ? "italic text-texte-doux" : "")}>
          {eurosCourts(t[cle])}
        </td>
      ))}
      <td className="px-3 py-2 text-right font-semibold" data-export-chiffre={`${libelle} ${annee}`}>
        {eurosCourts(lu.totalAnnee[cle])}
      </td>
    </tr>
  );

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre={`${nomSociete} · ${annee}`}
        sousTitre="En euros. En italique, un mois pas encore saisi : il reprend le dernier mois saisi. « — » : aucun montant ; vide : le poste n'existait plus."
      />
      {lu.postes.length === 0 ? (
        <EtatVide
          titre="Aucun poste de charges cette année"
          description="Les postes s'ajoutent depuis la vue « Mois »."
          action={<ActionEtatVide href={`/direction/charges?societe=${encodeURIComponent(entite)}&mois=${annee}-01`}>Ouvrir la vue « Mois »</ActionEtatVide>}
        />
      ) : (
        <table className="w-full table-fixed text-sm tabular-nums" data-charges-annee="">
          <colgroup>
            <col className="w-52" />
            {lu.mois.map((m) => (
              <col key={m} />
            ))}
            <col className="w-24" />
          </colgroup>
          <thead>
            <tr className="bg-surface-basse text-xs text-texte-doux">
              <th scope="col" className="px-3 py-2 text-left font-semibold">
                Poste
              </th>
              {lu.mois.map((m, i) => (
                <th key={m} scope="col" className={cn("px-2 py-2 text-right font-semibold", lu.proposes[i] ? "italic" : "")}>
                  <Link href={`/direction/charges?societe=${encodeURIComponent(entite)}&mois=${m}`} className="hover:text-texte hover:underline">
                    {NOMS_MOIS_COURTS[i]}
                  </Link>
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Année
              </th>
            </tr>
          </thead>
          <tbody>
            {lu.postes.map((poste) => (
              <tr key={poste.id} className="border-t border-bordure text-texte">
                <th scope="row" className="truncate px-3 py-2 text-left font-medium" title={poste.libelle}>
                  {poste.libelle}
                  <span className="ml-1 text-xs font-normal text-texte-doux">{poste.type === "AMORTISSEMENT" ? "· amort." : ""}</span>
                </th>
                {poste.mois.map((valeur, i) => (
                  <td key={lu.mois[i]} className={cn("px-2 py-2 text-right", lu.proposes[i] ? "italic text-texte-doux" : "")}>
                    {cellule(valeur)}
                  </td>
                ))}
                <td className="px-3 py-2 text-right font-medium">
                  {eurosCourts(poste.mois.reduce<number>((somme, v) => somme + (v ?? 0), 0))}
                </td>
              </tr>
            ))}
            {ligneTotal("Exploitation", "exploitationCentimes")}
            {ligneTotal("Amortissements", "amortissementsCentimes")}
            {ligneTotal("Total", "totalCentimes", true)}
          </tbody>
        </table>
      )}
    </Carte>
  );
}
