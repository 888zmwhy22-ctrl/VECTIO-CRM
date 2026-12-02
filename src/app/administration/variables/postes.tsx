"use client";

/**
 * =============================================================================
 *  Les postes : renommer, ajouter, archiver (lot « Variable »)
 * =============================================================================
 *  Le CODE d'un poste ne change jamais (règle 14) : il est monté ici en
 *  lecture seule, à côté du libellé qu'on renomme.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { changerArchivagePoste, creerPoste, modifierPoste } from "@/app/administration/variables/actions";
import type { PosteAffiche } from "@/lib/services/postes";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";

export function SectionPostes({ postes }: { postes: PosteAffiche[] }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);

  function executer(appel: () => Promise<{ succes: boolean; message?: string; manques?: ManqueAffiche[] }>) {
    setMessage(null);
    setManques([]);
    demarrer(async () => {
      const resultat = await appel();
      if (!resultat.succes) setMessage(resultat.message ?? "L'opération a échoué.");
      if (!resultat.succes) setManques(resultat.manques ?? []);
      router.refresh();
    });
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Postes"
        sousTitre="Comment chacun est payé — distinct de l'habilitation, qui dit ce qu'on peut faire. Un poste occupé ne s'archive pas."
      />
      <ul className="divide-y divide-bordure">
        {postes.map((poste) => (
          <li key={poste.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <form
              action={(donnees) => executer(() => modifierPoste(poste.id, donnees))}
              className="flex flex-wrap items-center gap-2"
            >
              <Champ
                name="libelle"
                defaultValue={poste.libelle}
                aria-label={`Libellé du poste ${poste.code}`}
                className="h-8 w-64 text-xs"
                disabled={poste.archive}
                required
              />
              <Champ
                name="ordre"
                type="number"
                defaultValue={poste.ordre}
                aria-label="Ordre d'affichage"
                className="h-8 w-20 text-xs"
                disabled={poste.archive}
              />
              <Bouton type="submit" taille="sm" disabled={enCours || poste.archive}>
                Renommer
              </Bouton>
            </form>
            <span className="text-xs text-texte-faible">{poste.code}</span>
            <span className="text-xs text-texte-doux">
              {poste.occupants} {poste.occupants > 1 ? "personnes" : "personne"} aujourd&apos;hui
            </span>
            {poste.archive ? <Badge ton="neutre">Archivé</Badge> : null}
            <Bouton
              type="button"
              taille="sm"
              variante="fantome"
              disabled={enCours}
              onClick={() => executer(() => changerArchivagePoste(poste.id, !poste.archive))}
              className="ml-auto"
            >
              {poste.archive ? "Restaurer" : "Archiver"}
            </Bouton>
          </li>
        ))}
      </ul>
      <form
        action={(donnees) => executer(() => creerPoste(donnees))}
        className="flex flex-wrap items-center gap-2 border-t border-bordure px-5 py-3"
      >
        <Champ name="code" placeholder="CODE_DU_POSTE" aria-label="Code du nouveau poste" className="h-8 w-56 text-xs" required />
        <Champ name="libelle" placeholder="Libellé" aria-label="Libellé du nouveau poste" className="h-8 w-56 text-xs" required />
        <Bouton type="submit" taille="sm" disabled={enCours}>
          Ajouter un poste
        </Bouton>
      </form>
      {message ? (
        <p role="alert" className="border-t border-bordure px-5 py-2.5 text-xs text-danger">
          {message}
        </p>
      ) : null}
      {manques.length > 0 ? (
        <ListeManques className="mx-5 mb-4" titre="D'abord :" manques={manques} cleAction="archiver-poste" surLeve={() => undefined} />
      ) : null}
    </Carte>
  );
}
