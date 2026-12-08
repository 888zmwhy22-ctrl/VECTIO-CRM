/**
 * =============================================================================
 *  Synchronisations financières
 * =============================================================================
 *  L'écran par lequel une donnée financière ENTRE dans le CRM.
 *
 *  POURQUOI IL ARRIVE APRÈS LES AUTRES ÉCRANS DU LOT 7. Le service, les
 *  lecteurs d'export, la trace et les rapprochements existaient déjà ; il
 *  manquait la porte. `docs/VISION.md` et `.env.example` annonçaient tous deux
 *  « des exports déposés à la main dans Pilotage → Synchronisations », et
 *  cette page-là n'avait jamais été écrite : les 655 lignes des lecteurs
 *  n'étaient atteignables que depuis les tests, et seul le jeu de
 *  démonstration remplissait les miroirs. Un lot vert en tests, et
 *  inutilisable par un humain — exactement ce que l'avertissement
 *  d'`AGENTS.md` décrit.
 *
 *  DEUX PARTIES, ET LA PREMIÈRE EST POUR TOUT LE MONDE. « De quand datent les
 *  chiffres » ne dit pas ce que les données CONTIENNENT, seulement quand elles
 *  ont été lues : `lireEtatSynchro` n'exige donc aucun droit, volontairement.
 *  La cacher reviendrait à laisser quelqu'un lire un tableau de bord sans
 *  savoir qu'il a trois jours. Déposer, en revanche, réécrit les miroirs dont
 *  tous les écrans dépendent, et demande `SYNCHRO_FINANCE`.
 *
 *  LE BOUTON SE CACHE, IL NE PROTÈGE PAS (règle 15) : `peutSynchroniser` est
 *  décidé par le service, et le service revérifie à l'appel — une action de
 *  formulaire est une simple requête POST.
 * =============================================================================
 */

import { notFound } from "next/navigation";
import { voitLaFinance } from "@/lib/services/droits";
import type { Metadata } from "next";
import { CalendarClock, History, Lock, RefreshCw } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { moisClos, type Mois } from "@/lib/finance/valeurs";
import { fraicheurHeures, lireEtatSynchro } from "@/lib/services/finance-synchro";
import { OBJETS_FINANCIERS, type ObjetFinancier } from "@/lib/referentiels";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";
import { libellePermission } from "@/lib/permissions";
import { FormulaireDepot } from "./formulaire-depot";

export const metadata: Metadata = { title: "Synchronisations" };
export const dynamic = "force-dynamic";

function libelleObjet(objet: ObjetFinancier): string {
  return OBJETS_FINANCIERS.find((entree) => entree.valeur === objet)?.libelle ?? objet;
}

/**
 * Les deux bornes d'un mois, en chaînes.
 *
 * Le jour 0 du mois SUIVANT est le dernier du mois demandé : on n'a pas à
 * savoir lequel fait 28, 30 ou 31 jours, et rien n'est renvoyé sous forme
 * d'instant — une date au premier du mois se décale d'un jour, donc d'un mois,
 * dès qu'un fuseau s'en mêle (voir `valeurs.ts`).
 */
function bornesDuMois(mois: Mois): { du: string; au: string } {
  const [annee, numero] = mois.split("-").map(Number);
  const dernierJour = new Date(annee, numero, 0).getDate();

  return { du: `${mois}-01`, au: `${mois}-${String(dernierJour).padStart(2, "0")}` };
}

