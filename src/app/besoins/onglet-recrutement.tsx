/**
 * =============================================================================
 *  Besoins & RT › Recrutement (23/12/2026, décision de Louis)
 * =============================================================================
 *  Un client recrute EN INTERNE un candidat que nous lui présentons (chasse de
 *  tête). Ni besoin, ni positionnement : rien de cet onglet n'entre dans les
 *  chiffres d'activité. Seul le fee d'un recrutement conclu compte, à part, en
 *  « CA recrutement ». La liste vient de `listerRecrutementsClients`.
 * =============================================================================
 */

import Link from "next/link";
import { Handshake } from "lucide-react";
import { ActionPrincipale, ActionEtatVide, Carte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { listerRecrutementsClients } from "@/lib/services/recrutements-clients";
import { ADRESSE_DU_CHOIX } from "@/lib/choix-type-besoin";
import { ETAPES_RECRUTEMENT_CLIENT, STATUTS_RECRUTEMENT_CLIENT, lireReferentiel } from "@/lib/referentiels";
import { euros } from "@/lib/baremes";
import { formaterDate, nomComplet, cn } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";

export function ActionCreerUnBesoin() {
  return <ActionPrincipale href={ADRESSE_DU_CHOIX}>Créer un besoin</ActionPrincipale>;
}

export async function OngletRecrutement({ statut, recherche }: { statut?: string; recherche?: string }) {
  const statutRetenu = STATUTS_RECRUTEMENT_CLIENT.some((s) => s.valeur === statut) ? statut : undefined;
  const lignes = await listerRecrutementsClients({ statut: statutRetenu, recherche }, await contexteLecture());
  const filtre = (valeur?: string) =>
    cn(
      "inline-flex h-8 items-center rounded-md px-3 text-sm font-semibold",
      valeur === statutRetenu ? "bg-marque-doux text-texte" : "text-texte-doux hover:text-texte",
    );

  return (
    <div className="space-y-4 p-4 sm:p-6" data-onglet-recrutement="">
      <div role="group" aria-label="Statut" className="inline-flex rounded-lg border border-bordure p-0.5">
        <Link href="/besoins?onglet=recrutement" className={filtre(undefined)}>Tous</Link>
        {STATUTS_RECRUTEMENT_CLIENT.map((s) => (
          <Link key={s.valeur} href={`/besoins?onglet=recrutement&statut=${s.valeur}`} className={filtre(s.valeur)}>
            {s.libelle}
          </Link>
        ))}
      </div>
      {lignes.length === 0 ? (
        <Carte>
          <EtatVide
            icone={<Handshake className="size-5" />}
            titre={statutRetenu ? "Aucun recrutement à ce statut" : "Aucun recrutement chez un client"}
            description="Quand un client recrute en interne un candidat que vous lui présentez, suivez-le ici : il ne compte dans aucune statistique, seul son fee s'ajoute au CA, à part."
            action={<ActionEtatVide href={ADRESSE_DU_CHOIX}>Créer un besoin</ActionEtatVide>}
          />
        </Carte>
      ) : (
        <Carte className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-texte-doux">
              <tr className="border-b border-bordure">
                <th className="px-4 py-2 font-medium">Client</th>
                <th className="px-4 py-2 font-medium">Poste</th>
                <th className="px-4 py-2 font-medium">Candidat</th>
                <th className="px-4 py-2 font-medium">Qui recrute</th>
                <th className="px-4 py-2 font-medium">Porteur</th>
                <th className="px-4 py-2 font-medium">Où en est-il</th>
                <th className="px-4 py-2 text-right font-medium">CA recrutement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bordure">
              {lignes.map((ligne) => {
                const statutLigne = lireReferentiel(STATUTS_RECRUTEMENT_CLIENT, ligne.statut);
                return (
                  <tr key={ligne.id} data-recrutement={ligne.id}>
                    <td className="px-4 py-2">{ligne.compte.nom}</td>
                    <td className="px-4 py-2">
                      <Link href={`/besoins/recrutements/${ligne.id}`} className="font-medium text-marque-texte hover:underline">{ligne.poste}</Link>
                    </td>
                    <td className="px-4 py-2">{ligne.candidat ? nomComplet(ligne.candidat.prenom, ligne.candidat.nom) : ligne.candidatMasque ? "Un candidat suivi ailleurs" : "—"}</td>
                    <td className="px-4 py-2">{ligne.contact ? nomComplet(ligne.contact.prenom, ligne.contact.nom) : "—"}</td>
                    <td className="px-4 py-2">{ligne.proprietaire ? nomComplet(ligne.proprietaire.prenom, ligne.proprietaire.nom) : "—"}</td>
                    <td className="px-4 py-2">
                      <Badge ton={statutLigne.ton} petit>
                        {ligne.statut === "EN_COURS" ? lireReferentiel(ETAPES_RECRUTEMENT_CLIENT, ligne.etape).libelle : statutLigne.libelle}
                      </Badge>
                      {ligne.recruteLe ? <span className="ml-2 text-xs text-texte-doux">le {formaterDate(ligne.recruteLe)}</span> : null}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{ligne.feeCentimes !== null ? euros(ligne.feeCentimes) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Carte>
      )}
    </div>
  );
}
