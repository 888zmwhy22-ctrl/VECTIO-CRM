/**
 * =============================================================================
 *  Lecture d'un CV — le texte, sur place, et rien d'autre (lot 10e)
 * =============================================================================
 *  UN CV NE QUITTE PAS LE SERVEUR DU CRM. Il contient l'identité, le parcours
 *  et les coordonnées d'une personne qui n'a encore rien accepté : le lire
 *  avec un service d'IA en ligne serait un transfert à justifier (règle 23),
 *  pour un gain minime — un CV est un document structuré, et des expressions
 *  régulières suffisent à y trouver un email ou un téléphone.
 *
 *  Ce dossier (`src/lib/cv/`) n'importe donc ni `@/lib/ia`, ni la moindre
 *  fonction réseau : `tests/architecture.test.ts` le vérifie mécaniquement.
 *
 *  RIEN N'EST ÉCRIT : les octets arrivent en mémoire, le texte en sort, et
 *  tout disparaît à la fin de la requête. C'est ce qui permet à « Pas de
 *  réponse : ne rien garder » de ne laisser AUCUNE trace — le fichier n'a
 *  jamais touché un disque.
 *
 *  Trois issues, et l'écran les dit toutes :
 *    - LU : le texte est là ;
 *    - SCANNE : un PDF sans texte (une image scannée). Pas de reconnaissance
 *      de caractères — décision du propriétaire : les champs se saisissent ;
 *    - NON_LU : un format que l'on range mais qu'on ne lit pas (.doc, .odt),
 *      ou un fichier abîmé.
 * =============================================================================
 */

/** En dessous, un PDF n'a pas de texte exploitable : c'est une image. */
const CARACTERES_MINIMUM = 40;

export type IssueLecture = "LU" | "SCANNE" | "NON_LU";

export type TexteCv = { issue: IssueLecture; texte: string };

async function texteDuPdf(octets: Uint8Array): Promise<string> {
  // Import paresseux : la bibliothèque n'est chargée que pour lire un CV.
  const { extractText } = await import("unpdf");
  // Copie : pdf.js « transfère » le tampon qu'on lui donne, et celui de
  // l'appelant (rangé ensuite dans le dossier du candidat) deviendrait vide.
  const { text } = await extractText(new Uint8Array(octets), { mergePages: true });
  return text;
}

async function texteDuDocx(octets: Uint8Array): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(octets) });
  return value;
}

/**
 * Le texte d'un CV. `extension` est celle que `verifierFichierDocument` a
 * déjà contrôlée contre la signature du contenu : on ne la redevine pas.
 */
export async function lireTexteCv(octets: Uint8Array, extension: string): Promise<TexteCv> {
  try {
    if (extension === ".pdf") {
      const texte = (await texteDuPdf(octets)).trim();
      return texte.replace(/\s/g, "").length < CARACTERES_MINIMUM
        ? { issue: "SCANNE", texte: "" }
        : { issue: "LU", texte };
    }
    if (extension === ".docx") {
      const texte = (await texteDuDocx(octets)).trim();
      return texte ? { issue: "LU", texte } : { issue: "NON_LU", texte: "" };
    }
  } catch {
    // Un fichier abîmé n'est pas une erreur du CRM : on le dit, et les champs
    // se saisissent à la main. Le message technique n'apprendrait rien.
    return { issue: "NON_LU", texte: "" };
  }
  return { issue: "NON_LU", texte: "" };
}
