"use client";

/**
 * =============================================================================
 *  Sourcing éclair — l'écran (lot 10e, maquette Sourcing.dc.html)
 * =============================================================================
 *  Un champ : un nom, un téléphone, un email, un lien LinkedIn, ou un CV
 *  glissé. Le CRM dit tout de suite si la personne est connue, et l'on
 *  enchaîne. Depuis le 09/12/2026, c'est LA porte de création d'un candidat
 *  (« + Nouveau candidat », partout) : « Créer la fiche » crée sans échange,
 *  et un besoin d'origine (`besoin`) propose le positionnement.
 *
 *  L'ÉCRAN NE DÉCIDE RIEN : qui est connu, ce qui manque pour un EC1, ce
 *  qu'on a le droit de faire, tout vient des services. Ce composant garde la
 *  saisie, et le CV — EN MÉMOIRE DU NAVIGATEUR seulement, jusqu'à la décision.
 *  « Pas de réponse : ne rien garder » oublie donc le fichier ici même : il
 *  n'a été rangé nulle part.
 * =============================================================================
 */

import { ChoixSource, type OptionSource } from "@/components/candidats/choix-source";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, FileUp, Loader2, MessageSquare, ShieldAlert, UserRound, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton, BoutonLien, Champ, ZoneTexte } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { ParcoursPropose, parcoursAEnvoyer, type LigneParcours } from "@/components/ui/parcours-propose";
import type { OptionSimple } from "@/lib/options-formulaire";
import {
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  AVIS_ENTRETIEN,
  LEVIERS,
  MOTIFS_NO_GO,
  TYPES_CONTRAT,
  libelle,
  remunerationDe,
  sourceDuLien,
  TYPES_ACQUISITION,
} from "@/lib/referentiels";
import { cn, formaterDateHeure } from "@/lib/utils";
import type { CandidatConnu, LectureCv } from "@/lib/services/sourcing";
import { InformationRgpd } from "@/app/candidats/information-rgpd";
import { PositionnerSurLeBesoin, type BesoinDOrigine } from "@/app/candidats/sourcing/positionner-sur-besoin";
import {
  joindreCvSourcing,
  lireCvSourcing,
  noterEchangeSourcing,
  planifierEntretienSourcing,
  rechercherSourcing,
  sourcerCandidat,
} from "@/app/candidats/sourcing/actions";

/** « Il veut être » : les trois contrats de la maquette, libellés courts. */
const CONTRATS_SOURCING = [
  { valeur: "SALARIE", libelle: "CDI" },
  { valeur: "FREELANCE", libelle: "Freelance" },
  { valeur: "PORTAGE", libelle: "Portage" },
] as const;

const FORMATS_CV = ".pdf,.docx,.doc,.odt";
const MEMOIRE_SOURCE = "vectio:sourcing:source";

type Fiche = {
  prenom: string;
  nom: string;
  telephone: string;
  email: string;
  linkedinUrl: string;
  titre: string;
  localisation: string;
  anneesExperience: string;
  competences: string;
  typeContrat: string;
  source: string;
  /** 21/12/2026 : ANNONCE | SOURCING ; vide = « Non précisé ». */
  typeAcquisition: string;
  /** Cooptation (09/12/2026) : un seul des trois, si la source est « Cooptation ». */
  coopteParUtilisateurId: string;
  coopteParCandidatId: string;
  coopteParNom: string;
  // Ce qu'exige l'entrée en EC1, saisi seulement pour un entretien.
  disponibleLe: string;
  delaiDisponibilite: string;
  autorisationTravail: string;
  titreSejourJusquau: string;
  /** En centimes bruts annuels, posé par `ChampSalaire`. */
  pretentionSalaireCentimes: string;
  pretentionTjm: string;
  leviers: string[];
};

const FICHE_VIDE: Fiche = {
  prenom: "",
  nom: "",
  telephone: "",
  email: "",
  linkedinUrl: "",
  titre: "",
  localisation: "",
  anneesExperience: "",
  competences: "",
  typeContrat: "",
  source: "",
  typeAcquisition: "",
  coopteParUtilisateurId: "",
  coopteParCandidatId: "",
  coopteParNom: "",
  disponibleLe: "",
  delaiDisponibilite: "",
  autorisationTravail: "",
  titreSejourJusquau: "",
  pretentionSalaireCentimes: "",
  pretentionTjm: "",
  leviers: [],
};

type Confirmation = {
  candidatId: string;
  nom: string;
  issue: "ECHANGE" | "ENTRETIEN" | "FICHE";
  statut: string;
  cvRange: boolean;
  informationAvantLe: Date | null;
  le: Date;
};

function lireSourceMemorisee(): string {
  // Une commodité, pas une donnée : la dernière source choisie, dans CE
  // navigateur. Absente (navigation privée), on choisit à nouveau.
  try {
    return window.localStorage.getItem(MEMOIRE_SOURCE) ?? "";
  } catch {
    return "";
  }
}

function memoriserSource(source: string) {
  try {
    window.localStorage.setItem(MEMOIRE_SOURCE, source);
  } catch {
    // Stockage refusé : rien de grave, on redemandera.
  }
}

