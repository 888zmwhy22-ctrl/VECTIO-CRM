/**
 * =============================================================================
 *  Ma journée — « À recontacter » (15/12/2026, décision de Louis)
 * =============================================================================
 *  Les contacts que JE porte et à qui une relance DATÉE a été convenue. La
 *  sélection est celle du Mode appel « À relancer » (`selectionnerProspects`,
 *  « mes contacts », mêmes exclusions et blocages) ; le bloc n'en garde que
 *  les relances datées, hors RDV pris à venir — un sous-ensemble, calculé une
 *  seule fois dans `lireContactsARecontacter` (règle 21).
 *
 *  Ce que ces tests tiennent (correctif du 15/12/2026, décision de Louis) :
 *    · une relance datée (en retard, du jour, à venir) est listée avec sa date,
 *      dans cet ordre ;
 *    · un contact sans date, là par son seul statut, n'est PAS listé ;
 *    · un RDV pris à venir prime : même avec une relance datée, PAS listé ;
 *    · « À relancer » (EN_DISCUSSION) ne compte plus au filtre « À relancer »
 *      du Mode appel — un « Rappeler » de Flunter sans date n'entre nulle part ;
 *    · jamais appelés, opposés, « Pas intéressé », clients : dehors ;
 *    · le contact d'un collègue, même de mon équipe : dehors (« mes contacts ») ;
 *    · le plafond coupe la liste, jamais le total.
 * =============================================================================
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT } from "@/lib/filtres-prospection";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { importerAppelsFlunter } from "@/lib/services/flunter";
import { lireContactsARecontacter, selectionnerProspects } from "@/lib/services/prospection";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 10, 10, 0);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

async function relance(contactId: string, echeanceLe: Date) {
  await db.tache.create({ data: { titre: "Relancer", echeanceLe, contactId } });
}

afterEach(() => vi.unstubAllEnvs());

describe("« À recontacter » : la sélection « À relancer » de mes contacts", () => {
  it("liste les relances datées avec leur date — en retard, du jour, à venir — et pas un contact sans date", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Recontacter ${unique()}`);
    const aVenir = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "AVenir", statut: "CONTACTE" });
    const sansDate = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "SansDate", statut: "NRP" });
    const enRetard = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "EnRetard", statut: "NRP" });
    const duJour = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "DuJour", statut: "CONTACTE" });
    await relance(aVenir.id, new Date(2026, 11, 20, 9));
    await relance(enRetard.id, new Date(2026, 11, 5, 9));
    await relance(duJour.id, new Date(2026, 11, 10, 14));

    const lu = await lireContactsARecontacter(contexteDUn(moi), MAINTENANT);

    expect(lu.lignes.map((l) => l.contactId)).toEqual([enRetard.id, duJour.id, aVenir.id]);
    expect(lu.lignes.map((l) => l.relanceLe)).toEqual([new Date(2026, 11, 5, 9), new Date(2026, 11, 10, 14), new Date(2026, 11, 20, 9)]);
    expect(lu.lignes.map((l) => l.enRetard)).toEqual([true, false, false]);
    expect(lu.lignes[0]).toMatchObject({ nom: expect.stringContaining("EnRetard"), compte: { id: compte.id, nom: compte.nom } });
    // « Ne répond pas » sans relance datée : dans le Mode appel, pas dans le bloc.
    expect(lu.lignes.map((l) => l.contactId)).not.toContain(sansDate.id);
    expect(lu.total).toBe(3);
    // « Appeler » ouvre le Mode appel sur CE contact, dans la même sélection.
    expect(lu.lignes[0].adresseAppel).toContain("statut=A_RELANCER");
    expect(lu.lignes[0].adresseAppel).toContain(`contact=${enRetard.id}`);
  });

  it("le bloc est un sous-ensemble du Mode appel « À relancer · mes contacts », qui ne compte plus les « À relancer »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Recontacter ${unique()}`);
    const nrp = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "NRP" });
    const contacte = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "CONTACTE" });
    const enDiscussion = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "EN_DISCUSSION" });
    const date = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "EN_DISCUSSION" });
    await relance(date.id, new Date(2026, 11, 12, 9));
    const ctx = contexteDUn(moi);

    const lu = await lireContactsARecontacter(ctx, MAINTENANT);
    const modeAppel = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, statut: "A_RELANCER", porteurId: moi.id }, ctx, { maintenant: MAINTENANT });

    // Mode appel « À relancer » : NRP, Contacté, et une relance datée — plus
    // l'« À relancer » sans date (retiré de STATUTS_DEJA_ESSAYE).
    expect(new Set(modeAppel.ordre)).toEqual(new Set([nrp.id, contacte.id, date.id]));
    expect(modeAppel.ordre).not.toContain(enDiscussion.id);
    // Le bloc : la relance datée seule, et chacune de ses lignes est au Mode appel.
    expect(lu.lignes.map((l) => l.contactId)).toEqual([date.id]);
    expect(lu.lignes.every((l) => modeAppel.ordre.includes(l.contactId))).toBe(true);
    expect(lu.adresseTous).toContain("statut=A_RELANCER");
    expect(lu.adresseTous).toContain(`porteur=${moi.id}`);
  });

  it("un RDV pris à venir prime sur une relance datée ; un RDV réalisé, non", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Recontacter ${unique()}`);
    const revuBientot = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "INTERESSE" });
    const dejaVu = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "NRP" });
    for (const contact of [revuBientot, dejaVu]) await relance(contact.id, new Date(2026, 11, 8, 9));
    const pPlus = (contactId: string, dateActivite: Date, etatRendezVous: string) =>
      db.activite.create({
        data: { type: "RDV", sujet: "Rendez-vous", dateActivite, contactId, compteId: compte.id, auteurId: moi.id, etapeBusiness: "P_PLUS", etatRendezVous },
      });
    await pPlus(revuBientot.id, new Date(2026, 11, 16, 10), "PRIS");
    await pPlus(dejaVu.id, new Date(2026, 11, 1, 10), "REALISE");

    const lu = await lireContactsARecontacter(contexteDUn(moi), MAINTENANT);

    expect(lu.lignes.map((l) => l.contactId)).toEqual([dejaVu.id]);
    expect(lu.total).toBe(1);
  });

  it("écarte les jamais appelés, les opposés, les « Pas intéressé » et les clients", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const prospect = await creerCompte(`Prospect ${unique()}`);
    const client = await creerCompte(`Client ${unique()}`);
    await db.compte.update({ where: { id: client.id }, data: { dejaClientAvantCrm: true } });

    await creerContact({ compteId: prospect.id, proprietaireId: moi.id, statut: "A_CONTACTER" });
    await creerContact({ compteId: prospect.id, proprietaireId: moi.id, statut: "PAS_INTERESSE" });
    const oppose = await creerContact({ compteId: prospect.id, proprietaireId: moi.id, statut: "NRP", optOut: true });
    await relance(oppose.id, new Date(2026, 11, 9, 9));
    const chezLeClient = await creerContact({ compteId: client.id, proprietaireId: moi.id, statut: "NRP" });
    await relance(chezLeClient.id, new Date(2026, 11, 9, 9));
    const garde = await creerContact({ compteId: prospect.id, proprietaireId: moi.id, statut: "NRP" });
    await relance(garde.id, new Date(2026, 11, 9, 9));

    const lu = await lireContactsARecontacter(contexteDUn(moi), MAINTENANT);

    expect(lu.lignes.map((l) => l.contactId)).toEqual([garde.id]);
    expect(lu.total).toBe(1);
  });

  it("ne montre que MES contacts : ni ceux de mon équipe, ni ceux d'un autre", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const n1 = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: n1.id }, data: { responsableId: moi.id } });
    const autre = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Recontacter ${unique()}`);
    const mien = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "NRP" });
    const deMonEquipe = await creerContact({ compteId: compte.id, proprietaireId: n1.id, statut: "NRP" });
    const ailleurs = await creerContact({ compteId: compte.id, proprietaireId: autre.id, statut: "NRP" });
    for (const contact of [mien, deMonEquipe, ailleurs]) await relance(contact.id, new Date(2026, 11, 9, 9));

    expect((await lireContactsARecontacter(contexteDUn(moi), MAINTENANT)).lignes.map((l) => l.contactId)).toEqual([mien.id]);
    expect((await lireContactsARecontacter(contexteDUn(autre), MAINTENANT)).lignes.map((l) => l.contactId)).toEqual([ailleurs.id]);
  });

  it("le plafond coupe la liste, jamais le total", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Recontacter ${unique()}`);
    const premier = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "NRP" });
    await relance(premier.id, new Date(2026, 11, 1, 9));
    for (let i = 0; i < 4; i += 1) {
      const contact = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "NRP" });
      await relance(contact.id, new Date(2026, 11, 15 + i, 9));
    }

    const lu = await lireContactsARecontacter(contexteDUn(moi), MAINTENANT, { max: 2 });

    expect(lu.total).toBe(5);
    expect(lu.lignes).toHaveLength(2);
    expect(lu.lignes[0].contactId).toBe(premier.id);
  });

  it("personne de connecté : rien", async () => {
    const lu = await lireContactsARecontacter({ ...contexteDUn(await creerUtilisateur("MANAGER")), utilisateurId: null }, MAINTENANT);
    expect(lu).toMatchObject({ total: 0, lignes: [] });
  });
});

// 18/12/2026 : « À relancer » (EN_DISCUSSION) est retiré ; un « Rappeler »
// laisse le contact « Contacté ». Sans date, il n'entre pas dans le bloc
// « À recontacter » (une relance DATÉE) ; dans le Mode appel, il suit la règle
// de tout « Contacté » sans suite (règle 74) : il est « À relancer ».
describe("un appel Flunter « Rappeler » sans date (15/12 puis 18/12/2026)", () => {
  it("l'import range le contact « Contacté », sans date : pas dans le bloc « À recontacter », mais « À relancer » dans le Mode appel", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const telephone = `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;
    const contact = await creerContact({ nom: `Flunter ${unique()}`, telephone, proprietaireId: moi.id, statut: "A_CONTACTER" });

    // Un Flunter réduit à ce que l'import lit : l'utilisateur, les issues, l'appel, le lead.
    const lire: LecteurFlunter = async (adresse) => {
      const chemin = new URL(adresse).pathname;
      const data = chemin.endsWith("/users")
        ? [{ uuid: "u-1", email: moi.email }]
        : chemin.endsWith("/organization/preferences")
          ? { outcomes: { "12": { label: "outcome.callback", value: 12, enabled: true } }, contactStatuses: { new: { label: "new", enabled: true } } }
          : chemin.endsWith("/calls")
            ? {
                totalPages: 1,
                currentPage: 1,
                results: [
                  {
                    uuid: `appel-${unique()}`,
                    from: "+33100000000",
                    to: `+33${telephone.replace(/\D/g, "").slice(1)}`,
                    isIncoming: false,
                    callStatus: 7,
                    callOutcome: 12,
                    callDuration: 60,
                    createdAt: "2026-12-10T08:00:00Z",
                    contact: { uuid: "fc-rappel", email: null, name: "Lead" },
                    campaign: null,
                    user: { uuid: "u-1", email: moi.email, name: "x" },
                  },
                ],
              }
            : chemin.includes("/contacts/")
              ? { uuid: "fc-rappel", firstName: "Lead", contactStatus: "new" }
              : {};
      return { ok: true, status: 200, json: async () => ({ data, errors: [] }) };
    };

    attendreReussite(await importerAppelsFlunter({ jours: 1 }, contexteDUn(moi), { lire, pause: 0, maintenant: MAINTENANT }));
    // Flunter dit « Rappeler » : le contact est « Contacté », sans tâche datée.
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).statut).toBe("CONTACTE");
    expect(await db.tache.count({ where: { contactId: contact.id } })).toBe(0);

    const lu = await lireContactsARecontacter(contexteDUn(moi), MAINTENANT);
    expect(lu).toMatchObject({ total: 0, lignes: [] });
    const modeAppel = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, statut: "A_RELANCER", porteurId: moi.id }, contexteDUn(moi), {
      maintenant: MAINTENANT,
    });
    expect(modeAppel.ordre).toContain(contact.id);
  });
});
