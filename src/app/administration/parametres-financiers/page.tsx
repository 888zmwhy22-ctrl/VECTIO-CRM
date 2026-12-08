/**
 * =============================================================================
 *  Paramètres financiers (corrections terrain V1, point 4)
 * =============================================================================
 *  Ce qui transforme un salaire en coût journalier. Réservé aux Founders
 *  (`GERER_PARAMETRES_FINANCIERS`) : la barrière est dans le service, le
 *  « page introuvable » n'est qu'une politesse pour le navigateur.
 *
 *  L'EXEMPLE CHIFFRÉ n'est pas décoratif : il passe par le calcul même que
 *  liront la fiche mission et la moulinette (`coutJournalierSalarie`), et c'est
 *  la façon la plus simple de vérifier un réglage avant de le mettre en vigueur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, LigneInfo } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { Badge } from "@/components/ui/badge";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerParametresFinanciers } from "@/lib/services/parametres-financiers";
import { coutJournalierSalarie, fraisParJour } from "@/lib/cout-employeur";
import { euros, pourcent } from "@/lib/baremes";
import { formaterDate, nomComplet } from "@/lib/utils";
import { libelle, PERIODICITES_FRAIS } from "@/lib/referentiels";
import type { FraisPeriodique } from "@/lib/cout-employeur";
import { FormulaireParametres, type ValeursParametres } from "@/app/administration/parametres-financiers/formulaire-parametres";

export const metadata: Metadata = { title: "Paramètres financiers" };
export const dynamic = "force-dynamic";

/** Le brut annuel de l'exemple : un repère, pas une donnée. */
const BRUT_EXEMPLE_CENTIMES = 4_500_000;

/** Centièmes → texte de saisie : 4500 → « 45 », 1250 → « 12,5 ». */
const versTaux = (centiemes: number) => String(centiemes / 100).replace(".", ",");
const versEuros = (centimes: number) => (centimes === 0 ? "" : String(centimes / 100).replace(".", ","));
/** « Logiciel : 27,00 € par mois ». */
const decrire = (frais: FraisPeriodique) => `${euros(frais.centimes)} ${libelle(PERIODICITES_FRAIS, frais.periodicite)}`;

