/**
 * =============================================================================
 *  Administration — une page de tuiles (lot 10h)
 * =============================================================================
 *  Les écrans d'administration quittent le menu latéral : une seule entrée,
 *  en bas, ouvre cette page, et chacun n'y voit que les tuiles que ses
 *  permissions lui ouvrent. Les tuiles sont écrites dans le plan du site
 *  (`TUILES_ADMINISTRATION`), que le menu et la recherche ⌘K lisent aussi.
 *
 *  Masquer une tuile n'est pas protéger l'écran : chaque service vérifie son
 *  droit (règle 15). Une adresse tapée à la main tombe sur son refus.
 * =============================================================================
 */

import { fonctionsActives } from "@/lib/interrupteurs";
import Link from "next/link";
import type { Metadata } from "next";
import {
  CloudUpload,
  Eye,
  FolderSync,
  KeyRound,
  Link2,
  Network,
  Plug,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide } from "@/components/ui/primitives";
import { tuilesVisibles } from "@/lib/plan-du-site";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Administration" };
export const dynamic = "force-dynamic";

const ICONES: Record<string, LucideIcon> = {
  utilisateurs: Users,
  habilitations: KeyRound,
  organigramme: Network,
  "voir-comme": Eye,
  synchronisations: FolderSync,
  rapprochement: Link2,
  acces: ShieldCheck,
  import: Upload,
  rgpd: ShieldAlert,
  reglages: SlidersHorizontal,
  sharepoint: CloudUpload,
  ia: Sparkles,
  api: Plug,
  qualite: ShieldCheck,
  rh: ShieldCheck,
  "dossier-iso": ShieldCheck,
};

export default async function PageAdministration() {
  const [moi, contexte] = await Promise.all([utilisateurCourant(), contexteLecture()]);
  const tuiles = moi
    ? tuilesVisibles({ permissions: moi.habilitation.permissions, participeAUnChallengePublic: false, fonctionsActives: fonctionsActives() })
    : [];
  const demandesEnAttente = tuiles.some((tuile) => tuile.cle === "acces") ? await compterDemandesEnAttente(contexte) : 0;

  return (
    <>
      <EnTetePage titre="Administration" sousTitre="Les réglages du CRM que vos permissions vous ouvrent." />
      <div className="p-4 sm:p-8">
        {tuiles.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<ShieldCheck className="size-5" />}
              titre="Rien à administrer"
              description="Votre habilitation ne donne accès à aucun écran d'administration."
              rienAFaire
            />
          </Carte>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {tuiles.map((tuile) => {
              const Icone = ICONES[tuile.cle] ?? ShieldCheck;
              const compteur = tuile.cle === "acces" ? demandesEnAttente : 0;
              return (
                <li key={tuile.cle}>
                  <Link
                    href={tuile.href}
                    className="flex h-full items-start gap-4 rounded-xl border border-bordure bg-surface p-5 transition-colors hover:border-bordure-forte"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-marque/12 text-marque-texte">
                      <Icone className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-base font-semibold text-texte">
                        {tuile.libelle}
                        {compteur > 0 ? (
                          <span className="rounded-full bg-attention-doux px-2 text-xs font-semibold tabular-nums text-attention">
                            {compteur} en attente
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 block text-sm text-texte-doux">{tuile.description}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
