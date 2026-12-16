/**
 * =============================================================================
 *  Listes de prospection
 * =============================================================================
 *  LES EFFECTIFS VIENNENT DU SERVICE, et non plus d'un `db.liste.findMany`
 *  écrit ici : les contacts suivent le périmètre (règle 17), et une page qui
 *  les compte elle-même les compte tous. Voir `services/listes.ts`.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { ListChecks, ShieldOff, EyeOff } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { listerListes } from "@/lib/services/listes";
import { listesActivesATerminer } from "@/lib/services/listes-par-bm";
import { TerminerEnMasse } from "./terminer-en-masse";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fonctionActive } from "@/lib/interrupteurs";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Listes" };
export const dynamic = "force-dynamic";

export default async function PageListes() {
  const contexte = await contexteLecture();
  const [listes, aTerminer] = await Promise.all([listerListes(contexte), listesActivesATerminer(contexte)]);

  return (
    <>
      <EnTetePage
        titre="Listes de prospection"
        sousTitre="Regroupez vos contacts par campagne, par cible ou par événement."
        actions={
          <>
            <BoutonLien href="/import">Alimenter par import</BoutonLien>
            <ActionPrincipale href="/listes/nouveau">
              Nouvelle liste
            </ActionPrincipale>
          </>
        }
      />

      <div className="space-y-6 p-8">
        {/* Lot « Listes par BM » (16/12/2026) : Founders seulement. */}
        {aTerminer.length > 0 ? <TerminerEnMasse listes={aTerminer} /> : null}
        {listes.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<ListChecks className="size-5" />}
              titre="Aucune liste pour l'instant"
              description="Créez une liste, puis alimentez-la contact par contact depuis leur fiche, ou en bloc lors d'un import."
              action={
                <ActionEtatVide href="/listes/nouveau">
                  Créer une liste
                </ActionEtatVide>
              }
            />
          </Carte>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {listes.map((liste) => (
              <Link
                key={liste.id}
                href={`/listes/${liste.id}`}
                className="group rounded-xl border border-bordure bg-surface p-5 transition-colors hover:border-bordure-forte hover:bg-surface-haute"
              >
                <div className="flex items-start gap-3">
                  <span
                    className="mt-1 size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: liste.couleur }}
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold text-texte transition-colors group-hover:text-marque-texte">
                      {liste.nom}
                    </h2>
                    {liste.description ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-texte-doux">
                        {liste.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-chiffre font-extrabold text-texte tabular-nums">
                      {formaterNombre(liste.demarchables)}
                    </p>
                    <p className="text-xs text-texte-doux">
                      contact{liste.demarchables > 1 ? "s" : ""} démarchable
                      {liste.demarchables > 1 ? "s" : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {liste.opposes > 0 ? (
                      <span
                        title={`${liste.opposes} contact(s) en opposition RGPD, exclus des campagnes`}
                        className="flex items-center gap-1 text-xs text-danger"
                      >
                        <ShieldOff className="size-3" />
                        {formaterNombre(liste.opposes)} exclu
                        {liste.opposes > 1 ? "s" : ""}
                      </span>
                    ) : null}
                    {/* ANNONCÉ PLUTÔT QUE PASSÉ SOUS SILENCE : un effectif
                        plus petit que prévu s'explique, sinon on cherche la
                        liste ailleurs. Le nombre seul ne dit rien de QUI. */}
                    {liste.horsPerimetre > 0 ? (
                      <span
                        title="Contacts suivis par des collaborateurs qui ne sont pas dans votre périmètre"
                        className="flex items-center gap-1 text-xs text-texte-faible"
                      >
                        <EyeOff className="size-3" />
                        {formaterNombre(liste.horsPerimetre)} hors périmètre
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Lot « Listes par BM » : qui prospecte la liste, et si elle est terminée. */}
                {fonctionActive("LISTES_PAR_BM") ? (
                  <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-texte-doux">
                    <span>
                      BM :{" "}
                      <span className="font-semibold text-texte">
                        {liste.proprietaire
                          ? nomComplet(liste.proprietaire.prenom, liste.proprietaire.nom)
                          : liste.creePar
                            ? nomComplet(liste.creePar.prenom, liste.creePar.nom)
                            : "personne"}
                      </span>
                    </span>
                    {liste.termineeLe ? <Badge ton="neutre">Terminée</Badge> : null}
                  </p>
                ) : null}
                <p className="mt-4 border-t border-bordure pt-3 text-xs text-texte-faible">
                  Créée le {formaterDate(liste.creeLe)}
                  {liste.creePar
                    ? ` par ${nomComplet(liste.creePar.prenom, liste.creePar.nom)}`
                    : ""}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
