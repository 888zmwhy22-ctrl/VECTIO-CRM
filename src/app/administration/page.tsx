/**
 * =============================================================================
 *  Administration — ce qui attend, puis les réglages rangés (08/12/2026)
 * =============================================================================
 *  Les écrans d'administration quittent le menu latéral : une seule entrée,
 *  en bas, ouvre cette page, et chacun n'y voit que les tuiles que ses
 *  permissions lui ouvrent. Les tuiles sont écrites dans le plan du site
 *  (`TUILES_ADMINISTRATION`), que le menu et la recherche ⌘K lisent aussi.
 *
 *  Décision de Louis du 08/12/2026 : vingt-huit tuiles à plat, c'était trop.
 *  En haut, « À faire » — seulement s'il y a quelque chose
 *  (`lireAFaireAdministration`). Puis cinq sections, quelques tuiles
 *  fusionnées en liens secondaires, et « Réglages avancés » replié. Aucune
 *  page ni adresse ni permission n'a changé : tout reste ouvert à ⌘K.
 *
 *  Masquer une tuile n'est pas protéger l'écran : chaque service vérifie son
 *  droit (règle 15). Une adresse tapée à la main tombe sur son refus.
 * =============================================================================
 */

import { fonctionsActives } from "@/lib/interrupteurs";
import Link from "next/link";
import type { Metadata } from "next";
import {
  Activity,
  BadgeCheck,
  Calculator,
  ChevronRight,
  CloudUpload,
  Eye,
  FileText,
  FolderSync,
  FolderTree,
  GraduationCap,
  Link2,
  ListChecks,
  Megaphone,
  Network,
  PhoneCall,
  Plug,
  Receipt,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  Upload,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien, Carte, EtatVide } from "@/components/ui/primitives";
import { organiserAdministration, type SectionAffichee, type TuileAffichee } from "@/lib/plan-du-site";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import { lireAFaireAdministration } from "@/lib/services/a-faire-administration";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Administration" };
export const dynamic = "force-dynamic";

const ICONES: Record<string, LucideIcon> = {
  utilisateurs: Users,
  organigramme: Network,
  "voir-comme": Eye,
  acces: ShieldCheck,
  reglages: SlidersHorizontal,
  import: Upload,
  "aide-appel": PhoneCall,
  "validation-variable": Wallet,
  "charges-mensuelles": Receipt,
  variables: Calculator,
  "parametres-financiers": Calculator,
  synchronisations: FolderSync,
  rapprochement: Link2,
  rgpd: ShieldAlert,
  "modeles-documents": FileText,
  qualite: BadgeCheck,
  "plan-classement": FolderTree,
  sharepoint: CloudUpload,
  rh: GraduationCap,
  signalements: TriangleAlert,
  nouveautes: Megaphone,
  ia: Sparkles,
  traces: ScrollText,
  "mise-en-ligne": Activity,
  api: Plug,
};

