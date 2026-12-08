"use client";

/**
 * =============================================================================
 *  Relire et corriger le dossier avant de le générer
 * =============================================================================
 *  Ce que l'écran ne décide pas : l'anonymat (le trigramme est recalculé par
 *  le service, et un nom resté dans le texte fait refuser), le modèle, le
 *  droit. Il propose le brouillon lu dans le CV ; le BM écrit (règle 24).
 *
 *  TOUT SE CORRIGE AVANT DE GÉNÉRER (recette du 04/12/2026) : chaque
 *  compétence et chaque mission est une ligne qu'on corrige, ajoute, supprime
 *  ou déplace ; les expériences aussi se déplacent. La lecture du CV les range
 *  du plus récent au plus ancien, et l'orientation vers un besoin ne change
 *  jamais cet ordre d'elle-même : seul le BM le change, à la main.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowUp, Copy, FileText, Info, Loader2, Plus, Target, X } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte, ZoneTexte } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import type { PreparationDossier } from "@/lib/services/dossier-competences";
import type { Dossier, ExperienceDossier } from "@/lib/dossier-competences";
import { genererDossier } from "./actions";

const enLignes = (texte: string) => texte.split("\n").map((ligne) => ligne.trim()).filter(Boolean);

/** « Anglais, courant » ↔ { langue, niveau } : la première virgule sépare. */
function languesEnTexte(dossier: Dossier): string {
  return dossier.langues.map((l) => (l.niveau ? `${l.langue}, ${l.niveau}` : l.langue)).join("\n");
}
function lireLangues(texte: string) {
  return enLignes(texte).map((ligne) => {
    const [langue, ...reste] = ligne.split(",");
    return { langue: langue.trim(), niveau: reste.join(",").trim() || null };
  });
}

/** « 2018 | Master | Université » ↔ { annee, diplome, etablissement }. */
function formationsEnTexte(dossier: Dossier): string {
  return dossier.formations.map((f) => [f.annee ?? "", f.diplome, f.etablissement ?? ""].join(" | ")).join("\n");
}
function lireFormations(texte: string) {
  return enLignes(texte).map((ligne) => {
    const [annee, diplome, etablissement] = ligne.split("|").map((morceau) => morceau.trim());
    return { annee: annee || null, diplome: diplome || annee || "", etablissement: etablissement || null };
  });
}

type ExperienceEditee = ExperienceDossier & { cle: number };

/**
 * LES REFUS DU SERVEUR, RAMENÉS À LEUR CHAMP (correctif du 08/12/2026) : un
 * chemin « dossier.experiences.2.contexte » devient la zone « contexte-2 »,
 * qui s'entoure de rouge et vers laquelle la page défile. Une ligne d'une
 * liste (compétence, mission, langue, formation) remonte à sa liste, avec son
 * rang. Ce qui ne correspond à aucune zone reste dans le message, qui nomme
 * déjà chaque champ.
 */
/** Le morceau d'une ligne de langue ou de formation, pour le message. */
const SOUS_CHAMPS: Record<string, string> = {
  langue: ", langue",
  niveau: ", niveau",
  annee: ", année",
  diplome: ", diplôme",
  etablissement: ", établissement",
};

function erreursParZone(erreurs: Record<string, string[]>, experiences: ExperienceEditee[]): Record<string, string[]> {
  const zones: Record<string, string[]> = {};
  const ajouter = (zone: string, messages: string[], prefixe = "") => {
    (zones[zone] ??= []).push(...messages.map((m) => `${prefixe}${m}`));
  };
  for (const [chemin, messages] of Object.entries(erreurs)) {
    const [racine, champ, rang, sous, sousRang] = chemin.split(".");
    if (racine === "intitule" || racine === "entite") ajouter(racine, messages);
    else if (racine !== "dossier") continue;
    else if (champ === "poste") ajouter("poste", messages);
    else if (champ === "anneesExperience") ajouter("anciennete", messages);
    else if (champ === "competences") ajouter("competences-0", messages, rang !== undefined ? `Ligne ${Number(rang) + 1} : ` : "");
    else if (champ === "langues") ajouter("langues", messages, rang !== undefined ? `Langue ${Number(rang) + 1}${SOUS_CHAMPS[sous] ?? ""} : ` : "");
    else if (champ === "formations") ajouter("formations", messages, rang !== undefined ? `Formation ${Number(rang) + 1}${SOUS_CHAMPS[sous] ?? ""} : ` : "");
    else if (champ === "experiences" && rang !== undefined) {
      const index = Number(rang);
      if (sous === "missions") {
        const cle = experiences[index]?.cle ?? index;
        ajouter(`missions-${cle}-0`, messages, sousRang !== undefined ? `Mission ${Number(sousRang) + 1} : ` : "");
      } else if (sous) ajouter(`${sous}-${index}`, messages);
    }
  }
  return zones;
}

