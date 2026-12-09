"use client";

/**
 * Les formulaires des registres qualité (09/12/2026). Chacun repasse par son
 * service (`registres-qualite.ts`), qui exige `QUALITE_PILOTER` et journalise.
 * Les pièces restent dans SharePoint : on n'en garde qu'un lien.
 */

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  ajouterDecision,
  changerStatutDecision,
  enregistrerAudit,
  enregistrerEnquete,
  enregistrerReunion,
  enregistrerRisques,
} from "@/app/qualite/indicateurs/actions";
import { STATUTS_DECISION_QUALITE, TYPES_ENQUETE_INTERNE, TYPES_REUNION_QUALITE } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";

type Option = { valeur: string; libelle: string };
type Action = (etat: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;

function aujourdhui() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Un bouton « + … » qui déplie un formulaire, et le replie après succès. */
function Depliable({ libelle, action, children, cle }: { libelle: string; action: Action; children: (erreurs: Record<string, string[]> | undefined) => ReactNode; cle: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer, enCours] = useActionState(async (precedent: ResultatAction | null, donnees: FormData) => {
    const resultat = await action(precedent, donnees);
    if (resultat.succes) setOuvert(false);
    return resultat;
  }, null);
  if (!ouvert) {
    return (
      <div className="px-5 py-3">
        <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)} data-ouvrir-registre={cle}>
          <Plus className="size-4" />
          {libelle}
        </Bouton>
      </div>
    );
  }
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  return (
    <form action={envoyer} className="space-y-4 border-t border-bordure px-5 py-4" data-formulaire-registre={cle}>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">{children(erreurs)}</div>
      <div className="flex gap-2">
        <Bouton type="submit" taille="sm" disabled={enCours}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </Bouton>
        <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
          Annuler
        </Bouton>
      </div>
    </form>
  );
}

const Lien = ({ erreurs }: { erreurs?: Record<string, string[]> }) => (
  <ChampFormulaire id="lienSharePoint" libelle="Lien SharePoint" aide="La pièce reste dans SharePoint." erreurs={erreurs?.lienSharePoint} className="sm:col-span-2">
    <Champ id="lienSharePoint" name="lienSharePoint" type="url" placeholder="https://…sharepoint.com/…" />
  </ChampFormulaire>
);

export function FormulaireEnquete({ societes }: { societes: Option[] }) {
  return (
    <Depliable libelle="Saisir une enquête" action={enregistrerEnquete} cle="enquete">
      {(erreurs) => (
        <>
          <ChampFormulaire id="type" libelle="Enquête" obligatoire erreurs={erreurs?.type}>
            <ListeChoix id="type" name="type" options={TYPES_ENQUETE_INTERNE} valeurInitiale="COLLABORATEURS" />
          </ChampFormulaire>
          <ChampFormulaire id="societe" libelle="Société" obligatoire erreurs={erreurs?.societe}>
            <ListeChoix id="societe" name="societe" options={societes} valeurInitiale={societes[0]?.valeur ?? ""} />
          </ChampFormulaire>
          <ChampFormulaire id="realiseeLe" libelle="Date" obligatoire erreurs={erreurs?.realiseeLe}>
            <Champ id="realiseeLe" name="realiseeLe" type="date" defaultValue={aujourdhui()} required />
          </ChampFormulaire>
          <ChampFormulaire id="note" libelle="Note moyenne" obligatoire aide="Sur 5 (collaborateurs) ou sur 10 (système qualité)." erreurs={erreurs?.note}>
            <Champ id="note" name="note" inputMode="decimal" required placeholder="4,2" />
          </ChampFormulaire>
          <ChampFormulaire id="repondants" libelle="Répondants" obligatoire erreurs={erreurs?.repondants}>
            <Champ id="repondants" name="repondants" type="number" min={0} required />
          </ChampFormulaire>
          <Lien erreurs={erreurs} />
        </>
      )}
    </Depliable>
  );
}

export function FormulaireReunion({ personnes }: { personnes: Option[] }) {
  return (
    <Depliable libelle="Saisir une réunion" action={enregistrerReunion} cle="reunion">
      {(erreurs) => (
        <>
          <ChampFormulaire id="type" libelle="Réunion" obligatoire erreurs={erreurs?.type}>
            <ListeChoix id="type" name="type" options={TYPES_REUNION_QUALITE} valeurInitiale="PILOTAGE" />
          </ChampFormulaire>
          <ChampFormulaire id="tenueLe" libelle="Tenue le" obligatoire erreurs={erreurs?.tenueLe}>
            <Champ id="tenueLe" name="tenueLe" type="date" defaultValue={aujourdhui()} required />
          </ChampFormulaire>
          <ChampFormulaire id="participants" libelle="Participants" erreurs={erreurs?.participants} className="sm:col-span-2">
            <ListeChoix id="participants" name="participants" multiple options={personnes} />
          </ChampFormulaire>
          <ChampFormulaire id="compteRendu" libelle="Compte rendu et décisions" erreurs={erreurs?.compteRendu} className="sm:col-span-2">
            <ZoneTexte id="compteRendu" name="compteRendu" rows={4} />
          </ChampFormulaire>
          <Lien erreurs={erreurs} />
        </>
      )}
    </Depliable>
  );
}