export default async function PageAdministration() {
  const [moi, contexte] = await Promise.all([utilisateurCourant(), contexteLecture()]);
  const { sections, avancees } = moi
    ? organiserAdministration({ permissions: moi.habilitation.permissions, participeAUnChallengePublic: false, fonctionsActives: fonctionsActives() })
    : { sections: [], avancees: [] };
  const cles = new Set(
    [...sections, ...avancees].flatMap((section) => section.tuiles.flatMap((tuile) => [tuile.cle, ...tuile.rattachees.map((r) => r.cle)])),
  );
  const [aFaire, demandesEnAttente] = await Promise.all([
    lireAFaireAdministration(contexte, cles),
    cles.has("acces") ? compterDemandesEnAttente(contexte) : 0,
  ]);
  const compteurs: Record<string, number> = { acces: demandesEnAttente };

  return (
    <>
      <EnTetePage titre="Administration" sousTitre="Ce qui attend, puis les réglages que vos permissions vous ouvrent." />
      <div className="flex flex-col gap-8 p-4 sm:p-8">
        {cles.size === 0 ? (
          <Carte>
            <EtatVide
              icone={<ShieldCheck className="size-5" />}
              titre="Rien à administrer"
              description="Votre habilitation ne donne accès à aucun écran d'administration."
              rienAFaire
            />
          </Carte>
        ) : (
          <>
            {aFaire.length > 0 ? (
              <section aria-labelledby="a-faire" data-a-faire="">
                <h2 id="a-faire" className="mb-3 flex items-center gap-2 text-base font-bold text-texte">
                  <ListChecks aria-hidden className="size-5 text-attention" />
                  À faire
                  <span className="rounded-full bg-attention-doux px-2 text-xs font-semibold tabular-nums text-attention">{aFaire.length}</span>
                </h2>
                <Carte>
                  <ul className="divide-y divide-bordure">
                    {aFaire.map((chose) => (
                      <li key={chose.cle} data-a-faire-ligne={chose.cle} className="flex flex-wrap items-center gap-3 px-5 py-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-texte">{chose.libelle}</span>
                          {chose.detail ? <span className="block text-xs text-texte-doux">{chose.detail}</span> : null}
                        </span>
                        <BoutonLien href={chose.href}>
                          {chose.bouton}
                          <ChevronRight aria-hidden className="size-4" />
                        </BoutonLien>
                      </li>
                    ))}
                  </ul>
                </Carte>
              </section>
            ) : null}

            {sections.map((section) => (
              <Section key={section.cle} section={section} compteurs={compteurs} />
            ))}

            {avancees.length > 0 ? (
              <details className="group rounded-xl border border-bordure bg-surface" data-reglages-avances="">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4">
                  <SlidersHorizontal aria-hidden className="size-4 text-marque-texte" />
                  <span className="font-bold text-texte">Réglages avancés</span>
                  <span className="min-w-0 flex-1 text-xs text-texte-doux">
                    Installation, connexions et contrôles : on y revient rarement.
                  </span>
                  <span className="text-xs font-semibold text-marque-texte">
                    <span className="group-open:hidden">Afficher</span>
                    <span className="hidden group-open:inline">Replier</span>
                  </span>
                </summary>
                <div className="flex flex-col gap-6 border-t border-bordure p-5">
                  {avancees.map((section) => (
                    <Section key={section.cle} section={section} compteurs={compteurs} compacte />
                  ))}
                </div>
              </details>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

function Section({
  section,
  compteurs,
  compacte = false,
}: {
  section: SectionAffichee;
  compteurs: Record<string, number>;
  compacte?: boolean;
}) {
  return (
    <section aria-label={section.titre} data-section-administration={section.cle}>
      <h2 className={compacte ? "mb-2 text-xs font-semibold uppercase tracking-wide text-texte-doux" : "mb-3 text-base font-bold text-texte"}>
        {section.titre}
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {section.tuiles.map((tuile) => (
          <li key={tuile.cle}>
            <CarteTuile tuile={tuile} compteur={compteurs[tuile.cle] ?? 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Une tuile. Ses tuiles fusionnées sont des liens SECONDAIRES sous la
 * description, jamais imbriqués dans le lien principal (un lien dans un lien
 * n'est pas du HTML valide).
 */
function CarteTuile({ tuile, compteur }: { tuile: TuileAffichee; compteur: number }) {
  const Icone = ICONES[tuile.cle] ?? ShieldCheck;
  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border border-bordure bg-surface p-5 transition-colors hover:border-bordure-forte" data-tuile={tuile.cle}>
      <Link href={tuile.href} className="flex items-start gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-marque/12 text-marque-texte">
          <Icone className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-base font-semibold text-texte">
            {tuile.titre}
            {compteur > 0 ? (
              <span className="rounded-full bg-attention-doux px-2 text-xs font-semibold tabular-nums text-attention">
                {compteur} en attente
              </span>
            ) : null}
          </span>
          <span className="mt-1 block text-sm text-texte-doux">{tuile.description}</span>
        </span>
      </Link>
      {tuile.rattachees.length > 0 ? (
        <ul className="ml-14 flex flex-wrap gap-x-4 gap-y-1">
          {tuile.rattachees.map((rattachee) => (
            <li key={rattachee.cle}>
              <Link href={rattachee.href} className="inline-flex items-center gap-1 text-sm font-semibold text-marque-texte hover:underline" data-tuile={rattachee.cle}>
                {rattachee.libelle}
                <ChevronRight aria-hidden className="size-3.5" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
