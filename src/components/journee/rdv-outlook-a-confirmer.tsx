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
 * « Consigner le P+ » (19/12/2026) : le formulaire SIMPLE du RDV Flunter
 * (`FormulairePPlus`) — la date, PRÉ-REMPLIE depuis l'agenda et modifiable,
 * et une note facultative. Jamais de « prochaine action » : ces rendez-vous
 * sont souvent à venir, on ne peut pas en écrire la suite. Objet, contact et
 * compte viennent d'Outlook et du CRM, relus par le service.
 *
 * 18/12/2026 : chaque ligne s'écarte d'un clic — « Déjà consigné » (pré-marqué
 * quand le contact a déjà un P+ à cette date, et alors le P+ ne se recrée pas)
 * ou « Ignorer ». Un rendez-vous dont l'interlocuteur est INCONNU devient
 * actionnable : lier l'invité à une fiche existante, créer son contact, ou
 * l'ignorer (`rdv-outlook-inconnus.ts`). Tout passe par les services.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarDays, CheckCheck, ExternalLink, Link2, Loader2, UserPlus, X } from "lucide-react";
import {
  chercherContactsALier,
  confirmerRdvOutlook,
  ecarterRdvOutlook,
  lierRdvOutlook,
  lireMesRdvOutlook,
  type LectureRdvOutlookEcran,
} from "@/app/journee/actions";
import { Badge } from "@/components/ui/badge";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Carte, Champ } from "@/components/ui/primitives";
import { versValeurDateHeure } from "@/lib/date-heure-saisie";
import { cn } from "@/lib/utils";
import { FormulairePPlus } from "./formulaire-p-plus";
import { ConfirmationDoublon, RdvDejaBookes } from "./rdv-deja-bookes";

const DATE_HEURE = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

type Ligne = Extract<LectureRdvOutlookEcran, { etat: "ok" }>["lignes"][number];
type Inconnu = Extract<LectureRdvOutlookEcran, { etat: "ok" }>["inconnus"][number];
type ContactPropose = Awaited<ReturnType<typeof chercherContactsALier>>[number];

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });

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
            <section className="border-t border-bordure" data-rdv-outlook-inconnus="" aria-label="Rendez-vous avec un interlocuteur inconnu">
              <h4 className="px-4 pt-3 text-xs font-semibold text-texte-doux">
                {lecture.totalInconnus} rendez-vous avec un interlocuteur inconnu du CRM
              </h4>
              <ul className="divide-y divide-bordure">
                {lecture.inconnus.map((rdv) => (
                  <LigneInconnu key={rdv.sourceId} rdv={rdv} />
                ))}
              </ul>
              {lecture.totalInconnus > lecture.inconnus.length ? (
                <p className="px-4 py-2.5 text-xs text-texte-doux">+ {lecture.totalInconnus - lecture.inconnus.length} autres</p>
              ) : null}
            </section>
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
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const [ecarte, setEcarte] = useState<string | null>(null);
  // Le service a signalé un rendez-vous proche (19/12/2026) : la saisie attend « consigner quand même ».
  const [doublon, setDoublon] = useState<{ message: string; date: string; note: string } | null>(null);

  function ecarter(issue: "IGNORE" | "DEJA_CONSIGNE") {
    setErreur(null);
    demarrer(async () => {
      const resultat = await ecarterRdvOutlook({ sourceId: rdv.sourceId, issue });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEcarte(issue === "IGNORE" ? "ignoré" : "marqué déjà consigné");
    });
  }

  function enregistrer({ date, note }: { date: string; note: string }, confirmerDoublon = false) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await confirmerRdvOutlook({
        sourceId: rdv.sourceId,
        dateRendezVous: date,
        compteRendu: note,
        ...(confirmerDoublon ? { confirmerDoublon: true } : {}),
      });
      if (!resultat.succes) {
        if (resultat.rdvExistant) setDoublon({ message: resultat.message, date, note });
        else setErreur(resultat.message);
        return;
      }
      setDoublon(null);
      setFait(true);
      router.refresh();
    });
  }

  if (ecarte) {
    return (
      <li className="px-4 py-3 text-sm text-texte-doux" data-rdv-outlook-ecarte={rdv.sourceId}>
        {rdv.contact.nom} : rendez-vous {ecarte}.
      </li>
    );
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
        {rdv.dejaConsigne ? (
          <span className="mt-1" data-rdv-outlook-deja-consigne={rdv.sourceId}>
            <Badge ton="succes" petit>
              Déjà consigné : P+ du {JOUR.format(new Date(rdv.dejaConsigne.le))} dans la fiche
            </Badge>
          </span>
        ) : null}
        {/* 19/12/2026 : tout ce qui est déjà booké avec ce contact, sans ouvrir la fiche. */}
        <RdvDejaBookes bookes={rdv.dejaBookes} autres={rdv.autresBookes} marque={rdv.sourceId} />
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
          {rdv.dejaConsigne ? (
            // Le P+ est déjà dans la fiche : on le retire de la liste, on ne le recrée pas.
            <Bouton
              taille="sm"
              variante="principal"
              onClick={() => ecarter("DEJA_CONSIGNE")}
              disabled={enCours}
              data-ecarter-rdv-outlook={rdv.sourceId}
              data-issue="DEJA_CONSIGNE"
            >
              {enCours ? <Loader2 aria-hidden className="mr-1 size-3.5 animate-spin" /> : <CheckCheck aria-hidden className="mr-1 size-3.5" />}
              Retirer : déjà consigné
            </Bouton>
          ) : (
            <>
              <Bouton
                taille="sm"
                onClick={() => ecarter("DEJA_CONSIGNE")}
                disabled={enCours}
                data-ecarter-rdv-outlook={rdv.sourceId}
                data-issue="DEJA_CONSIGNE"
              >
                <CheckCheck aria-hidden className="mr-1 size-3.5" />
                Déjà consigné
              </Bouton>
              <Bouton taille="sm" variante="secondaire" onClick={() => setOuvert(true)} data-confirmer-rdv-outlook={rdv.sourceId}>
                <CalendarCheck aria-hidden className="mr-1 size-3.5" />
                Consigner le P+
              </Bouton>
            </>
          )}
          <Bouton
            taille="sm"
            variante="fantome"
            onClick={() => ecarter("IGNORE")}
            disabled={enCours}
            data-ecarter-rdv-outlook={rdv.sourceId}
            data-issue="IGNORE"
          >
            <X aria-hidden className="mr-1 size-3.5" />
            Ignorer
          </Bouton>
        </span>
      ) : doublon ? (
        <ConfirmationDoublon
          message={doublon.message}
          enCours={enCours}
          onConfirmer={() => enregistrer({ date: doublon.date, note: doublon.note }, true)}
          onAnnuler={() => {
            setDoublon(null);
            setOuvert(false);
          }}
          marque={rdv.sourceId}
        />
      ) : (
        <FormulairePPlus
          nom={rdv.contact.nom}
          dateInitiale={versValeurDateHeure(rdv.date)}
          enCours={enCours}
          erreur={null}
          onEnregistrer={(saisie) => enregistrer(saisie)}
          onAnnuler={() => setOuvert(false)}
          data-formulaire-rdv-outlook={rdv.sourceId}
        />
      )}
      {erreur ? <AlerteFormulaire message={erreur} /> : null}
    </li>
  );
}

