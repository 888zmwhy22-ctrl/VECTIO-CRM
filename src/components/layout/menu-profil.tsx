"use client";

/**
 * =============================================================================
 *  Le bouton « Mon profil », en haut à droite de chaque écran
 * =============================================================================
 *  Il répond à une question qu'on se pose plusieurs fois par jour sans jamais
 *  trouver où regarder : « sous quelle identité suis-je, et qu'est-ce que
 *  cela me permet ? ». Jusqu'au lot 9a, la réponse vivait en bas de la
 *  navigation, dans un menu déroulant qui servait surtout à CHANGER
 *  d'utilisateur — un outil de développement promu au rang d'identité.
 *
 *  LE MENU DIT TOUT CE QUI DÉCIDE DE CE QU'ON VOIT : l'habilitation (donc les
 *  permissions), le responsable et l'agence (donc le périmètre, règle 17), et
 *  l'entité active (donc la portée des listes, règle 11). Quand un écran
 *  refuse quelque chose, l'explication est ici, et non dans un message
 *  d'erreur.
 * =============================================================================
 */

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ChevronDown, LifeBuoy, Network, PlugZap, ShieldCheck, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import { Flottant } from "@/components/ui/flottant";
import { cn, initiales, nomComplet } from "@/lib/utils";
import { BoutonDeconnexion } from "@/components/layout/bouton-deconnexion";

export type ProfilAffiche = {
  prenom: string;
  nom: string;
  email: string;
  intitulePoste: string | null;
  habilitation: string;
  /** Vide : la fiche n'est rattachée à aucune agence. */
  agence: string | null;
  /** Vide pour la direction : la pyramide se ferme par le haut. */
  responsable: string | null;
  /** L'entité ACTIVE, celle du logo — pas une propriété de la personne. */
  entite: string;
};

