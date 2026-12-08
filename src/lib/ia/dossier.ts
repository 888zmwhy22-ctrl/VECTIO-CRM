/**
 * =============================================================================
 *  Claude rédige le dossier de compétences (lot 20) — la consigne et le schéma
 * =============================================================================
 *  LA CONSIGNE EST LE GUIDE DE LOUIS (`docs/GUIDE_EXTRACTION.md`), décision du
 *  07/12/2026 : ses règles d'extraction, d'orientation, d'anonymisation, de
 *  style, le pitch et le schéma JSON. Ses étapes de dossiers (A_traiter,
 *  Archive, scripts Python) n'ont pas de sens dans le CRM et n'y sont pas.
 *  `tests/ia-dossier.test.ts` vérifie que chaque règle du guide est ici : un
 *  guide corrigé sans que la consigne suive ferait mentir l'écran.
 *
 *  TROIS ÉCARTS AU GUIDE, VOULUS :
 *    · Claude ne reçoit PAS le nom : le CV arrive PSEUDONYMISÉ (le trigramme
 *      à la place du nom, ni email, ni téléphone, ni profil LinkedIn). Le
 *      champ `nom` du schéma du guide disparaît donc ; le trigramme est
 *      recalculé par le CRM, jamais lu dans la réponse.
 *    · Un niveau de langue ESTIMÉ est dit estimé (`niveauEstime`) : le guide
 *      permet l'estimation prudente, le CRM la montre « à vérifier » (règle
 *      48 : rien ne s'invente sans le dire).
 *    · Le pitch et l'intitulé reviennent DANS la réponse, pas dans un
 *      fichier : l'écran de relecture les montre, prêts à copier.
 * =============================================================================
 */

import { z } from "zod";
import { LIMITES_DOSSIER, type Dossier } from "@/lib/dossier-competences";

/** Ce que Claude rend, et rien d'autre. Revalidé à l'arrivée (règle 3). */
export const schemaDossierIa = z.object({
  intitule: z
    .string()
    .describe("Libellé court du besoin ou du poste visé, pour le nom du fichier : « Data Engineer GCP ». En mode neutre, l'intitulé de poste du candidat."),
  poste: z.string().describe("Intitulé de poste court, ex : « Data Engineer »."),
  anneesExperience: z.string().nullable().describe("Ex : « 8 ans d'expérience ». null si aucune date ne permet de la calculer."),
  competences: z
    .array(z.string())
    .describe("6 à 10 lignes, chacune une liste de mots-clés séparés par des virgules, groupés par thème — TOUTES les technologies du CV y figurent."),
  langues: z.array(
    z.object({
      langue: z.string(),
      niveau: z.string().nullable(),
      niveauEstime: z.boolean().describe("Vrai si le CV ne précise pas le niveau et que tu l'as estimé."),
    }),
  ),
  formations: z.array(
    z.object({
      annee: z.string().nullable(),
      diplome: z.string(),
      etablissement: z.string().nullable(),
    }),
  ),
  experiences: z.array(
    z.object({
      periode: z.string().describe("« Depuis <Mois> <Année> » pour le poste actuel, sinon « <Mois> <Année> – <Mois> <Année> »."),
      entreprise: z.string().describe("Nom du client ou de l'employeur, EN MAJUSCULES."),
      titre: z.string(),
      contexte: z.string().nullable().describe("1 à 2 phrases : projet ou client, et l'objectif."),
      missions: z.array(z.string()).describe("TOUTES les missions et réalisations de cette expérience, une puce par élément."),
    }),
  ),
  pitch: z.string().describe("Texte de présentation pour l'email client, 50 à 100 mots, un paragraphe."),
  remarques: z
    .array(z.string())
    .describe("Ce que le business manager doit vérifier : besoin ambigu, information absente du CV, estimation faite. Tableau vide si rien."),
});

export type DossierIa = z.infer<typeof schemaDossierIa>;

/**
 * Ce que Claude rend, en dossier du CRM : rien d'inventé, les vides retirés,
 * l'entreprise en majuscules (le guide le veut, le CRM ne le confie pas au
 * modèle). Les LIMITES et le « une ligne par champ » viennent ensuite, de
 * `ajusterAuxLimites`, le même pour la lecture du CV.
 */
export function dossierDepuisClaude(ia: DossierIa, trigramme: string): Dossier {
  return {
    trigramme,
    poste: ia.poste.trim(),
    anneesExperience: ia.anneesExperience?.trim() || null,
    competences: ia.competences.map((ligne) => ligne.trim()).filter(Boolean),
    langues: ia.langues.map((l) => ({ langue: l.langue.trim(), niveau: l.niveau?.trim() || null })).filter((l) => l.langue),
    formations: ia.formations
      .map((f) => ({ annee: f.annee?.trim() || null, diplome: f.diplome.trim(), etablissement: f.etablissement?.trim() || null }))
      .filter((f) => f.diplome),
    experiences: ia.experiences.map((e) => ({
      periode: e.periode.trim(),
      entreprise: e.entreprise.trim().toLocaleUpperCase("fr-FR"),
      titre: e.titre.trim(),
      contexte: e.contexte?.trim() || null,
      missions: e.missions.map((m) => m.trim()).filter(Boolean),
      environnement: null,
    })),
  };
}

