/**
 * =============================================================================
 *  Préparation des visuels de marque
 * =============================================================================
 *  Découpe le logo officiel et en produit les fichiers dont l'application a
 *  besoin. Le fichier d'origine — l'empreinte, « VECTIO » et la baseline sur
 *  fond blanc — vit dans `ressources-marque/`.
 *
 *  Ce que le script fabrique, dans `public/marque/` :
 *    · empreinte-mistral.png   l'empreinte bleue, fond transparent
 *    · empreinte-consulting.png  la même, virée au vert de la charte
 *    · mot-vectio.png          le mot « VECTIO » en blanc, fond transparent
 *
 *  POURQUOI UN SCRIPT PLUTÔT QU'UN DÉCOUPAGE À LA MAIN
 *  Le jour où le graphiste livre une nouvelle version du logo, il suffit de
 *  remplacer le fichier source et de relancer `npm run marque` : les trois
 *  fichiers se régénèrent à l'identique, sans retouche manuelle à refaire.
 *
 *  Lancement :  npm run marque
 * =============================================================================
 */

import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const SOURCE = "ressources-marque/vectio-logo-source.png";
const DOSSIER = "public/marque";

/**
 * Cible du thème CONSULTING : le vert de `--color-marque` (#14B85A), soit
 * teinte 145°, saturation 0,80 et clarté 0,40 en TSL.
 *
 * Le bleu d'origine est plus saturé ET plus clair que ce vert. Une simple
 * rotation de teinte donnerait donc un vert fluo. On corrige les deux autres
 * composantes par un facteur, ce qui préserve le dégradé interne du logo tout
 * en calant la teinte moyenne sur celle de la charte.
 */
const TEINTE_VERTE = 145;
const FACTEUR_SATURATION = 0.84;
const FACTEUR_CLARTE = 0.76;

/** Un pixel est considéré comme « fond » au-delà de ce niveau de clarté. */
const SEUIL_FOND = 250;

// -----------------------------------------------------------------------------
//  Conversions colorimétriques
// -----------------------------------------------------------------------------

