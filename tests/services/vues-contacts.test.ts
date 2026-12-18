/**
 * =============================================================================
 *  Vues partagées de l'onglet Contacts (décision de Louis du 14/12/2026)
 * =============================================================================
 *  Une vue partage des CRITÈRES, jamais des contacts ; la gérer demande
 *  `GERER_VUES_CONTACTS`, jamais en « voir comme » ; tout est journalisé, rien
 *  ne se supprime. Chaque règle dans les deux sens.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { brutDeLaRequete, filtresContactsDeLAdresse } from "@/lib/filtres-contacts";
import { listerContacts } from "@/lib/services/contacts";
import { listerFiltresProspection, supprimerFiltreProspection } from "@/lib/services/filtres-prospection";
import {
  archiverVueContacts,
  creerVueContacts,
  listerVuesContacts,
  renommerVueContacts,
  restaurerVueContacts,
} from "@/lib/services/vues-contacts";
import { attendreEchec, attendreReussite, contexteDUn, creerContact, creerUtilisateur } from "../outils";

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

const enVoirComme = (contexte: ReturnType<typeof contexteDUn>, observateurId: string) => ({
  ...contexte,
  observateur: { utilisateurId: observateurId, prenom: "Obs", nom: "Ervateur", depuisLe: new Date() },
});

/** Ce que montre l'onglet Contacts quand on ouvre la vue : l'adresse, lue comme la page la lit. */
async function ouvrirLaVue(parametres: string, contexte: ReturnType<typeof contexteDUn>) {
  const { vue, ...filtres } = filtresContactsDeLAdresse(brutDeLaRequete(parametres));
  const { lignes } = await listerContacts({ vue, ...filtres, page: 1, parPage: 100 }, contexte);
  return lignes.map((l) => l.id);
}

describe("gérer une vue demande la permission dédiée", () => {
  it("un Founder crée, renomme, archive, restaure — chaque geste au journal ; un Business Manager est refusé", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const nom = `DSI ${unique()}`;

    attendreEchec(await creerVueContacts({ nom, parametres: "q=dsi" }, contexteDUn(bm)));
    const { id } = attendreReussite(await creerVueContacts({ nom, parametres: "q=dsi&statut=A_CONTACTER&archives=tous&compte=x" }, contexteDUn(founder)));
    const vue = await db.filtreProspection.findUniqueOrThrow({ where: { id } });
    // Seuls les critères d'une vue sont gardés, réécrits dans un ordre fixe.
    expect(vue).toMatchObject({ ecran: "CONTACTS", parametres: "q=dsi&statut=A_CONTACTER", archiveLe: null });

    attendreEchec(await renommerVueContacts(id, { nom: "Autre" }, contexteDUn(bm)));
    attendreEchec(await archiverVueContacts(id, contexteDUn(bm)));
    attendreReussite(await renommerVueContacts(id, { nom: `${nom} bis` }, contexteDUn(founder)));
    attendreReussite(await archiverVueContacts(id, contexteDUn(founder)));
    attendreEchec(await restaurerVueContacts(id, contexteDUn(bm)));
    attendreReussite(await restaurerVueContacts(id, contexteDUn(founder)));

    const journal = await db.journalModification.findMany({ where: { objet: "VUE_CONTACTS", objetId: id }, select: { action: true, champ: true } });
    expect(journal.map((l) => l.action).sort()).toEqual(["ARCHIVAGE", "CREATION", "MODIFICATION", "RESTAURATION"]);
    expect(journal.find((l) => l.action === "MODIFICATION")?.champ).toBe("nom");
  });

  it("rien en « voir comme », même pour un Founder qui regarde un Founder", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    const ctx = enVoirComme(contexteDUn(founder), autre.id);
    attendreEchec(await creerVueContacts({ nom: `Vue ${unique()}`, parametres: "q=a" }, ctx));
  });

  it("une vue ne se supprime pas par la porte des filtres du Mode appel, et n'y apparaît pas", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const nom = `Pas un filtre ${unique()}`;
    const { id } = attendreReussite(await creerVueContacts({ nom, parametres: "q=x" }, contexteDUn(founder)));
    attendreEchec(await supprimerFiltreProspection(id, contexteDUn(founder)));
    expect(await db.filtreProspection.findUnique({ where: { id } })).not.toBeNull();
    expect((await listerFiltresProspection(contexteDUn(founder))).some((f) => f.id === id)).toBe(false);
  });
});

describe("une vue partage des critères, jamais des contacts", () => {
  it("tout le monde la voit ; archivée, elle disparaît", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const nom = `Pour tous ${unique()}`;
    const { id } = attendreReussite(await creerVueContacts({ nom, parametres: "q=y" }, contexteDUn(founder)));
    expect((await listerVuesContacts(contexteDUn(bm))).some((v) => v.id === id)).toBe(true);
    attendreReussite(await archiverVueContacts(id, contexteDUn(founder)));
    expect((await listerVuesContacts(contexteDUn(bm))).some((v) => v.id === id)).toBe(false);
  });

  it("ouverte par un Business Manager, elle ne montre que son périmètre ; par un Founder, davantage", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const mot = `Cible${unique().replace(/\D/g, "")}`;
    const aMoi = await creerContact({ nom: `${mot} A`, proprietaireId: bm.id });
    const auCollegue = await creerContact({ nom: `${mot} B`, proprietaireId: collegue.id });
    const { id } = attendreReussite(await creerVueContacts({ nom: `Vue ${mot}`, parametres: `q=${mot}&societe=toutes` }, contexteDUn(founder)));
    const vue = await db.filtreProspection.findUniqueOrThrow({ where: { id } });

    // 18/12/2026 : le BM voit le contact de son collègue, mais GRISÉ, sans
    // coordonnées — la vue partage des critères, jamais des contacts.
    const { vue: _vue, ...filtres } = filtresContactsDeLAdresse(brutDeLaRequete(vue.parametres));
    const lignesBm = (await listerContacts({ ...filtres, page: 1, parPage: 100 }, contexteDUn(bm))).lignes;
    expect(lignesBm.find((l) => l.id === aMoi.id)?.grise).toBe(false);
    expect(lignesBm.find((l) => l.id === auCollegue.id)).toMatchObject({ grise: true, email: null });

    const vuParFounder = await ouvrirLaVue(vue.parametres, contexteDUn(founder));
    expect(vuParFounder).toEqual(expect.arrayContaining([aMoi.id, auCollegue.id]));
  });
});
