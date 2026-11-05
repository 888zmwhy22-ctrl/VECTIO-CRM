"use client";

/**
 * =============================================================================
 *  Nouvel utilisateur
 * =============================================================================
 *  LE SEUL CHEMIN D'ENTRÉE dans le CRM depuis le lot 8. Court par
 *  construction : prénom, nom, adresse, habilitation, responsable — le reste
 *  attend sous « Plus de détails ».
 *
 *    · « CRÉER COMME… » reprend l'habilitation, l'agence et le responsable
 *      d'un collègue : on recrute rarement un profil qui n'existe pas déjà.
 *      L'entité suit, puisque c'est l'agence qui la porte. Le service ne fait
 *      aucune différence — il revérifie qu'on ne donne pas plus que ce qu'on a.
 *    · L'ADRESSE EST CELLE DU COMPTE MICROSOFT, et elle n'est plus modifiable
 *      ensuite : c'est par elle que la fiche et la connexion se rejoignent au
 *      premier passage.
 *    · « AUCUNE HABILITATION » RESTE UN CHOIX LÉGITIME : on invite d'abord, on
 *      tranche le périmètre ensuite. La personne n'entre pas tant qu'elle n'en
 *      a pas une, et la liste le signale.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserPlus } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import type { OptionSimple } from "@/lib/options-formulaire";
import { inviter } from "@/app/administration/utilisateurs/actions";

/** Un collègue dont on peut reprendre le rattachement. */
export type ModeleUtilisateur = OptionSimple & {
  habilitationId: string | null;
  agenceId: string | null;
  responsableId: string | null;
  /** Ses sociétés (lot 9d) : reprises comme le reste. */
  societes: string[];
};

type Rattachement = { habilitationId: string; responsableId: string; agenceId: string };

const VIDE: Rattachement = { habilitationId: "", responsableId: "", agenceId: "" };

function rattachementDe(modele: ModeleUtilisateur | undefined): Rattachement {
  if (!modele) return VIDE;
  return {
    habilitationId: modele.habilitationId ?? "",
    responsableId: modele.responsableId ?? "",
    agenceId: modele.agenceId ?? "",
  };
}

