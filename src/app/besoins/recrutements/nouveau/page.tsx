/**
 * Nouveau recrutement chez un client (23/12/2026). On n'y entre que par le
 * choix (`/besoins/creer`, 24/12/2026) : ouverte sans `?type=recrutement`, la
 * page renvoie au choix.
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BandeauTypeBesoin } from "@/components/besoins/type-de-besoin";
import { adresseDuChoix, formulaireOuvertParLeChoix } from "@/lib/choix-type-besoin";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { perimetreDe } from "@/lib/services/perimetre";
import { listerCandidatsPresentables } from "@/lib/services/recrutements-clients";
import { listerOptionsComptes, listerOptionsContacts } from "@/lib/options-formulaire";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulaireRecrutement } from "@/app/besoins/recrutements/formulaire-recrutement";
import { creerRecrutement } from "@/app/besoins/recrutements/actions";

export const metadata: Metadata = { title: "Nouveau recrutement" };
export const dynamic = "force-dynamic";

export default async function PageNouveauRecrutement({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string; candidat?: string; type?: string }>;
}) {
  const parametres = await searchParams;
  if (!formulaireOuvertParLeChoix("recrutement", parametres.type)) {
    redirect(adresseDuChoix({ compte: parametres.compte, candidat: parametres.candidat }));
  }
  const contexte = await contexteLecture();
  const perimetre = await perimetreDe(contexte);
  const [comptes, contacts, candidats] = await Promise.all([
    listerOptionsComptes(perimetre),
    listerOptionsContacts(perimetre),
    listerCandidatsPresentables(contexte),
  ]);
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins & RT", href: "/besoins" }, { libelle: "Créer", href: adresseDuChoix({ compte: parametres.compte, candidat: parametres.candidat }) }, { libelle: "Recrutement" }]}
        titre="Nouveau recrutement"
        sousTitre="Un client recrute en interne un candidat que vous lui présentez. Hors du pipeline des besoins et de ses chiffres."
      />
      <div className="max-w-4xl space-y-6 p-8">
        <BandeauTypeBesoin type="recrutement" />
        <FormulaireRecrutement
          action={creerRecrutement}
          comptes={comptes}
          contacts={contacts}
          candidats={candidats}
          compteParDefaut={parametres.compte}
          candidatParDefaut={parametres.candidat}
        />
      </div>
    </>
  );
}
