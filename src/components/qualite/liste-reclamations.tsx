/**
 * =============================================================================
 *  Une liste de réclamations — le registre et les fiches (lot « Qualité ISO 9001 »)
 * =============================================================================
 *  Composant d'affichage seul : il reçoit des lignes déjà filtrées par le
 *  service (`listerReclamations`), qui a décidé de ce que chacun voit.
 * =============================================================================
 */

import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import {
  ETAPES_RECLAMATION,
  GRAVITES_RECLAMATION,
  TYPES_RECLAMATION,
  lireReferentiel,
} from "@/lib/referentiels";
import { fonctionActive } from "@/lib/interrupteurs";
import { listerReclamations, type ReclamationResumee } from "@/lib/services/reclamations";
import type { Contexte } from "@/lib/services/contexte";
import { formaterDate } from "@/lib/utils";

export function ListeReclamations({
  reclamations,
  messageVide,
  montrerRattachement = true,
}: {
  reclamations: readonly ReclamationResumee[];
  messageVide: string;
  /** Inutile sur une fiche : on sait déjà à quoi elles se rattachent. */
  montrerRattachement?: boolean;
}) {
  if (reclamations.length === 0) {
    return <EtatVide icone={<ShieldAlert className="size-5" />} titre="Aucune réclamation" description={messageVide} rienAFaire />;
  }

  return (
    <ul className="divide-y divide-bordure">
      {reclamations.map((reclamation) => {
        const etape = lireReferentiel(ETAPES_RECLAMATION, reclamation.etape);
        const gravite = lireReferentiel(GRAVITES_RECLAMATION, reclamation.gravite);
        return (
          <li key={reclamation.id} className="px-5 py-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/qualite/reclamations/${reclamation.id}`}
                  className="text-sm font-medium text-texte hover:text-marque-texte"
                >
                  <span className="text-texte-doux tabular-nums">{reclamation.numero}</span> · {reclamation.titre}
                </Link>
                <p className="text-xs text-texte-doux">
                  {lireReferentiel(TYPES_RECLAMATION, reclamation.type).libelle} · constatée le{" "}
                  {formaterDate(reclamation.constateeLe)}
                  {reclamation.pilote ? ` · pilotée par ${reclamation.pilote}` : ""}
                  {montrerRattachement && reclamation.rattachement ? (
                    <>
                      {" · "}
                      {reclamation.rattachement.href ? (
                        <Link href={reclamation.rattachement.href} className="hover:text-marque-texte">
                          {reclamation.rattachement.libelle}
                        </Link>
                      ) : (
                        <span className="text-texte-faible">{reclamation.rattachement.libelle}</span>
                      )}
                    </>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {reclamation.actionsEnRetard > 0 ? (
                  <Badge ton="danger" petit>
                    {reclamation.actionsEnRetard} action(s) en retard
                  </Badge>
                ) : null}
                <Badge ton={gravite.ton} petit>
                  {gravite.libelle}
                </Badge>
                <Badge ton={etape.ton} petit>
                  {etape.libelle}
                </Badge>
                {reclamation.archivee ? (
                  <Badge ton="neutre" petit>
                    Archivée
                  </Badge>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * La section « Réclamations » d'une fiche : la liste, et le lien pour en
 * déclarer une nouvelle rattachée à cette fiche. `null` quand la fonction est
 * éteinte : la section disparaît au lieu d'afficher une erreur.
 */
export function SectionReclamations({
  reclamations,
  declarer,
  messageVide,
}: {
  reclamations: readonly ReclamationResumee[] | null;
  /** Adresse du formulaire de déclaration pré-rattaché, ou `null` si l'on ne peut pas déclarer. */
  declarer: string | null;
  messageVide: string;
}) {
  if (!reclamations) return null;
  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Réclamations et non-conformités"
        sousTitre="Registre qualité (ISO 9001, 10.2)"
        action={
          declarer ? (
            <Link href={declarer} className="text-sm text-marque-texte hover:text-marque-texte-fort">
              Déclarer
            </Link>
          ) : null
        }
      />
      <ListeReclamations reclamations={reclamations} messageVide={messageVide} montrerRattachement={false} />
    </Carte>
  );
}

/**
 * La section toute prête d'une fiche : elle lit elle-même les réclamations par
 * le service — qui filtre ce que l'on voit — et disparaît quand la fonction est
 * éteinte (`QUALITE_ISO`, règle 40).
 */
export async function ReclamationsDeLaFiche({
  contexte,
  filtre,
  adresseDeclarer,
  modifiable,
  messageVide,
}: {
  contexte: Contexte;
  filtre: { compteId?: string; missionId?: string; candidatId?: string };
  /** Le formulaire de déclaration, déjà rattaché à cette fiche. */
  adresseDeclarer: string;
  /** Une fiche archivée ne reçoit rien de nouveau (règle 8). */
  modifiable: boolean;
  messageVide: string;
}) {
  const resultat = await listerReclamations(contexte, { ...filtre, ouvertesSeulement: false });
  const peutDeclarer =
    fonctionActive("QUALITE_ISO") &&
    modifiable &&
    !contexte.observateur &&
    contexte.habilitation.permissions.has("QUALITE_DECLARER");
  // Lot 15 : sans le registre (COSMIC FOUNDER seul), il reste le bouton.
  if (!resultat.succes) {
    return peutDeclarer ? (
      <div className="flex justify-end">
        <Link href={adresseDeclarer} className="inline-flex items-center gap-2 text-sm text-marque-texte hover:text-marque-texte-fort">
          <ShieldAlert className="h-4 w-4" aria-hidden />
          Signaler une réclamation
        </Link>
      </div>
    ) : null;
  }
  return (
    <SectionReclamations
      reclamations={resultat.donnees}
      declarer={peutDeclarer ? adresseDeclarer : null}
      messageVide={messageVide}
    />
  );
}