export default async function PageParametresFinanciers() {
  const resultat = await listerParametresFinanciers(await contexteLecture());
  if (!resultat.succes) notFound();
  const { aujourdhui, enVigueur, versions } = resultat.donnees;

  const initiales: ValeursParametres = enVigueur
    ? {
        tauxCharges: versTaux(enVigueur.tauxChargesCentiemes),
        tauxStructure: versTaux(enVigueur.tauxStructureCentiemes),
        joursFacturablesParAn: String(enVigueur.joursFacturablesParAn),
        ticketsRestaurant: versEuros(enVigueur.ticketsRestaurantCentimesParJour),
        transport: versEuros(enVigueur.transportCentimesParJour),
        mutuelle: versEuros(enVigueur.mutuelleCentimesParJour),
        transportMois: versEuros(enVigueur.transportCentimesParMois),
        moisDeSalaire: versTaux(enVigueur.moisDeSalaireCentiemes),
        heuresParJour: versTaux(enVigueur.heuresParJourCentiemes),
        objectifMargeSalarie: versTaux(enVigueur.objectifMargeSalarieCentiemes),
        objectifMargeFreelance: versTaux(enVigueur.objectifMargeFreelanceCentiemes),
        frais: enVigueur.fraisAjoutes.map((f) => ({ libelle: f.libelle, montant: String(f.centimes / 100).replace(".", ","), periodicite: f.periodicite })),
      }
    : {
        tauxCharges: "",
        tauxStructure: "",
        joursFacturablesParAn: "",
        ticketsRestaurant: "",
        transport: "",
        mutuelle: "",
        transportMois: "",
        moisDeSalaire: "12",
        heuresParJour: "7",
        objectifMargeSalarie: "40",
        objectifMargeFreelance: "25",
        frais: [],
      };

  const exemple = enVigueur ? coutJournalierSalarie(BRUT_EXEMPLE_CENTIMES, enVigueur) : null;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Paramètres financiers" }]}
        titre="Paramètres financiers"
        sousTitre="Ce qui transforme un salaire en coût journalier : charges, structure, jours et frais. Une nouvelle version prend effet à sa date et ne change jamais le passé."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <div className="grid gap-6 xl:grid-cols-2">
          <Carte>
            <EnTeteCarte
              titre="En vigueur aujourd'hui"
              sousTitre={enVigueur ? `Depuis le ${formaterDate(enVigueur.dateEffet)}` : "Aucune version : le coût des consultants salariés ne se calcule pas encore."}
            />
            {enVigueur ? (
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Charges patronales">{pourcent(enVigueur.tauxChargesCentiemes)} du brut</LigneInfo>
                <LigneInfo libelle="Frais de structure">{pourcent(enVigueur.tauxStructureCentiemes)} du coût chargé</LigneInfo>
                <LigneInfo libelle="Jours facturables">{enVigueur.joursFacturablesParAn} par an</LigneInfo>
                <LigneInfo libelle="Frais par jour travaillé">{euros(fraisParJour(enVigueur))}</LigneInfo>
                <LigneInfo libelle="Transport par mois">{euros(enVigueur.transportCentimesParMois)}</LigneInfo>
                {enVigueur.fraisAjoutes.map((frais) => (
                  <LigneInfo key={frais.libelle} libelle={frais.libelle}>
                    {decrire(frais)}
                  </LigneInfo>
                ))}
                <LigneInfo libelle="Mois de salaire par an">{versTaux(enVigueur.moisDeSalaireCentiemes)}</LigneInfo>
                <LigneInfo libelle="Objectifs de marge (moulinette)">
                  {pourcent(enVigueur.objectifMargeSalarieCentiemes)} salarié · {pourcent(enVigueur.objectifMargeFreelanceCentiemes)} freelance
                </LigneInfo>
              </div>
            ) : null}
          </Carte>

          <Carte>
            <EnTeteCarte titre="Exemple" sousTitre={`Un salarié à ${euros(BRUT_EXEMPLE_CENTIMES)} brut par an, avec la version en vigueur.`} />
            {exemple?.connu && exemple.origine === "SALAIRE" ? (
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Coût chargé (an)">{euros(exemple.detail.coutChargeCentimes)}</LigneInfo>
                <LigneInfo libelle="Coût complet (an)">{euros(exemple.detail.coutCompletCentimes)}</LigneInfo>
                <LigneInfo libelle="Coût journalier">
                  <span className="font-semibold">{euros(exemple.centimes)}</span>
                </LigneInfo>
              </div>
            ) : (
              <p className="px-5 py-4 text-sm text-texte-doux">Saisissez une première version pour voir le calcul.</p>
            )}
          </Carte>
        </div>

        <Carte>
          <EnTeteCarte titre="Nouvelle version" sousTitre="Pré-remplie avec la version en vigueur. À la même date d'effet qu'une version à venir, elle la corrige." />
          <FormulaireParametres aujourdhui={aujourdhui} initiales={initiales} />
        </Carte>

        <Carte className="overflow-hidden">
          <EnTeteCarte titre="Historique des versions" sousTitre="Chaque version est journalisée, champ par champ." />
          {versions.length === 0 ? (
            <p className="px-5 py-4 text-sm text-texte-doux">Aucune version pour l&apos;instant.</p>
          ) : (
            <Tableau enCartes>
              <EnTeteTableau>
                <LigneTableau>
                  <Th>Date d&apos;effet</Th>
                  <Th>Charges</Th>
                  <Th>Structure</Th>
                  <Th>Jours facturables</Th>
                  <Th>Frais / jour</Th>
                  <Th>Frais ajoutés</Th>
                  <Th>Saisie par</Th>
                </LigneTableau>
              </EnTeteTableau>
              <CorpsTableau>
                {versions.map((version) => (
                  <LigneTableau key={version.id}>
                    <Td libelle="Date d'effet">
                      {formaterDate(version.dateEffet)}{" "}
                      {version.id === enVigueur?.id ? (
                        <Badge ton="succes" petit>
                          En vigueur
                        </Badge>
                      ) : version.dateEffet > aujourdhui ? (
                        <Badge ton="info" petit>
                          À venir
                        </Badge>
                      ) : null}
                    </Td>
                    <Td libelle="Charges">{pourcent(version.tauxChargesCentiemes)}</Td>
                    <Td libelle="Structure">{pourcent(version.tauxStructureCentiemes)}</Td>
                    <Td libelle="Jours facturables">{version.joursFacturablesParAn}</Td>
                    <Td libelle="Frais / jour">{euros(fraisParJour(version))}</Td>
                    <Td libelle="Frais ajoutés" className="text-texte-doux">
                      {version.fraisAjoutes.length === 0 ? "—" : version.fraisAjoutes.map((f) => `${f.libelle} ${decrire(f)}`).join(" · ")}
                    </Td>
                    <Td libelle="Saisie par" className="text-texte-doux">
                      {version.modifiePar ? nomComplet(version.modifiePar.prenom, version.modifiePar.nom) : "—"}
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
