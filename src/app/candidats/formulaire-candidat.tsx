"use client";

/**
 * =============================================================================
 *  Formulaire de candidat (création et modification)
 * =============================================================================
 *  Un seul composant pour les deux usages, comme pour les contacts : les deux
 *  écrans ne peuvent pas diverger.
 *
 *  La section « Pour passer en EC1 » regroupe exactement ce qu'exige la règle
 *  de passage (docs/VISION.md, section 3 bis) : on voit d'un coup d'œil ce
 *  qu'il reste à demander au candidat.
 *
 *  Il vérifie aussi les doublons PENDANT la saisie : en quittant le champ
 *  email, téléphone, LinkedIn, prénom ou nom, il demande au serveur si une
 *  fiche ressemble, et affiche l'alerte avant l'enregistrement.
 * =============================================================================
 */

import { ChampSalaire } from "@/components/ui/champ-salaire";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, ShieldAlert, ShieldOff, Sparkles } from "lucide-react";
import { Carte, Champ, ZoneTexte, Bouton, BoutonLien } from "@/components/ui/primitives";
import { FORMATS_CV, ZoneDepot } from "@/components/ui/zone-depot";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  nationalitesSaisissables,
  LEVIERS,
  MOBILITES,
  SENIORITES,
  STATUTS_CANDIDAT,
  TELETRAVAIL,
  TYPES_CONTRAT,
  remunerationDe,
} from "@/lib/referentiels";
import type { CorrespondanceCandidat } from "@/lib/dedoublonnage";
import type { OptionSimple } from "@/lib/options-formulaire";
import type { ResultatAction } from "@/lib/validations";
import { lireFichierCandidat, verifierDoublonsCandidat } from "@/app/candidats/actions";
import { ParcoursPropose, parcoursAEnvoyer, type LigneParcours } from "@/components/ui/parcours-propose";
import type { LectureCandidat } from "@/lib/services/pre-remplissage";
import { AlerteDoublons } from "@/app/candidats/alerte-doublons";
import { ChoixSource, type Cooptation, type OptionSource } from "@/components/candidats/choix-source";

export type CandidatModifiable = {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
  telephone: string | null;
  linkedinUrl: string | null;
  titre: string | null;
  competences: string | null;
  seniorite: string | null;
  anneesExperience: number | null;
  disponibleLe: Date | null;
  delaiDisponibilite?: string | null;
  nationaliteCategorie?: string | null;
  autorisationTravail: string | null;
  titreSejourJusquau: Date | null;
  typeContrat: string | null;
  pretentionSalaireCentimes: number | null;
  pretentionTjm: number | null;
  /** Lot 15 : faux quand la prétention est réservée à ce lecteur. */
  remunerationRecrutementVisible?: boolean;
  leviers: { levier: string }[];
  levierCommentaire: string | null;
  localisation: string | null;
  mobilite: string | null;
  mobiliteDetail: string | null;
  teletravail: string | null;
  statut: string;
  source: string;
  /** 09/12/2026 : qui a sourcé, et qui a coopté. */
  sourceParId?: string | null;
  coopteParUtilisateurId?: string | null;
  coopteParCandidatId?: string | null;
  coopteParNom?: string | null;
  proprietaireId: string | null;
  notes: string | null;
  optOut: boolean;
};

/** Champs dont la valeur sert à reconnaître un doublon. */
const CHAMPS_SURVEILLES = ["email", "telephone", "linkedinUrl", "prenom", "nom"] as const;

