/**
 * =============================================================================
 *  Comptes & contacts › une recherche, deux sections (16/12/2026)
 * =============================================================================
 *  Quand la recherche du haut est remplie, la page montre « Comptes (N) »
 *  puis « Contacts (N) », chaque ligne menant à sa fiche. Tout vient de
 *  `rechercherComptesEtContacts`, qui rappelle les deux listes de l'écran :
 *  rien n'apparaît ici qu'un onglet ne montrerait pas. Au-delà de
 *  `RESULTATS_PAR_SECTION` lignes, « Voir les N » ouvre l'onglet, filtré par
 *  la même saisie, avec ses filtres et sa pagination.
 * =============================================================================
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { Building2, Search, UserRound } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
import { nomComplet } from "@/lib/utils";
import type { RechercheComptesEtContacts } from "@/lib/services/recherche-comptes-contacts";

export const PLACEHOLDER_RECHERCHE_COMBINEE = "Rechercher un compte ou un contact : nom, prénom, entreprise, ville…";

function VoirTout({ href, total, quoi }: { href: string; total: number; quoi: string }) {
  return (
    <div className="border-t border-bordure px-5 py-3">
      <BoutonLien href={href} taille="sm" variante="secondaire">
        Voir les {total} {quoi}
      </BoutonLien>
    </div>
  );
}

export function RechercheCombinee({ resultat, onglets }: { resultat: RechercheComptesEtContacts; onglets: ReactNode }) {
  const { recherche, comptes, contacts } = resultat;
  const q = encodeURIComponent(recherche);
  const rien = comptes.total === 0 && contacts.total === 0 && comptes.ailleurs.length === 0;
  // « Voir les archivés » est au-dessus : l'état vide ne prétend pas qu'il n'y a rien du tout.

  return (
    <>
      <EnTetePage onglets={onglets} titre="Comptes & contacts" sousTitre={`Résultats pour « ${recherche} »`}>
        <BarreFiltres placeholderRecherche={PLACEHOLDER_RECHERCHE_COMBINEE} />
        {/* Les comptes archivés qui répondent : « Voir les archivés (n) » ouvre
            l'onglet Comptes, vue Archives, avec la même saisie. */}
        <div className="mt-3">
          <LienVoirArchives nombre={resultat.comptesArchives} />
        </div>
      </EnTetePage>

      <div className="space-y-6 p-8" data-recherche-combinee="">
        {rien ? (
          <Carte>
            <EtatVide
              icone={<Search aria-hidden className="size-5" />}
              titre="Aucun compte ni contact ne correspond"
              description="Vérifiez l'orthographe, ou cherchez un seul mot : le nom, le prénom ou l'entreprise."
              rienAFaire
            />
          </Carte>
        ) : null}

        {/* Ce que la recherche a trouvé dans une AUTRE société (règle 32) :
            réduit à ce qu'on peut en dire, avec « Demander l'accès ». */}
        {comptes.ailleurs.length > 0 ? (
          <section aria-label="Comptes déjà ouverts dans une autre société" className="space-y-2">
            {comptes.ailleurs.map((compte) => (
              <DemanderAcces key={compte.id} compteId={compte.id} phrase={`« ${compte.nom} » — ${compte.phrase}`} />
            ))}
          </section>
        ) : null}

        {rien ? null : (
          <>
            <Carte className="overflow-hidden" data-section-comptes="">
              <EnTeteCarte titre={`Comptes (${comptes.total})`} />
              {comptes.lignes.length === 0 ? (
                <p className="px-5 py-4 text-sm text-texte-doux">Aucun compte ne correspond.</p>
              ) : (
                <ul className="divide-y divide-bordure">
                  {comptes.lignes.map((compte) => (
                    <li key={compte.id}>
                      <Link
                        href={`/comptes/${compte.id}`}
                        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-basse"
                        data-resultat-compte={compte.id}
                      >
                        <Building2 aria-hidden className="size-4 shrink-0 text-texte-doux" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-texte">{compte.nom}</span>
                          <span className="block truncate text-xs text-texte-doux">
                            {[compte.secteur, compte.ville, compte.compteParent ? `Groupe ${compte.compteParent.nom}` : null]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </span>
                        </span>
                        {compte.grise ? (
                          <span className="shrink-0 text-xs text-texte-doux" data-suivi-par>
                            Suivi par {compte.suiviPar ?? "—"}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {comptes.total > comptes.lignes.length ? (
                <VoirTout href={`/comptes?onglet=comptes&q=${q}`} total={comptes.total} quoi="comptes" />
              ) : null}
            </Carte>

            <Carte className="overflow-hidden" data-section-contacts="">
              <EnTeteCarte titre={`Contacts (${contacts.total})`} />
              {contacts.lignes.length === 0 ? (
                <p className="px-5 py-4 text-sm text-texte-doux">Aucun contact ne correspond.</p>
              ) : (
                <ul className="divide-y divide-bordure">
                  {contacts.lignes.map((contact) => (
                    <li key={contact.id}>
                      <Link
                        href={`/contacts/${contact.id}`}
                        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-basse"
                        data-resultat-contact={contact.id}
                      >
                        <UserRound aria-hidden className="size-4 shrink-0 text-texte-doux" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-texte">
                            {nomComplet(contact.prenom, contact.nom)}
                          </span>
                          <span className="block truncate text-xs text-texte-doux">
                            {[contact.intitulePoste, contact.compte?.nom].filter(Boolean).join(" · ") || "—"}
                          </span>
                        </span>
                        {contact.grise ? (
                          <span className="shrink-0 text-xs text-texte-doux" data-suivi-par>
                            Suivi par {contact.suiviPar ?? "—"}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {contacts.total > contacts.lignes.length ? (
                <VoirTout href={`/comptes?onglet=contacts&q=${q}`} total={contacts.total} quoi="contacts" />
              ) : null}
            </Carte>
          </>
        )}
      </div>
    </>
  );
}
