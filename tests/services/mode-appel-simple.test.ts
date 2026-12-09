/**
 * =============================================================================
 *  Le mode appel « simple comme un fichier Excel » (09/12/2026)
 * =============================================================================
 *  Ce que Louis a demandé, et ce qui était cassé dans les filtres :
 *    · « À appeler » : Aujourd'hui (relances du jour + jamais appelés), À
 *      relancer, Tous — et les anciennes valeurs se relisent ;
 *    · l'ordre : relances du jour, puis jamais appelés, puis les autres,
 *      QUELLE QUE SOIT L'ENTREPRISE (regroupé par compte, une relance du jour
 *      passait derrière les jamais appelés du compte précédent) ;
 *    · la recherche couvre le métier (département) et le secteur ;
 *    · un filtre enregistré « Mes contacts » s'enregistre « moi », jamais
 *      l'identifiant de son auteur ;
 *    · la liste de la session : une ligne par personne, les appelés du jour
 *      en fin, grisés avec leur résultat ;
 *    · la note rapide va dans l'appel, la date de relance vaut pour tout
 *      résultat sauf « Pas intéressé ».
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  brutDe,
  FILTRES_PAR_DEFAUT,
  filtresCachesActifs,
  lireFiltresBase,
  versRequete,
  type FiltresBase,
} from "@/lib/filtres-prospection";
import * as appels from "@/lib/services/appels";
import * as filtresEnregistres from "@/lib/services/filtres-prospection";
import * as prospection from "@/lib/services/prospection";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 10, 12, 10, 0);

function filtres(surcharge: Partial<FiltresBase> = {}): FiltresBase {
  return { ...FILTRES_PAR_DEFAUT, ...surcharge };
}

describe("« À appeler » : trois boutons, et les anciennes valeurs se relisent", () => {
  it("le défaut est « Tous » (09/12/2026), et un ancien filtre s'ouvre sur son bouton", () => {
    expect(FILTRES_PAR_DEFAUT.statut).toBe("TOUS");
    expect(lireFiltresBase({ statut: "A_APPELER_ET_RAPPELER" }).statut).toBe("AUJOURDHUI");
    expect(lireFiltresBase({ statut: "A_APPELER" }).statut).toBe("AUJOURDHUI");
    expect(lireFiltresBase({ statut: "A_RAPPELER" }).statut).toBe("A_RELANCER");
    expect(lireFiltresBase({ statut: "TOUS" }).statut).toBe("TOUS");
    // Réécrit, un ancien filtre prend la valeur d'aujourd'hui.
    expect(versRequete(lireFiltresBase({ statut: "A_RAPPELER" }))).toBe("statut=A_RELANCER");
  });

  it("« Plus de filtres » compte ce qu'il cache, jamais la liste, « À appeler » ni la recherche", () => {
    expect(filtresCachesActifs(FILTRES_PAR_DEFAUT)).toBe(0);
    expect(filtresCachesActifs(filtres({ listeId: "x", statut: "TOUS", recherche: "data" }))).toBe(0);
    expect(filtresCachesActifs(filtres({ metiers: ["DSI"], localisation: "Lyon", porteurId: "moi" }))).toBe(3);
  });
});

describe("l'ordre d'appel, à plat", () => {
  it("les relances du jour d'abord, puis les jamais appelés, puis les autres — quelle que soit l'entreprise", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const a = await creerCompte("Aaa Industrie");
    const b = await creerCompte("Bbb Services");
    const neufA = await creerContact({ compteId: a.id, proprietaireId: manager.id, nom: "Neuf", telephone: "01" });
    const relanceB = await creerContact({ compteId: b.id, proprietaireId: manager.id, nom: "Relance", statut: "NRP", telephone: "02" });
    // Chez B aussi : regroupé, B passait en entier (relance PUIS essayé)
    // avant le jamais appelé de A.
    const essaye = await creerContact({
      compteId: b.id,
      proprietaireId: manager.id,
      nom: "Essayé",
      statut: "NRP",
      telephone: "03",
      dernierContactLe: new Date(2026, 10, 5),
    });
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: new Date(2026, 10, 12, 9), contactId: relanceB.id } });
    const ctx = contexteDUn(manager);

    const aujourdhui = await prospection.selectionnerProspects(filtres({ statut: "AUJOURDHUI" }), ctx, { maintenant: MAINTENANT });
    expect(aujourdhui.ordre).toEqual([relanceB.id, neufA.id]);

    const tous = await prospection.selectionnerProspects(filtres({ statut: "TOUS" }), ctx, { maintenant: MAINTENANT });
    expect(tous.ordre).toEqual([relanceB.id, neufA.id, essaye.id]);

    // « À relancer » : ceux qu'on a déjà essayés, pas le jamais appelé.
    const aRelancer = await prospection.selectionnerProspects(filtres({ statut: "A_RELANCER" }), ctx, { maintenant: MAINTENANT });
    expect(new Set(aRelancer.ordre)).toEqual(new Set([relanceB.id, essaye.id]));
  });
});

describe("la recherche libre", () => {
  it("couvre le métier (département) et le secteur de l'entreprise", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const compte = await creerCompte("Hélios");
    await db.compte.update({ where: { id: compte.id }, data: { secteur: "Assurance" } });
    const parMetier = await creerContact({ compteId: (await creerCompte("Autre")).id, proprietaireId: manager.id, nom: "Métier" });
    await db.contact.update({ where: { id: parMetier.id }, data: { departement: "Direction Juridique" } });
    const parSecteur = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Secteur" });
    const ctx = contexteDUn(manager);

    const juridique = await prospection.selectionnerProspects(filtres({ statut: "TOUS", recherche: "juridique" }), ctx, { maintenant: MAINTENANT });
    expect(juridique.ordre).toEqual([parMetier.id]);
    const assurance = await prospection.selectionnerProspects(filtres({ statut: "TOUS", recherche: "assurance" }), ctx, { maintenant: MAINTENANT });
    expect(assurance.ordre).toEqual([parSecteur.id]);
  });
});

describe("un filtre enregistré « Mes contacts »", () => {
  it("s'enregistre « moi » : ouvert par un collègue, il montre SES contacts", async () => {
    const auteur = await creerUtilisateur("MANAGER", { prenom: "Auteur" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Collègue" });
    const compte = await creerCompte("Partagé");
    await creerContact({ compteId: compte.id, proprietaireId: auteur.id, nom: "DeLAuteur" });
    const sien = await creerContact({ compteId: compte.id, proprietaireId: collegue.id, nom: "DuCollegue" });

    const cree = attendreReussite(
      await filtresEnregistres.enregistrerFiltreProspection(
        { nom: "Mes contacts", parametres: `porteur=${auteur.id}&statut=TOUS`, partage: "SOCIETES" },
        contexteDUn(auteur),
      ),
    );
    const enregistre = await db.filtreProspection.findUniqueOrThrow({ where: { id: cree.id } });
    // « Tous » est le défaut depuis le 09/12/2026 : il ne s'écrit plus.
    expect(enregistre.parametres).toBe("porteur=moi");

    // La page remplace « moi » par qui l'ouvre.
    const lus = lireFiltresBase(brutDe(new URLSearchParams(enregistre.parametres)));
    const pourLeCollegue = await prospection.selectionnerProspects(
      { ...lus, porteurId: collegue.id },
      contexteDUn(collegue),
      { maintenant: MAINTENANT },
    );
    expect(pourLeCollegue.ordre).toEqual([sien.id]);
  });
});

describe("la liste de la session", () => {
  it("une ligne par personne, les appelés du jour en fin avec leur résultat, et la note dans l'appel", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const compte = await creerCompte("Orion");
    const alpha = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Alpha", telephone: "01 02", intitulePoste: "DSI" });
    const beta = await creerContact({ compteId: compte.id, proprietaireId: manager.id, nom: "Beta", telephone: "01 03" });
    const ctx = contexteDUn(manager);

    attendreReussite(
      await appels.enregistrerResultatAppel(
        { contactId: alpha.id, issue: "REPONDEUR", note: "Messagerie pleine", rappelLe: "2099-01-05T09:30" },
        ctx,
      ),
    );

    // Une session commencée APRÈS l'appel (un filtre changé) le garde grisé :
    // c'est la journée qui compte, pas l'heure de la session.
    const debut = new Date(Date.now() + 1000);
    const session = await prospection.lireSessionAppel(filtres(), { debut }, ctx);
    expect(session.lignes.map((l) => l.id)).toEqual([beta.id, alpha.id]);
    const ligneAlpha = session.lignes.find((l) => l.id === alpha.id)!;
    expect(ligneAlpha).toMatchObject({
      appeleAujourdhui: "REPONDEUR",
      dernierResultat: "REPONDEUR",
      tentatives: 1,
      poste: "DSI",
      entreprise: "Orion",
      telephone: "01 02",
    });
    expect(ligneAlpha.relanceLe).not.toBeNull();
    expect(session.lignes.find((l) => l.id === beta.id)).toMatchObject({ appeleAujourdhui: null, tentatives: 0 });

    const appel = await db.activite.findFirstOrThrow({ where: { contactId: alpha.id, type: "APPEL" } });
    expect(appel.compteRendu).toBe("Messagerie pleine");
  });

  it("« Pas intéressé » ne pose aucune relance, même datée", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ compteId: (await creerCompte("Non")).id, proprietaireId: manager.id });
    const resultat = attendreReussite(
      await appels.enregistrerResultatAppel(
        { contactId: contact.id, issue: "PAS_INTERESSE", rappelLe: "2026-11-20T09:30" },
        contexteDUn(manager),
        MAINTENANT,
      ),
    );
    expect(resultat.relanceId ?? null).toBeNull();
    expect(await db.tache.count({ where: { contactId: contact.id } })).toBe(0);
  });
});
