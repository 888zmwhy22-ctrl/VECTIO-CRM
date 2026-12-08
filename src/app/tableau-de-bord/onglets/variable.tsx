/**
 * =============================================================================
 *  « Mon variable » (lot « Variable »)
 * =============================================================================
 *  Ce que l'on a gagné, ce qui tombe bientôt, et ce que rapporterait le
 *  prochain démarrage. AUCUN CALCUL ICI : tout vient de `lireVariable`
 *  (règle 21), qui décide aussi qui voit le variable de qui — la pyramide,
 *  jamais la portée. Un manager bascule entre « Moi » et « Mon équipe », et
 *  ouvre le variable d'un n-1 par `?personne=` ; le service refuse un pair.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { euros } from "@/lib/baremes";
import { lireVariable, lireVariableEquipe, type LigneAffichee, type VariableAffiche } from "@/lib/services/variables";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, formaterDate } from "@/lib/utils";

const ADRESSE = "/tableau-de-bord?onglet=variable";

function libelleMois(mois: string, court = false): string {
  return new Date(`${mois}-01T12:00:00`).toLocaleDateString("fr-FR", court ? { month: "short" } : { month: "long", year: "numeric" });
}

const STATUTS: Record<LigneAffichee["statut"], { libelle: string; ton: "succes" | "info" | "neutre" }> = {
  ACQUISE: { libelle: "Acquis", ton: "succes" },
  EN_ATTENTE: { libelle: "En attente", ton: "info" },
  PERDUE: { libelle: "Perdu", ton: "neutre" },
};

export async function OngletVariable({
  parametres,
  onglets,
}: {
  parametres: { vue?: string; personne?: string; annee?: string };
  onglets: ReactNode;
}) {
  const contexte = await contexteLecture();
  if (!contexte.utilisateurId) notFound();
  const vueEquipe = parametres.vue === "equipe";

  const [variable, equipe] = await Promise.all([
    vueEquipe ? null : lireVariable({ personneId: parametres.personne, annee: parametres.annee }, contexte),
    lireVariableEquipe({ annee: parametres.annee }, contexte),
  ]);
  const aUneEquipe = equipe.succes && equipe.donnees.length > 0;

  const bascule = aUneEquipe ? (
    <nav aria-label="Moi ou mon équipe" className="flex gap-1 rounded-lg border border-bordure p-0.5 text-xs">
      {[
        { libelle: "Moi", href: ADRESSE, actif: !vueEquipe && !parametres.personne },
        { libelle: "Mon équipe", href: `${ADRESSE}&vue=equipe`, actif: vueEquipe },
      ].map((lien) => (
        <Link
          key={lien.libelle}
          href={lien.href}
          aria-current={lien.actif ? "page" : undefined}
          className={cn("rounded-md px-3 py-1.5 font-medium", lien.actif ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte")}
        >
          {lien.libelle}
        </Link>
      ))}
    </nav>
  ) : null;

  if (vueEquipe) {
    return (
      <>
        <EnTetePage onglets={onglets} titre="Le variable de mon équipe" sousTitre="Chaque personne placée sous vous, avec les mêmes chiffres que son propre onglet." actions={<div className="flex flex-wrap items-center gap-2">{bascule}{peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_VARIABLE" titre="Le variable de mon équipe" /> : null}</div>} />
        <div className="p-4 sm:p-8">
          {equipe.succes && equipe.donnees.length > 0 ? (
            <Carte>
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    <Th>Personne</Th>
                    <Th>Poste</Th>
                    <Th>Base de calcul</Th>
                    <Th className="text-right">Acquis</Th>
                    <Th className="text-right">En attente</Th>
                    <Th className="text-right">D+ / objectif annuel</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {equipe.donnees.map((ligne) => (
                    <LigneTableau key={ligne.id}>
                      <Td>
                        <Link href={`${ADRESSE}&personne=${ligne.id}`} className="font-medium text-marque-texte hover:underline">
                          {ligne.nom}
                        </Link>
                      </Td>
                      <Td className="text-texte-doux">{ligne.poste ?? "—"}</Td>
                      <Td className="text-texte-doux">{ligne.baseDeCalcul}</Td>
                      <Td className="text-right tabular-nums">{euros(ligne.acquisCentimes)}</Td>
                      <Td className="text-right tabular-nums text-texte-doux">{euros(ligne.enAttenteCentimes)}</Td>
                      <Td className="text-right tabular-nums">
                        {ligne.progression.realise}
                        {ligne.progression.objectif !== null ? ` / ${ligne.progression.objectif.toLocaleString("fr-FR")}` : ""}
                      </Td>
                    </LigneTableau>
                  ))}
                </CorpsTableau>
              </Tableau>
            </Carte>
          ) : (
            <EtatVide titre="Personne à suivre" description="Aucune personne placée sous vous n'a de poste business." rienAFaire />
          )}
        </div>
      </>
    );
  }

  if (!variable || !variable.succes) notFound();
  const v = variable.donnees;
  const autrui = v.personne.id !== contexte.utilisateurId;

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre={autrui ? `Le variable de ${v.personne.nom}` : "Mon variable"}
        sousTitre={bandeau(v)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {bascule}
            {peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_VARIABLE" titre="Variable" /> : null}
            <BoutonLien href="/tableau-de-bord/variable/regles" taille="sm">
              Voir les règles
            </BoutonLien>
          </div>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        {!v.poste && v.lignes.length === 0 ? (
          <EtatVide titre="Pas de variable" description="Aucun poste business ne vous est attribué : demandez-le à qui gère les postes." rienAFaire />
        ) : null}
        {v.repriseRestanteCentimes > 0 ? (
          <p role="status" className="rounded-xl border border-attention/30 bg-attention-doux px-4 py-3 text-sm text-texte">
            Reprise en cours : {euros(v.repriseRestanteCentimes)} restant, déduits du variable des prochains mois — jamais
            au-delà de ce que rapporte un mois.
          </p>
        ) : null}
        <Cartes v={v} />
        <Graphique v={v} />
        <Trimestres v={v} />
        <Detail v={v} />
      </div>
    </>
  );
}

function bandeau(v: VariableAffiche): string {
  const parties = [
    v.poste ? `${v.poste.libelle}` : "Sans poste business",
    v.baremeDepuis ? `barème en vigueur depuis le ${formaterDate(`${v.baremeDepuis}T12:00:00`)}` : "aucun barème en vigueur",
    v.lettreSigneeLe
      ? `lettre d'objectifs ${v.annee} signée le ${formaterDate(`${v.lettreSigneeLe}T12:00:00`)}`
      : `lettre d'objectifs ${v.annee} non signée`,
  ];
  return parties.join(" · ");
}

function Carte1({ titre, valeur, detail, enAvant = false }: { titre: string; valeur: string; detail: string; enAvant?: boolean }) {
  return (
    <div className={cn("rounded-xl border p-4", enAvant ? "border-marque bg-marque-doux" : "border-bordure bg-surface")}>
      <p className="text-xs font-medium text-texte-doux">{titre}</p>
      <p className={cn("mt-1 text-chiffre tabular-nums", enAvant ? "text-marque-texte" : "text-texte")}>{valeur}</p>
      <p className="mt-1 text-xs text-texte-doux">{detail}</p>
    </div>
  );
}

function Cartes({ v }: { v: VariableAffiche }) {
  const { cartes } = v;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Carte1 titre={`Acquis en ${v.annee}`} valeur={euros(cartes.acquisCentimes)} detail="Gagné : la mission a atteint ses trois mois, ou le palier est franchi. Payé le mois qui suit le trimestre." />
      <Carte1
        titre="En attente"
        valeur={euros(cartes.enAttenteCentimes)}
        detail={`${cartes.demarragesVersLeSeuil} D+ en route vers leurs trois mois`}
      />
      <Carte1
        titre="Ton prochain démarrage"
        enAvant
        valeur={cartes.prochainDemarrage ? euros(cartes.prochainDemarrage.totalCentimes) : "—"}
        detail={
          cartes.prochainDemarrage
            ? `${euros(cartes.prochainDemarrage.primeCentimes)} de prime${
                cartes.prochainDemarrage.effetPalierCentimes > 0
                  ? ` + ${euros(cartes.prochainDemarrage.effetPalierCentimes)} de palier ce trimestre`
                  : ""
              }`
            : "Votre barème ne paie pas au démarrage."
        }
      />
      <Carte1
        titre="Une ouverture de compte"
        valeur={cartes.ouverture ? euros(cartes.ouverture.totalCentimes) : "—"}
        detail={
          cartes.ouverture
            ? `${euros(cartes.ouverture.primeOuvertureCentimes)} d'ouverture + la prime du D+`
            : "Votre barème ne paie pas d'ouverture."
        }
      />
    </div>
  );
}

/**
 * « Mes primes dans le temps » : 12 mois passés et 2 à venir, par mois
 * d'acquisition. Acquis en couleur d'accent, prévu en clair et en
 * pointillés, cumul de l'année au-dessus. Un seul axe ; une info-bulle par
 * barre ; le détail ligne par ligne, plus bas, tient lieu de tableau.
 */
