/**
 * =============================================================================
 *  RT & besoins en colonnes (lot 10d, maquette RtBesoins.dc.html)
 * =============================================================================
 *  Besoin ouvert → Shooté → RT → R+ → Démarré (D+) → Perdu / abandonné.
 *  Chaque colonne annonce son nombre (plus de montant depuis le lot E) ;
 *  chaque carte, où en est l'affaire et ce qui l'endort.
 *
 *  LA PAGE NE CALCULE RIEN : colonnes, montants, alertes et options des
 *  filtres viennent de `lireTableauBesoins` (`src/lib/services/
 *  tableau-besoins.ts`), qui applique le périmètre et les sociétés. Le
 *  déplacement d'une carte, lui, appelle les actions qui existaient déjà —
 *  positionner, faire avancer un positionnement, démarrer une mission, clore
 *  un besoin — dont les services appliquent les règles de passage.
 *
 *  Même adresse que l'ancienne liste : le menu ne change pas (règle 34).
 *
 *  LOT 10h — « Mes RT » (ancienne page `/positionnements`) devient un second
 *  affichage de cette page (`?affichage=mes-rt`) : les candidats présentés,
 *  un par ligne, en attente du client. Les gestes R+ et refus restent où ils
 *  étaient — glisser la carte ici, ou la fiche du besoin.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Columns3, GitPullRequestArrow, Target } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
import { infosEntite } from "@/lib/entite";
import { ADRESSE_DU_CHOIX } from "@/lib/choix-type-besoin";
import { BM_MOI, JOURS_COLONNES_FINALES, lireTableauBesoins } from "@/lib/services/tableau-besoins";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { cn } from "@/lib/utils";
import { TableauBesoins } from "@/app/besoins/tableau-besoins";
import { MesRt } from "@/app/besoins/mes-rt";
import { ActionCreerUnBesoin, OngletRecrutement } from "@/app/besoins/onglet-recrutement";
import { ONGLETS_BESOINS } from "@/lib/plan-du-site";

export const metadata: Metadata = { title: "RT & besoins" };
export const dynamic = "force-dynamic";

type ParametresRecherche = {
  /** 23/12/2026 : « recrutement » ouvre l'onglet du recrutement chez un client. */
  onglet?: string;
  statut?: string;
  affichage?: string;
  responsable?: string;
  etape?: string;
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
  // 23/12/2026 : deux onglets — la prestation (le pipeline) et le recrutement
  // chez un client, un objet à part, hors des chiffres.
  if (parametres.onglet === "recrutement") {
    return (
      <>
        <EnTetePage
          titre="RT & besoins"
          sousTitre="Recrutement chez un client : il recrute en interne un candidat que vous lui présentez. Hors pipeline, hors statistiques ; seul le fee compte, à part, en CA recrutement."
          actions={<ActionCreerUnBesoin />}
        >
          <OngletsBesoins actif="recrutement" />
        </EnTetePage>
        <OngletRecrutement statut={parametres.statut} recherche={parametres.q} />
      </>
    );
  }
  const mesRt = parametres.affichage === "mes-rt";
  const bascule = (
    <span className="inline-flex flex-wrap items-center gap-3">
      <OngletsBesoins actif="prestation" />
      <BasculeAffichage mesRt={mesRt} />
    </span>
  );
  if (mesRt) return <MesRt parametres={parametres} bascule={bascule} />;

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
          <EtatVide icone={<Target className="size-5" />} titre="Tableau indisponible" description={resultat.message} rienAFaire />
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
          <ActionPrincipale href={ADRESSE_DU_CHOIX}>
            Créer un besoin
          </ActionPrincipale>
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
          ]}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {bascule}
          <LienVoirArchives nombre={resultat.donnees.archives} />
          <Link
            href={adresse("reveiller", filtres.reveiller ? null : "1")}
            aria-pressed={filtres.reveiller}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg border px-3 transition-colors",
              filtres.reveiller
                ? "border-danger/40 bg-danger-doux text-texte"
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
            <Link href={adresse("anciens", "1")} className="text-marque-texte hover:text-marque-texte-fort">
              + {anciens} démarré{anciens > 1 ? "s" : ""} ou clos depuis plus de {JOURS_COLONNES_FINALES} jours
            </Link>
          ) : filtres.anciens ? (
            <Link href={adresse("anciens", null)} className="text-marque-texte hover:text-marque-texte-fort">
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
                <ActionEtatVide href={ADRESSE_DU_CHOIX}>
                  Créer un besoin
                </ActionEtatVide>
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

/** Les deux onglets de la page (`ONGLETS_BESOINS`, plan du site) : deux liens. */
function OngletsBesoins({ actif }: { actif: (typeof ONGLETS_BESOINS)[number]["valeur"] }) {
  return (
    <nav aria-label="Onglets de Besoins & RT" className="inline-flex rounded-lg border border-bordure p-0.5" data-onglets-besoins="">
      {ONGLETS_BESOINS.map((onglet) => (
        <Link
          key={onglet.valeur}
          href={onglet.href}
          aria-current={onglet.valeur === actif ? "page" : undefined}
          data-onglet-besoins={onglet.valeur}
          className={cn(
            "inline-flex h-8 items-center rounded-md px-3 text-sm font-semibold",
            onglet.valeur === actif ? "bg-marque-doux text-texte" : "text-texte-doux hover:text-texte",
          )}
        >
          {onglet.libelle}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Le choix d'affichage : les colonnes du pipeline, ou mes RT un par ligne.
 * Deux liens, pas un état : chacun a son adresse.
 */
function BasculeAffichage({ mesRt }: { mesRt: boolean }) {
  const classe = (actif: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-semibold",
      actif ? "bg-marque-doux text-texte" : "text-texte-doux hover:text-texte",
    );
  return (
    <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-bordure p-0.5">
      <Link href="/besoins" aria-current={mesRt ? undefined : "page"} className={classe(!mesRt)}>
        <Columns3 className="size-4" /> Colonnes
      </Link>
      <Link href="/besoins?affichage=mes-rt" aria-current={mesRt ? "page" : undefined} className={classe(mesRt)}>
        <GitPullRequestArrow className="size-4" /> Mes RT
      </Link>
    </div>
  );
}
