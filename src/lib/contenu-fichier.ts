/**
 * =============================================================================
 *  Contrôle du CONTENU d'un fichier déposé (audit I4)
 * =============================================================================
 *  La signature des premiers octets dit qu'un « .docx » est bien un .docx ;
 *  elle ne dit pas qu'il est inoffensif. Ce fichier refuse, AVANT toute
 *  écriture, ce qu'un CV ou une pièce n'a aucune raison de contenir :
 *
 *    - un document Word, Excel ou OpenDocument qui porte des MACROS
 *      (`vbaProject.bin`, dossiers `Basic/` ou `Scripts/`, flux VBA d'un .doc) ;
 *    - un PDF qui porte du JAVASCRIPT, une commande de LANCEMENT, un fichier
 *      JOINT ou un contenu multimédia actif ;
 *    - un EXÉCUTABLE, quel que soit le nom qu'on lui a donné, et une archive
 *      qui en contient un ;
 *    - une « bombe » : une archive qui gonfle au-delà de 200 Mo une fois
 *      décompressée.
 *
 *  CE N'EST PAS UN ANTIVIRUS, et il ne prétend pas l'être. En production, les
 *  fichiers vont dans SharePoint, dont l'analyse intégrée (et le réglage
 *  `DisallowInfectedFileDownload`, EXPLOITATION § 3) bloque le
 *  téléchargement d'un fichier infecté. Ce contrôle couvre ce qui se passe
 *  AVANT — le temps du dépôt, la recette sans SharePoint — en écartant ce qui
 *  sert le plus souvent à piéger un document. Un PDF peut cacher ses objets
 *  dans un flux compressé : ce cas-là, seul SharePoint le voit.
 *
 *  Fonctions PURES et SYNCHRONES : l'en-tête d'une archive ZIP se lit sans la
 *  décompresser (le répertoire central liste les noms et les tailles), ce qui
 *  évite de rendre asynchrones les neuf chemins de dépôt qui l'appellent.
 * =============================================================================
 */

/** Ce qu'une archive peut peser une fois décompressée, au plus. */
export const TAILLE_DECOMPRESSEE_MAX = 200 * 1024 * 1024;

/** Les extensions d'un programme : jamais dans une pièce, même rangé dans une archive. */
const EXTENSIONS_EXECUTABLES = /\.(exe|dll|com|scr|pif|msi|msp|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|jar|lnk|reg|cpl|sh|app|dmg|iso)$/i;

/** Les signatures d'un exécutable : Windows, Linux, macOS, script. */
const SIGNATURES_EXECUTABLES: { nom: string; octets: number[] }[] = [
  { nom: "programme Windows", octets: [0x4d, 0x5a] }, // MZ
  { nom: "programme Linux", octets: [0x7f, 0x45, 0x4c, 0x46] }, // ELF
  { nom: "programme macOS", octets: [0xcf, 0xfa, 0xed, 0xfe] },
  { nom: "programme macOS", octets: [0xce, 0xfa, 0xed, 0xfe] },
  { nom: "programme macOS", octets: [0xca, 0xfe, 0xba, 0xbe] },
  { nom: "script", octets: [0x23, 0x21] }, // #!
];

function commencePar(contenu: Uint8Array, octets: number[]): boolean {
  return octets.every((octet, rang) => contenu[rang] === octet);
}

/** Un exécutable déguisé, reconnu à ses premiers octets. */
export function refusExecutable(contenu: Uint8Array): string | null {
  const trouve = SIGNATURES_EXECUTABLES.find((signature) => commencePar(contenu, signature.octets));
  return trouve ? `Ce fichier est un ${trouve.nom} : il est refusé, quel que soit son nom.` : null;
}

// -----------------------------------------------------------------------------
//  Les archives ZIP (.docx, .xlsx, .odt…) : le répertoire central, sans décompresser
// -----------------------------------------------------------------------------

export type EntreeZip = { nom: string; tailleDecompressee: number };

/**
 * Les entrées d'une archive ZIP, lues dans son répertoire central. `null` si
 * l'archive est illisible — un vrai .docx l'est toujours.
 */
