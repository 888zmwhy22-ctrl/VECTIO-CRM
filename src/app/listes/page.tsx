/** Listes de prospection. */

import Link from "next/link";
import type { Metadata } from "next";
import { ListChecks, ShieldOff } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { ACTIF } from "@/lib/archivage";

export const metadata: Metadata = { title: "Listes" };
export const dynamic = "force-dynamic";

export default async function PageListes() {
  const listes = await db.liste.findMany({
    orderBy: { modifieLe: "desc" },
    include: {
      creePar: { select: { prenom: true, nom: true } },
      // Un contact archivé reste rattaché (il retrouvera ses listes s'il est
      // restauré) mais ne compte plus : il n'est plus une cible.
      _count: { select: { membres: { where: { contact: { is: ACTIF } } } } },
    },
  });

  // Pour chaque liste, on compte séparément les contacts démarchables : c'est
  // ce nombre-là qui compte avant de lancer une campagne, pas le total.
  const effectifsDemarchables = await Promise.all(
    listes.map((liste) =>
      db.contactDansListe.count({
        where: { listeId: liste.id, contact: { is: { ...ACTIF, optOut: false } } },
      }),
    ),
  );

  return (
    <>
      <EnTetePage
        titre="Listes de prospection"
        sousTitre="Regroupez vos contacts par campagne, par cible ou par événement."
        actions={
          <>
            <BoutonLien href="/import">Alimenter par import</BoutonLien>
            <BoutonLien href="/listes/nouveau" variante="principal">
              Nouvelle liste
            </BoutonLien>
          </>
        }
      />

      <div className="p-8">
        {listes.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<ListChecks className="size-5" />}
              titre="Aucune liste pour l'instant"
              description="Créez une liste, puis alimentez-la contact par contact depuis leur fiche, ou en bloc lors d'un import."
              action={
                <BoutonLien href="/listes/nouveau" variante="principal" taille="sm">
                  Créer une liste
                </BoutonLien>
              }
            />
          </Carte>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {listes.map((liste, index) => {
              const total = liste._count.membres;
              const demarchables = effectifsDemarchables[index];
              const exclus = total - demarchables;

              return (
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
                      <h2 className="truncate text-sm font-semibold text-texte transition-colors group-hover:text-marque-300">
                        {liste.nom}
                      </h2>
                      {liste.description ? (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-texte-doux">
                          {liste.description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold text-texte tabular-nums">
                        {formaterNombre(demarchables)}
                      </p>
                      <p className="text-[11px] text-texte-doux">
                        contact{demarchables > 1 ? "s" : ""} démarchable
                        {demarchables > 1 ? "s" : ""}
                      </p>
                    </div>
                    {exclus > 0 ? (
                      <span
                        title={`${exclus} contact(s) en opposition RGPD, exclus des campagnes`}
                        className="flex items-center gap-1 text-[11px] text-danger"
                      >
                        <ShieldOff className="size-3" />
                        {formaterNombre(exclus)} exclu{exclus > 1 ? "s" : ""}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-4 border-t border-bordure pt-3 text-[11px] text-texte-faible">
                    Créée le {formaterDate(liste.creeLe)}
                    {liste.creePar
                      ? ` par ${nomComplet(liste.creePar.prenom, liste.creePar.nom)}`
                      : ""}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
