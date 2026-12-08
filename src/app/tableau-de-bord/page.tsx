/**
 * =============================================================================
 *  Le tableau de bord, un seul, à onglets (lot 10h)
 * =============================================================================
 *  Ma journée · Tableau de bord · Business · Recrutement · Finance. Il
 *  remplace cinq écrans qui avaient chacun leur entrée de menu ; leurs
 *  anciennes adresses redirigent vers l'onglet (`REDIRECTIONS`,
 *  `src/lib/plan-du-site.ts`).
 *
 *  TROIS RÈGLES, demandées par Louis :
 *    - chaque onglet a SA PROPRE ADRESSE (`?onglet=…`) : liens, bouton retour
 *      et redirections ramènent au bon onglet ;
 *    - le dernier onglet ouvert n'est retenu que pour `/tableau-de-bord` SANS
 *      paramètre : une adresse explicite l'emporte toujours ;
 *    - SEUL L'ONGLET AFFICHÉ EST CALCULÉ. Un `switch` rend un seul composant :
 *      les quatre autres ne sont ni montés, ni interrogés.
 *
 *  Un onglet que la personne ne peut pas voir n'apparaît pas, et le demander
 *  par son adresse ramène à un onglet permis — même raisonnement que
 *  `vuePilotageAutorisee` : un titre promettrait ce que l'écran ne montre pas.
 * =============================================================================
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OngletsPage } from "@/components/ui/onglets-page";
import { MaJournee } from "@/components/journee/ma-journee";
import { OngletActivite } from "@/app/tableau-de-bord/onglets/activite";
import { OngletBusiness } from "@/app/tableau-de-bord/onglets/business";
import { OngletRecrutement } from "@/app/tableau-de-bord/onglets/recrutement";
import { OngletFinance } from "@/app/tableau-de-bord/onglets/finance";
import { OngletVariable } from "@/app/tableau-de-bord/onglets/variable";
import { OngletAlertes } from "@/app/tableau-de-bord/onglets/alertes";
import { fonctionsActives } from "@/lib/interrupteurs";
import { aUnVariableAVoir } from "@/lib/services/variables";
import {
  adresseOnglet,
  estOngletTableauDeBord,
  ONGLETS_TABLEAU_DE_BORD,
  ongletDAccueil,
  satisfait,
  type OngletTableauDeBord,
} from "@/lib/plan-du-site";
import { memoriserOngletTableauDeBord } from "@/lib/services/utilisateurs";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

type Parametres = Record<string, string | string[] | undefined>;

function premier(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<Parametres> }): Promise<Metadata> {
  const demande = premier((await searchParams).onglet);
  const onglet = ONGLETS_TABLEAU_DE_BORD.find((entree) => entree.valeur === demande);
  return { title: onglet ? `Tableau de bord · ${onglet.libelle}` : "Tableau de bord" };
}

export default async function PageTableauDeBord({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const [moi, contexte] = await Promise.all([utilisateurCourant(), contexteLecture()]);

  const situation = {
    permissions: moi?.habilitation.permissions ?? new Set<never>(),
    participeAUnChallengePublic: false,
    aUnVariable: await aUnVariableAVoir(contexte),
    fonctionsActives: fonctionsActives(),
  };
  const visibles = ONGLETS_TABLEAU_DE_BORD.filter((onglet) => satisfait(onglet.condition, situation));
  const permis = (valeur: unknown): valeur is OngletTableauDeBord =>
    estOngletTableauDeBord(valeur) && visibles.some((onglet) => onglet.valeur === valeur);

  const demande = premier(parametres.onglet);
  // Lot D : l'onglet Qualité est devenu une section des Alertes.
  if (demande === "qualite") {
    const suite = new URLSearchParams();
    for (const [cle, valeur] of Object.entries(parametres)) {
      const lu = premier(valeur);
      if (cle !== "onglet" && lu) suite.set(cle, lu);
    }
    const reste = suite.toString();
    redirect(`${adresseOnglet("alertes")}${reste ? `&${reste}` : ""}#qualite`);
  }
  if (!permis(demande)) {
    // Sans onglet, ou avec un onglet interdit : le dernier ouvert, sinon celui
    // de l'accueil, sinon le premier permis. Les autres paramètres suivent.
    const cible =
      [moi?.preferences.ongletTableauDeBord, ongletDAccueil(moi?.preferences.accueil ?? moi?.habilitation.accueil)].find(
        permis,
      ) ?? visibles[0].valeur;
    const suite = new URLSearchParams();
    for (const [cle, valeur] of Object.entries(parametres)) {
      const lu = premier(valeur);
      if (cle !== "onglet" && lu) suite.set(cle, lu);
    }
    const reste = suite.toString();
    redirect(`${adresseOnglet(cible)}${reste ? `&${reste}` : ""}`);
  }

  // Le retenir n'empêche rien d'afficher : un refus (mode « voir comme »)
  // n'est pas une erreur ici, l'onglet s'affiche quand même.
  if (moi && moi.preferences.ongletTableauDeBord !== demande) {
    await memoriserOngletTableauDeBord(demande, contexte);
  }

  const onglets = (
    <OngletsPage
      libelle="Tableau de bord"
      actif={demande}
      onglets={visibles.map((onglet) => ({ cle: onglet.valeur, libelle: onglet.libelle, href: adresseOnglet(onglet.valeur) }))}
    />
  );

  // Les onglets venus d'anciennes pages attendent des valeurs simples ; un
  // paramètre répété garde sa première valeur, comme avant.
  const simples = Object.fromEntries(Object.entries(parametres).map(([cle, valeur]) => [cle, premier(valeur)]));

  switch (demande) {
    case "journee":
      return <MaJournee onglets={onglets} prospectsSeulement={simples.travailler === "prospects"} />;
    case "activite":
      return <OngletActivite parametres={parametres} onglets={onglets} />;
    case "business":
      return <OngletBusiness parametres={simples} onglets={onglets} />;
    case "recrutement":
      return <OngletRecrutement parametres={simples} onglets={onglets} />;
    case "finance":
      return <OngletFinance parametres={simples} onglets={onglets} />;
    case "variable":
      return <OngletVariable parametres={simples} onglets={onglets} />;
    case "alertes":
      return <OngletAlertes parametres={simples} onglets={onglets} />;
  }
}