export function FormulaireInvitation({
  habilitations,
  responsables,
  agences,
  modeles,
  modeleInitial,
  societes,
}: {
  /** `attribuable` : ce qu'on ne porte pas soi-même ne se donne pas. */
  habilitations: { id: string; nom: string; attribuable: boolean }[];
  responsables: OptionSimple[];
  agences: OptionSimple[];
  modeles: ModeleUtilisateur[];
  /** Arrivé par « Créer comme… » depuis une ligne de la liste. */
  modeleInitial?: string;
  /** Toutes les sociétés du groupe (lot 9d, règle 32). */
  societes: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  // Remonte les champs libres après une création réussie : on enchaîne
  // souvent plusieurs arrivées, et retaper par-dessus l'ancienne saisie
  // ferait inviter deux fois la même personne.
  const [generation, setGeneration] = useState(0);

  const initial = modeles.find((modele) => modele.id === modeleInitial);
  const [modeleId, setModeleId] = useState(initial?.id ?? "");
  const [rattachement, setRattachement] = useState<Rattachement>(rattachementDe(initial));
  const [societesChoisies, setSocietesChoisies] = useState<string[]>(initial?.societes ?? []);

  function choisirModele(id: string) {
    setModeleId(id);
    const modele = modeles.find((candidat) => candidat.id === id);
    setRattachement(rattachementDe(modele));
    setSocietesChoisies(modele?.societes ?? []);
  }

  function changer(champ: keyof Rattachement, valeur: string) {
    setRattachement((actuel) => ({ ...actuel, [champ]: valeur }));
  }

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
      setGeneration((valeur) => valeur + 1);
      router.refresh();
    });
  }

  // L'agence choisie par un modèle est rangée sous « Plus de détails » : on
  // ouvre le volet pour qu'elle se voie, au lieu de la reprendre en silence.
  const detailsOuverts = Boolean(modeleId && rattachement.agenceId);

  return (
    <form action={soumettre} className="space-y-5">
      <ChampFormulaire
        id="invitation-modele"
        libelle="Créer comme…"
        aide="Reprend l'habilitation, l'agence — donc l'entité — et le responsable d'un collègue. Tout reste modifiable."
      >
        <ListeChoix
          id="invitation-modele"
          options={optionsDeFiches(modeles)}
          valeur={modeleId}
          surChangement={choisirModele}
          libelleVide="Personne : je remplis moi-même"
          className="max-w-md"
        />
      </ChampFormulaire>

      <div key={generation} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ChampFormulaire id="invitation-prenom" libelle="Prénom" obligatoire>
          <Champ id="invitation-prenom" name="prenom" required autoFocus />
        </ChampFormulaire>

        <ChampFormulaire id="invitation-nom" libelle="Nom" obligatoire>
          <Champ id="invitation-nom" name="nom" required />
        </ChampFormulaire>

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

        <ChampFormulaire
          id="invitation-habilitation"
          libelle="Habilitation"
          aide="Sans elle, la personne est invitée mais n'entre pas."
        >
          <ListeChoix
            id="invitation-habilitation"
            name="habilitationId"
            options={habilitations.map((habilitation) => ({
              valeur: habilitation.id,
              libelle: habilitation.nom,
              aide: habilitation.attribuable
                ? undefined
                : "Hors de votre habilitation : vous ne pouvez pas donner ce que vous ne portez pas.",
              desactive: !habilitation.attribuable,
            }))}
            valeur={rattachement.habilitationId}
            surChangement={(valeur) => changer("habilitationId", valeur)}
            libelleVide="Aucune pour l'instant"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-societes"
          libelle="Sociétés"
          aide="Une ou plusieurs. Sans société, la personne ne voit aucune affaire ; le Groupe les ouvre toutes."
        >
          <ListeChoix
            id="invitation-societes"
            multiple
            name="societes"
            options={societes}
            valeur={societesChoisies}
            surChangement={setSocietesChoisies}
            placeholder="Choisir…"
          />
        </ChampFormulaire>

        <ChampFormulaire
          id="invitation-responsable"
          libelle="Responsable"
          aide="Sans responsable, la personne ne voit que ses propres affaires."
        >
          <ListeChoix
            id="invitation-responsable"
            name="responsableId"
            options={optionsDeFiches(responsables)}
            valeur={rattachement.responsableId}
            surChangement={(valeur) => changer("responsableId", valeur)}
            libelleVide="Aucun (direction)"
          />
        </ChampFormulaire>
      </div>

      <details
        key={`details-${modeleId}`}
        open={detailsOuverts}
        className="rounded-xl border border-bordure"
      >
        <summary className="cursor-pointer px-4 py-2.5 text-xs text-texte-doux transition-colors hover:text-texte">
          Plus de détails — agence, intitulé de poste
        </summary>
        <div className="grid gap-4 border-t border-bordure p-4 sm:grid-cols-2">
          <ChampFormulaire
            id="invitation-agence"
            libelle="Agence"
            aide="C'est l'agence qui porte l'entité : les affaires s'y comptent."
          >
            <ListeChoix
              id="invitation-agence"
              name="agenceId"
              options={optionsDeFiches(agences)}
              valeur={rattachement.agenceId}
              surChangement={(valeur) => changer("agenceId", valeur)}
              libelleVide="À rattacher plus tard"
              messageVide="Aucune agence créée pour l'instant."
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="invitation-poste"
            libelle="Intitulé de poste"
            aide="Champ libre : il n'ouvre aucun droit, c'est l'habilitation qui le fait."
          >
            <Champ
              key={generation}
              id="invitation-poste"
              name="intitulePoste"
              placeholder="Ingénieure d'affaires senior"
            />
          </ChampFormulaire>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <Bouton type="submit" variante="principal" disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
          Créer l&apos;utilisateur
        </Bouton>
        {invite ? (
          <p className="flex items-center gap-1.5 text-xs text-succes">
            <Check className="size-3.5" />
            {invite} est invité(e). Vous pouvez enchaîner.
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
