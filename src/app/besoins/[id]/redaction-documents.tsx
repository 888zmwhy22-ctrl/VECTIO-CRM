"use client";

/**
 * =============================================================================
 *  Les passages libres de la PTF et de l'ordre de mission (09/12/2026)
 * =============================================================================
 *  Rédigés UNE FOIS par Claude depuis le besoin (case d'Administration › IA),
 *  puis corrigés à la main par qui peut modifier le besoin ; ou écrits à la
 *  main sans Claude. Une formulation interdite (délit de marchandage,
 *  docs/GUIDE_DOCUMENTS.md) est refusée par le service, qui la nomme.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Bouton, ZoneTexte } from "@/components/ui/primitives";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { enregistrerRedactionDocuments, redigerDocumentsAvecClaude } from "@/app/besoins/actions";

type Redaction = { contexte: string; objectifs: string; methodologie: string | null; objetMission: string };

export function RedactionDocuments({
  besoinId,
  redaction,
  telQueRedige,
  claudeDisponible,
  peutModifier,
}: {
  besoinId: string;
  redaction: Redaction | null;
  telQueRedige: boolean;
  claudeDisponible: boolean;
  peutModifier: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [edition, setEdition] = useState(false);
  const [erreur, setErreur] = useState<{ message: string; erreurs?: Record<string, string[]> } | null>(null);

  function rediger() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await redigerDocumentsAvecClaude(besoinId);
      if (!resultat.succes) setErreur({ message: resultat.message });
      router.refresh();
    });
  }

  function enregistrer(donnees: FormData) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await enregistrerRedactionDocuments(besoinId, donnees);
      if (!resultat.succes) {
        setErreur({ message: resultat.message, erreurs: resultat.erreurs });
        return;
      }
      setEdition(false);
      router.refresh();
    });
  }

  if (edition && peutModifier) {
    return (
      <form action={enregistrer} className="flex flex-col gap-3 p-5" data-redaction-edition>
        {erreur ? <AlerteFormulaire message={erreur.message} erreurs={erreur.erreurs} /> : null}
        <ChampFormulaire id="contexte" libelle="1.1 Contexte (PTF)" obligatoire erreurs={erreur?.erreurs?.contexte}>
          <ZoneTexte id="contexte" name="contexte" rows={4} defaultValue={redaction?.contexte ?? ""} />
        </ChampFormulaire>
        <ChampFormulaire id="objectifs" libelle="1.2 Objectifs (PTF)" obligatoire erreurs={erreur?.erreurs?.objectifs}>
          <ZoneTexte id="objectifs" name="objectifs" rows={4} defaultValue={redaction?.objectifs ?? ""} />
        </ChampFormulaire>
        <ChampFormulaire id="methodologie" libelle="Méthodologie (PTF, facultative)" erreurs={erreur?.erreurs?.methodologie}>
          <ZoneTexte id="methodologie" name="methodologie" rows={3} defaultValue={redaction?.methodologie ?? ""} />
        </ChampFormulaire>
        <ChampFormulaire id="objetMission" libelle="Objet de la mission (ordre de mission)" obligatoire erreurs={erreur?.erreurs?.objetMission}>
          <ZoneTexte id="objetMission" name="objetMission" rows={4} defaultValue={redaction?.objetMission ?? ""} />
        </ChampFormulaire>
        <div className="flex gap-2">
          <Bouton type="submit" variante="principal" taille="sm" disabled={enCours}>
            {enCours ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
            Enregistrer
          </Bouton>
          <Bouton type="button" variante="fantome" taille="sm" onClick={() => setEdition(false)}>
            Annuler
          </Bouton>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-5 text-sm" data-redaction-documents>
      {redaction ? (
        <dl className="flex flex-col gap-2">
          {(
            [
              ["1.1 Contexte", redaction.contexte],
              ["1.2 Objectifs", redaction.objectifs],
              ["Méthodologie", redaction.methodologie],
              ["Objet de la mission", redaction.objetMission],
            ] as const
          ).map(([libelle, texte]) =>
            texte ? (
              <div key={libelle}>
                <dt className="text-xs font-medium text-texte-doux">{libelle}</dt>
                <dd className="whitespace-pre-line text-texte">{texte}</dd>
              </div>
            ) : null,
          )}
          <p className="text-xs text-texte-doux">{telQueRedige ? "Rédigé par Claude, non retouché." : "Relu et corrigé."}</p>
        </dl>
      ) : (
        <p className="text-texte-doux">
          Rien n&apos;est encore rédigé : la PTF et l&apos;ordre de mission imprimeront « [à compléter] » à ces endroits.
        </p>
      )}
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur.message}
        </p>
      ) : null}
      {peutModifier ? (
        <div className="flex flex-wrap gap-2">
          {!redaction && claudeDisponible ? (
            <Bouton type="button" variante="principal" taille="sm" disabled={enCours} onClick={rediger} data-rediger-claude>
              {enCours ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Sparkles className="mr-1.5 size-3.5" />}
              Rédiger avec Claude
            </Bouton>
          ) : null}
          <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setEdition(true)}>
            {redaction ? "Corriger" : "Écrire à la main"}
          </Bouton>
        </div>
      ) : null}
    </div>
  );
}
