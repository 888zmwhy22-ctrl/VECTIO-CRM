"use client";

/**
 * =============================================================================
 *  Formulaire de contact (création et modification)
 * =============================================================================
 *  Un seul composant sert aux deux usages : s'il reçoit un `contact`, il est en
 *  modification ; sinon, en création. Cela garantit que les deux écrans ne
 *  divergeront jamais.
 *
 *  `useActionState` relie le formulaire à l'action serveur : React envoie les
 *  données, attend la réponse, et nous rend l'état retourné — sans qu'on écrive
 *  le moindre `fetch`.
 * =============================================================================
 */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, ShieldOff } from "lucide-react";
import { Carte, Champ, ZoneTexte, Bouton, BoutonLien } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  SENIORITES,
  SOURCE_CONTACT_PAR_DEFAUT,
  SOURCES_CONTACT,
  STATUT_CONTACT_PAR_DEFAUT,
  STATUTS_CONTACT,
} from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import { ListeManques } from "@/components/manques/liste-manques";

export type ContactModifiable = {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
  emailPerso: string | null;
  telephone: string | null;
  mobile: string | null;
  linkedinUrl: string | null;
  intitulePoste: string | null;
  departement: string | null;
  localisation: string | null;
  seniorite: string | null;
  compteId: string | null;
  managerId: string | null;
  statut: string;
  source: string;
  scoreIcp: number | null;
  proprietaireId: string | null;
  notes: string | null;
  optOut: boolean;
};

export type OptionSimple = { id: string; libelle: string };