/** Déplace l'élément `index` d'un cran (−1 : vers le haut, +1 : vers le bas). */
function deplacer<T>(liste: T[], index: number, sens: -1 | 1): T[] {
  const cible = index + sens;
  if (cible < 0 || cible >= liste.length) return liste;
  const copie = [...liste];
  [copie[index], copie[cible]] = [copie[cible], copie[index]];
  return copie;
}

/** Les trois gestes d'une ligne : monter, descendre, supprimer. */
function GestesLigne({ index, total, quoi, surDeplacer, surSupprimer }: {
  index: number;
  total: number;
  quoi: string;
  surDeplacer: (sens: -1 | 1) => void;
  surSupprimer: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Bouton type="button" taille="sm" variante="fantome" className="px-2" disabled={index === 0} onClick={() => surDeplacer(-1)} aria-label={`Monter ${quoi}`} title="Monter">
        <ArrowUp className="size-3.5" />
      </Bouton>
      <Bouton type="button" taille="sm" variante="fantome" className="px-2" disabled={index === total - 1} onClick={() => surDeplacer(1)} aria-label={`Descendre ${quoi}`} title="Descendre">
        <ArrowDown className="size-3.5" />
      </Bouton>
      <Bouton type="button" taille="sm" variante="fantome" className="px-2" onClick={surSupprimer} aria-label={`Supprimer ${quoi}`} title="Supprimer">
        <X className="size-3.5" />
      </Bouton>
    </div>
  );
}

