/**
 * =============================================================================
 *  Sourcing éclair (lot 10e, maquette Sourcing.dc.html)
 * =============================================================================
 *  Pas d'entrée de menu (règle 34) : l'écran s'ouvre depuis le tableau de
 *  bord du recrutement, la liste des candidats, le pipeline et la bulle
 *  d'actions.
 *
 *  À gauche, le champ unique et ce qu'il trouve ; à droite, « Mon sourcing »
 *  de la semaine (les mêmes bornes que la grille d'activité) et les
 *  candidats sourcés récemment par l'équipe.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { SourcingEclair } from "@/app/candidats/sourcing/sourcing-eclair";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireStatsSourcing } from "@/lib/services/indicateurs";
import { listerSourcesRecemment } from "@/lib/services/sourcing";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { ETAPES_RECRUTEMENT, STATUTS_CANDIDAT, TYPES_CONTRAT, lireReferentiel, libelle } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import { cleJour } from "@/lib/periodes";

export const metadata: Metadata = { title: "Sourcing éclair" };
export const dynamic = "force-dynamic";

export default async function PageSourcing() {
  const contexte = await contexteLecture();
  if (!contexte.utilisateurId) {
    return (
      <>
        <EnTetePage titre="Sourcing éclair" />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Personne n'est connecté" description="Le sourcing s'ouvre dès que vous êtes identifié." action={<ActionEtatVide href="/connexion">Se connecter</ActionEtatVide>} />
        </div>
      </>
    );
  }

  const [stats, recents, intervieweurs, moi] = await Promise.all([
    lireStatsSourcing(contexte),
    listerSourcesRecemment(contexte),
    listerOptionsUtilisateurs(),
    utilisateurCourant(),
  ]);

  return (
    <>
      <EnTetePage
        titre="Sourcing éclair"
        sousTitre="Un nom, un numéro, un email ou un CV : le CRM te dit tout de suite si on le connaît déjà."
        filAriane={[{ libelle: "Candidats", href: "/candidats" }, { libelle: "Sourcing éclair" }]}
      />

      <div className="flex flex-wrap items-start gap-6 p-4 sm:p-8">
        <div className="w-full min-w-0 lg:w-auto lg:flex-[999_1_560px]">
          <SourcingEclair
            intervieweurs={intervieweurs}
            moi={moi ? { id: moi.id, nom: nomComplet(moi.prenom, moi.nom) } : null}
          />
        </div>

        <aside aria-label="Mon sourcing" className="flex w-full min-w-0 flex-col gap-4 lg:max-w-sm lg:flex-[1_1_300px]">
          <Carte className="grid grid-cols-3 gap-3 p-4">
            <Chiffre valeur={stats.echanges} libelle="échanges cette semaine" />
            <Chiffre valeur={stats.entretiens} libelle="entretiens" ton="text-succes" />
            <Chiffre valeur={stats.rtIssusDuSourcing} libelle="RT issus du sourcing" ton="text-attention" />
            {/* `data-debut-semaine` : `npm run test:ecrans` vérifie que la
                semaine commence un lundi, comme la grille d'activité. */}
            <span className="col-span-3 text-xs text-texte-doux" data-debut-semaine={cleJour(stats.debut)}>
              Semaine du {formaterDate(stats.debut)} au {formaterDate(stats.fin)}
            </span>
          </Carte>

          <Carte className="p-0">
            <div className="flex items-center border-b border-bordure px-4 py-3">
              <h2 className="text-sm font-semibold text-texte">Sourcés récemment</h2>
              <Link href="/candidats" className="ml-auto text-sm font-semibold text-marque-texte hover:text-marque-texte-fort">
                Tout le vivier
              </Link>
            </div>
            {recents.length === 0 ? (
              <p className="px-4 py-3 text-sm text-texte-doux">Personne de sourcé pour l&apos;instant.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {recents.map((candidat) => {
                  const etape = lireReferentiel(ETAPES_RECRUTEMENT, candidat.etape);
                  const enProcess = candidat.statut === "EN_PROCESS";
                  const par =
                    candidat.proprietaireId === contexte.utilisateurId
                      ? "par toi"
                      : candidat.proprietaire
                        ? `par ${candidat.proprietaire.prenom}`
                        : null;
                  return (
                    <li key={candidat.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="flex min-w-0 flex-1 flex-col">
                        <Link href={`/candidats/${candidat.id}`} className="truncate text-sm font-bold text-texte hover:text-marque-texte">
                          {candidat.prenom} {candidat.nom}
                        </Link>
                        <span className="truncate text-xs text-texte-doux">
                          {[
                            candidat.titre,
                            candidat.typeContrat ? libelle(TYPES_CONTRAT, candidat.typeContrat) : null,
                            par ? `${par}, ${formaterDate(candidat.creeLe)}` : formaterDate(candidat.creeLe),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <Badge ton={enProcess ? (etape?.ton ?? "neutre") : "neutre"} petit>
                        {enProcess ? (etape?.libelle ?? candidat.etape) : libelle(STATUTS_CANDIDAT, candidat.statut)}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>
        </aside>
      </div>
    </>
  );
}

function Chiffre({ valeur, libelle: texte, ton = "text-texte" }: { valeur: number; libelle: string; ton?: string }) {
  return (
    <div className="flex flex-col">
      <span className={`text-chiffre font-extrabold ${ton}`}>{valeur}</span>
      <span className="text-xs text-texte-doux">{texte}</span>
    </div>
  );
}
