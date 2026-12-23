/** Nouveau recrutement chez un client (23/12/2026) — onglet Recrutement de Besoins & RT. */

import type { Metadata } from "next";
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
  searchParams: Promise<{ compte?: string; candidat?: string }>;
}) {
  const parametres = await searchParams;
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
        filAriane={[{ libelle: "Besoins & RT", href: "/besoins" }, { libelle: "Recrutement", href: "/besoins?onglet=recrutement" }, { libelle: "Nouveau" }]}
        titre="Nouveau recrutement"
        sousTitre="Un client recrute en interne un candidat que vous lui présentez. Hors du pipeline des besoins et de ses chiffres."
      />
      <div className="max-w-4xl p-8">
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
