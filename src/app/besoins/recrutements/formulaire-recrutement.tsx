"use client";

/**
 * Nouveau recrutement chez un client (23/12/2026) : le client, qui recrute,
 * le poste, la fourchette et le candidat présenté. Le service revérifie tout.
 */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Carte, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { ChampFormulaire, SectionFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import type { ResultatAction } from "@/lib/validations";
import type { OptionSimple } from "@/lib/options-formulaire";

export function FormulaireRecrutement({
  action,
  comptes,
  contacts,
  candidats,
  compteParDefaut,
  candidatParDefaut,
}: {
  action: (etat: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  comptes: OptionSimple[];
  contacts: OptionSimple[];
  candidats: OptionSimple[];
  compteParDefaut?: string;
  candidatParDefaut?: string;
}) {
  const router = useRouter();
  const [etat, envoyer, enCours] = useActionState(action, null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;
  const v = (champ: string, defaut?: string) => saisie?.[champ] ?? defaut ?? "";

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/besoins/recrutements/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form action={envoyer} data-formulaire-recrutement="">
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
        <SectionFormulaire titre="Le recrutement" description="Un client recrute chez lui : ce n'est pas un besoin, aucune mission n'en naîtra.">
          <ChampFormulaire id="compteId" libelle="Client" obligatoire erreurs={erreurs?.compteId}>
            <ListeChoix id="compteId" name="compteId" options={optionsDeFiches(comptes)} valeurInitiale={v("compteId", compteParDefaut)} libelleVide="Choisir le client" />
          </ChampFormulaire>
          <ChampFormulaire id="contactId" libelle="Qui recrute" erreurs={erreurs?.contactId}>
            <ListeChoix id="contactId" name="contactId" options={optionsDeFiches(contacts)} valeurInitiale={v("contactId")} libelleVide="Non identifié" />
          </ChampFormulaire>
          <ChampFormulaire id="poste" libelle="Poste" obligatoire className="sm:col-span-2" erreurs={erreurs?.poste}>
            <Champ id="poste" name="poste" defaultValue={v("poste")} placeholder="Responsable data, en CDI" />
          </ChampFormulaire>
          <ChampFormulaire id="fourchetteMinCentimes" libelle="Fourchette basse" erreurs={erreurs?.fourchetteMinCentimes}>
            <ChampSalaire name="fourchetteMinCentimes" id="fourchetteMinCentimes" />
          </ChampFormulaire>
          <ChampFormulaire id="fourchetteMaxCentimes" libelle="Fourchette haute" erreurs={erreurs?.fourchetteMaxCentimes}>
            <ChampSalaire name="fourchetteMaxCentimes" id="fourchetteMaxCentimes" />
          </ChampFormulaire>
          <ChampFormulaire id="candidatId" libelle="Candidat présenté" className="sm:col-span-2" erreurs={erreurs?.candidatId}>
            <ListeChoix id="candidatId" name="candidatId" options={optionsDeFiches(candidats)} valeurInitiale={v("candidatId", candidatParDefaut)} libelleVide="À choisir plus tard" />
          </ChampFormulaire>
          <ChampFormulaire id="notes" libelle="Notes" className="sm:col-span-2" erreurs={erreurs?.notes}>
            <ZoneTexte id="notes" name="notes" rows={3} defaultValue={v("notes")} />
          </ChampFormulaire>
        </SectionFormulaire>
        <div className="flex justify-end border-t border-bordure px-6 py-4">
          <Bouton type="submit" variante="principal" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Créer le recrutement"}
          </Bouton>
        </div>
      </Carte>
    </form>
  );
}
