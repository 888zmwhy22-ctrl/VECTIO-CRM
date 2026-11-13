/**
 * =============================================================================
 *  RT & besoins en colonnes (lot 10d, maquette RtBesoins.dc.html)
 * =============================================================================
 *  Besoin ouvert → Shooté → RT → R+ → Démarré (D+) → Perdu / abandonné.
 *  Chaque colonne annonce son nombre, son montant mensuel et son montant
 *  pondéré ; chaque carte, où en est l'affaire et ce qui l'endort.
 *
 *  LA PAGE NE CALCULE RIEN : colonnes, montants, alertes et options des
 *  filtres viennent de `lireTableauBesoins` (`src/lib/services/
 *  tableau-besoins.ts`), qui applique le périmètre et les sociétés. Le
 *  déplacement d'une carte, lui, appelle les actions qui existaient déjà —
 *  positionner, faire avancer un positionnement, démarrer une mission, clore
 *  un besoin — dont les services appliquent les règles de passage.
 *
 *  Même adresse que l'ancienne liste : le menu ne change pas (règle 34).
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Target } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EtatVide } from "@/components/ui/primitives";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { FILTRE_ARCHIVES } from "@/lib/archivage";
import { infosEntite } from "@/lib/entite";
import { BM_MOI, JOURS_COLONNES_FINALES, lireTableauBesoins } from "@/lib/services/tableau-besoins";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { cn } from "@/lib/utils";
import { TableauBesoins } from "@/app/besoins/tableau-besoins";

export const metadata: Metadata = { title: "RT & besoins" };
export const dynamic = "force-dynamic";

type ParametresRecherche = {
  q?: string;
  bm?: string;
  portee?: string;
  reveiller?: string;
  anciens?: string;
  archives?: string;
};

export default async function PageBesoins({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  // Sans société choisie, l'entité active (règle 11) — le service la
  // remplace par « toutes mes sociétés » si elle n'est pas des miennes.
  const entite = await entiteActive();

  const resultat = await lireTableauBesoins(
    {
      bm: parametres.bm,
      portee: parametres.portee ?? entite,
      reveiller: parametres.reveiller,
      recherche: parametres.q,
      anciens: parametres.anciens,
      archives: parametres.archives,
    },
    await contexteLecture(),
  );

  if (!resultat.succes) {
    return (
      <div className="p-8">
        <Carte>
          <EtatVide icone={<Target className="size-5" />} titre="Tableau indisponible" description={resultat.message} />
        </Carte>
      </div>
    );
  }

  const { colonnes, anciens, filtres, options } = resultat.donnees;
  const nbCartes = colonnes.reduce((total, colonne) => total + colonne.cartes.length, 0);

  /** L'adresse avec un paramètre de plus ou de moins, les autres gardés. */
  const adresse = (nom: keyof ParametresRecherche, valeur: string | null) => {
    const suivants = new URLSearchParams();
    for (const [cle, val] of Object.entries(parametres)) if (typeof val === "string" && val) suivants.set(cle, val);
    if (valeur) suivants.set(nom, valeur);
    else suivants.delete(nom);
    const texte = suivants.toString();
    return texte ? `/besoins?${texte}` : "/besoins";
  };

  return (
    <>
      <EnTetePage
        titre="RT & besoins"
        sousTitre="Glisse une carte d’une colonne à l’autre pour faire avancer le besoin, ou vers « Perdu / abandonné »."
        actions={
          <BoutonLien href="/besoins/nouveau" variante="principal">
            Nouveau besoin
          </BoutonLien>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un besoin, une compétence, une entreprise…"
          filtres={[
            {
              parametre: "bm",
              libelle: "BM",
              libelleVide: "Moi + mon équipe",
              options: [{ valeur: BM_MOI, libelle: "Moi seul" }, ...options.personnes].map((option) => ({
                ...option,
                ton: "neutre" as const,
              })),
            },
            {
              parametre: "portee",
              libelle: "Société",
              libelleVide: `${infosEntite(entite).libelle} (entité active)`,
              options: options.portees.map((option) => ({ ...option, ton: "neutre" as const })),
            },
            FILTRE_ARCHIVES,
          ]}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <Link
            href={adresse("reveiller", filtres.reveiller ? null : "1")}
            aria-pressed={filtres.reveiller}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg border px-3 transition-colors",
              filtres.reveiller
                ? "border-danger/40 bg-danger/10 text-texte"
                : "border-bordure bg-surface text-texte-doux hover:text-texte",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "flex size-4 items-center justify-center rounded border text-xs",
                filtres.reveiller ? "border-danger bg-danger text-fond" : "border-bordure-forte",
              )}
            >
              {filtres.reveiller ? "✓" : ""}
            </span>
            Seulement les besoins à réveiller
          </Link>
          {anciens > 0 ? (
            <Link href={adresse("anciens", "1")} className="text-marque-300 hover:text-marque-100">
              + {anciens} démarré{anciens > 1 ? "s" : ""} ou clos depuis plus de {JOURS_COLONNES_FINALES} jours
            </Link>
          ) : filtres.anciens ? (
            <Link href={adresse("anciens", null)} className="text-marque-300 hover:text-marque-100">
              Seulement les {JOURS_COLONNES_FINALES} derniers jours
            </Link>
          ) : null}
        </div>
      </EnTetePage>

      <div className="p-4 sm:p-6">
        {nbCartes === 0 && !filtres.reveiller && !filtres.recherche && filtres.vue === "actifs" && !filtres.bm ? (
          <Carte>
            <EtatVide
              icone={<Target className="size-5" />}
              titre="Aucun besoin dans le pipeline"
              description="Dès qu'un client exprime une recherche de profil, enregistrez-la ici : c'est ce qui relie votre prospection à votre recrutement."
              action={
                <BoutonLien href="/besoins/nouveau" variante="principal" taille="sm">
                  Créer un besoin
                </BoutonLien>
              }
            />
          </Carte>
        ) : (
          <TableauBesoins colonnes={colonnes} />
        )}
      </div>
    </>
  );
}