/** Une liste de lignes de texte : chacune se corrige, se déplace, se supprime ; on en ajoute. */
function ListeLignes({ id, lignes, surChangement, quoi, ajouter, placeholder }: {
  id: string;
  lignes: string[];
  surChangement: (lignes: string[]) => void;
  quoi: string;
  ajouter: string;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-liste-lignes={id}>
      {lignes.map((ligne, index) => (
        <div key={index} className="flex items-center gap-1.5">
          <Champ
            id={`${id}-${index}`}
            value={ligne}
            placeholder={placeholder}
            aria-label={`${quoi} ${index + 1}`}
            onChange={(e) => surChangement(lignes.map((l, i) => (i === index ? e.target.value : l)))}
          />
          <GestesLigne
            index={index}
            total={lignes.length}
            quoi={`${quoi} ${index + 1}`}
            surDeplacer={(sens) => surChangement(deplacer(lignes, index, sens))}
            surSupprimer={() => surChangement(lignes.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <div>
        <Bouton type="button" taille="sm" variante="secondaire" onClick={() => surChangement([...lignes, ""])}>
          <Plus className="size-3.5" />
          {ajouter}
        </Bouton>
      </div>
    </div>
  );
}

export function EditeurDossier({
  candidatId,
  preparation,
  parClaude = false,
}: {
  candidatId: string;
  preparation: PreparationDossier;
  /** Lot 20 : le brouillon vient de Claude, pas de la lecture par les règles. */
  parClaude?: boolean;
}) {
  const router = useRouter();
  const d = preparation.dossier;
  const [poste, setPoste] = useState(d.poste);
  const [anciennete, setAnciennete] = useState(d.anneesExperience ?? "");
  const [competences, setCompetences] = useState<string[]>(d.competences);
  const [langues, setLangues] = useState(languesEnTexte(d));
  const [formations, setFormations] = useState(formationsEnTexte(d));
  // Une clé stable par expérience : déplacer un bloc ne doit pas mêler les saisies.
  const [experiences, setExperiences] = useState<ExperienceEditee[]>(d.experiences.map((e, cle) => ({ ...e, cle })));
  const [intitule, setIntitule] = useState(preparation.intitule);
  const [entite, setEntite] = useState(preparation.societeParDefaut ?? "");
  const [pitch, setPitch] = useState(preparation.pitch);
  const [erreur, setErreur] = useState<string | null>(null);
  const [zones, setZones] = useState<Record<string, string[]>>({});
  const z = (zone: string) => zones[zone];
  const [genere, setGenere] = useState<{ id: string; nomFichier: string } | null>(null);
  const [copie, setCopie] = useState(false);
  const [enCours, demarrer] = useTransition();

  const changerExperience = <C extends keyof ExperienceDossier>(index: number, champ: C, valeur: ExperienceDossier[C]) =>
    setExperiences((liste) => liste.map((e, i) => (i === index ? { ...e, [champ]: valeur } : e)));
  const besoinChoisi = preparation.besoins.find((b) => b.id === preparation.besoinId) ?? null;
  const positionnes = preparation.besoins.filter((b) => b.positionne).length;

  function generer() {
    setErreur(null);
    setZones({});
    setGenere(null);
    demarrer(async () => {
      const resultat = await genererDossier({
        candidatId,
        besoinId: preparation.besoinId ?? undefined,
        entite,
        intitule,
        dossier: {
          poste,
          anneesExperience: anciennete,
          competences: competences.map((c) => c.trim()).filter(Boolean),
          langues: lireLangues(langues),
          formations: lireFormations(formations),
          experiences: experiences.map(({ cle: _cle, ...e }) => ({ ...e, missions: e.missions.map((m) => m.trim()).filter(Boolean) })),
        },
      });
      if (resultat.succes) {
        setGenere(resultat.donnees);
        router.refresh();
      } else {
        setErreur(resultat.message);
        setZones(erreursParZone(resultat.erreurs ?? {}, experiences));
      }
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-6">
        <Carte className="border-marque/40" data-orientation-besoin>
          <EnTeteCarte
            titre="Orienter vers un besoin"
            sousTitre="Les compétences et missions qui citent les mots du besoin remontent dans leur liste ; l'ordre des expériences ne bouge pas. Changer de besoin relit le CV."
            action={<Target className="size-5 text-marque-texte" aria-hidden />}
          />
          <div className="flex flex-col gap-2 p-5">
            <ListeChoix
              id="besoin"
              options={preparation.besoins.map((b) => ({ valeur: b.id, libelle: b.libelle }))}
              libelleVide="Aucun : dossier neutre"
              valeur={preparation.besoinId ?? ""}
              messageVide="Aucun besoin actif dans votre périmètre."
              surChangement={(valeur) =>
                router.push(`/candidats/${candidatId}/dossier-competences${valeur ? `?besoin=${encodeURIComponent(valeur)}` : ""}`)
              }
            />
            <p className="text-xs text-texte-doux">
              {besoinChoisi
                ? `Dossier orienté vers ${besoinChoisi.libelle}. Il sera rangé aussi dans le dossier de ce besoin.`
                : `${preparation.besoins.length} besoin(s) actif(s) proposé(s)${positionnes > 0 ? `, dont ${positionnes} où le candidat est positionné (en tête)` : ""}.`}
            </p>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Pour qui" sousTitre={`Lu dans « ${preparation.cv} ».`} />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <ChampFormulaire id="entite" libelle="Modèle de la société" obligatoire erreurs={z("entite")}>
              <ListeChoix
                id="entite"
                options={preparation.societes.map((s) => ({ valeur: s.code, libelle: s.nom }))}
                valeur={entite}
                surChangement={setEntite}
                messageVide="Aucun modèle de dossier déposé : Administration › Modèles de documents."
              />
            </ChampFormulaire>
            <ChampFormulaire id="intitule" libelle="Intitulé du dossier" erreurs={z("intitule")} aide={`Le fichier s'appellera « Vectio dossier ${intitule || "…"} ${d.trigramme}.docx ».`} className="sm:col-span-2">
              <Champ id="intitule" value={intitule} onChange={(e) => setIntitule(e.target.value)} />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre={`En-tête · ${d.trigramme}`} sousTitre="Le trigramme remplace le nom : il est recalculé à la génération." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <ChampFormulaire id="poste" libelle="Intitulé du poste" erreurs={z("poste")}>
              <Champ id="poste" value={poste} onChange={(e) => setPoste(e.target.value)} />
            </ChampFormulaire>
            <ChampFormulaire id="anciennete" libelle="Ancienneté" erreurs={z("anciennete")}>
              <Champ id="anciennete" value={anciennete} onChange={(e) => setAnciennete(e.target.value)} placeholder="8 ans d'expérience" />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Compétences, langues, formation" />
          <div className="grid gap-4 p-5">
            <ChampFormulaire id="competences-0" libelle="Compétences" erreurs={z("competences-0")} aide="Une ligne par thème, mots-clés séparés par des virgules : « Langages : Java, Python ».">
              <ListeLignes id="competences" lignes={competences} surChangement={setCompetences} quoi="la compétence" ajouter="Ajouter une ligne de compétences" />
            </ChampFormulaire>
            <ChampFormulaire id="langues" libelle="Langues" erreurs={z("langues")} aide="Une par ligne : « Anglais, courant ».">
              <ZoneTexte id="langues" rows={3} value={langues} onChange={(e) => setLangues(e.target.value)} />
            </ChampFormulaire>
            <ChampFormulaire id="formations" libelle="Formation" erreurs={z("formations")} aide="Une par ligne : « 2018 | Diplôme | Établissement », du plus récent au plus ancien.">
              <ZoneTexte id="formations" rows={3} value={formations} onChange={(e) => setFormations(e.target.value)} />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Expériences" sousTitre="Lues du plus récent au plus ancien. Chaque expérience et chaque mission se corrige, se déplace ou se supprime." />
          <div className="flex flex-col divide-y divide-bordure">
            {experiences.map((experience, index) => (
              <div key={experience.cle} className="grid gap-3 p-5 sm:grid-cols-2" data-experience={index}>
                <div className="flex items-center justify-between gap-2 sm:col-span-2">
                  <span className="text-sm font-semibold text-texte">
                    Expérience {index + 1}
                    {experience.entreprise ? ` · ${experience.entreprise}` : ""}
                  </span>
                  <GestesLigne
                    index={index}
                    total={experiences.length}
                    quoi={`l'expérience ${index + 1}`}
                    surDeplacer={(sens) => setExperiences((liste) => deplacer(liste, index, sens))}
                    surSupprimer={() => setExperiences((liste) => liste.filter((_, i) => i !== index))}
                  />
                </div>
                <ChampFormulaire id={`periode-${index}`} libelle="Période" erreurs={z(`periode-${index}`)}>
                  <Champ id={`periode-${index}`} value={experience.periode} onChange={(e) => changerExperience(index, "periode", e.target.value)} placeholder="Mars 2021 – Avril 2023" />
                </ChampFormulaire>
                <ChampFormulaire id={`entreprise-${index}`} libelle="Entreprise (en majuscules)" erreurs={z(`entreprise-${index}`)}>
                  <Champ id={`entreprise-${index}`} value={experience.entreprise} onChange={(e) => changerExperience(index, "entreprise", e.target.value.toLocaleUpperCase("fr-FR"))} />
                </ChampFormulaire>
                <ChampFormulaire id={`titre-${index}`} libelle="Intitulé du poste occupé" erreurs={z(`titre-${index}`)} className="sm:col-span-2">
                  <Champ id={`titre-${index}`} value={experience.titre} onChange={(e) => changerExperience(index, "titre", e.target.value)} />
                </ChampFormulaire>
                <ChampFormulaire id={`contexte-${index}`} libelle="Contexte" erreurs={z(`contexte-${index}`)} aide={parClaude ? "Projet ou client, et l'objectif." : "Projet ou client, et l'objectif : sans Claude, le CRM ne le rédige pas."} className="sm:col-span-2">
                  <Champ id={`contexte-${index}`} value={experience.contexte ?? ""} onChange={(e) => changerExperience(index, "contexte", e.target.value)} />
                </ChampFormulaire>
                <ChampFormulaire id={`missions-${experience.cle}-0`} libelle="Missions" erreurs={z(`missions-${experience.cle}-0`)} className="sm:col-span-2">
                  <ListeLignes
                    id={`missions-${experience.cle}`}
                    lignes={experience.missions}
                    surChangement={(missions) => changerExperience(index, "missions", missions)}
                    quoi="la mission"
                    ajouter="Ajouter une mission"
                  />
                </ChampFormulaire>
                <ChampFormulaire id={`environnement-${index}`} libelle="Environnement technique" erreurs={z(`environnement-${index}`)} className="sm:col-span-2">
                  <Champ id={`environnement-${index}`} value={experience.environnement ?? ""} onChange={(e) => changerExperience(index, "environnement", e.target.value)} />
                </ChampFormulaire>
              </div>
            ))}
            <div className="p-5">
              <Bouton
                type="button"
                taille="sm"
                variante="secondaire"
                onClick={() =>
                  setExperiences((liste) => [
                    ...liste,
                    { cle: Math.max(-1, ...liste.map((e) => e.cle)) + 1, periode: "", entreprise: "", titre: "", contexte: null, missions: [""], environnement: null },
                  ])
                }
              >
                <Plus className="mr-1.5 size-3.5" />
                Ajouter une expérience
              </Bouton>
            </div>
          </div>
        </Carte>
      </div>

      <div className="flex flex-col gap-6">
        <Carte className="flex flex-col gap-3 p-5">
          <Bouton type="button" variante="principal" onClick={generer} disabled={enCours || !entite}>
            {enCours ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <FileText className="mr-1.5 size-4" />}
            Générer le dossier
          </Bouton>
          {preparation.telephoneManquant ? (
            <p className="text-xs text-attention">Votre téléphone n&apos;est pas dans Mon profil : le pied de page n&apos;aura que votre nom et votre email.</p>
          ) : null}
          {erreur ? (
            <p role="alert" className="text-xs text-danger">
              {erreur}
            </p>
          ) : null}
          {genere ? (
            <p className="text-xs text-texte">
              Rangé dans le dossier du candidat :{" "}
              <a href={`/documents/${genere.id}`} className="text-marque-texte hover:underline">
                {genere.nomFichier}
              </a>
            </p>
          ) : null}
        </Carte>

        {preparation.aVerifier.length > 0 ? (
          <Carte className="flex flex-col gap-2 p-5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-texte">
              <AlertTriangle className="size-4 text-attention" />À vérifier
            </span>
            <ul className="list-disc pl-5 text-xs text-texte">
              {preparation.aVerifier.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </Carte>
        ) : null}

        <Carte className="flex flex-col gap-2 p-5">
          <span className="text-sm font-semibold text-texte">Texte de présentation (email)</span>
          <p className="text-xs text-texte-doux">
            {parClaude
              ? "Rédigé par Claude selon le guide, prêt à copier dans l'email : relisez-le. Il n'est pas enregistré."
              : "Un canevas fait des faits du dossier : à réécrire. Il n'est pas enregistré."}
          </p>
          <ZoneTexte rows={6} value={pitch} onChange={(e) => setPitch(e.target.value)} aria-label="Texte de présentation" />
          <Bouton
            type="button"
            taille="sm"
            variante="secondaire"
            onClick={async () => {
              await navigator.clipboard.writeText(pitch);
              setCopie(true);
            }}
          >
            <Copy className="mr-1.5 size-3.5" />
            {copie ? "Copié" : "Copier"}
          </Bouton>
        </Carte>

        {parClaude ? null : (
          <Carte className="flex flex-col gap-2 p-5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-texte">
              <Info className="size-4 text-texte-doux" />
              Sans IA, le CRM ne fait pas
            </span>
            <ul className="flex flex-col gap-1.5 text-xs text-texte">
              {preparation.ceQueLeCrmNeFaitPas.map(({ tache, aLaPlace }) => (
                <li key={tache}>
                  <span className="font-semibold">{tache}</span> — {aLaPlace}.
                </li>
              ))}
            </ul>
          </Carte>
        )}
      </div>
    </div>
  );
}
