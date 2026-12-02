"use client";

/**
 * =============================================================================
 *  Attribuer des comptes (lot 9b)
 * =============================================================================
 *  UN SEUL FORMULAIRE POUR LES DEUX PORTES : la fiche d'un compte, et la
 *  sélection multiple de la liste. C'est le même geste, et le service qui le
 *  rend ne fait pas la différence — `attribuerComptes` reçoit une liste, qu'on
 *  lui en donne un ou quarante. Deux composants auraient divergé au premier
 *  correctif, et c'est précisément sur ce chemin-là qu'un écart ne se voit
 *  pas : on ne s'étonne jamais de ne PAS voir une case à cocher.
 *
 *  CE QU'IL NE DÉCIDE PAS : qui peut attribuer, à qui, et ce qui suit le
 *  compte. L'écran ne propose que les collaborateurs du périmètre, mais c'est
 *  le SERVICE qui refuse (règle 15) — une liste déroulante n'interdit rien,
 *  une requête POST se fabrique à la main.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserRoundCog, X } from "lucide-react";
import { Flottant } from "@/components/ui/flottant";
import { Bouton, Libelle } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { attribuerComptes } from "@/app/comptes/actions";
import type { ResultatAction } from "@/lib/validations";
import { ListeManques, cleDuManque } from "@/components/manques/liste-manques";

export function FormulaireAttribution({
  compteIds,
  collaborateurs,
  /** Ce qu'on est en train d'attribuer, dit à la personne avant qu'elle valide. */
  resume,
  fermer,
}: {
  compteIds: readonly string[];
  collaborateurs: readonly OptionSimple[];
  resume: string;
  fermer: () => void;
}) {
  const router = useRouter();
  const [etat, agir, enCours] = useActionState(attribuerComptes, null);
  // Les accès partagés déjà donnés dans cette fenêtre (lot « Blocages
  // d'administration ») : la ligne se coche, le compte ne bouge pas.
  const [leves, setLeves] = useState<ReadonlySet<string>>(new Set());

  // LA CONFIRMATION SE DÉDUIT DU RÉSULTAT, elle ne se recopie pas dans un
  // état : un `setState` dans un effet ajoute une passe de rendu et un état
  // de plus à tenir d'accord avec le premier. L'effet ne garde que ce qui est
  // vraiment un effet — relire les écrans que l'attribution vient de changer.
  const reussite = etat?.succes === true ? etat : null;

  useEffect(() => {
    if (etat?.succes) router.refresh();
  }, [etat, router]);

  if (reussite) {
    return (
      <div className="w-[22rem] rounded-lg border border-bordure bg-surface-basse p-4 text-left">
        <p className="flex items-start gap-2 text-xs leading-relaxed text-texte">
          <Check className="mt-0.5 size-4 shrink-0 text-succes" />
          {reussite.message ?? "Attribution enregistrée."}
        </p>
        <Bouton
          type="button"
          taille="sm"
          onClick={fermer}
          className="mt-3 w-full"
        >
          Fermer
        </Bouton>
      </div>
    );
  }

  return (
    <form
      action={agir}
      onKeyDown={(evenement) => {
        if (evenement.key === "Escape") fermer();
      }}
      className="w-[22rem] rounded-lg border border-bordure bg-surface-basse p-4 text-left"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-texte">Attribuer</p>
          <p className="mt-0.5 text-xs text-texte-doux">{resume}</p>
        </div>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer"
          className="rounded p-0.5 text-texte-faible transition-colors hover:text-texte"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Les identifiants voyagent en champs cachés : le service reçoit une
          liste, qu'il s'agisse d'un compte ou de quarante. */}
      {compteIds.map((compteId) => (
        <input key={compteId} type="hidden" name="compteIds" value={compteId} />
      ))}

      {etat && !etat.succes ? (
        <p
          role="alert"
          className="mb-3 rounded-md border border-danger/30 bg-danger-doux px-2 py-1.5 text-xs leading-relaxed text-danger"
        >
          {etat.message}
        </p>
      ) : null}
      {etat && !etat.succes && etat.manques?.length ? (
        <ListeManques
          className="mb-3"
          titre="Plutôt que de déplacer le compte :"
          manques={etat.manques}
          cleAction="attribuer-comptes"
          leves={leves}
          surLeve={(leve) => setLeves((avant) => new Set([...avant, cleDuManque(leve)]))}
        />
      ) : null}

      <Libelle obligatoire>Qui reprend ces comptes</Libelle>
      <ListeChoix
        name="proprietaireId"
        aria-label="Collaborateur qui reprend ces comptes"
        options={optionsDeFiches(collaborateurs)}
        // La liste est bornée au périmètre : on ne confie pas un portefeuille
        // là où l'on ne pourrait plus le reprendre.
        messageVide="Personne dans votre équipe ne peut reprendre ces comptes."
        placeholder="Choisir un collaborateur…"
        className="mb-3 w-full"
      />

      <label className="mb-4 flex items-start gap-2 text-xs leading-relaxed text-texte-doux">
        <input
          type="checkbox"
          name="avecContacts"
          defaultChecked
          className="mt-0.5 size-3.5 shrink-0 accent-marque"
        />
        <span>
          Attribuer aussi les contacts de ces comptes.
          <span className="block text-texte-faible">
            Un compte dont les interlocuteurs restent ailleurs est coupé en deux.
          </span>
        </span>
      </label>

      <Bouton
        type="submit"
        variante="principal"
        taille="sm"
        disabled={enCours || collaborateurs.length === 0}
        className="w-full"
      >
        {enCours ? <Loader2 className="size-3.5 animate-spin" /> : "Attribuer"}
      </Bouton>
    </form>
  );
}

/**
 * Le bouton « Attribuer » d'une FICHE compte, et le panneau qu'il ouvre.
 */
export function BoutonAttribution({
  compteId,
  nom,
  collaborateurs,
}: {
  compteId: string;
  nom: string;
  collaborateurs: readonly OptionSimple[];
}) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative">
      <Bouton
        ref={bouton}
        type="button"
        onClick={() => setOuvert((etait) => !etait)}
        aria-expanded={ouvert}
        // L'intitulé accessible COMMENCE par le texte visible (« Attribuer »),
        // comme le veut la règle du « nom accessible » : une commande vocale
        // qui dit ce qu'on lit doit fonctionner. La suite précise sur quoi il
        // porte — « Attribuer » seul, lu hors contexte, n'a pas d'objet.
        aria-label={`Attribuer ${nom} à quelqu'un de votre équipe`}
      >
        <UserRoundCog className="size-4" />
        Attribuer
      </Bouton>
      {ouvert ? (
        // Dans le portail partagé (règle 28) : la ligne « Propriétaire » vit
        // dans une carte, qui rognait le panneau. Il se ferme au clic
        // ailleurs et à Échap — sauf dans la liste de collaborateurs qu'il
        // contient, ouverte après lui.
        <Flottant
          ancre={bouton}
          alignement="fin"
          largeurDuBouton={false}
          surFermeture={() => setOuvert(false)}
          className="overflow-y-auto"
        >
          <FormulaireAttribution
            compteIds={[compteId]}
            collaborateurs={collaborateurs}
            resume={nom}
            fermer={() => setOuvert(false)}
          />
        </Flottant>
      ) : null}
    </div>
  );
}

export type { ResultatAction };
