/**
 * Lot 11b — les contrats : un modèle de la bibliothèque proposé à SON étape,
 * un brouillon généré qui ne vaut rien tant que sa version signée n'est pas
 * déposée, la vigilance d'un sous-traitant qui bloque le D+, un contrat
 * client lu comme son compte, un document de collaborateur lu comme son
 * dossier RH.
 */

import PizZip from "pizzip";
const MOTIF_CDD = "ACCROISSEMENT";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { texteDuDocx } from "@/lib/documents/docx";
import { stockageDocuments } from "@/lib/documents/stockage";
import { creerModeleBibliotheque } from "@/lib/services/bibliotheque";
import { enregistrerCoordonneesSociete } from "@/lib/services/societes";
import {
  deposerContratClient,
  deposerPieceVigilance,
  deposerVersionSignee,
  genererContrat,
  lireActionsDocumentsRequises,
  lireContrats,
  lireContratsClient,
  lireVigilance,
  renseignerDonneesContrat,
} from "@/lib/services/contrats";
import { lireDemarrage } from "@/lib/services/demarrage";
import { lireDocument } from "@/lib/services/documents";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  rattacherA,
  societesDe,
} from "../outils";
import { PARENTS_DU_DOCUMENT, voitLeDocument } from "@/lib/services/visibilite-documents";
import { perimetreDe } from "@/lib/services/perimetre";

let compteur = 0;
const unique = () => `${Date.now().toString().slice(-7)}${(compteur += 1)}`;

