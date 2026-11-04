"use client";

/**
 * =============================================================================
 *  Une ligne modifiable de l'écran d'administration
 * =============================================================================
 *  Chaque ligne est son propre formulaire : on change une habilitation et on
 *  enregistre, sans toucher aux autres. Un formulaire unique pour toute la
 *  liste obligerait à relire dix lignes pour comprendre ce qu'on a modifié.
 *
 *  LES HABILITATIONS QU'ON NE PORTE PAS SOI-MÊME SONT GRISÉES (garde-fou du
 *  service) : on ne donne pas ce qu'on n'a pas. Griser ne protège rien — le
 *  service revérifie (règle 15) — mais afficher une option qui sera refusée
 *  fait perdre la saisie pour rien.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ, Selecteur } from "@/components/ui/primitives";
import { Td, LigneTableau } from "@/components/ui/tableau";
import { formaterDateHeure } from "@/lib/utils";
import { enregistrerUtilisateur } from "@/app/administration/utilisateurs/actions";

export type UtilisateurAffiche = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  habilitationId: string | null;
  habilitationNom: string;
  intitulePoste: string | null;
  actif: boolean;
  derniereConnexionLe: string | null;
};

export function LigneUtilisateur({
  utilisateur,
  estMoi,
  habilitations,
  rattachement,
}: {
  utilisateur: UtilisateurAffiche;
  estMoi: boolean;
  /** Les habilitations ouvertes, lues en base : ce sont des DONNÉES (lot 8). */
  habilitations: { id: string; nom: string; attribuable: boolean }[];
  /** Affiché seulement : il se change dans l'organigramme (cycles). */
  rattachement: { responsable: string | null; agence: string | null };
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerUtilisateur(utilisateur.id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <LigneTableau className={utilisateur.actif ? undefined : "opacity-60"}>
      <Td>
        <p className="font-medium">{utilisateur.email}</p>
        {estMoi ? <p className="text-[11px] text-texte-faible">C&apos;est vous</p> : null}
        {!utilisateur.habilitationId && utilisateur.actif ? (
          <p className="mt-1 text-[11px] text-attention">Aucun accès</p>
        ) : null}
        {!utilisateur.actif ? (
          <p className="mt-1 text-[11px] leading-relaxed text-texte-faible">
            Désactivé. Son portefeuille reste à son nom : la réattribution se fait
            dans l&apos;organigramme.
          </p>
        ) : null}
        {erreur ? (
          <p role="alert" className="mt-1 text-[11px] text-danger">
            {erreur}
          </p>
        ) : null}
      </Td>
      <Td>
        <form action={soumettre} className="flex flex-wrap items-center gap-2">
          <Champ
            name="prenom"
            defaultValue={utilisateur.prenom}
            aria-label="Prénom"
            className="h-8 w-28 text-xs"
            required
          />
          <Champ
            name="nom"
            defaultValue={utilisateur.nom}
            aria-label="Nom"
            className="h-8 w-32 text-xs"
            required
          />
          <Champ
            name="intitulePoste"
            defaultValue={utilisateur.intitulePoste ?? ""}
            aria-label="Intitulé de poste"
            placeholder="Intitulé de poste"
            className="h-8 w-48 text-xs"
          />
          <Selecteur
            name="habilitationId"
            defaultValue={utilisateur.habilitationId ?? ""}
            aria-label="Habilitation"
            className="h-8 w-52 text-xs"
          >
            <option value="">Aucune — aucun accès</option>
            {habilitations.map((habilitation) => (
              <option
                key={habilitation.id}
                value={habilitation.id}
                // Sauf la sienne : la retirer du menu la ferait disparaître au
                // premier enregistrement (voir les pièges connus).
                disabled={
                  !habilitation.attribuable && habilitation.id !== utilisateur.habilitationId
                }
              >
                {habilitation.nom}
              </option>
            ))}
          </Selecteur>
          <label className="flex items-center gap-1.5 text-xs text-texte-doux">
            <input
              type="checkbox"
              name="actif"
              defaultChecked={utilisateur.actif}
              className="size-3.5 accent-marque"
            />
            Actif
          </label>
          <Bouton type="submit" disabled={enCours} className="h-8 px-3 text-xs">
            {enCours ? (
              <Loader2 className="size-3 animate-spin" />
            ) : enregistre ? (
              <Check className="size-3" />
            ) : null}
            Enregistrer
          </Bouton>
        </form>
      </Td>
      <Td className="text-xs text-texte-doux">
        <p>{rattachement.agence ?? "Aucune agence"}</p>
        <p className="text-[11px] text-texte-faible">
          {rattachement.responsable
            ? `sous ${rattachement.responsable}`
            : "sans responsable"}
        </p>
      </Td>
      <Td className="whitespace-nowrap text-xs text-texte-doux">
        {utilisateur.derniereConnexionLe
          ? formaterDateHeure(utilisateur.derniereConnexionLe)
          : "Jamais"}
      </Td>
    </LigneTableau>
  );
}
