"use client";

/**
 * =============================================================================
 *  Conservation des CONTACTS (lot I6) — tableau, décisions, réglage
 * =============================================================================
 *  Deux décisions, et rien d'autre (pas de « consentement » : la prospection
 *  B2B repose sur l'intérêt légitime) :
 *    - « Prolonger » : on garde, avec un motif écrit ;
 *    - « Anonymiser » : irréversible, toujours après une fenêtre qui énumère
 *      ce qui disparaît et ce qui reste, et qui demande si la personne doit
 *      ne plus jamais être contactée.
 *  Les deux existent pour une ligne et pour une sélection. La fenêtre
 *  d'anonymisation sert aussi à la fiche du contact (droit à l'effacement).
 * =============================================================================
 */

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { AlertTriangle, CalendarPlus, Eraser, Loader2 } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  anonymiserContacts,
  modifierDureeConservationContacts,
  prolongerContacts,
  type ResultatSelectionContacts,
} from "@/app/administration/rgpd/actions";
import { cn } from "@/lib/utils";

export type LigneConservationContactAffichee = {
  id: string;
  nom: string;
  poste: string | null;
  compte: string | null;
  statut: string;
  archive: boolean;
  optOut: boolean;
  /** Fin de conservation, déjà formatée. */
  fin: string;
  /** D'où part le délai : « dernier échange le … », « collecté le … ». */
  depart: string;
  prolongation: string | null;
  responsable: string | null;
};

type ContactAAnonymiser = Pick<LigneConservationContactAffichee, "id" | "nom" | "optOut">;