export function FormulaireDecision({ reunionId, personnes }: { reunionId: string; personnes: Option[] }) {
  return (
    <Depliable libelle="Ajouter une décision" action={ajouterDecision} cle={`decision-${reunionId}`}>
      {(erreurs) => (
        <>
          <input type="hidden" name="reunionId" value={reunionId} />
          <ChampFormulaire id="libelle" libelle="Décision" obligatoire erreurs={erreurs?.libelle} className="sm:col-span-2">
            <Champ id="libelle" name="libelle" maxLength={500} required />
          </ChampFormulaire>
          <ChampFormulaire id="responsableId" libelle="Responsable" erreurs={erreurs?.responsableId}>
            <ListeChoix id="responsableId" name="responsableId" options={personnes} libelleVide="À désigner" />
          </ChampFormulaire>
          <ChampFormulaire id="echeanceLe" libelle="Échéance" obligatoire erreurs={erreurs?.echeanceLe}>
            <Champ id="echeanceLe" name="echeanceLe" type="date" required />
          </ChampFormulaire>
        </>
      )}
    </Depliable>
  );
}

export function StatutDecision({ id, statut, modifiable }: { id: string; statut: string; modifiable: boolean }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  if (!modifiable) return <span className="text-xs text-texte-doux">{STATUTS_DECISION_QUALITE.find((s) => s.valeur === statut)?.libelle ?? statut}</span>;
  return (
    <div className="w-40 space-y-1">
      <ListeChoix
        id={`statut-${id}`}
        aria-label="Statut de la décision"
        options={STATUTS_DECISION_QUALITE}
        valeur={statut}
        surChangement={(nouveau) =>
          demarrer(async () => {
            const resultat = await changerStatutDecision(id, nouveau);
            setMessage(resultat.succes ? null : resultat.message);
            router.refresh();
          })
        }
      />
      {enCours ? <p className="text-xs text-texte-doux">Enregistrement…</p> : null}
      {message ? <p className="text-xs text-danger">{message}</p> : null}
    </div>
  );
}

export function FormulaireAudit({ audit }: { audit?: { id: string; intitule: string; processus: string | null; prevuLe: string; realiseLe: string; constats: string | null; lienSharePoint: string | null } }) {
  return (
    <Depliable libelle={audit ? "Compléter" : "Planifier un audit"} action={enregistrerAudit.bind(null, audit?.id ?? null)} cle={audit ? `audit-${audit.id}` : "audit"}>
      {(erreurs) => (
        <>
          <ChampFormulaire id="intitule" libelle="Intitulé" obligatoire erreurs={erreurs?.intitule}>
            <Champ id="intitule" name="intitule" defaultValue={audit?.intitule} required />
          </ChampFormulaire>
          <ChampFormulaire id="processus" libelle="Processus audité" erreurs={erreurs?.processus}>
            <Champ id="processus" name="processus" defaultValue={audit?.processus ?? ""} />
          </ChampFormulaire>
          <ChampFormulaire id="prevuLe" libelle="Prévu le" obligatoire erreurs={erreurs?.prevuLe}>
            <Champ id="prevuLe" name="prevuLe" type="date" defaultValue={audit?.prevuLe} required />
          </ChampFormulaire>
          <ChampFormulaire id="realiseLe" libelle="Réalisé le" erreurs={erreurs?.realiseLe}>
            <Champ id="realiseLe" name="realiseLe" type="date" defaultValue={audit?.realiseLe} />
          </ChampFormulaire>
          <ChampFormulaire id="constats" libelle="Constats" erreurs={erreurs?.constats} className="sm:col-span-2">
            <ZoneTexte id="constats" name="constats" rows={3} defaultValue={audit?.constats ?? ""} />
          </ChampFormulaire>
          <ChampFormulaire id="lienSharePoint" libelle="Lien SharePoint" erreurs={erreurs?.lienSharePoint} className="sm:col-span-2">
            <Champ id="lienSharePoint" name="lienSharePoint" type="url" defaultValue={audit?.lienSharePoint ?? ""} />
          </ChampFormulaire>
        </>
      )}
    </Depliable>
  );
}

export function FormulaireRisques() {
  return (
    <Depliable libelle="Saisir une mise à jour" action={enregistrerRisques} cle="risques">
      {(erreurs) => (
        <>
          <ChampFormulaire id="faiteLe" libelle="Mise à jour faite le" obligatoire erreurs={erreurs?.faiteLe}>
            <Champ id="faiteLe" name="faiteLe" type="date" defaultValue={aujourdhui()} required />
          </ChampFormulaire>
          <ChampFormulaire id="prochaineLe" libelle="Prochaine mise à jour avant le" obligatoire erreurs={erreurs?.prochaineLe}>
            <Champ id="prochaineLe" name="prochaineLe" type="date" required />
          </ChampFormulaire>
          <Lien erreurs={erreurs} />
        </>
      )}
    </Depliable>
  );
}