export default async function PageSynchronisations() {
  const contexte = await contexteLecture();
  // Lot 15 : la finance est réservée — une adresse tapée mène à « introuvable ».
  if (!voitLaFinance(contexte)) notFound();
  const etat = await lireEtatSynchro(contexte);

  // Le dernier mois clos, proposé par défaut : on ne réclame ni la paie ni la
  // facturation d'un mois qui n'est pas fini.
  const mois = moisClos(new Date());
  const bornes = bornesDuMois(mois);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Finance" }, { libelle: "Synchronisations" }]}
        titre="Synchronisations"
        sousTitre="Ce que Payfit et Qonto savent, lu par le CRM. Rien ne se synchronise tout seul : on le demande."
        actions={
          <Badge ton={etat.perimee ? "attention" : "succes"}>
            {etat.perimee ? "Chiffres à rafraîchir" : "Chiffres à jour"}
          </Badge>
        }
      />

      <div className="space-y-6">
        <Carte>
          <EnTeteCarte
            titre="De quand datent les chiffres"
            sousTitre={`Au-delà de ${fraicheurHeures()} heures, les écrans financiers annoncent des chiffres périmés plutôt que de les laisser passer pour frais.`}
          />

          <Tableau>
            <EnTeteTableau>
              <LigneTableau>
                <Th>Donnée</Th>
                <Th>Dernière lecture réussie</Th>
                <Th>Âge</Th>
                <Th>État</Th>
              </LigneTableau>
            </EnTeteTableau>
            <CorpsTableau>
              {etat.objets.map((ligne) => (
                <LigneTableau key={ligne.objet}>
                  <Td className="font-medium">{libelleObjet(ligne.objet)}</Td>
                  <Td className="text-texte-doux">
                    {ligne.derniereLe ? formaterDateHeure(ligne.derniereLe) : "Jamais lue"}
                  </Td>
                  <Td className="text-texte-doux">
                    {ligne.ageHeures === null
                      ? "—"
                      : `${ligne.ageHeures} h`}
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge ton={ligne.perimee ? "attention" : "succes"} petit>
                        {ligne.derniereLe === null
                          ? "Aucune donnée"
                          : ligne.perimee
                            ? "Périmée"
                            : "À jour"}
                      </Badge>
                      {/* Seul un échec PLUS RÉCENT que la dernière réussite
                          est montré : un échec déjà rattrapé n'intéresse
                          personne, et le signaler ferait douter d'un chiffre
                          qui est bon. */}
                      {ligne.dernierEchecLe ? (
                        <Badge ton="danger" petit title={ligne.dernierEchecMessage ?? undefined}>
                          Échec le {formaterDateHeure(ligne.dernierEchecLe)}
                        </Badge>
                      ) : null}
                    </div>
                  </Td>
                </LigneTableau>
              ))}
            </CorpsTableau>
          </Tableau>
        </Carte>

        {etat.peutSynchroniser ? (
          <FormulaireDepot
            moisParDefaut={mois}
            duParDefaut={bornes.du}
            auParDefaut={bornes.au}
          />
        ) : (
          <Carte>
            <EtatVide
              icone={<Lock className="size-5" />}
              titre="Déposer un export est réservé"
              description={`Il faut la permission « ${libellePermission("FINANCE_SYNCHRONISER")} ». Une lecture réécrit les chiffres de tous les tableaux de bord : savoir quand ils datent est ouvert à tous, les rafraîchir ne l'est pas.`}
              rienAFaire
            />
          </Carte>
        )}

        <Carte>
          <EnTeteCarte titre="Ce que cet écran fait, et ce qu'il ne fait pas" />
          <ul className="space-y-3 p-6 text-sm text-texte-doux">
            <Point icone={<RefreshCw className="size-4" />}>
              <strong className="font-medium text-texte">On ne fait que lire.</strong> Aucun
              connecteur n&apos;écrit chez Payfit, Qonto ou Pennylane. Une correction se fait
              dans l&apos;outil source : deux vérités sur un même montant, et c&apos;est la
              comptabilité qui tranche contre nous.
            </Point>
            <Point icone={<History className="size-4" />}>
              <strong className="font-medium text-texte">Rien n&apos;est écrasé.</strong> Une
              ligne retirée chez le fournisseur est marquée absente et sort des totaux, jamais
              effacée — sinon un chiffre d&apos;affaires passé changerait sans que rien ne
              l&apos;explique. Les rapprochements déjà confirmés, eux, s&apos;appliquent tout
              seuls aux lignes qui arrivent.
            </Point>
            <Point icone={<CalendarClock className="size-4" />}>
              <strong className="font-medium text-texte">Rien ne se déclenche tout seul.</strong>{" "}
              Aucune tâche planifiée, aucun minuteur : une synchronisation part d&apos;un geste
              humain, et chaque tentative laisse une trace, réussie ou non.
            </Point>
          </ul>
        </Carte>
      </div>
    </>
  );
}

function Point({ icone, children }: { icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0 text-texte-faible">{icone}</span>
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}
