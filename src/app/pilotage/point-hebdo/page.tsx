/**
 * =============================================================================
 *  Point hebdo (lot 10f, maquette PointHebdo.dc.html)
 * =============================================================================
 *  À gauche, mon équipe et l'état de son point cette semaine-là, puis
 *  l'historique de la personne affichée. Au centre, le point : les chiffres
 *  de la semaine contre les objectifs (ceux de la grille d'activité, figés à
 *  l'envoi), les faits marquants (des liens vers les fiches), l'analyse de la
 *  personne et le commentaire de sa ligne.
 *
 *  AUCUNE ENTRÉE DE MENU (règle 34) : on arrive ici depuis la grille
 *  d'activité, « Ma journée » et la bulle d'actions. TOUT vient de
 *  `lirePointHebdo` : qui voit, qui valide, ce qui est figé — l'écran
 *  n'affiche que ce que le service a décidé.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { Metadata } from "next";
import Link from "next/link";
import { format, getISOWeek } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EtatVide } from "@/components/ui/primitives";
import { FormulairePoint } from "@/app/pilotage/point-hebdo/formulaire-point";
import { GestesLigne } from "@/app/pilotage/point-hebdo/gestes-ligne";
import { ETATS_POINT_HEBDO, FAITS_MARQUANTS, type EtatPointHebdo } from "@/lib/referentiels";
import type { EtatCase } from "@/lib/rythme";
import { dateDeCle } from "@/lib/periodes";
import { lirePointHebdo, type ChiffrePoint } from "@/lib/services/points-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { cn, formaterDateHeure } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Point hebdo" };

/** Un paramètre d'adresse peut arriver plusieurs fois : on garde le premier, sciemment. */
function premier(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

function adresse(personneId: string, semaine: string) {
  return `/pilotage/point-hebdo?personne=${encodeURIComponent(personneId)}&semaine=${semaine}`;
}

function BadgeEtat({ etat, petit = false }: { etat: EtatPointHebdo; petit?: boolean }) {
  const entree = ETATS_POINT_HEBDO.find((e) => e.valeur === etat) ?? ETATS_POINT_HEBDO[0];
  return (
    <Badge ton={entree.ton} petit={petit}>
      {entree.libelle}
    </Badge>
  );
}

const BARRES: Record<EtatCase, string> = {
  ATTEINT: "bg-case-atteint",
  PRESQUE: "bg-case-presque",
  A_MI_CHEMIN: "bg-case-mi-chemin",
  EN_RETARD: "bg-case-en-retard",
  TRES_EN_RETARD: "bg-case-tres-en-retard",
  NEUTRE: "bg-texte-faible",
  PLANIFIE: "bg-marque",
};

/** « +2 », « −1 », « = » : l'évolution dans l'unité de l'indicateur (règle 21). */
function evolution(chiffre: ChiffrePoint): { texte: string; ton: string } | null {
  if (chiffre.valeurPrecedente === null) return null;
  const ecart = chiffre.valeur - chiffre.valeurPrecedente;
  if (ecart === 0) return { texte: "=", ton: "text-texte-doux" };
  return ecart > 0
    ? { texte: `+${ecart}`, ton: "text-succes" }
    : { texte: `−${Math.abs(ecart)}`, ton: "text-attention" };
}

/** « 1,9 » : un objectif ramené du mois à la semaine garde sa décimale, à la française. */
function nombre(valeur: number) {
  return valeur.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

function jourLong(date: Date) {
  return format(date, "EEEE d MMMM", { locale: fr });
}

export default async function PointHebdoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const resultat = await lirePointHebdo(
    { personneId: premier(parametres.personne) || null, semaine: premier(parametres.semaine) || null },
    contexte,
  );
  const filAriane = [{ libelle: "Tableau de bord", href: "/tableau-de-bord" }, { libelle: "Point hebdo" }];

  if (!resultat.succes) {
    return (
      <>
        <EnTetePage titre="Point hebdo" filAriane={filAriane} />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Point hebdo indisponible" description={resultat.message} rienAFaire />
        </div>
      </>
    );
  }

  const vue = resultat.donnees;
  const { personne, semaine, point } = vue;
  const semainePrecedente = `S${getISOWeek(dateDeCle(semaine.precedente))}`;
  const statutLong =
    vue.etat === "VALIDE"
      ? point?.validePar
        ? `Validé par ${point.validePar}${point.valideALaPlaceDe ? `, à la place de ${point.valideALaPlaceDe}` : ""}`
        : "Validé"
      : vue.etat === "REMPLI"
        ? vue.validateur
          ? `Rempli · à valider par ${vue.validateur}`
          : "Rempli · au sommet de l'organigramme, sans validation"
        : vue.etat === "EN_RETARD"
          ? `En retard · attendu le ${jourLong(semaine.echeance)}`
          : vue.etat === "A_REMPLIR"
            ? `À remplir avant le ${jourLong(semaine.echeance)} au soir`
            : vue.etat === "NON_CONCERNE"
              ? `Non concerné${point?.nonConcerne?.motif ? ` · ${point.nonConcerne.motif}` : ""}`
              : "Hors période";

  return (
    <>
      <EnTetePage
        filAriane={filAriane}
        titre={`Point hebdo · ${personne.nom}`}
        sousTitre={`${semaine.libelle.replace(/ \(.*\)$/, "")} · du ${jourLong(semaine.debut)} au ${jourLong(semaine.fin)} · responsable : ${
          personne.responsable ?? "personne (sommet de l'organigramme)"
        }`}
        actions={
          <div className="flex items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="POINT_HEBDO" titre={`Point hebdo · ${personne.nom}`} /> : null}
            <Link
              href={adresse(personne.id, semaine.precedente)}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-bordure px-3 text-sm text-texte-doux hover:text-texte"
            >
              <ArrowLeft aria-hidden className="size-4" /> Semaine précédente
            </Link>
            {semaine.suivante ? (
              <Link
                href={adresse(personne.id, semaine.suivante)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-bordure px-3 text-sm text-texte-doux hover:text-texte"
              >
                Semaine suivante <ArrowRight aria-hidden className="size-4" />
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 p-4 sm:p-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside aria-label="Points de mon équipe" className="flex flex-col gap-4">
          {vue.equipe.length > 1 ? (
            <Carte className="p-4">
              <div className="mb-3 flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-texte">{semaine.libelle.replace(/ \(.*\)$/, "")}</span>
                <span className="text-xs text-texte-doux">
                  Mon équipe · point du {["", "lundi", "mardi", "mercredi", "jeudi", "vendredi"][semaine.jourPointHebdo]}
                </span>
              </div>
              <ul className="flex flex-col gap-1">
                {vue.equipe.map((membre) => (
                  <li key={membre.id}>
                    <Link
                      href={adresse(membre.id, semaine.cle)}
                      aria-current={membre.id === personne.id ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-lg py-1.5 pr-2 text-sm hover:bg-surface-haute",
                        membre.id === personne.id && "bg-marque/10",
                      )}
                      style={{ paddingLeft: `${0.5 + membre.profondeur * 0.75}rem` }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-texte">{membre.nom}</span>
                        {membre.poste ? <span className="block truncate text-xs text-texte-doux">{membre.poste}</span> : null}
                      </span>
                      <BadgeEtat etat={membre.etat} petit />
                    </Link>
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}

          <Carte className="p-4">
            <span className="mb-2 block text-xs font-semibold tracking-wide text-texte-doux uppercase">
              Historique · {personne.prenom}
            </span>
            {vue.historique.length === 0 ? (
              <p className="text-sm text-texte-doux">Pas encore de semaine écoulée.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {vue.historique.map((ligne) => (
                  <li key={ligne.semaine}>
                    <Link
                      href={adresse(personne.id, ligne.semaine)}
                      aria-current={ligne.semaine === semaine.cle ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-haute",
                        ligne.semaine === semaine.cle && "bg-marque/10",
                      )}
                    >
                      <span className="text-texte">{ligne.libelle.replace(/ \(.*\)$/, "")}</span>
                      <span className="flex items-center gap-2">
                        {ligne.score.total > 0 ? (
                          <span className="text-xs text-texte-doux tabular-nums">
                            objectifs {ligne.score.atteints}/{ligne.score.total}
                          </span>
                        ) : null}
                        <BadgeEtat etat={ligne.etat} petit />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <BadgeEtat etat={vue.etat} />
            <span className="text-sm text-texte-doux">{statutLong}</span>
            {/* Lot S5 bis : parti tout seul à l'échéance, chiffres calculés. */}
            {point?.envoiAutomatique ? (
              <Badge ton="attention" petit data-envoi-automatique="">
                Envoyé automatiquement, non relu
              </Badge>
            ) : null}
            {point?.reouverture ? (
              <span className="text-xs text-texte-doux">
                · rouvert le {formaterDateHeure(point.reouverture.le)} par {point.reouverture.par ?? "—"} : «{" "}
                {point.reouverture.motif} »
              </span>
            ) : null}
          </div>

          <Carte aria-label="Chiffres de la semaine" className="p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-base font-semibold text-texte">
                {vue.estMoi ? "Ma semaine en chiffres" : `La semaine de ${personne.prenom} en chiffres`}
              </h2>
              <span className="text-xs text-texte-doux">
                {vue.chiffresFiges && point?.chiffresArretesLe
                  ? `Chiffres arrêtés le ${formaterDateHeure(point.chiffresArretesLe)}`
                  : point?.envoyeLe
                    ? "Recalculés à l'affichage : ce point n'a pas été figé à son envoi (point repris ou de démonstration)"
                    : "Remplis automatiquement · en direct jusqu'à l'envoi"}
              </span>
              {vue.score.total > 0 ? (
                <span className="text-sm font-semibold text-texte sm:ml-auto">
                  Objectifs atteints : {vue.score.atteints}/{vue.score.total}
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3 2xl:grid-cols-4">
              {vue.chiffres.map((chiffre) => {
                const evo = evolution(chiffre);
                const ratio = chiffre.objectif ? Math.min(1, chiffre.compare / chiffre.objectif) : chiffre.valeur > 0 ? 1 : 0;
                return (
                  <div
                    key={chiffre.indicateur}
                    className="flex flex-col gap-1.5 rounded-lg border border-bordure bg-surface-basse p-3"
                    data-chiffre-point={chiffre.indicateur}
                    data-objectif-point={chiffre.objectif ?? undefined}
                    data-etat-point={chiffre.etat}
                  >
                    <span className="text-xs font-semibold text-texte-doux">{chiffre.libelle}</span>
                    <span className="text-chiffre font-extrabold text-texte tabular-nums">
                      {chiffre.valeur}
                      {chiffre.objectif !== null ? (
                        <span className="ml-1 text-sm font-medium text-texte-doux">
                          / {nombre(chiffre.objectif)}
                          {chiffre.prospectsSeulement ? " prospects" : ""}
                        </span>
                      ) : null}
                    </span>
                    <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-piste">
                      <div className={cn("h-full rounded-full", BARRES[chiffre.etat])} style={{ width: `${Math.round(ratio * 100)}%` }} />
                    </div>
                    <span className="flex flex-wrap gap-x-2 text-xs text-texte-doux">
                      {evo ? (
                        <span className={evo.ton}>
                          {evo.texte} vs {semainePrecedente}
                        </span>
                      ) : null}
                      {chiffre.dontProspects !== null ? <span>dont {chiffre.dontProspects} prospect{chiffre.dontProspects > 1 ? "s" : ""}</span> : null}
                      {chiffre.objectifDerive ? <span title="Aucun objectif de semaine : celui du mois, ramené à la semaine.">objectif dérivé du mois</span> : null}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 border-t border-bordure pt-4">
              <span className="mb-2 block text-xs font-semibold tracking-wide text-texte-doux uppercase">Faits marquants</span>
              {vue.faits.length === 0 ? (
                <p className="text-sm text-texte-doux">Aucun R+, D+, nouveau besoin, ouverture ni perte cette semaine.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {vue.faits.map((fait, index) => {
                    const ton = FAITS_MARQUANTS.find((entree) => entree.valeur === fait.type)?.ton ?? "neutre";
                    return (
                      <li key={`${fait.type}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge ton={ton} petit>
                          {fait.etiquette}
                        </Badge>
                        {fait.lien && fait.texte ? (
                          <Link href={fait.lien} className="text-texte hover:text-marque-texte">
                            {fait.texte}
                          </Link>
                        ) : (
                          <span className="text-texte-doux">Fiche hors de votre périmètre</span>
                        )}
                        {fait.motif ? <span className="text-xs text-texte-doux">· motif : {fait.motif}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Carte>

          {vue.etat === "HORS_PERIODE" ? (
            <Carte className="p-4 sm:p-5">
              <p className="text-sm text-texte-doux">
                {personne.prenom} n&apos;était pas dans l&apos;équipe cette semaine-là : elle n&apos;appelle pas de point.
              </p>
            </Carte>
          ) : vue.etat === "NON_CONCERNE" && point?.nonConcerne ? (
            <Carte className="p-4 sm:p-5">
              <p className="text-sm text-texte">
                Semaine déclarée non concernée
                {point.nonConcerne.motif || point.nonConcerne.precision
                  ? ` (${[point.nonConcerne.motif, point.nonConcerne.precision].filter(Boolean).join(" — ")})`
                  : ""}{" "}
                par {point.nonConcerne.par ?? "—"}.
                Elle ne compte jamais en retard.
              </p>
            </Carte>
          ) : (
            <Carte aria-label={vue.estMoi ? "Mon analyse" : `Analyse de ${personne.prenom}`} className="p-4 sm:p-5">
              <FormulairePoint
                key={`${personne.id}-${semaine.cle}-${point?.statut ?? "vide"}`}
                estMoi={vue.estMoi}
                semaine={semaine.cle}
                initial={{
                  reussites: point?.reussites ?? "",
                  blocages: point?.blocages ?? "",
                  priorites: point?.priorites ?? "",
                }}
                ecrire={vue.gestes.ecrire}
                envoyer={vue.gestes.envoyer}
                dejaEnvoye={point?.statut === "REMPLI"}
                envoiOuvert={semaine.envoiOuvert}
                ouvertureEnvoi={jourLong(semaine.ouvertureEnvoi)}
              />
            </Carte>
          )}

          <Carte aria-label="Commentaire du responsable" className="flex flex-col gap-4 p-4 sm:p-5">
            {point?.commentaire && !(vue.gestes.commenter || vue.gestes.valider) ? (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-texte">Commentaire de {point.commentePar ?? "la ligne hiérarchique"}</span>
                <p className="text-sm leading-relaxed whitespace-pre-line text-texte">{point.commentaire}</p>
              </div>
            ) : null}
            {Object.values(vue.gestes).some(Boolean) && !vue.estMoi ? (
              <GestesLigne
                key={`${personne.id}-${semaine.cle}-${point?.statut ?? "vide"}`}
                personneId={personne.id}
                semaine={semaine.cle}
                prenom={personne.prenom}
                commentaireInitial={point?.commentaire ?? ""}
                gestes={vue.gestes}
                aLaPlaceDe={vue.aLaPlaceDe}
              />
            ) : !point?.commentaire ? (
              <p className="text-sm text-texte-doux">
                {vue.validateur
                  ? `${vue.validateur} commente et valide ce point une fois envoyé.`
                  : "Au sommet de l'organigramme : ce point n'appelle pas de validation."}
              </p>
            ) : null}
          </Carte>
        </div>
      </div>
    </>
  );
}
