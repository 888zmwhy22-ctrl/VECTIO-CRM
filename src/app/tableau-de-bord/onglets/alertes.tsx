/**
 * =============================================================================
 *  Tableau de bord › Alertes (lot D, décisions de Louis du 08/12/2026)
 * =============================================================================
 *  Ce qui demande un geste dans le périmètre de qui regarde — documents
 *  manquants, missions, bilans et entretiens, contrats clients, titres de
 *  séjour, commerce, qualité —, chacun avec SON bouton vers l'action. Tout
 *  vient de `lireAlertesDuTableau`, qui relit les services qui font foi.
 *  Pour qui les lit, les indicateurs qualité ISO 9001 suivent, en section.
 * =============================================================================
 */

import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { BellRing } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { IndicateursQualite } from "@/app/tableau-de-bord/onglets/qualite";
import { FAMILLES_ALERTES, lireAlertesDuTableau } from "@/lib/services/alertes-tableau";
import { contexteLecture } from "@/lib/utilisateur-courant";

const ADRESSE = "/tableau-de-bord?onglet=alertes";

export async function OngletAlertes({
  parametres,
  onglets,
}: {
  parametres: { echelle?: string; periode?: string };
  onglets: ReactNode;
}) {
  const contexte = await contexteLecture();
  const resultat = await lireAlertesDuTableau(contexte);
  if (!resultat.succes) notFound();
  const { alertes, indicateursQualite } = resultat.donnees;
  const enRetard = alertes.filter((alerte) => alerte.enRetard).length;

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Tableau de bord"
        sousTitre={
          alertes.length === 0
            ? "Aucune alerte dans votre périmètre."
            : `${alertes.length} alerte${alertes.length > 1 ? "s" : ""} dans votre périmètre, dont ${enRetard} en retard.`
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        {alertes.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<BellRing aria-hidden className="size-5" />}
              titre="Rien ne vous attend"
              description="Ni pièce manquante, ni mission à reprendre, ni entretien en retard : bonne nouvelle."
              rienAFaire
            />
          </Carte>
        ) : (
          FAMILLES_ALERTES.map((famille) => {
            const lignes = alertes.filter((alerte) => alerte.famille === famille.valeur);
            if (lignes.length === 0) return null;
            // Le retard d'abord : c'est lui qui coûte.
            const rangees = [...lignes].sort((a, b) => Number(b.enRetard) - Number(a.enRetard));
            return (
              <Carte key={famille.valeur} data-famille-alertes={famille.valeur}>
                <EnTeteCarte titre={`${famille.libelle} · ${lignes.length}`} />
                <ul className="divide-y divide-bordure">
                  {rangees.map((alerte) => (
                    <li key={alerte.cle} className="flex flex-wrap items-center gap-3 px-5 py-3" data-alerte={alerte.cle}>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-texte">
                          {alerte.titre}
                          {alerte.enRetard ? (
                            <Badge ton="danger" petit>
                              En retard
                            </Badge>
                          ) : null}
                        </p>
                        <p className="text-xs text-texte-doux">{alerte.detail}</p>
                      </div>
                      <BoutonLien href={alerte.href} taille="sm" variante="secondaire">
                        {alerte.action}
                      </BoutonLien>
                    </li>
                  ))}
                </ul>
              </Carte>
            );
          })
        )}

        {indicateursQualite ? <IndicateursQualite parametres={parametres} adresse={ADRESSE} contexte={contexte} /> : null}
      </div>
    </>
  );
}
