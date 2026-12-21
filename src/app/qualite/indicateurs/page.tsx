/**
 * =============================================================================
 *  Qualité › Indicateurs qualité — le tableau MGT-TAB-001 (09/12/2026)
 * =============================================================================
 *  Les 41 indicateurs du fichier, dans son ordre : bloc, indicateur, cible,
 *  dernière valeur, statut, fréquence, pilote, commentaire. Filtres société
 *  et mois ; un clic sur un indicateur ouvre les fiches qui le composent.
 *  Les Founders LISENT et exportent ; qui pilote la qualité saisit les
 *  chiffres du mois et tient les registres. Aucune entrée de menu : on y
 *  arrive par Alertes › Qualité et par ⌘K (règle 34).
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Bouton, BoutonLien, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { BLOCS_MGT, CODES_SAISIE_MENSUELLE, formaterValeurMgt, indicateurMgt, STATUTS_INDICATEUR } from "@/lib/indicateurs-mgt";
import { lireIndicateursMgt } from "@/lib/services/indicateurs-mgt";
import { lireOriginesEtSources } from "@/lib/services/origines-et-sources";
import { TableauParOrigine, TableauParSource } from "@/components/qualite/origines-et-sources";
import { peutExporter } from "@/lib/services/exports";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { SaisieMensuelle } from "@/app/qualite/indicateurs/saisie-mensuelle";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Indicateurs qualité" };
export const dynamic = "force-dynamic";

export default async function PageIndicateursQualite({
  searchParams,
}: {
  searchParams: Promise<{ societe?: string; mois?: string; detail?: string }>;
}) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const resultat = await lireIndicateursMgt({ societe: parametres.societe, mois: parametres.mois }, contexte);
  if (!resultat.succes) notFound();
  const tableau = resultat.donnees;
  // « Par origine » et « Par source » (10/12/2026) : même société, même mois.
  const origines = await lireOriginesEtSources({ societe: tableau.societe, mois: tableau.mois }, contexte);
  const requete = new URLSearchParams({ societe: tableau.societe, mois: tableau.mois });
  const lienDetail = (code: string) => `/qualite/indicateurs?${requete.toString()}&detail=${code}#detail`;
  const detail = parametres.detail ? tableau.lignes.find((ligne) => ligne.code === parametres.detail) : undefined;
  const nomSociete = tableau.societes.find((s) => s.valeur === tableau.societe)?.libelle ?? tableau.societe;
  const societesSaisies = tableau.societes.filter((s) => s.valeur !== "groupe" && (tableau.societe === "groupe" || s.valeur === tableau.societe));

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Alertes", href: "/tableau-de-bord?onglet=alertes#qualite" }, { libelle: "Indicateurs qualité" }]}
        titre="Indicateurs qualité"
        sousTitre="Le tableau MGT-TAB-001 : 41 indicateurs, calculés par le CRM ou saisis chaque mois. « ≈ » : estimé sur le CRA théorique."
        actions={
          <>
            <BoutonLien href="/qualite/registres" variante="secondaire">
              Registres qualité
            </BoutonLien>
            {tableau.peutRegler ? (
              <BoutonLien href="/administration/indicateurs-qualite" variante="secondaire">
                Régler les indicateurs
              </BoutonLien>
            ) : null}
            {peutExporter(contexte) ? (
              <BoutonLien href={`/exports/indicateurs-qualite?${requete.toString()}`} variante="secondaire" data-export-indicateurs>
                Exporter en Excel
              </BoutonLien>
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <form method="get" className="flex flex-wrap items-end gap-3" data-filtres-indicateurs>
          <label className="space-y-1 text-xs font-medium text-texte-doux">
            Société
            <ListeChoix id="societe" name="societe" aria-label="Société" options={tableau.societes} valeurInitiale={tableau.societe} />
          </label>
          <label className="space-y-1 text-xs font-medium text-texte-doux">
            Mois
            <Champ name="mois" type="month" defaultValue={tableau.mois} className="h-10" />
          </label>
          <Bouton type="submit" variante="secondaire">
            Afficher
          </Bouton>
        </form>

        {tableau.peutRegler && tableau.saisiesManquantes.length > 0 ? (
          <p
            role="status"
            data-alerte-saisie-mensuelle
            className={cn(
              "rounded-lg border px-4 py-3 text-sm text-texte",
              new Date() > tableau.limiteSaisie ? "border-danger/30 bg-danger-doux" : "border-attention/30 bg-attention-doux",
            )}
          >
            {tableau.saisiesManquantes.length} chiffre(s) du mois {tableau.mois} restent à saisir
            {new Date() > tableau.limiteSaisie ? " — le délai est dépassé" : ` avant le ${tableau.limiteSaisie.toLocaleDateString("fr-FR")}`} :{" "}
            {[...new Set(tableau.saisiesManquantes.map((m) => m.libelle))].join(", ")}.{" "}
            <a href="#saisie" className="font-semibold text-marque-texte hover:underline">
              Saisir
            </a>
          </p>
        ) : null}

        <Carte className="overflow-hidden">
          <EnTeteCarte titre={`${nomSociete} · ${tableau.mois}`} sousTitre="Cliquez un indicateur pour voir les fiches qui le composent." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-tableau-mgt>
              <thead>
                <tr className="text-xs text-texte-doux">
                  {["Bloc", "Indicateur", "Cible", "Dernière valeur", "Statut", "Fréquence", "Pilote", "Commentaire / action"].map((titre) => (
                    <th key={titre} className="border-b border-bordure px-3 py-2 text-left font-semibold">
                      {titre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableau.lignes.map((ligne) => {
                  const statut = STATUTS_INDICATEUR.find((s) => s.valeur === ligne.statut);
                  return (
                    <tr key={ligne.code} data-indicateur-mgt={ligne.code} data-statut={ligne.statut ?? ""} className="border-b border-bordure last:border-b-0 align-top">
                      <td className="px-3 py-2 text-xs font-semibold text-texte-doux">{ligne.bloc}</td>
                      <td className="px-3 py-2">
                        <Link href={lienDetail(ligne.code)} title={ligne.definition} className="font-medium text-texte hover:text-marque-texte hover:underline">
                          {ligne.libelle}
                        </Link>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-texte-doux">{ligne.cibleTexte || "—"}</td>
                      <td
                        className={cn("px-3 py-2 whitespace-nowrap tabular-nums", ligne.mesure.estime ? "italic text-texte-doux" : "font-semibold text-texte")}
                        data-valeur={ligne.mesure.valeur ?? ""}
                        data-estime={ligne.mesure.estime ? "" : undefined}
                        title={ligne.mesure.estime ? "estimé (CRA théorique)" : (ligne.mesure.note ?? undefined)}
                      >
                        {ligne.mesure.valeur === null ? "—" : `${ligne.mesure.estime ? "≈ " : ""}${formaterValeurMgt(ligne.mesure.valeur, ligne.unite)}`}
                      </td>
                      <td className="px-3 py-2">
                        {statut ? (
                          <Badge ton={statut.ton} petit>
                            {statut.libelle}
                          </Badge>
                        ) : (
                          <span className="text-xs text-texte-doux">{ligne.cibleCentiemes === null ? "Sans cible" : "Non mesuré"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-texte-doux">{ligne.frequenceLibelle}</td>
                      <td className="px-3 py-2 text-texte-doux">{ligne.pilote ?? "—"}</td>
                      <td className="px-3 py-2 text-texte-doux">{ligne.commentaire ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Carte>

        {origines.succes ? (
          <section aria-label="D'où viennent les affaires et les candidats" className="grid gap-6 xl:grid-cols-2" data-origines-et-sources>
            <TableauParOrigine lignes={origines.donnees.parOrigine} />
            <TableauParSource lignes={origines.donnees.parSource} />
            <TableauParSource lignes={origines.donnees.parTypeAcquisition} parType />
          </section>
        ) : null}

        {detail ? (
          <Carte id="detail" className="scroll-mt-24 overflow-hidden" data-detail-indicateur={detail.code}>
            <EnTeteCarte
              titre={detail.libelle}
              sousTitre={`${BLOCS_MGT.find((b) => b.valeur === detail.bloc)?.libelle ?? detail.bloc} · ${detail.definition}`}
            />
            {detail.mesure.note ? <p className="px-5 pt-3 text-sm text-texte-doux">{detail.mesure.note}</p> : null}
            {detail.mesure.estime ? <p className="px-5 pt-1 text-sm text-texte-doux">Valeur estimée sur le CRA théorique (Finance) : elle ne remplace pas la comptabilité.</p> : null}
            {detail.mesure.fiches.length === 0 ? (
              <p className="px-5 py-4 text-sm text-texte-doux">Aucune fiche derrière cette valeur.</p>
            ) : (
              <ul className="divide-y divide-bordure" data-fiches-indicateur={detail.mesure.total}>
                {detail.mesure.fiches.map((fiche, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-2 px-5 py-2.5 text-sm">
                    {fiche.lien ? (
                      <Link href={fiche.lien} className="font-medium text-texte hover:text-marque-texte hover:underline">
                        {fiche.libelle}
                      </Link>
                    ) : (
                      <span className="font-medium text-texte">{fiche.libelle}</span>
                    )}
                    {fiche.precision ? <span className="text-texte-doux">{fiche.precision}</span> : null}
                    {fiche.date ? <span className="text-xs text-texte-doux">{fiche.date.toLocaleDateString("fr-FR")}</span> : null}
                  </li>
                ))}
              </ul>
            )}
            {detail.mesure.total > detail.mesure.fiches.length ? (
              <p className="px-5 py-3 text-xs text-texte-doux">
                {detail.mesure.fiches.length} premières fiches sur {detail.mesure.total}.
              </p>
            ) : null}
          </Carte>
        ) : null}

        {tableau.peutRegler ? (
          <Carte id="saisie" className="scroll-mt-24 overflow-hidden">
            <EnTeteCarte
              titre={`Chiffres du mois · ${tableau.mois}`}
              sousTitre="Saisis hors du CRM, par société. Pour le Groupe, le CA est la somme des sociétés ; un ratio du Groupe (DSO, trésorerie, factures échues, absentéisme) se lit société par société."
            />
            <SaisieMensuelle
              mois={tableau.mois}
              societes={societesSaisies}
              chiffres={CODES_SAISIE_MENSUELLE.map((code) => {
                const indicateur = indicateurMgt(code)!;
                return { code, libelle: indicateur.libelle, unite: indicateur.unite };
              })}
              saisies={tableau.saisies}
            />
          </Carte>
        ) : null}
      </div>
    </>
  );
}
