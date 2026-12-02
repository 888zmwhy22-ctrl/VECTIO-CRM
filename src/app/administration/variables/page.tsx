/**
 * =============================================================================
 *  Postes et variables (lot « Variable »)
 * =============================================================================
 *  Les postes, le barème de chacun avec ses dates d'effet, et le poste daté de
 *  chaque personne. Réservé à `GERER_VARIABLES` ; la barrière est dans les
 *  services, le « page introuvable » n'est qu'une politesse.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerBaremes } from "@/lib/services/baremes";
import { listerPersonnesVariable, listerPostes } from "@/lib/services/postes";
import { decrireBareme } from "@/lib/baremes";
import { cleJour } from "@/lib/periodes";
import { formaterDate } from "@/lib/utils";
import { SectionPostes } from "@/app/administration/variables/postes";
import { SectionPersonnes } from "@/app/administration/variables/personnes";

export const metadata: Metadata = { title: "Postes et variables" };
export const dynamic = "force-dynamic";

export default async function PagePostesEtVariables() {
  const contexte = await contexteLecture();
  const annee = new Date().getFullYear();
  const [baremes, personnes] = await Promise.all([
    listerBaremes(contexte),
    listerPersonnesVariable(contexte, annee),
  ]);
  if (!baremes.succes || !personnes.succes) notFound();
  const postes = await listerPostes({ archives: true });

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Postes et variables" }]}
        titre="Postes et variables"
        sousTitre="Tout est donnée : montants, pourcentages, paliers et seuils se saisissent ici, avec une date d'effet. Une nouvelle version ne change jamais le passé."
        actions={
          <BoutonLien href="/tableau-de-bord/variable/regles" taille="sm">
            Voir la page des règles
          </BoutonLien>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        <SectionPostes postes={postes} />

        <Carte>
          <EnTeteCarte
            titre="Barèmes"
            sousTitre="Une prime de D+ suit la version en vigueur le jour du D+ ; une composante trimestrielle, celle du premier jour du trimestre — une version créée en cours de trimestre vaut à partir du suivant."
          />
          <ul className="divide-y divide-bordure">
            {baremes.donnees
              .filter((poste) => !poste.archive)
              .map((poste) => (
                <li key={poste.id} className="space-y-2 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-medium text-texte">{poste.libelle}</span>
                    <BoutonLien href={`/administration/variables/bareme/${poste.id}`} taille="sm" className="ml-auto">
                      Nouvelle version
                    </BoutonLien>
                  </div>
                  {poste.versions.length === 0 ? (
                    <p className="text-xs text-texte-faible">Aucun barème saisi : ce poste ne rapporte rien tant qu&apos;il n&apos;en a pas.</p>
                  ) : (
                    <ul className="space-y-2">
                      {[...poste.versions].reverse().map((version) => (
                        <li key={version.id} className="rounded-lg border border-bordure px-3 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-texte">
                              À partir du {formaterDate(`${version.dateEffet}T12:00:00`)}
                            </span>
                            {version.enVigueur ? <Badge ton="succes">En vigueur</Badge> : null}
                            {version.aVenir ? <Badge ton="info">À venir</Badge> : null}
                            <BoutonLien
                              href={`/administration/variables/bareme/${poste.id}?version=${version.dateEffet}`}
                              taille="sm"
                              variante="fantome"
                              className="ml-auto"
                            >
                              Corriger
                            </BoutonLien>
                          </div>
                          <ul className="mt-1 space-y-0.5 text-xs text-texte-doux">
                            {decrireBareme(version).map((ligne) => (
                              <li key={ligne.type}>
                                <span className="text-texte">{ligne.libelle}</span> — {ligne.phrases.join(" · ")}
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
          </ul>
        </Carte>

        <div id="personnes-variable" className="scroll-mt-24">
          <SectionPersonnes
            personnes={personnes.donnees}
            postes={postes.filter((poste) => !poste.archive).map((poste) => ({ valeur: poste.id, libelle: poste.libelle }))}
            annee={annee}
            aujourdhui={cleJour(new Date())}
          />
        </div>
      </div>
    </>
  );
}