export function MenuProfil({
  profil,
  connexionLocale,
  outilsDeveloppement,
}: {
  /** `null` : personne n'est connecté (en local, avant d'avoir choisi). */
  profil: ProfilAffiche | null;
  connexionLocale: boolean;
  /**
   * La rubrique « Outils de développement », fabriquée par le gabarit quand
   * elle a lieu d'être. Le menu ne décide pas de qui y a droit : il ne fait
   * que lui donner une place (voir `layout.tsx`).
   */
  outilsDeveloppement?: ReactNode;
}) {
  const chemin = usePathname();
  /**
   * Même mécanique que le tiroir de navigation : le menu mémorise LA PAGE sur
   * laquelle il a été ouvert. Changer de page le referme donc tout seul, sans
   * effet déclenché après coup.
   */
  const [ouvertSur, setOuvertSur] = useState<string | null>(null);
  const ouvert = ouvertSur === chemin;
  // Le bouton : le panneau s'y accroche, et un clic dessus n'est pas un clic
  // « ailleurs ». Clic ailleurs et Échap sont écoutés par le panneau partagé
  // (`Flottant`, règle 28), qui sait aussi qu'une liste ouverte DANS ce menu
  // (« Vous êtes ») n'est pas « ailleurs ».
  const bouton = useRef<HTMLButtonElement>(null);

  if (!profil) {
    return (
      <Link
        href="/connexion"
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-bordure px-3 text-xs text-texte-doux transition-colors hover:border-bordure-forte hover:text-texte"
      >
        <UserRound className="size-4" />
        Non connecté
      </Link>
    );
  }

  const nom = nomComplet(profil.prenom, profil.nom);

  return (
    <div className="relative">
      <button
        ref={bouton}
        type="button"
        onClick={() => setOuvertSur(ouvert ? null : chemin)}
        aria-expanded={ouvert}
        aria-haspopup="menu"
        className={cn(
          "flex items-center gap-2 rounded-lg border border-transparent py-1 pr-2 pl-1 transition-colors",
          "h-10 pointer-coarse:h-11 hover:border-bordure hover:bg-surface-haute",
          ouvert && "border-bordure bg-surface-haute",
        )}
      >
        <Avatar texte={initiales(profil.prenom, profil.nom)} taille="md" />
        {/* Le nom et le poste disparaissent sous `sm` : au pouce, l'avatar
            seul suffit à reconnaître le bouton, et la place manque. */}
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block truncate text-xs font-medium text-texte">{nom}</span>
          <span className="block truncate text-xs text-texte-faible">
            {profil.intitulePoste ?? profil.habilitation}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-texte-faible transition-transform",
            ouvert && "rotate-180",
          )}
        />
      </button>

      {ouvert ? (
        <Flottant
          ancre={bouton}
          alignement="fin"
          largeurDuBouton={false}
          surFermeture={() => setOuvertSur(null)}
          role="menu"
          aria-label="Mon profil"
          className="w-72 overflow-x-hidden overflow-y-auto rounded-xl border border-bordure-forte bg-surface shadow-[0_18px_40px_-12px] shadow-fond"
        >
          <div className="flex items-center gap-3 border-b border-bordure px-4 py-3.5">
            <Avatar texte={initiales(profil.prenom, profil.nom)} taille="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-texte">{nom}</p>
              <p className="truncate text-xs text-texte-doux">
                {profil.intitulePoste ?? "Poste non renseigné"}
              </p>
              <p className="truncate text-xs text-texte-faible">{profil.email}</p>
            </div>
          </div>

          <dl className="space-y-2 border-b border-bordure px-4 py-3 text-xs">
            <Ligne icone={<ShieldCheck className="size-3.5" />} libelle="Habilitation">
              {profil.habilitation}
            </Ligne>
            <Ligne icone={<Network className="size-3.5" />} libelle="Responsable">
              {profil.responsable ?? "Aucun (direction)"}
            </Ligne>
            <Ligne icone={<Building2 className="size-3.5" />} libelle="Agence">
              {profil.agence ?? "Aucune"}
            </Ligne>
            <Ligne icone={<UserRound className="size-3.5" />} libelle="Entité active">
              {profil.entite}
            </Ligne>
          </dl>

          <div className="p-1.5">
            <Link
              href="/mon-profil"
              role="menuitem"
              className="flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm text-texte-doux transition-colors hover:bg-survol hover:text-texte pointer-coarse:h-11"
            >
              <UserRound className="size-4" />
              Mon profil et mes préférences
            </Link>
            {/* Lot 10h : quitte le pied du menu latéral. Brancher son Outlook
                est un réglage de SOI, pas une rubrique du CRM. */}
            <Link
              href="/utilisateur/connexions"
              role="menuitem"
              className="flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm text-texte-doux transition-colors hover:bg-survol hover:text-texte pointer-coarse:h-11"
            >
              <PlugZap className="size-4" />
              Mes connexions
            </Link>
            {/* Lot 3b : dire qu'une chose ne marche pas, depuis la page même
                où on l'a vue — elle part avec le signalement. */}
            <Link
              href={`/signaler?depuis=${encodeURIComponent(chemin)}`}
              role="menuitem"
              className="flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm text-texte-doux transition-colors hover:bg-survol hover:text-texte pointer-coarse:h-11"
            >
              <LifeBuoy className="size-4" />
              Signaler un problème
            </Link>
          </div>

          {outilsDeveloppement}

          <div className="border-t border-bordure p-1.5">
            <BoutonDeconnexion connexionLocale={connexionLocale} />
          </div>
        </Flottant>
      ) : null}
    </div>
  );
}

function Ligne({
  icone,
  libelle,
  children,
}: {
  icone: ReactNode;
  libelle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 shrink-0 text-texte-faible">{icone}</span>
      <dt className="w-24 shrink-0 text-texte-faible">{libelle}</dt>
      <dd className="min-w-0 flex-1 truncate text-texte">{children}</dd>
    </div>
  );
}
