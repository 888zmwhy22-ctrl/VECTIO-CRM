/**
 * RANGER UNE NATIONALITÉ SAISIE EN TEXTE (29/12/2026, décision de Louis).
 *
 * La nationalité se CHOISIT désormais parmi trois valeurs (`NATIONALITES`).
 * Ce fichier ne sert qu'à reprendre un texte libre — les fiches d'avant, et
 * une colonne « Nationalité » d'un fichier importé : « Marocaine » donne
 * « Hors UE », « Belge » donne « UE », un texte qu'aucune règle ne range
 * sûrement donne « À préciser ». Jamais de devinette.
 *
 * Les MOTIFS ci-dessous sont recopiés À L'IDENTIQUE dans la migration
 * `20261231500100_reprise_nationalite` : ils sont écrits pour se lire de la
 * même façon en JavaScript et dans les expressions régulières de PostgreSQL
 * (`[^a-z]` pour séparer les mots, aucune barre oblique inverse). Un test
 * vérifie que la migration les contient mot pour mot et range comme ici.
 *
 * L'ordre compte : une double nationalité française est FRANÇAISE ; « hors UE »
 * écrit en toutes lettres prime sur le « UE » qu'il contient ; une nationalité
 * de l'Union prime sur une nationalité extérieure (un Marocain-Espagnol est
 * citoyen de l'Union).
 *
 * RIEN NE SE DÉDUIT DE PLUS : ni l'autorisation de travail, ni un titre de
 * séjour. Ils restent des champs à part, renseignés à la main (règle 63).
 */
import type { Nationalite } from "@/lib/referentiels";
import { sansAccents } from "@/lib/utils";

const MOT = (alternatives: string) => `(^|[^a-z])(${alternatives})([^a-z]|$)`;

export const MOTIF_FRANCAISE = MOT("francaise|francais|france|fr|fra");

export const MOTIF_HORS_UE_EXPLICITE = MOT("hors[^a-z]+ue|non[^a-z]+ue|non[^a-z]+europeen(ne)?|extra[^a-z]?europeen(ne)?");

export const MOTIF_UE = MOT(
  [
    "allemande?|allemagne|autrichien(ne)?|autriche|belge|belgique|bulgare|bulgarie|chypriote|chypre",
    "croate|croatie|danoise?|danemark|espagnole?|espagne|estonien(ne)?|estonie|finlandaise?|finlande",
    "grecque|grec|grece|hongroise?|hongrie|irlandaise?|irlande|italien(ne)?|italie|letton(ne)?|lettonie",
    "lituanien(ne)?|lituanie|luxembourgeoise?|luxembourg|maltaise?|malte|neerlandaise?|hollandaise?",
    "pays[^a-z]?bas|polonaise?|pologne|portugaise?|portugal|roumaine?|roumanie|slovaque|slovaquie",
    "slovene|slovenie|suedoise?|suede|tcheque|tchequie|ue|union[^a-z]+europeenne|europeen(ne)?",
  ].join("|"),
);

export const MOTIF_HORS_UE = MOT(
  [
    "marocaine?|maroc|algerien(ne)?|algerie|tunisien(ne)?|tunisie|senegalaise?|senegal",
    "ivoirien(ne)?|cote[^a-z]?d[^a-z]?ivoire|camerounaise?|cameroun|malien(ne)?|mali|beninoise?|benin",
    "togolaise?|togo|congolaise?|congo|gabonaise?|gabon|guineen(ne)?|guinee|malgache|madagascar",
    "mauricien(ne)?|comorien(ne)?|comores|egyptien(ne)?|egypte|libanaise?|liban|syrien(ne)?|syrie",
    "turc|turque|turquie|iranien(ne)?|iran|indien(ne)?|inde|pakistanaise?|pakistan|chinoise?|chine",
    "japonaise?|japon|coreen(ne)?|coree|vietnamien(ne)?|vietnam|americaine?|etats[^a-z]?unis|usa",
    "canadien(ne)?|canada|bresilien(ne)?|bresil|mexicaine?|mexique|argentine?|colombien(ne)?|colombie",
    "britannique|anglaise?|royaume[^a-z]?uni|suisse|norvegien(ne)?|norvege|islandaise?|islande",
    "russe|russie|ukrainien(ne)?|ukraine|serbe|serbie|albanaise?|albanie|israelien(ne)?|israel",
    "australien(ne)?|australie|haitien(ne)?|haiti|hors[^a-z]+ue",
  ].join("|"),
);

/** Le texte tel que les motifs le lisent : minuscules, sans accents (la même table que la base). */
export function normaliserNationalite(texte: string): string {
  return sansAccents(texte.trim());
}

/**
 * La catégorie d'un texte libre. Vide → `null` (rien à reprendre) ; un texte
 * qu'aucun motif ne range → « À préciser ».
 */
export function categorieDeNationalite(texte: string | null | undefined): Nationalite | null {
  if (!texte || !texte.trim()) return null;
  const n = normaliserNationalite(texte);
  if (new RegExp(MOTIF_FRANCAISE).test(n)) return "FRANCAISE";
  if (new RegExp(MOTIF_HORS_UE_EXPLICITE).test(n)) return "HORS_UE";
  if (new RegExp(MOTIF_UE).test(n)) return "UE";
  if (new RegExp(MOTIF_HORS_UE).test(n)) return "HORS_UE";
  return "A_PRECISER";
}

/**
 * « À préciser » ne se POSE pas (29/12/2026) : elle n'existe que pour les
 * anciennes saisies libres que la reprise n'a pas su ranger. Une fiche qui la
 * porte la garde tant qu'on ne choisit pas ; vide = nationalité non renseignée.
 */
export function nationaliteAPreciserRefusee(demandee: string | null | undefined, actuelle: string | null): boolean {
  return demandee === "A_PRECISER" && actuelle !== "A_PRECISER";
}

export const MESSAGE_NATIONALITE_A_PRECISER =
  "« À préciser » ne se choisit pas : choisissez Française, UE ou Hors UE, ou laissez vide.";
