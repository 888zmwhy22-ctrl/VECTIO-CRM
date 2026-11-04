"use client";

/**
 * =============================================================================
 *  Composer une habilitation
 * =============================================================================
 *  L'écran de réglage le plus lourd de conséquences du CRM : vingt-quatre
 *  cases, et chacune ouvre une porte quelque part. Trois partis pris
 *  d'affichage qui en découlent :
 *
 *    1. CHAQUE CASE DIT CE QU'ELLE OUVRE. Le catalogue impose une aide par
 *       permission (`aide`, obligatoire dans `src/lib/permissions.ts`), et
 *       elle est affichée sous le libellé plutôt que cachée dans une
 *       infobulle : personne ne coche à l'aveugle une case qu'il faut survoler
 *       pour comprendre.
 *    2. CE QU'ON NE PEUT PAS DONNER EST GRISÉ, avec la raison. Le service
 *       refuse d'accorder une permission qu'on ne porte pas soi-même ; un
 *       formulaire qui l'accepterait puis afficherait un refus ferait perdre
 *       la saisie.
 *    3. LE MÊME FORMULAIRE CRÉE ET MODIFIE. Sans `habilitation`, il crée. Deux
 *       composants pour deux cas presque identiques finiraient par diverger.
 *
 *  Griser n'est PAS la protection : le service revérifie tout (règle 15).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ, Selecteur } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  ACCUEILS,
  DOMAINES_PERMISSION,
  PERMISSIONS,
  PORTEES,
  VUES_PILOTAGE,
} from "@/lib/permissions";
import { enregistrerHabilitation } from "@/app/administration/habilitations/actions";

export type HabilitationAffichee = {
  id: string;
  nom: string;
  description: string | null;
  portee: string;
  accueil: string;
  vuePilotage: string;
  permissions: string[];
};

/** Classement des portées, pour griser celles qu'on ne peut pas donner. */
const RANG: Record<string, number> = { SOI: 0, EQUIPE: 1, GROUPE: 2 };

export function FormulaireHabilitation({
  habilitation,
  permissionsDeLAuteur,
  porteeDeLAuteur,
}: {
  habilitation?: HabilitationAffichee;
  /** Ce que porte la personne qui compose : le reste est grisé. */
  permissionsDeLAuteur: string[];
  porteeDeLAuteur: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  const accordees = new Set(permissionsDeLAuteur);
  const dejaCochees = new Set(habilitation?.permissions ?? []);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerHabilitation(habilitation?.id ?? null, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  const identifiant = habilitation?.id ?? "nouvelle";

  return (
    <form action={soumettre} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ChampFormulaire id={`nom-${identifiant}`} libelle="Nom" obligatoire>
          <Champ
            id={`nom-${identifiant}`}
            name="nom"
            defaultValue={habilitation?.nom}
            placeholder="Recruteur confirmé"
            required
          />
        </ChampFormulaire>

        <ChampFormulaire
          id={`description-${identifiant}`}
          libelle="Description"
          aide="Ce que fait cette personne, en une phrase : c'est ce qu'on relit six mois plus tard."
          className="lg:col-span-2"
        >
          <Champ
            id={`description-${identifiant}`}
            name="description"
            defaultValue={habilitation?.description ?? ""}
            placeholder="Le vivier, les entretiens, et la négociation des TJM."
          />
        </ChampFormulaire>

        <ChampFormulaire
          id={`portee-${identifiant}`}
          libelle="Portée"
          aide="Jusqu'où vont toutes ses permissions. Ce n'est pas un pouvoir de plus."
        >
          <Selecteur
            id={`portee-${identifiant}`}
            name="portee"
            defaultValue={habilitation?.portee ?? "SOI"}
          >
            {PORTEES.map((portee) => (
              <option
                key={portee.valeur}
                value={portee.valeur}
                disabled={RANG[portee.valeur] > RANG[porteeDeLAuteur]}
              >
                {portee.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire
          id={`accueil-${identifiant}`}
          libelle="Page d'accueil"
          aide="Où l'on arrive en ouvrant le CRM."
        >
          <Selecteur
            id={`accueil-${identifiant}`}
            name="accueil"
            defaultValue={habilitation?.accueil ?? "jour"}
          >
            {ACCUEILS.map((accueil) => (
              <option key={accueil.valeur} value={accueil.valeur}>
                {accueil.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire
          id={`vue-${identifiant}`}
          libelle="Vue de pilotage"
          aide="La vue proposée par défaut. « Direction » reste réservée à la portée « tout le groupe »."
        >
          <Selecteur
            id={`vue-${identifiant}`}
            name="vuePilotage"
            defaultValue={habilitation?.vuePilotage ?? "affaires"}
          >
            {VUES_PILOTAGE.map((vue) => (
              <option key={vue.valeur} value={vue.valeur}>
                {vue.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
      </div>

      <div className="space-y-4">
        {DOMAINES_PERMISSION.map((domaine) => (
          <fieldset key={domaine.valeur} className="rounded-xl border border-bordure p-4">
            <legend className="px-1.5 text-xs font-semibold tracking-wide text-texte-doux uppercase">
              {domaine.libelle}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {PERMISSIONS.filter((permission) => permission.domaine === domaine.valeur).map(
                (permission) => {
                  const permise = accordees.has(permission.valeur);
                  return (
                    <label
                      key={permission.valeur}
                      className={`flex gap-2 text-xs leading-relaxed ${
                        permise ? "text-texte" : "text-texte-faible"
                      }`}
                      title={
                        permise
                          ? undefined
                          : "Votre propre habilitation ne porte pas cette permission : vous ne pouvez pas l'accorder."
                      }
                    >
                      <input
                        type="checkbox"
                        name="permissions"
                        value={permission.valeur}
                        defaultChecked={dejaCochees.has(permission.valeur)}
                        disabled={!permise}
                        className="mt-0.5 size-3.5 shrink-0 accent-marque"
                      />
                      <span className="min-w-0">
                        <span className="font-medium">{permission.libelle}</span>
                        <span className="mt-0.5 block text-[11px] text-texte-faible">
                          {permission.aide}
                        </span>
                      </span>
                    </label>
                  );
                },
              )}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Bouton type="submit" disabled={enCours}>
          {enCours ? (
            <Loader2 className="size-4 animate-spin" />
          ) : enregistre ? (
            <Check className="size-4" />
          ) : null}
          {habilitation ? "Enregistrer" : "Créer l'habilitation"}
        </Bouton>
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    </form>
  );
}
