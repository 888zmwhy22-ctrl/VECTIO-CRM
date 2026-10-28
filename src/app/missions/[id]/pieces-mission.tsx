"use client";

/**
 * =============================================================================
 *  Pièces jointes d'une mission
 * =============================================================================
 *  DEUX TYPES SEULEMENT, et non les sept du dossier candidat : un ordre de
 *  mission et un avenant appartiennent à LA MISSION, tandis qu'un CV, un
 *  contrat de travail ou un titre de séjour appartiennent à la personne et se
 *  déposent sur sa fiche. Offrir les sept ici inviterait à ranger un titre de
 *  séjour sous une mission, où personne n'irait le chercher.
 *
 *  Le consultant n'est pas un champ : c'est celui de la mission. Le service
 *  refuse de toute façon un document dont la mission concerne quelqu'un
 *  d'autre — « Cette mission concerne un autre consultant ».
 * =============================================================================
 */

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Paperclip } from "lucide-react";
import { Bouton, Selecteur } from "@/components/ui/primitives";
import { deposerPieceDeMission } from "@/app/missions/actions";

/** Les pièces qui appartiennent à une mission, pas au dossier de la personne. */
const TYPES_DE_MISSION = [
  { valeur: "ORDRE_MISSION", libelle: "Ordre de mission" },
  { valeur: "AVENANT", libelle: "Avenant" },
] as const;

export function FormulairePieceMission({
  missionId,
  candidatId,
  typeParDefaut = "ORDRE_MISSION",
}: {
  missionId: string;
  candidatId: string;
  /** « Avenant » une fois la mission démarrée : l'ordre de mission est déjà là. */
  typeParDefaut?: string;
}) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, envoyer] = useActionState(
    deposerPieceDeMission.bind(null, missionId, candidatId),
    null,
  );

  useEffect(() => {
    if (etat?.succes) {
      formulaire.current?.reset();
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form
      ref={formulaire}
      action={envoyer}
      className="space-y-2 border-t border-bordure px-5 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Selecteur
          aria-label="Type de pièce"
          name="type"
          defaultValue={typeParDefaut}
          className="h-8 w-44 text-xs"
        >
          {TYPES_DE_MISSION.map((entree) => (
            <option key={entree.valeur} value={entree.valeur}>
              {entree.libelle}
            </option>
          ))}
        </Selecteur>
        <input
          type="file"
          name="fichier"
          required
          accept=".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png"
          aria-label="Fichier"
          className="min-w-0 flex-1 text-xs text-texte-doux file:mr-2 file:rounded file:border-0 file:bg-surface-haute file:px-2 file:py-1 file:text-xs file:text-texte"
        />
        <BoutonDepot />
      </div>
      <p className="text-[11px] text-texte-faible">
        PDF, Word, OpenDocument ou image — 10 Mo au plus. La pièce reste dans le dossier du
        consultant : c&apos;est de là qu&apos;une anonymisation RGPD l&apos;effacera.
      </p>
      {etat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}

function BoutonDepot() {
  const { pending } = useFormStatus();

  return (
    <Bouton type="submit" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
      Joindre
    </Bouton>
  );
}
