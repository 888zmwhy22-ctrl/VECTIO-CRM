/**
 * Export des données d'une personne (audit I7) : ce que l'archive contient,
 * ce qu'elle tait et pourquoi, qui peut la produire, et la trace qu'elle
 * laisse AVANT de partir.
 */

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { construireArchive, echapperHtml, nomArchive, pageLisible } from "@/lib/export-personne";
import { deposerDocument } from "@/lib/services/documents";
import { exporterDonneesPersonne } from "@/lib/services/export-personne";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  contexteDuCode,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const PDF = new TextEncoder().encode("%PDF-1.7\nun CV de test");

/** Le contexte d'un administrateur RGPD, avec ou sans la vue des salaires. */
function adminRgpd(utilisateurId: string, voitLesSalaires: boolean) {
  const base = contexteDuCode("COSMIC_FOUNDER").habilitation;
  const permissions = new Set(base.permissions);
  if (!voitLesSalaires) permissions.delete("FINANCE_VOIR_COUTS");
  return contexteDe(utilisateurId, { habilitation: { ...base, permissions } });
}

describe("export d'un candidat ou d'un consultant", () => {
  it("rassemble la fiche, les échanges, les documents et le journal, et laisse une trace EXPORT", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const candidat = await creerCandidatEnBase({ prenom: "Lina", nom: "Ferrand", email: "lina@exemple.test" });
    await db.candidat.update({ where: { id: candidat.id }, data: { salaireAnnuelCentimes: 4_800_000, consultantDepuisLe: new Date() } });
    await db.activite.create({ data: { type: "APPEL", sujet: "Premier appel", dateActivite: new Date(), candidatId: candidat.id, auteurId: admin.id } });
    await db.experienceCandidat.create({
      data: { candidatId: candidat.id, entreprise: "Atlas", interlocuteurNom: "Paul Tiers", interlocuteurFonction: "DSI" },
    });
    attendreReussite(
      await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.pdf", tailleOctets: PDF.byteLength, contenu: PDF }, contexteDe(admin.id)),
    );

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, adminRgpd(admin.id, true)));

    const titres = donnees.sections.map((s) => s.cle);
    expect(titres).toEqual(expect.arrayContaining(["fiche", "echanges", "documents", "journal", "parcours", "missions"]));
    const fiche = donnees.sections.find((s) => s.cle === "fiche")!.lignes[0];
    expect(fiche.Email).toBe("lina@exemple.test");
    expect(fiche["Rémunération (brut annuel)"]).toBe("48\u202f000 €");
    expect(donnees.sections.find((s) => s.cle === "echanges")!.lignes[0].Sujet).toBe("Premier appel");
    expect(donnees.fichiers).toHaveLength(1);
    expect(donnees.nonInclus).toEqual([]);

    // L'interlocuteur cité est un TIERS : ni son nom ni sa fonction ne sortent.
    expect(JSON.stringify(donnees.sections)).not.toContain("Paul Tiers");

    const traces = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id, action: "EXPORT" } });
    expect(traces).toHaveLength(1);
    expect(traces[0].auteurId).toBe(admin.id);

    // L'archive : la page lisible, le JSON et le fichier, à l'identique.
    const zip = await JSZip.loadAsync(await construireArchive(donnees));
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(["lisez-moi.html", "donnees.json"]));
    const piece = Object.keys(zip.files).find((nom) => nom.startsWith("documents/") && !zip.files[nom].dir)!;
    expect(Buffer.from(await zip.file(piece)!.async("uint8array")).equals(Buffer.from(PDF))).toBe(true);
    const json = JSON.parse(await zip.file("donnees.json")!.async("string"));
    expect(json.personne).toBe("Lina Ferrand");
    expect(nomArchive(donnees)).toMatch(/^donnees-lina-ferrand-\d{4}-\d{2}-\d{2}\.zip$/);
  });

  it("sans la vue des salaires, la rémunération manque — et l'archive le dit (règle 19)", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const candidat = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: candidat.id }, data: { salaireAnnuelCentimes: 5_000_000, consultantDepuisLe: new Date() } });
    await db.journalModification.create({
      data: {
        evenementId: "evt-salaire-export",
        objet: "CANDIDAT",
        objetId: candidat.id,
        action: "MODIFICATION",
        champ: "salaireAnnuelCentimes",
        ancienneValeur: "4500000",
        nouvelleValeur: "5000000",
        origine: "INTERFACE",
      },
    });

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, adminRgpd(admin.id, false)));

    expect(donnees.sections.find((s) => s.cle === "fiche")!.lignes[0]["Rémunération (brut annuel)"]).toBeNull();
    expect(JSON.stringify(donnees.sections)).not.toContain("50\u202f000");
    const ligneJournal = donnees.sections.find((s) => s.cle === "journal")!.lignes.find((l) => l["Nouvelle valeur"] === "réservé");
    expect(ligneJournal).toBeDefined();
    expect(donnees.nonInclus.join(" ")).toContain("rémunération");
  });
});

