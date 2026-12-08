/**
 * =============================================================================
 *  Journal des erreurs du serveur (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Quand une page tombe, la personne voit un identifiant (`src/app/error.tsx`)
 *  et le transmet. Cet écran le retrouve : quand, sur quelle page, pour qui,
 *  quel genre d'erreur, et où dans le code. Il ne montre aucune donnée de
 *  fiche — `onRequestError` ne les a pas gardées (`src/lib/erreurs-serveur.ts`).
 *
 *  Le droit est vérifié dans le service (`CONSULTER_ERREURS`, règle 15).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Bug } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Bouton, Carte, Champ, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { listerErreursServeur } from "@/lib/services/erreurs-serveur";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";

export const metadata: Metadata = { title: "Erreurs du serveur" };
export const dynamic = "force-dynamic";

export default async function PageErreursServeur({
  searchParams,
}: {
  searchParams: Promise<{ identifiant?: string | string[] }>;
}) {
  const brut = (await searchParams).identifiant;
  const identifiant = (Array.isArray(brut) ? brut[0] : brut) ?? "";
  const resultat = await listerErreursServeur({ identifiant }, await contexteLecture());
  if (!resultat.succes) notFound();
  const erreurs = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Erreurs du serveur" }]}
        titre="Erreurs du serveur"
        sousTitre="Les pannes du CRM, sous l'identifiant que l'écran d'erreur a montré à la personne."
      />

      <div className="space-y-6 p-8">
        <Carte>
          <form method="get" className="flex flex-wrap items-end gap-3 p-5">
            <label className="flex min-w-64 flex-col gap-1.5 text-sm text-texte-doux">
              Identifiant transmis
              <Champ name="identifiant" defaultValue={identifiant} placeholder="Par exemple 2847193650" />
            </label>
            <Bouton type="submit" variante="principal">
              Retrouver
            </Bouton>
          </form>
        </Carte>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre={identifiant ? `Identifiant « ${identifiant} »` : "Dernières erreurs"}
            sousTitre="Des plus récentes aux plus anciennes — les deux cents dernières au plus."
          />
          {erreurs.length === 0 ? (
            <EtatVide
              icone={<Bug className="size-5" />}
              titre={identifiant ? "Aucune erreur sous cet identifiant" : "Aucune erreur enregistrée"}
              description={
                identifiant
                  ? "Vérifiez l'identifiant transmis : il s'affiche sous « Une erreur est survenue »."
                  : "Le serveur n'a rencontré aucune erreur qu'il n'ait su traiter."
              }
              rienAFaire
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Quand</Th>
                  <Th>Identifiant</Th>
                  <Th>Page</Th>
                  <Th>Pour</Th>
                  <Th>Erreur</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {erreurs.map((erreur) => (
                  <LigneTableau key={erreur.id}>
                    <Td>
                      <span className="text-texte-doux tabular-nums">{formaterDateHeure(erreur.survenueLe)}</span>
                    </Td>
                    <Td>
                      <code className="text-xs text-texte select-all">{erreur.identifiant}</code>
                    </Td>
                    <Td className="max-w-[18rem]">
                      <p className="truncate text-texte" title={erreur.chemin}>
                        {erreur.methode} {erreur.chemin}
                      </p>
                      <p className="truncate text-xs text-texte-faible">
                        {erreur.route} · {erreur.typeRoute}
                        {erreur.version ? ` · version ${erreur.version}` : ""}
                      </p>
                    </Td>
                    <Td>
                      <span className="text-texte-doux">{erreur.personne ?? "—"}</span>
                    </Td>
                    <Td className="max-w-[28rem]">
                      <div className="flex items-center gap-2">
                        <Badge ton="danger" petit>
                          {erreur.typeErreur}
                        </Badge>
                        {erreur.code ? <span className="text-xs text-texte-faible">{erreur.code}</span> : null}
                      </div>
                      <p className="mt-1 text-xs break-words text-texte-doux">{erreur.message}</p>
                      {erreur.pile ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-texte-faible">Où dans le code</summary>
                          <pre className="mt-1 overflow-x-auto text-xs whitespace-pre-wrap text-texte-faible">
                            {erreur.pile}
                          </pre>
                        </details>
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
