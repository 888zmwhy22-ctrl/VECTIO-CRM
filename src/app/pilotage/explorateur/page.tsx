/**
 * =============================================================================
 *  L'explorateur d'indicateurs
 * =============================================================================
 *  Un écran, et la question qu'on veut pouvoir poser sans ouvrir de tableur :
 *  quel indicateur, découpé par quoi, sur quelle période, comparé à quoi.
 *
 *  TOUT PASSE PAR UN FORMULAIRE `GET`, et c'est la décision qui porte cet
 *  écran. Les filtres atterrissent dans l'URL sans une ligne de JavaScript :
 *  la vue est donc partageable par construction, elle se met en favori, elle
 *  revient avec le bouton « précédent », et elle s'enregistre telle quelle
 *  (une vue mise de côté EST une adresse). Un état gardé en mémoire dans un
 *  composant client aurait demandé du code pour obtenir chacune de ces quatre
 *  choses, et les aurait obtenues moins bien.
 *
 *  LE DÉTAIL S'OUVRE PAR UN LIEN, pour la même raison : cliquer un chiffre
 *  ajoute `detail=` et `ligne=` à l'adresse, et le panneau s'affiche sous le
 *  tableau. On peut donc envoyer à un collègue non pas « regarde l'écran »,
 *  mais « regarde CES factures ».
 *
 *  LE GRAPHIQUE EST FAIT DE BARRES CSS, comme l'entonnoir du lot 5 : aucune
 *  dépendance de plus, aucune couleur en dur (règle 1), et un rendu qui suit
 *  le thème actif.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Download, TableProperties } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Bouton, BoutonLien, Carte, EnTeteCarte, EtatVide, Libelle } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import {
  COMPARAISONS,
  DIMENSIONS_EXPLORABLES,
  indicateursAutorises,
} from "@/lib/finance/explorateur";
import { bornesDeLAnnee } from "@/lib/finance/valeurs";
import {
  explorerIndicateurs,
  lireDetailDeLaLigne,
  listerVues,
  type CelluleExploration,
  type DetailIndicateur,
  type LigneExploration,
} from "@/lib/services/explorateur";
import { peutVoirCouts } from "@/lib/services/droits";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { peutExporter } from "@/lib/services/exports";
import { formaterDate, formaterNombre } from "@/lib/utils";
import { FormulaireVue } from "./formulaire-vue";

export const metadata: Metadata = { title: "Explorateur d'indicateurs" };
export const dynamic = "force-dynamic";

/** Le format qu'un `<input type="date">` attend, en heure locale. */
function jourLocal(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** Les paramètres tels qu'ils arrivent, nettoyés en chaînes. */
function lireParametres(brut: Record<string, string | string[] | undefined>) {
  const lire = (cle: string) => {
    const valeur = brut[cle];
    return Array.isArray(valeur) ? valeur[0] : valeur;
  };

  /**
   * Un paramètre qui peut arriver PLUSIEURS FOIS. Un formulaire envoie un
   * choix multiple sous la forme `indicateurs=A&indicateurs=B` : ne garder que
   * le premier faisait silencieusement tomber tous les autres, et l'écran
   * n'affichait qu'un indicateur sur trois. Le reste du code raisonne sur une
   * chaîne séparée par des virgules, on l'y ramène ici — à un seul endroit.
   */
  const lireListe = (cle: string) => {
    const valeur = brut[cle];
    return Array.isArray(valeur) ? valeur.join(",") : valeur;
  };

  const annee = bornesDeLAnnee(new Date());

  return {
    indicateurs: lireListe("indicateurs") ?? "CA_FACTURE,CA_REALISE",
    dimension: lire("dimension") ?? "MOIS",
    comparaison: lire("comparaison") ?? "AUCUNE",
    portee: lire("portee") ?? "mistral",
    du: lire("du") ?? jourLocal(annee.du),
    au: lire("au") ?? jourLocal(annee.au),
    agenceId: lire("agenceId") ?? "",
    proprietaireId: lire("proprietaireId") ?? "",
    detail: lire("detail") ?? "",
    ligne: lire("ligne") ?? "",
  };
}

/** L'adresse de cet écran, avec les paramètres donnés. */
function adresse(
  parametres: Record<string, string>,
  surcharge: Record<string, string> = {},
  chemin = "/pilotage/explorateur",
): string {
  const requete = new URLSearchParams();
  for (const [cle, valeur] of Object.entries({ ...parametres, ...surcharge })) {
    if (valeur !== "") requete.set(cle, valeur);
  }
  return `${chemin}?${requete.toString()}`;
}

/** Une valeur formatée, avec son suffixe, ou « · » quand elle est inconnue. */
function CelluleChiffre({
  cellule,
  suffixe,
  href,
}: {
  cellule: CelluleExploration;
  suffixe: string;
  href: string;
}) {
  if (cellule.valeur === null) {
    return (
      <Td className="text-right text-texte-faible tabular-nums" title="Inconnu — ce n'est pas zéro.">
        ·
      </Td>
    );
  }

  const variation = cellule.variation;

  return (
    <Td className="text-right tabular-nums">
      <Link href={href} className="group inline-block hover:underline" title="Voir les lignes qui composent ce chiffre">
        <span className="text-texte">
          {formaterNombre(cellule.valeur)}
          {suffixe ? <span className="ml-0.5 text-xs text-texte-doux">{suffixe}</span> : null}
        </span>
        {variation ? (
          <span
            className={
              variation.favorable === null
                ? "ml-2 block text-xs text-texte-faible"
                : variation.favorable
                  ? "ml-2 block text-xs text-succes"
                  : "ml-2 block text-xs text-danger"
            }
          >
            {variation.ecart > 0 ? "+" : ""}
            {formaterNombre(variation.ecart)}
            {variation.pourcent !== null ? ` (${variation.pourcent > 0 ? "+" : ""}${variation.pourcent} %)` : ""}
          </span>
        ) : null}
      </Link>
    </Td>
  );
}

/** La barre de comparaison visuelle d'une ligne, sur le premier indicateur. */
function Barre({ ligne, maximum }: { ligne: LigneExploration; maximum: number }) {
  const valeur = ligne.cellules[0]?.valeur ?? 0;
  const part = maximum <= 0 ? 0 : Math.max(0, Math.round((valeur / maximum) * 100));

  return (
    <div role="presentation" className="mt-1 h-1 overflow-hidden rounded-full bg-piste">
      <div className="h-full rounded-full bg-marque transition-all" style={{ width: `${part}%` }} />
    </div>
  );
}

export default async function PageExplorateur({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const contexte = await contexteLecture();
  const parametres = lireParametres(await searchParams);

  const resultat = await explorerIndicateurs(parametres, contexte);
  const vues = await listerVues(contexte);

  // La barrière est dans le service ; le « page introuvable » n'est qu'une
  // politesse pour le navigateur.
  if (!vues.succes) notFound();

  const choixIndicateurs = indicateursAutorises(peutVoirCouts(contexte));
  /**
   * TROIS CHAMPS, ET PAS L'OBJET ENTIER. Un indicateur explorable porte une
   * fonction `lire`, et une fonction ne traverse pas la frontière vers un
   * composant client : React refuse la page entière (« Functions cannot be
   * passed directly to Client Components »). Tant que la liste était un
   * `<select>` rendu sur le serveur, rien ne traversait — c'est le genre de
   * défaut que seul l'écran révèle, le typecheck n'en dit rien.
   */
  const optionsIndicateurs = choixIndicateurs.map((indicateur) => ({
    valeur: indicateur.valeur,
    libelle: indicateur.libelle,
    aide: indicateur.aide,
  }));
  const pourLiens = {
    indicateurs: parametres.indicateurs,
    dimension: parametres.dimension,
    comparaison: parametres.comparaison,
    portee: parametres.portee,
    du: parametres.du,
    au: parametres.au,
    agenceId: parametres.agenceId,
    proprietaireId: parametres.proprietaireId,
  };

  const detail =
    parametres.detail !== ""
      ? await lireDetailDeLaLigne({ ...parametres }, contexte)
      : null;

  const maximum = resultat.succes
    ? Math.max(0, ...resultat.donnees.lignes.map((ligne) => ligne.cellules[0]?.valeur ?? 0))
    : 0;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Finance" }, { libelle: "Explorateur" }]}
        titre="Explorateur d'indicateurs"
        sousTitre="Un indicateur, un découpage, une période. Les filtres sont dans l'adresse : la vue se partage en copiant le lien."
        actions={
          <div className="flex items-center gap-2">
            {/* Lot 12 : réservé à EXPORTER_DONNEES — le service le revérifie. */}
            {peutExporter(contexte) ? (
              <BoutonLien
                href={adresse(pourLiens, {}, "/pilotage/explorateur/export")}
                variante="secondaire"
                taille="sm"
                prefetch={false}
              >
                <Download className="size-4" />
                Excel
              </BoutonLien>
            ) : null}
          </div>
        }
      />

      <div className="space-y-6 p-8">
        {/* --- Les filtres : un formulaire GET, donc tout dans l'URL --- */}
        <Carte>
          <EnTeteCarte titre="Que veut-on voir ?" />
          <form method="get" className="grid gap-4 p-5 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <Libelle htmlFor="indicateurs">Indicateurs</Libelle>
              {/* Plusieurs indicateurs, et on doit pouvoir les LIRE : la liste
                  multiple native n'en montrait que deux lignes et demie sur
                  six, et les autres choix se devinaient en faisant défiler. */}
              <ListeChoix
                id="indicateurs"
                name="indicateurs"
                multiple
                options={optionsIndicateurs}
                valeurInitiale={parametres.indicateurs.split(",")}
                placeholder="Choisir un ou plusieurs indicateurs…"
              />
            </div>

            <div className="space-y-4">
              <div>
                <Libelle htmlFor="dimension">Découper par</Libelle>
                <ListeChoix
                  id="dimension"
                  name="dimension"
                  options={DIMENSIONS_EXPLORABLES}
                  valeurInitiale={parametres.dimension}
                />
              </div>
              <div>
                <Libelle htmlFor="comparaison">Comparer à</Libelle>
                <ListeChoix
                  id="comparaison"
                  name="comparaison"
                  options={COMPARAISONS}
                  valeurInitiale={parametres.comparaison}
                />
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <Libelle htmlFor="du">Du</Libelle>
                <input
                  id="du"
                  name="du"
                  type="date"
                  defaultValue={parametres.du}
                  className="h-9 w-full rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte"
                />
              </div>
              <div>
                <Libelle htmlFor="au">Au</Libelle>
                <input
                  id="au"
                  name="au"
                  type="date"
                  defaultValue={parametres.au}
                  className="h-9 w-full rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte"
                />
              </div>
            </div>

            <div className="flex flex-col justify-end gap-2">
              <div>
                <Libelle htmlFor="portee">Portée</Libelle>
                <ListeChoix
                  id="portee"
                  name="portee"
                  options={[
                    { valeur: "mistral", libelle: "VECTIO MISTRAL" },
                    { valeur: "consulting", libelle: "VECTIO CONSULTING" },
                    { valeur: "groupe", libelle: "Groupe" },
                  ]}
                  valeurInitiale={parametres.portee}
                />
              </div>
              <Bouton type="submit" variante="principal">
                <TableProperties className="size-4" />
                Explorer
              </Bouton>
            </div>
          </form>
        </Carte>

        {/* --- Les vues mises de côté : des liens, rien de plus --- */}
        {vues.donnees.length > 0 ? (
          <Carte>
            <EnTeteCarte
              titre="Vues mises de côté"
              sousTitre="Partagées par tout le groupe. Une vue enregistrée est une adresse : on la copie pour l'envoyer."
            />
            <div className="flex flex-wrap gap-2 p-5">
              {vues.donnees.map((vue) => (
                <BoutonLien
                  key={vue.id}
                  href={`/pilotage/explorateur?${vue.requete}`}
                  variante="secondaire"
                  taille="sm"
                >
                  {vue.nom}
                  {vue.auteur ? (
                    <span className="ml-1 text-xs text-texte-faible">· {vue.auteur}</span>
                  ) : null}
                </BoutonLien>
              ))}
            </div>
          </Carte>
        ) : null}

        {/* --- Le tableau croisé --- */}
        {!resultat.succes ? (
          <Carte>
            <EtatVide
              icone={<TableProperties className="size-5" />}
              titre="Rien à montrer"
              description={resultat.message}
              rienAFaire
            />
          </Carte>
        ) : (
          <Carte className="overflow-hidden">
            <EnTeteCarte
              titre={`Par ${resultat.donnees.dimensionLibelle.toLowerCase()}`}
              sousTitre={`Du ${formaterDate(resultat.donnees.periode.du)} au ${formaterDate(resultat.donnees.periode.au)}${
                resultat.donnees.fenetreComparee
                  ? ` — comparé au ${formaterDate(resultat.donnees.fenetreComparee.du)} – ${formaterDate(resultat.donnees.fenetreComparee.au)}`
                  : ""
              }. Cliquez un chiffre pour voir les lignes qui le composent.`}
              action={
                <FormulaireVue requete={new URLSearchParams(pourLiens).toString()} />
              }
            />

            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>{resultat.donnees.dimensionLibelle}</Th>
                  {resultat.donnees.indicateurs.map((indicateur) => (
                    <Th key={indicateur.valeur} className="text-right" title={indicateur.aide}>
                      {indicateur.libelle}
                    </Th>
                  ))}
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {resultat.donnees.lignes.map((ligne) => (
                  <LigneTableau key={ligne.cle}>
                    <Td className="max-w-[16rem]">
                      <p className="truncate text-texte">{ligne.libelle}</p>
                      <Barre ligne={ligne} maximum={maximum} />
                    </Td>
                    {ligne.cellules.map((cellule, index) => (
                      <CelluleChiffre
                        key={cellule.indicateur}
                        cellule={cellule}
                        suffixe={resultat.donnees.indicateurs[index].suffixe}
                        href={adresse(pourLiens, {
                          detail: cellule.indicateur,
                          ligne: ligne.cle,
                        })}
                      />
                    ))}
                  </LigneTableau>
                ))}
                <LigneTableau className="border-t-2 border-bordure-forte">
                  <Td className="font-semibold text-texte">Total</Td>
                  {resultat.donnees.total.cellules.map((cellule, index) => (
                    <CelluleChiffre
                      key={cellule.indicateur}
                      cellule={cellule}
                      suffixe={resultat.donnees.indicateurs[index].suffixe}
                      href={adresse(pourLiens, { detail: cellule.indicateur, ligne: "TOTAL" })}
                    />
                  ))}
                </LigneTableau>
              </CorpsTableau>
            </Tableau>

            {resultat.donnees.totalSuperieurAuxLignes ? (
              <p className="border-t border-bordure px-5 py-3 text-xs text-attention">
                Le total ne vaut pas la somme des lignes : une partie des factures n&apos;est
                rattachée à aucune valeur de ce découpage. Voir l&apos;indicateur « CA non
                affecté » et l&apos;écran « À rapprocher ».
              </p>
            ) : null}
          </Carte>
        )}

        {/* --- Le détail derrière un chiffre --- */}
        {detail ? (
          <Carte className="overflow-hidden">
            <EnTeteCarte
              titre={
                detail.succes ? `Détail — ${detail.donnees.indicateurLibelle}` : "Détail"
              }
              sousTitre="Les lignes qui composent le chiffre cliqué."
              action={
                <BoutonLien href={adresse(pourLiens)} variante="fantome" taille="sm">
                  Fermer
                </BoutonLien>
              }
            />
            {!detail.succes ? (
              <EtatVide
                icone={<TableProperties className="size-5" />}
                titre="Détail indisponible"
                description={detail.message}
                rienAFaire
              />
            ) : (
              <PanneauDetail detail={detail.donnees} />
            )}
          </Carte>
        ) : null}
      </div>
    </>
  );
}

/** Le détail, selon la famille de lignes que l'indicateur compte. */
function PanneauDetail({ detail }: { detail: DetailIndicateur }) {
  const euros = (centimes: number) => `${formaterNombre(Math.round(centimes / 100))} €`;

  if (detail.famille === "FACTURES") {
    if (detail.factures.length === 0) {
      return <EtatVide icone={<TableProperties className="size-5" />} titre="Aucune facture" description="Rien sur cette période." rienAFaire />;
    }
    return (
      <Tableau>
        <EnTeteTableau>
          <tr>
            <Th>Numéro</Th>
            <Th>Client</Th>
            <Th>Émise</Th>
            <Th>Échéance</Th>
            <Th>Statut</Th>
            <Th className="text-right">HT</Th>
            <Th className="text-right">Reste dû (TTC)</Th>
          </tr>
        </EnTeteTableau>
        <CorpsTableau>
          {detail.factures.map((facture) => (
            <LigneTableau key={facture.id}>
              <Td>{facture.numero ?? "—"}</Td>
              <Td>{facture.compteNom ?? <span className="text-attention">Non rapprochée</span>}</Td>
              <Td className="text-texte-doux">{formaterDate(facture.emiseLe)}</Td>
              <Td className="text-texte-doux">{formaterDate(facture.echeanceLe)}</Td>
              <Td>
                <Badge petit>{facture.statut}</Badge>
              </Td>
              <Td className="text-right tabular-nums">{euros(facture.montantHtCentimes)}</Td>
              <Td className="text-right tabular-nums">{euros(facture.resteCentimes)}</Td>
            </LigneTableau>
          ))}
        </CorpsTableau>
      </Tableau>
    );
  }

  if (detail.famille === "MISSIONS") {
    if (detail.missions.length === 0) {
      return <EtatVide icone={<TableProperties className="size-5" />} titre="Aucune mission" description="Rien sur cette période." rienAFaire />;
    }
    return (
      <Tableau>
        <EnTeteTableau>
          <tr>
            <Th>Client</Th>
            <Th>Consultant</Th>
            <Th>Statut</Th>
            <Th className="text-right">TJM</Th>
            <Th>Début</Th>
            <Th>Fin</Th>
            <Th className="text-right">Avenants signés</Th>
          </tr>
        </EnTeteTableau>
        <CorpsTableau>
          {detail.missions.map((mission) => (
            <LigneTableau key={mission.id}>
              <Td>{mission.compteNom}</Td>
              <Td>{mission.consultantNom}</Td>
              <Td>
                <Badge petit>{mission.statut}</Badge>
              </Td>
              <Td className="text-right tabular-nums">{formaterNombre(mission.tjmVendu)} €</Td>
              <Td className="text-texte-doux">{formaterDate(mission.debut)}</Td>
              <Td className="text-texte-doux">{formaterDate(mission.fin)}</Td>
              <Td className="text-right tabular-nums">{mission.renouvellementsSignes}</Td>
            </LigneTableau>
          ))}
        </CorpsTableau>
      </Tableau>
    );
  }

  if (detail.cra.length === 0) {
    return <EtatVide icone={<TableProperties className="size-5" />} titre="Aucun CRA" description="Rien sur cette période." rienAFaire />;
  }

  return (
    <Tableau>
      <EnTeteTableau>
        <tr>
          <Th>Mois</Th>
          <Th>Consultant</Th>
          <Th className="text-right">Jours</Th>
          <Th>Statut</Th>
          <Th>Mission</Th>
          <Th className="text-right">TJM</Th>
        </tr>
      </EnTeteTableau>
      <CorpsTableau>
        {detail.cra.map((ligne, index) => (
          <LigneTableau key={`${ligne.mois}-${ligne.consultantNom}-${index}`}>
            <Td className="tabular-nums text-texte-doux">{ligne.mois}</Td>
            <Td>{ligne.consultantNom}</Td>
            <Td className="text-right tabular-nums">{(ligne.joursCentiemes / 100).toLocaleString("fr-FR")}</Td>
            <Td>
              <Badge petit ton={ligne.statut === "VALIDE" ? "succes" : "attention"}>
                {ligne.statut === "VALIDE" ? "Validé" : "Saisi"}
              </Badge>
            </Td>
            <Td>
              {ligne.missionCompteNom ?? (
                // Le motif compte autant que le chiffre : « plusieurs
                // missions » demande une décision, « aucune mission » révèle
                // une mission oubliée dans le CRM.
                <span className="text-attention" title="Jours non ventilés">
                  {ligne.motifNonVentile === "PLUSIEURS_MISSIONS"
                    ? "Plusieurs missions ce mois"
                    : ligne.motifNonVentile === "UNITE_NON_JOURS"
                      ? "Compté en heures"
                      : "Aucune mission ce mois"}
                </span>
              )}
            </Td>
            <Td className="text-right tabular-nums">
              {ligne.tjmEuros === null ? "·" : `${formaterNombre(ligne.tjmEuros)} €`}
            </Td>
          </LigneTableau>
        ))}
      </CorpsTableau>
    </Tableau>
  );
}
