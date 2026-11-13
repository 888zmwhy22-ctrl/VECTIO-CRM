/**
 * Des CV FICTIFS, fabriqués à la volée (lot 10e). Aucun vrai CV n'entre dans
 * le dépôt : les personnes, adresses et numéros ci-dessous n'existent pas
 * (domaine `exemple.test`, numéros en 06 98…).
 *
 * Un PDF est écrit à la main, objet par objet, avec sa table de renvois :
 * c'est court, et cela évite une dépendance de plus pour les seuls tests.
 */

import JSZip from "jszip";

/** Échappe une ligne pour une chaîne PDF ; les accents passent en WinAnsi (octal). */
function chainePdf(texte: string): string {
  let sortie = "";
  for (const caractere of texte) {
    const code = caractere.charCodeAt(0);
    if (caractere === "(" || caractere === ")" || caractere === "\\") sortie += `\\${caractere}`;
    else if (code < 128) sortie += caractere;
    else if (code < 256) sortie += `\\${code.toString(8).padStart(3, "0")}`;
    else sortie += "?";
  }
  return sortie;
}

function assembler(objets: string[], remplissage = 0): Uint8Array {
  const morceaux: string[] = ["%PDF-1.4\n"];
  const positions: number[] = [];
  let longueur = morceaux[0].length;

  const corps = [...objets];
  // Un objet de remplissage, jamais référencé : il fait grossir le fichier
  // (le contrôle des 4 Mo) sans rien changer à ce qui s'affiche.
  if (remplissage > 0) corps.push(`<< /Length ${remplissage} >>\nstream\n${"x".repeat(remplissage)}\nendstream`);

  corps.forEach((objet, index) => {
    positions.push(longueur);
    const bloc = `${index + 1} 0 obj\n${objet}\nendobj\n`;
    morceaux.push(bloc);
    longueur += Buffer.byteLength(bloc, "latin1");
  });

  const debutTable = longueur;
  const table = [
    `xref\n0 ${corps.length + 1}\n`,
    "0000000000 65535 f \n",
    ...positions.map((position) => `${String(position).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${corps.length + 1} /Root 1 0 R >>\nstartxref\n${debutTable}\n%%EOF\n`,
  ].join("");
  morceaux.push(table);
  return new Uint8Array(Buffer.from(morceaux.join(""), "latin1"));
}

/** Un PDF d'une page, dont chaque ligne est un vrai texte (extractible). */
export function pdfAvecTexte(lignes: string[], options: { remplissage?: number } = {}): Uint8Array {
  const contenu = [
    "BT",
    "/F1 11 Tf",
    "14 TL",
    "50 780 Td",
    ...lignes.map((ligne) => `(${chainePdf(ligne)}) Tj T*`),
    "ET",
  ].join("\n");
  return assembler(
    [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
      `<< /Length ${Buffer.byteLength(contenu, "latin1")} >>\nstream\n${contenu}\nendstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ],
    options.remplissage,
  );
}

/** Un PDF « scanné » : une page qui ne porte que des dessins, aucun texte. */
export function pdfSansTexte(): Uint8Array {
  const contenu = "0.5 g\n50 50 495 742 re f";
  return assembler([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>",
    `<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`,
  ]);
}

/** Un .docx minimal : un paragraphe par ligne. */
export async function docxAvecTexte(lignes: string[]): Promise<Uint8Array> {
  const echapper = (texte: string) => texte.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lignes
      .map((ligne) => `<w:p><w:r><w:t xml:space="preserve">${echapper(ligne)}</w:t></w:r></w:p>`)
      .join("")}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

/** Le CV fictif de référence : Kevin Weber, ingénieur DevOps à Nantes. */
export const CV_KEVIN_WEBER = [
  "Kevin WEBER",
  "Ingénieur DevOps",
  "44000 Nantes",
  "kevin.weber@exemple.test - 06 98 76 54 32",
  "linkedin.com/in/kevin-weber-exemple",
  "6 ans d'expérience",
  "Compétences : Kubernetes, Terraform, AWS, GitLab CI, Python",
  "Expérience",
  "2020 - 2026 : Ingénieur DevOps chez Exemple SA (k8s, Docker, Ansible)",
];