export function entreesZip(contenu: Uint8Array): EntreeZip[] | null {
  const vue = new DataView(contenu.buffer, contenu.byteOffset, contenu.byteLength);
  // La fin du répertoire central est dans les 65 557 derniers octets
  // (22 octets fixes + un commentaire de 65 535 au plus).
  const plancher = Math.max(0, contenu.byteLength - 65_557);
  let fin = -1;
  for (let position = contenu.byteLength - 22; position >= plancher; position -= 1) {
    if (vue.getUint32(position, true) === 0x06054b50) {
      fin = position;
      break;
    }
  }
  if (fin < 0) return null;

  const nombre = vue.getUint16(fin + 10, true);
  let position = vue.getUint32(fin + 16, true);
  const entrees: EntreeZip[] = [];
  const decodeur = new TextDecoder("utf-8");
  for (let rang = 0; rang < nombre; rang += 1) {
    if (position + 46 > contenu.byteLength || vue.getUint32(position, true) !== 0x02014b50) return null;
    const tailleDecompressee = vue.getUint32(position + 24, true);
    const longueurNom = vue.getUint16(position + 28, true);
    const longueurExtra = vue.getUint16(position + 30, true);
    const longueurCommentaire = vue.getUint16(position + 32, true);
    if (position + 46 + longueurNom > contenu.byteLength) return null;
    const nom = decodeur.decode(contenu.subarray(position + 46, position + 46 + longueurNom));
    entrees.push({ nom, tailleDecompressee });
    position += 46 + longueurNom + longueurExtra + longueurCommentaire;
  }
  return entrees;
}

const MACROS_OOXML = /(^|\/)vbaProject\.bin$|(^|\/)vbaData\.xml$/i;
const MACROS_ODF = /^(Basic|Scripts)\//;
/** Un objet OLE incorporé : c'est le chemin classique d'un exécutable caché dans un .docx. */
const OBJET_OLE = /(^|\/)embeddings\/oleObject\d*\.bin$/i;

/**
 * Le verdict d'une archive bureautique. `macrosPermises` : un fichier lu par
 * le SERVEUR seulement (un import), que personne n'ouvrira, peut en porter.
 */
