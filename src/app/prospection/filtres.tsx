"use client";

/**
 * =============================================================================
 *  Les filtres de la base de prospection (lot 10c)
 * =============================================================================
 *  LES CRITÈRES VIVENT DANS L'ADRESSE, comme partout dans le CRM : une
 *  sélection se partage par un lien, et « Appeler cette sélection » emporte
 *  exactement ce qu'on voit. Ce composant ne fait que réécrire l'adresse —
 *  avec `lireFiltresBase` et `versRequete`, les deux seules fonctions qui
 *  parlent cette langue (`src/lib/filtres-prospection.ts`).
 * =============================================================================
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark, Loader2, Search, Trash2, X } from "lucide-react";
import { ListeChoix, optionsDeFiches, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton } from "@/components/ui/primitives";
import {
  brutDe,
  FILTRES_PAR_DEFAUT,
  lireFiltresBase,
  PORTEUR_NON_ATTRIBUES,
  versRequete,
  type FiltresBase,
} from "@/lib/filtres-prospection";
import {
  METIERS_PROSPECT,
  ORDRES_COMPTES_PROSPECTION,
  PARTAGES_FILTRE,
  SENIORITES,
  STATUTS_SELECTION_PROSPECTION,
} from "@/lib/referentiels";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerFiltre, supprimerFiltre } from "./actions";

type FiltreEnregistre = {
  id: string;
  nom: string;
  parametres: string;
  partage: string;
  estAMoi: boolean;
  auteur: string;
};

export function FiltresProspection({
  options,
  enregistres,
}: {
  options: {
    secteurs: string[];
    comptes: OptionSimple[];
    listes: OptionSimple[];
    porteurs: OptionSimple[];
  };
  enregistres: FiltreEnregistre[];
}) {
  const router = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const [enCours, demarrer] = useTransition();
  const filtres = lireFiltresBase(brutDe(parametres));

  /** Applique de nouveaux critères : la page et le prospect choisi repartent de zéro. */
  function appliquer(nouveaux: Partial<FiltresBase>) {
    const requete = versRequete({ ...filtres, ...nouveaux });
    demarrer(() => router.replace(requete ? `${chemin}?${requete}` : chemin, { scroll: false }));
  }

  // La recherche suit la frappe avec une courte pause, comme `BarreFiltres`.
  const [recherche, setRecherche] = useState(filtres.recherche ?? "");
  useEffect(() => {
    if ((filtres.recherche ?? "") === recherche) return;
    const pause = setTimeout(() => appliquer({ recherche: recherche.trim() || null }), 350);
    return () => clearTimeout(pause);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche]);

  const optionsSecteurs: OptionChoix[] = options.secteurs.map((s) => ({ valeur: s, libelle: s }));
  const actifs = versRequete({ ...filtres, portee: FILTRES_PAR_DEFAUT.portee }) !== "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Rechercher dans la base</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texte-faible" />
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Nom, entreprise, poste, ville, information…"
            className="h-10 w-full rounded-lg border border-bordure bg-surface-basse pr-9 pl-9 text-sm text-texte placeholder:text-texte-faible hover:border-bordure-forte focus:border-marque focus:outline-none"
          />
          {enCours ? (
            <Loader2 aria-hidden className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-marque-texte" />
          ) : null}
        </label>
        {enregistres.length > 0 ? (
          <Champ libelle="Filtres enregistrés">
            <ListeChoix
              aria-label="Filtres enregistrés"
              options={enregistres.map((f) => ({
                valeur: f.id,
                libelle: f.nom,
                aide: f.estAMoi ? (f.partage === "SOCIETES" ? "Partagé avec mes sociétés" : "Pour moi") : `Partagé par ${f.auteur}`,
              }))}
              valeur=""
              libelleVide="Ouvrir un filtre…"
              surChangement={(id) => {
                const filtre = enregistres.find((f) => f.id === id);
                if (filtre) demarrer(() => router.replace(filtre.parametres ? `${chemin}?${filtre.parametres}` : chemin));
              }}
              className="w-[14rem]"
            />
          </Champ>
        ) : null}
      </div>

      <div className="flex flex-wrap items-end gap-2.5">
        <Champ libelle="Métier du prospect" actif={filtres.metiers.length > 0}>
          <ListeChoix
            multiple
            aria-label="Métier du prospect"
            options={METIERS_PROSPECT}
            valeur={filtres.metiers}
            placeholder="Tous les métiers"
            surChangement={(metiers) => appliquer({ metiers: metiers as FiltresBase["metiers"] })}
            className="w-[13rem]"
          />
        </Champ>
        <Champ libelle="Secteur" actif={filtres.secteurs.length > 0}>
          <ListeChoix
            multiple
            aria-label="Secteur"
            options={optionsSecteurs}
            valeur={filtres.secteurs}
            placeholder="Tous les secteurs"
            messageVide="Aucun secteur renseigné sur vos comptes."
            surChangement={(secteurs) => appliquer({ secteurs })}
            className="w-[12rem]"
          />
        </Champ>
        <Champ libelle="Entreprise" actif={!!filtres.compteId}>
          <ListeChoix
            aria-label="Entreprise"
            options={optionsDeFiches(options.comptes)}
            valeur={filtres.compteId ?? ""}
            libelleVide="Toutes"
            surChangement={(compteId) => appliquer({ compteId: compteId || null })}
            className="w-[12rem]"
          />
        </Champ>
        <Champ libelle="Localisation" actif={!!filtres.localisation}>
          <ChampTexte
            valeur={filtres.localisation ?? ""}
            placeholder="Ville, région…"
            surValidation={(localisation) => appliquer({ localisation: localisation || null })}
          />
        </Champ>
        <Champ libelle="Séniorité" actif={filtres.seniorites.length > 0}>
          <ListeChoix
            multiple
            aria-label="Séniorité"
            options={SENIORITES}
            valeur={filtres.seniorites}
            placeholder="Toutes"
            surChangement={(seniorites) => appliquer({ seniorites })}
            className="w-[12rem]"
          />
        </Champ>
        <Champ libelle="Statut" actif={filtres.statut !== FILTRES_PAR_DEFAUT.statut}>
          <ListeChoix
            aria-label="Statut"
            options={STATUTS_SELECTION_PROSPECTION}
            valeur={filtres.statut}
            valeurInitiale={FILTRES_PAR_DEFAUT.statut}
            surChangement={(statut) => appliquer({ statut: statut as FiltresBase["statut"] })}
            className="w-[12rem]"
          />
        </Champ>
        <Champ libelle="Comptes" actif={filtres.comptes !== FILTRES_PAR_DEFAUT.comptes}>
          <ListeChoix
            aria-label="Comptes"
            options={ORDRES_COMPTES_PROSPECTION}
            valeur={filtres.comptes}
            valeurInitiale={FILTRES_PAR_DEFAUT.comptes}
            surChangement={(comptes) => appliquer({ comptes: comptes as FiltresBase["comptes"] })}
            className="w-[11rem]"
          />
        </Champ>
        {options.listes.length > 0 ? (
          <Champ libelle="Liste" actif={!!filtres.listeId}>
            <ListeChoix
              aria-label="Liste de prospection"
              options={optionsDeFiches(options.listes)}
              valeur={filtres.listeId ?? ""}
              libelleVide="Toutes"
              surChangement={(listeId) => appliquer({ listeId: listeId || null })}
              className="w-[11rem]"
            />
          </Champ>
        ) : null}
        {/* Toujours proposé depuis le 08/12/2026 : même seul, un BM choisit
            entre ses contacts et les NON ATTRIBUÉS de tout le groupe. */}
        {options.porteurs.length > 0 ? (
          <Champ libelle="Suivis par" actif={!!filtres.porteurId}>
            <ListeChoix
              aria-label="Suivis par"
              options={[
                { valeur: PORTEUR_NON_ATTRIBUES, libelle: "Non attribués (tout le groupe)" },
                ...optionsDeFiches(options.porteurs),
              ]}
              valeur={filtres.porteurId ?? ""}
              libelleVide="Les miens et les non attribués"
              surChangement={(porteurId) => appliquer({ porteurId: porteurId || null })}
              className="w-[12rem]"
            />
          </Champ>
        ) : null}

        {actifs ? (
          <Bouton
            type="button"
            variante="fantome"
            onClick={() => appliquer({ ...FILTRES_PAR_DEFAUT, portee: filtres.portee })}
            className="h-10"
          >
            <X aria-hidden className="size-4" />
            Réinitialiser
          </Bouton>
        ) : null}
        <EnregistrerFiltre requete={versRequete(filtres)} />
      </div>

      {enregistres.some((f) => f.estAMoi) ? (
        <MesFiltres filtres={enregistres.filter((f) => f.estAMoi)} />
      ) : null}
    </div>
  );
}