/** Un .docx minimal dont le corps porte ces champs. */
function docx(champs: string[]): Uint8Array {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const paragraphes = champs.map((champ) => `<w:p><w:r><w:t xml:space="preserve">${champ} : {${champ}}</w:t></w:r></w:p>`).join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphes}</w:body></w:document>`,
  );
  return zip.generate({ type: "uint8array" });
}

const fichier = (contenu: Uint8Array, nom = "modele.docx") => ({ nom, tailleOctets: contenu.byteLength, contenu });
const PDF = new TextEncoder().encode("%PDF-1.7\npièce de test");
const pdf = (nom = "piece.pdf") => ({ nom, tailleOctets: PDF.byteLength, contenu: PDF });

/** Une société jetable : ses modèles ne se proposent à aucun autre test. */
async function societeJetable() {
  const code = `c${unique()}`;
  await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
  return code;
}

async function fondateur() {
  return contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
}

describe("générer un contrat à son étape, puis le signer", () => {
  it("le modèle se propose selon les conditions ; le brouillon nomme ce qui manque ; seule la version signée est SIGNÉE", async () => {
    const societe = await societeJetable();
    const cosmic = await fondateur();
    const recruteur = await creerUtilisateur("MANAGER");
    await rattacherA(recruteur.id, societe);
    const contexte = contexteDUn(recruteur, { societes: societesDe(societe) });

    attendreReussite(
      await creerModeleBibliotheque(
        {
          entite: societe,
          code: `FOR-GRH-${unique()}`,
          intitule: "Contrat CDD cadre",
          processusCode: "GRH",
          natureCode: "FOR",
          etape: "RH_PLUS",
          conditionContrat: "CDD",
          conditionCadre: "CADRE",
        },
        fichier(docx(["prenom", "nom", "type_contrat", "statut_cadre", "date_naissance", "salaire_annuel"])),
        cosmic,
      ),
    );
    // Un champ que l'étape ne sait pas remplir : le dépôt refuse.
    expect(
      attendreEchec(
        await creerModeleBibliotheque(
          { entite: societe, code: `FOR-GRH-${unique()}`, intitule: "Faux", processusCode: "GRH", natureCode: "FOR", etape: "RH_PLUS" },
          fichier(docx(["prenom", "client"])),
          cosmic,
        ),
      ).message,
    ).toContain("client");

    const candidat = await creerCandidatEnBase({ proprietaireId: recruteur.id, typeContrat: "SALARIE", prenom: "Inès" });

    // Ni CDI ni cadre renseignés : aucun modèle, et la fiche dit quoi renseigner.
    const avant = attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, contexte));
    const rhPlusAvant = avant.propositions.find((p) => p.etape === "RH_PLUS")!;
    expect(rhPlusAvant.modeles).toEqual([]);
    expect(rhPlusAvant.aRenseigner).toEqual(expect.arrayContaining(["cadre ou non cadre", "CDI ou CDD"]));

    // Un CDD sans fin ni motif est refusé ; un CDI cadre passe.
    expect(attendreEchec(await renseignerDonneesContrat(candidat.id, { contratTravail: "CDD" }, contexte)).code).toBe("VALIDATION");
    attendreReussite(await renseignerDonneesContrat(candidat.id, { contratTravail: "CDI", statutCadre: "CADRE" }, contexte));

    // 09/12/2026 : un CDI se fait dans Payfit — le CRM le dit et ne génère rien.
    const enCdi = attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, contexte)).propositions.find((p) => p.etape === "RH_PLUS")!;
    expect(enCdi.modeles).toEqual([]);
    expect(enCdi.message).toContain("Payfit");
    expect(attendreEchec(await genererContrat({ source: "CANDIDAT", id: candidat.id, etape: "RH_PLUS" }, contexte)).message).toContain("Payfit");

    const apres = attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, contexte));
    // La Propal, elle, reste proposée pour un CDI (ci-dessous).
    // Aucune promesse d'embauche déposée : la fiche le dit avec ses faits, et
    // où la déposer n'est dit qu'au COSMIC FOUNDER (conseil C8, règle 49).
    const propal = apres.propositions.find((p) => p.etape === "PROPAL")!;
    expect(propal.message).toContain("Aucun modèle de promesse d'embauche CDI cadre déposé");
    expect(propal.conseil).toBeNull();
    const vuParCosmic = attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, cosmic)).propositions.find((p) => p.etape === "PROPAL")!;
    expect(vuParCosmic.conseil).toBe("Déposez-le dans la Bibliothèque avec l'étape Propal et les conditions Salarié / CDI / Cadre.");

    // Un CDD, lui, se génère dans le CRM.
    attendreReussite(await renseignerDonneesContrat(candidat.id, { contratTravail: "CDD", cddFinLe: "2027-06-30", cddMotif: MOTIF_CDD }, contexte));
    expect(attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, contexte)).propositions.find((p) => p.etape === "RH_PLUS")!.modeles).toHaveLength(1);
    const genere = attendreReussite(await genererContrat({ source: "CANDIDAT", id: candidat.id, etape: "RH_PLUS" }, contexte));
    expect(genere.document).toMatchObject({ type: "CONTRAT", statut: "BROUILLON", candidatId: candidat.id });
    expect(genere.document.modeleVersionId).not.toBeNull();
    // D3 : la naissance n'est jamais remplie ; le reste l'est.
    expect(genere.aCompleter.join(" ")).toContain("naissance");
    const texte = texteDuDocx(new Uint8Array(await stockageDocuments().lire(genere.document.cleStockage)));
    expect(texte).toContain("Inès");
    expect(texte).toContain("[à compléter]");

    const signee = attendreReussite(await deposerVersionSignee(genere.document.id, pdf("contrat-signe.pdf"), contexte));
    expect(signee).toMatchObject({ type: "CONTRAT", statut: "SIGNE", brouillonId: genere.document.id, modeleVersionId: null, candidatId: candidat.id });

    const documents = attendreReussite(await lireContrats({ source: "CANDIDAT", id: candidat.id }, contexte)).documents;
    expect(documents.find((d) => d.id === genere.document.id)!.signeeId).toBe(signee.id);
  });
});

describe("les coordonnées légales de la société", () => {
  it("s'impriment dans le contrat ; une absente reste « [à compléter] » ; un SIREN faux est refusé", async () => {
    const societe = await societeJetable();
    const cosmic = await fondateur();

    expect(attendreEchec(await enregistrerCoordonneesSociete(societe, { siren: "123 456 789" }, cosmic)).message).toContain("SIREN");
    attendreReussite(
      await enregistrerCoordonneesSociete(
        societe,
        { raisonSociale: "VECTIO ESSAI SAS", formeJuridique: "SAS au capital de 1 000 €", siren: "732 829 320", adresseSiege: "1 rue de l'Essai, 69002 Lyon" },
        cosmic,
      ),
    );
    const journal = await db.journalModification.findFirst({ where: { objet: "SOCIETE", objetId: societe, action: "MODIFICATION" } });
    expect(journal).not.toBeNull();

    attendreReussite(
      await creerModeleBibliotheque(
        { entite: societe, code: `FOR-GRH-${unique()}`, intitule: "Contrat", processusCode: "GRH", natureCode: "FOR", etape: "RH_PLUS" },
        fichier(docx(["societe_nom", "societe_siren", "societe_adresse", "societe_representant"])),
        cosmic,
      ),
    );
    const recruteur = await creerUtilisateur("MANAGER");
    await rattacherA(recruteur.id, societe);
    const contexte = contexteDUn(recruteur, { societes: societesDe(societe) });
    const candidat = await creerCandidatEnBase({ proprietaireId: recruteur.id, typeContrat: "SALARIE" });
    attendreReussite(await renseignerDonneesContrat(candidat.id, { contratTravail: "CDD", cddFinLe: "2027-06-30", cddMotif: MOTIF_CDD }, contexte));
    const genere = attendreReussite(await genererContrat({ source: "CANDIDAT", id: candidat.id, etape: "RH_PLUS" }, contexte));
    const texte = texteDuDocx(new Uint8Array(await stockageDocuments().lire(genere.document.cleStockage)));
    expect(texte).toContain("VECTIO ESSAI SAS");
    expect(texte).toContain("732 829 320");
    expect(texte).toContain("1 rue de l'Essai, 69002 Lyon");
    // Le représentant n'a pas été saisi : rien n'est inventé.
    expect(texte).toContain("societe_representant : [à compléter]");
  });
});

describe("la vigilance d'un sous-traitant", () => {
  async function missionFreelance(coutJournalier: number | null) {
    const porteur = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Client vigilance ${unique()}`);
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, typeContrat: "FREELANCE" });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      statut: "A_DEMARRER",
      coutJournalier,
      demarragePrevuLe: new Date("2026-12-07T00:00:00"),
      finPrevueLe: new Date("2027-06-30T00:00:00"),
    });
    return { porteur: contexteDUn(porteur), mission };
  }

  it("dès 5 000 € HT, le D+ attend l'attestation URSSAF et l'immatriculation ; déposées, le blocage se lève", async () => {
    const { porteur, mission } = await missionFreelance(500);
    const aujourdhui = new Date("2026-12-03T10:00:00");

    const vigilance = attendreReussite(await lireVigilance(mission.id, porteur, aujourdhui));
    expect(vigilance.exigee).toBe(true);
    expect(vigilance.montant.connu).toBe(true);

    const bloque = attendreReussite(await lireDemarrage(mission.id, porteur, aujourdhui));
    expect(JSON.stringify(bloque)).toContain("DEMARRAGE_VIGILANCE");
    // « Ma journée » du porteur le dit, sans qu'aucune tâche soit posée.
    const aFaire = await lireActionsDocumentsRequises(porteur, aujourdhui);
    expect(aFaire.find((a) => a.quoi === "VIGILANCE" && a.missionId === mission.id)).toMatchObject({ echue: true });

    // Une pièce datée du futur est refusée.
    expect(
      attendreEchec(await deposerPieceVigilance(mission.id, { type: "ATTESTATION_VIGILANCE", datePiece: "2027-01-01" }, pdf(), porteur, aujourdhui)).message,
    ).toContain("futur");
    attendreReussite(await deposerPieceVigilance(mission.id, { type: "ATTESTATION_VIGILANCE", datePiece: "2026-11-20" }, pdf(), porteur, aujourdhui));
    attendreReussite(await deposerPieceVigilance(mission.id, { type: "IMMATRICULATION", datePiece: "2026-11-15" }, pdf("kbis.pdf"), porteur, aujourdhui));
    // 09/12/2026 : sans attestation fiscale ni RC Pro, le D+ reste bloqué.
    const encore = attendreReussite(await lireDemarrage(mission.id, porteur, aujourdhui));
    expect(JSON.stringify(encore)).toContain("régularité fiscale");
    expect(JSON.stringify(encore)).toContain("RC professionnelle");
    attendreReussite(await deposerPieceVigilance(mission.id, { type: "ATTESTATION_FISCALE", datePiece: "2026-11-20" }, pdf("fiscale.pdf"), porteur, aujourdhui));
    attendreReussite(await deposerPieceVigilance(mission.id, { type: "ATTESTATION_RC_PRO", datePiece: "2026-11-20" }, pdf("rc.pdf"), porteur, aujourdhui));

    const leve = attendreReussite(await lireDemarrage(mission.id, porteur, aujourdhui));
    expect(JSON.stringify(leve)).not.toContain("DEMARRAGE_VIGILANCE");
    expect((await lireActionsDocumentsRequises(porteur, aujourdhui)).some((a) => a.quoi === "VIGILANCE" && a.missionId === mission.id)).toBe(false);
  });

  it("un TJM d'achat inconnu l'exige aussi ; un salarié n'en a jamais", async () => {
    const { porteur, mission } = await missionFreelance(null);
    await db.candidat.update({ where: { id: mission.candidatId }, data: { propositionTjm: null } });
    const vigilance = attendreReussite(await lireVigilance(mission.id, porteur, new Date("2026-12-03T10:00:00")));
    expect(vigilance).toMatchObject({ exigee: true, montant: { connu: false, raison: "TJM_ACHAT_INCONNU" } });

    await db.candidat.update({ where: { id: mission.candidatId }, data: { typeContrat: "SALARIE" } });
    const salarie = attendreReussite(await lireVigilance(mission.id, porteur, new Date("2026-12-03T10:00:00")));
    expect(salarie).toMatchObject({ exigee: false, sousTraitance: false });
  });
});