export function TableauConservationContacts({
  lignes,
  vide,
  ceQuiEstEfface,
  ceQuiReste,
}: {
  lignes: LigneConservationContactAffichee[];
  vide: ReactNode;
  ceQuiEstEfface: readonly string[];
  ceQuiReste: readonly string[];
}) {
  const [selection, setSelection] = useState<Set<string>>(new Set());
  /** Les lignes dont le formulaire de prolongation est ouvert (une, ou la sélection). */
  const [aProlonger, setAProlonger] = useState<string[]>([]);
  const [aAnonymiser, setAAnonymiser] = useState<ContactAAnonymiser[]>([]);

  const toutSelectionne = lignes.length > 0 && selection.size === lignes.length;
  const prolongationGroupee = aProlonger.length > 1 || (aProlonger.length === 1 && selection.size > 1);

  function basculer(id: string) {
    setSelection((precedente) => {
      const suivante = new Set(precedente);
      if (suivante.has(id)) suivante.delete(id);
      else suivante.add(id);
      return suivante;
    });
  }

  return (
    <>
      {lignes.length === 0 ? vide : null}

      {lignes.length > 0 && selection.size > 0 ? (
        <div className="border-b border-bordure bg-danger/[0.06] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-texte">
              {selection.size} contact{selection.size > 1 ? "s" : ""} sélectionné{selection.size > 1 ? "s" : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Bouton variante="fantome" taille="sm" type="button" onClick={() => setSelection(new Set())}>
                Tout désélectionner
              </Bouton>
              <Bouton variante="secondaire" taille="sm" type="button" onClick={() => setAProlonger([...selection])}>
                <CalendarPlus className="size-3.5" />
                Prolonger la sélection
              </Bouton>
              <Bouton
                variante="danger"
                taille="sm"
                type="button"
                onClick={() => setAAnonymiser(lignes.filter((ligne) => selection.has(ligne.id)))}
              >
                <Eraser className="size-3.5" />
                Anonymiser la sélection
              </Bouton>
            </div>
          </div>
          {prolongationGroupee ? (
            <div className="mt-3 rounded-lg border border-bordure bg-surface px-4 py-3">
              <FormulaireProlongationContacts
                ids={aProlonger}
                fermer={(termine) => {
                  setAProlonger([]);
                  if (termine) setSelection(new Set());
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={cn("overflow-x-auto", lignes.length === 0 && "hidden")}>
        <table className="w-full text-sm">
          <thead className="border-b border-bordure bg-surface-basse text-left">
            <tr>
              <th className="w-10 px-5 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Tout sélectionner"
                  checked={toutSelectionne}
                  onChange={() => setSelection(toutSelectionne ? new Set() : new Set(lignes.map((ligne) => ligne.id)))}
                  className="accent-marque"
                />
              </th>
              <th className="label-vectio px-3 py-2.5">Contact</th>
              <th className="label-vectio px-3 py-2.5">Fin de conservation</th>
              <th className="label-vectio px-3 py-2.5">Suivi par</th>
              <th className="label-vectio px-5 py-2.5 text-right">Décision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure">
            {lignes.map((ligne) => {
              const prolongationOuverte = !prolongationGroupee && aProlonger[0] === ligne.id;
              return (
                <LigneContact
                  key={ligne.id}
                  ligne={ligne}
                  selectionnee={selection.has(ligne.id)}
                  basculer={() => basculer(ligne.id)}
                  prolongationOuverte={prolongationOuverte}
                  prolonger={() => setAProlonger(prolongationOuverte ? [] : [ligne.id])}
                  fermerProlongation={() => setAProlonger([])}
                  anonymiser={() => setAAnonymiser([ligne])}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      {aAnonymiser.length > 0 ? (
        <FenetreAnonymisationContacts
          contacts={aAnonymiser}
          ceQuiEstEfface={ceQuiEstEfface}
          ceQuiReste={ceQuiReste}
          fermer={(termine) => {
            setAAnonymiser([]);
            if (termine) setSelection(new Set());
          }}
        />
      ) : null}
    </>
  );
}

function LigneContact({
  ligne,
  selectionnee,
  basculer,
  prolongationOuverte,
  prolonger,
  fermerProlongation,
  anonymiser,
}: {
  ligne: LigneConservationContactAffichee;
  selectionnee: boolean;
  basculer: () => void;
  prolongationOuverte: boolean;
  prolonger: () => void;
  fermerProlongation: () => void;
  anonymiser: () => void;
}) {
  return (
    <>
      <tr className={cn("align-top", selectionnee && "bg-danger/[0.04]")} data-contact-conservation={ligne.id}>
        <td className="px-5 py-3">
          <input
            type="checkbox"
            aria-label={`Sélectionner ${ligne.nom}`}
            checked={selectionnee}
            onChange={basculer}
            className="accent-marque"
          />
        </td>
        <td className="px-3 py-3">
          <Link href={`/contacts/${ligne.id}`} className="font-medium text-texte hover:text-marque-texte">
            {ligne.nom}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-texte-doux">
            {ligne.poste ? <span>{ligne.poste}</span> : null}
            {ligne.compte ? <span>· {ligne.compte}</span> : null}
            <Badge ton="neutre" petit>
              {ligne.statut}
            </Badge>
            {ligne.archive ? (
              <Badge ton="attention" petit>
                Archivé
              </Badge>
            ) : null}
            {ligne.optOut ? (
              <Badge ton="danger" petit>
                Opposé
              </Badge>
            ) : null}
          </p>
        </td>
        <td className="px-3 py-3 whitespace-nowrap">
          <p className="text-texte">{ligne.fin}</p>
          <p className="text-xs text-texte-faible">{ligne.depart}</p>
          {ligne.prolongation ? <p className="text-xs text-texte-faible">{ligne.prolongation}</p> : null}
        </td>
        <td className="px-3 py-3 text-texte-doux">{ligne.responsable ?? "—"}</td>
        <td className="px-5 py-3">
          <div className="flex flex-wrap justify-end gap-1.5">
            <Bouton
              variante="fantome"
              taille="sm"
              type="button"
              title="Garder au-delà de l'échéance, avec un motif"
              onClick={prolonger}
            >
              <CalendarPlus className="size-3.5" />
              Prolonger
            </Bouton>
            <Bouton variante="danger" taille="sm" type="button" onClick={anonymiser}>
              <Eraser className="size-3.5" />
              Anonymiser
            </Bouton>
          </div>
        </td>
      </tr>
      {prolongationOuverte ? (
        <tr>
          <td colSpan={5} className="bg-surface-basse px-5 py-4">
            <FormulaireProlongationContacts ids={[ligne.id]} fermer={fermerProlongation} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** Date du jour décalée, au format d'un `<input type="date">`, en heure locale. */
function dansMois(decalageMois: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() + decalageMois);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function FormulaireProlongationContacts({ ids, fermer }: { ids: string[]; fermer: (termine: boolean) => void }) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(prolongerContacts.bind(null, ids), null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const cle = ids.length === 1 ? ids[0] : "selection";

  useEffect(() => {
    if (etat?.succes) {
      router.refresh();
      fermer(true);
    }
  }, [etat, router, fermer]);

  return (
    <form action={envoyer} className="space-y-3">
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      {ids.length > 1 ? (
        <p className="text-xs text-texte-doux">
          Le même motif et la même date pour les {ids.length} contacts sélectionnés.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <ChampFormulaire
          id={`conservationJusquau-${cle}`}
          libelle="Conserver jusqu'au"
          obligatoire
          erreurs={erreurs?.conservationJusquau}
        >
          <Champ id={`conservationJusquau-${cle}`} name="conservationJusquau" type="date" defaultValue={dansMois(12)} required />
        </ChampFormulaire>
        <ChampFormulaire
          id={`conservationMotif-${cle}`}
          libelle="Motif"
          obligatoire
          aide="La trace de votre décision : elle doit pouvoir se justifier."
          erreurs={erreurs?.conservationMotif}
        >
          <ZoneTexte
            id={`conservationMotif-${cle}`}
            name="conservationMotif"
            rows={2}
            placeholder="Appel d'offres en cours chez ce client, réponse attendue en mars"
            required
          />
        </ChampFormulaire>
      </div>
      <BoutonsFormulaire fermer={() => fermer(false)} libelle="Prolonger la conservation" />
    </form>
  );
}

function BoutonsFormulaire({ fermer, libelle }: { fermer: () => void; libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex justify-end gap-2">
      <Bouton variante="fantome" taille="sm" type="button" onClick={fermer} disabled={pending}>
        Annuler
      </Bouton>
      <Bouton variante="principal" taille="sm" type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
        {libelle}
      </Bouton>
    </div>
  );
}

/** La durée de conservation, réglable par qui décide des anonymisations. */
export function FormulaireDureeConservation({
  dureeMois,
  min,
  max,
}: {
  dureeMois: number;
  min: number;
  max: number;
}) {
  const [etat, envoyer] = useActionState(modifierDureeConservationContacts, null);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  return (
    <form action={envoyer} className="flex flex-wrap items-end gap-3 px-5 py-4">
      <ChampFormulaire
        id="dureeConservationContactsMois"
        libelle="Durée de conservation (mois)"
        aide={`Entre ${min} et ${max} mois après le point de départ. Au-delà, prolongez fiche par fiche, avec un motif.`}
        erreurs={erreurs?.dureeConservationContactsMois}
      >
        <Champ
          id="dureeConservationContactsMois"
          name="dureeConservationContactsMois"
          type="number"
          min={min}
          max={max}
          defaultValue={dureeMois}
          className="w-28"
          required
        />
      </ChampFormulaire>
      <BoutonEnregistrer />
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      {etat?.succes && etat.message ? <p className="text-xs text-succes">{etat.message}</p> : null}
    </form>
  );
}

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <Bouton variante="secondaire" taille="sm" type="submit" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Enregistrer
    </Bouton>
  );
}

/**
 * Le bouton de la FICHE d'un contact : le droit à l'effacement s'exerce à
 * tout moment, pas seulement à l'échéance. Après l'anonymisation, la fiche se
 * relit — elle ne montre plus rien de la personne.
 */
export function BoutonAnonymiserContact({
  contact,
  ceQuiEstEfface,
  ceQuiReste,
}: {
  contact: ContactAAnonymiser;
  ceQuiEstEfface: readonly string[];
  ceQuiReste: readonly string[];
}) {
  const [ouverte, setOuverte] = useState(false);
  return (
    <>
      <Bouton variante="danger" taille="sm" type="button" onClick={() => setOuverte(true)}>
        <Eraser className="size-3.5" />
        Anonymiser
      </Bouton>
      {ouverte ? (
        <FenetreAnonymisationContacts
          contacts={[contact]}
          ceQuiEstEfface={ceQuiEstEfface}
          ceQuiReste={ceQuiReste}
          fermer={() => setOuverte(false)}
        />
      ) : null}
    </>
  );
}

/**
 * Fenêtre de confirmation : elle nomme les personnes, ce qui disparaît, ce
 * qui reste, demande si elles doivent ne plus jamais être contactées — puis
 * affiche le bilan, refus compris.
 */
function FenetreAnonymisationContacts({
  contacts,
  ceQuiEstEfface,
  ceQuiReste,
  fermer,
}: {
  contacts: ContactAAnonymiser[];
  ceQuiEstEfface: readonly string[];
  ceQuiReste: readonly string[];
  fermer: (termine: boolean) => void;
}) {
  const router = useRouter();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [resultat, setResultat] = useState<ResultatSelectionContacts | null>(null);
  const tousOpposes = contacts.every((contact) => contact.optOut);
  const [opposition, setOpposition] = useState(tousOpposes);

  useEffect(() => {
    dialogue.current?.showModal();
  }, []);

  function confirmer() {
    demarrerTransition(async () => {
      setResultat(await anonymiserContacts(contacts.map((contact) => contact.id), opposition));
    });
  }

  function clore() {
    if (enCours) return;
    dialogue.current?.close();
    fermer(Boolean(resultat?.succes));
    if (resultat?.succes) router.refresh();
  }

  const nombre = contacts.length;

  return (
    <dialog
      ref={dialogue}
      onCancel={(evenement) => {
        evenement.preventDefault();
        clore();
      }}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-bordure bg-surface p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
    >
      <div className="max-h-[70vh] overflow-y-auto p-6">
        <div className="flex items-start gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger-doux">
            <AlertTriangle className="size-5 text-danger" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-texte">
              {nombre > 1 ? `Anonymiser ${nombre} contacts ?` : `Anonymiser ${contacts[0]?.nom} ?`}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-texte-doux">
              C&apos;est irréversible : aucune restauration ne fera revenir ces données.
            </p>
          </div>
        </div>

        {nombre > 1 ? (
          <p className="mt-4 text-xs leading-relaxed text-texte-doux">
            {contacts
              .slice(0, 12)
              .map((contact) => contact.nom)
              .join(", ")}
            {nombre > 12 ? ` et ${nombre - 12} autre(s)` : ""}.
          </p>
        ) : null}

        <p className="label-vectio mt-5 mb-1.5">Disparaît</p>
        <ul className="space-y-1 rounded-lg border border-danger/25 bg-danger/[0.05] px-4 py-3">
          {ceQuiEstEfface.map((texte) => (
            <li key={texte} className="flex gap-2 text-xs leading-relaxed text-texte-doux">
              <span className="text-texte-faible">•</span>
              <span>{texte}</span>
            </li>
          ))}
        </ul>

        <p className="label-vectio mt-4 mb-1.5">Reste</p>
        <ul className="space-y-1 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
          {ceQuiReste.map((texte) => (
            <li key={texte} className="flex gap-2 text-xs leading-relaxed text-texte-doux">
              <span className="text-texte-faible">•</span>
              <span>{texte}</span>
            </li>
          ))}
        </ul>

        <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-bordure px-4 py-3 text-sm text-texte">
          <input
            type="checkbox"
            checked={opposition}
            disabled={tousOpposes || enCours || Boolean(resultat)}
            onChange={(evenement) => setOpposition(evenement.target.checked)}
            className="mt-0.5 accent-marque"
          />
          <span>
            Ne plus jamais {nombre > 1 ? "les" : "le"} contacter
            <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">
              {tousOpposes
                ? "Opposition au démarchage déjà enregistrée : elle survit à l'effacement, aucun import ne la fera revenir."
                : "À cocher si la personne s'oppose au démarchage. Son opposition survit alors à l'effacement : aucun import ni aucune saisie ne la fera revenir. Un contact déjà opposé la garde dans tous les cas."}
            </span>
          </span>
        </label>

        {resultat ? (
          <div
            role="status"
            className={cn(
              "mt-4 rounded-lg border px-3 py-2 text-xs leading-relaxed",
              resultat.succes && resultat.refus.length === 0
                ? "border-succes/30 bg-succes-doux text-succes"
                : "border-attention/30 bg-attention-doux text-texte-doux",
            )}
          >
            {resultat.succes ? (
              <>
                <p>
                  {resultat.traites} contact(s) anonymisé(s)
                  {resultat.dejaAnonymises > 0 ? `, ${resultat.dejaAnonymises} l'étaient déjà` : ""}.
                </p>
                {resultat.refus.map((refus) => (
                  <p key={refus.id} className="mt-1">
                    {contacts.find((contact) => contact.id === refus.id)?.nom ?? "Contact"} : {refus.motif}
                  </p>
                ))}
              </>
            ) : (
              <p>{resultat.message}</p>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-bordure bg-surface-basse px-6 py-4">
        {resultat?.succes ? (
          <Bouton variante="principal" type="button" onClick={clore}>
            Fermer
          </Bouton>
        ) : (
          <>
            <Bouton variante="fantome" type="button" onClick={clore} disabled={enCours}>
              Annuler
            </Bouton>
            <Bouton variante="danger" type="button" onClick={confirmer} disabled={enCours}>
              {enCours ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />}
              {enCours ? "Anonymisation…" : nombre > 1 ? `Anonymiser les ${nombre}` : "Anonymiser"}
            </Bouton>
          </>
        )}
      </div>
    </dialog>
  );
}