function versTsl(r: number, v: number, b: number): [number, number, number] {
  const rn = r / 255, vn = v / 255, bn = b / 255;
  const max = Math.max(rn, vn, bn), min = Math.min(rn, vn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let t: number;
  if (max === rn) t = ((vn - bn) / d + (vn < bn ? 6 : 0)) / 6;
  else if (max === vn) t = ((bn - rn) / d + 2) / 6;
  else t = ((rn - vn) / d + 4) / 6;
  return [t * 360, s, l];
}

function versRvb(t: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const g = Math.round(l * 255);
    return [g, g, g];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const canal = (decalage: number) => {
    let x = (t / 360 + decalage) % 1;
    if (x < 0) x += 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [
    Math.round(canal(1 / 3) * 255),
    Math.round(canal(0) * 255),
    Math.round(canal(-1 / 3) * 255),
  ];
}

// -----------------------------------------------------------------------------
//  Analyse de l'image
// -----------------------------------------------------------------------------

const source = PNG.sync.read(readFileSync(SOURCE));
const { width: L, height: H } = source;

/** Vrai si la ligne ne contient que du fond blanc. */
function ligneVide(y: number): boolean {
  for (let x = 0; x < L; x++) {
    const i = (y * L + x) * 4;
    if (source.data[i] < SEUIL_FOND || source.data[i + 1] < SEUIL_FOND || source.data[i + 2] < SEUIL_FOND) {
      return false;
    }
  }
  return true;
}

/**
 * Découpe l'image en bandes horizontales séparées par du blanc.
 * Le logo en compte trois : l'empreinte, le mot « VECTIO », la baseline.
 */
function bandes(): { haut: number; bas: number }[] {
  const resultat: { haut: number; bas: number }[] = [];
  let debut: number | null = null;
  for (let y = 0; y < H; y++) {
    const vide = ligneVide(y);
    if (!vide && debut === null) debut = y;
    if (vide && debut !== null) {
      resultat.push({ haut: debut, bas: y - 1 });
      debut = null;
    }
  }
  if (debut !== null) resultat.push({ haut: debut, bas: H - 1 });
  return resultat;
}

/** Bornes gauche/droite du contenu dans une bande. */
function bornesHorizontales(haut: number, bas: number): { gauche: number; droite: number } {
  let gauche = L, droite = 0;
  for (let y = haut; y <= bas; y++) {
    for (let x = 0; x < L; x++) {
      const i = (y * L + x) * 4;
      if (source.data[i] < SEUIL_FOND || source.data[i + 1] < SEUIL_FOND || source.data[i + 2] < SEUIL_FOND) {
        if (x < gauche) gauche = x;
        if (x > droite) droite = x;
      }
    }
  }
  return { gauche, droite };
}

// -----------------------------------------------------------------------------
//  Extraction
// -----------------------------------------------------------------------------

type Traitement =
  | { mode: "teinte"; teinte: number }
  | { mode: "original" }
  | { mode: "blanc" };

/**
 * Découpe une zone et la rend sur fond transparent.
 *
 * Le principe : le logo est dessiné sur du blanc, donc plus un pixel est
 * sombre, plus il est « couvert » par le tracé. On en déduit l'opacité, puis on
 * retrouve la couleur d'origine en annulant le mélange avec le blanc
 * (démultiplication). Sans cette étape, les bords anticrénelés garderaient un
 * halo blanc, très visible sur le fond sombre de l'application.
 */
function extraire(
  zone: { haut: number; bas: number; gauche: number; droite: number },
  traitement: Traitement,
  marge = 6,
): PNG {
  const gauche = Math.max(0, zone.gauche - marge);
  const droite = Math.min(L - 1, zone.droite + marge);
  const haut = Math.max(0, zone.haut - marge);
  const bas = Math.min(H - 1, zone.bas + marge);

  const sortie = new PNG({ width: droite - gauche + 1, height: bas - haut + 1 });

  for (let y = haut; y <= bas; y++) {
    for (let x = gauche; x <= droite; x++) {
      const src = (y * L + x) * 4;
      const dst = ((y - haut) * sortie.width + (x - gauche)) * 4;

      const r = source.data[src], v = source.data[src + 1], b = source.data[src + 2];

      // Opacité : c'est le canal le plus SOMBRE qui mesure l'écart au blanc.
      // Prendre le plus clair serait une erreur — le bleu du logo a son canal
      // bleu à 255, et l'empreinte entière deviendrait transparente.
      //
      // Le rapport est ensuite dilaté : au-delà d'une couverture d'environ la
      // moitié, le pixel est considéré comme plein. Sans cela, les zones claires
      // du dégradé d'origine seraient prises pour de l'anticrénelage et
      // deviendraient translucides — le logo se dissoudrait dans le fond sombre.
      const ecartAuBlanc = (255 - Math.min(r, v, b)) / 255;
      const alpha = Math.round(Math.min(1, ecartAuBlanc / 0.5) * 255);

      if (alpha <= 0) {
        sortie.data[dst] = sortie.data[dst + 1] = sortie.data[dst + 2] = sortie.data[dst + 3] = 0;
        continue;
      }

      // Là où l'opacité vaut 1, la couleur composée EST la couleur du tracé :
      // aucune démultiplication n'est nécessaire, et elle ne ferait que
      // sursaturer les pixels pleins.
      let [rr, vv, bb] = [r, v, b];

      if (traitement.mode === "teinte") {
        // On ne change QUE la teinte : saturation et clarté conservées, donc le
        // dégradé du logo d'origine survit à la conversion.
        const [, s, l] = versTsl(rr, vv, bb);
        [rr, vv, bb] = versRvb(
          traitement.teinte,
          Math.min(1, s * FACTEUR_SATURATION),
          Math.min(1, l * FACTEUR_CLARTE),
        );
      } else if (traitement.mode === "blanc") {
        [rr, vv, bb] = [255, 255, 255];
      }

      sortie.data[dst] = rr;
      sortie.data[dst + 1] = vv;
      sortie.data[dst + 2] = bb;
      sortie.data[dst + 3] = alpha;
    }
  }

  return sortie;
}

function ecrire(png: PNG, nom: string) {
  writeFileSync(`${DOSSIER}/${nom}`, PNG.sync.write(png));
  console.log(`  ${nom.padEnd(28)} ${png.width}×${png.height}`);
}

// -----------------------------------------------------------------------------

const zones = bandes();
console.log(`Source : ${L}×${H} — ${zones.length} bandes détectées`);
for (const [i, z] of zones.entries()) {
  console.log(`  bande ${i + 1} : lignes ${z.haut} à ${z.bas} (${z.bas - z.haut + 1} px)`);
}

if (zones.length < 2) {
  throw new Error(
    "Moins de deux bandes trouvées : le fichier source n'a pas la structure attendue " +
      "(empreinte, puis mot-symbole, puis baseline).",
  );
}

// La bande la plus haute est l'empreinte ; la suivante, le mot « VECTIO ».
const empreinte = { ...zones[0], ...bornesHorizontales(zones[0].haut, zones[0].bas) };
const mot = { ...zones[1], ...bornesHorizontales(zones[1].haut, zones[1].bas) };

console.log("\nFichiers produits :");
ecrire(extraire(empreinte, { mode: "original" }), "empreinte-mistral.png");
ecrire(extraire(empreinte, { mode: "teinte", teinte: TEINTE_VERTE }), "empreinte-consulting.png");
// Le mot-symbole est gris anthracite à l'origine : illisible sur fond sombre.
// On le rend en blanc, l'opacité conservant le crénelage des lettres.
ecrire(extraire(mot, { mode: "blanc" }), "mot-vectio.png");
console.log();
