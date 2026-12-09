/**
 * =============================================================================
 *  Mon profil
 * =============================================================================
 *  TOUT Y EST EN LECTURE SEULE, SAUF DEUX RÉGLAGES. Le nom, le poste,
 *  l'habilitation, le responsable et l'agence se changent à l'administration,
 *  par quelqu'un qui en a le droit : l'écran le DIT, plutôt que de laisser
 *  chercher un bouton « modifier » qui n'existe pas.
 *
 *  Et il explique ce que chaque ligne décide — l'habilitation ouvre les
 *  écrans, le responsable et l'agence dessinent le périmètre (règle 17). Quand
 *  un écran refuse quelque chose, la réponse est ici.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Eye, Mail, Network, ShieldCheck } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Avatar, Carte, EnTeteCarte, LigneInfo, Vide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { lireMonProfil } from "@/lib/services/utilisateurs";
import { libelle } from "@/lib/referentiels";
import { ACCUEILS, PORTEES } from "@/lib/permissions";
import { infosEntite } from "@/lib/entite";
import { contexteLecture, observateurCourant } from "@/lib/utilisateur-courant";
import { formaterDateHeure, initiales, nomComplet } from "@/lib/utils";
import { PreferencesProfil } from "./preferences-profil";
import { TelephoneProfil } from "./telephone-profil";
import { ProtectionCreateur } from "./protection-createur";
import { ETOILE_CREATEUR, INFO_BULLE_CREATEUR, etoileVisible } from "@/lib/habilitations-affichage";
import { fonctionActive } from "@/lib/interrupteurs";

export const metadata: Metadata = { title: "Mon profil" };
export const dynamic = "force-dynamic";

export default async function PageMonProfil() {
  const contexte = await contexteLecture();
  const [resultat, observateur] = await Promise.all([
    lireMonProfil(contexte),
    observateurCourant(),
  ]);

  if (!resultat.succes) {
    return (
      <>
        <EnTetePage titre="Mon profil" sousTitre={resultat.message} />
        <div className="p-8">
          <Carte className="max-w-xl p-6 text-sm text-texte-doux">
            Personne n&apos;est connecté sur cette session.{" "}
            <Link href="/connexion" className="text-marque-texte hover:text-marque-texte-fort">
              Choisir une identité
            </Link>
            .
          </Carte>
        </div>
      </>
    );
  }

  const moi = resultat.donnees;
  const nom = nomComplet(moi.prenom, moi.nom);
  const accueilDeLHabilitation = libelle(ACCUEILS, moi.habilitation.accueil);
  const entite = infosEntite(contexte.entite);

  return (
    <>
      <EnTetePage
        titre="Mon profil"
        sousTitre="Qui vous êtes pour le CRM, ce que cela vous ouvre, et les deux réglages qui n'appartiennent qu'à vous."
      />

      {/* DEUX COLONNES SEULEMENT À PARTIR DE `xl`. À 1 024 px, la navigation
          prend ses 240 px et chaque colonne tombe à 380 : le libellé d'une
          ligne d'information en occupe déjà 160, et « Aucun — vous êtes en
          haut de la pyramide » s'affichait sur quatre lignes. */}
      <div className="grid max-w-5xl gap-6 p-8 xl:grid-cols-2">
        <Carte>
          <EnTeteCarte
            titre="Mes informations"
            sousTitre="Elles se changent à l'administration : elles décident de ce que vous voyez."
          />
          <div className="flex items-center gap-4 border-b border-bordure px-5 py-4">
            <Avatar texte={initiales(moi.prenom, moi.nom)} taille="lg" />
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-texte">{nom}</p>
              <p className="truncate text-sm text-texte-doux">
                {moi.intitulePoste ?? "Poste non renseigné"}
              </p>
            </div>
          </div>

          <div className="divide-y divide-bordure px-5 py-2">
            <LigneInfo libelle="Adresse e-mail">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-3.5 shrink-0 text-texte-faible" />
                {moi.email}
              </span>
            </LigneInfo>
            <LigneInfo libelle="Habilitation">
              <span className="inline-flex flex-wrap items-center gap-2">
                <ShieldCheck className="size-3.5 shrink-0 text-texte-faible" />
                <Badge ton="info" petit>
                  {moi.habilitation.nomAffiche}
                  {/* L'étoile du créateur, à qui gère les utilisateurs seulement
                      (passation 5.4.2) : décidé ici, au serveur. */}
                  {moi.createurDuCrm && etoileVisible(contexte) ? (
                    <span title={INFO_BULLE_CREATEUR} aria-label={INFO_BULLE_CREATEUR} data-etoile-createur="">
                      {" "}
                      {ETOILE_CREATEUR}
                    </span>
                  ) : null}
                </Badge>
                <span className="text-xs text-texte-doux">
                  Portée : {libelle(PORTEES, moi.habilitation.portee).toLowerCase()}
                </span>
              </span>
            </LigneInfo>
            <LigneInfo libelle="Responsable">
              <span className="inline-flex items-center gap-1.5">
                <Network className="size-3.5 shrink-0 text-texte-faible" />
                {moi.responsable ? (
                  nomComplet(moi.responsable.prenom, moi.responsable.nom)
                ) : (
                  <span className="text-texte-doux">Aucun — vous êtes en haut de la pyramide</span>
                )}
              </span>
            </LigneInfo>
            <LigneInfo libelle="Agence">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="size-3.5 shrink-0 text-texte-faible" />
                {moi.agence?.nom ?? <Vide />}
              </span>
            </LigneInfo>
            <LigneInfo libelle="Entité active">
              <span className="flex flex-wrap items-center gap-2">
                <Badge petit>{entite.libelle}</Badge>
                <span className="text-xs text-texte-faible">
                  Se change en cliquant le logo.
                </span>
              </span>
            </LigneInfo>
            <LigneInfo libelle="Dernière connexion">
              {moi.derniereConnexionLe ? (
                formaterDateHeure(moi.derniereConnexionLe)
              ) : (
                <Vide />
              )}
            </LigneInfo>
          </div>

          {fonctionActive("DOCUMENTS_MISSION") ? (
            <div className="border-t border-bordure">
              <TelephoneProfil telephone={moi.telephone} />
            </div>
          ) : null}

          {/* La protection du compte créateur : sur son propre profil, hors « voir comme ». */}
          {!observateur && (moi.createurDuCrm || moi.habilitationVerrouillee) ? (
            <div className="border-t border-bordure">
              <ProtectionCreateur protege={moi.createurDuCrm} nom={nom} />
            </div>
          ) : null}

          {observateur ? (
            <p className="flex items-start gap-2 border-t border-bordure px-5 py-3.5 text-xs leading-relaxed text-attention">
              <Eye className="mt-0.5 size-3.5 shrink-0" />
              Vous regardez le CRM avec les yeux de quelqu&apos;un d&apos;autre : c&apos;est SON
              profil qui s&apos;affiche ici, et rien ne peut être enregistré.
            </p>
          ) : null}
        </Carte>

        <Carte className="self-start">
          <EnTeteCarte
            titre="Mes préférences"
            sousTitre="Elles n'appartiennent qu'à vous et n'ouvrent aucun droit."
          />
          <PreferencesProfil
            accueil={moi.preferences.accueil}
            accueilDeLHabilitation={accueilDeLHabilitation}
            animationsReduites={moi.preferences.animationsReduites}
            sonAnimations={moi.preferences.sonAnimations}
            tailleTexte={moi.preferences.tailleTexte}
            theme={moi.preferences.theme}
          />
        </Carte>
      </div>
    </>
  );
}
