"use client";

/**
 * =============================================================================
 *  Relire et corriger le dossier avant de le générer
 * =============================================================================
 *  Ce que l'écran ne décide pas : l'anonymat (le trigramme est recalculé par
 *  le service, et un nom resté dans le texte fait refuser), le modèle, le
 *  droit. Il propose le brouillon lu dans le CV ; le BM écrit (règle 24).
 *
 *  L'ORDRE DES EXPÉRIENCES N'EST PAS MODIFIABLE : il est chronologique, et le
 *  guide de Louis l'interdit même pour orienter vers un besoin.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, FileText, Info, Loader2, Plus, Trash2 } from "lucide-react";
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

type ExperienceEditee = Omit<ExperienceDossier, "missions"> & { missions: string };

export function EditeurDossier({ candidatId, preparation }: { candidatId: string; preparation: PreparationDossier }) {
  const router = useRouter();
  const d = preparation.dossier;
  const [poste, setPoste] = useState(d.poste);
  const [anciennete, setAnciennete] = useState(d.anneesExperience ?? "");
  const [competences, setCompetences] = useState(d.competences.join("\n"));
  const [langues, setLangues] = useState(languesEnTexte(d));
  const [formations, setFormations] = useState(formationsEnTexte(d));
  const [experiences, setExperiences] = useState<ExperienceEditee[]>(
    d.experiences.map((e) => ({ ...e, missions: e.missions.join("\n") })),
  );
  const [intitule, setIntitule] = useState(preparation.intitule);
  const [entite, setEntite] = useState(preparation.societeParDefaut ?? "");
  const [pitch, setPitch] = useState(preparation.pitch);
  const [erreur, setErreur] = useState<string | null>(null);
  const [genere, setGenere] = useState<{ id: string; nomFichier: string } | null>(null);
  const [copie, setCopie] = useState(false);
  const [enCours, demarrer] = useTransition();

  const changerExperience = (index: number, champ: keyof ExperienceEditee, valeur: string) =>
    setExperiences((liste) => liste.map((e, i) => (i === index ? { ...e, [champ]: valeur } : e)));

  function generer() {
    setErreur(null);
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
          competences: enLignes(competences),
          langues: lireLangues(langues),
          formations: lireFormations(formations),
          experiences: experiences.map((e) => ({ ...e, missions: enLignes(e.missions) })),
        },
      });
      if (resultat.succes) {
        setGenere(resultat.donnees);
        router.refresh();
      } else setErreur(resultat.message);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-6">
        <Carte>
          <EnTeteCarte titre="Pour qui" sousTitre={`Lu dans « ${preparation.cv} ».`} />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <ChampFormulaire id="besoin" libelle="Orienter vers un besoin" aide="Seul l'ordre change : ce qui cite les mots du besoin remonte. Changer de besoin relit le CV.">
              <ListeChoix
                id="besoin"
                options={preparation.besoins.map((b) => ({ valeur: b.id, libelle: b.libelle }))}
                libelleVide="Aucun : dossier neutre"
                valeur={preparation.besoinId ?? ""}
                messageVide="Le candidat n'est positionné sur aucun besoin que vous voyez."
                surChangement={(valeur) =>
                  router.push(`/candidats/${candidatId}/dossier-competences${valeur ? `?besoin=${encodeURIComponent(valeur)}` : ""}`)
                }
              />
            </ChampFormulaire>
            <ChampFormulaire id="entite" libelle="Modèle de la société" obligatoire>
              <ListeChoix
                id="entite"
                options={preparation.societes.map((s) => ({ valeur: s.code, libelle: s.nom }))}
                valeur={entite}
                surChangement={setEntite}
                messageVide="Aucun modèle de dossier déposé : Administration › Modèles de documents."
              />
            </ChampFormulaire>
            <ChampFormulaire id="intitule" libelle="Intitulé du dossier" aide={`Le fichier s'appellera « Vectio dossier ${intitule || "…"} ${d.trigramme}.docx ».`} className="sm:col-span-2">
              <Champ id="intitule" value={intitule} onChange={(e) => setIntitule(e.target.value)} />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre={`En-tête · ${d.trigramme}`} sousTitre="Le trigramme remplace le nom : il est recalculé à la génération." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <ChampFormulaire id="poste" libelle="Intitulé du poste">
              <Champ id="poste" value={poste} onChange={(e) => setPoste(e.target.value)} />
            </ChampFormulaire>
            <ChampFormulaire id="anciennete" libelle="Ancienneté">
              <Champ id="anciennete" value={anciennete} onChange={(e) => setAnciennete(e.target.value)} placeholder="8 ans d'expérience" />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Compétences, langues, formation" />
          <div className="grid gap-4 p-5">
            <ChampFormulaire id="competences" libelle="Compétences" aide="Une ligne par thème, mots-clés séparés par des virgules.">
              <ZoneTexte id="competences" rows={Math.max(4, d.competences.length + 1)} value={competences} onChange={(e) => setCompetences(e.target.value)} />
            </ChampFormulaire>
            <ChampFormulaire id="langues" libelle="Langues" aide="Une par ligne : « Anglais, courant ».">
              <ZoneTexte id="langues" rows={3} value={langues} onChange={(e) => setLangues(e.target.value)} />
            </ChampFormulaire>
            <ChampFormulaire id="formations" libelle="Formation" aide="Une par ligne : « 2018 | Diplôme | Établissement », du plus récent au plus ancien.">
              <ZoneTexte id="formations" rows={3} value={formations} onChange={(e) => setFormations(e.target.value)} />
            </ChampFormulaire>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte titre="Expériences" sousTitre="Du plus récent au plus ancien ; l'ordre ne change pas. Une mission par ligne." />
          <div className="flex flex-col divide-y divide-bordure">
            {experiences.map((experience, index) => (
              <div key={index} className="grid gap-3 p-5 sm:grid-cols-2">
                <ChampFormulaire id={`periode-${index}`} libelle="Période">
                  <Champ id={`periode-${index}`} value={experience.periode} onChange={(e) => changerExperience(index, "periode", e.target.value)} placeholder="Mars 2021 – Avril 2023" />
                </ChampFormulaire>
                <ChampFormulaire id={`entreprise-${index}`} libelle="Entreprise (en majuscules)">
                  <Champ id={`entreprise-${index}`} value={experience.entreprise} onChange={(e) => changerExperience(index, "entreprise", e.target.value.toLocaleUpperCase("fr-FR"))} />
                </ChampFormulaire>
                <ChampFormulaire id={`titre-${index}`} libelle="Intitulé du poste occupé" className="sm:col-span-2">
                  <Champ id={`titre-${index}`} value={experience.titre} onChange={(e) => changerExperience(index, "titre", e.target.value)} />
                </ChampFormulaire>
                <ChampFormulaire id={`contexte-${index}`} libelle="Contexte" aide="Projet ou client, et l'objectif : le CRM ne le rédige pas." className="sm:col-span-2">
                  <Champ id={`contexte-${index}`} value={experience.contexte ?? ""} onChange={(e) => changerExperience(index, "contexte", e.target.value)} />
                </ChampFormulaire>
                <ChampFormulaire id={`missions-${index}`} libelle="Missions" className="sm:col-span-2">
                  <ZoneTexte id={`missions-${index}`} rows={Math.max(3, experience.missions.split("\n").length + 1)} value={experience.missions} onChange={(e) => changerExperience(index, "missions", e.target.value)} />
                </ChampFormulaire>
                <ChampFormulaire id={`environnement-${index}`} libelle="Environnement technique" className="sm:col-span-2">
                  <Champ id={`environnement-${index}`} value={experience.environnement ?? ""} onChange={(e) => changerExperience(index, "environnement", e.target.value)} />
                </ChampFormulaire>
                <div className="sm:col-span-2">
                  <Bouton type="button" taille="sm" variante="secondaire" onClick={() => setExperiences((liste) => liste.filter((_, i) => i !== index))}>
                    <Trash2 className="mr-1.5 size-3.5" />
                    Retirer (lecture erronée du CV seulement)
                  </Bouton>
                </div>
              </div>
            ))}
            <div className="p-5">
              <Bouton
                type="button"
                taille="sm"
                variante="secondaire"
                onClick={() => setExperiences((liste) => [...liste, { periode: "", entreprise: "", titre: "", contexte: null, missions: "", environnement: null }])}
              >
                <Plus className="mr-1.5 size-3.5" />
                Ajouter une expérience oubliée par la lecture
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
          <p className="text-xs text-texte-doux">Un canevas fait des faits du dossier : à réécrire. Il n&apos;est pas enregistré.</p>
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
      </div>
    </div>
  );
}
