"use client";

/**
 * =============================================================================
 *  Remonter ses échanges Outlook
 * =============================================================================
 *  Deux temps, et c'est tout le propos de l'écran :
 *
 *    1. LES EMAILS SONT DÉJÀ ÉCRITS quand le bilan s'affiche. Un email est un
 *       fait, il ne porte aucune marche de l'entonnoir, rien n'était à
 *       décider.
 *    2. LES RENDEZ-VOUS ATTENDENT DEUX PHRASES. L'objet, la date et
 *       l'interlocuteur viennent d'Outlook ; ce qui s'est dit et ce qu'on fera
 *       ensuite ne peuvent venir que du commercial. C'est la règle du projet
 *       (section 3 bis de la vision), et c'est elle qui rend l'entonnoir
 *       crédible : un agenda prouve qu'un rendez-vous a été planifié, pas
 *       qu'il a eu lieu.
 *
 *  Le formulaire par ligne reprend le patron de l'écran de conservation RGPD :
 *  on décide là où l'on voit, sans changer de page.
 * =============================================================================
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock, Mail, Video } from "lucide-react";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { Badge } from "@/components/ui/badge";
import { Bouton, Carte, Champ, EnTeteCarte, EtatVide, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import {
  consignerUnRendezVous,
  remonterMesEchanges,
  type ResultatRemontee,
} from "@/app/echanges/actions";

type RendezVous = {
  sourceId: string;
  sujet: string;
  date: string;
  contact: { id: string; nom: string };
  enLigne: boolean;
};

type Bilan = {
  emailsFermes: boolean;
  emailsConsignes: number;
  emailsDejaConnus: number;
  interlocuteursInconnus: number;
  refus: { sujet: string; motif: string }[];
};

export function RemonteeOutlook({
  configure,
  connecte,
  emailsOuverts,
}: {
  /** L'inscription d'application Microsoft existe sur ce poste. */
  configure: boolean;
  connecte: boolean;
  /** Le CRM demande-t-il le droit de lire les emails (`Mail.Read`) ? */
  emailsOuverts: boolean;
}) {
  const [jours, setJours] = useState(30);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const [rendezVous, setRendezVous] = useState<RendezVous[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrerTransition] = useTransition();
  const router = useRouter();

  function remonter() {
    setMessage(null);
    demarrerTransition(async () => {
      const resultat: ResultatRemontee = await remonterMesEchanges(jours);
      if (!resultat.succes) {
        setMessage(resultat.message);
        setBilan(null);
        setRendezVous([]);
        return;
      }

      setBilan({
        emailsFermes: resultat.emailsFermes,
        emailsConsignes: resultat.emailsConsignes,
        emailsDejaConnus: resultat.emailsDejaConnus,
        interlocuteursInconnus: resultat.interlocuteursInconnus,
        refus: resultat.refus,
      });
      setRendezVous(
        resultat.rendezVousAConsigner.map((rdv) => ({
          ...rdv,
          date: new Date(rdv.date).toISOString(),
        })),
      );
      router.refresh();
    });
  }

  // Proposer le bouton avant que la connexion soit possible ferait découvrir
  // le problème APRÈS un clic et une attente, par un message d'échec. Mieux
  // vaut le dire d'emblée, avec le geste qui débloque.
  if (!configure || !connecte) {
    return (
      <Carte>
        <EtatVide
          icone={<Mail className="size-5" />}
          titre={
            configure ? "Aucun compte Microsoft connecté" : "Microsoft n'est pas branché sur ce poste"
          }
          description={
            configure
              ? "Connectez votre compte depuis vos connexions : le CRM pourra alors consigner vos échanges sans que vous les retapiez."
              : "L'inscription d'application Microsoft n'a pas encore été créée. La marche à suivre, clic par clic, est dans docs/EXPLOITATION.md, section 2 bis."
          }
          action={
            <Link
              href="/utilisateur/connexions"
              className="text-sm text-marque-texte transition-colors hover:text-marque-texte-fort"
            >
              Mes connexions
            </Link>
          }
        />
      </Carte>
    );
  }

  return (
    <>
      <Carte>
        <EnTeteCarte
          titre="Remonter mes échanges"
          sousTitre={
            emailsOuverts
              ? "Vos emails avec des contacts connus du CRM sont consignés directement."
              : "Vos rendez-vous avec des contacts connus du CRM vous sont proposés à la consignation. Les emails ne remontent pas encore."
          }
        />
        <div className="flex flex-wrap items-end gap-3 p-5">
          <ChampFormulaire id="jours" libelle="Sur quelle période">
            <ListeChoix
              id="jours"
              options={[
                { valeur: "7", libelle: "Les 7 derniers jours" },
                { valeur: "30", libelle: "Les 30 derniers jours" },
                { valeur: "92", libelle: "Les 3 derniers mois" },
              ]}
              valeur={String(jours)}
              surChangement={(valeur) => setJours(Number(valeur))}
            />
          </ChampFormulaire>
          <Bouton type="button" variante="principal" onClick={remonter} disabled={enCours}>
            {enCours ? "Lecture de votre boîte…" : "Remonter mes échanges"}
          </Bouton>
        </div>

        {message ? <AlerteFormulaire message={message} /> : null}

        {bilan ? (
          <div className="space-y-2 border-t border-bordure px-5 py-4 text-sm text-texte-doux">
            {bilan.emailsFermes ? (
              <p>
                Seuls vos <strong className="text-texte">rendez-vous</strong> remontent : le CRM ne
                demande pas encore le droit de lire vos emails.
              </p>
            ) : (
              <p>
                <strong className="text-texte">{bilan.emailsConsignes}</strong> email(s) consigné(s).
                {bilan.emailsDejaConnus > 0
                  ? ` ${bilan.emailsDejaConnus} l'étaient déjà : relancer la remontée ne double rien.`
                  : ""}
              </p>
            )}
            {bilan.interlocuteursInconnus > 0 ? (
              <p>
                {bilan.interlocuteursInconnus} échange(s) écarté(s) : leur interlocuteur
                n&apos;est pas encore un contact du CRM. Créez-le, puis relancez.
              </p>
            ) : null}
            {bilan.refus.length > 0 ? (
              <ul className="space-y-1 pt-1 text-xs text-attention">
                {bilan.refus.map((refus) => (
                  <li key={`${refus.sujet}-${refus.motif}`}>
                    « {refus.sujet} » : {refus.motif}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Carte>

      {rendezVous.length > 0 ? (
        <Carte>
          <EnTeteCarte
            titre="Rendez-vous à consigner"
            sousTitre="Un agenda dit qu'un rendez-vous était prévu, pas ce qu'il en est sorti : ces deux lignes-là n'appartiennent qu'à vous."
          />
          <ul className="divide-y divide-bordure">
            {rendezVous.map((rdv) => (
              <LigneRendezVous
                key={rdv.sourceId}
                rendezVous={rdv}
                surConsigne={() =>
                  setRendezVous((liste) =>
                    liste.filter((autre) => autre.sourceId !== rdv.sourceId),
                  )
                }
              />
            ))}
          </ul>
        </Carte>
      ) : null}
    </>
  );
}

function LigneRendezVous({
  rendezVous,
  surConsigne,
}: {
  rendezVous: RendezVous;
  surConsigne: () => void;
}) {
  const [etat, action, enCours] = useActionState(consignerUnRendezVous, null);
  const router = useRouter();

  useEffect(() => {
    if (etat?.succes) {
      surConsigne();
      router.refresh();
    }
  }, [etat, surConsigne, router]);

  const quand = new Date(rendezVous.date);

  return (
    <li className="px-5 py-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="sourceId" value={rendezVous.sourceId} />
        <input type="hidden" name="sujet" value={rendezVous.sujet} />
        <input type="hidden" name="dateActivite" value={rendezVous.date} />
        <input type="hidden" name="contactId" value={rendezVous.contact.id} />
        <input type="hidden" name="type" value={rendezVous.enLigne ? "VISIO" : "RDV"} />

        <div className="flex flex-wrap items-center gap-2">
          {rendezVous.enLigne ? (
            <Video className="size-4 shrink-0 text-texte-faible" />
          ) : (
            <CalendarClock className="size-4 shrink-0 text-texte-faible" />
          )}
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-texte">
            {rendezVous.sujet}
          </p>
          <Badge ton="neutre" petit>
            {quand.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
          </Badge>
          <Link
            href={`/contacts/${rendezVous.contact.id}`}
            className="text-xs text-texte-doux transition-colors hover:text-marque-texte"
          >
            {rendezVous.contact.nom}
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <ChampFormulaire
            id={`compteRendu-${rendezVous.sourceId}`}
            libelle="Ce qui s'est dit"
            obligatoire
            className="sm:col-span-2"
            erreurs={etat?.succes === false ? etat.erreurs?.compteRendu : undefined}
          >
            <ZoneTexte
              id={`compteRendu-${rendezVous.sourceId}`}
              name="compteRendu"
              rows={2}
              placeholder="Même court : périmètre confirmé, budget validé, CV attendus avant fin de mois."
            />
          </ChampFormulaire>

          <ChampFormulaire
            id={`action-${rendezVous.sourceId}`}
            libelle="Prochaine action"
            obligatoire
            erreurs={etat?.succes === false ? etat.erreurs?.prochaineActionTitre : undefined}
          >
            <Champ
              id={`action-${rendezVous.sourceId}`}
              name="prochaineActionTitre"
              placeholder="Envoyer deux profils Data Engineer"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id={`echeance-${rendezVous.sourceId}`}
            libelle="Pour quand"
            obligatoire
            erreurs={etat?.succes === false ? etat.erreurs?.prochaineActionEcheanceLe : undefined}
          >
            <Champ
              id={`echeance-${rendezVous.sourceId}`}
              name="prochaineActionEcheanceLe"
              type="datetime-local"
            />
          </ChampFormulaire>
        </div>

        {etat?.succes === false ? <AlerteFormulaire message={etat.message} /> : null}

        <div className="flex justify-end">
          <Bouton type="submit" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Consigner"}
          </Bouton>
        </div>
      </form>
    </li>
  );
}