/** Un libellé au-dessus d'un filtre ; liseré bleu quand le filtre est actif. */
function Champ({ libelle, actif = false, children }: { libelle: string; actif?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className={actif ? "text-xs font-semibold text-marque-texte" : "text-xs font-semibold text-texte-doux"}>
        {libelle}
      </span>
      {children}
    </div>
  );
}

/** Un champ texte qui ne s'applique qu'à la validation (Entrée ou sortie du champ). */
function ChampTexte({
  valeur,
  placeholder,
  surValidation,
}: {
  valeur: string;
  placeholder: string;
  surValidation: (valeur: string) => void;
}) {
  const [texte, setTexte] = useState(valeur);
  // Ajuster l'état PENDANT le rendu quand l'adresse change (Réinitialiser) :
  // le motif officiel de React, sans passe de plus (pièges connus).
  const [precedente, setPrecedente] = useState(valeur);
  if (precedente !== valeur) {
    setPrecedente(valeur);
    setTexte(valeur);
  }
  return (
    <input
      type="text"
      value={texte}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={() => texte.trim() !== valeur && surValidation(texte.trim())}
      onKeyDown={(e) => {
        if (e.key === "Enter") surValidation(texte.trim());
      }}
      className="h-10 w-[11rem] rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte placeholder:text-texte-faible hover:border-bordure-forte focus:border-marque focus:outline-none"
    />
  );
}

