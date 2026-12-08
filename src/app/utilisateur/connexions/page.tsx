/**
 * =============================================================================
 *  Mes connexions
 * =============================================================================
 *  L'écran où chacun connecte SON compte Microsoft, et voit exactement ce que
 *  le CRM pourra lire.
 *
 *  POURQUOI DIRE CE QU'ON LIT, EN TOUTES LETTRES : Microsoft affiche déjà la
 *  liste des permissions au moment du consentement, dans son vocabulaire à
 *  lui. L'afficher ici, en français et en termes métier, est ce qui permet de
 *  décider en connaissance de cause — et de se rappeler, six mois plus tard,
 *  ce qu'on a accepté.
 * =============================================================================
 */

import type { Metadata } from "next";
import { CalendarDays, Mail, ShieldCheck, Video } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { BoutonLien, Carte, EnTeteCarte, LigneInfo } from "@/components/ui/primitives";
import { BoutonDeconnexion } from "@/app/utilisateur/connexions/bouton-deconnexion";
import { lireConnexion } from "@/lib/services/connexions";
import { lireEtatFlunter } from "@/lib/services/flunter";
import { ImportFlunter } from "@/app/utilisateur/connexions/import-flunter";
import { AppelsInconnus } from "@/app/utilisateur/connexions/appels-inconnus";
import { listerAppelsInconnus } from "@/lib/services/flunter-inconnus";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure } from "@/lib/utils";

export const metadata: Metadata = { title: "Mes connexions" };
export const dynamic = "force-dynamic";

/** Ce que chaque permission ouvre, dit en termes métier. */
const CE_QUE_LE_CRM_LIRA = [
  {
    icone: Mail,
    titre: "Vos emails",
    detail:
      "Le sujet, la date et les participants des échanges avec des contacts déjà connus du CRM. Jamais le contenu du message.",
  },
  {
    icone: CalendarDays,
    titre: "Vos rendez-vous",
    detail: "Les rendez-vous passés avec des contacts connus, pour les consigner sans ressaisie.",
  },
  {
    icone: Video,
    titre: "Vos réunions Teams",
    detail:
      "La transcription des réunions que vous avez organisées, pour en proposer un compte-rendu. Rien n'est enregistré sans votre validation.",
  },
  {
    icone: ShieldCheck,
    titre: "Votre identité",
    detail: "Votre nom et votre adresse, pour vérifier que la connexion a abouti.",
  },
] as const;

const ECHECS: Record<string, string> = {
  "non-connecte": "Déclarez d'abord qui vous êtes dans la navigation.",
  "non-configure":
    "L'inscription d'application Microsoft n'est pas configurée sur ce poste. Voir docs/EXPLOITATION.md, section 2 bis.",
  refus:
    "Microsoft a refusé l'autorisation. Soit vous l'avez annulée, soit une permission a été bloquée par l'administrateur du tenant.",
  incomplet: "La réponse de Microsoft était incomplète. Recommencez la connexion.",
  etat: "La réponse ne correspond pas à la demande de connexion. Recommencez depuis cet écran.",
  echange: "Microsoft a refusé d'échanger le code de connexion. L'incident est enregistré.",
};

