"use client";

/**
 * LES SOCIÉTÉS D'UN CONTACT (11/12/2026) : un contact appartient à une OU
 * PLUSIEURS sociétés du groupe, et c'est par elles qu'il se voit. Sur la
 * fiche, dans Comptes & contacts, une liste ou le Mode appel, la même liste à
 * choix multiple (règle 28) les change d'un geste.
 *
 * L'écran ne décide rien (règle 15) : une société que l'on ne porte pas est
 * proposée GRISÉE (on ne l'ajoute pas), et la retirer est refusée par le
 * service, dont le message s'affiche. Une case qui ne s'ouvre pas — « voir
 * comme », fiche archivée, hors du droit de modifier — montre les sociétés
 * en badges, au ton neutre : une entité ne se colore jamais (pièges connus).
 *
 * INSTANTANÉ (règle 78) : la sélection anticipée vit le temps de l'envoi
 * (`useOptimistic`), puis c'est la base qui parle ; un refus la fait tomber
 * d'elle-même, avec son message.
 */

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Badge } from "@/components/ui/badge";
import { modifierSocietesContactSurPlace } from "@/app/contacts/actions";
import { cn } from "@/lib/utils";

export type ChoixSociete = { code: string; nom: string; modifiable: boolean };

export function SocietesContact({
  contactId,
  societes,
  choix,
  modifiable,
  libelle,
  compact = false,
}: {
  contactId: string;
  /** Les codes actuels, tels que la base les rend. */
  societes: readonly string[];
  /** Toutes les sociétés proposables, et celles que l'on porte. */
  choix: readonly ChoixSociete[];
  /** Le droit de modifier la fiche (`fichesModifiables`), décidé au serveur. */
  modifiable: boolean;
  /** Le nom accessible de la liste (« Sociétés de Jeanne Martin »). */
  libelle: string;
  /** Dans une case de tableau : plus étroit. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [affichees, anticiper] = useOptimistic<readonly string[], readonly string[]>(societes, (_, suivantes) => suivantes);
  const nomDe = (code: string) => choix.find((societe) => societe.code === code)?.nom ?? code;

  if (!modifiable) {
    return (
      <span className="inline-flex flex-wrap gap-1" data-societes-contact={[...societes].sort().join(",")}>
        {societes.length === 0 ? (
          <span className="text-xs text-texte-faible">Aucune</span>
        ) : (
          societes.map((code) => (
            <Badge key={code} petit>
              {nomDe(code)}
            </Badge>
          ))
        )}
      </span>
    );
  }

  function changer(suivantes: string[]) {
    if (enCours) return;
    setErreur(null);
    demarrer(async () => {
      anticiper(suivantes);
      const resultat = await modifierSocietesContactSurPlace(contactId, suivantes);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div
      className={cn("min-w-0", compact ? "w-[11rem]" : "w-full max-w-[18rem]")}
      data-societes-contact={[...societes].sort().join(",")}
      data-societes-modifiables=""
    >
      <div className="flex items-center gap-1.5">
        <ListeChoix
          multiple
          aria-label={libelle}
          options={choix.map((societe) => ({
            valeur: societe.code,
            libelle: societe.nom,
            desactive: !societe.modifiable,
            aide: societe.modifiable ? undefined : "Vous n'êtes pas rattaché à cette société",
          }))}
          valeur={affichees}
          surChangement={changer}
          desactive={enCours}
          placeholder="Choisir une société"
          messageErreur={erreur ?? undefined}
          className="min-w-0 flex-1"
        />
        {enCours ? <Loader2 aria-label="Enregistrement en cours" className="size-3.5 shrink-0 animate-spin text-texte-faible" /> : null}
      </div>
    </div>
  );
}