/** « Enregistrer ce filtre » : un nom, pour soi ou pour ses sociétés. */
function EnregistrerFiltre({ requete }: { requete: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [etat, soumettre, enCours] = useActionState(enregistrerFiltre, null);
  const [partage, setPartage] = useState("PRIVE");

  // Une fois enregistré, le panneau se referme : ajusté pendant le rendu.
  const [dernier, setDernier] = useState(etat);
  if (dernier !== etat) {
    setDernier(etat);
    if (etat?.succes) setOuvert(false);
  }

  if (!ouvert) {
    return (
      <Bouton type="button" variante="secondaire" className="h-10" onClick={() => setOuvert(true)}>
        <Bookmark aria-hidden className="size-4" />
        Enregistrer ce filtre
      </Bouton>
    );
  }
  return (
    <form action={soumettre} className="flex flex-wrap items-end gap-2 rounded-lg border border-bordure bg-surface-haute p-2">
      <input type="hidden" name="parametres" value={requete} />
      <input type="hidden" name="partage" value={partage} />
      <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
        Nom du filtre
        <input
          name="nom"
          required
          autoFocus
          maxLength={80}
          placeholder="Décideurs Data · IDF"
          className="h-9 w-[14rem] rounded-lg border border-bordure bg-surface-basse px-3 text-sm font-normal text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none"
        />
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-texte-doux">Visible par</span>
        <ListeChoix
          aria-label="Visible par"
          options={PARTAGES_FILTRE}
          valeur={partage}
          valeurInitiale="PRIVE"
          surChangement={setPartage}
          className="w-[14rem]"
        />
      </div>
      <Bouton type="submit" variante="principal" taille="sm" className="h-9" disabled={enCours}>
        Enregistrer
      </Bouton>
      <Bouton type="button" variante="fantome" taille="sm" className="h-9" onClick={() => setOuvert(false)}>
        Annuler
      </Bouton>
      {etat && !etat.succes ? <p role="alert" className="w-full text-xs text-danger">{etat.message}</p> : null}
    </form>
  );
}

/** Mes filtres, avec de quoi les supprimer. Ceux des autres ne se suppriment pas d'ici. */
function MesFiltres({ filtres }: { filtres: FiltreEnregistre[] }) {
  const [enCours, demarrer] = useTransition();
  return (
    <details className="text-xs text-texte-doux">
      <summary className="cursor-pointer select-none">Gérer mes filtres enregistrés ({filtres.length})</summary>
      <ul className="mt-2 flex flex-wrap gap-2">
        {filtres.map((filtre) => (
          <li key={filtre.id} className="inline-flex items-center gap-2 rounded-lg border border-bordure bg-surface px-2.5 py-1.5 text-sm text-texte">
            {filtre.nom}
            <span className="text-xs text-texte-faible">
              {filtre.partage === "SOCIETES" ? "partagé" : "pour moi"}
            </span>
            <button
              type="button"
              disabled={enCours}
              aria-label={`Supprimer le filtre « ${filtre.nom} »`}
              onClick={() => demarrer(async () => void (await supprimerFiltre(filtre.id)))}
              className="rounded p-1 text-texte-faible hover:bg-danger-doux hover:text-danger"
            >
              <Trash2 aria-hidden className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
