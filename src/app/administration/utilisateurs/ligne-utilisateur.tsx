"use client";

/**
 * =============================================================================
 *  Une ligne modifiable de l'écran d'administration
 * =============================================================================
 *  Chaque ligne est son propre formulaire : on change une habilitation et on
 *  enregistre, sans toucher aux autres. Un formulaire unique pour toute la
 *  liste obligerait à relire dix lignes pour comprendre ce qu'on a modifié.
 *
 *  LES HABILITATIONS QU'ON NE PORTE PAS SOI-MÊME SONT GRISÉES (garde-fou du
 *  service) : on ne donne pas ce qu'on n'a pas. Griser ne protège rien — le
 *  service revérifie (règle 15) — mais afficher une option qui sera refusée
 *  fait perdre la saisie pour rien.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Copy, Loader2, LogOut, Download } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Td, LigneTableau } from "@/components/ui/tableau";
import { formaterDateHeure } from "@/lib/utils";
import { enregistrerUtilisateur } from "@/app/administration/utilisateurs/actions";
import { SocietesUtilisateur } from "@/app/administration/utilisateurs/societes-utilisateur";
import { HorsPilotage } from "@/app/administration/utilisateurs/hors-pilotage";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";
import { InviterComme } from "@/app/administration/utilisateurs/inviter-comme";
import { CorrigerAdresse } from "@/app/administration/utilisateurs/corriger-adresse";
import { ETOILE_CREATEUR, INFO_BULLE_CREATEUR } from "@/lib/habilitations-affichage";

export type UtilisateurAffiche = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  habilitationId: string | null;
  habilitationNom: string;
  intitulePoste: string | null;
  actif: boolean;
  /** Figée : plus de formulaire, plus de geste (`rgpd-utilisateurs.ts`). */
  anonymise: boolean;
  /** Codes de ses sociétés (lot 9d) — « groupe » pour qui les voit toutes. */
  societes: string[];
  derniereConnexionLe: string | null;
  /**
   * LE COMPTE CRÉATEUR (09/12/2026). `etoile` : « Founder ★ », décidé au
   * serveur pour qui gère les utilisateurs. `protege` : ce compte ne se
   * modifie que par lui-même — la ligne passe en lecture seule pour les
   * autres. Le service refuse de toute façon (règle 15).
   */
  createur: { etoile: boolean; protege: boolean };
  /** 11/12/2026 : hors « Mon équipe » et sans objectif commercial. */
  horsPilotageCommercial: boolean;
  profilNonCommercial: string | null;
};

