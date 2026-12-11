/**
 * =============================================================================
 *  Nouveau candidat — le sourcing éclair (lot 10e, maquette Sourcing.dc.html)
 * =============================================================================
 *  Pas d'entrée de menu (règle 34). DEPUIS LE 09/12/2026, C'EST LA SEULE
 *  PORTE DE CRÉATION D'UN CANDIDAT (décision de Louis) : « + Nouveau
 *  candidat » de la page Candidats, première action de la bulle sur toutes
 *  les pages, fiche besoin, tableau de bord. L'ancienne adresse
 *  `/candidats/nouveau` redirige ici (`REDIRECTIONS`, `plan-du-site.ts`).
 *
 *  `?besoin=<id>` : le besoin d'où l'on vient, RELU dans le périmètre
 *  (`lireBesoin`) ; un besoin qu'on ne voit pas ou clos est ignoré en
 *  silence — l'adresse se tape, elle ne prête rien.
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
import { listerOptionsConsultants, listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireSourcesCandidat, optionsDeSources } from "@/lib/services/sources-candidat";
import { societesPorteusesDe } from "@/lib/services/societes";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireStatsSourcing } from "@/lib/services/indicateurs";
import { listerSourcesRecemment } from "@/lib/services/sourcing";
import { lireBesoin } from "@/lib/services/besoins";
import { STATUTS_BESOIN_ACTIFS } from "@/lib/referentiels";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { ETAPES_RECRUTEMENT, STATUTS_CANDIDAT, TYPES_CONTRAT, lireReferentiel, libelle } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import { cleJour } from "@/lib/periodes";

export const metadata: Metadata = { title: "Nouveau candidat" };
export const dynamic = "force-dynamic";

export default async function PageSourcing({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  if (!contexte.utilisateurId) {
    return (
      <>
        <EnTetePage titre="Nouveau candidat" />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Personne n'est connecté" description="Le sourcing s'ouvre dès que vous êtes identifié." action={<ActionEtatVide href="/connexion">Se connecter</ActionEtatVide>} />
        </div>
      </>
    );
  }

  const besoinId = typeof parametres.besoin === "string" ? parametres.besoin : null;
  const [stats, recents, intervieweurs, moi, besoin, sources, consultants] = await Promise.all([
    lireStatsSourcing(contexte),
    listerSourcesRecemment(contexte),
    listerOptionsUtilisateurs(),
    utilisateurCourant(),
    besoinId ? besoinDOrigine(besoinId, contexte) : null,
    // 09/12/2026 : les sources actives, en puces ; les consultants qui
    // peuvent avoir coopté.
    lireSourcesCandidat(),
    perimetreDe(contexte).then((perimetre) => listerOptionsConsultants(perimetre)),
  ]);
  // 11/12/2026 : où ranger le candidat — ses sociétés, jamais le Groupe.
  const societes = await societesPorteusesDe(contexte);
  const societeParDefaut =
    societes.find((societe) => societe.code === contexte.entite)?.code ?? (societes.length === 1 ? societes[0].code : "");

  return (
    <>
      <EnTetePage
        titre="Nouveau candidat"
        sousTitre="Sourcing éclair : un CV, un lien LinkedIn, un nom, un numéro ou un email — le CRM dit d'abord s'il existe déjà, puis on crée la fiche."
        filAriane={
          besoin
            ? [{ libelle: "Besoins", href: "/besoins" }, { libelle: besoin.titre, href: `/besoins/${besoin.id}` }, { libelle: "Nouveau candidat" }]
            : [{ libelle: "Candidats", href: "/candidats" }, { libelle: "Nouveau candidat" }]
        }
      />

      <div className="flex flex-wrap items-start gap-6 p-4 sm:p-8">
        <div className="w-full min-w-0 lg:w-auto lg:flex-[999_1_560px]">
          {besoin ? (
            <p data-besoin-origine={besoin.id} className="mb-4 rounded-xl border border-marque/40 bg-marque-doux px-4 py-3 text-sm text-texte">
              Pour le besoin <span className="font-semibold">{besoin.titre}</span> : le candidat créé ou retrouvé vous sera
              proposé au positionnement.
            </p>
          ) : null}
          <SourcingEclair
            besoin={besoin}
            intervieweurs={intervieweurs}
            moi={moi ? { id: moi.id, nom: nomComplet(moi.prenom, moi.nom) } : null}
            sources={optionsDeSources(sources)}
            consultants={consultants}
            societes={societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom }))}
            societeParDefaut={societeParDefaut}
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

/**
 * Le besoin d'origine, s'il se lit dans le périmètre (`lireBesoin`, règle 17)
 * et s'il est encore ouvert : sinon rien — on crée le candidat sans proposer
 * de positionnement, plutôt que de proposer un geste que le service refuserait.
 */
async function besoinDOrigine(id: string, contexte: Awaited<ReturnType<typeof contexteLecture>>) {
  const lu = await lireBesoin(id, contexte);
  if (!lu.succes || lu.donnees.archiveLe || !STATUTS_BESOIN_ACTIFS.includes(lu.donnees.statut)) return null;
  return { id: lu.donnees.id, titre: lu.donnees.titre };
}
