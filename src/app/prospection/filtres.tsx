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
 *
 *  TROIS FILTRES VISIBLES (décision de Louis du 09/12/2026) : « Liste », « À
 *  appeler » (Aujourd'hui / À relancer / Tous) et la recherche libre. Tous
 *  les autres sont dans « Plus de filtres », replié — et le bouton dit combien
 *  y sont actifs, pour qu'un filtre caché ne s'oublie jamais.
 *
 *  CE QUI ÉTAIT CASSÉ (09/12/2026) : la recherche gardait son texte quand
 *  l'adresse changeait (« Réinitialiser », un filtre enregistré, un lien) —
 *  le champ disait « data » quand la sélection ne filtrait plus rien ; et la
 *  recherche partait 350 ms après la frappe avec les critères d'AVANT, ce qui
 *  annulait un filtre changé entre-temps.
 * =============================================================================
 */

import { DEPARTEMENTS, REGIONS, type CodeRegion } from "@/lib/regions";
import { TOUTES_LES_SOCIETES } from "@/lib/filtres-contacts";
import { useActionState, useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark, Download, ListChecks, ListPlus, Loader2, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { ListeChoix, optionsDeFiches, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, BoutonLien } from "@/components/ui/primitives";
import {
  brutDe,
  FILTRES_PAR_DEFAUT,
  filtresCachesActifs,
  lireFiltresBase,
  PORTEUR_NON_ATTRIBUES,
  versRequete,
  type FiltresBase,
} from "@/lib/filtres-prospection";
import {
  METIERS_PROSPECT,
  ORDRES_COMPTES_PROSPECTION,
  PARTAGES_FILTRE,
  PORTEES_PROSPECTION,
  SENIORITES,
  STATUTS_SELECTION_PROSPECTION,
} from "@/lib/referentiels";
import { cn } from "@/lib/utils";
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
  perimetreTotal,
  adresseExport,
}: {
  options: {
    secteurs: string[];
    comptes: OptionSimple[];
    listes: OptionSimple[];
    porteurs: OptionSimple[];
    /** 11/12/2026 : les sociétés du filtre « Société », et l'active (défaut). */
    societes: OptionSimple[];
    societeActive: string;
  };
  enregistres: FiltreEnregistre[];
  /** Vrai : on voit déjà toute la base, le choix de portée n'a pas d'objet. */
  perimetreTotal: boolean;
  /** L'export (règle 52, Founders) : absent pour qui ne peut pas exporter. */
  adresseExport: string | null;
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
  // Le champ SUIT L'ADRESSE : « Réinitialiser », un filtre enregistré ou un
  // lien changent la recherche sans passer par la frappe. Ajusté PENDANT le
  // rendu, le motif officiel de React (pièges connus).
  const [rechercheDeLAdresse, setRechercheDeLAdresse] = useState(filtres.recherche ?? "");
  if (rechercheDeLAdresse !== (filtres.recherche ?? "")) {
    setRechercheDeLAdresse(filtres.recherche ?? "");
    setRecherche(filtres.recherche ?? "");
  }
  useEffect(() => {
    if ((filtres.recherche ?? "") === recherche) return;
    const pause = setTimeout(() => {
      // Les critères À L'INSTANT où la pause se termine, pas ceux de la frappe :
      // un filtre changé entre-temps ne doit pas être annulé.
      const actuels = lireFiltresBase(brutDe(new URLSearchParams(window.location.search)));
      const requete = versRequete({ ...actuels, recherche: recherche.trim() || null });
      demarrer(() => router.replace(requete ? `${chemin}?${requete}` : chemin, { scroll: false }));
    }, 350);
    return () => clearTimeout(pause);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche]);

  const optionsSecteurs: OptionChoix[] = options.secteurs.map((s) => ({ valeur: s, libelle: s }));
  const actifs = versRequete({ ...filtres, portee: FILTRES_PAR_DEFAUT.portee }) !== "";
  const caches = filtresCachesActifs(filtres);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-end gap-2.5">
        {/* 1. La liste de prospection. */}
        <Champ libelle="Liste" actif={!!filtres.listeId}>
          <ListeChoix
            aria-label="Liste de prospection"
            options={optionsDeFiches(options.listes)}
            valeur={filtres.listeId ?? ""}
            libelleVide="Toutes les listes"
            messageVide="Aucune liste : créez-en une depuis « Listes »."
            surChangement={(listeId) => appliquer({ listeId: listeId || null })}
            className="w-[14rem]"
          />
        </Champ>
        {/* 2. À appeler : trois boutons, pas une liste — un clic. */}
        <Champ libelle="À appeler" actif={filtres.statut !== FILTRES_PAR_DEFAUT.statut}>
          <div role="group" aria-label="À appeler" className="flex h-10 rounded-lg border border-bordure bg-surface-basse p-0.5" data-filtre-a-appeler={filtres.statut}>
            {STATUTS_SELECTION_PROSPECTION.map((statut) => {
              const actif = filtres.statut === statut.valeur;
              return (
                <button
                  key={statut.valeur}
                  type="button"
                  aria-pressed={actif}
                  title={statut.aide}
                  data-statut={statut.valeur}
                  onClick={() => appliquer({ statut: statut.valeur })}
                  className={cn(
                    "rounded-md px-3 text-sm font-semibold",
                    actif ? "bg-marque text-sur-marque" : "text-texte-doux hover:text-texte",
                  )}
                >
                  {statut.libelle}
                </button>
              );
            })}
          </div>
        </Champ>
        {/* 3. La recherche libre. */}
        <label className="relative min-w-[14rem] flex-1">
          <span className="sr-only">Rechercher : nom, entreprise, métier, ville</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texte-faible" />
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Nom, entreprise, métier, ville…"
            data-recherche-appel=""
            className="h-10 w-full rounded-lg border border-bordure bg-surface-basse pr-9 pl-9 text-sm text-texte placeholder:text-texte-faible hover:border-bordure-forte focus:border-marque focus:outline-none"
          />
          {enCours ? (
            <Loader2 aria-hidden className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-marque-texte" />
          ) : null}
        </label>
        {enregistres.length > 0 ? (
          <ListeChoix
            aria-label="Filtres enregistrés"
            options={enregistres.map((f) => ({
              valeur: f.id,
              libelle: f.nom,
              aide: f.estAMoi ? (f.partage === "SOCIETES" ? "Partagé avec mes sociétés" : "Pour moi") : `Partagé par ${f.auteur}`,
            }))}
            valeur=""
            libelleVide="Filtres enregistrés…"
            surChangement={(id) => {
              const filtre = enregistres.find((f) => f.id === id);
              if (filtre) demarrer(() => router.replace(filtre.parametres ? `${chemin}?${filtre.parametres}` : chemin));
            }}
            className="w-[13rem]"
          />
        ) : null}
        {actifs ? (
          <Bouton
            type="button"
            variante="fantome"
            onClick={() => appliquer({ ...FILTRES_PAR_DEFAUT, portee: filtres.portee })}
            className="h-10"
            data-reinitialiser-filtres=""
          >
            <X aria-hidden className="size-4" />
            Réinitialiser
          </Bouton>
        ) : null}
      </div>

      <details className="group rounded-lg border border-bordure bg-surface" data-plus-de-filtres={caches}>
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-semibold text-marque-texte">
          <SlidersHorizontal aria-hidden className="size-4" />
          Plus de filtres
          {caches > 0 ? (
            <span className="rounded-full bg-marque px-2 text-xs text-sur-marque">{caches} actif{caches > 1 ? "s" : ""}</span>
          ) : null}
          <span className="ml-auto text-xs font-normal text-texte-doux">
            <span className="group-open:hidden">Afficher</span>
            <span className="hidden group-open:inline">Replier</span>
          </span>
        </summary>
        <div className="flex flex-col gap-3 border-t border-bordure p-3">
      <div className="flex flex-wrap items-end gap-2.5">
        {!perimetreTotal ? (
          <Champ libelle="Portée" actif={filtres.portee !== FILTRES_PAR_DEFAUT.portee}>
            <ListeChoix
              aria-label="Portée"
              options={PORTEES_PROSPECTION}
              valeur={filtres.portee}
              valeurInitiale={FILTRES_PAR_DEFAUT.portee}
              surChangement={(portee) => appliquer({ portee: portee as FiltresBase["portee"] })}
              className="w-[12rem]"
            />
          </Champ>
        ) : null}
        {/* 11/12/2026 : la société des CONTACTS (leur liaison, pas leur
            compte) — l'active par défaut, « Les deux » d'un clic. */}
        <Champ libelle="Société" actif={!!filtres.societe}>
          <ListeChoix
            aria-label="Société"
            options={[
              ...options.societes.map((societe) => ({ valeur: societe.id, libelle: societe.libelle })),
              { valeur: TOUTES_LES_SOCIETES, libelle: options.societes.length === 2 ? "Les deux" : "Toutes" },
            ]}
            valeur={filtres.societe ?? options.societeActive}
            valeurInitiale={options.societeActive}
            surChangement={(societe) => appliquer({ societe: societe === options.societeActive ? null : societe })}
            className="w-[11rem]"
          />
        </Champ>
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
        {/* 19/12/2026 (retours de Sophie) : la région, déduite d'un code
            postal — une information, jamais un accès. Depuis le 21/12/2026,
            celle du CONTACT (son code postal, sinon le siège du compte). */}
        <Champ libelle="Région" actif={filtres.regions.length > 0}>
          <ListeChoix
            multiple
            aria-label="Région"
            options={REGIONS}
            valeur={filtres.regions}
            placeholder="Toutes"
            surChangement={(regions) => appliquer({ regions: regions as CodeRegion[] })}
            className="w-[14rem]"
          />
        </Champ>
        {/* 21/12/2026 (lot « Territoires ») : le département du CONTACT, même
            règle que la région ; les deux s'ajoutent. */}
        <Champ libelle="Département" actif={filtres.departements.length > 0}>
          <ListeChoix
            multiple
            aria-label="Département"
            options={DEPARTEMENTS}
            valeur={filtres.departements}
            placeholder="Tous"
            surChangement={(departements) => appliquer({ departements })}
            className="w-[14rem]"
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

      </div>
      <div className="flex flex-wrap items-center gap-2">
        <EnregistrerFiltre requete={versRequete(filtres)} />
        <BoutonLien href="/listes" variante="secondaire" className="h-10">
          <ListChecks aria-hidden className="size-4" />
          Listes
        </BoutonLien>
        <BoutonLien href="/listes/nouveau" variante="secondaire" className="h-10">
          <ListPlus aria-hidden className="size-4" />
          Nouvelle liste
        </BoutonLien>
        {adresseExport ? (
          <BoutonLien href={adresseExport} variante="secondaire" className="h-10" prefetch={false}>
            <Download aria-hidden className="size-4" />
            Exporter
          </BoutonLien>
        ) : null}
      </div>
      {enregistres.some((f) => f.estAMoi) ? (
        <MesFiltres filtres={enregistres.filter((f) => f.estAMoi)} />
      ) : null}
      <p className="text-xs text-texte-doux">Changer un critère commence une nouvelle session.</p>
        </div>
      </details>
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
