/**
 * =============================================================================
 *  Administration — Le départ d'un utilisateur
 * =============================================================================
 *  L'écran choisit le geste pour qui hésite, d'après ce que le service a
 *  compté : SANS AUCUNE TRACE, on supprime ; avec un historique, on organise
 *  un départ ; une fois la personne désactivée, on peut l'anonymiser.
 *
 *  Tout ce qu'il grise, le service le refuserait de toute façon : il ne décide
 *  rien (règle 15). Le `notFound()` n'est qu'une politesse pour qui n'a pas la
 *  permission de gérer les utilisateurs.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, LogOut, ShieldOff, Trash2 } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { lireDepart, type PortefeuilleAuDepart } from "@/lib/services/depart-utilisateur";
import { CE_QUE_FAIT_L_ANONYMISATION } from "@/lib/services/rgpd-utilisateurs";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { GesteDepart } from "@/app/administration/utilisateurs/[id]/depart/geste-depart";

export const metadata: Metadata = { title: "Départ d'un utilisateur" };
export const dynamic = "force-dynamic";

/** Ce que l'assistant déplace, dans l'ordre et avec les mots de l'écran. */
const LIBELLES_PORTEFEUILLE: Record<keyof PortefeuilleAuDepart, string> = {
  COMPTE: "Comptes",
  CONTACT: "Contacts",
  BESOIN: "Besoins",
  CANDIDAT: "Candidats suivis",
  POSITIONNEMENT: "Positionnements",
  MISSION: "Missions à démarrer ou en cours",
  TACHE: "Tâches à faire",
  EQUIPE: "Personnes dans son équipe",
  RECLAMATION: "Réclamations à piloter",
  ACTION_QUALITE: "Actions qualité à faire",
  AGENCE: "Agences dirigées",
};

export default async function PageDepart({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resultat = await lireDepart(id, await contexteLecture());
  if (!resultat.succes) notFound();

  const { utilisateur, portefeuille, traces, refus, repreneurs } = resultat.donnees;
  const nom = nomComplet(utilisateur.prenom, utilisateur.nom);
  const aPorter = Object.values(portefeuille).some((nombre) => nombre > 0);
  const sansTrace = traces.length === 0;

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Utilisateurs", href: "/administration/utilisateurs" },
          { libelle: nom },
        ]}
        titre={`Départ de ${nom}`}
        sousTitre={`${utilisateur.email} — ${utilisateur.actif ? "actif" : "désactivé"}.`}
      />

      <div className="max-w-4xl space-y-6 px-8 py-6">
        {refus ? (
          <p className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-texte-doux">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
            {refus}
          </p>
        ) : null}

        {utilisateur.anonymiseLe ? (
          <p className="rounded-xl border border-bordure px-4 py-3 text-sm text-texte-doux">
            Fiche anonymisée le {formaterDate(utilisateur.anonymiseLe)}. Il n&apos;y a plus
            rien à faire ici : son historique reste lisible sous ce nom.
          </p>
        ) : (
          <>
            <Carte>
              <EnTeteCarte
                titre="Ce qu'il porte encore"
                sousTitre="Ce qui passera à la personne qui reprend. Une mission close garde son porteur, une tâche faite aussi : c'est de l'histoire."
              />
              <dl className="grid gap-px border-t border-bordure bg-bordure sm:grid-cols-3">
                {(Object.keys(LIBELLES_PORTEFEUILLE) as (keyof PortefeuilleAuDepart)[]).map(
                  (cle) => (
                    <div key={cle} className="bg-surface px-5 py-3">
                      <dt className="text-xs text-texte-faible">{LIBELLES_PORTEFEUILLE[cle]}</dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {formaterNombre(portefeuille[cle])}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
            </Carte>

            {sansTrace ? (
              <Carte>
                <EnTeteCarte
                  titre={
                    <span className="flex items-center gap-2">
                      <Trash2 className="size-4 text-danger" />
                      Supprimer définitivement
                    </span>
                  }
                  sousTitre="Aucune trace dans le CRM : ni fiche, ni échange, ni ligne de journal, ni mission. Une invitation faite par erreur se supprime, sans désactivation préalable. La suppression reste consignée au journal, avec son nom."
                />
                <div className="border-t border-bordure p-5">
                  {refus ? null : <GesteDepart id={id} geste="supprimer" nomAConfirmer={nom} />}
                </div>
              </Carte>
            ) : (
              <>
                {utilisateur.actif || aPorter ? (
                  <Carte>
                    <EnTeteCarte
                      titre={
                        <span className="flex items-center gap-2">
                          <LogOut className="size-4 text-attention" />
                          {utilisateur.actif ? "Organiser le départ" : "Réattribuer ce qui reste"}
                        </span>
                      }
                      sousTitre={`Un historique interdit la suppression : ${traces
                        .map((trace) => `${formaterNombre(trace.nombre)} ${trace.libelle}`)
                        .join(", ")}. Tout ce qu'il porte passe à la personne choisie, fiche par fiche au journal${
                        utilisateur.actif
                          ? ", puis il est désactivé : il ne pourra plus se connecter et disparaît des listes, sélecteurs et filtres. Son nom reste dans l'historique."
                          : "."
                      }`}
                    />
                    <div className="border-t border-bordure p-5">
                      {refus ? null : (
                        <GesteDepart
                          id={id}
                          geste="depart"
                          nomAConfirmer={nom}
                          repreneurs={repreneurs}
                        />
                      )}
                    </div>
                  </Carte>
                ) : null}

                <Carte>
                  <EnTeteCarte
                    titre={
                      <span className="flex items-center gap-2">
                        <ShieldOff className="size-4 text-danger" />
                        Anonymiser (RGPD)
                      </span>
                    }
                    sousTitre={
                      utilisateur.actif
                        ? "Possible une fois le départ organisé : on n'anonymise pas une personne en poste."
                        : "Irréversible. Ce que fait l'anonymisation :"
                    }
                  />
                  {utilisateur.actif ? null : (
                    <div className="space-y-4 border-t border-bordure p-5">
                      <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-texte-doux">
                        {CE_QUE_FAIT_L_ANONYMISATION.map((ligne) => (
                          <li key={ligne}>{ligne}</li>
                        ))}
                      </ul>
                      {refus ? null : (
                        <GesteDepart id={id} geste="anonymiser" nomAConfirmer={nom} />
                      )}
                    </div>
                  )}
                </Carte>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
