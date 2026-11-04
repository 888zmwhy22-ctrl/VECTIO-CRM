"use client";

/**
 * =============================================================================
 *  Inviter quelqu'un
 * =============================================================================
 *  LE SEUL CHEMIN D'ENTRÉE dans le CRM depuis le lot 8. Deux détails qui
 *  comptent plus qu'ils n'y paraissent :
 *
 *    · L'ADRESSE EST CELLE DU COMPTE MICROSOFT, et elle n'est plus modifiable
 *      ensuite : c'est par elle que la fiche et la connexion se rejoignent au
 *      premier passage. Une faute de frappe ici se répare en désactivant la
 *      fiche et en invitant à nouveau.
 *    · « AUCUNE HABILITATION » EST UN CHOIX LÉGITIME : on invite d'abord, on
 *      tranche le périmètre ensuite. La personne n'entre pas tant qu'elle n'en
 *      a pas une, et l'écran le signale en haut de liste.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserPlus } from "lucide-react";
import { Bouton, Champ, Selecteur } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import type { OptionSimple } from "@/lib/options-formulaire";
import { inviter } from "@/app/administration/utilisateurs/actions";

export function FormulaireInvitation({
  habilitations,
  responsables,
  agences,
}: {
  /** `attribuable` : ce qu'on ne porte pas soi-même ne se donne pas. */
  habilitations: { id: string; nom: string; attribuable: boolean }[];
  responsables: OptionSimple[];
  agences: OptionSimple[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setInvite(null);

    demarrerTransition(async () => {
      const resultat = await inviter(donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setInvite(String(donnees.get("email") ?? ""));
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ChampFormulaire
          id="invitation-email"
          libelle="Adresse e-mail"
          obligatoire
          aide="Celle du compte Microsoft. Elle ne sera plus modifiable."
        >
          <Champ
            id="invitation-email"
            name="email"
            type="email"
            placeholder="prenom.nom@vectio.fr"
            required
          />
        </ChampFormulaire>

        <ChampFormulaire id="invitation-prenom" libelle="Prénom" obligatoire>
          <Champ id="invitation-prenom" name="prenom" required />
        </ChampFormulaire>

        <ChampFormulaire id="invitation-nom" libelle="Nom" obligatoire>
          <Champ id="invitation-nom" name="nom" required />
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-poste"
          libelle="Intitulé de poste"
          aide="Champ libre : il n'ouvre aucun droit, c'est l'habilitation qui le fait."
        >
          <Champ
            id="invitation-poste"
            name="intitulePoste"
            placeholder="Ingénieure d'affaires senior"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-habilitation"
          libelle="Habilitation"
          aide="Sans elle, la personne est invitée mais n'entre pas."
        >
          <Selecteur id="invitation-habilitation" name="habilitationId" defaultValue="">
            <option value="">Aucune pour l&apos;instant</option>
            {habilitations.map((habilitation) => (
              <option
                key={habilitation.id}
                value={habilitation.id}
                disabled={!habilitation.attribuable}
              >
                {habilitation.nom}
                {habilitation.attribuable ? "" : " — hors de votre habilitation"}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-responsable"
          libelle="Responsable"
          aide="Sans responsable, la personne ne voit que ses propres affaires."
        >
          <Selecteur id="invitation-responsable" name="responsableId" defaultValue="">
            <option value="">Aucun (direction)</option>
            {responsables.map((responsable) => (
              <option key={responsable.id} value={responsable.id}>
                {responsable.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-agence"
          libelle="Agence"
          aide="C'est l'agence qui porte l'entité : les affaires s'y comptent."
        >
          <Selecteur id="invitation-agence" name="agenceId" defaultValue="">
            <option value="">À rattacher plus tard</option>
            {agences.map((agence) => (
              <option key={agence.id} value={agence.id}>
                {agence.libelle}
              </option>
            ))}
          </Selecteur>
        </ChampFormulaire>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Bouton type="submit" variante="principal" disabled={enCours}>
          {enCours ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <UserPlus className="size-4" />
          )}
          Inviter
        </Bouton>
        {invite ? (
          <p className="flex items-center gap-1.5 text-xs text-succes">
            <Check className="size-3.5" />
            {invite} est invité(e).
          </p>
        ) : null}
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
    </form>
  );
}