function Graphique({ v }: { v: VariableAffiche }) {
  const max = Math.max(1, ...v.graphique.map((mois) => mois.acquisCentimes + mois.prevuCentimes));
  const { statistiques } = v;
  return (
    <Carte>
      <EnTeteCarte
        titre="Mes primes dans le temps"
        sousTitre="Par mois d'acquisition. Le prévu n'est acquis qu'une fois la mission arrivée à ses trois mois."
        action={
          <div className="flex items-center gap-3 text-xs text-texte-doux">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-sm bg-marque" /> Acquis
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-sm border border-dashed border-marque bg-marque-doux" /> Prévu
            </span>
          </div>
        }
      />
      <div className="px-5 pt-6 pb-4">
        <ol className="flex h-48 items-end gap-1.5" aria-label="Primes par mois">
          {v.graphique.map((mois) => {
            const total = mois.acquisCentimes + mois.prevuCentimes;
            const titre = `${libelleMois(mois.mois)} — acquis ${euros(mois.acquisCentimes)}${
              mois.prevuCentimes > 0 ? `, prévu ${euros(mois.prevuCentimes)}` : ""
            }${mois.cumulAnneeCentimes > 0 ? ` · cumul de l'année ${euros(mois.cumulAnneeCentimes)}` : ""}`;
            return (
              <li key={mois.mois} title={titre} aria-label={titre} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                <span className="mb-1 truncate text-xs text-texte-faible tabular-nums">
                  {mois.cumulAnneeCentimes > 0 && mois.acquisCentimes > 0 ? `${Math.round(mois.cumulAnneeCentimes / 100_000)} k€` : ""}
                </span>
                <div className="flex w-full flex-col justify-end gap-0.5" style={{ height: `${(total / max) * 100}%` }}>
                  {mois.prevuCentimes > 0 ? (
                    <div
                      className="w-full rounded-t border border-dashed border-marque bg-marque-doux group-hover:opacity-80"
                      style={{ flexGrow: mois.prevuCentimes }}
                    />
                  ) : null}
                  {mois.acquisCentimes > 0 ? (
                    <div
                      className={cn("w-full bg-marque group-hover:opacity-80", mois.prevuCentimes > 0 ? "" : "rounded-t")}
                      style={{ flexGrow: mois.acquisCentimes }}
                    />
                  ) : null}
                </div>
                <span className={cn("mt-1.5 text-xs", mois.aVenir ? "text-texte-faible" : "text-texte-doux")}>{libelleMois(mois.mois, true)}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <dl className="grid gap-4 border-t border-bordure px-5 py-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-texte-doux">Meilleur mois</dt>
          <dd className="font-semibold tabular-nums">
            {statistiques.meilleurMois ? `${euros(statistiques.meilleurMois.centimes)} en ${libelleMois(statistiques.meilleurMois.mois)}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-texte-doux">Moyenne mensuelle (12 mois)</dt>
          <dd className="font-semibold tabular-nums">{euros(statistiques.moyenneCentimes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-texte-doux">À tomber d&apos;ici 3 mois</dt>
          <dd className="font-semibold tabular-nums">{euros(statistiques.aTomberTroisMoisCentimes)}</dd>
        </div>
      </dl>
    </Carte>
  );
}

function Trimestres({ v }: { v: VariableAffiche }) {
  if (v.trimestres.every((t) => !t.bonus && t.autres.length === 0)) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {v.trimestres.map((trimestre) => {
        const bonus = trimestre.bonus;
        const plusHaut = bonus?.paliers.at(-1)?.seuil ?? 0;
        const progression = bonus && plusHaut > 0 ? Math.min(100, ((bonus.acquis + bonus.enAttente) / plusHaut) * 100) : 0;
        const acquisPct = bonus && plusHaut > 0 ? Math.min(100, (bonus.acquis / plusHaut) * 100) : 0;
        return (
          <div key={trimestre.cle} className={cn("rounded-xl border p-4", trimestre.enCours ? "border-marque" : "border-bordure", "bg-surface")}>
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-texte">{trimestre.libelle}</p>
              {trimestre.enCours ? <Badge ton="accent">En cours</Badge> : trimestre.aVenir ? <Badge ton="neutre">À venir</Badge> : null}
            </div>
            {bonus ? (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-texte-doux">
                  {bonus.acquis} D+ acquis{bonus.enAttente > 0 ? ` · ${bonus.enAttente} en attente` : ""}
                </p>
                <div
                  className="relative h-2 overflow-hidden rounded-full bg-survol"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={plusHaut}
                  aria-valuenow={bonus.acquis + bonus.enAttente}
                  aria-label={`Progression vers le palier le plus haut (${plusHaut} D+)`}
                >
                  <div className="absolute inset-y-0 left-0 bg-marque-doux" style={{ width: `${progression}%` }} />
                  <div className="absolute inset-y-0 left-0 bg-marque" style={{ width: `${acquisPct}%` }} />
                </div>
                <ul className="flex flex-wrap gap-x-3 text-xs text-texte-doux">
                  {bonus.paliers.map((palier) => (
                    <li key={palier.seuil} className={bonus.acquis >= palier.seuil ? "font-semibold text-texte" : undefined}>
                      {palier.seuil} D+ → {euros(palier.montantCentimes)}
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-texte">
                  {euros(bonus.montantCentimes)}
                  {bonus.potentielCentimes > bonus.montantCentimes ? (
                    <span className="text-texte-doux"> · {euros(bonus.potentielCentimes)} si les D+ en attente aboutissent</span>
                  ) : null}
                </p>
                {bonus.manquePourSuivant !== null && !trimestre.aVenir ? (
                  <p className="text-xs text-marque-texte">
                    Plus que {bonus.manquePourSuivant} D+ pour le palier suivant
                  </p>
                ) : null}
              </div>
            ) : null}
            {trimestre.autres.map((autre) => (
              <div key={autre.type} className="mt-3 border-t border-bordure pt-2 text-xs">
                <p className="font-medium text-texte">
                  {autre.libelle} · {euros(autre.montantCentimes)}
                </p>
                <p className="text-texte-doux">
                  {STATUTS[autre.statut].libelle}
                  {autre.precision ? ` · ${autre.precision}` : ""}
                </p>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Detail({ v }: { v: VariableAffiche }) {
  return (
    <Carte>
      <EnTeteCarte
        titre="Le détail, ligne par ligne"
        sousTitre={v.detailMargeMasque ? "Le détail des lignes calculées sur la marge est réservé à qui voit les coûts." : undefined}
      />
      {v.lignes.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucune prime cette année pour l&apos;instant.</p>
      ) : (
        <Tableau>
          <EnTeteTableau>
            <tr>
              <Th>Date</Th>
              <Th>Événement</Th>
              <Th>Compte</Th>
              <Th>Consultant</Th>
              <Th>Statut</Th>
              <Th className="text-right">Montant</Th>
            </tr>
          </EnTeteTableau>
          <CorpsTableau>
            {v.lignes.map((ligne) => (
              <LigneTableau key={ligne.cle}>
                <Td className="whitespace-nowrap tabular-nums">{formaterDate(`${ligne.date}T12:00:00`)}</Td>
                <Td>{ligne.libelle}</Td>
                <Td className="text-texte-doux">{ligne.compte ?? "—"}</Td>
                <Td className="text-texte-doux">{ligne.consultant ?? "—"}</Td>
                <Td>
                  <Badge ton={STATUTS[ligne.statut].ton}>{STATUTS[ligne.statut].libelle}</Badge>
                  {ligne.precision ? <span className="mt-0.5 block text-xs text-texte-doux">{ligne.precision}</span> : null}
                  {ligne.statut === "EN_ATTENTE" && ligne.prevueLe ? (
                    <span className="block text-xs text-texte-faible">
                      acquisition prévue en {libelleMois(ligne.prevueLe.slice(0, 7))} (estimée)
                    </span>
                  ) : null}
                </Td>
                <Td className={cn("text-right tabular-nums", ligne.statut === "PERDUE" ? "text-texte-faible line-through" : "")}>
                  {euros(ligne.montantCentimes)}
                </Td>
              </LigneTableau>
            ))}
          </CorpsTableau>
        </Tableau>
      )}
    </Carte>
  );
}
