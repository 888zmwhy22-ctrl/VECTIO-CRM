"use client";

/**
 * Les rendez-vous de l'agenda Outlook à confirmer en P+ (18/12/2026), dans Ma
 * journée. Le jumeau de « Rendez-vous à confirmer » de Flunter.
 *
 * LUS APRÈS L'AFFICHAGE, comme la relecture Flunter : Ma journée s'affiche
 * tout de suite, puis ce composant demande l'agenda (action serveur) une fois
 * par montage. Rien n'est stocké (règle 20) : un rendez-vous consigné
 * disparaît parce que son identifiant Outlook est en base.
 *
 * « Consigner le P+ » : objet, date, contact et compte viennent d'Outlook et
 * du CRM, relus par le service ; on n'ajoute que le compte rendu et la
 * prochaine action, tous deux facultatifs (Business first, règle 63). Un
 * rendez-vous dont l'interlocuteur n'est pas un contact connu est listé à
 * part, sans bouton.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarDays, ExternalLink, Loader2 } from "lucide-react";
import {
  confirmerRdvOutlook,
  lireMesRdvOutlook,
  type LectureRdvOutlookEcran,
} from "@/app/journee/actions";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Carte, Champ } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const DATE_HEURE = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

type Ligne = Extract<LectureRdvOutlookEcran, { etat: "ok" }>["lignes"][number];

export function RdvOutlookAConfirmer() {
  const [lecture, setLecture] = useState<LectureRdvOutlookEcran | null>(null);
  const demandee = useRef(false);

  useEffect(() => {
    if (demandee.current) return;
    demandee.current = true;
    let actif = true;
    lireMesRdvOutlook()
      .then((resultat) => {
        if (actif) setLecture(resultat);
      })
      .catch(() => {
        if (actif) setLecture({ etat: "erreur", message: "La lecture de votre agenda Outlook n'a pas abouti." });
      });
    return () => {
      actif = false;
    };
  }, []);

  if (lecture?.etat === "ferme") return null;

  const nombre = lecture?.etat === "ok" ? lecture.total : null;

  return (
    <Carte aria-label="Rendez-vous Outlook à confirmer" data-bloc-business="rdv-outlook" data-rdv-outlook="" className="p-0">
      <div className="flex items-center gap-2 border-b border-bordure px-4 py-3">
        <CalendarDays className="h-4 w-4 text-marque-texte" aria-hidden />
        <h3 className="text-sm font-semibold text-texte">Rendez-vous Outlook à confirmer</h3>
        {nombre !== null ? (
          <span
            className={cn("ml-auto text-sm font-bold tabular-nums", nombre > 0 ? "text-marque-texte" : "text-texte-faible")}
            data-nombre-rdv-outlook={nombre}
          >
            {nombre}
          </span>
        ) : null}
      </div>

      {lecture === null ? (
        <p className="flex items-center gap-2 px-4 py-3 text-sm text-texte-doux">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Lecture de votre agenda Outlook…
        </p>
      ) : lecture.etat === "non-connecte" ? (
        <p className="px-4 py-3 text-sm text-texte-doux">
          Connectez votre compte Microsoft pour retrouver ici vos rendez-vous avec des contacts du CRM.{" "}
          <Link href="/utilisateur/connexions" className="font-semibold text-marque-texte hover:underline">
            Connecter mon compte
          </Link>
        </p>
      ) : lecture.etat === "erreur" ? (
        <p className="px-4 py-3 text-sm text-texte-doux" role="status">
          {lecture.message}{" "}
          <Link href="/utilisateur/connexions" className="font-semibold text-marque-texte hover:underline">
            Mes connexions
          </Link>
        </p>
      ) : lecture.etat === "ok" ? (
        <>
          {lecture.total === 0 ? (
            <p className="px-4 py-3 text-sm text-texte-doux">
              Aucun rendez-vous de votre agenda avec un contact du CRM en attente de son P+.
            </p>
          ) : (
            <ul className="divide-y divide-bordure">
              {lecture.lignes.map((rdv) => (
                <LigneRdv key={rdv.sourceId} rdv={rdv} />
              ))}
            </ul>
          )}
          {lecture.total > lecture.lignes.length ? (
            <p className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux">
              + {lecture.total - lecture.lignes.length} autres
            </p>
          ) : null}
          {lecture.totalInconnus > 0 ? (
            <details className="border-t border-bordure px-4 py-2.5 text-xs text-texte-doux" data-rdv-outlook-inconnus="">
              <summary className="cursor-pointer">
                {lecture.totalInconnus} rendez-vous avec un interlocuteur inconnu du CRM
              </summary>
              <ul className="mt-2 space-y-1">
                {lecture.inconnus.map((rdv) => (
                  <li key={rdv.sourceId}>
                    {DATE_HEURE.format(new Date(rdv.date))} · {rdv.sujet} — interlocuteur inconnu : créez sa fiche
                    contact pour pouvoir le consigner.
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </Carte>
  );
}

function LigneRdv({ rdv }: { rdv: Ligne }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [fait, setFait] = useState(false);
  const [compteRendu, setCompteRendu] = useState("");
  const [actionTitre, setActionTitre] = useState("");
  const [actionLe, setActionLe] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function enregistrer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await confirmerRdvOutlook({
        sourceId: rdv.sourceId,
        compteRendu,
        prochaineActionTitre: actionTitre,
        prochaineActionEcheanceLe: actionLe,
      });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setFait(true);
      router.refresh();
    });
  }

  if (fait) {
    return (
      <li className="px-4 py-3 text-sm text-texte-doux" data-rdv-outlook-consigne={rdv.sourceId}>
        {rdv.contact.nom} : rendez-vous consigné en P+.
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm" data-rdv-outlook-ligne={rdv.sourceId}>
      <span className="flex min-w-0 flex-col">
        <Link href={`/contacts/${rdv.contact.id}`} className="font-semibold text-texte hover:text-marque-texte">
          {rdv.contact.nom}
        </Link>
        <span className="text-xs text-texte-doux">
          {rdv.contact.compte ? `${rdv.contact.compte.nom} · ` : ""}
          {DATE_HEURE.format(new Date(rdv.date))} · {rdv.sujet}
        </span>
      </span>
      {!ouvert ? (
        <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Link
            href={`/contacts/${rdv.contact.id}#echanges`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-marque-texte hover:underline"
          >
            <ExternalLink aria-hidden className="size-3.5" />
            Voir la fiche
          </Link>
          <Bouton taille="sm" variante="secondaire" onClick={() => setOuvert(true)} data-confirmer-rdv-outlook={rdv.sourceId}>
            <CalendarCheck aria-hidden className="mr-1 size-3.5" />
            Consigner le P+
          </Bouton>
        </span>
      ) : (
        <div className="flex w-full flex-wrap items-end gap-3 pt-2" data-formulaire-rdv-outlook={rdv.sourceId}>
          <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-texte-doux">
            Compte rendu (facultatif)
            <Champ value={compteRendu} onChange={(e) => setCompteRendu(e.target.value)} placeholder="Ce qui s'est dit" />
          </label>
          <label className="flex min-w-48 flex-col gap-1 text-xs text-texte-doux">
            Prochaine action (facultatif)
            <Champ value={actionTitre} onChange={(e) => setActionTitre(e.target.value)} placeholder="Relancer, envoyer des profils…" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-texte-doux">
            Pour le
            <Champ type="date" value={actionLe} onChange={(e) => setActionLe(e.target.value)} className="w-40" />
          </label>
          <div className="flex gap-2">
            <Bouton variante="principal" taille="sm" onClick={enregistrer} disabled={enCours}>
              {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              Enregistrer
            </Bouton>
            <Bouton taille="sm" onClick={() => setOuvert(false)} disabled={enCours}>
              Annuler
            </Bouton>
          </div>
        </div>
      )}
      {erreur ? <AlerteFormulaire message={erreur} /> : null}
    </li>
  );
}