export default async function PageConnexions({
  searchParams,
}: {
  searchParams: Promise<{ connecte?: string; echec?: string }>;
}) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();
  const resultat = await lireConnexion(contexte);
  // Lot « Connexions API » : absent si l'interrupteur est éteint.
  const flunter = await lireEtatFlunter(contexte);
  const inconnus = await listerAppelsInconnus(contexte);
  const etat = resultat.succes ? resultat.donnees : null;
  const messageEchec = parametres.echec ? ECHECS[parametres.echec] : undefined;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Mes connexions" }]}
        titre="Mes connexions"
        sousTitre="Connectez votre compte Microsoft pour que le CRM consigne vos échanges sans ressaisie."
      />

      <div className="max-w-3xl space-y-6 p-8">
        {messageEchec ? (
          <Carte className="border-danger/25">
            <div className="p-5 text-sm leading-relaxed text-texte-doux">{messageEchec}</div>
          </Carte>
        ) : null}

        {parametres.connecte && !messageEchec ? (
          <Carte className="border-succes/25">
            <div className="p-5 text-sm leading-relaxed text-texte-doux">
              Compte Microsoft connecté. Vous pouvez maintenant remonter vos échanges.
            </div>
          </Carte>
        ) : null}

        <Carte>
          <EnTeteCarte
            titre="Microsoft 365"
            sousTitre="Outlook et Teams, au nom de votre seul compte."
            action={
              etat?.connecte ? (
                <Badge ton="succes" petit>
                  Connecté
                </Badge>
              ) : (
                <Badge ton="neutre" petit>
                  Non connecté
                </Badge>
              )
            }
          />

          <div className="space-y-4 p-5">
            {etat?.configure === false ? (
              <p className="text-sm leading-relaxed text-texte-doux">
                Ce poste n&apos;a pas encore d&apos;inscription d&apos;application Microsoft. La
                marche à suivre, clic par clic, est dans{" "}
                <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                  docs/EXPLOITATION.md
                </code>
                , section 2 bis.
              </p>
            ) : etat?.connecte ? (
              <>
                <LigneInfo libelle="Compte">{etat.compteMicrosoft ?? "—"}</LigneInfo>
                <LigneInfo libelle="Connecté le">
                  {etat.connecteLe ? formaterDateHeure(etat.connecteLe) : "—"}
                </LigneInfo>

                {etat.aReconnecter ? (
                  <p className="text-sm leading-relaxed text-attention">
                    La connexion n&apos;est plus lisible — la clé de chiffrement a changé.
                    Reconnectez votre compte : rien d&apos;autre n&apos;est perdu.
                  </p>
                ) : null}

                {etat.porteesManquantes.length > 0 ? (
                  <p className="text-sm leading-relaxed text-attention">
                    Permissions accordées incomplètes : {etat.porteesManquantes.join(", ")}. Les
                    fonctions correspondantes resteront indisponibles tant qu&apos;un
                    administrateur ne les aura pas accordées.
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <BoutonLien href="/utilisateur/connexions/demarrer">Reconnecter</BoutonLien>
                  <BoutonDeconnexion compte={etat.compteMicrosoft ?? ""} />
                </div>
              </>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-texte-doux">
                  Vous serez renvoyé vers Microsoft, qui vous demandera votre accord. Le CRM ne
                  voit jamais votre mot de passe, et n&apos;accède qu&apos;à ce que vous voyez
                  déjà vous-même.
                </p>
                <BoutonLien href="/utilisateur/connexions/demarrer" variante="principal">
                  Connecter mon compte Microsoft
                </BoutonLien>
              </>
            )}
          </div>
        </Carte>

        {flunter.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Flunter"
              sousTitre="Vos appels sortants deviennent des cold calls, sans ressaisie ni doublon."
              action={
                <Badge ton={flunter.donnees.configure ? "succes" : "neutre"} petit>
                  {flunter.donnees.configure ? "Configuré" : "Non configuré"}
                </Badge>
              }
            />
            <div className="space-y-4 p-5">
              {flunter.donnees.configure ? (
                <>
                  <p className="text-sm leading-relaxed text-texte-doux">
                    Le CRM lit l&apos;heure, la durée et l&apos;aboutissement de VOS appels — jamais leur
                    enregistrement ni leur transcription — et les rattache au contact par son email ou
                    son numéro.
                    {flunter.donnees.dernierAppelImporteLe
                      ? ` Dernier appel importé : le ${formaterDateHeure(flunter.donnees.dernierAppelImporteLe)}.`
                      : " Aucun appel importé pour l'instant."}
                  </p>
                  <ImportFlunter />
                </>
              ) : (
                <p className="text-sm leading-relaxed text-texte-doux">
                  La clé d&apos;API de Flunter n&apos;est pas encore au coffre (FLUNTER-CLE-API). Rien
                  n&apos;est lu tant qu&apos;elle manque ; le reste du CRM fonctionne normalement.
                </p>
              )}
            </div>
          </Carte>
        ) : null}

        {inconnus.succes && ((flunter.succes && flunter.donnees.configure) || inconnus.donnees.total > 0) ? (
          <Carte id="appels-inconnus">
            <EnTeteCarte
              titre="Appels vers des contacts inconnus"
              sousTitre="Des personnes appelées depuis Flunter que le CRM ne connaît pas : créez la fiche (pré-remplie, l'appel y sera consigné) ou ignorez l'appel."
            />
            <div className="p-5">
              <AppelsInconnus lignes={inconnus.donnees.lignes} total={inconnus.donnees.total} />
            </div>
          </Carte>
        ) : null}

        <Carte>
          <EnTeteCarte
            titre="Ce que le CRM pourra lire"
            sousTitre="Rien de plus, et seulement pour votre propre compte."
          />
          <ul className="divide-y divide-bordure">
            {CE_QUE_LE_CRM_LIRA.map(({ icone: Icone, titre, detail }) => (
              <li key={titre} className="flex gap-3 px-5 py-4">
                <Icone className="mt-0.5 size-4 shrink-0 text-texte-faible" />
                <div>
                  <p className="text-sm font-medium text-texte">{titre}</p>
                  <p className="text-sm leading-relaxed text-texte-doux">{detail}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-t border-bordure px-5 py-3 text-xs leading-relaxed text-texte-faible">
            Le CRM n&apos;écrit jamais dans votre boîte ni dans votre agenda, et ne lit la boîte de
            personne d&apos;autre. Aucune synchronisation ne se déclenche toute seule : vous
            remontez vos échanges quand vous le demandez.
          </p>
        </Carte>
      </div>
    </>
  );
}
