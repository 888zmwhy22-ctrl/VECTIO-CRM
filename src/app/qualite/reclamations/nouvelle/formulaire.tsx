"use client";

/**
 * Le formulaire de déclaration. Le pilote, l'auteur et le statut sont posés
 * par le service ; ce formulaire ne dit que ce qui s'est passé. Une fois
 * enregistrée, la réclamation s'ouvre pour qui pilote la qualité ; les autres
 * lisent qu'elle est transmise (lot 15).
 */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { GRAVITES_RECLAMATION, ORIGINES_RECLAMATION, TYPES_RECLAMATION } from "@/lib/referentiels";
import { LONGUEUR_MAX_TEXTE_QUALITE } from "@/lib/validations";
import { declarer } from "@/app/qualite/reclamations/actions";

/** La date du jour au format d'un `<input type="date">`, en heure locale. */
function aujourdhui(): string {
  const local = new Date();
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

export function FormulaireDeclaration({
  rattachement,
  origineProposee,
}: {
  rattachement: { compteId: string | null; missionId: string | null; candidatId: string | null } | null;
  origineProposee: string;
}) {
  const router = useRouter();
  const [resultat, agir] = useActionState(declarer, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  const saisi = (champ: string, defaut = "") => echec?.valeurs?.[champ] ?? defaut;
  const erreurs = (champ: string) => echec?.erreurs?.[champ];

  useEffect(() => {
    if (resultat?.succes && resultat.id) router.push(`/qualite/reclamations/${resultat.id}`);
  }, [resultat, router]);

  // Lot 15 : une réclamation transmise par qui ne pilote pas la qualité.
  if (resultat?.succes && !resultat.id && resultat.message) {
    return (
      <div role="status" className="px-5 py-6 text-sm">
        <p className="font-medium text-succes">{resultat.message}</p>
        <p className="mt-2 text-texte-doux">Vous pouvez fermer cette page.</p>
      </div>
    );
  }

  return (
    <form action={agir} className="space-y-5 px-5 py-5">
      {rattachement?.compteId ? <input type="hidden" name="compteId" value={rattachement.compteId} /> : null}
      {rattachement?.missionId ? <input type="hidden" name="missionId" value={rattachement.missionId} /> : null}
      {rattachement?.candidatId ? <input type="hidden" name="candidatId" value={rattachement.candidatId} /> : null}

      <div className="grid gap-5 sm:grid-cols-3">
        <ChampFormulaire id="type" libelle="Type" obligatoire erreurs={erreurs("type")}>
          <ListeChoix id="type" name="type" options={TYPES_RECLAMATION} valeurInitiale={saisi("type", "RECLAMATION")} />
        </ChampFormulaire>
        <ChampFormulaire id="origine" libelle="Origine" obligatoire erreurs={erreurs("origine")}>
          <ListeChoix id="origine" name="origine" options={ORIGINES_RECLAMATION} valeurInitiale={saisi("origine", origineProposee)} />
        </ChampFormulaire>
        <ChampFormulaire id="gravite" libelle="Gravité" obligatoire erreurs={erreurs("gravite")}>
          <ListeChoix id="gravite" name="gravite" options={GRAVITES_RECLAMATION} valeurInitiale={saisi("gravite", "MINEURE")} />
        </ChampFormulaire>
      </div>

      <ChampFormulaire id="titre" libelle="En quelques mots" obligatoire erreurs={erreurs("titre")}>
        <Champ id="titre" name="titre" maxLength={160} defaultValue={saisi("titre")} required />
      </ChampFormulaire>

      <ChampFormulaire
        id="description"
        libelle="Ce qui s'est passé"
        obligatoire
        aide="Les faits, tels qu'ils ont été rapportés ou constatés. Aucune donnée de santé ni d'appréciation sur la vie privée de quiconque."
        erreurs={erreurs("description")}
      >
        <ZoneTexte id="description" name="description" rows={5} maxLength={LONGUEUR_MAX_TEXTE_QUALITE} defaultValue={saisi("description")} required />
      </ChampFormulaire>

      <ChampFormulaire id="constateeLe" libelle="Date des faits" obligatoire erreurs={erreurs("constateeLe")}>
        <Champ id="constateeLe" name="constateeLe" type="date" max={aujourdhui()} defaultValue={saisi("constateeLe", aujourdhui())} required className="sm:max-w-xs" />
      </ChampFormulaire>

      {echec ? (
        <p role="alert" className="text-sm text-danger">
          {echec.message}
        </p>
      ) : null}

      <BoutonEnvoyer />
    </form>
  );
}

function BoutonEnvoyer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? "Enregistrement…" : "Inscrire au registre"}
    </Bouton>
  );
}
