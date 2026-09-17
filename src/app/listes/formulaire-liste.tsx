"use client";

/** Formulaire de liste de prospection (création et modification). */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import {
  Carte,
  Champ,
  ZoneTexte,
  Bouton,
  BoutonLien,
} from "@/components/ui/primitives";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import type { ResultatAction } from "@/lib/validations";

export type ListeModifiable = {
  id: string;
  nom: string;
  description: string | null;
  couleur: string;
};

/** Teintes proposées, reprises des accents de la charte VECTIO. */
const COULEURS = [
  { valeur: "#5A8CFF", nom: "Azur" },
  { valeur: "#34D877", nom: "Émeraude" },
  { valeur: "#38D9F5", nom: "Turquoise" },
  { valeur: "#A78BFA", nom: "Lavande" },
  { valeur: "#F5A524", nom: "Ambre" },
  { valeur: "#F5455C", nom: "Grenat" },
];

export function FormulaireListe({
  action,
  liste,
}: {
  action: (
    etatPrecedent: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  liste?: ListeModifiable;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  function v(champ: string, valeurFiche?: string | null): string {
    return saisie?.[champ] ?? valeurFiche ?? "";
  }

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/listes/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

        <SectionFormulaire
          titre="La liste"
          description="Une liste regroupe des contacts pour une campagne, une cible ou un événement."
        >
          <ChampFormulaire
            id="nom"
            libelle="Nom de la liste"
            obligatoire
            erreurs={erreurs?.nom}
            className="sm:col-span-2"
          >
            <Champ
              id="nom"
              name="nom"
              required
              defaultValue={v("nom", liste?.nom)}
              aria-invalid={Boolean(erreurs?.nom)}
              placeholder="Décideurs Data — Q4 2026"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="description"
            libelle="Description"
            aide="À quoi sert cette liste ? Qui est ciblé ?"
            erreurs={erreurs?.description}
            className="sm:col-span-2"
          >
            <ZoneTexte
              id="description"
              name="description"
              rows={3}
              defaultValue={v("description", liste?.description)}
              placeholder="Directeurs et C-Level Data sur les comptes prioritaires du 4e trimestre."
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="couleur"
            libelle="Couleur"
            aide="Pour repérer la liste d'un coup d'œil."
            erreurs={erreurs?.couleur}
            className="sm:col-span-2"
          >
            {/* Boutons radio stylés en pastilles : plus lisible qu'un sélecteur
                de couleur natif, et limité aux teintes de la charte. */}
            <div className="flex flex-wrap gap-2">
              {COULEURS.map((couleur) => (
                <label
                  key={couleur.valeur}
                  title={couleur.nom}
                  className="cursor-pointer"
                >
                  <input
                    type="radio"
                    name="couleur"
                    value={couleur.valeur}
                    defaultChecked={
                      v("couleur", liste?.couleur ?? "#5A8CFF") === couleur.valeur
                    }
                    className="peer sr-only"
                  />
                  <span
                    className="flex size-8 items-center justify-center rounded-lg border-2 border-transparent transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-checked:border-texte"
                    style={{ backgroundColor: `${couleur.valeur}33` }}
                  >
                    <span
                      className="size-3.5 rounded-full"
                      style={{ backgroundColor: couleur.valeur }}
                    />
                  </span>
                </label>
              ))}
            </div>
          </ChampFormulaire>
        </SectionFormulaire>

        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={liste ? `/listes/${liste.id}` : "/listes"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={liste ? "Enregistrer" : "Créer la liste"} />
        </div>
      </Carte>
    </form>
  );
}

function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();

  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          Enregistrement…
        </>
      ) : (
        libelle
      )}
    </Bouton>
  );
}