export function LigneUtilisateur({
  utilisateur,
  estMoi,
  habilitations,
  rattachement,
  societes,
  peutExporter = false,
  peutInviter = false,
}: {
  /** « Inviter comme… » : qui gère les utilisateurs, jamais en « voir comme ». */
  peutInviter?: boolean;
  utilisateur: UtilisateurAffiche;
  estMoi: boolean;
  /** Audit I7 : le lien « Exporter ses données ». Le service revérifie. */
  peutExporter?: boolean;
  /** Les habilitations ouvertes, lues en base : ce sont des DONNÉES (lot 8). */
  habilitations: { id: string; nom: string; attribuable: boolean }[];
  /** Affiché seulement : il se change dans l'organigramme (cycles). */
  rattachement: { responsable: string | null; agence: string | null };
  /** Toutes les sociétés du groupe, lues en base. */
  societes: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setManques([]);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerUtilisateur(utilisateur.id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        setManques(resultat.manques ?? []);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <LigneTableau className={utilisateur.actif ? undefined : "opacity-60"}>
      <Td>
        <p className="font-medium">{utilisateur.email}</p>
        {estMoi ? <p className="text-xs text-texte-faible">C&apos;est vous</p> : null}
        {utilisateur.createur.etoile ? (
          <p className="mt-1 text-xs text-texte-doux" data-etoile-createur="">
            {utilisateur.habilitationNom}{" "}
            <span title={INFO_BULLE_CREATEUR} aria-label={INFO_BULLE_CREATEUR}>
              {ETOILE_CREATEUR}
            </span>
          </p>
        ) : null}
        {!utilisateur.habilitationId && utilisateur.actif ? (
          <p className="mt-1 text-xs text-attention">Aucun accès</p>
        ) : null}
        {utilisateur.anonymise ? (
          <p className="mt-1 text-xs leading-relaxed text-texte-faible">
            Anonymisé. Son historique est intact, sous ce nom.
          </p>
        ) : !utilisateur.actif ? (
          <p className="mt-1 text-xs leading-relaxed text-texte-faible">
            Désactivé. Ce qu&apos;il porte encore se réattribue depuis « Départ… ».
          </p>
        ) : null}
        {/* Deux gestes, deux liens. Le départ est caché sur sa propre ligne :
            le service le refuserait, et le lien enverrait sur un écran grisé. */}
        {utilisateur.anonymise ? null : (
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <Link
              href={`/administration/utilisateurs/nouveau?comme=${utilisateur.id}`}
              className="inline-flex items-center gap-1 text-marque-texte hover:underline"
            >
              <Copy className="size-3" />
              Créer comme…
            </Link>
            {peutInviter && utilisateur.actif ? (
              <InviterComme
                modeleId={utilisateur.id}
                nomModele={`${utilisateur.prenom} ${utilisateur.nom}`}
                habilitationId={utilisateur.habilitationId}
                habilitations={habilitations.filter((h) => !h.nom.endsWith("(archivée)"))}
              />
            ) : null}
            {/* Le compte créateur se corrige par lui-même : sa ligne n'offre
                le lien qu'à lui. Le service refuse de toute façon. */}
            {peutInviter && (estMoi || !utilisateur.createur.protege) ? (
              <CorrigerAdresse id={utilisateur.id} email={utilisateur.email} />
            ) : null}
            {peutExporter ? (
              <a
                href={`/export-personne?genre=UTILISATEUR&id=${encodeURIComponent(utilisateur.id)}`}
                className="inline-flex items-center gap-1 text-marque-texte hover:underline"
                title="Droit d'accès RGPD : une archive avec tout ce que le CRM détient sur ce collaborateur. L'export laisse une trace."
              >
                <Download className="size-3" />
                Exporter ses données
              </a>
            ) : null}
            {estMoi || utilisateur.createur.protege ? null : (
              <Link
                href={`/administration/utilisateurs/${utilisateur.id}/depart`}
                className="inline-flex items-center gap-1 text-texte-doux hover:text-danger hover:underline"
              >
                <LogOut className="size-3" />
                {utilisateur.actif ? "Départ…" : "Réattribuer, anonymiser…"}
              </Link>
            )}
          </p>
        )}
        {erreur ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {erreur}
          </p>
        ) : null}
        {manques.length > 0 ? (
          <ListeManques className="mt-1" titre="D'abord :" manques={manques} cleAction="modifier-utilisateur" surLeve={() => undefined} />
        ) : null}
      </Td>
      <Td>
        {utilisateur.anonymise ? (
          <p className="text-xs text-texte-faible">
            {utilisateur.prenom} {utilisateur.nom}
          </p>
        ) : utilisateur.createur.protege ? (
          <div className="text-xs">
            <p className="text-texte">
              {utilisateur.prenom} {utilisateur.nom} — {utilisateur.habilitationNom}
            </p>
            <p className="mt-1 leading-relaxed text-texte-faible">
              Compte du créateur du CRM : lui seul peut le modifier (habilitation, activation, départ, sociétés,
              responsable).
            </p>
          </div>
        ) : (
          <form action={soumettre} className="flex flex-wrap items-center gap-2">
            <Champ
              name="prenom"
              defaultValue={utilisateur.prenom}
              aria-label="Prénom"
              className="h-8 w-28 text-xs"
              required
            />
            <Champ
              name="nom"
              defaultValue={utilisateur.nom}
              aria-label="Nom"
              className="h-8 w-32 text-xs"
              required
            />
            <Champ
              name="intitulePoste"
              defaultValue={utilisateur.intitulePoste ?? ""}
              aria-label="Intitulé de poste"
              placeholder="Intitulé de poste"
              className="h-8 w-48 text-xs"
            />
            <ListeChoix
              name="habilitationId"
              options={habilitations.map((habilitation) => ({
                valeur: habilitation.id,
                libelle: habilitation.nom,
                // Sauf la sienne : la retirer du menu la ferait disparaître au
                // premier enregistrement (voir les pièges connus).
                desactive:
                  !habilitation.attribuable && habilitation.id !== utilisateur.habilitationId,
              }))}
              valeurInitiale={utilisateur.habilitationId ?? ""}
              libelleVide="Aucune — aucun accès"
              aria-label="Habilitation"
              className="w-52"
            />
            <label className="flex items-center gap-1.5 text-xs text-texte-doux">
              <input
                type="checkbox"
                name="actif"
                defaultChecked={utilisateur.actif}
                className="size-3.5 accent-marque"
              />
              Actif
            </label>
            <Bouton type="submit" disabled={enCours} className="h-8 px-3 text-xs">
              {enCours ? (
                <Loader2 className="size-3 animate-spin" />
              ) : enregistre ? (
                <Check className="size-3" />
              ) : null}
              Enregistrer
            </Bouton>
          </form>
        )}
      </Td>
      <Td className="text-xs text-texte-doux">
        <p>{rattachement.agence ?? "Aucune agence"}</p>
        <p className="text-xs text-texte-faible">
          {rattachement.responsable
            ? `sous ${rattachement.responsable}`
            : "sans responsable"}
        </p>
        {utilisateur.anonymise || utilisateur.createur.protege ? null : (
          <SocietesUtilisateur id={utilisateur.id} codes={utilisateur.societes} societes={societes} />
        )}
        {utilisateur.anonymise ? null : (
          <HorsPilotage
            id={utilisateur.id}
            horsPilotageCommercial={utilisateur.horsPilotageCommercial}
            profilNonCommercial={utilisateur.profilNonCommercial}
          />
        )}
      </Td>
      <Td className="whitespace-nowrap text-xs text-texte-doux">
        {utilisateur.derniereConnexionLe
          ? formaterDateHeure(utilisateur.derniereConnexionLe)
          : "Jamais"}
      </Td>
    </LigneTableau>
  );
}
