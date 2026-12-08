/**
 * =============================================================================
 *  Journal des appels à un service d'IA
 * =============================================================================
 *  LA PREUVE, pas un écran de confort.
 *
 *  La contrainte du lot 6 est qu'aucune donnée ne parte vers un service d'IA
 *  sans autorisation explicite. Une autorisation qu'on ne peut pas VÉRIFIER
 *  ne vaut rien : cet écran répond à « qu'est-ce qui est sorti du CRM, quand,
 *  pour quelle fiche, et à la demande de qui ».
 *
 *  AUCUN CONTENU N'Y FIGURE — ni transcription, ni résumé. On consigne ce qui
 *  est parti, pas ce qu'il y avait dedans. Le volume est dit en jetons, ce qui
 *  suffit à suivre l'usage et le coût sans garder une seconde copie des
 *  paroles de qui que ce soit.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { iaAutorisee, lireEtatPlafondIa, listerAppelsIa } from "@/lib/services/ia";
import { dollarsEnClair } from "@/lib/ia/tarifs";
import { aLaPermission } from "@/lib/services/droits";
import { SECTION_CLE_ANTHROPIC, etatActivationClaude } from "@/lib/services/activation-claude";
import { BasculesClaude } from "./bascules-claude";
import { LectureCv } from "./lecture-cv";
import { compterCvALire } from "@/lib/services/textes-cv";
import Link from "next/link";
import { modeleIa, typeIa } from "@/lib/ia/extraction";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure, formaterNombre, nomComplet } from "@/lib/utils";

export const metadata: Metadata = { title: "Appels à l'IA" };
export const dynamic = "force-dynamic";

export default async function PageAppelsIa() {
  const contexte = await contexteLecture();
  const resultat = await listerAppelsIa(contexte);

  // La barrière est dans le service ; le « page introuvable » n'est qu'une
  // politesse pour le navigateur.
  if (!resultat.succes) notFound();
  const appels = resultat.donnees;

  const autorisee = iaAutorisee();
  // Lot 20 : la barrière est passée (listerAppelsIa) ; l'état du mois se lit sans droit de plus.
  const [mois, activation, cvALire] = await Promise.all([lireEtatPlafondIa(), etatActivationClaude(), compterCvALire()]);
  const total = appels.reduce(
    (somme, appel) => ({
      entree: somme.entree + (appel.jetonsEntree ?? 0),
      sortie: somme.sortie + (appel.jetonsSortie ?? 0),
    }),
    { entree: 0, sortie: 0 },
  );

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Appels à l'IA" }]}
        titre="Appels à l'IA"
        sousTitre="Tout ce qui est sorti du CRM vers un service d'IA, et à la demande de qui."
      />

      <div className="space-y-6 p-8">
        <Carte>
          <EnTeteCarte
            titre="État de l'autorisation"
            action={
              <Badge ton={autorisee ? "succes" : "neutre"} petit>
                {autorisee ? "Autorisée" : "Aucune"}
              </Badge>
            }
          />
          <div className="space-y-2 p-5 text-sm leading-relaxed text-texte-doux">
            {autorisee ? (
              <p>
                Service autorisé : <strong className="text-texte">{typeIa()}</strong>, modèle{" "}
                <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                  {modeleIa()}
                </code>
                . Pour le retirer, videz{" "}
                <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                  IA_FOURNISSEUR
                </code>{" "}
                : le CRM refusera à nouveau toute analyse. Autoriser n&apos;allume rien : chaque usage
                attend son interrupteur, ci-dessous.
              </p>
            ) : (
              <p>
                Aucun service d&apos;IA n&apos;est autorisé : le CRM refuse toute analyse, et{" "}
                <strong className="text-texte">aucune donnée ne le quitte</strong>. C&apos;est le
                réglage par défaut.
              </p>
            )}
            {appels.length > 0 ? (
              <p>
                {formaterNombre(appels.length)} appel(s) consigné(s) —{" "}
                {formaterNombre(total.entree)} jetons envoyés, {formaterNombre(total.sortie)}{" "}
                reçus. Le contenu, lui, n&apos;est pas conservé.
              </p>
            ) : null}
          </div>
        </Carte>

        <Carte data-activation-claude>
          <EnTeteCarte
            titre="Activer Claude"
            sousTitre="Sans livraison, usage par usage, éteint par défaut. Chaque bascule est journalisée. Rien ne part avec un nom ou des coordonnées, et tout passe par le même plafond."
            action={
              <Badge ton={activation.clePosee ? "succes" : "neutre"} petit>
                {activation.clePosee ? "Clé posée" : "Clé absente"}
              </Badge>
            }
          />
          <BasculesClaude
            etat={activation.bascules}
            peutBasculer={aLaPermission(contexte, "ACTIVER_CLAUDE")}
            messageSansCle={activation.clePosee ? null : `Clé Anthropic absente : voir ${SECTION_CLE_ANTHROPIC}.`}
          />
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="CV lus pour la recherche de profils"
            sousTitre="La recherche de profils d'un besoin lit le texte des CV des candidats en process et des consultants en intercontrat, avec ou sans Claude."
          />
          <LectureCv restants={cvALire} peutLire={aLaPermission(contexte, "ACTIVER_CLAUDE")} />
        </Carte>

        <Carte data-consommation-ia={mois.etat}>
          <EnTeteCarte
            titre="Ce mois-ci"
            sousTitre="Depuis le 1er, d'après les jetons consignés et le tarif écrit dans le CRM."
            action={
              <Badge ton={mois.etat === "ATTEINT" ? "danger" : mois.etat === "ALERTE" ? "attention" : "succes"} petit>
                {mois.etat === "ATTEINT" ? "Plafond atteint" : mois.etat === "ALERTE" ? "Alerte" : "Sous l'alerte"}
              </Badge>
            }
          />
          <div className="space-y-2 p-5 text-sm leading-relaxed text-texte-doux">
            <p>
              <strong className="text-chiffre text-texte" data-export-chiffre="Dépensé ce mois">
                {dollarsEnClair(mois.consommeMicrodollars)}
              </strong>{" "}
              sur {mois.plafondDollars} $ — alerte à {mois.alerteDollars} $.
            </p>
            <p>
              Une fois le plafond atteint, plus aucun appel ne part jusqu&apos;au 1er du mois suivant : le dossier
              de compétences et l&apos;ordre des profils reviennent à la lecture par les règles. Le plafond et l&apos;alerte se règlent dans{" "}
              <Link href="/administration/pilotage" className="text-marque-texte hover:underline">
                Réglages du pilotage
              </Link>
              .
            </p>
          </div>
        </Carte>

        <Carte className="overflow-hidden">
          <EnTeteCarte titre="Derniers appels" sousTitre="Du plus récent au plus ancien." />
          {appels.length === 0 ? (
            <EtatVide
              icone={<Sparkles className="size-5" />}
              titre="Aucun appel"
              description="Rien n'est encore parti vers un service d'IA depuis cette installation."
              rienAFaire
            />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Quand</Th>
                  <Th>Pour quoi</Th>
                  <Th>À la demande de</Th>
                  <Th>Service</Th>
                  <Th className="text-right">Jetons</Th>
                  <Th className="text-right">Coût</Th>
                  <Th>Résultat</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {appels.map((appel) => (
                  <LigneTableau key={appel.id}>
                    <Td>
                      <span className="text-texte-doux tabular-nums">
                        {formaterDateHeure(appel.creeLe)}
                      </span>
                    </Td>
                    <Td className="max-w-[18rem]">
                      <p className="truncate text-texte">{appel.sujet}</p>
                      {appel.objet ? (
                        <p className="truncate text-xs text-texte-faible">
                          {appel.objet} · {appel.objetId}
                        </p>
                      ) : null}
                    </Td>
                    <Td>
                      <span className="text-texte-doux">
                        {appel.demandePar
                          ? nomComplet(appel.demandePar.prenom, appel.demandePar.nom)
                          : "—"}
                      </span>
                    </Td>
                    <Td>
                      <p className="text-texte-doux">{appel.fournisseur}</p>
                      <p className="text-xs text-texte-faible">{appel.modele}</p>
                    </Td>
                    <Td className="text-right tabular-nums text-texte-doux">
                      {appel.jetonsEntree === null ? (
                        <span className="text-texte-faible">—</span>
                      ) : (
                        `${formaterNombre(appel.jetonsEntree)} / ${formaterNombre(appel.jetonsSortie ?? 0)}`
                      )}
                    </Td>
                    <Td className="text-right tabular-nums text-texte-doux">
                      {appel.coutMicrodollars === null ? (
                        <span className="text-texte-faible">—</span>
                      ) : (
                        dollarsEnClair(appel.coutMicrodollars)
                      )}
                    </Td>
                    <Td className="max-w-[16rem]">
                      {appel.succes ? (
                        <Badge ton="succes" petit>
                          Abouti
                        </Badge>
                      ) : (
                        <>
                          <Badge ton="attention" petit>
                            Refusé
                          </Badge>
                          <p className="truncate text-xs text-texte-faible" title={appel.message ?? ""}>
                            {appel.message}
                          </p>
                        </>
                      )}
                    </Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
