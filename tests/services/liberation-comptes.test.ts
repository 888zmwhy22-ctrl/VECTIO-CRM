/**
 * =============================================================================
 *  Libérer des comptes en masse (18/12/2026, partie B)
 * =============================================================================
 *  « Libérer (rendre non attribué) » depuis « Porteurs des comptes » : un
 *  aperçu, puis porteur → vide, comptes ET contacts, journalisé. Les clients
 *  restent à leur porteur (règle 29), une fiche hors de son équipe n'est pas
 *  touchée, rien en « voir comme », et les fiches d'un import se libèrent.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as reattribution from "@/lib/services/reattribution-comptes";
import { attendreReussite, contexteDuCodeAvec, contexteDUn, creerCompte, creerContact, creerUtilisateur, unique } from "../outils";

async function decor() {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Fanny" });
  const aline = await creerUtilisateur("MANAGER", { prenom: "Aline" });
  const porte = async (nom: string, client = false) => {
    const compte = await creerCompte(`${nom} ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: aline.id, entite: "mistral", dejaClientAvantCrm: client } });
    const contact = await creerContact({ compteId: compte.id, proprietaireId: aline.id, nom: `C${unique()}` });
    return { compte, contact };
  };
  return { fondateur, aline, f: contexteDUn(fondateur), porte };
}

const porteur = async (table: "compte" | "contact", id: string) =>
  table === "compte"
    ? (await db.compte.findUniqueOrThrow({ where: { id } })).proprietaireId
    : (await db.contact.findUniqueOrThrow({ where: { id } })).proprietaireId;

describe("libérer en masse", () => {
  it("l'aperçu compte, n'écrit rien, et nomme les clients exclus", async () => {
    const { aline, f, porte } = await decor();
    const prospect = await porte("Prospect");
    const client = await porte("Client", true);
    const apercu = attendreReussite(await reattribution.apercuLiberation({ societe: "mistral", depuis: aline.id }, f));
    expect(apercu).toMatchObject({ comptes: 1, contacts: 1 });
    expect(apercu.clients.map((c) => c.compteId)).toEqual([client.compte.id]);
    expect(await porteur("compte", prospect.compte.id)).toBe(aline.id);
  });

  it("libère comptes et contacts, au journal ; un client garde son porteur", async () => {
    const { aline, f, porte } = await decor();
    const prospect = await porte("Prospect");
    const client = await porte("Client", true);
    const bilan = attendreReussite(await reattribution.executerLiberation({ societe: "mistral", depuis: aline.id }, f));
    expect(bilan).toMatchObject({ comptesLiberes: 1, contactsLiberes: 1 });
    expect(await porteur("compte", prospect.compte.id)).toBeNull();
    expect(await porteur("contact", prospect.contact.id)).toBeNull();
    expect(await porteur("compte", client.compte.id)).toBe(aline.id);
    expect(await porteur("contact", client.contact.id)).toBe(aline.id);
    const traces = await db.journalModification.findMany({
      where: { objetId: { in: [prospect.compte.id, prospect.contact.id] }, champ: "proprietaireId" },
    });
    expect(traces).toHaveLength(2);
  });

  it("refuse sans la permission de répartir, et en « voir comme »", async () => {
    const { aline, fondateur, porte } = await decor();
    await porte("Prospect");
    const bm = await reattribution.executerLiberation({ societe: "mistral", depuis: aline.id }, contexteDUn(aline));
    expect(bm.succes).toBe(false);
    const observe = contexteDUn(fondateur, { observateur: { utilisateurId: aline.id, prenom: "A", nom: "B", depuisLe: new Date() } });
    expect((await reattribution.executerLiberation({ societe: "mistral", depuis: aline.id }, observe)).succes).toBe(false);
  });

  it("ne libère que les fiches de son équipe", async () => {
    const { aline, porte } = await decor();
    const marc = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const tom = await creerUtilisateur("MANAGER", { prenom: "Tom", responsableId: marc.id });
    const m = contexteDUn(marc, contexteDuCodeAvec("MANAGER", "REPARTIR_SES_COMPTES"));
    const voisin = await porte("Voisin");
    const compteTom = await creerCompte(`Tom ${unique()}`);
    await db.compte.update({ where: { id: compteTom.id }, data: { proprietaireId: tom.id, entite: "mistral" } });

    const bilan = attendreReussite(await reattribution.executerLiberation({ societe: "mistral" }, m));
    expect(await porteur("compte", compteTom.id)).toBeNull();
    expect(await porteur("compte", voisin.compte.id)).toBe(aline.id);
    expect(bilan.horsEquipe).toBeGreaterThan(0);
  });

  it("libère les fiches d'un import, et seulement elles", async () => {
    const { aline, f } = await decor();
    const lot = await db.importBatch.create({ data: { nomFichier: "x.xlsx", tailleOctets: 1 } });
    const compte = await creerCompte(`Importé ${unique()}`);
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: aline.id, entite: "mistral" } });
    const importe = await creerContact({ compteId: compte.id, proprietaireId: aline.id, nom: `I${unique()}` });
    await db.contact.update({ where: { id: importe.id }, data: { importBatchId: lot.id } });
    const saisi = await creerContact({ compteId: compte.id, proprietaireId: aline.id, nom: `S${unique()}` });
    const ailleurs = await creerCompte(`Ailleurs ${unique()}`);
    await db.compte.update({ where: { id: ailleurs.id }, data: { proprietaireId: aline.id, entite: "mistral" } });

    attendreReussite(await reattribution.executerLiberation({ societe: "mistral", importId: lot.id }, f));
    expect(await porteur("compte", compte.id)).toBeNull();
    expect(await porteur("contact", importe.id)).toBeNull();
    expect(await porteur("contact", saisi.id)).toBe(aline.id);
    expect(await porteur("compte", ailleurs.id)).toBe(aline.id);
  });
});