export function refusArchive(contenu: Uint8Array, options: { macrosPermises?: boolean } = {}): string | null {
  const entrees = entreesZip(contenu);
  if (!entrees) return "Ce fichier est endommagé : son contenu ne se lit pas.";

  const total = entrees.reduce((somme, entree) => somme + entree.tailleDecompressee, 0);
  if (total > TAILLE_DECOMPRESSEE_MAX) {
    return "Ce fichier gonfle démesurément une fois ouvert (plus de 200 Mo) : il est refusé.";
  }
  if (entrees.some((entree) => EXTENSIONS_EXECUTABLES.test(entree.nom))) {
    return "Ce fichier contient un programme : il est refusé.";
  }
  if (!options.macrosPermises) {
    if (entrees.some((entree) => MACROS_OOXML.test(entree.nom) || MACROS_ODF.test(entree.nom))) {
      return "Ce document contient des macros : enregistrez-le sans macros (format .docx ou .pdf), puis déposez-le de nouveau.";
    }
    if (entrees.some((entree) => OBJET_OLE.test(entree.nom))) {
      return "Ce document contient un objet incorporé (OLE), un moyen courant d'y cacher un programme : enregistrez-le en PDF, puis déposez-le de nouveau.";
    }
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Le .doc (format binaire OLE2) : ses flux de macros portent un nom connu
// -----------------------------------------------------------------------------

/** Un nom écrit en UTF-16 petit-boutiste, comme dans le répertoire d'un fichier OLE2. */
function utf16(texte: string): Uint8Array {
  const octets = new Uint8Array(texte.length * 2);
  for (let rang = 0; rang < texte.length; rang += 1) octets[rang * 2] = texte.charCodeAt(rang);
  return octets;
}

function contientOctets(contenu: Uint8Array, motif: Uint8Array): boolean {
  outer: for (let position = 0; position <= contenu.byteLength - motif.byteLength; position += 1) {
    for (let rang = 0; rang < motif.byteLength; rang += 1) {
      if (contenu[position + rang] !== motif[rang]) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Le flux `_VBA_PROJECT` existe dans tout .doc qui porte des macros. On ne
 * cherche PAS « Macros » : le texte d'un .doc est lui aussi en UTF-16, et le
 * CV d'un développeur VBA serait refusé pour avoir écrit le mot.
 */
const FLUX_VBA = [utf16("_VBA_PROJECT")];

/** Le .doc reste accepté (décision du 03/12/2026) — sauf s'il porte des macros. */
export function refusDocBinaire(contenu: Uint8Array): string | null {
  return FLUX_VBA.some((motif) => contientOctets(contenu, motif))
    ? "Ce document Word contient des macros : enregistrez-le en .docx ou en PDF, puis déposez-le de nouveau."
    : null;
}

// -----------------------------------------------------------------------------
//  Le PDF : les mots-clés de ses actions
// -----------------------------------------------------------------------------

/**
 * Les noms PDF qu'un CV n'a aucune raison de porter. `/JS` et `/JavaScript`
 * exécutent du code, `/Launch` ouvre un programme, `/EmbeddedFile` joint un
 * fichier, `/RichMedia` incorpore un contenu actif. `/OpenAction` seul, très
 * courant (« ouvrir à la page 1 »), n'est PAS refusé.
 */
const NOMS_ACTIFS = ["JavaScript", "JS", "Launch", "EmbeddedFile", "EmbeddedFiles", "RichMedia"];

/**
 * Un nom PDF peut s'écrire en hexadécimal (`/J#61vaScript`) : on le remet en
 * clair avant de comparer, sinon le contrôle se contournerait d'un caractère.
 */
function nomsDuPdf(contenu: Uint8Array): Set<string> {
  // latin1 : un octet = un caractère, rien ne se perd ni ne se recompose.
  // Les FLUX sont des données (texte des pages, images), et les chaînes
  // littérales du texte : « Compétences HTML/JavaScript » dans un signet
  // n'est pas une action. On les retire avant de chercher les noms.
  const texte = sansChainesLitterales(
    new TextDecoder("latin1").decode(contenu).replace(/\bstream\r?\n[\s\S]*?\bendstream\b/g, " "),
  );
  const noms = new Set<string>();
  for (const correspondance of texte.matchAll(/\/([A-Za-z0-9#]+)/g)) {
    noms.add(correspondance[1].replace(/#([0-9a-fA-F]{2})/g, (_, hexa: string) => String.fromCharCode(parseInt(hexa, 16))));
  }
  return noms;
}

/** Retire les chaînes `( … )` d'un PDF : parenthèses imbriquées et échappées comprises. */
function sansChainesLitterales(texte: string): string {
  let resultat = "";
  let profondeur = 0;
  for (let rang = 0; rang < texte.length; rang += 1) {
    const caractere = texte[rang];
    if (profondeur > 0) {
      if (caractere === "\\") rang += 1;
      else if (caractere === "(") profondeur += 1;
      else if (caractere === ")") profondeur -= 1;
      continue;
    }
    if (caractere === "(") profondeur = 1;
    else resultat += caractere;
  }
  return resultat;
}

export function refusPdf(contenu: Uint8Array): string | null {
  const noms = nomsDuPdf(contenu);
  const trouve = NOMS_ACTIFS.find((nom) => noms.has(nom));
  if (!trouve) return null;
  return trouve === "EmbeddedFile" || trouve === "EmbeddedFiles"
    ? "Ce PDF contient un fichier joint : il est refusé. Imprimez-le en PDF de nouveau (« Enregistrer au format PDF »), puis déposez-le."
    : "Ce PDF contient du code actif (script ou lancement d'un programme) : il est refusé. Imprimez-le en PDF de nouveau (« Enregistrer au format PDF »), puis déposez-le.";
}

// -----------------------------------------------------------------------------
//  Le point d'entrée, par extension
// -----------------------------------------------------------------------------

/**
 * Le verdict d'un fichier dont l'extension et la signature ont DÉJÀ été
 * contrôlées. `null` = accepté.
 */
export function refusDeContenu(
  extension: string,
  contenu: Uint8Array,
  options: { macrosPermises?: boolean } = {},
): string | null {
  const executable = refusExecutable(contenu);
  if (executable) return executable;
  switch (extension.toLowerCase()) {
    case ".docx":
    case ".odt":
    case ".xlsx":
    case ".xlsm":
      return refusArchive(contenu, options);
    case ".doc":
      return options.macrosPermises ? null : refusDocBinaire(contenu);
    case ".pdf":
      return refusPdf(contenu);
    default:
      return null;
  }
}
