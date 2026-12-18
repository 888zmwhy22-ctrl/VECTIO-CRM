/**
 * « Le CRM ne refuse rien PARTOUT, et un contact peut être dans plusieurs
 * listes » (décision de Louis du 18/12/2026). La case de la fiche, l'ajout en
 * masse et l'import passent par la MÊME porte que la composition : seule
 * l'opposition au démarchage refuse ; clients, RDV à venir, appelés récemment
 * et réservés par un collègue sont des CASES (la dernière cochée par défaut).
 * « Ajouter quand même » n'inclut jamais un opposé. Éprouvé dans les deux sens.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { ajouterContactsAListe, basculerContactDansListe } from "@/lib/services/listes";
import { ajouterEcartesALaListe } from "@/lib/services/listes-selection";
import { AUCUN_FILTRE_COMPOSITION, FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const unique = () => Math.random().toString(36).slice(2, 10);
const unNumero = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;

/** Un BM, un collègue, et quatre contacts : prospect, client, réservé par le collègue, opposé. */
async function decor() {
  const moi = await creerUtilisateur("COSMIC_FOUNDER");
  const collegue = await creerUtilisateur("MANAGER");
  const prospect = await creerCompte(`Prospect ${unique()}`);
  const client = await creerCompte(`Client ${unique()}`);
  await db.compte.update({ where: { id: client.id }, data: { dejaClientAvantCrm: true } });
  const contact = (nom: string, compteId: string, autres: Parameters<typeof creerContact>[0] = {}) =>
    creerContact({ nom: `${nom} ${unique()}`, email: `${unique()}@${unique()}.test`, mobile: unNumero(), compteId, ...autres });
  const libre = await contact("Libre", prospect.id);
  const chezClient = await contact("Client", client.id);
  const reserve = await contact("Réservé", prospect.id);
  const oppose = await contact("Opposé", prospect.id, { optOut: true });
  await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: "Appel", dateActivite: new Date(), contactId: reserve.id, compteId: prospect.id, auteurId: collegue.id },
  });
  const liste = await db.liste.create({ data: { nom: `Liste ${unique()}`, creeParId: moi.id, proprietaireId: moi.id } });
  return { moi, contexte: contexteDUn(moi), libre, chezClient, reserve, oppose, liste, prospect };
}

const membres = async (listeId: string) =>
  (await db.contactDansListe.findMany({ where: { listeId }, select: { contactId: true } })).map((m) => m.contactId).sort();

describe("la case de la fiche contact", () => {
  it("un client entre ; un réservé par un collègue est refusé PAR DÉFAUT, avec sa case, puis entre quand même", async () => {
    const d = await decor();
    attendreReussite(await basculerContactDansListe({ contactId: d.chezClient.id, listeId: d.liste.id, present: true }, d.contexte));

    const refus = await basculerContactDansListe({ contactId: d.reserve.id, listeId: d.liste.id, present: true }, d.contexte);
    expect(refus.succes).toBe(false);
    expect(!refus.succes && refus.message).toMatch(/^Réservé par /);
    expect(!refus.succes && "filtre" in refus && refus.filtre).toBe("exclureReservesCollegue");

    attendreReussite(
      await basculerContactDansListe({ contactId: d.reserve.id, listeId: d.liste.id, present: true, filtres: AUCUN_FILTRE_COMPOSITION }, d.contexte),
    );
    expect(await membres(d.liste.id)).toEqual([d.chezClient.id, d.reserve.id].sort());
  });

  it("une case cochée écarte un client ; un opposé est refusé même toutes cases décochées", async () => {
    const d = await decor();
    const refusClient = await basculerContactDansListe(
      { contactId: d.chezClient.id, listeId: d.liste.id, present: true, filtres: { ...AUCUN_FILTRE_COMPOSITION, exclureClients: true } },
      d.contexte,
    );
    expect(!refusClient.succes && "filtre" in refusClient && refusClient.filtre).toBe("exclureClients");

    const refusOppose = attendreEchec(
      await basculerContactDansListe({ contactId: d.oppose.id, listeId: d.liste.id, present: true, filtres: AUCUN_FILTRE_COMPOSITION }, d.contexte),
    );
    expect(refusOppose.message).toMatch(/au démarchage/i);
    expect("filtre" in refusOppose ? refusOppose.filtre : null).toBeNull();
    expect(await membres(d.liste.id)).toEqual([]);
  });

  it("un contact déjà dans une autre liste entre dans une seconde", async () => {
    const d = await decor();
    const autre = await db.liste.create({ data: { nom: `Autre ${unique()}`, creeParId: d.moi.id, proprietaireId: d.moi.id } });
    attendreReussite(await basculerContactDansListe({ contactId: d.libre.id, listeId: autre.id, present: true }, d.contexte));
    attendreReussite(await basculerContactDansListe({ contactId: d.libre.id, listeId: d.liste.id, present: true }, d.contexte));
    expect(await db.contactDansListe.count({ where: { contactId: d.libre.id } })).toBe(2);
  });
});

