/**
 * Contrôle du contenu d'un fichier déposé (audit I4) : chaque refus, dans les
 * deux sens — le fichier piégé est refusé, le fichier ordinaire passe.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { entreesZip, refusDeContenu } from "@/lib/contenu-fichier";
import { verifierFichier } from "@/lib/import/lecteur-fichier";
import { verifierFichierDocument } from "@/lib/services/documents";
import { docxAvecTexte, pdfAvecTexte } from "./cv/fabriquer-cv";

const texte = (contenu: string) => new TextEncoder().encode(contenu);

async function zip(entrees: Record<string, string>): Promise<Uint8Array> {
  const archive = new JSZip();
  for (const [nom, contenu] of Object.entries(entrees)) archive.file(nom, contenu);
  return archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

describe("les archives bureautiques", () => {
  it("lit le répertoire central sans décompresser", async () => {
    const contenu = await zip({ "word/document.xml": "<w/>", "docProps/app.xml": "x" });
    expect(entreesZip(contenu)?.map((e) => e.nom).filter((n) => !n.endsWith("/")).sort()).toEqual(["docProps/app.xml", "word/document.xml"]);
    expect(entreesZip(texte("pas une archive"))).toBeNull();
  });

  it("un vrai .docx passe", async () => {
    expect(refusDeContenu(".docx", await docxAvecTexte(["Kevin WEBER", "Développeur"]))).toBeNull();
  });

  it("un .docx avec macros est refusé ; un import .xlsm avec macros passe", async () => {
    const piege = await zip({ "word/document.xml": "<w/>", "word/vbaProject.bin": "VBA" });
    expect(refusDeContenu(".docx", piege)).toMatch(/macros/);
    const panel = await zip({ "xl/workbook.xml": "<w/>", "xl/vbaProject.bin": "VBA" });
    expect(refusDeContenu(".xlsm", panel, { macrosPermises: true })).toBeNull();
  });

  it("un .odt avec macros Basic est refusé", async () => {
    expect(refusDeContenu(".odt", await zip({ "content.xml": "<o/>", "Basic/Standard/Module1.xml": "x" }))).toMatch(/macros/);
  });

  it("un objet OLE incorporé et un programme rangé dans l'archive sont refusés", async () => {
    expect(refusDeContenu(".docx", await zip({ "word/document.xml": "<w/>", "word/embeddings/oleObject1.bin": "x" }))).toMatch(/OLE/);
    expect(refusDeContenu(".xlsx", await zip({ "xl/workbook.xml": "<w/>", "xl/media/facture.exe": "x" }), { macrosPermises: true })).toMatch(/programme/);
  });

  it("une archive qui gonfle au-delà de 200 Mo est refusée", async () => {
    const archive = new JSZip();
    archive.file("word/document.xml", new Uint8Array(201 * 1024 * 1024));
    const bombe = await archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    expect(refusDeContenu(".docx", bombe)).toMatch(/200 Mo/);
  }, 60_000);
});

describe("le .doc", () => {
  it("passe sans macros, est refusé avec un flux _VBA_PROJECT", () => {
    const entete = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    const utf16 = (s: string) => [...s].flatMap((c) => [c.charCodeAt(0), 0]);
    expect(refusDeContenu(".doc", new Uint8Array([...entete, ...utf16("WordDocument"), ...utf16("Macros VBA")]))).toBeNull();
    expect(refusDeContenu(".doc", new Uint8Array([...entete, ...utf16("_VBA_PROJECT")]))).toMatch(/macros/);
  });
});

describe("le PDF", () => {
  it("un CV ordinaire passe, y compris un vrai PDF exporté par un navigateur", () => {
    expect(refusDeContenu(".pdf", pdfAvecTexte(["Kevin WEBER", "HTML/JavaScript, Node/JS"]))).toBeNull();
    const reel = new Uint8Array(readFileSync(path.join(__dirname, "cv/fichiers/cv-exporte-par-un-navigateur.pdf")));
    expect(refusDeContenu(".pdf", reel)).toBeNull();
  });

  it("refuse le JavaScript, même écrit en hexadécimal, et la commande de lancement", () => {
    expect(refusDeContenu(".pdf", texte("%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj"))).toMatch(/code actif/);
    expect(refusDeContenu(".pdf", texte("%PDF-1.7\n1 0 obj << /S /J#61vaScript >> endobj"))).toMatch(/code actif/);
    expect(refusDeContenu(".pdf", texte("%PDF-1.7\n1 0 obj << /S /Launch /F (calc.exe) >> endobj"))).toMatch(/code actif/);
  });

  it("refuse un fichier joint", () => {
    expect(refusDeContenu(".pdf", texte("%PDF-1.7\n1 0 obj << /Type /EmbeddedFile >> endobj"))).toMatch(/fichier joint/);
  });

  it("ne confond pas un mot du texte ni un flux avec une action", () => {
    const pdf = "%PDF-1.7\n1 0 obj << /Title (Comp\\(é\\)tences /JavaScript) >> endobj\n2 0 obj << /Length 9 >> stream\n/JS (x)\nendstream endobj";
    expect(refusDeContenu(".pdf", texte(pdf))).toBeNull();
  });
});

describe("les exécutables déguisés", () => {
  it("un programme Windows renommé en .csv est refusé à l'import", () => {
    const programme = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
    const verdict = verifierFichier("contacts.csv", programme.byteLength, programme);
    expect(verdict.valide).toBe(false);
  });

  it("un faux .xlsx est refusé à l'import, un vrai passe", async () => {
    expect(verifierFichier("panel.xlsx", 10, texte("pas un zip")).valide).toBe(false);
    const vrai = await zip({ "xl/workbook.xml": "<w/>" });
    expect(verifierFichier("panel.xlsx", vrai.byteLength, vrai).valide).toBe(true);
  });

  it("le dépôt d'un document passe par le même contrôle", async () => {
    const piege = await zip({ "word/document.xml": "<w/>", "word/vbaProject.bin": "VBA" });
    const verdict = verifierFichierDocument({ nom: "cv.docx", tailleOctets: piege.byteLength, contenu: piege });
    expect(verdict.succes).toBe(false);
    if (!verdict.succes) expect(verdict.message).toMatch(/macros/);
  });
});
