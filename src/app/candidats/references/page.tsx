/**
 * LA SÉANCE « PRENDRE LES RÉFÉRENCES » (21/12/2026) : les références de MES
 * candidats qui attendent un appel — « À prendre », puis « À relancer ». Un
 * clic appelle, un geste consigne l'appel (statut + note), et une référence
 * prise propose d'en faire un contact. Ce n'est PAS le Mode appel : aucune
 * réservation, aucun échange, aucun cold call (règle 54).
 *
 * Ouverte depuis Ma journée (famille « Références à prendre »), la carte
 * « Références » d'une fiche candidat et ⌘K ; aucune entrée de menu
 * (règle 34). Tout vient de `lireReferencesAPrendre`.
 */

import type { Metadata } from "next";
import { PhoneCall } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide } from "@/components/ui/primitives";
import { LigneReference } from "@/components/recrutement/references-candidat";
import { lireReferencesAPrendre } from "@/lib/services/references-candidat";
import { fichesModifiables } from "@/lib/services/perimetre";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Prendre les références" };
export const dynamic = "force-dynamic";

export default async function PageReferencesAPrendre() {
  const contexte = await contexteLecture();
  const { lignes, total } = await lireReferencesAPrendre(contexte);
  // L'écran ouvre ce que le service accepterait (règle 67) ; rien en « voir comme ».
  const modifiables = contexte.observateur
    ? new Set<string>()
    : await fichesModifiables(
        contexte,
        "CANDIDAT",
        [...new Set(lignes.map((ligne) => ligne.candidatId))].map((id) => ({ id, proprietaireId: contexte.utilisateurId })),
      );

  return (
    <>
      <EnTetePage
        titre="Prendre les références"
        sousTitre={total > 0 ? `${total} référence${total > 1 ? "s" : ""} de vos candidats à appeler` : "Les références de vos candidats"}
      />
      <div className="p-4 sm:p-8" data-seance-references={total}>
        {total === 0 ? (
          <Carte>
            <EtatVide
              icone={<PhoneCall className="size-5" />}
              titre="Aucune référence à prendre"
              description="Les références que vos candidats donnent s'ajoutent sur leur fiche, carte « Références »."
              rienAFaire
            />
          </Carte>
        ) : (
          <Carte className="p-0">
            <ul className="divide-y divide-bordure">
              {lignes.map((ligne) => (
                <LigneReference key={ligne.id} reference={ligne} candidat={ligne.candidat} modifiable={modifiables.has(ligne.candidatId)} />
              ))}
            </ul>
          </Carte>
        )}
      </div>
    </>
  );
}
