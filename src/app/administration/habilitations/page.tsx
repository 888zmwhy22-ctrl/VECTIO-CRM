/**
 * =============================================================================
 *  Administration — Les habilitations
 * =============================================================================
 *  L'ÉCRAN QUI REMPLACE UNE LIVRAISON. Jusqu'au lot 7, changer ce qu'un rôle
 *  pouvait faire demandait de modifier `droits.ts`, de relancer les tests et
 *  de déployer. Ici, le propriétaire du CRM compose ses propres habilitations,
 *  les duplique pour en faire des variantes, et voit qui porte chacune.
 *
 *  Comme les autres écrans d'administration, la page ne décide rien : elle
 *  demande au service, qui refuse si l'habilitation ne le permet pas. Le
 *  `notFound()` n'est qu'une politesse — l'existence de cet écran n'intéresse
 *  que ceux qui y ont droit.
 *
 *  POURQUOI LA LISTE DES PORTEURS EST AFFICHÉE SOUS CHAQUE HABILITATION : on
 *  ne retouche pas des droits sans savoir sur qui cela retombe. C'est aussi ce
 *  qu'il faut réaffecter avant d'archiver, et le service le refuse tant que la
 *  liste n'est pas vide.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, Copy, KeyRound, Lock, RotateCcw, Users } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonConfirmation } from "@/components/ui/bouton-confirmation";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { lireVueArchives } from "@/lib/archivage";
import { lireReferentiel, type VueArchives } from "@/lib/referentiels";
import { PORTEES, TOUTES_LES_PERMISSIONS } from "@/lib/permissions";
import { casesReserveesPour, listerHabilitations } from "@/lib/services/habilitations";
import { estCreateurDuCrm } from "@/lib/services/compte-createur";
import { nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import {
  changerArchivage,
  dupliquer,
} from "@/app/administration/habilitations/actions";
import { BoutonAction } from "@/app/administration/habilitations/bouton-action";
import { FormulaireHabilitation } from "@/app/administration/habilitations/formulaire-habilitation";

export const metadata: Metadata = { title: "Habilitations" };
export const dynamic = "force-dynamic";

type ParametresRecherche = { archives?: string };

/**
 * Les trois vues, « ouvertes » comprise : c'est l'absence de paramètre.
 *
 * LES LIBELLÉS SONT RÉÉCRITS ICI, et c'est le seul endroit où le projet le
 * fait : `VUES_ARCHIVES` parle de fiches (« Archivés seulement »), et une
 * habilitation est féminine. Les VALEURS, elles, restent celles du
 * référentiel — ce sont elles qui voyagent dans l'URL.
 */
const VUES = [
  { valeur: "actifs", libelle: "Ouvertes" },
  { valeur: "archives", libelle: "Archivées seulement" },
  { valeur: "tous", libelle: "Toutes" },
] as const satisfies readonly { valeur: VueArchives; libelle: string }[];

