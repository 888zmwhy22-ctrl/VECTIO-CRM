"use client";

/**
 * Formulaire d'entreprise (création et modification).
 * Même principe que le formulaire de contact : un seul composant pour les deux
 * usages, piloté par la présence ou non de la prop `compte`.
 */

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import {
  Carte,
  Champ,
  Selecteur,
  ZoneTexte,
  Bouton,
  BoutonLien,
} from "@/components/ui/primitives";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  STATUT_COMPTE_PAR_DEFAUT,
  STATUTS_COMPTE,
  TYPE_COMPTE_PAR_DEFAUT,
  TYPES_COMPTE,
} from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import type { OptionSimple } from "@/lib/options-formulaire";

export type CompteModifiable = {
  id: string;
  nom: string;
  siteWeb: string | null;
  linkedinUrl: string | null;
  siren: string | null;
  statut: string;
  typeCompte: string;
  secteur: string | null;
  effectif: string | null;
  chiffreAffaires: string | null;
  adresse: string | null;
  codePostal: string | null;
  ville: string | null;
  pays: string | null;
  compteParentId: string | null;
  proprietaireId: string | null;
  notes: string | null;
};

/**
 * Tranches d'effectif alignées sur celles de LinkedIn Sales Navigator : les
 * reprendre telles quelles évite un travail de correspondance à chaque import.
 */
const TRANCHES_EFFECTIF = [
  "1-10",
  "11-50",
  "51-200",
  "201-500",
  "501-1 000",
  "1 001-5 000",
  "5 001-10 000",
  "10 001+",
];

