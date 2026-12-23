"use client";

/**
 * Les gestes d'un recrutement chez un client (23/12/2026) : conclure
 * (recruté — salaire et pourcentage de fees), abandonner, archiver. Chaque
 * geste repart par son service, qui revérifie tout.
 */

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire, AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { abandonnerRecrutement, archiverRecrutement, conclureRecrutement } from "@/app/besoins/recrutements/actions";

export function ConclusionRecrutement({ id, aujourdhui }: { id: string; aujourdhui: string }) {
  const [etat, envoyer, enCours] = useActionState(conclureRecrutement.bind(null, id), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="space-y-4" data-conclusion-recrutement="">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <ChampFormulaire id="salaireRecruteCentimes" libelle="Salaire d'embauche" obligatoire erreurs={erreurs?.salaireRecruteCentimes}>
          <ChampSalaire name="salaireRecruteCentimes" id="salaireRecruteCentimes" compact />
        </ChampFormulaire>
        <ChampFormulaire id="pourcentageFeesCentiemes" libelle="Fees (%)" obligatoire aide="« 20 » ou « 18,5 »." erreurs={erreurs?.pourcentageFeesCentiemes}>
          <Champ id="pourcentageFeesCentiemes" name="pourcentageFeesCentiemes" inputMode="decimal" placeholder="20" />
        </ChampFormulaire>
        <ChampFormulaire id="recruteLe" libelle="Recruté le" erreurs={erreurs?.recruteLe}>
          <Champ id="recruteLe" name="recruteLe" type="date" defaultValue={aujourdhui} max={aujourdhui} />
        </ChampFormulaire>
      </div>
      <p className="text-xs text-texte-doux">Fee = salaire × pourcentage, payé en une fois : il compte en « CA recrutement », jamais dans le CA des missions. Aucune mission n&apos;est créée.</p>
      <Bouton type="submit" variante="principal" disabled={enCours}>{enCours ? "Enregistrement…" : "Recruté chez le client"}</Bouton>
    </form>
  );
}

export function AbandonEtArchivage({ id, enCours: ouvert, archive }: { id: string; enCours: boolean; archive: boolean }) {
  const router = useRouter();
  const [motif, setMotif] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [attente, demarrer] = useTransition();
  const agir = (geste: () => Promise<{ succes: true } | { succes: false; message: string }>) =>
    demarrer(async () => {
      const resultat = await geste();
      if (!resultat.succes) setMessage(resultat.message);
      else {
        setMessage(null);
        router.refresh();
      }
    });
  return (
    <div className="space-y-3">
      {message ? <p className="text-sm text-danger">{message}</p> : null}
      {ouvert && !archive ? (
        <div className="flex flex-wrap items-end gap-2">
          <Champ aria-label="Motif d'abandon (facultatif)" placeholder="Motif (facultatif)" value={motif} onChange={(e) => setMotif(e.target.value)} className="max-w-xs" />
          <Bouton variante="secondaire" disabled={attente} onClick={() => agir(() => abandonnerRecrutement(id, motif))}>
            Abandonner
          </Bouton>
        </div>
      ) : null}
      <Bouton variante="secondaire" disabled={attente} onClick={() => agir(() => archiverRecrutement(id, !archive))}>
        {archive ? "Restaurer" : "Archiver"}
      </Bouton>
    </div>
  );
}
