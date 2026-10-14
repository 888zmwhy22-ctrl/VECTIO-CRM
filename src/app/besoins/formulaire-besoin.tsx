"use client";

/** Formulaire de besoin client (création et modification). */

import { useActionState, useEffect, useState } from "react";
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
  STATUTS_BESOIN,
  PRIORITES,
  SENIORITES,
  TELETRAVAIL,
} from "@/lib/referentiels";
import { ENTITES, type Entite } from "@/lib/entite";
import type { ResultatAction } from "@/lib/validations";
import type { OptionSimple } from "@/lib/options-formulaire";

export type BesoinModifiable = {
  id: string;
  titre: string;
  description: string | null;
  compteId: string;
  contactId: string | null;
  seniorite: string | null;
  competences: string | null;
  tjmMin: number | null;
  tjmMax: number | null;
  nbPostes: number;
  dateDebut: Date | null;
  dureeMois: number | null;
  lieu: string | null;
  teletravail: string | null;
  entite: string;
  statut: string;
  priorite: string;
  motifPerte: string | null;
  proprietaireId: string | null;
  notes: string | null;
};

/** Formate une date pour un <input type="date"> (AAAA-MM-JJ). */
function pourChampDate(date: Date | null | undefined): string {
  if (!date) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function FormulaireBesoin({
  action,
  besoin,
  comptes,
  contacts,
  utilisateurs,
  compteParDefaut,
  entiteActive,
}: {
  action: (
    etatPrecedent: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  besoin?: BesoinModifiable;
  comptes: OptionSimple[];
  contacts: OptionSimple[];
  utilisateurs: OptionSimple[];
  compteParDefaut?: string;
  /** Entité active : valeur proposée pour un nouveau besoin. */
  entiteActive: Entite;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  function v(champ: string, valeurFiche?: string | number | null): string {
    return saisie?.[champ] ?? (valeurFiche == null ? "" : String(valeurFiche));
  }

  /**
   * Le motif de perte ne s'affiche que si le besoin est perdu : un champ
   * permanent inviterait à le remplir dans tous les cas, ce qui fausserait
   * l'analyse des échecs.
   */
  const [statut, setStatut] = useState(
    saisie?.statut ?? besoin?.statut ?? "OUVERT",
  );

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/besoins/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}

        <SectionFormulaire
          titre="Le besoin"
          description="Ce que le client cherche, et chez qui."
        >
          <ChampFormulaire
            id="titre"
            libelle="Intitulé du besoin"
            obligatoire
            aide="Formulez-le comme le client le formule."
            erreurs={erreurs?.titre}
            className="sm:col-span-2"
          >
            <Champ
              id="titre"
              name="titre"
              required
              defaultValue={v("titre", besoin?.titre)}
              aria-invalid={Boolean(erreurs?.titre)}
              placeholder="2 Data Engineers senior — migration lakehouse"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="compteId"
            libelle="Entreprise"
            obligatoire
            erreurs={erreurs?.compteId}
          >
            <Selecteur
              id="compteId"
              name="compteId"
              required
              defaultValue={v("compteId", besoin?.compteId) || compteParDefaut || ""}
              aria-invalid={Boolean(erreurs?.compteId)}
            >
              <option value="">— Choisir —</option>
              {comptes.map((compte) => (
                <option key={compte.id} value={compte.id}>
                  {compte.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="contactId"
            libelle="Demandeur"
            aide="La personne qui exprime le besoin."
            erreurs={erreurs?.contactId}
          >
            <Selecteur
              id="contactId"
              name="contactId"
              defaultValue={v("contactId", besoin?.contactId)}
            >
              <option value="">Non identifié</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="description"
            libelle="Description"
            className="sm:col-span-2"
            erreurs={erreurs?.description}
          >
            <ZoneTexte
              id="description"
              name="description"
              rows={4}
              defaultValue={v("description", besoin?.description)}
              placeholder="Contexte du projet, enjeux, contraintes…"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire
          titre="Profil recherché"
          description="Ce qui permettra au recrutement de sourcer les bons profils."
        >
          <ChampFormulaire id="seniorite" libelle="Séniorité" erreurs={erreurs?.seniorite}>
            <Selecteur
              id="seniorite"
              name="seniorite"
              defaultValue={v("seniorite", besoin?.seniorite)}
            >
              <option value="">Non précisée</option>
              {SENIORITES.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="nbPostes"
            libelle="Nombre de postes"
            erreurs={erreurs?.nbPostes}
          >
            <Champ
              id="nbPostes"
              name="nbPostes"
              type="number"
              min={1}
              defaultValue={v("nbPostes", besoin?.nbPostes) || "1"}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="competences"
            libelle="Compétences attendues"
            className="sm:col-span-2"
            erreurs={erreurs?.competences}
          >
            <Champ
              id="competences"
              name="competences"
              defaultValue={v("competences", besoin?.competences)}
              placeholder="Spark, Databricks, Python, dbt"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire
          titre="Conditions"
          description="Les éléments qui conditionneront la marge et la faisabilité."
        >
          <ChampFormulaire
            id="tjmMin"
            libelle="TJM minimum (€)"
            aide="Fourchette annoncée par le client."
            erreurs={erreurs?.tjmMin}
          >
            <Champ
              id="tjmMin"
              name="tjmMin"
              type="number"
              min={0}
              defaultValue={v("tjmMin", besoin?.tjmMin)}
              aria-invalid={Boolean(erreurs?.tjmMin)}
              placeholder="550"
            />
          </ChampFormulaire>

          <ChampFormulaire id="tjmMax" libelle="TJM maximum (€)" erreurs={erreurs?.tjmMax}>
            <Champ
              id="tjmMax"
              name="tjmMax"
              type="number"
              min={0}
              defaultValue={v("tjmMax", besoin?.tjmMax)}
              placeholder="700"
            />
          </ChampFormulaire>

          <ChampFormulaire id="dateDebut" libelle="Démarrage souhaité" erreurs={erreurs?.dateDebut}>
            <Champ
              id="dateDebut"
              name="dateDebut"
              type="date"
              defaultValue={saisie?.dateDebut ?? pourChampDate(besoin?.dateDebut)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="dureeMois" libelle="Durée (mois)" erreurs={erreurs?.dureeMois}>
            <Champ
              id="dureeMois"
              name="dureeMois"
              type="number"
              min={0}
              defaultValue={v("dureeMois", besoin?.dureeMois)}
              placeholder="6"
            />
          </ChampFormulaire>

          <ChampFormulaire id="lieu" libelle="Lieu de la mission" erreurs={erreurs?.lieu}>
            <Champ
              id="lieu"
              name="lieu"
              defaultValue={v("lieu", besoin?.lieu)}
              placeholder="Issy-les-Moulineaux"
            />
          </ChampFormulaire>

          <ChampFormulaire id="teletravail" libelle="Télétravail" erreurs={erreurs?.teletravail}>
            <Selecteur
              id="teletravail"
              name="teletravail"
              defaultValue={v("teletravail", besoin?.teletravail)}
            >
              <option value="">Non précisé</option>
              {TELETRAVAIL.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire titre="Pilotage">
          <ChampFormulaire
            id="entite"
            libelle="Entité porteuse"
            obligatoire
            aide="L'entité du groupe qui répond à ce besoin. Proposée d'après l'entité active."
            erreurs={erreurs?.entite}
          >
            <Selecteur
              id="entite"
              name="entite"
              required
              defaultValue={v("entite", besoin?.entite) || entiteActive}
            >
              {ENTITES.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire id="statut" libelle="Statut" obligatoire erreurs={erreurs?.statut}>
            <Selecteur
              id="statut"
              name="statut"
              required
              value={statut}
              onChange={(evenement) => setStatut(evenement.target.value)}
            >
              {STATUTS_BESOIN.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire id="priorite" libelle="Priorité" obligatoire erreurs={erreurs?.priorite}>
            <Selecteur
              id="priorite"
              name="priorite"
              required
              defaultValue={v("priorite", besoin?.priorite) || "NORMALE"}
            >
              {PRIORITES.map((entree) => (
                <option key={entree.valeur} value={entree.valeur}>
                  {entree.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          <ChampFormulaire
            id="proprietaireId"
            libelle="Pilote du besoin"
            erreurs={erreurs?.proprietaireId}
          >
            <Selecteur
              id="proprietaireId"
              name="proprietaireId"
              defaultValue={v("proprietaireId", besoin?.proprietaireId)}
            >
              {/* À la création, laisser vide revient à s'attribuer la fiche (voir
                  le service) : l'option le dit plutôt que de laisser croire à
                  une fiche « non attribuée ». */}
              <option value="">{besoin ? "Non attribué" : "Vous-même (par défaut)"}</option>
              {utilisateurs.map((utilisateur) => (
                <option key={utilisateur.id} value={utilisateur.id}>
                  {utilisateur.libelle}
                </option>
              ))}
            </Selecteur>
          </ChampFormulaire>

          {statut === "PERDU" ? (
            <ChampFormulaire
              id="motifPerte"
              libelle="Motif de la perte"
              obligatoire
              aide="C'est ce champ qui, cumulé, vous dira pourquoi vous perdez."
              erreurs={erreurs?.motifPerte}
            >
              <Champ
                id="motifPerte"
                name="motifPerte"
                defaultValue={v("motifPerte", besoin?.motifPerte)}
                placeholder="TJM trop élevé, concurrent déjà référencé…"
              />
            </ChampFormulaire>
          ) : null}

          <ChampFormulaire
            id="notes"
            libelle="Notes"
            className="sm:col-span-2"
            erreurs={erreurs?.notes}
          >
            <ZoneTexte
              id="notes"
              name="notes"
              rows={3}
              defaultValue={v("notes", besoin?.notes)}
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={besoin ? `/besoins/${besoin.id}` : "/besoins"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={besoin ? "Enregistrer" : "Créer le besoin"} />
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