/**
 * Un rendez-vous dont l'interlocuteur est INCONNU du CRM (18/12/2026) : on
 * choisit l'invité (s'ils sont plusieurs), puis on le LIE à une fiche
 * existante, on CRÉE son contact, ou on IGNORE le rendez-vous.
 */
function LigneInconnu({ rdv }: { rdv: Inconnu }) {
  const router = useRouter();
  const [rang, setRang] = useState(0);
  const [mode, setMode] = useState<"repos" | "lier">("repos");
  const [saisie, setSaisie] = useState("");
  const [proposes, setProposes] = useState<ContactPropose[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const invite = rdv.invites[rang] ?? null;
  const [doublonLien, setDoublonLien] = useState<{ message: string; contactId: string } | null>(null);

  function ignorer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await ecarterRdvOutlook({ sourceId: rdv.sourceId, issue: "IGNORE" });
      if (!resultat.succes) setErreur(resultat.message);
      else setMessage("Rendez-vous ignoré : il ne reviendra pas.");
    });
  }

  function chercher() {
    setErreur(null);
    demarrer(async () => {
      setProposes(await chercherContactsALier(saisie));
    });
  }

  function lier(contactId: string, confirmerDoublon = false) {
    if (!invite) return;
    setErreur(null);
    demarrer(async () => {
      const resultat = await lierRdvOutlook({
        sourceId: rdv.sourceId,
        adresse: invite.adresse,
        contactId,
        ...(confirmerDoublon ? { confirmerDoublon: true } : {}),
      });
      if (!resultat.succes) {
        // 19/12/2026 : la fiche choisie a déjà un rendez-vous proche — rien n'est écrit, on demande.
        if (resultat.rdvExistant) setDoublonLien({ message: resultat.message, contactId });
        else setErreur(resultat.message);
        return;
      }
      setDoublonLien(null);
      setMessage(resultat.message ?? "Rendez-vous consigné en P+.");
      router.refresh();
    });
  }

  if (message) {
    return (
      <li className="px-4 py-3 text-sm text-texte-doux" data-rdv-outlook-inconnu-traite={rdv.sourceId}>
        {rdv.sujet} : {message}
      </li>
    );
  }

  if (doublonLien) {
    return (
      <li className="px-4 py-3 text-sm" data-rdv-outlook-inconnu={rdv.sourceId}>
        <ConfirmationDoublon
          message={doublonLien.message}
          enCours={enCours}
          onConfirmer={() => lier(doublonLien.contactId, true)}
          onAnnuler={() => setDoublonLien(null)}
          marque={rdv.sourceId}
        />
      </li>
    );
  }

  return (
    <li className="space-y-2 px-4 py-3 text-sm" data-rdv-outlook-inconnu={rdv.sourceId}>
      <p className="text-xs text-texte-doux">
        {DATE_HEURE.format(new Date(rdv.date))} · <span className="font-semibold text-texte">{rdv.sujet}</span>
      </p>
      {rdv.invites.length === 0 ? (
        <p className="text-xs text-texte-doux">L&apos;interlocuteur est une fiche que vous ne voyez pas : ce rendez-vous ne peut qu&apos;être ignoré.</p>
      ) : rdv.invites.length === 1 ? (
        <p className="text-xs text-texte-doux">
          Invité : <span className="text-texte">{libelleInvite(rdv.invites[0])}</span>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-xs text-texte-doux" role="radiogroup" aria-label="Invité à lier ou à créer">
          Invité :
          {rdv.invites.map((candidat, index) => (
            <button
              key={candidat.adresse}
              type="button"
              role="radio"
              aria-checked={index === rang}
              onClick={() => setRang(index)}
              data-invite-rdv-outlook={index}
              className={cn(
                "rounded-full border px-2.5 py-0.5",
                index === rang ? "border-marque bg-marque-doux text-texte" : "border-bordure-forte text-texte-doux hover:text-texte",
              )}
            >
              {libelleInvite(candidat)}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {invite ? (
          <>
            <Bouton taille="sm" variante="secondaire" onClick={() => setMode(mode === "lier" ? "repos" : "lier")} data-lier-rdv-outlook={rdv.sourceId}>
              <Link2 aria-hidden className="mr-1 size-3.5" />
              Lier à une fiche
            </Bouton>
            <Link
              href={`/contacts/nouveau?rdvOutlook=${encodeURIComponent(rdv.sourceId)}&invite=${rang}`}
              className="inline-flex items-center gap-1 rounded-md border border-bordure-forte px-2.5 py-1 text-xs font-semibold text-texte hover:border-marque"
              data-creer-contact-rdv-outlook={rdv.sourceId}
            >
              <UserPlus aria-hidden className="size-3.5" />
              Créer le contact
            </Link>
          </>
        ) : null}
        <Bouton
          taille="sm"
          variante="fantome"
          onClick={ignorer}
          disabled={enCours}
          data-ecarter-rdv-outlook={rdv.sourceId}
          data-issue="IGNORE"
        >
          <X aria-hidden className="mr-1 size-3.5" />
          Ignorer
        </Bouton>
      </div>
      {mode === "lier" && invite ? (
        <div className="space-y-2 rounded-md border border-bordure p-3" data-recherche-lier-rdv-outlook={rdv.sourceId}>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(evenement) => {
              evenement.preventDefault();
              chercher();
            }}
          >
            <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-texte-doux">
              Rechercher la fiche (nom, entreprise)
              <Champ value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Dupont, Acme…" />
            </label>
            <Bouton taille="sm" type="submit" disabled={enCours || saisie.trim().length < 2}>
              {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              Rechercher
            </Bouton>
          </form>
          {proposes !== null && proposes.length === 0 ? (
            <p className="text-xs text-texte-doux">Aucune fiche à votre portée ne correspond : créez plutôt le contact.</p>
          ) : null}
          {proposes && proposes.length > 0 ? (
            <ul className="divide-y divide-bordure">
              {proposes.map((contact) => (
                <li key={contact.id} className="flex flex-wrap items-center gap-2 py-2 text-xs">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-texte">{contact.nom}</span>
                    <span className="text-texte-doux">
                      {contact.intitulePoste ? ` · ${contact.intitulePoste}` : ""}
                      {contact.compte ? ` · ${contact.compte}` : ""}
                      {contact.email ? ` · email déjà saisi, conservé` : ` · sans email : ${invite.adresse} y sera ajoutée`}
                    </span>
                  </span>
                  <Bouton taille="sm" variante="principal" onClick={() => lier(contact.id)} disabled={enCours} data-lier-a-contact={contact.id}>
                    Lier et consigner le P+
                  </Bouton>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {erreur ? <AlerteFormulaire message={erreur} /> : null}
    </li>
  );
}

function libelleInvite(invite: { adresse: string; nom: string | null } | undefined): string {
  if (!invite) return "";
  return invite.nom ? `${invite.nom} (${invite.adresse})` : invite.adresse;
}
