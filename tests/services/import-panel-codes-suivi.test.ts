/**
 * Import de panel : les codes de suivi corrigés (décisions de Louis du
 * 22/12/2026).
 *
 *   · RDV → un P+ consigné par le service ordinaire, au nom du BM de la ligne,
 *     daté par le commentaire s'il le dit, compte rendu = le commentaire : le
 *     contact entre dans « Déjà rencontré » (règle 79) et quitte la
 *     prospection à froid (règle 94). Jamais deux fois.
 *   · ECHANGE → « Contacté » ; aucune ligne ne pose plus « Intéressé ».
 *   · « Intéressé » quitte les sélecteurs et ne se pose plus à la main, mais
 *     un contact qui le porte le garde et l'affiche (règle 14).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { CODES_SUIVI, dateDuCommentaire } from "@/lib/import/suivi-prospection";
import { FILTRES_PAR_DEFAUT, type FiltresBase } from "@/lib/filtres-prospection";
import {
  STATUTS_CONTACT,
  STATUTS_CONTACT_PROPOSES,
  libelle,
  statutsContactSaisissables,
} from "@/lib/referentiels";
import { selectionnerProspects } from "@/lib/services/prospection";
import { clausesIndicateurs } from "@/lib/services/indicateurs";
import { PERIMETRE_TOTAL } from "@/lib/perimetre";
import { changerStatutContact, creerContact as creerContactService, modifierContact } from "@/lib/services/contacts";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, unique } from "../outils";

const PANEL = { 0: "compte.nom", 1: "prenom", 2: "nom", 3: "suivi", 4: "email", 5: "notes" };
const MAINTENANT = new Date(2026, 11, 22, 10, 0, 0);

async function importer(
  lignes: string[][],
  qui: { id: string; code: string },
  options: { proprietaireId?: string | null; contexte?: ReturnType<typeof contexteDUn> } = {},
) {
  const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance: PANEL,
    proprietaireId: options.proprietaireId === undefined ? qui.id : options.proprietaireId,
    entite: "mistral",
    contexte: options.contexte ?? contexteDUn(qui, { origine: "IMPORT" }),
    maintenant: MAINTENANT,
  });
}

const ligne = (code: string, email: string, notes = "", cie = "Nova Retail") => [cie, "Léa", email.split("@")[0], code, email, notes];

describe("la date d'un rendez-vous lue dans le commentaire", () => {
  it("lit une date complète, sinon rien", () => {
    expect(dateDuCommentaire("RDV le 12/03/2026 avec la DSI", MAINTENANT)).toEqual(new Date(2026, 2, 12, 9));
    expect(dateDuCommentaire("vu le 5-2-25", MAINTENANT)).toEqual(new Date(2025, 1, 5, 9));
    // Sans année, impossible (31/02), deux dates différentes, trop loin : rien.
    expect(dateDuCommentaire("RDV le 12/03", MAINTENANT)).toBeNull();
    expect(dateDuCommentaire("le 31/02/2026", MAINTENANT)).toBeNull();
    expect(dateDuCommentaire("12/03/2026 puis 14/04/2026", MAINTENANT)).toBeNull();
    expect(dateDuCommentaire("le 12/03/2031", MAINTENANT)).toBeNull();
    expect(dateDuCommentaire(null, MAINTENANT)).toBeNull();
  });
});

describe("une ligne RDV consigne un rendez-vous", () => {
  it("P+ au nom du BM, daté et commenté, contact déjà rencontré, hors du Mode appel, jamais deux fois", async () => {
    const bm = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Alexis" });
    const suffixe = unique();
    const commentaire = `RDV le 12/03/2026, budget cloud ${suffixe}`;
    const bilan = await importer(
      [ligne("RDV", `rdv${suffixe}@nova.test`, commentaire), ligne("", `froid${suffixe}@nova.test`, `froid ${suffixe}`)],
      bm,
    );
    const rdv = await db.contact.findUniqueOrThrow({ where: { email: `rdv${suffixe}@nova.test` } });
    const froid = await db.contact.findUniqueOrThrow({ where: { email: `froid${suffixe}@nova.test` } });

    const pplus = await db.activite.findMany({ where: { contactId: rdv.id }, orderBy: { id: "asc" } });
    expect(pplus).toHaveLength(1);
    expect(pplus[0]).toMatchObject({
      etapeBusiness: "P_PLUS",
      etatRendezVous: "REALISE",
      auteurId: bm.id,
      compteRendu: commentaire,
      dateActivite: new Date(2026, 2, 12, 9),
    });
    // Le service a fait le reste : « Rencontré », journal, « Déjà rencontré » du BM.
    expect(rdv.statut).toBe("RENCONTRE");
    expect(await db.journalModification.count({ where: { objet: "ACTIVITE", objetId: pplus[0].id } })).toBeGreaterThan(0);
    const membre = await db.contactDansListe.findFirst({
      where: { contactId: rdv.id, liste: { is: { role: ROLE_DEJA_RENCONTRE } } },
      include: { liste: true },
    });
    expect(membre?.liste.proprietaireId ?? membre?.liste.creeParId).toBe(bm.id);
    // Aucune relance inventée pour un rendez-vous passé importé.
    expect(await db.tache.count({ where: { contactId: rdv.id } })).toBe(0);
    expect(bilan.rapport).toContainEqual({ libelle: "Rendez-vous consignés (P+, contact déjà rencontré)", nombre: 1 });

    // Le Mode appel (prospection à froid) ne le propose plus ; le froid, si.
    const filtres: FiltresBase = { ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: suffixe };
    const selection = await selectionnerProspects(filtres, contexteDUn(bm), { maintenant: MAINTENANT });
    expect(selection.ordre).toEqual([froid.id]);

    // Réimporter le panel ne refait rien.
    const second = await importer([ligne("RDV", `rdv${suffixe}@nova.test`, commentaire)], bm);
    expect(await db.activite.count({ where: { contactId: rdv.id } })).toBe(1);
    expect(second.rapport).toContainEqual({ libelle: "Rendez-vous déjà consignés (rien de refait)", nombre: 1 });
  });

  it("une date FUTURE fait un RDV pris : ni réalisé, ni « Rencontré », mais déjà rencontré et hors du froid", async () => {
    const bm = await creerUtilisateur("COSMIC_FOUNDER");
    const suffixe = unique();
    const avenir = new Date(2027, 1, 2, 9);
    const passe = new Date(2026, 2, 12, 9);
    await importer(
      [
        ligne("RDV", `futur${suffixe}@nova.test`, `RDV le 02/02/2027 ${suffixe}`),
        ligne("RDV", `passe${suffixe}@nova.test`, `RDV le 12/03/2026 ${suffixe}`, "Autre Cie"),
      ],
      bm,
    );
    const futur = await db.contact.findUniqueOrThrow({ where: { email: `futur${suffixe}@nova.test` } });
    const passeC = await db.contact.findUniqueOrThrow({ where: { email: `passe${suffixe}@nova.test` } });
    const pplusFutur = await db.activite.findFirstOrThrow({ where: { contactId: futur.id } });
    const pplusPasse = await db.activite.findFirstOrThrow({ where: { contactId: passeC.id } });

    expect(pplusFutur).toMatchObject({ etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: avenir, auteurId: bm.id });
    expect(pplusPasse).toMatchObject({ etatRendezVous: "REALISE", dateActivite: passe });
    // « Rencontré » attend que le RDV ait lieu ; le pris fait seulement « Contacté ».
    expect(futur.statut).toBe("CONTACTE");
    expect(passeC.statut).toBe("RENCONTRE");

    // L'indicateur « RDV » (réalisés) ne compte que le passé, même sur toute la période.
    const clauses = clausesIndicateurs(PERIMETRE_TOTAL, {});
    const toutLeTemps = { gte: new Date(2000, 0, 1), lte: new Date(2030, 0, 1) };
    const realises = await db.activite.findMany({
      where: { AND: [clauses.RDV(toutLeTemps), { contactId: { in: [futur.id, passeC.id] } }] },
      orderBy: { id: "asc" },
      select: { contactId: true },
    });
    expect(realises.map((r) => r.contactId)).toEqual([passeC.id]);

    // Les deux sont déjà rencontrés et sortent du Mode appel.
    for (const id of [futur.id, passeC.id]) {
      expect(await db.contactDansListe.count({ where: { contactId: id, liste: { is: { role: ROLE_DEJA_RENCONTRE } } } })).toBe(1);
    }
    const filtres: FiltresBase = { ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: suffixe };
    expect((await selectionnerProspects(filtres, contexteDUn(bm), { maintenant: MAINTENANT })).ordre).toEqual([]);
  });

  it("sans date dans le commentaire, la date de l'import ; sans porteur, au nom de qui importe", async () => {
    const qui = await creerUtilisateur("COSMIC_FOUNDER");
    const suffixe = unique();
    const bilan = await importer([ligne("RDV", `sans${suffixe}@nova.test`, "rencontrée au salon")], qui, { proprietaireId: null });
    const contact = await db.contact.findUniqueOrThrow({ where: { email: `sans${suffixe}@nova.test` } });
    expect(contact.proprietaireId).toBeNull();
    const pplus = await db.activite.findFirstOrThrow({ where: { contactId: contact.id } });
    expect(pplus).toMatchObject({ auteurId: qui.id, dateActivite: MAINTENANT, etatRendezVous: "REALISE" });
    expect(bilan.rapport).toContainEqual({ libelle: "dont au nom de qui importe (fiche sans porteur)", nombre: 1 });
  });

  it("en « voir comme », rien n'est écrit", async () => {
    const regarde = await creerUtilisateur("COSMIC_FOUNDER");
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    const suffixe = unique();
    const vu = contexteDUn(regarde, {
      origine: "IMPORT",
      observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: MAINTENANT },
    });
    // Le moteur seul (le service d'import refuse déjà en amont) : la porte du
    // service d'activité refuse à son tour, et le bilan le nomme.
    const bilan = await importer([ligne("RDV", `vc${suffixe}@nova.test`, "RDV le 12/03/2026")], regarde, { contexte: vu });
    const contact = await db.contact.findUnique({ where: { email: `vc${suffixe}@nova.test` } });
    expect(await db.activite.count({ where: { contactId: contact?.id ?? "aucun" } })).toBe(0);
    expect(bilan.avertissements.join(" ")).toMatch(/rendez-vous non consigné/);
  });
});

describe("plus aucune ligne ne devient « Intéressé »", () => {
  it("ECHANGE → Contacté ; aucun code ne pose « Intéressé »", async () => {
    const qui = await creerUtilisateur("COSMIC_FOUNDER");
    const suffixe = unique();
    await importer(
      CODES_SUIVI.map((code) => ligne(code, `${code.toLowerCase()}${suffixe}@nova.test`, "", `Cie ${code} ${suffixe}`)),
      qui,
    );
    const echange = await db.contact.findUniqueOrThrow({ where: { email: `echange${suffixe}@nova.test` } });
    expect(echange.statut).toBe("CONTACTE");
    expect(await db.contact.count({ where: { email: { endsWith: `${suffixe}@nova.test` }, statut: "INTERESSE" } })).toBe(0);
  });
});

describe("« Intéressé » ne se pose plus à la main, mais reste lisible", () => {
  it("les sélecteurs ne le proposent plus, sauf pour garder la valeur d'un contact qui la porte", () => {
    expect(statutsContactSaisissables().some((s) => s.valeur === "INTERESSE")).toBe(false);
    expect(statutsContactSaisissables("CONTACTE").some((s) => s.valeur === "INTERESSE")).toBe(false);
    expect(statutsContactSaisissables("INTERESSE").some((s) => s.valeur === "INTERESSE")).toBe(true);
    // La valeur reste au référentiel et dans les filtres (règle 14).
    expect(libelle(STATUTS_CONTACT, "INTERESSE")).toBe("Intéressé");
    expect(STATUTS_CONTACT_PROPOSES.some((s) => s.valeur === "INTERESSE")).toBe(true);
  });

  it("le service refuse de le poser, accepte de le garder", async () => {
    const qui = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDUn(qui);
    const suffixe = unique();
    const nouveau = attendreReussite(
      await creerContactService({ prenom: "A", nom: `Neuf${suffixe}`, email: `n${suffixe}@nova.test` }, contexte),
    );
    expect(attendreEchec(await changerStatutContact(nouveau.id, { statut: "INTERESSE" }, contexte)).message).toMatch(/ne se pose plus/);
    expect((await db.contact.findUniqueOrThrow({ where: { id: nouveau.id } })).statut).toBe("A_CONTACTER");
    attendreEchec(
      await creerContactService({ prenom: "B", nom: `Neuf${suffixe}`, email: `b${suffixe}@nova.test`, statut: "INTERESSE" }, contexte),
    );

    // Un contact historique « Intéressé » : sa fiche s'enregistre sans y toucher.
    const ancien = await db.contact.create({
      data: { prenom: "C", nom: `Ancien${suffixe}`, statut: "INTERESSE", proprietaireId: qui.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    attendreReussite(
      await modifierContact(ancien.id, { prenom: "C", nom: `Ancien${suffixe}`, statut: "INTERESSE", source: "SAISIE_MANUELLE" }, contexte),
    );
    attendreReussite(await changerStatutContact(ancien.id, { statut: "INTERESSE" }, contexte));
    expect((await db.contact.findUniqueOrThrow({ where: { id: ancien.id } })).statut).toBe("INTERESSE");
  });
});