/** « 2026-11-03 » pour un `<input type="date">`, en date LOCALE. */
function versChampDate(date: Date | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  const mois = String(d.getMonth() + 1).padStart(2, "0");
  const jour = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mois}-${jour}`;
}

/** Les champs qu'un fichier lu peut remplir, et d'où vient chacun. */
function champsProposes(lecture: LectureCandidat): Record<string, string> {
  const { champs } = lecture;
  return {
    prenom: champs.prenom ?? "",
    nom: champs.nom ?? "",
    titre: champs.titre ?? "",
    email: champs.email ?? "",
    telephone: champs.telephone ?? "",
    linkedinUrl: champs.linkedinUrl ?? "",
    localisation: champs.localisation ?? "",
    anneesExperience: champs.anneesExperience ? String(champs.anneesExperience) : "",
    competences: champs.competences.join(", "),
  };
}

const LIBELLES_CHAMPS: Record<string, string> = {
  prenom: "prénom",
  nom: "nom",
  titre: "poste",
  email: "email",
  telephone: "téléphone",
  linkedinUrl: "LinkedIn",
  localisation: "localisation",
  anneesExperience: "années d'expérience",
  competences: "compétences",
  source: "source",
};

export function FormulaireCandidat({
  action,
  candidat,
  utilisateurs,
  sources,
  consultants = [],
  peutChangerSourcePar = false,
  preRemplissage = false,
}: {
  action: (etatPrecedent: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  candidat?: CandidatModifiable;
  utilisateurs: OptionSimple[];
  /** 09/12/2026 : les sources actives (plus l'actuelle), lues en base. */
  sources: OptionSource[];
  consultants?: OptionSimple[];
  /** `GERER_SOURCING` : seul un Founder corrige « Sourcé par ». */
  peutChangerSourcePar?: boolean;
  /** Lot « Pré-remplissage » : un fichier déposé remplit les champs vides (interrupteur). */
  preRemplissage?: boolean;
}) {
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);
  const formulaire = useRef<HTMLFormElement>(null);
  const [correspondances, setCorrespondances] = useState<CorrespondanceCandidat[]>([]);
  const [, demarrerVerification] = useTransition();

  // LOT « PRÉ-REMPLISSAGE » : le fichier lu ne remplit que les champs
  // VIDES — ce qui a été tapé n'est jamais écrasé, même esprit que la règle 5.
  // Les champs du formulaire sont libres (`defaultValue`) : on recompose leurs
  // valeurs, on remonte les sections (`cle`), et le fichier, lui, reste dans
  // sa zone de dépôt, qui n'est pas remontée.
  const [prerempli, setPrerempli] = useState<Record<string, string> | null>(null);
  const [leviersPrerempli, setLeviersPrerempli] = useState<Set<string> | null>(null);
  const [cle, setCle] = useState(0);
  const [lectureEnCours, setLectureEnCours] = useState(false);
  const [lecture, setLecture] = useState<LectureCandidat | null>(null);
  const [messageLecture, setMessageLecture] = useState<string | null>(null);
  const [remplis, setRemplis] = useState<string[]>([]);
  const [parcours, setParcours] = useState<LigneParcours[]>([]);

  const erreurs = etat?.succes === false ? etat.erreurs : undefined;
  const saisie = etat?.succes === false ? etat.valeurs : undefined;
  function v(champ: string, valeurFiche?: string | number | null): string {
    return saisie?.[champ] ?? prerempli?.[champ] ?? (valeurFiche == null ? "" : String(valeurFiche));
  }

  async function lireLeFichier(fichier: File | null) {
    setLecture(null);
    setMessageLecture(null);
    setRemplis([]);
    setParcours([]);
    if (!fichier || !preRemplissage || candidat) return;

    setLectureEnCours(true);
    const envoi = new FormData();
    envoi.set("cv", fichier);
    const resultat = await lireFichierCandidat(envoi);
    setLectureEnCours(false);
    if (!resultat.succes) {
      setMessageLecture(resultat.message);
      return;
    }
    const lu = resultat.donnees;

    const actuelles: Record<string, string> = {};
    const donnees = formulaire.current ? new FormData(formulaire.current) : new FormData();
    for (const [champ, valeur] of donnees.entries()) {
      if (typeof valeur === "string" && champ !== "leviers") actuelles[champ] = valeur;
    }
    const fusion = { ...actuelles };
    const nouveaux: string[] = [];
    for (const [champ, valeur] of Object.entries(champsProposes(lu))) {
      if (valeur && !(actuelles[champ] ?? "").trim()) {
        fusion[champ] = valeur;
        nouveaux.push(champ);
      }
    }
    // Un export LinkedIn dit d'où vient la personne (registre RGPD) ; une
    // source déjà choisie à la main reste la sienne.
    if (lu.origine === "LINKEDIN" && (actuelles.source ?? "SAISIE_MANUELLE") === "SAISIE_MANUELLE") {
      fusion.source = "LINKEDIN";
      nouveaux.push("source");
    }
    fusion.optOut = donnees.get("optOut") === "on" ? "on" : "";

    setLeviersPrerempli(new Set(donnees.getAll("leviers").map(String)));
    setPrerempli(fusion);
    setCle((valeur) => valeur + 1);
    setLecture(lu);
    setRemplis(nouveaux);
    setCorrespondances(lu.correspondances);
    setParcours(
      lu.experiences.map((experience) => ({
        garder: true,
        entreprise: experience.entreprise,
        role: experience.role ?? "",
        debut: experience.debut ?? "",
        fin: experience.fin ?? "",
        aVerifier: experience.aVerifier,
        compte: experience.compte,
      })),
    );
  }

  // Ces deux choix commandent l'affichage d'autres champs : la date du titre
  // de séjour, et la prétention qui compte (salaire, TJM, ou les deux).
  const [autorisation, setAutorisation] = useState(
    v("autorisationTravail", candidat?.autorisationTravail),
  );
  const [typeContrat, setTypeContrat] = useState(v("typeContrat", candidat?.typeContrat));
  const [source, setSource] = useState(v("source", candidat?.source) || "SAISIE_MANUELLE");
  const [cooptation, setCooptation] = useState<Cooptation>({
    coopteParUtilisateurId: v("coopteParUtilisateurId", candidat?.coopteParUtilisateurId) || null,
    coopteParCandidatId: v("coopteParCandidatId", candidat?.coopteParCandidatId) || null,
    coopteParNom: v("coopteParNom", candidat?.coopteParNom) || null,
  });

  const leviersCoches = leviersPrerempli ?? new Set(candidat?.leviers.map((ligne) => ligne.levier) ?? []);

  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/candidats/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  function verifierDoublons() {
    if (!formulaire.current) return;
    const donnees = new FormData(formulaire.current);
    const criteres: Record<string, string> = {};
    for (const champ of CHAMPS_SURVEILLES) {
      const valeur = String(donnees.get(champ) ?? "").trim();
      if (valeur) criteres[champ] = valeur;
    }
    if (Object.keys(criteres).length === 0) {
      setCorrespondances([]);
      return;
    }
    if (candidat) criteres.idExclu = candidat.id;

    demarrerVerification(async () => {
      setCorrespondances(await verifierDoublonsCandidat(criteres));
    });
  }

  const surveille = { onBlur: verifierDoublons };

  return (
    <form ref={formulaire} action={envoyer}>
      <Carte className="overflow-hidden">
        <AlerteDoublons correspondances={correspondances} />
        {etat?.succes === false ? (
          <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} />
        ) : null}

        {candidat ? null : (
          <SectionFormulaire
            titre={preRemplissage ? "Partir d'un CV ou d'un export LinkedIn" : "CV"}
            description={
              preRemplissage
                ? "Déposez le fichier : les champs vides se remplissent, à vérifier avant d'enregistrer. Il est rangé comme CV de la fiche."
                : "Facultatif. Joint maintenant, il valide la fiche : il faudra l'avoir pour l'EC1 et pour tout RT."
            }
          >
            <ZoneDepot
              name="cv"
              aria-label="CV ou export LinkedIn"
              texte={preRemplissage ? "Glisse le CV ou l'export PDF LinkedIn ici, ou clique pour le choisir" : "Glisse le CV ici ou clique pour le choisir"}
              formats={FORMATS_CV}
              surChoix={preRemplissage ? lireLeFichier : undefined}
              className="sm:col-span-2"
            />
            <EtatDeLecture
              enCours={lectureEnCours}
              lecture={lecture}
              message={messageLecture}
              remplis={remplis}
            />
          </SectionFormulaire>
        )}

        <div key={cle}>
        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire titre="Identité" description="Qui est le candidat.">
          <ChampFormulaire id="prenom" libelle="Prénom" obligatoire erreurs={erreurs?.prenom}>
            <Champ id="prenom" name="prenom" defaultValue={v("prenom", candidat?.prenom)} required autoComplete="off" {...surveille} />
          </ChampFormulaire>
          <ChampFormulaire id="nom" libelle="Nom" obligatoire erreurs={erreurs?.nom}>
            <Champ id="nom" name="nom" defaultValue={v("nom", candidat?.nom)} required autoComplete="off" {...surveille} />
          </ChampFormulaire>
          <ChampFormulaire id="titre" libelle="Poste" erreurs={erreurs?.titre}>
            <Champ id="titre" name="titre" defaultValue={v("titre", candidat?.titre)} placeholder="Data Engineer" />
          </ChampFormulaire>
          <ChampFormulaire id="seniorite" libelle="Séniorité" erreurs={erreurs?.seniorite}>
            <ListeChoix
              id="seniorite"
              name="seniorite"
              options={SENIORITES}
              valeurInitiale={v("seniorite", candidat?.seniorite)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>
        </SectionFormulaire>


        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Coordonnées"
          description="Email, téléphone et LinkedIn désignent une seule personne : deux fiches ne peuvent pas les partager."
        >
          <ChampFormulaire id="email" libelle="Email" erreurs={erreurs?.email}>
            <Champ id="email" name="email" type="email" defaultValue={v("email", candidat?.email)} aria-invalid={Boolean(erreurs?.email)} {...surveille} />
          </ChampFormulaire>
          <ChampFormulaire id="telephone" libelle="Téléphone" erreurs={erreurs?.telephone}>
            <Champ id="telephone" name="telephone" type="tel" defaultValue={v("telephone", candidat?.telephone)} placeholder="06 12 34 56 78" aria-invalid={Boolean(erreurs?.telephone)} {...surveille} />
          </ChampFormulaire>
          <ChampFormulaire id="linkedinUrl" libelle="Profil LinkedIn" className="sm:col-span-2" erreurs={erreurs?.linkedinUrl}>
            <Champ id="linkedinUrl" name="linkedinUrl" defaultValue={v("linkedinUrl", candidat?.linkedinUrl)} placeholder="linkedin.com/in/…" aria-invalid={Boolean(erreurs?.linkedinUrl)} {...surveille} />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Compétences"
          description="La suggestion de candidats sur un besoin compare ce texte aux compétences demandées."
        >
          <ChampFormulaire
            id="competences"
            libelle="Compétences"
            className="sm:col-span-2"
            aide="En texte libre, séparées par des virgules : « Python, Spark, Azure Data Factory »."
            erreurs={erreurs?.competences}
          >
            <ZoneTexte id="competences" name="competences" rows={2} defaultValue={v("competences", candidat?.competences)} />
          </ChampFormulaire>
          <ChampFormulaire id="anneesExperience" libelle="Années d'expérience" erreurs={erreurs?.anneesExperience}>
            <Champ id="anneesExperience" name="anneesExperience" type="number" min={0} max={60} defaultValue={v("anneesExperience", candidat?.anneesExperience)} />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Pour passer en EC1"
          description="Ce qu'exige le premier entretien, en plus du CV joint : disponibilité, autorisation de travail, prétention, levier, localisation."
        >
          {/* 29/12/2026 : la disponibilité se dit d'abord en DÉLAI ; la date
              précise est facultative et prime quand elle est connue. */}
          <ChampFormulaire id="delaiDisponibilite" libelle="Disponibilité" erreurs={erreurs?.delaiDisponibilite}>
            <ListeChoix
              id="delaiDisponibilite"
              name="delaiDisponibilite"
              options={DELAIS_DISPONIBILITE}
              valeurInitiale={v("delaiDisponibilite", candidat?.delaiDisponibilite ?? null)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>

          <ChampFormulaire id="disponibleLe" libelle="Date précise (facultative)" aide="Si elle est connue : elle prime sur le délai." erreurs={erreurs?.disponibleLe}>
            <Champ id="disponibleLe" name="disponibleLe" type="date" defaultValue={saisie?.disponibleLe ?? prerempli?.disponibleLe ?? versChampDate(candidat?.disponibleLe)} />
          </ChampFormulaire>

          <ChampFormulaire
            id="nationaliteCategorie"
            libelle="Nationalité"
            aide="Française, UE ou Hors UE. Elle ne remplit pas l'autorisation de travail, qui se renseigne à part."
            erreurs={erreurs?.nationaliteCategorie}
          >
            <ListeChoix
              id="nationaliteCategorie"
              name="nationaliteCategorie"
              options={nationalitesSaisissables(candidat?.nationaliteCategorie)}
              valeurInitiale={v("nationaliteCategorie", candidat?.nationaliteCategorie ?? null)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="autorisationTravail"
            libelle="Autorisation de travail en France"
            aide="Le droit de travailler en France, renseigné à la main : il ne se déduit jamais de la nationalité."
            erreurs={erreurs?.autorisationTravail}
          >
            <ListeChoix
              id="autorisationTravail"
              name="autorisationTravail"
              options={AUTORISATIONS_TRAVAIL}
              valeur={autorisation}
              surChangement={setAutorisation}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>

          <ChampFormulaire id="typeContrat" libelle="Statut recherché" erreurs={erreurs?.typeContrat}>
            <ListeChoix
              id="typeContrat"
              name="typeContrat"
              options={TYPES_CONTRAT}
              valeur={typeContrat}
              surChangement={setTypeContrat}
              libelleVide="Non renseigné"
            />
          </ChampFormulaire>

          {remunerationDe(typeContrat) === "SALAIRE" || remunerationDe(typeContrat) === "LES_DEUX" ? (
            <ChampFormulaire id="pretentionSalaire" libelle="Prétention salariale" erreurs={erreurs?.pretentionSalaireCentimes}>
              <ChampSalaire
                id="pretentionSalaire"
                name="pretentionSalaireCentimes"
                valeurInitialeCentimes={
                  Number(v("pretentionSalaireCentimes", candidat?.pretentionSalaireCentimes)) || null
                }
              />
            </ChampFormulaire>
          ) : null}
          {remunerationDe(typeContrat) === "TJM" || remunerationDe(typeContrat) === "LES_DEUX" ? (
            <ChampFormulaire id="pretentionTjm" libelle="Prétention (TJM, €)" erreurs={erreurs?.pretentionTjm}>
              <Champ id="pretentionTjm" name="pretentionTjm" type="number" min={0} defaultValue={v("pretentionTjm", candidat?.pretentionTjm)} />
            </ChampFormulaire>
          ) : null}
          {candidat?.remunerationRecrutementVisible === false ? (
            <p className="text-xs text-texte-doux sm:col-span-2">
              Prétention réservée : si elle est déjà renseignée, elle n&apos;est ni affichée ni modifiée ici. Vous pouvez
              la saisir si elle est vide.
            </p>
          ) : null}

          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-xs font-medium text-texte-doux">
              Leviers — ce qui le ferait bouger
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {LEVIERS.map((levier) => (
                <label key={levier.valeur} className="flex cursor-pointer items-center gap-1.5 text-sm text-texte">
                  <input
                    type="checkbox"
                    name="leviers"
                    value={levier.valeur}
                    defaultChecked={leviersCoches.has(levier.valeur)}
                    className="size-3.5 accent-marque"
                  />
                  {levier.libelle}
                </label>
              ))}
            </div>
          </fieldset>
          <ChampFormulaire id="levierCommentaire" libelle="Commentaire sur les leviers" className="sm:col-span-2" erreurs={erreurs?.levierCommentaire}>
            <Champ id="levierCommentaire" name="levierCommentaire" defaultValue={v("levierCommentaire", candidat?.levierCommentaire)} placeholder="Veut quitter le grand groupe, cherche un projet cloud…" />
          </ChampFormulaire>

          <ChampFormulaire id="localisation" libelle="Localisation (ville)" erreurs={erreurs?.localisation}>
            <Champ id="localisation" name="localisation" defaultValue={v("localisation", candidat?.localisation)} placeholder="Lyon" />
          </ChampFormulaire>
          <ChampFormulaire id="mobilite" libelle="Mobilité acceptée" erreurs={erreurs?.mobilite}>
            <ListeChoix
              id="mobilite"
              name="mobilite"
              options={MOBILITES}
              valeurInitiale={v("mobilite", candidat?.mobilite)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>
          <ChampFormulaire id="mobiliteDetail" libelle="Précision" aide="Rayon, régions acceptées." erreurs={erreurs?.mobiliteDetail}>
            <Champ id="mobiliteDetail" name="mobiliteDetail" defaultValue={v("mobiliteDetail", candidat?.mobiliteDetail)} placeholder="Lyon + 50 km, Grenoble" />
          </ChampFormulaire>
          <ChampFormulaire id="teletravail" libelle="Télétravail souhaité" erreurs={erreurs?.teletravail}>
            <ListeChoix
              id="teletravail"
              name="teletravail"
              options={TELETRAVAIL}
              valeurInitiale={v("teletravail", candidat?.teletravail)}
              libelleVide="Non renseigné"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {parcours.length > 0 ? (
          <SectionFormulaire
            titre="Parcours lu dans le fichier"
            description="Chaque expérience cochée est créée avec la fiche ; décochez celles qui sont fausses. Le compte se rattache d'office quand c'est la même entreprise, jamais il n'est créé."
          >
            <ParcoursPropose lignes={parcours} surChangement={setParcours} />
          </SectionFormulaire>
        ) : null}

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire titre="Suivi" description="Qui le suit, et d'où il vient.">
          <ChampFormulaire
            id="statut"
            libelle="Statut"
            aide="L'étape du processus, elle, se change depuis la fiche : chaque passage vérifie ses conditions."
            erreurs={erreurs?.statut}
          >
            <ListeChoix
              id="statut"
              name="statut"
              options={STATUTS_CANDIDAT}
              valeurInitiale={v("statut", candidat?.statut) || "EN_PROCESS"}
            />
          </ChampFormulaire>
          <ChampFormulaire id="proprietaireId" libelle="Suivi par" erreurs={erreurs?.proprietaireId}>
            <ListeChoix
              id="proprietaireId"
              name="proprietaireId"
              options={optionsDeFiches(utilisateurs)}
              valeurInitiale={v("proprietaireId", candidat?.proprietaireId)}
              libelleVide={candidat ? "Personne" : "Vous-même (par défaut)"}
            />
          </ChampFormulaire>
          <ChampFormulaire id="source" libelle="Source" aide="Obligation RGPD : documenter d'où vient chaque donnée personnelle." erreurs={erreurs?.source}>
            <ChoixSource
              mode="liste"
              sources={sources}
              valeur={source}
              surChangement={setSource}
              utilisateurs={utilisateurs}
              consultants={consultants}
              cooptation={cooptation}
              surCooptation={setCooptation}
            />
          </ChampFormulaire>
          {/* « Sourcé par » : posé à la création, corrigé par un Founder seul
              (le service le revérifie). Absent du formulaire = inchangé. */}
          {peutChangerSourcePar ? (
            <ChampFormulaire id="sourceParId" libelle="Sourcé par" aide="Qui a sourcé ce candidat — distinct de qui le suit." erreurs={erreurs?.sourceParId}>
              <ListeChoix
                id="sourceParId"
                name="sourceParId"
                options={optionsDeFiches(utilisateurs)}
                valeurInitiale={v("sourceParId", candidat?.sourceParId)}
                libelleVide="Personne"
              />
            </ChampFormulaire>
          ) : null}
          <ChampFormulaire id="notes" libelle="Notes" className="sm:col-span-2" erreurs={erreurs?.notes}>
            <ZoneTexte id="notes" name="notes" rows={4} defaultValue={v("notes", candidat?.notes)} />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <section className="border-b border-bordure px-6 py-6 last:border-b-0">
          <label htmlFor="optOut" className="flex cursor-pointer items-start gap-3 rounded-lg border border-danger/25 bg-danger/[0.06] p-4">
            <input
              id="optOut"
              name="optOut"
              type="checkbox"
              defaultChecked={saisie ? saisie.optOut === "on" : prerempli ? prerempli.optOut === "on" : (candidat?.optOut ?? false)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-danger"
            />
            <span>
              <span className="flex items-center gap-2 text-sm font-medium text-texte">
                <ShieldOff className="size-4 text-danger" />
                Opposition au démarchage (RGPD)
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-texte-doux">
                Le candidat a demandé à ne plus être sollicité. Il reste dans la base — pour ne
                pas être recontacté par erreur — mais ne peut plus avancer dans le processus,
                être présenté ni relancé.
              </span>
            </span>
          </label>
        </section>

        </div>

        {parcours.length > 0 ? <input type="hidden" name="experiences" value={parcoursAEnvoyer(parcours)} /> : null}

        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={candidat ? `/candidats/${candidat.id}` : "/candidats"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={candidat ? "Enregistrer" : "Créer le candidat"} />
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

/** Ce que la lecture a donné, en une ou deux lignes sous la zone de dépôt. */
function EtatDeLecture({
  enCours,
  lecture,
  message,
  remplis,
}: {
  enCours: boolean;
  lecture: LectureCandidat | null;
  message: string | null;
  remplis: string[];
}) {
  if (enCours) {
    return (
      <p className="flex items-center gap-2 text-sm text-texte-doux sm:col-span-2" role="status">
        <Loader2 className="size-4 animate-spin" />
        Lecture du fichier…
      </p>
    );
  }
  if (message) return <p className="text-sm text-danger sm:col-span-2" role="status">{message}</p>;
  if (!lecture) return null;

  const issue =
    lecture.issue === "SCANNE"
      ? "PDF scanné : il n'a pas de texte à lire. Saisissez les champs ; le fichier sera tout de même rangé comme CV."
      : lecture.issue === "NON_LU"
        ? "Ce format ne se lit pas (.doc, fichier abîmé) : saisissez les champs ; le fichier sera tout de même rangé comme CV."
        : null;

  return (
    <div className="space-y-2 sm:col-span-2" role="status">
      {issue ? <p className="text-sm text-texte-doux">{issue}</p> : null}
      {lecture.issue === "LU" ? (
        <p className="flex items-start gap-2 text-sm text-texte">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-marque-texte" />
          <span>
            {lecture.origine === "LINKEDIN" ? "Export LinkedIn lu. " : "CV lu. "}
            {remplis.length > 0
              ? `Rempli : ${remplis.map((champ) => LIBELLES_CHAMPS[champ] ?? champ).join(", ")} — vérifiez avant d'enregistrer.`
              : "Aucun champ vide à remplir : ce que vous aviez saisi est gardé."}
            {lecture.experiences.length > 0 ? ` ${lecture.experiences.length} expérience(s) proposée(s) plus bas.` : ""}
          </span>
        </p>
      ) : null}
      {lecture.opposition === "OUI" ? (
        <p className="flex items-start gap-2 rounded-lg border border-attention/40 bg-attention-doux p-3 text-sm text-attention">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Cette personne s&apos;est opposée au démarchage commercial. Cela n&apos;empêche pas sa candidature :
          ne la sollicitez pas pour de la prospection.
        </p>
      ) : lecture.opposition === "INCONNU" ? (
        <p className="text-xs text-texte-doux">
          La liste d&apos;opposition au démarchage n&apos;a pas pu être vérifiée (clé des empreintes absente).
        </p>
      ) : null}
    </div>
  );
}
