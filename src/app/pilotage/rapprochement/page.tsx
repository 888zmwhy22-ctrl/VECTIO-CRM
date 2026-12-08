/**
 * =============================================================================
 *  À rapprocher
 * =============================================================================
 *  L'écran qui transforme des lignes anonymes — « contrat c-001 », « client
 *  Qonto 4f3a » — en chiffres rattachés à un consultant, un compte, une
 *  mission.
 *
 *  POURQUOI CET ÉCRAN EXISTE, et pourquoi il est le quatrième du lot et non le
 *  dernier : tant qu'une ligne n'est pas rapprochée, elle compte en « Non
 *  affecté ». Elle n'est pas perdue, mais elle n'est pas exploitable non plus
 *  — on ne peut pas dire de quel client vient ce chiffre d'affaires. Un
 *  tableau de bord bâti avant cet écran afficherait un gros « Non affecté » et
 *  n'aurait servi à personne.
 *
 *  TROIS SECTIONS, DANS L'ORDRE OÙ IL FAUT LES TRAITER. Les clients avant les
 *  missions : sans compte rapproché, aucune mission n'est candidate — le
 *  moteur de proposition le dit explicitement, et l'écran suit.
 *
 *  LA LECTURE PASSE PAR LE SERVICE, jamais par `db.factureClient` : au lot 6,
 *  l'API et le serveur MCP n'ont pas d'écran, et un droit vérifié dans une
 *  page ne protège que cette page (règles 15 et 17).
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link2, Receipt, UserCheck } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { LIBELLES_MOTIF, type MotifProposition } from "@/lib/finance/rapprochement";
import { listerARapprocher } from "@/lib/services/rapprochements";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import {
  rapprocherClient,
  rapprocherConsultant,
  rapprocherMission,
  rattacherMissionAFacture,
} from "./actions";
import { LigneARapprocher, type PropositionAffichee } from "./ligne-a-rapprocher";

export const metadata: Metadata = { title: "À rapprocher" };
export const dynamic = "force-dynamic";

/**
 * Les motifs qui IDENTIFIENT vraiment, par opposition à ceux qui ressemblent.
 * Le bouton change d'aspect selon ce tableau : on ne confirme pas « même
 * SIREN » comme « nom approchant ».
 */
const MOTIFS_SURS: readonly MotifProposition[] = ["SIREN", "NUMERO_TVA", "EMAIL", "NOM_EXACT"];

function afficher<T extends { id: string }>(
  propositions: readonly { cible: T; motif: MotifProposition }[],
  libelleDe: (cible: T) => string,
): PropositionAffichee[] {
  return propositions.map((proposition) => ({
    cibleId: proposition.cible.id,
    libelle: libelleDe(proposition.cible),
    motif: LIBELLES_MOTIF[proposition.motif],
    sure: MOTIFS_SURS.includes(proposition.motif),
  }));
}

/** Un montant en centimes, à la française : 1 319 000 → « 13 190 € ». */
function euros(centimes: number): string {
  return `${formaterNombre(Math.round(centimes / 100))} €`;
}

