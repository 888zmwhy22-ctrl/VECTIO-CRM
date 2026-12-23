"use client";

/** Formulaire de besoin client (création et modification). */

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Carte, Champ, ZoneTexte, Bouton, BoutonLien } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  PRIORITE_PAR_DEFAUT,
  PRIORITES,
  SENIORITES,
  TELETRAVAIL,
} from "@/lib/referentiels";
import type { Entite } from "@/lib/entite";
import { ChoixOrigineBesoin } from "@/app/besoins/choix-origine";
import { NouveauCompteEnLigne } from "@/app/besoins/nouveau-compte-en-ligne";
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
  dateDebut: Date | null;
  dureeMois: number | null;
  lieu: string | null;
  teletravail: string | null;
  entite: string;
  priorite: string;
  proprietaireId: string | null;
  notes: string | null;
  origine: string;
  plateformeCode: string | null;
  appelOffres: boolean;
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
  societes,
  origines,
  plateformes,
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
  /**
   * Les sociétés où CETTE personne peut faire naître un besoin (lot 9d,
   * règle 32) : les siennes, jamais le Groupe. Le service le revérifie.
   */
  societes: { valeur: string; libelle: string }[];
  /** 09/12/2026 : les origines et plateformes actives (Administration › Origines des besoins). */
  origines: { valeur: string; libelle: string }[];
  plateformes: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  function v(champ: string, valeurFiche?: string | number | null): string {
    return saisie?.[champ] ?? (valeurFiche == null ? "" : String(valeurFiche));
  }

  // « + Nouveau compte » (19/12/2026) : le compte créé en ligne s'ajoute aux
  // options et se sélectionne, sans quitter la page ni perdre la saisie.
  const [optionsComptes, setOptionsComptes] = useState(comptes);
  const [compteChoisi, setCompteChoisi] = useState(v("compteId", besoin?.compteId) || compteParDefaut || "");
  const [compteAjoute, setCompteAjoute] = useState<string | null>(null);

  // LOT 10a : plus de statut dans ce formulaire. Il se CALCULE (CV envoyés,
  // RT, R+, D+), et la clôture — perdu ou abandonné, avec son motif — se fait
  // depuis la fiche, par son propre geste (`ClotureBesoin`).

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
            <ListeChoix
              id="compteId"
              name="compteId"
              options={optionsDeFiches(optionsComptes)}
              valeur={compteChoisi}
              surChangement={setCompteChoisi}
              placeholder="— Choisir —"
              enErreur={Boolean(erreurs?.compteId)}
            />
            <NouveauCompteEnLigne
              societes={societes}
              societeParDefaut={entiteActive}
              surCompte={(compte, existant) => {
                setOptionsComptes((avant) => (avant.some((o) => o.id === compte.id) ? avant : [...avant, { id: compte.id, libelle: compte.nom }]));
                setCompteChoisi(compte.id);
                setCompteAjoute(existant ? `« ${compte.nom} » existe déjà : il est sélectionné.` : `Compte « ${compte.nom} » créé et sélectionné.`);
              }}
            />
            {compteAjoute ? (
              <p className="mt-1 text-xs text-texte-doux" role="status" data-compte-ajoute="">
                {compteAjoute}
              </p>
            ) : null}
          </ChampFormulaire>

          <ChampFormulaire
            id="contactId"
            libelle="Demandeur"
            aide="La personne qui exprime le besoin."
            erreurs={erreurs?.contactId}
          >
            <ListeChoix
              id="contactId"
              name="contactId"
              options={optionsDeFiches(contacts)}
              valeurInitiale={v("contactId", besoin?.contactId)}
              libelleVide="Non identifié"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="origine"
            libelle="Origine du besoin"
            obligatoire={!besoin}
            aide="D'où vient ce besoin : un clic. Une plateforme ou un appel d'offres public coche « Appel d'offres »."
            className="sm:col-span-2"
          >
            <ChoixOrigineBesoin
              origines={origines}
              plateformes={plateformes}
              origineInitiale={v("origine", besoin?.origine)}
              plateformeInitiale={v("plateformeCode", besoin?.plateformeCode)}
              appelOffresInitial={saisie?.appelOffres ? saisie.appelOffres === "true" : (besoin?.appelOffres ?? false)}
              erreurOrigine={erreurs?.origine?.[0]}
              erreurPlateforme={erreurs?.plateformeCode?.[0]}
            />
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
            <ListeChoix
              id="seniorite"
              name="seniorite"
              options={SENIORITES}
              valeurInitiale={v("seniorite", besoin?.seniorite)}
              libelleVide="Non précisée"
            />
          </ChampFormulaire>

          {/* 23/12/2026 (décision de Louis) : le profil recherché se décrit
              dans une GRANDE zone, sur plusieurs lignes, comme la description.
              Même champ (`competences`) : la correspondance des profils en
              lit les mots, virgules et retours à la ligne compris. */}
          <ChampFormulaire
            id="competences"
            libelle="Profil recherché"
            aide="Compétences, expériences attendues, contexte du poste : une ligne par point, ou des virgules."
            className="sm:col-span-2"
            erreurs={erreurs?.competences}
          >
            <ZoneTexte
              id="competences"
              name="competences"
              rows={6}
              data-profil-recherche=""
              defaultValue={v("competences", besoin?.competences)}
              placeholder={"Spark, Databricks, Python, dbt\n5 ans d'expérience en data engineering…"}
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
            <ListeChoix
              id="teletravail"
              name="teletravail"
              options={TELETRAVAIL}
              valeurInitiale={v("teletravail", besoin?.teletravail)}
              libelleVide="Non précisé"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        <SectionFormulaire titre="Pilotage">
          <ChampFormulaire
            id="entite"
            libelle="Société porteuse"
            obligatoire
            aide="La société du groupe qui répond à ce besoin, parmi les vôtres. Proposée d'après l'entité active."
            erreurs={erreurs?.entite}
          >
            <ListeChoix
              id="entite"
              name="entite"
              options={societes}
              valeurInitiale={
                v("entite", besoin?.entite) ||
                (societes.some((societe) => societe.valeur === entiteActive)
                  ? entiteActive
                  : (societes[0]?.valeur ?? ""))
              }
            />
          </ChampFormulaire>

          <ChampFormulaire id="priorite" libelle="Priorité" obligatoire erreurs={erreurs?.priorite}>
            <ListeChoix
              id="priorite"
              name="priorite"
              options={PRIORITES}
              valeurInitiale={v("priorite", besoin?.priorite) || PRIORITE_PAR_DEFAUT}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="proprietaireId"
            libelle="Pilote du besoin"
            erreurs={erreurs?.proprietaireId}
          >
            {/* À la création, laisser vide revient à s'attribuer la fiche (voir
                le service) : l'option le dit plutôt que de laisser croire à
                une fiche « non attribuée ». */}
            <ListeChoix
              id="proprietaireId"
              name="proprietaireId"
              options={optionsDeFiches(utilisateurs)}
              valeurInitiale={v("proprietaireId", besoin?.proprietaireId)}
              libelleVide={besoin ? "Non attribué" : "Vous-même (par défaut)"}
            />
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