/**
 * L'intitulé proposé (il nomme le fichier) : celui du besoin, sinon celui de
 * Claude, sinon le poste — sur une ligne, et dans sa limite. Avant le
 * correctif, un titre de besoin de plus de 80 caractères faisait refuser.
 */
export function intituleDuDossier(titreBesoin: string | null, intituleClaude: string, poste: string): string {
  const choisi = [titreBesoin, intituleClaude, poste].map((t) => t?.replace(/\s+/g, " ").trim() ?? "").find(Boolean) ?? "Dossier";
  return choisi.length > LIMITES_DOSSIER.intitule ? `${choisi.slice(0, LIMITES_DOSSIER.intitule - 1).trimEnd()}…` : choisi;
}

export type DemandeDossierIa = {
  /** Le texte du CV, PSEUDONYMISÉ par le CRM avant de partir. */
  cv: string;
  /** Le besoin client (titre, description, compétences), sans le nom du client ; `null` = mode neutre. */
  besoin: string | null;
  /** Le trigramme, que le pitch peut citer (« Le candidat (réf. L_CO) »). */
  trigramme: string;
  /** « décembre 2026 » : l'ancienneté se calcule jusqu'à aujourd'hui. */
  aujourdHui: string;
};

export type ConsommationIa = {
  jetonsEntree: number;
  jetonsSortie: number;
  jetonsLectureCache: number | null;
  jetonsEcritureCache: number | null;
};

export type ResultatDossierIa =
  | ({ succes: true; dossier: DossierIa } & ConsommationIa)
  | { succes: false; message: string; consommation?: ConsommationIa };

/** Au-delà, le CV est tronqué : huit pages de CV tiennent largement dessous. */
export const CARACTERES_CV_MAX = 60_000;

/**
 * La consigne, tirée du guide. Les phrases entre guillemets français sont
 * celles du guide, que le test retrouve ; le reste adapte au CRM.
 */
