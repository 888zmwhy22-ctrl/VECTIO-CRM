/**
 * LE SUIVI DES CANDIDATS (19/12/2026, retours de Sophie) : le tableau entier,
 * une ligne par candidat — en process par défaut —, trié d'un clic sur un
 * en-tête, cherché par nom, filtré par étape, source, disponibilité,
 * société ou autorisation de travail. Ouvert depuis le bloc Recrutement du
 * tableau de bord, la page Candidats et ⌘K ; aucune entrée de menu
 * (règle 34). Tout vient de `listerSuiviCandidats` : le vivier (règle 17)
 * et l'ordre y sont décidés.
 */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { BoutonLien } from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { TableauSuiviCandidats, type ColonneTriable } from "@/components/recrutement/tableau-suivi-candidats";
import {
  AUTORISATIONS_TRAVAIL,
  ETAPES_RECRUTEMENT_EN_USAGE,
  STATUTS_CANDIDAT,
  type EntreeReferentiel,
} from "@/lib/referentiels";
import {
  AUTORISATION_NON_RENSEIGNEE,
  LIGNES_SUIVI_PAR_PAGE,
  SUIVI_TRI_MAX,
  listerSuiviCandidats,
} from "@/lib/services/candidats";
import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { listerSocietes } from "@/lib/services/societes";
import { ligneDeSuivi } from "@/lib/suivi-candidats";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterNombre } from "@/lib/utils";

export const metadata: Metadata = { title: "Suivi des candidats" };
export const dynamic = "force-dynamic";

const TOUS = "TOUS";

const DISPONIBILITES = [
  { valeur: "30", libelle: "Disponible sous 30 jours", ton: "succes" },
  { valeur: "90", libelle: "Disponible sous 3 mois", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

type Parametres = {
  q?: string;
  etape?: string;
  statut?: string;
  source?: string;
  dispo?: string;
  societe?: string;
  autorisation?: string;
  tri?: string;
  sens?: string;
  page?: string;
};

export default async function PageSuiviCandidats({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const [sources, societesToutes] = await Promise.all([lireSourcesCandidat(), listerSocietes()]);
  const societes = societesToutes.filter((societe) => !societe.couvreLeGroupe);
  const societeFiltree = societes.some((societe) => societe.code === parametres.societe) ? parametres.societe : null;
  const statut = parametres.statut === TOUS ? null : (parametres.statut ?? "EN_PROCESS");

  const suivi = await listerSuiviCandidats(
    {
      recherche: parametres.q,
      etape: parametres.etape,
      statut,
      source: parametres.source,
      societe: societeFiltree,
      autorisationTravail: parametres.autorisation,
      disponibleSousJours: parametres.dispo === "30" || parametres.dispo === "90" ? Number(parametres.dispo) : null,
      tri: parametres.tri,
      sens: parametres.sens,
      page: Number(parametres.page) || 1,
    },
    contexte,
  );

  // L'adresse d'un tri : cliquer l'en-tête actif inverse le sens.
  const adresseTri = (colonne: ColonneTriable) => {
    const suivants = new URLSearchParams();
    for (const [cle, valeur] of Object.entries(parametres)) if (valeur && cle !== "page") suivants.set(cle, valeur);
    suivants.set("tri", colonne);
    if (suivi.tri === colonne) suivants.set("sens", suivi.croissant ? "desc" : "asc");
    else suivants.delete("sens");
    return `/candidats/suivi?${suivants.toString()}`;
  };
  const colonnes: ColonneTriable[] = ["nom", "etape", "entretien", "dispo", "source"];

  return (
    <>
      <EnTetePage
        titre="Suivi des candidats"
        sousTitre="Une ligne par candidat : où il en est, son dernier entretien, qui le suit, et l'issue."
        actions={<BoutonLien href="/candidats">Tous les candidats</BoutonLien>}
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un nom…"
          filtres={[
            { parametre: "etape", libelle: "Étape", options: ETAPES_RECRUTEMENT_EN_USAGE },
            {
              parametre: "statut",
              libelle: "Statut",
              libelleVide: "En process",
              options: [{ valeur: TOUS, libelle: "Tous les statuts", ton: "neutre" as const }, ...STATUTS_CANDIDAT],
            },
            {
              parametre: "source",
              libelle: "Source",
              options: sources.map((source) => ({ valeur: source.code, libelle: source.libelle, ton: "neutre" as const })),
            },
            { parametre: "dispo", libelle: "Disponibilité", options: DISPONIBILITES },
            {
              parametre: "societe",
              libelle: "Société",
              libelleVide: "Toutes",
              options: societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom, ton: "neutre" as const })),
            },
            {
              parametre: "autorisation",
              libelle: "Autorisation de travail",
              options: [...AUTORISATIONS_TRAVAIL, { valeur: AUTORISATION_NON_RENSEIGNEE, libelle: "Non renseignée", ton: "neutre" as const }],
            },
          ]}
        />
      </EnTetePage>
      <div className="space-y-3 p-8">
        {suivi.tropNombreux ? (
          <p className="text-sm text-texte-doux" role="status" data-suivi-trop="">
            {formaterNombre(suivi.total)} candidats correspondent : le tri se fait sur {formaterNombre(SUIVI_TRI_MAX)} au plus.
            Affinez les filtres (étape, source, société…).
          </p>
        ) : (
          <TableauSuiviCandidats
            lignes={suivi.lignes.map((ligne) => ligneDeSuivi(ligne, (code) => libelleDeSource(code, sources)))}
            total={suivi.total}
            tris={{
              href: Object.fromEntries(colonnes.map((colonne) => [colonne, adresseTri(colonne)])) as Record<ColonneTriable, string>,
              actuel: suivi.tri,
              croissant: suivi.croissant,
            }}
          />
        )}
        {suivi.nombrePages > 1 ? (
          <Pagination
            page={suivi.page}
            nombrePages={suivi.nombrePages}
            total={suivi.total}
            parPage={LIGNES_SUIVI_PAR_PAGE}
            parametres={parametres}
          />
        ) : null}
      </div>
    </>
  );
}
