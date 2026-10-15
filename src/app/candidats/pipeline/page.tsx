/**
 * =============================================================================
 *  Pipeline du recrutement — une colonne par étape
 * =============================================================================
 *  Sourcing / Préqual → EC1 → EC2 (→ EC3) → Propal → RH+ : les candidats EN
 *  PROCESS, là où ils en sont. Les colonnes suivent le paramètre
 *  NIVEAUX_ENTRETIEN : EC3 n'apparaît que s'il est utilisé.
 *
 *  Une carte signale ce qui bloque d'un coup d'œil : « fiche incomplète »
 *  quand le CV manque (ni EC1 ni RT possibles), et depuis combien de temps le
 *  candidat n'a pas bougé. Les écartés, désistés et mis en veille sortent du
 *  pipeline ; on les retrouve dans la liste, filtrés par statut.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { differenceInDays } from "date-fns";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { ACTIF } from "@/lib/archivage";
import { ETAPES_RECRUTEMENT_EN_USAGE } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";

export const metadata: Metadata = { title: "Pipeline du recrutement" };
export const dynamic = "force-dynamic";

/** Au-delà, une carte est signalée : le candidat attend peut-être un appel. */
const JOURS_SANS_MOUVEMENT = 14;

export default async function PagePipeline() {
  const candidats = await db.candidat.findMany({
    where: { ...ACTIF, anonymiseLe: null, statut: "EN_PROCESS" },
    orderBy: { modifieLe: "asc" },
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      etape: true,
      disponibleLe: true,
      modifieLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
      _count: { select: { documents: { where: { type: "CV", ...ACTIF, fichierEffaceLe: null } } } },
    },
  });

  const maintenant = new Date();

  return (
    <>
      <EnTetePage
        titre="Pipeline du recrutement"
        sousTitre={`${candidats.length} candidat(s) en process, de Sourcing / Préqual à RH+.`}
        actions={
          <>
            <BoutonLien href="/candidats">Liste</BoutonLien>
            <BoutonLien href="/candidats/nouveau" variante="principal">
              Nouveau candidat
            </BoutonLien>
          </>
        }
      />

      <div className="flex gap-4 overflow-x-auto p-8">
        {ETAPES_RECRUTEMENT_EN_USAGE.map((etape) => {
          const dansEtape = candidats.filter((candidat) => candidat.etape === etape.valeur);
          return (
            <section key={etape.valeur} className="flex w-[260px] shrink-0 flex-col gap-2">
              <header className="flex items-center justify-between px-1 pb-1">
                <Badge ton={etape.ton} title={etape.aide}>
                  {etape.libelle}
                </Badge>
                <span className="text-sm text-texte-doux tabular-nums">{dansEtape.length}</span>
              </header>

              {dansEtape.length === 0 ? (
                <p className="rounded-lg border border-dashed border-bordure px-3 py-6 text-center text-xs text-texte-faible">
                  Personne à cette étape
                </p>
              ) : (
                dansEtape.map((candidat) => {
                  const immobile = differenceInDays(maintenant, candidat.modifieLe);
                  return (
                    <Link
                      key={candidat.id}
                      href={`/candidats/${candidat.id}`}
                      className="group rounded-lg border border-bordure bg-surface p-3 transition-colors hover:border-bordure-forte"
                    >
                      <p className="truncate text-sm font-medium text-texte transition-colors group-hover:text-marque-300">
                        {nomComplet(candidat.prenom, candidat.nom)}
                      </p>
                      {candidat.titre ? <p className="truncate text-xs text-texte-doux">{candidat.titre}</p> : null}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-texte-faible">
                        {candidat._count.documents === 0 ? (
                          <Badge ton="attention" petit title="Sans CV : ni EC1, ni RT.">
                            Fiche incomplète
                          </Badge>
                        ) : null}
                        {immobile >= JOURS_SANS_MOUVEMENT ? (
                          <Badge ton="neutre" petit title="Aucune modification depuis">
                            {immobile} j sans mouvement
                          </Badge>
                        ) : null}
                        {candidat.disponibleLe ? <span>dispo le {formaterDate(candidat.disponibleLe)}</span> : null}
                      </div>
                      {candidat.proprietaire ? (
                        <p className="mt-1.5 text-[11px] text-texte-faible">
                          {nomComplet(candidat.proprietaire.prenom, candidat.proprietaire.nom)}
                        </p>
                      ) : null}
                    </Link>
                  );
                })
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