describe("les contrats d'un client", () => {
  it("se rangent sous le compte, se lisent comme lui, et préviennent deux mois avant l'échéance", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    await rattacherA(porteur.id, "mistral");
    const contextePorteur = contexteDUn(porteur, { societes: societesDe("mistral") });
    const compte = await creerCompte(`Client cadre ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteur.id, entite: "mistral" } });

    const contrat = attendreReussite(
      await deposerContratClient(compte.id, { echeanceLe: "2027-01-31" }, pdf("contrat-cadre.pdf"), contextePorteur, new Date("2026-12-03T10:00:00")),
    );
    expect(contrat).toMatchObject({ type: "CONTRAT_CLIENT", candidatId: null, compteId: compte.id, statut: "SIGNE" });
    expect(contrat.cheminClassement).toContain("E-");

    const lus = attendreReussite(await lireContratsClient(compte.id, contextePorteur, new Date("2026-12-03T10:00:00")));
    expect(lus.contrats[0].etat.etat).toBe("A_RENOUVELER");

    // Le rappel va au PORTEUR du compte, dans « Ma journée » — à lui seul.
    const rappel = await lireActionsDocumentsRequises(contextePorteur, new Date("2026-12-03T10:00:00"));
    expect(rappel.find((a) => a.quoi === "CONTRAT_CLIENT" && a.compteId === compte.id)).toMatchObject({ echeanceLe: "2027-01-31", echu: false });
    const collegue = contexteDUn(await creerUtilisateur("MANAGER"), { societes: societesDe("mistral") });
    expect((await lireActionsDocumentsRequises(collegue, new Date("2026-12-03T10:00:00"))).some((a) => a.quoi === "CONTRAT_CLIENT" && a.compteId === compte.id)).toBe(false);

    // Une autre société ne voit ni le compte, ni son contrat.
    const ailleurs = await creerUtilisateur("MANAGER");
    await rattacherA(ailleurs.id, "consulting");
    const contexteAilleurs = contexteDUn(ailleurs, { societes: societesDe("consulting") });
    expect((await lireContratsClient(compte.id, contexteAilleurs)).succes).toBe(false);
    expect(attendreEchec(await lireDocument(contrat.id, contexteAilleurs)).code).toBe("INTROUVABLE");
  });
});

describe("les documents d'un collaborateur", () => {
  it("se lisent comme son dossier RH : lui et sa ligne, jamais un collègue", async () => {
    const responsable = await creerUtilisateur("MANAGER");
    const collaborateur = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    const collegue = await creerUtilisateur("MANAGER");
    const document = await db.document.create({
      data: {
        utilisateurId: collaborateur.id,
        type: "ANNEXE_VARIABLE",
        nomFichier: "annexe.pdf",
        typeMime: "application/pdf",
        tailleOctets: 1,
        cleStockage: `U-test/${unique()}.pdf`,
      },
    });
    // La règle de lecture, sans le fichier (ce document n'en a pas sur le disque).
    const aJuger = await db.document.findUniqueOrThrow({ where: { id: document.id }, include: PARENTS_DU_DOCUMENT });
    const voit = async (qui: { id: string; code: string }) => {
      const contexte = contexteDUn(qui);
      return voitLeDocument(contexte, await perimetreDe(contexte), aJuger);
    };
    expect(await voit(collaborateur)).toBe(true);
    expect(await voit(responsable)).toBe(true);
    expect(await voit(collegue)).toBe(false);
  });
});