export function SourcingEclair({
  intervieweurs,
  moi,
  besoin = null,
  sources,
  consultants,
  societes = [],
  societeParDefaut = "",
}: {
  /**
   * 11/12/2026 : les sociétés où l'on peut ranger le candidat. Une seule :
   * posée d'office, rien à choisir ; plusieurs : un choix obligatoire,
   * pré-rempli de l'entité active. Le service revérifie.
   */
  societes?: { valeur: string; libelle: string }[];
  societeParDefaut?: string;
  intervieweurs: OptionSimple[];
  /** 09/12/2026 : les sources ACTIVES, choisies d'un clic (Administration › Sources). */
  sources: OptionSource[];
  consultants: OptionSimple[];
  moi: { id: string; nom: string } | null;
  /** Le besoin d'où l'on vient, lu par la page dans le périmètre : le candidat lui est proposé. */
  besoin?: BesoinDOrigine | null;
}) {
  const router = useRouter();
  const [saisie, setSaisie] = useState("");
  const [connus, setConnus] = useState<CandidatConnu[] | null>(null);
  const [rechercheEnCours, demarrerRecherche] = useTransition();

  const [fichier, setFichier] = useState<File | null>(null);
  const [lecture, setLecture] = useState<LectureCv | null>(null);
  const [lectureEnCours, demarrerLecture] = useTransition();
  // Le parcours lu dans le CV, à garder ou non — comme l'ancien formulaire.
  const [parcours, setParcours] = useState<LigneParcours[]>([]);

  const [societe, setSociete] = useState(societeParDefaut);
  const [nouveau, setNouveau] = useState(false);
  const [fiche, setFiche] = useState<Fiche>(FICHE_VIDE);
  const [typeEchange, setTypeEchange] = useState<"APPEL" | "SMS">("APPEL");
  const [noteEchange, setNoteEchange] = useState("");
  const [entretienOuvert, setEntretienOuvert] = useState(false);
  const [entretien, setEntretien] = useState({ intervieweurId: moi?.id ?? "", compteRendu: "", avis: "", motifNoGo: "" });

  const [enregistrement, demarrerEnregistrement] = useTransition();
  const [erreur, setErreur] = useState<{ message: string; erreurs?: Record<string, string[]> } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [rienGarde, setRienGarde] = useState(false);

  // La dernière source choisie est relue au moment où une fiche s'ouvre — dans
  // le geste, pas au rendu : le serveur n'a pas de stockage local, et la lire
  // au rendu ferait diverger l'hydratation.
  // Une source archivée depuis n'est plus proposée.
  const avecSourceMemorisee = (actuelle: Fiche): Fiche => {
    if (actuelle.source) return actuelle;
    const memorisee = lireSourceMemorisee();
    return sources.some((source) => source.valeur === memorisee) ? { ...actuelle, source: memorisee } : actuelle;
  };
  // Un lien LinkedIn ou Malt dit d'où vient la personne (09/12/2026) : il
  // l'emporte sur la source mémorisée, jamais sur un choix fait à la main.
  const sourceDeLien = (texte: string) => {
    const code = sourceDuLien(texte);
    return code && sources.some((source) => source.valeur === code) ? code : null;
  };

  // LA RECHERCHE INSTANTANÉE : on attend que la frappe se pose un quart de
  // seconde, puis on interroge tout le vivier. Un seul délai, annulé à la
  // frappe suivante — ce n'est pas un minuteur qui se réveille seul.
  useEffect(() => {
    if (fichier) return;
    const texte = saisie.trim();
    if (texte.length < 2) return;
    const pause = setTimeout(() => {
      demarrerRecherche(async () => {
        const resultat = await rechercherSourcing(texte);
        setConnus(resultat.succes ? resultat.donnees.candidats : []);
      });
    }, 250);
    return () => clearTimeout(pause);
  }, [saisie, fichier]);

  function toutOublier() {
    setSaisie("");
    setConnus(null);
    setFichier(null);
    setLecture(null);
    setParcours([]);
    setNouveau(false);
    setFiche((actuelle) => ({ ...FICHE_VIDE, source: actuelle.source }));
    setNoteEchange("");
    setTypeEchange("APPEL");
    setEntretienOuvert(false);
    setEntretien({ intervieweurId: moi?.id ?? "", compteRendu: "", avis: "", motifNoGo: "" });
    setErreur(null);
  }

  function lireFichier(choisi: File) {
    toutOublier();
    setConfirmation(null);
    setRienGarde(false);
    setFichier(choisi);
    setSaisie(choisi.name);
    demarrerLecture(async () => {
      const donnees = new FormData();
      donnees.set("fichier", choisi);
      const resultat = await lireCvSourcing(donnees);
      if (!resultat.succes) {
        setErreur({ message: resultat.message });
        setFichier(null);
        setSaisie("");
        return;
      }
      setLecture(resultat.donnees);
      setParcours(
        resultat.donnees.experiences.map((experience) => ({
          garder: true,
          entreprise: experience.entreprise,
          role: experience.role ?? "",
          debut: experience.debut ?? "",
          fin: experience.fin ?? "",
          aVerifier: experience.aVerifier,
          compte: experience.compte,
        })),
      );
      const champs = resultat.donnees.champs;
      setFiche((actuelle) => ({
        ...avecSourceMemorisee(actuelle),
        prenom: champs.prenom ?? "",
        nom: champs.nom ?? "",
        telephone: champs.telephone ?? "",
        email: champs.email ?? "",
        linkedinUrl: champs.linkedinUrl ?? "",
        titre: champs.titre ?? "",
        localisation: champs.localisation ?? "",
        anneesExperience: champs.anneesExperience ? String(champs.anneesExperience) : "",
        competences: champs.competences.join(", "),
      }));
      setNouveau(!resultat.donnees.connu);
    });
  }

  function commencerNouveau() {
    // Ce qui a été tapé sert de point de départ : un nom, un email ou un
    // numéro va dans la bonne case.
    const texte = saisie.trim();
    setFiche((brute) => {
      const lien = sourceDeLien(texte);
      const actuelle = lien && !brute.source ? { ...brute, source: lien } : avecSourceMemorisee(brute);
      if (texte.includes("@")) return { ...actuelle, email: texte };
      if (/linkedin\.com\//i.test(texte)) return { ...actuelle, linkedinUrl: texte };
      // Un profil Malt n'a pas de champ à lui : il part dans les notes de l'échange.
      if (lien === "MALT") return actuelle;
      if (/^[+\d\s().-]+$/.test(texte)) return { ...actuelle, telephone: texte };
      const [prenom, ...reste] = texte.split(/\s+/);
      return { ...actuelle, prenom: prenom ?? "", nom: reste.join(" ") };
    });
    if (sourceDeLien(texte) === "MALT") setNoteEchange((note) => note || `Profil Malt : ${texte}`);
    setNouveau(true);
    setConfirmation(null);
    setRienGarde(false);
  }

  function enregistrer(issue: "ECHANGE" | "ENTRETIEN" | "FICHE") {
    setErreur(null);
    if (fiche.source) memoriserSource(fiche.source);
    demarrerEnregistrement(async () => {
      const donnees = new FormData();
      donnees.set(
        "donnees",
        JSON.stringify({
          issue,
          typeEchange,
          noteEchange,
          candidat: { ...fiche, statut: "", optOut: "false", entite: societe },
          entretien: issue === "ENTRETIEN" ? entretien : null,
          experiences: JSON.parse(parcoursAEnvoyer(parcours)),
        }),
      );
      if (fichier) donnees.set("fichier", fichier);
      const resultat = await sourcerCandidat(donnees);
      if (!resultat.succes) {
        setErreur({ message: resultat.message, erreurs: resultat.erreurs });
        return;
      }
      setConfirmation({ ...resultat.donnees, le: new Date() });
      toutOublier();
      router.refresh();
    });
  }

  function rienGarder() {
    // Rien à appeler : le CV n'a été lu qu'en mémoire, rien n'est écrit.
    toutOublier();
    setConfirmation(null);
    setRienGarde(true);
  }

  const maj = (champ: keyof Fiche) => (valeur: string) => {
    setFiche((actuelle) => ({ ...actuelle, [champ]: valeur }));
    // Le champ corrigé ne reste pas en rouge ; le bandeau, lui, attend le
    // prochain envoi — c'est le serveur qui dira si tout est réglé.
    setErreur((actuelle) => {
      if (!actuelle?.erreurs?.[champ]) return actuelle;
      const { [champ]: _corrige, ...autres } = actuelle.erreurs;
      return { ...actuelle, erreurs: autres };
    });
  };
  const erreurDe = (champ: string) => erreur?.erreurs?.[champ]?.[0];
  const remuneration = remunerationDe(fiche.typeContrat);
  // Sous deux caractères, aucune recherche ne part : ce qui avait été trouvé
  // pour une saisie plus longue ne vaut plus.
  const saisieUtile = saisie.trim().length >= 2;
  const aucunResultat = !fichier && saisieUtile && connus !== null && connus.length === 0 && !rechercheEnCours;
  const connusAffiches = lecture?.connu ? [lecture.connu] : saisieUtile && !fichier ? (connus ?? []) : [];

  return (
    <div className="flex flex-col gap-5">
      {/* --- Le champ unique, et la zone où glisser un CV ---------------------- */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-bordure bg-surface p-6 text-center">
        <FileUp className="size-8 text-marque-texte" aria-hidden />
        <span className="text-base font-bold text-texte">Glisse un CV, colle un lien LinkedIn, ou tape un nom, un téléphone, un email</span>
        <div className="flex w-full max-w-3xl flex-col items-stretch gap-2 md:flex-row md:items-center">
          <Champ
            type="search"
            aria-label="Rechercher un candidat"
            value={saisie}
            onChange={(evenement) => {
              if (fichier) toutOublier();
              setConfirmation(null);
              setRienGarde(false);
              setNouveau(false);
              setSaisie(evenement.target.value);
            }}
            placeholder="Julie Martin, 06 12 34 56 78, julie.martin@…, linkedin.com/in/…"
            className="h-12 text-base pointer-coarse:h-12 md:flex-1"
            autoFocus
          />
          <ZoneDepot
            compacte
            aria-label="Déposer un CV"
            texte="Glisse le CV ici ou clique pour le choisir"
            formats={{ accept: FORMATS_CV, libelle: "PDF ou Word · 10 Mo au plus" }}
            fichier={fichier}
            surChoix={(choisi) => {
              if (choisi) lireFichier(choisi);
            }}
            className="md:w-80"
          />
        </div>
        <span className="text-xs text-texte-doux">Le CV est lu sur place : il ne part vers aucun service extérieur.</span>
        {rechercheEnCours || lectureEnCours ? (
          <span className="flex items-center gap-2 text-xs text-texte-doux">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {lectureEnCours ? "Lecture du CV…" : "Recherche dans le vivier du groupe…"}
          </span>
        ) : null}
      </div>

      {erreur && !nouveau ? (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger-doux px-4 py-3 text-sm text-danger">
          {erreur.message}
        </p>
      ) : null}

      {/* --- Déjà dans le CRM ---------------------------------------------- */}
      {connusAffiches.map((connu, index) => (
        <BandeauConnu key={connu.visible ? connu.id : `masque-${index}`} connu={connu} intervieweurs={intervieweurs} moi={moi} fichier={lecture?.connu ? fichier : null} competencesLues={lecture?.champs.competences ?? []} besoin={besoin} />
      ))}

      {/* Un nom approchant n'est pas forcément la même personne : on peut
          créer quand même. Le service refuse un email, un numéro ou un profil
          LinkedIn déjà pris (dédoublonnage du lot 4). */}
      {connusAffiches.length > 0 && !lecture?.connu && !nouveau && !confirmation ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure bg-surface px-4 py-3">
          <span className="text-sm text-texte-doux">Ce n&apos;est aucune de ces personnes ?</span>
          <Bouton type="button" className="ml-auto" onClick={commencerNouveau} data-creer-fiche>
            Créer une nouvelle fiche
          </Bouton>
        </div>
      ) : null}

      {/* Lot « Pré-remplissage » : un avertissement, jamais un refus — une
          opposition vise la prospection, pas une candidature. */}
      {lecture?.opposition === "OUI" ? (
        <p className="flex items-start gap-2 rounded-lg border border-attention/40 bg-attention-doux px-4 py-3 text-sm text-attention">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Cette personne s&apos;est opposée au démarchage commercial. Cela n&apos;empêche pas sa candidature : ne la
          sollicitez pas pour de la prospection.
        </p>
      ) : null}

      {lecture && lecture.homonymes.length > 0 && !lecture.connu ? (
        <p className="rounded-lg border border-attention/40 bg-attention-doux px-4 py-3 text-sm text-texte">
          Même nom dans le vivier :{" "}
          {lecture.homonymes.map((homonyme, index) => (
            <span key={homonyme.id ?? `masque-${index}`}>
              {index > 0 ? " ; " : ""}
              {homonyme.id ? (
                <Link href={`/candidats/${homonyme.id}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                  {homonyme.nom}
                </Link>
              ) : (
                <span className="font-semibold">{homonyme.nom}</span>
              )}{" "}
              ({homonyme.phrase})
            </span>
          ))}
          . Vérifiez que ce n&apos;est pas la même personne.
        </p>
      ) : null}

      {aucunResultat && !nouveau && !confirmation ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure bg-surface px-4 py-3">
          <span className="text-sm text-texte-doux">Personne de ce nom, ce téléphone ou cet email dans le vivier du groupe.</span>
          <Bouton type="button" variante="principal" className="ml-auto" onClick={commencerNouveau} data-creer-fiche>
            Créer la fiche
          </Bouton>
        </div>
      ) : null}

      {/* --- Nouveau candidat ---------------------------------------------- */}
      {nouveau ? (
        <section aria-label="Nouveau candidat" className="flex flex-col gap-4 rounded-2xl border border-marque/40 bg-surface p-5">
          <div className="flex flex-wrap items-center gap-3">
            <Badge ton="succes">{lecture?.issue === "LU" ? "NOUVEAU · LU DANS LE CV" : "NOUVEAU"}</Badge>
            <span className="text-sm text-texte-doux">
              {lecture?.issue === "SCANNE"
                ? "CV scanné, champs à saisir."
                : lecture?.issue === "NON_LU"
                  ? "Ce format n'est pas lu (Word ancien, OpenDocument) : champs à saisir. Le CV sera rangé tel quel."
                  : "Personne de ce nom, ce téléphone ou cet email dans le CRM. Vérifie, puis choisis ce qui s'est passé."}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <ChampSourcing libelle="Prénom" valeur={fiche.prenom} surChangement={maj("prenom")} erreur={erreurDe("prenom")} obligatoire />
            <ChampSourcing libelle="Nom" valeur={fiche.nom} surChangement={maj("nom")} erreur={erreurDe("nom")} obligatoire />
            <ChampSourcing libelle="Téléphone" valeur={fiche.telephone} surChangement={maj("telephone")} erreur={erreurDe("telephone")} />
            <ChampSourcing libelle="Email" valeur={fiche.email} surChangement={maj("email")} erreur={erreurDe("email")} type="email" />
            <ChampSourcing libelle="Poste" valeur={fiche.titre} surChangement={maj("titre")} />
            <ChampSourcing libelle="Ville" valeur={fiche.localisation} surChangement={maj("localisation")} erreur={erreurDe("localisation")} />
            <ChampSourcing libelle="Expérience (ans)" valeur={fiche.anneesExperience} surChangement={maj("anneesExperience")} type="number" erreur={erreurDe("anneesExperience")} />
            <ChampSourcing libelle="LinkedIn" valeur={fiche.linkedinUrl} surChangement={maj("linkedinUrl")} erreur={erreurDe("linkedinUrl")} className="sm:col-span-2" />
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Compétences{lecture?.champs.competences.length ? ` · ${lecture.champs.competences.length} détectées dans le CV` : ""}
            <Champ value={fiche.competences} onChange={(evenement) => maj("competences")(evenement.target.value)} placeholder="Kubernetes, Terraform, AWS…" />
          </label>

          {parcours.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-texte-doux">
                Parcours lu dans le CV · {parcours.length} expérience{parcours.length > 1 ? "s" : ""} — décochez ce qui est faux
              </span>
              <div className="grid gap-3 sm:grid-cols-2">
                <ParcoursPropose lignes={parcours} surChangement={setParcours} />
              </div>
            </div>
          ) : null}

          <div role="group" aria-label="Statut souhaité" className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-texte-doux">Il veut être</span>
            {CONTRATS_SOURCING.map((contrat) => {
              const choisi = fiche.typeContrat === contrat.valeur;
              return (
                <button
                  key={contrat.valeur}
                  type="button"
                  aria-pressed={choisi}
                  title={libelle(TYPES_CONTRAT, contrat.valeur)}
                  onClick={() => maj("typeContrat")(choisi ? "" : contrat.valeur)}
                  className={cn(
                    "h-9 rounded-full border px-4 text-sm font-bold transition-colors",
                    choisi ? "border-transparent bg-marque text-sur-marque" : "border-bordure-forte text-texte-doux hover:text-texte",
                  )}
                >
                  {contrat.libelle}
                </button>
              );
            })}
          </div>

          {/* 11/12/2026 : la société, à choisir seulement quand on en a plusieurs. */}
          {societes.length > 1 ? (
            <div role="group" aria-label="Société du candidat" className="space-y-1.5" data-champ="entite">
              <span className="text-xs font-semibold text-texte-doux">Société (obligatoire)</span>
              <div className="flex flex-wrap gap-2">
                {societes.map((option) => {
                  const choisie = societe === option.valeur;
                  return (
                    <button
                      key={option.valeur}
                      type="button"
                      aria-pressed={choisie}
                      data-societe-candidat={option.valeur}
                      onClick={() => setSociete(option.valeur)}
                      className={cn(
                        "h-9 rounded-full border px-4 text-sm font-bold transition-colors",
                        choisie ? "border-transparent bg-marque text-sur-marque" : "border-bordure-forte text-texte-doux hover:text-texte",
                      )}
                    >
                      {option.libelle}
                    </button>
                  );
                })}
              </div>
              {erreurDe("entite") ? <p className="text-xs text-danger">{erreurDe("entite")}</p> : null}
            </div>
          ) : null}

          {/* 09/12/2026 : la source en un clic — l'outil, pas « job board ». */}
          <div role="group" aria-label="D'où vient ce candidat ?" className="space-y-1.5">
            <span className="text-xs font-semibold text-texte-doux">D&apos;où vient-il ? (obligatoire)</span>
            <ChoixSource
              mode="puces"
              sources={sources}
              valeur={fiche.source}
              surChangement={maj("source")}
              utilisateurs={intervieweurs}
              consultants={consultants}
              cooptation={{
                coopteParUtilisateurId: fiche.coopteParUtilisateurId || null,
                coopteParCandidatId: fiche.coopteParCandidatId || null,
                coopteParNom: fiche.coopteParNom || null,
              }}
              surCooptation={(cooptation) =>
                setFiche((actuelle) => ({
                  ...actuelle,
                  coopteParUtilisateurId: cooptation.coopteParUtilisateurId ?? "",
                  coopteParCandidatId: cooptation.coopteParCandidatId ?? "",
                  coopteParNom: cooptation.coopteParNom ?? "",
                }))
              }
              messageErreur={erreurDe("source") ?? erreurDe("coopteParNom") ?? erreurDe("coopteParUtilisateurId") ?? erreurDe("coopteParCandidatId")}
            />
          </div>

          {/* 21/12/2026 : a-t-il répondu à une annonce, ou est-on allé le chercher ? */}
          <div role="radiogroup" aria-label="Type d'acquisition" className="flex flex-wrap items-center gap-1.5" data-type-acquisition>
            <span className="mr-1 text-xs font-semibold text-texte-doux">Arrivé par</span>
            {TYPES_ACQUISITION.filter((type) => type.valeur !== "NON_PRECISE").map((type) => {
              const choisi = fiche.typeAcquisition === type.valeur;
              return (
                <button
                  key={type.valeur}
                  type="button"
                  role="radio"
                  aria-checked={choisi}
                  data-acquisition={type.valeur}
                  // Un second clic retire le choix : « Non précisé ».
                  onClick={() => maj("typeAcquisition")(choisi ? "" : type.valeur)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                    choisi
                      ? "border-marque bg-marque text-sur-marque"
                      : "border-bordure bg-surface text-texte hover:border-marque-texte hover:text-marque-texte",
                  )}
                >
                  {type.libelle}
                </button>
              );
            })}
          </div>

          {/* L'échange : appel ou SMS, et une note facultative. */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-texte-doux">Échange par</span>
            {(["APPEL", "SMS"] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={typeEchange === type}
                onClick={() => setTypeEchange(type)}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs font-bold",
                  typeEchange === type ? "border-transparent bg-marque-doux text-marque-texte-fort" : "border-bordure text-texte-doux",
                )}
              >
                {type === "APPEL" ? "Appel" : "SMS"}
              </button>
            ))}
            <Champ
              aria-label="Note sur l'échange"
              value={noteEchange}
              onChange={(evenement) => setNoteEchange(evenement.target.value)}
              placeholder="Ce qu'il a dit (facultatif) : intéressé, dispo en janvier…"
              className="min-w-64 flex-1"
            />
          </div>

          {entretienOuvert ? (
            <BlocEntretien
              fiche={fiche}
              maj={(champ, valeur) => setFiche((actuelle) => ({ ...actuelle, [champ]: valeur }))}
              remuneration={remuneration}
              avecCv={Boolean(fichier)}
              entretien={entretien}
              setEntretien={setEntretien}
              intervieweurs={intervieweurs}
              erreurDe={erreurDe}
            />
          ) : null}

          {erreur ? (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger-doux px-4 py-3 text-sm text-danger">
              {erreur.message}
            </p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Bouton type="button" variante="principal" className="h-14 text-base font-bold" disabled={enregistrement} onClick={() => enregistrer("ECHANGE")}>
              {enregistrement ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Échange (appel / SMS)
            </Bouton>
            <Bouton
              type="button"
              className="h-14 border-transparent bg-succes text-base font-bold text-fond hover:bg-succes/90"
              disabled={enregistrement}
              onClick={() => (entretienOuvert ? enregistrer("ENTRETIEN") : setEntretienOuvert(true))}
            >
              {entretienOuvert ? "Enregistrer l'entretien (EC1)" : "Entretien"}
            </Bouton>
            {/* Une candidature reçue, une cooptation : la fiche, sans échange. */}
            <Bouton type="button" className="h-14 font-bold" disabled={enregistrement} onClick={() => enregistrer("FICHE")}>
              Créer la fiche (sans échange)
            </Bouton>
            <Bouton type="button" variante="fantome" className="h-14" disabled={enregistrement} onClick={rienGarder}>
              Pas de réponse : ne rien garder
            </Bouton>
          </div>
        </section>
      ) : null}

      {rienGarde ? (
        <div role="status" className="rounded-xl border border-bordure bg-surface-basse px-4 py-3 text-sm text-texte-doux">
          Rien n&apos;a été enregistré. Le CV est effacé : il n&apos;avait été lu qu&apos;en mémoire.
        </div>
      ) : null}

      {confirmation ? (
        <div role="status" className="flex flex-col gap-3 rounded-xl border border-succes/45 bg-succes-doux p-4">
          <span className="font-bold text-succes">
            {confirmation.nom} ajouté au vivier ·{" "}
            {confirmation.issue === "ENTRETIEN"
              ? confirmation.statut === "ECARTE"
                ? "EC1 enregistré (no go : candidat écarté)"
                : "EC1 enregistré"
              : confirmation.issue === "FICHE"
                ? "fiche créée, sans échange"
                : "statut Sourcing / Préqual"}
          </span>
          <span className="text-sm text-texte">
            Tracé pour l&apos;ISO 9001 : {moi?.nom ?? "vous"}, {formaterDateHeure(confirmation.le)}.
            {confirmation.cvRange ? " CV rangé dans son dossier." : " Aucun CV joint."}
          </span>
          {besoin ? <PositionnerSurLeBesoin candidatId={confirmation.candidatId} besoin={besoin} /> : null}
          <InformationRgpd
            candidatId={confirmation.candidatId}
            etat="A_ENVOYER"
            avantLe={confirmation.informationAvantLe}
            envoyeeLe={null}
            envoyeeA={null}
            compact
          />
          <div className="flex flex-wrap gap-2">
            <BoutonLien href={`/candidats/${confirmation.candidatId}`} taille="sm">
              Ouvrir sa fiche
            </BoutonLien>
            <Bouton type="button" taille="sm" onClick={() => setConfirmation(null)}>
              Créer le suivant
            </Bouton>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Morceaux
// -----------------------------------------------------------------------------

function ChampSourcing({
  libelle: texte,
  valeur,
  surChangement,
  erreur,
  type = "text",
  obligatoire = false,
  className,
}: {
  libelle: string;
  valeur: string;
  surChangement: (valeur: string) => void;
  erreur?: string;
  type?: string;
  obligatoire?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1 text-xs font-semibold text-texte-doux", className)}>
      <span>
        {texte}
        {obligatoire ? <span className="ml-0.5 text-danger">*</span> : null}
      </span>
      <Champ
        type={type}
        value={valeur}
        onChange={(evenement) => surChangement(evenement.target.value)}
        aria-invalid={Boolean(erreur)}
        className={cn(erreur && "border-danger")}
      />
      {erreur ? <span className="text-xs font-normal text-danger">{erreur}</span> : null}
    </label>
  );
}

/**
 * L'EC1 d'un candidat qu'on vient de rencontrer. SEULS LES CHAMPS ENCORE VIDES
 * de l'entrée en EC1 se déplient ici ; c'est le SERVICE qui applique la règle
 * (`manquesPourEtape`) et dit, s'il manque quelque chose, quoi.
 */
function BlocEntretien({
  fiche,
  maj,
  remuneration,
  avecCv,
  entretien,
  setEntretien,
  intervieweurs,
  erreurDe,
}: {
  fiche: Fiche;
  maj: (champ: keyof Fiche, valeur: string | string[]) => void;
  remuneration: ReturnType<typeof remunerationDe>;
  avecCv: boolean;
  entretien: { intervieweurId: string; compteRendu: string; avis: string; motifNoGo: string };
  setEntretien: (valeur: { intervieweurId: string; compteRendu: string; avis: string; motifNoGo: string }) => void;
  intervieweurs: OptionSimple[];
  erreurDe: (champ: string) => string | undefined;
}) {
  // Figés à l'ouverture : un champ qu'on remplit ne doit pas disparaître sous
  // les doigts.
  const [manquants] = useState(() => ({
    disponibleLe: !fiche.disponibleLe && !fiche.delaiDisponibilite,
    autorisationTravail: !fiche.autorisationTravail || fiche.autorisationTravail === "A_VERIFIER",
    typeContrat: !fiche.typeContrat,
    pretention: !fiche.pretentionSalaireCentimes && !fiche.pretentionTjm,
    leviers: fiche.leviers.length === 0,
    localisation: !fiche.localisation,
  }));

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-succes/35 bg-succes/5 p-4">
      <span className="text-sm font-semibold text-texte">Entretien (EC1)</span>
      {!avecCv ? (
        <p className="text-sm text-attention">Le CV est exigé pour un EC1 : glissez-le dans la zone du haut.</p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        {manquants.disponibleLe ? (
          <>
            {/* 29/12/2026 : un délai d'abord ; la date précise est facultative. */}
            <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
              <span>
                Disponibilité<span className="ml-0.5 text-danger">*</span>
              </span>
              <ListeChoix
                aria-label="Délai de disponibilité"
                options={DELAIS_DISPONIBILITE}
                valeur={fiche.delaiDisponibilite}
                surChangement={(v) => maj("delaiDisponibilite", v)}
                placeholder="Choisir…"
              />
              {erreurDe("delaiDisponibilite") ? <span className="text-danger">{erreurDe("delaiDisponibilite")}</span> : null}
            </div>
            <ChampSourcing libelle="Date précise (facultative)" type="date" valeur={fiche.disponibleLe} surChangement={(v) => maj("disponibleLe", v)} erreur={erreurDe("disponibleLe")} />
          </>
        ) : null}
        {manquants.autorisationTravail ? (
          <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            <span>
              Autorisation de travail<span className="ml-0.5 text-danger">*</span>
            </span>
            <ListeChoix aria-label="Autorisation de travail" options={AUTORISATIONS_TRAVAIL} valeur={fiche.autorisationTravail} surChangement={(v) => maj("autorisationTravail", v)} placeholder="Choisir…" />
          </div>
        ) : null}
        {manquants.typeContrat && !fiche.typeContrat ? (
          <p className="text-xs text-attention sm:col-span-3">Choisissez plus haut ce qu&apos;il veut être (CDI, Freelance, Portage) : la prétention en dépend.</p>
        ) : null}
        {manquants.pretention && (remuneration === "SALAIRE" || remuneration === "LES_DEUX") ? (
          <div className="space-y-1 sm:col-span-2">
            <p className="text-xs font-medium text-texte-doux">Prétention salariale *</p>
            <ChampSalaire
              aria-label="Prétention salariale"
              name="pretentionSalaireEcran"
              valeurInitialeCentimes={fiche.pretentionSalaireCentimes ? Number(fiche.pretentionSalaireCentimes) : null}
              surChangement={(centimes) => maj("pretentionSalaireCentimes", centimes === null ? "" : String(centimes))}
            />
            {erreurDe("pretentionSalaireCentimes") ? (
              <p className="text-xs text-danger">{erreurDe("pretentionSalaireCentimes")}</p>
            ) : null}
          </div>
        ) : null}
        {manquants.pretention && (remuneration === "TJM" || remuneration === "LES_DEUX") ? (
          <ChampSourcing libelle="Prétention (TJM, €)" type="number" valeur={fiche.pretentionTjm} surChangement={(v) => maj("pretentionTjm", v)} erreur={erreurDe("pretentionTjm")} obligatoire />
        ) : null}
        {manquants.leviers ? (
          <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux sm:col-span-2">
            <span>
              Leviers<span className="ml-0.5 text-danger">*</span>
            </span>
            <ListeChoix multiple aria-label="Leviers" options={LEVIERS} valeur={fiche.leviers} surChangement={(v) => maj("leviers", v)} placeholder="Ce qui le ferait bouger…" />
          </div>
        ) : null}
        {manquants.localisation && !fiche.localisation ? (
          <p className="text-xs text-attention">Renseignez sa ville plus haut.</p>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
          <span>Mené par</span>
          <ListeChoix aria-label="Mené par" options={optionsDeFiches(intervieweurs)} valeur={entretien.intervieweurId} surChangement={(v) => setEntretien({ ...entretien, intervieweurId: v })} placeholder="Qui a mené l'entretien ?" />
        </div>
        <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
          <span>
            Avis<span className="ml-0.5 text-danger">*</span>
          </span>
          <ListeChoix aria-label="Avis" options={AVIS_ENTRETIEN} valeur={entretien.avis} surChangement={(v) => setEntretien({ ...entretien, avis: v })} placeholder="Go ou no go ?" enErreur={Boolean(erreurDe("avis"))} />
        </div>
        {entretien.avis === "NO_GO" ? (
          <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            <span>
              Motif du no go<span className="ml-0.5 text-danger">*</span>
            </span>
            <ListeChoix aria-label="Motif du no go" options={MOTIFS_NO_GO} valeur={entretien.motifNoGo} surChangement={(v) => setEntretien({ ...entretien, motifNoGo: v })} placeholder="Pourquoi ?" />
          </div>
        ) : null}
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
        <span>
          Compte rendu<span className="ml-0.5 text-danger">*</span>
        </span>
        <ZoneTexte rows={3} value={entretien.compteRendu} onChange={(evenement) => setEntretien({ ...entretien, compteRendu: evenement.target.value })} aria-invalid={Boolean(erreurDe("compteRendu"))} />
        {erreurDe("compteRendu") ? <span className="font-normal text-danger">{erreurDe("compteRendu")}</span> : null}
      </label>
    </div>
  );
}

/** Le bandeau « Déjà dans le CRM », et ce qu'on peut y faire. */
function BandeauConnu({
  connu,
  intervieweurs,
  moi,
  fichier,
  competencesLues,
  besoin,
}: {
  connu: CandidatConnu;
  intervieweurs: OptionSimple[];
  moi: { id: string; nom: string } | null;
  fichier: File | null;
  competencesLues: string[];
  besoin: BesoinDOrigine | null;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState<"ECHANGE" | "EC" | null>(null);
  const [typeEchange, setTypeEchange] = useState<"APPEL" | "SMS">("APPEL");
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [assigneA, setAssigneA] = useState(moi?.id ?? "");
  const [message, setMessage] = useState<{ ton: "succes" | "erreur"; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const [cvJoint, setCvJoint] = useState(false);

  if (!connu.visible) {
    return (
      <section aria-label="Candidat déjà connu" className="flex flex-wrap items-center gap-3 rounded-2xl border border-focus/50 bg-focus/5 p-5">
        <span className="rounded-full bg-focus px-3 py-1 text-xs font-extrabold text-fond">DÉJÀ DANS LE CRM</span>
        <span className="text-lg font-extrabold text-texte">Une fiche existe déjà</span>
        <span className="text-sm text-texte-doux">
          {connu.motifs.join(", ")} · en mission hors de votre périmètre
          {connu.suiviPar ? `, suivie par ${connu.suiviPar}` : ""} : adressez-vous à cette personne avant tout contact.
        </span>
      </section>
    );
  }
  // Rétréci une fois pour toutes : les fonctions déclarées plus bas ne
  // gardent pas le rétrécissement du `if` ci-dessus.
  const fiche = connu;

  const bloque = connu.optOut || connu.archive;
  const sousTitre = [
    connu.titre,
    connu.anneesExperience ? `${connu.anneesExperience} ans` : null,
    connu.typeContrat ? libelle(TYPES_CONTRAT, connu.typeContrat) : null,
    connu.localisation,
  ]
    .filter(Boolean)
    .join(" · ");

  function noter() {
    demarrer(async () => {
      const resultat = await noterEchangeSourcing(fiche.id, typeEchange, note);
      if (resultat.succes) {
        setMessage({ ton: "succes", texte: `${typeEchange === "SMS" ? "SMS" : "Appel"} noté.` });
        setOuvert(null);
        setNote("");
        router.refresh();
      } else setMessage({ ton: "erreur", texte: resultat.message });
    });
  }

  function planifier() {
    demarrer(async () => {
      const resultat = await planifierEntretienSourcing(fiche.id, date, assigneA);
      if (resultat.succes) {
        setMessage({ ton: "succes", texte: `Tâche « ${resultat.titre} » créée.` });
        setOuvert(null);
        router.refresh();
      } else setMessage({ ton: "erreur", texte: resultat.message });
    });
  }

  function joindre() {
    if (!fichier) return;
    demarrer(async () => {
      const donnees = new FormData();
      donnees.set("fichier", fichier);
      for (const competence of competencesLues) donnees.append("competences", competence);
      const resultat = await joindreCvSourcing(fiche.id, donnees);
      if (resultat.succes) {
        setCvJoint(true);
        const ajoutees = resultat.donnees.competencesAjoutees;
        setMessage({
          ton: "succes",
          texte: `CV rangé dans son dossier.${ajoutees.length > 0 ? ` Compétences ajoutées : ${ajoutees.join(", ")}.` : ""}`,
        });
        router.refresh();
      } else setMessage({ ton: "erreur", texte: resultat.message });
    });
  }

  return (
    <section aria-label="Candidat déjà connu" className="flex flex-col gap-4 rounded-2xl border border-focus/50 bg-focus/5 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-focus px-3 py-1 text-xs font-extrabold text-fond">DÉJÀ DANS LE CRM</span>
        <span className="text-xl font-extrabold text-texte">
          {connu.prenom} {connu.nom}
        </span>
        {sousTitre ? <span className="text-sm text-texte-doux">{sousTitre}</span> : null}
        <span className="ml-auto rounded-full bg-marque-doux px-3 py-1 text-xs font-bold text-marque-texte-fort">{connu.situation}</span>
      </div>
      <span className="text-xs text-texte-doux">
        Reconnu par : {connu.motifs.join(", ")}
        {connu.suiviPar ? ` · suivi par ${connu.suiviPar}` : ""}
        {connu.archive ? " · fiche archivée : restaurez-la depuis sa fiche" : ""}
      </span>

      {connu.optOut ? (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-danger/50 bg-danger-doux px-3 py-2 text-sm font-semibold text-danger">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          S&apos;est opposé au démarchage : ne pas le relancer, ne rien planifier.
        </p>
      ) : null}

      {connu.historique.length > 0 ? (
        <ol className="ml-1.5 flex flex-col border-l-2 border-focus/40">
          {connu.historique.map((evenement, index) => (
            <li key={index} className="relative flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 pl-4 text-sm">
              <span
                aria-hidden
                className={cn(
                  "absolute top-3 -left-[7px] size-3 rounded-full",
                  evenement.genre === "ENTRETIEN" ? "bg-succes" : evenement.genre === "RT" ? "bg-attention" : "bg-marque-texte",
                )}
              />
              <span className="w-24 font-bold text-attention">{formaterDateHeure(evenement.date).split(" ")[0]}</span>
              <span className="font-bold text-texte">{evenement.type}</span>
              <span className="text-texte-doux">
                {evenement.par ? `par ${evenement.par} · ` : ""}
                {evenement.detail}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-texte-doux">Aucun échange consigné : la fiche vient d&apos;un import ou d&apos;une saisie.</p>
      )}
      {connu.rtHorsPerimetre > 0 ? (
        <p className="text-xs text-texte-doux">
          Et {connu.rtHorsPerimetre} présentation(s) client hors de votre périmètre.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <BoutonLien href={`/candidats/${connu.id}`} variante="principal" className="h-11 px-5 font-bold">
          <UserRound className="size-4" aria-hidden />
          Ouvrir sa fiche
        </BoutonLien>
        <Bouton type="button" className="h-11" disabled={bloque || enCours} onClick={() => setOuvert(ouvert === "ECHANGE" ? null : "ECHANGE")}>
          <MessageSquare className="size-4" aria-hidden />
          Noter un échange
        </Bouton>
        {connu.ecAPlanifier ? (
          <Bouton type="button" className="h-11" disabled={bloque || enCours} onClick={() => setOuvert(ouvert === "EC" ? null : "EC")}>
            <CalendarPlus className="size-4" aria-hidden />
            Planifier l&apos;EC{connu.ecAPlanifier}
          </Bouton>
        ) : null}
        {fichier && !cvJoint ? (
          <Bouton type="button" className="h-11" disabled={connu.archive || enCours} onClick={joindre}>
            <FileUp className="size-4" aria-hidden />
            Joindre ce CV à son dossier
            {competencesLues.length > 0 ? ` (+ compétences)` : ""}
          </Bouton>
        ) : null}
      </div>

      {besoin && !connu.archive ? <PositionnerSurLeBesoin candidatId={connu.id} besoin={besoin} /> : null}

      {ouvert === "ECHANGE" && !bloque ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-bordure bg-surface p-3">
          {(["APPEL", "SMS"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={typeEchange === type}
              onClick={() => setTypeEchange(type)}
              className={cn("h-8 rounded-full border px-3 text-xs font-bold", typeEchange === type ? "border-transparent bg-marque-doux text-marque-texte-fort" : "border-bordure text-texte-doux")}
            >
              {type === "APPEL" ? "Appel" : "SMS"}
            </button>
          ))}
          <Champ aria-label="Note sur l'échange" value={note} onChange={(evenement) => setNote(evenement.target.value)} placeholder="Ce qu'il a dit…" className="min-w-64 flex-1" />
          <Bouton type="button" variante="principal" onClick={noter} disabled={enCours}>
            Enregistrer
          </Bouton>
          <Bouton type="button" variante="fantome" aria-label="Fermer" onClick={() => setOuvert(null)}>
            <X className="size-4" aria-hidden />
          </Bouton>
        </div>
      ) : null}

      {ouvert === "EC" && !bloque ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-bordure bg-surface p-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Le
            <Champ type="datetime-local" value={date} onChange={(evenement) => setDate(evenement.target.value)} />
          </label>
          <div className="flex min-w-56 flex-col gap-1 text-xs font-semibold text-texte-doux">
            <span>Mené par</span>
            <ListeChoix aria-label="Mené par" options={optionsDeFiches(intervieweurs)} valeur={assigneA} surChangement={setAssigneA} placeholder="Qui le mènera ?" />
          </div>
          <Bouton type="button" variante="principal" onClick={planifier} disabled={enCours || !date}>
            Planifier
          </Bouton>
        </div>
      ) : null}

      {message ? (
        <p role={message.ton === "erreur" ? "alert" : "status"} className={cn("text-sm", message.ton === "erreur" ? "text-danger" : "text-succes")}>
          {message.texte}
        </p>
      ) : null}
    </section>
  );
}