export function FormulaireCompte({
  action,
  compte,
  comptesParents,
  utilisateurs,
}: {
  action: (
    etatPrecedent: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  compte?: CompteModifiable;
  comptesParents: OptionSimple[];
  utilisateurs: OptionSimple[];
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);

  const enModification = Boolean(compte);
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

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/comptes/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

        <SectionFormulaire
          titre="Identité de l'entreprise"
          description="Le nom suffit pour créer la fiche ; le reste peut être complété plus tard."
        >
          <ChampFormulaire
            id="nom"
            libelle="Raison sociale"
            obligatoire
            erreurs={erreurs?.nom}
            className="sm:col-span-2"
          >
            <Champ
              id="nom"
              name="nom"
              defaultValue={v("nom", compte?.nom)}
              required
              aria-invalid={Boolean(erreurs?.nom)}
              placeholder="Groupe Méridien"
            />
          </ChampFormulaire>

          <ChampFormulaire id="siteWeb" libelle="Site web" erreurs={erreurs?.siteWeb}>
            <Champ
              id="siteWeb"
              name="siteWeb"
              defaultValue={v("siteWeb", compte?.siteWeb)}
              placeholder="entreprise.com"
              aria-invalid={Boolean(erreurs?.siteWeb)}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="linkedinUrl"
            libelle="Page LinkedIn"
            erreurs={erreurs?.linkedinUrl}
          >
            <Champ
              id="linkedinUrl"
              name="linkedinUrl"
              defaultValue={v("linkedinUrl", compte?.linkedinUrl)}
              placeholder="linkedin.com/company/…"
              aria-invalid={Boolean(erreurs?.linkedinUrl)}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="siren"
            libelle="SIREN"
            aide="9 chiffres. C'est l'identifiant le plus fiable pour éviter les doublons."
            erreurs={erreurs?.siren}
          >
            <Champ
              id="siren"
              name="siren"
              inputMode="numeric"
              defaultValue={v("siren", compte?.siren)}
              placeholder="123456789"
              aria-invalid={Boolean(erreurs?.siren)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="secteur" libelle="Secteur d'activité" erreurs={erreurs?.secteur}>
            <Champ
              id="secteur"
              name="secteur"
              defaultValue={v("secteur", compte?.secteur)}
              placeholder="Banque & Assurance"
            />
          </ChampFormulaire>

          <ChampFormulaire id="effectif" libelle="Effectif" erreurs={erreurs?.effectif}>
            <Selecteur id="effectif" name="effectif" defaultValue={v("effectif", compte?.effectif)}>
              <option value="">Non renseigné</option>
              {TRANCHES_EFFECTIF.map((tranche) => (
                <option key={tranche} value={tranche}>
                  {tranche} salariés
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="chiffreAffaires"
            libelle="Chiffre d'affaires"
            erreurs={erreurs?.chiffreAffaires}
          >
            <Champ
              id="chiffreAffaires"
              name="chiffreAffaires"
              defaultValue={v("chiffreAffaires", compte?.chiffreAffaires)}
              placeholder="> 1 Md€"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire titre="Localisation">
          <ChampFormulaire
            id="adresse"
            libelle="Adresse"
            className="sm:col-span-2"
            erreurs={erreurs?.adresse}
          >
            <Champ id="adresse" name="adresse" defaultValue={v("adresse", compte?.adresse)} />
          </ChampFormulaire>

          <ChampFormulaire id="codePostal" libelle="Code postal" erreurs={erreurs?.codePostal}>
            <Champ
              id="codePostal"
              name="codePostal"
              defaultValue={v("codePostal", compte?.codePostal)}
              placeholder="92130"
            />
          </ChampFormulaire>

          <ChampFormulaire id="ville" libelle="Ville" erreurs={erreurs?.ville}>
            <Champ
              id="ville"
              name="ville"
              defaultValue={v("ville", compte?.ville)}
              placeholder="Issy-les-Moulineaux"
            />
          </ChampFormulaire>

          <ChampFormulaire id="pays" libelle="Pays" erreurs={erreurs?.pays}>
            <Champ id="pays" name="pays" defaultValue={v("pays", compte?.pays) || "France"} />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire
          titre="Qualification commerciale"
          description="Ces champs pilotent les filtres et les indicateurs du tableau de bord."
        >
          <ChampFormulaire id="statut" libelle="Statut" obligatoire erreurs={erreurs?.statut}>
            <Selecteur
              id="statut"
              name="statut"
              defaultValue={v("statut", compte?.statut) || STATUT_COMPTE_PAR_DEFAUT}
              required
            >
              {STATUTS_COMPTE.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="typeCompte"
            libelle="Type de compte"
            obligatoire
            erreurs={erreurs?.typeCompte}
          >
            <Selecteur
              id="typeCompte"
              name="typeCompte"
              defaultValue={v("typeCompte", compte?.typeCompte) || TYPE_COMPTE_PAR_DEFAUT}
              required
            >
              {TYPES_COMPTE.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="compteParentId"
            libelle="Maison-mère"
            aide="Permet de reconstituer l'arborescence d'un groupe et de ses filiales."
            erreurs={erreurs?.compteParentId}
          >
            <Selecteur
              id="compteParentId"
              name="compteParentId"
              defaultValue={v("compteParentId", compte?.compteParentId)}
            >
              <option value="">Aucune (entité indépendante)</option>
              {comptesParents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="proprietaireId"
            libelle="Propriétaire"
            erreurs={erreurs?.proprietaireId}
          >
            <Selecteur
              id="proprietaireId"
              name="proprietaireId"
              defaultValue={v("proprietaireId", compte?.proprietaireId)}
            >
              {/* À la création, laisser vide revient à s'attribuer la fiche (voir
                  le service) : l'option le dit plutôt que de laisser croire à
                  une fiche « non attribuée ». */}
              <option value="">{compte ? "Non attribué" : "Vous-même (par défaut)"}</option>
              {utilisateurs.map((utilisateur) => (
                <option key={utilisateur.id} value={utilisateur.id}>
                  {utilisateur.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="notes"
            libelle="Notes"
            className="sm:col-span-2"
            erreurs={erreurs?.notes}
          >
            <ZoneTexte
              id="notes"
              name="notes"
              rows={4}
              defaultValue={v("notes", compte?.notes)}
              placeholder="Contexte du compte, référencement, historique commercial…"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={compte ? `/comptes/${compte.id}` : "/comptes"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={enModification ? "Enregistrer" : "Créer le compte"} />
        </div>
      </Carte>
    </form>
  );
}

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