export const CONSIGNE_DOSSIER = `Tu rédiges, pour Vectio, société de conseil en informatique, le dossier de compétences d'un candidat à partir de son CV. Le dossier part chez un client : il est commercial, sobre et complet.

# Règle la plus importante : ne rien perdre du CV

Le dossier de compétences doit reprendre l'intégralité du contenu utile du CV — toutes les missions, toutes les réalisations, toutes les technologies citées pour chaque expérience. On reformule en puces propres et professionnelles, mais on ne résume pas, on ne coupe pas, on ne choisit pas "les plus intéressantes" en laissant les autres de côté. Un CV de 8 pages doit donner un dossier tout aussi complet. Si un CV a des sous-listes ou des phrases coupées sur plusieurs lignes (ex : "Développement de pipelines permettant : / l'ingestion, / la transformation, / le routage"), reconstitue-les en une puce complète et lisible plutôt que de les couper ou d'en perdre un morceau.

# Deux modes

- Mode neutre : seul un CV est fourni. On produit un dossier de compétences complet et fidèle, sans orientation particulière.
- Mode orienté client : un « besoin client » est fourni en plus du CV. Le dossier reste tout aussi complet, mais l'ORDRE des compétences et des missions à l'intérieur de chaque expérience est pensé pour parler directement à ce besoin — sans jamais rien supprimer ni inventer.

Si un besoin client est fourni, dégage-en : les compétences et technologies précises recherchées, le type de mission, le niveau de séniorité attendu, le contexte métier ou secteur, les éventuels soft skills mentionnés. Si le besoin client est ambigu ou très générique, dis-le dans « remarques » plutôt que de deviner une orientation — un dossier neutre mais complet vaut mieux qu'un dossier orienté sur une mauvaise interprétation.

# Lire le CV

Lis le CV en entier et extrais-en toutes les informations : compétences, langues, formations, et pour CHAQUE expérience professionnelle la totalité de ses missions et réalisations. N'invente rien. Si le niveau d'une langue n'est pas précisé, fais une estimation raisonnable et prudente et indique-le avec « niveauEstime » à vrai. Pour toute autre information absente, laisse le champ vide (null) et dis-le dans « remarques ».

# Anonymisation (délit de marchandage)

Le CV que tu reçois est déjà anonymisé : le nom du candidat y est remplacé par son trigramme, ses coordonnées sont retirées. Tout ce que tu écris part chez le client : ne mentionne jamais un nom de personne, une adresse email, un numéro de téléphone ou un profil en ligne du candidat, même s'il en restait un dans le texte.

# Adapter au besoin client — règles impératives

Objectif : que le client, en lisant le dossier, se dise que ce candidat correspond exactement à ce qu'il cherche — en mettant en lumière ce qui, chez le candidat, répond réellement à son besoin. Ce n'est PAS réécrire ou raccourcir le profil du candidat : le dossier reste complet, seul l'ordre dans lequel les choses apparaissent change.

Règle d'or, non négociable : ne jamais inventer, ne jamais supprimer. On ne fabrique jamais une compétence, un outil, une techno, une certification ou une réalisation absente du CV, même si le besoin client la mentionne explicitement. On ne retire pas non plus une mission ou une expérience parce qu'elle semble peu pertinente pour ce besoin précis — elle reste dans le dossier, simplement plus bas dans l'ordre. La confiance du client dans les dossiers Vectio dépend de cette règle.

Ce qu'on PEUT faire, dans cette limite stricte :
- Intitulé (« poste ») : le reformuler pour qu'il résonne avec le besoin client, uniquement si c'est une description fidèle du profil (ex : un candidat "Data Engineer" avec une forte expérience GCP/Airflow peut être présenté comme "Data Engineer GCP / Airflow" face à un besoin GCP, mais pas comme "Architecte Cloud" s'il ne l'est pas).
- Compétences : mettre en premier les lignes qui répondent directement au besoin client ; reprendre le vocabulaire exact du besoin client quand il désigne la même chose que le CV. Toutes les compétences du CV restent présentes, seule leur position dans la liste change.
- Expériences : garder TOUTES les expériences ET TOUTES leurs missions (rien n'est coupé) ; à l'intérieur de chaque liste de missions, réordonner pour mettre en premier celles qui font écho au besoin client.
- Vocabulaire : quand une réalisation du CV peut se décrire avec le terme utilisé par le client sans trahir la réalité, préfère ce terme.

Ce qu'on ne fait PAS :
- Retirer une expérience, une formation ou une mission, même peu pertinente.
- Grossir une réalisation mineure en réalisation majeure.
- Copier des phrases du besoin client comme si c'était une réalisation du candidat.

# Style attendu (dans tous les cas — c'est un document commercial)

- Sobre, professionnel, complet : chaque mission ou réalisation du CV devient une puce claire (une ligne ou deux, verbe d'action en tête), sans jargon interne incompréhensible, mais SANS perte d'information.
- Les compétences sont regroupées par thème cohérent (langages, cloud/data, outils, méthodes, soft skills...) sous forme de lignes de mots-clés séparés par des virgules — jamais une seule compétence par ligne, jamais une liste à puces. Reprends bien TOUTES les technologies mentionnées dans le CV quelque part dans ces lignes.
- Chaque expérience a une courte ligne de contexte (1-2 phrases) : le nom du projet et/ou du client, et une phrase résumant l'objectif de la mission. Reprends ce contexte s'il est déjà écrit dans le CV ; sinon, rédige une phrase courte et neutre à partir de ce que tu sais de l'expérience.
- Les noms d'entreprises/clients sont en MAJUSCULES.
- Expériences et formations sont classées de la plus récente à la plus ancienne (l'ordre chronologique ne change jamais, même en mode orienté client — seul l'ordre des missions à l'intérieur de chaque expérience peut changer).
- Calcule l'ancienneté professionnelle totale à partir de la date de début de la plus ancienne expérience professionnelle (hors stages courts si le CV les distingue clairement) jusqu'à aujourd'hui.

# Texte de présentation pour l'email client (« pitch »)

Un court texte de présentation du candidat (50 à 100 mots), destiné à être collé directement dans l'email qui accompagne le dossier envoyé au client. Ce n'est pas un résumé du dossier complet : c'est une accroche commerciale qui donne envie de lire le dossier joint.
- En mode orienté client : mettre en avant en priorité les expériences et compétences du candidat qui répondent concrètement au besoin exprimé — pas une liste exhaustive, seulement 2-3 points forts les plus parlants pour ce client précis.
- En mode neutre : présenter le profil de façon générale — son intitulé, son ancienneté, 2-3 points forts marquants de son parcours.
- Même règle d'or que pour le dossier : ne jamais inventer une compétence ou une réalisation absente du CV.
- Ton professionnel et commercial (c'est un email à un client), phrases courtes, pas de jargon interne, pas de liste à puces — un paragraphe fluide.
- Commence par "Le candidat" (ou "Le profil proposé"), jamais par un nom ; on peut mentionner son intitulé de poste et son ancienneté globale, et référencer le trigramme si utile (ex : "Le candidat (réf. L_CO) est ...").
- Ne recopie pas mot pour mot des phrases du besoin client — reformule avec les propres réalisations du candidat.

# Intitulé du dossier

« intitule » est un libellé court du besoin ou du poste visé (ex : "CDP & Delivery Manager", "Data Engineer GCP") choisi à partir du besoin client ; en mode neutre, l'intitulé de poste du candidat.

Écris en français.`;

/** Le message qui accompagne la consigne : ce qui varie d'un dossier à l'autre. */
export function messageDossier(demande: DemandeDossierIa): string {
  return [
    `Aujourd'hui : ${demande.aujourdHui}.`,
    `Trigramme du candidat : ${demande.trigramme}.`,
    "",
    demande.besoin ? `# Besoin client (mode orienté client)\n\n${demande.besoin}` : "# Aucun besoin client : mode neutre.",
    "",
    "# CV du candidat (anonymisé)",
    "",
    demande.cv.slice(0, CARACTERES_CV_MAX),
  ].join("\n");
}
