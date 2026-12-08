/**
 * =============================================================================
 *  Traces d'accès (17/11/2026)
 * =============================================================================
 *  Qui a fait SORTIR ou a REGARDÉ des données sensibles : exports, lectures
 *  par l'API, documents sensibles téléchargés, variables et salaires
 *  consultés, mode « voir comme ». La question à laquelle l'écran répond est
 *  celle qu'on posera le jour d'une fuite : « qui a eu ceci entre les mains,
 *  et quand ? ».
 *
 *  Les filtres voyagent dans l'adresse, comme partout : un lien se partage,
 *  et l'export CSV reprend exactement ce qu'on voit — il est lui-même tracé.
 *  Le droit est vérifié dans le service (`CONSULTER_TRACES_ACCES`).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, Fingerprint } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton, BoutonLien, Carte, Champ, EnTeteCarte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { libelle, ORIGINES_ECRITURE, TYPES_TRACE_ACCES } from "@/lib/referentiels";
import { listerTracesAcces, TRACES_A_L_ECRAN } from "@/lib/services/traces-acces";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";

export const metadata: Metadata = { title: "Traces d'accès" };
export const dynamic = "force-dynamic";

type Parametres = { personneId?: string | string[]; type?: string | string[]; du?: string | string[]; au?: string | string[] };

const premier = (valeur: string | string[] | undefined) => (Array.isArray(valeur) ? valeur[0] : valeur) ?? "";

export default async function PageTracesAcces({ searchParams }: { searchParams: Promise<Parametres> }) {
  const brut = await searchParams;
  const demande = {
    personneId: premier(brut.personneId),
    type: premier(brut.type),
    du: premier(brut.du),
    au: premier(brut.au),
  };
  const resultat = await listerTracesAcces(demande, await contexteLecture());
  if (!resultat.succes) {
    // Un filtre mal formé (une date tapée à la main) n'est pas un refus de
    // droit : on repart sans filtre plutôt que d'afficher « introuvable ».
    if (resultat.code === "VALIDATION") {
      const sansFiltre = await listerTracesAcces({}, await contexteLecture());
      if (!sansFiltre.succes) notFound();
      return <Contenu donnees={sansFiltre.donnees} demande={{ personneId: "", type: "", du: "", au: "" }} />;
    }
    notFound();
  }
  return <Contenu donnees={resultat.donnees} demande={demande} />;
}

function Contenu({
  donnees,
  demande,
}: {
  donnees: Extract<Awaited<ReturnType<typeof listerTracesAcces>>, { succes: true }>["donnees"];
  demande: { personneId: string; type: string; du: string; au: string };
}) {
  const requete = new URLSearchParams(Object.entries(demande).filter(([, valeur]) => valeur !== "")).toString();

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Traces d'accès" }]}
        titre="Traces d'accès"
        sousTitre="Qui a exporté, lu par l'API, téléchargé, consulté ou regardé le CRM avec les yeux d'un autre — et quand."
      />

      <div className="space-y-6 p-8">
        <Carte>
          <form method="get" className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-5 xl:items-end">
            <div className="flex flex-col gap-1.5 text-sm text-texte-doux">
              <span>Personne</span>
              <ListeChoix
                name="personneId"
                aria-label="Personne"
                options={donnees.personnes}
                valeurInitiale={demande.personneId}
                libelleVide="Tout le monde"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm text-texte-doux">
              <span>Type</span>
              <ListeChoix
                name="type"
                aria-label="Type de trace"
                options={TYPES_TRACE_ACCES.map(({ valeur, libelle: nom }) => ({ valeur, libelle: nom }))}
                valeurInitiale={demande.type}
                libelleVide="Tous les types"
              />
            </div>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Du
              <Champ type="date" name="du" defaultValue={demande.du} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-texte-doux">
              Au
              <Champ type="date" name="au" defaultValue={demande.au} />
            </label>
            <div className="flex gap-2">
              <Bouton type="submit" variante="principal">
                Filtrer
              </Bouton>
              <BoutonLien href={`/administration/traces/export${requete ? `?${requete}` : ""}`} prefetch={false}>
                <Download className="size-4" aria-hidden />
                CSV
              </BoutonLien>
            </div>
          </form>
        </Carte>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Traces"
            sousTitre={
              donnees.tronque
                ? `Les ${TRACES_A_L_ECRAN} plus récentes : resserrez les filtres, ou exportez pour tout avoir.`
                : "Des plus récentes aux plus anciennes."
            }
          />
          {donnees.traces.length === 0 ? (
            <EtatVide
              icone={<Fingerprint className="size-5" />}
              titre="Aucune trace"
              description="Rien ne correspond à ces filtres."
              action={<ActionEtatVide href="/administration/traces">Effacer les filtres</ActionEtatVide>}
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Quand</Th>
                  <Th>Qui</Th>
                  <Th>Type</Th>
                  <Th>Quoi</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {donnees.traces.map((trace) => (
                  <LigneTableau key={trace.evenementId}>
                    <Td>
                      <span className="text-texte-doux tabular-nums">{formaterDateHeure(trace.le)}</span>
                    </Td>
                    <Td>
                      <span className="text-texte">{trace.personne ?? "—"}</span>
                      <p className="text-xs text-texte-faible">{libelle(ORIGINES_ECRITURE, trace.origine)}</p>
                    </Td>
                    <Td>
                      <Badge ton="neutre" petit>
                        {trace.typeLibelle}
                      </Badge>
                    </Td>
                    <Td className="max-w-[32rem]">
                      <p className="text-texte">{trace.quoi}</p>
                      {trace.detail ? (
                        <p className="mt-0.5 text-xs break-words text-texte-faible">{trace.detail}</p>
                      ) : null}
                    </Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