export function FormulaireContact({
  action,
  contact,
  comptes,
  managersPossibles,
  utilisateurs,
  /** Pré-sélection quand on crée un contact depuis la fiche d'un compte. */
  compteParDefaut,
}: {
  action: (
    etatPrecedent: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  contact?: ContactModifiable;
  comptes: OptionSimple[];
  managersPossibles: OptionSimple[];
  utilisateurs: OptionSimple[];
  compteParDefaut?: string;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);

  const enModification = Boolean(contact);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  /**
   * Saisie renvoyée par le serveur après un échec de validation.
   * React 19 vide un formulaire non contrôlé dès qu'une action se termine,
   * même en erreur : sans ce renvoi, l'utilisateur perdrait tout à la moindre
   * faute de frappe sur un champ.
   */
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  /** Valeur à afficher : la saisie précédente d'abord, la fiche ensuite. */
  function v(champ: string, valeurFiche?: string | number | null): string {
    return saisie?.[champ] ?? (valeurFiche == null ? "" : String(valeurFiche));
  }

  /**
   * Après un enregistrement réussi, on redirige vers la fiche. La redirection
   * est faite ici plutôt que dans l'action serveur pour que l'action reste
   * réutilisable ailleurs (import, API future) sans effet de bord de navigation.
   */
  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/contacts/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
        {/* Lot « Débloquer en un clic » : la fiche existe déjà — on l'ouvre. */}
        {etat?.succes === false && etat.manques?.length ? (
          <ListeManques className="mx-5 mt-4" titre="Plutôt que d'en créer une seconde :" manques={etat.manques} cleAction="creer-contact" surLeve={() => undefined} />
        ) : null}

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Identité"
          description="Les informations qui identifient la personne."
        >
          <ChampFormulaire id="prenom" libelle="Prénom" obligatoire erreurs={erreurs?.prenom}>
            <Champ
              id="prenom"
              name="prenom"
              defaultValue={v("prenom", contact?.prenom)}
              aria-invalid={Boolean(erreurs?.prenom)}
              required
              autoComplete="off"
            />
          </ChampFormulaire>

          <ChampFormulaire id="nom" libelle="Nom" obligatoire erreurs={erreurs?.nom}>
            <Champ
              id="nom"
              name="nom"
              defaultValue={v("nom", contact?.nom)}
              aria-invalid={Boolean(erreurs?.nom)}
              required
              autoComplete="off"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="intitulePoste"
            libelle="Intitulé de poste"
            erreurs={erreurs?.intitulePoste}
          >
            <Champ
              id="intitulePoste"
              name="intitulePoste"
              defaultValue={v("intitulePoste", contact?.intitulePoste)}
              placeholder="Directrice Data & IA"
            />
          </ChampFormulaire>

          <ChampFormulaire id="departement" libelle="Département" erreurs={erreurs?.departement}>
            <Champ
              id="departement"
              name="departement"
              defaultValue={v("departement", contact?.departement)}
              placeholder="Data, DSI, Achats…"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="localisation"
            libelle="Localisation"
            aide="Là où se trouve la personne, qui n'est pas forcément le siège de son entreprise."
            erreurs={erreurs?.localisation}
          >
            <Champ
              id="localisation"
              name="localisation"
              defaultValue={v("localisation", contact?.localisation)}
              placeholder="Paris et périphérie, France"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="seniorite"
            libelle="Séniorité"
            aide="Sert à cibler les campagnes par niveau de décision."
            erreurs={erreurs?.seniorite}
          >
            <ListeChoix
              id="seniorite"
              name="seniorite"
              options={SENIORITES}
              valeurInitiale={v("seniorite", contact?.seniorite)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="linkedinUrl"
            libelle="Profil LinkedIn"
            erreurs={erreurs?.linkedinUrl}
          >
            <Champ
              id="linkedinUrl"
              name="linkedinUrl"
              defaultValue={v("linkedinUrl", contact?.linkedinUrl)}
              placeholder="linkedin.com/in/…"
              aria-invalid={Boolean(erreurs?.linkedinUrl)}
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Coordonnées"
          description="Au moins un moyen de contact est nécessaire pour prospecter."
        >
          <ChampFormulaire
            id="email"
            libelle="Email professionnel"
            aide="Doit être unique : c'est la clé qui évite les doublons à l'import."
            erreurs={erreurs?.email}
          >
            <Champ
              id="email"
              name="email"
              type="email"
              defaultValue={v("email", contact?.email)}
              placeholder="prenom.nom@entreprise.com"
              aria-invalid={Boolean(erreurs?.email)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="emailPerso" libelle="Email secondaire" erreurs={erreurs?.emailPerso}>
            <Champ
              id="emailPerso"
              name="emailPerso"
              type="email"
              defaultValue={v("emailPerso", contact?.emailPerso)}
              aria-invalid={Boolean(erreurs?.emailPerso)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="telephone" libelle="Téléphone fixe" erreurs={erreurs?.telephone}>
            <Champ
              id="telephone"
              name="telephone"
              type="tel"
              defaultValue={v("telephone", contact?.telephone)}
              placeholder="+33 1 23 45 67 89"
            />
          </ChampFormulaire>

          <ChampFormulaire id="mobile" libelle="Mobile" erreurs={erreurs?.mobile}>
            <Champ
              id="mobile"
              name="mobile"
              type="tel"
              defaultValue={v("mobile", contact?.mobile)}
              placeholder="+33 6 12 34 56 78"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Rattachement"
          description="L'entreprise et la position hiérarchique, qui alimentent les organigrammes."
        >
          <ChampFormulaire id="compteId" libelle="Entreprise" erreurs={erreurs?.compteId}>
            <ListeChoix
              id="compteId"
              name="compteId"
              options={optionsDeFiches(comptes)}
              valeurInitiale={v("compteId", contact?.compteId) || compteParDefaut || ""}
              libelleVide="Non rattaché"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="managerId"
            libelle="Reporte à"
            aide="Permet de reconstituer la ligne hiérarchique chez le client."
            erreurs={erreurs?.managerId}
          >
            <ListeChoix
              id="managerId"
              name="managerId"
              options={optionsDeFiches(managersPossibles)}
              valeurInitiale={v("managerId", contact?.managerId)}
              libelleVide="Non renseigné"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Suivi commercial"
          description="L'état d'avancement et la personne qui pilote ce contact."
        >
          <ChampFormulaire id="statut" libelle="Statut" obligatoire erreurs={erreurs?.statut}>
            <ListeChoix
              id="statut"
              name="statut"
              options={STATUTS_CONTACT}
              valeurInitiale={v("statut", contact?.statut) || STATUT_CONTACT_PAR_DEFAUT}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="scoreIcp"
            libelle="Score ICP"
            aide="De 0 à 100 : correspondance avec votre profil client idéal."
            erreurs={erreurs?.scoreIcp}
          >
            <Champ
              id="scoreIcp"
              name="scoreIcp"
              type="number"
              min={0}
              max={100}
              defaultValue={v("scoreIcp", contact?.scoreIcp)}
              aria-invalid={Boolean(erreurs?.scoreIcp)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="proprietaireId" libelle="Propriétaire" erreurs={erreurs?.proprietaireId}>
            {/* À la création, laisser vide revient à s'attribuer la fiche (voir
                le service) : l'option le dit plutôt que de laisser croire à
                une fiche « non attribuée ». */}
            <ListeChoix
              id="proprietaireId"
              name="proprietaireId"
              options={optionsDeFiches(utilisateurs)}
              valeurInitiale={v("proprietaireId", contact?.proprietaireId)}
              libelleVide={contact ? "Non attribué" : "Vous-même (par défaut)"}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="source"
            libelle="Source de la donnée"
            obligatoire
            aide="Obligation RGPD : documenter l'origine de chaque donnée personnelle."
            erreurs={erreurs?.source}
          >
            <ListeChoix
              id="source"
              name="source"
              options={SOURCES_CONTACT}
              valeurInitiale={v("source", contact?.source) || SOURCE_CONTACT_PAR_DEFAUT}
            />
          </ChampFormulaire>

          <ChampFormulaire id="notes" libelle="Notes" className="sm:col-span-2" erreurs={erreurs?.notes}>
            <ZoneTexte
              id="notes"
              name="notes"
              rows={4}
              defaultValue={v("notes", contact?.notes)}
              placeholder="Contexte, besoins exprimés, historique des échanges…"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        {/*  Bloc RGPD, volontairement distinct et visuellement marqué          */}
        {/* ------------------------------------------------------------------ */}
        <section className="border-b border-bordure px-6 py-6 last:border-b-0">
          <label
            htmlFor="optOut"
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-danger/25 bg-danger/[0.06] p-4"
          >
            <input
              id="optOut"
              name="optOut"
              type="checkbox"
              // Une case non cochée n'apparaît pas dans le FormData : après une
              // erreur, son état se relit donc par la PRÉSENCE de la clé.
              defaultChecked={
                saisie ? saisie.optOut === "on" : (contact?.optOut ?? false)
              }
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-danger"
            />
            <span>
              <span className="flex items-center gap-2 text-sm font-medium text-texte">
                <ShieldOff className="size-4 text-danger" />
                Opposition au démarchage (RGPD)
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-texte-doux">
                À cocher dès qu&apos;une personne demande à ne plus être contactée. Elle
                reste visible dans la base — pour ne pas la réimporter — mais sera
                exclue de toute campagne et ses boutons de contact seront désactivés.
              </span>
            </span>
          </label>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/*  Lot I6 : un HOMONYME d'une personne opposée et effacée. Le champ   */}
        {/*  n'apparaît que si le serveur le demande — il ne le demande qu'à   */}
        {/*  un administrateur RGPD — et reste affiché tant qu'il a été saisi. */}
        {/* ------------------------------------------------------------------ */}
        {!enModification && (erreurs?.homonymeMotif || saisie?.homonymeMotif) ? (
          <section className="border-b border-bordure px-6 py-6" data-champ="homonymeMotif">
            <ChampFormulaire
              id="homonymeMotif"
              libelle="C'est un homonyme : pourquoi ?"
              obligatoire
              aide="Une personne de ce nom, dans cette entreprise, s'est opposée au démarchage et a été effacée. Dites ce qui distingue celle-ci : le motif est journalisé avec la fiche."
              erreurs={erreurs?.homonymeMotif}
            >
              <ZoneTexte
                id="homonymeMotif"
                name="homonymeMotif"
                rows={2}
                defaultValue={v("homonymeMotif")}
                placeholder="Arrivée à la DSI en 2027, autre adresse : pas la même personne"
              />
            </ChampFormulaire>
          </section>
        ) : null}

        {/* ------------------------------------------------------------------ */}
        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={contact ? `/contacts/${contact.id}` : "/comptes?onglet=contacts"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={enModification ? "Enregistrer" : "Créer le contact"} />
        </div>
      </Carte>
    </form>
  );
}

/**
 * Bouton d'envoi qui se verrouille pendant le traitement.
 * `useFormStatus` doit être appelé dans un composant ENFANT du `<form>` : c'est
 * pourquoi ce petit composant existe séparément.
 */
function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();

  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          Enregistrement…
        </>
      ) : (
        libelle
      )}
    </Bouton>
  );
}