describe("l'ajout en masse (Comptes & contacts)", () => {
  it("par défaut : client entré, réservé écarté et nommé avec sa case, opposé écarté sans case", async () => {
    const d = await decor();
    const bilan = attendreReussite(
      await ajouterContactsAListe(d.liste.id, [d.libre.id, d.chezClient.id, d.reserve.id, d.oppose.id], d.contexte, new Date(), FILTRES_COMPOSITION_PAR_DEFAUT),
    );
    expect(bilan.ajoutes).toBe(2);
    expect(await membres(d.liste.id)).toEqual([d.libre.id, d.chezClient.id].sort());
    const parId = new Map(bilan.ecartes.map((e) => [e.contactId, e]));
    expect(parId.get(d.reserve.id)?.filtre).toBe("exclureReservesCollegue");
    expect(parId.get(d.oppose.id)?.filtre).toBeNull();
  });

  it("toutes cases décochées : tout entre, sauf l'opposé", async () => {
    const d = await decor();
    attendreReussite(
      await ajouterContactsAListe(d.liste.id, [d.libre.id, d.chezClient.id, d.reserve.id, d.oppose.id], d.contexte, new Date(), AUCUN_FILTRE_COMPOSITION),
    );
    expect(await membres(d.liste.id)).toEqual([d.libre.id, d.chezClient.id, d.reserve.id].sort());
  });
});

describe("l'import dans une liste", () => {
  async function importer(d: Awaited<ReturnType<typeof decor>>, filtresListe = FILTRES_COMPOSITION_PAR_DEFAUT) {
    const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
    const lignes = [d.libre, d.chezClient, d.reserve, d.oppose].map((c) => [c.email as string, c.nom]);
    return executerImport({
      batchId: lot.id,
      lignes,
      correspondance: { 0: "email", 1: "nom" },
      listeId: d.liste.id,
      filtresListe,
      entite: "mistral",
      contexte: { ...d.contexte, origine: "IMPORT" },
    });
  }

  it("par défaut : le client entre, le réservé est écarté et nommé, l'opposé reste dehors", async () => {
    const d = await decor();
    const bilan = await importer(d);
    expect(await membres(d.liste.id)).toEqual([d.libre.id, d.chezClient.id].sort());
    const parId = new Map(bilan.ecartesDeLaListe.map((e) => [e.contactId, e]));
    expect(parId.get(d.reserve.id)?.filtre).toBe("exclureReservesCollegue");
    expect(parId.get(d.oppose.id)?.filtre).toBeNull();
    expect(bilan.avertissements.join(" ")).toMatch(/Non ajoutés à la liste : .*Réservé par/);
  });

  it("cases décochées : client et réservé entrent ; l'opposé jamais", async () => {
    const d = await decor();
    await importer(d, AUCUN_FILTRE_COMPOSITION);
    expect(await membres(d.liste.id)).toEqual([d.libre.id, d.chezClient.id, d.reserve.id].sort());
  });

  it("un contact déjà dans la liste d'un autre BM entre aussi par l'import", async () => {
    const d = await decor();
    const collegue = await creerUtilisateur("MANAGER");
    const sienne = await db.liste.create({ data: { nom: `Sienne ${unique()}`, creeParId: collegue.id, proprietaireId: collegue.id } });
    await db.contactDansListe.create({ data: { contactId: d.libre.id, listeId: sienne.id } });
    await importer(d);
    expect(await membres(d.liste.id)).toContain(d.libre.id);
    expect(await membres(sienne.id)).toEqual([d.libre.id]);
  });
});

describe("« Ajouter quand même »", () => {
  it("fait entrer un écarté par une case, jamais un opposé", async () => {
    const d = await decor();
    const bilan = attendreReussite(await ajouterEcartesALaListe({ listeId: d.liste.id, contactIds: [d.reserve.id, d.oppose.id] }, d.contexte));
    expect(bilan.ajoutes).toBe(1);
    expect(await membres(d.liste.id)).toEqual([d.reserve.id]);
    expect(bilan.ecartes.map((e) => e.contactId)).toEqual([d.oppose.id]);
  });
});