describe("qui peut exporter", () => {
  it("refuse sans la permission, et n'écrit aucune trace", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: manager.id });
    const echec = attendreEchec(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, contexteDUn(manager)));
    expect(echec.code).toBe("DROIT");
    expect(await db.journalModification.count({ where: { objetId: candidat.id, action: "EXPORT" } })).toBe(0);
  });

  it("refuse en « voir comme » : l'export écrit une trace", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const candidat = await creerCandidatEnBase();
    const contexte = { ...adminRgpd(admin.id, true), observateur: { utilisateurId: admin.id, nom: "Observateur", consultationId: "c1" } };
    attendreEchec(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, contexte as never));
  });

  it("un contact hors du périmètre est introuvable", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ proprietaireId: porteur.id });
    const base = contexteDuCode("MANAGER").habilitation;
    const contexte = contexteDUn(autre, { habilitation: { ...base, permissions: new Set([...base.permissions, "EXPORTER_DONNEES_PERSONNE"]) } });
    expect(attendreEchec(await exporterDonneesPersonne({ genre: "CONTACT", id: contact.id }, contexte)).code).toBe("INTROUVABLE");
  });
});

describe("export d'un contact et d'un collaborateur", () => {
  it("un contact : sa fiche, son entreprise, ses échanges", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte("Nova Retail");
    const contact = await creerContact({ compteId: compte.id, prenom: "Inès" });
    await db.activite.create({ data: { type: "EMAIL", sujet: "Relance", dateActivite: new Date(), contactId: contact.id } });

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CONTACT", id: contact.id }, adminRgpd(admin.id, true)));
    expect(donnees.sections.find((s) => s.cle === "fiche")!.lignes[0].Entreprise).toBe("Nova Retail");
    expect(donnees.sections.find((s) => s.cle === "echanges")!.lignes).toHaveLength(1);
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: contact.id, action: "EXPORT" } })).toBe(1);
  });

  it("un collaborateur : sa fiche, et l'annonce de ce qui n'y est pas", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const collaborateur = await creerUtilisateur("MANAGER", { prenom: "Noé" });
    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "UTILISATEUR", id: collaborateur.id }, adminRgpd(admin.id, true)));
    expect(donnees.sections.find((s) => s.cle === "fiche")!.lignes[0].Prénom).toBe("Noé");
    expect(donnees.nonInclus).toHaveLength(1);
    expect(await db.journalModification.count({ where: { objet: "UTILISATEUR", objetId: collaborateur.id, action: "EXPORT" } })).toBe(1);
  });
});

describe("la page lisible", () => {
  it("échappe ce qui ressemblerait à du HTML", () => {
    expect(echapperHtml(`<script>"x"</script>`)).toBe("&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
    const page = pageLisible({
      genre: "CONTACT",
      personne: "<b>Eve</b>",
      produitLe: new Date("2026-12-03T10:00:00"),
      produitPar: "Admin",
      sections: [{ cle: "fiche", titre: "Fiche", lignes: [{ Notes: "<img src=x onerror=alert(1)>" }] }],
      fichiers: [],
      nonInclus: [],
    });
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>Eve");
  });
});