export default async function PageARapprocher() {
  const contexte = await contexteLecture();
  const resultat = await listerARapprocher(contexte);

  // La barrière est dans le service ; le « page introuvable » n'est qu'une
  // politesse pour le navigateur.
  if (!resultat.succes) notFound();
  const { salaries, clients, factures, options, total } = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Placement" }, { libelle: "À rapprocher" }]}
        titre="À rapprocher"
        sousTitre="Ce que Payfit et Qonto savent, rattaché à ce que le CRM connaît. Chaque choix est mémorisé pour les mois suivants."
        actions={
          <Badge ton={total === 0 ? "succes" : "attention"}>
            {total === 0 ? "Tout est rapproché" : `${formaterNombre(total)} en attente`}
          </Badge>
        }
      />

      <div className="space-y-6 p-8">
        {/* --- Les salariés de l'outil de paie --- */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Consultants"
            sousTitre="Contrats de l'outil de paie dont les jours ne sont rattachés à personne."
          />
          {salaries.length === 0 ? (
            <EtatVide
              icone={<UserCheck className="size-5" />}
              titre="Aucun contrat en attente"
              description="Tous les comptes rendus d'activité synchronisés sont rattachés à un consultant."
              rienAFaire
            />
          ) : (
            salaries.map((salarie) => (
              <LigneARapprocher
                key={`${salarie.sourceExterne}:${salarie.salarieExterneId}`}
                titre={salarie.salarieExterneNom ?? salarie.salarieExterneId}
                sousTitre={`${salarie.sourceExterne} · contrat ${salarie.salarieExterneId}`}
                enjeu={`${formaterNombre(salarie.moisEnAttente)} mois de CRA en attente`}
                propositions={afficher(salarie.propositions, (consultant) =>
                  nomComplet(consultant.prenom, consultant.nom),
                )}
                options={options.consultants}
                rapprocher={rapprocherConsultant.bind(
                  null,
                  salarie.sourceExterne,
                  salarie.salarieExterneId,
                  salarie.salarieExterneNom ?? "",
                )}
              />
            ))
          )}
        </Carte>

        {/* --- Les clients de l'outil de facturation --- */}
        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Clients"
            sousTitre="Clients facturés qui ne correspondent à aucune entreprise du CRM. À traiter avant les missions : sans compte, aucune mission n'est candidate."
          />
          {clients.length === 0 ? (
            <EtatVide
              icone={<Link2 className="size-5" />}
              titre="Aucun client en attente"
              description="Toutes les factures synchronisées sont rattachées à une entreprise."
              rienAFaire
            />
          ) : (
            clients.map((client) => (
              <LigneARapprocher
                key={`${client.sourceExterne}:${client.tiersExterneId ?? client.tiersExterneNom}`}
                titre={client.tiersExterneNom ?? client.tiersExterneId ?? "Client sans nom"}
                sousTitre={[
                  client.sourceExterne,
                  client.numeroTva ? `TVA ${client.numeroTva}` : null,
                  client.identifiantFiscal ? `SIREN ${client.identifiantFiscal}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                enjeu={`${formaterNombre(client.facturesEnAttente)} facture(s) · ${euros(client.montantHtCentimes)} HT non affectés`}
                propositions={afficher(client.propositions, (compte) => compte.nom)}
                options={options.comptes}
                rapprocher={rapprocherClient.bind(
                  null,
                  client.sourceExterne,
                  // Sans identifiant chez l'outil, le nom fait la clé : le
                  // service le normalise.
                  client.tiersExterneId ?? client.tiersExterneNom ?? "",
                  client.tiersExterneNom ?? "",
                )}
              />
            ))
          )}
        </Carte>

        {/* --- Les factures, vers une mission --- */}
        <Carte id="rapprochement-factures" className="scroll-mt-24 overflow-hidden">
          <EnTeteCarte
            titre="Factures et missions"
            sousTitre="Factures rattachées à un compte, mais pas encore à une mission. Sans elles, le CA facturé ne se compare pas au CRA."
          />
          {factures.length === 0 ? (
            <EtatVide
              icone={<Receipt className="size-5" />}
              titre="Aucune facture en attente"
              description="Chaque facture synchronisée est rattachée à une mission."
              rienAFaire
            />
          ) : (
            factures.map((facture) => (
              <LigneARapprocher
                key={facture.factureId}
                titre={`${facture.numero ?? "Sans numéro"} — ${facture.compteNom ?? "Compte inconnu"}`}
                sousTitre={[
                  formaterDate(facture.emiseLe),
                  euros(facture.montantHtCentimes) + " HT",
                  facture.reference ? `réf. ${facture.reference}` : "sans référence",
                ].join(" · ")}
                memorisable={facture.memorisable}
                propositions={afficher(
                  facture.propositions,
                  (mission) =>
                    `${nomComplet(mission.consultant.prenom, mission.consultant.nom)}`,
                )}
                options={options.missions}
                /**
                 * DEUX CHEMINS, et c'est la référence qui décide : avec elle,
                 * le choix se mémorise et vaudra pour les factures suivantes ;
                 * sans elle, il n'y a aucune clé stable à retenir, et le
                 * rattachement ne vaut que pour cette facture.
                 */
                rapprocher={
                  facture.memorisable
                    ? rapprocherMission.bind(
                        null,
                        facture.sourceExterne,
                        facture.reference ?? "",
                      )
                    : rattacherMissionAFacture.bind(null, facture.factureId)
                }
              />
            ))
          )}
        </Carte>
      </div>
    </>
  );
}