export default async function PageHabilitations({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const vue = lireVueArchives(parametres.archives);

  const contexte = await contexteLecture();
  const resultat = await listerHabilitations(contexte, vue);
  if (!resultat.succes) notFound();

  const habilitations = resultat.donnees;

  // Ce que porte la personne qui regarde : le formulaire grise le reste, et le
  // service le refuserait de toute façon (règle 15).
  const permissionsDeLAuteur = [...contexte.habilitation.permissions];
  const peutComposer = contexte.habilitation.permissions.has("GERER_HABILITATIONS");
  // Les permissions RÉSERVÉES (règle 61) ne se cochent que par le créateur :
  // grisées pour tout autre, Admin CRM compris.
  const createur = await estCreateurDuCrm(contexte.utilisateurId);
  const sansReservees = (reservees: readonly string[]) =>
    permissionsDeLAuteur.filter((permission) => !reservees.includes(permission));

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <KeyRound className="size-5 text-texte-doux" />
            Habilitations
          </span>
        }
        sousTitre="Un nom, une portée, un jeu de permissions. C'est une donnée : la modifier ne demande aucune livraison."
      />

      <div className="space-y-6 px-8 py-6">
        {/* Sept lignes : un champ de recherche n'aurait rien à chercher, et une
            barre de filtres avec une recherche inerte serait un mensonge
            d'écran. Deux liens suffisent. */}
        <nav className="flex flex-wrap items-center gap-2 text-xs">
          {VUES.map((option) => {
            const active = vue === option.valeur;
            return (
              <Link
                key={option.valeur}
                href={
                  option.valeur === "actifs"
                    ? "/administration/habilitations"
                    : `/administration/habilitations?archives=${option.valeur}`
                }
                aria-current={active ? "page" : undefined}
                className={`rounded-lg border px-3 py-1.5 transition-colors ${
                  active
                    ? "border-marque/40 bg-marque/10 text-marque-texte"
                    : "border-bordure text-texte-doux hover:text-texte"
                }`}
              >
                {option.libelle}
              </Link>
            );
          })}
        </nav>

        {peutComposer ? (
          <Carte>
            <EnTeteCarte
              titre="Nouvelle habilitation"
              sousTitre="Partir d'une page blanche oblige à recocher chaque case : dupliquer une habilitation existante est presque toujours plus sûr."
            />
            <details className="group border-t border-bordure">
              <summary className="cursor-pointer px-5 py-3 text-xs text-texte-doux transition-colors hover:text-texte">
                Composer une habilitation
              </summary>
              <div className="border-t border-bordure p-5">
                <FormulaireHabilitation
                  permissionsDeLAuteur={sansReservees(casesReserveesPour(null, createur))}
                  permissionsReservees={casesReserveesPour(null, createur)}
                  porteeDeLAuteur={contexte.habilitation.portee}
                />
              </div>
            </details>
          </Carte>
        ) : null}

        {habilitations.length === 0 ? (
          <EtatVide
            titre="Aucune habilitation"
            description="Sans habilitation, personne n'entre dans le CRM : composez-en une dans « Nouvelle habilitation » ci-dessus, ou restaurez-en une archivée."
            rienAFaire
          />
        ) : null}

        {habilitations.map((habilitation) => {
          const portee = lireReferentiel(PORTEES, habilitation.portee);
          const porteurs = habilitation.utilisateurs;
          const archivee = habilitation.archiveLe !== null;

          return (
            <Carte key={habilitation.id}>
              <EnTeteCarte
                titre={
                  <span className="flex flex-wrap items-center gap-2">
                    {/* « Founder — COSMIC FOUNDER » : le nom qu'on lit, puis celui
                        de gestion (passation 5.4.2). */}
                    {habilitation.libelleAttribution}
                    <Badge ton={portee.ton} petit title={portee.aide}>
                      {portee.libelle}
                    </Badge>
                    {habilitation.verrouillee ? (
                      <Badge ton="premium" petit title="Ni modifiable, ni archivable.">
                        <Lock className="size-3" />
                        Verrouillée
                      </Badge>
                    ) : null}
                    {archivee ? (
                      <Badge ton="attention" petit>
                        Archivée
                      </Badge>
                    ) : null}
                  </span>
                }
                sousTitre={habilitation.description ?? undefined}
              />

              <div
                className="space-y-4 p-5"
                data-habilitation={habilitation.code ?? habilitation.id}
                data-reservee-au-createur={habilitation.reserveeAuCreateur ? "oui" : "non"}
                data-attribuable={habilitation.attribuable ? "oui" : "non"}
              >
                <p className="text-xs text-texte-doux">
                  {habilitation.permissions.length} permission(s) sur{" "}
                  {TOUTES_LES_PERMISSIONS.length}
                  {habilitation.reserveeAuCreateur
                    ? " — elle porte des permissions réservées : seul le créateur du CRM la modifie, la duplique ou l'attribue."
                    : habilitation.attribuable
                      ? null
                      : " — vous ne pouvez pas l'attribuer : elle porte des permissions que la vôtre n'a pas."}
                </p>

                <div>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-texte-doux">
                    <Users className="size-3.5" />
                    {porteurs.length === 0
                      ? "Personne ne la porte"
                      : `${porteurs.length} utilisateur(s)`}
                  </p>
                  {porteurs.length > 0 ? (
                    <p className="mt-1 text-xs leading-relaxed text-texte-faible">
                      {porteurs
                        .map(
                          (porteur) =>
                            `${nomComplet(porteur.prenom, porteur.nom)}${porteur.actif ? "" : " (désactivé)"}`,
                        )
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>

                {peutComposer ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <BoutonAction
                      action={dupliquer.bind(null, habilitation.id)}
                      libelle="Dupliquer"
                      icone={<Copy className="size-3" />}
                    />
                    {archivee ? (
                      <BoutonAction
                        action={changerArchivage.bind(null, habilitation.id, "restaurer")}
                        libelle="Restaurer"
                        icone={<RotateCcw className="size-3" />}
                      />
                    ) : habilitation.verrouillee ? null : (
                      <BoutonConfirmation
                        action={changerArchivage.bind(null, habilitation.id, "archiver")}
                        titre={`Archiver « ${habilitation.nom} » ?`}
                        description="Elle disparaît des habilitations proposées, et ne s'attribue plus."
                        consequences={[
                          "Rien n'est supprimé : elle se restaure, et l'historique la nomme encore.",
                          porteurs.length > 0
                            ? `${porteurs.length} utilisateur(s) la portent encore : donnez-leur en une autre d'abord, sinon l'archivage sera refusé.`
                            : "Personne ne la porte : l'archivage ne coupe l'accès de personne.",
                        ]}
                        redirectionApres="/administration/habilitations"
                        ton="attention"
                        icone={<Archive className="size-3" />}
                        libelleBouton="Archiver"
                        libelleConfirmation="Archiver"
                        libelleEnCours="Archivage…"
                        taille="sm"
                      />
                    )}
                  </div>
                ) : null}

                {peutComposer && !habilitation.verrouillee && !archivee ? (
                  <details className="group border-t border-bordure pt-4">
                    <summary className="cursor-pointer text-xs text-texte-doux transition-colors hover:text-texte">
                      Modifier les permissions
                    </summary>
                    <div className="mt-4">
                      <FormulaireHabilitation
                        habilitation={{
                          id: habilitation.id,
                          nom: habilitation.nom,
                          description: habilitation.description,
                          portee: habilitation.portee,
                          accueil: habilitation.accueil,
                          vuePilotage: habilitation.vuePilotage,
                          permissions: habilitation.permissions,
                        }}
                        permissionsDeLAuteur={sansReservees(habilitation.casesReservees)}
                        permissionsReservees={habilitation.casesReservees}
                        porteeDeLAuteur={contexte.habilitation.portee}
                      />
                    </div>
                  </details>
                ) : null}

                {habilitation.verrouillee ? (
                  <p className="border-t border-bordure pt-4 text-xs leading-relaxed text-texte-faible">
                    Cette habilitation est verrouillée : c&apos;est elle qui garantit
                    qu&apos;il reste toujours quelqu&apos;un pour rouvrir le CRM. Pour en
                    composer une variante, dupliquez-la.
                  </p>
                ) : null}
              </div>
            </Carte>
          );
        })}
      </div>
    </>
  );
}
