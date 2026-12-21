/**
 * =============================================================================
 *  Recherche « Prénom Nom » : chaque mot dans au moins un champ (21/12/2026)
 * =============================================================================
 *  Avant, la saisie ENTIÈRE était cherchée dans chaque champ : « Jean Dupont »
 *  ne trouvait rien, ni le prénom ni le nom ne contenant les deux mots. Le
 *  même jeu de quatre cas, sur chaque recherche corrigée :
 *    - « Prénom Nom » et « Nom Prénom » trouvent la fiche ;
 *    - un seul mot la trouve toujours ;
 *    - un mot absent partout l'exclut.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT } from "@/lib/filtres-prospection";
import * as candidats from "@/lib/services/candidats";
import * as consultants from "@/lib/services/consultants";
import * as listes from "@/lib/services/listes";
import * as missions from "@/lib/services/missions";
import { selectionnerProspects } from "@/lib/services/prospection";
import { listerUtilisateurs } from "@/lib/services/utilisateurs";
import { rechercheMultiMots } from "@/lib/utils";
import {
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
  unique,
} from "../outils";

/** Un prénom et un nom inventés, uniques à l'essai, que rien d'autre ne porte. */
function identite() {
  const u = unique().replace(/[0-9]/g, "x");
  return { prenom: `Prenomq${u}`, nom: `Nomq${u}` };
}

/** Les quatre saisies du jeu commun, et ce qu'elles doivent rendre. */
function saisies({ prenom, nom }: { prenom: string; nom: string }) {
  return [
    { saisie: `${prenom} ${nom}`, trouve: true },
    { saisie: `  ${nom}   ${prenom.toLowerCase()} `, trouve: true },
    { saisie: nom.toUpperCase(), trouve: true },
    { saisie: `${prenom} Absentissime`, trouve: false },
  ];
}

describe("rechercheMultiMots, le helper", () => {
  it("un ET sur les mots, un OU sur les champs ; rien quand la saisie est vide", () => {
    expect(rechercheMultiMots("  ", (mot) => [{ nom: mot }])).toEqual({});
    expect(rechercheMultiMots(null, (mot) => [{ nom: mot }])).toEqual({});
    expect(rechercheMultiMots(" Jean  Dupont ", (mot) => [{ prenom: mot }, { nom: mot }])).toEqual({
      AND: [{ OR: [{ prenom: "Jean" }, { nom: "Jean" }] }, { OR: [{ prenom: "Dupont" }, { nom: "Dupont" }] }],
    });
  });
});

describe("chaque recherche par nom trouve « Prénom Nom », dans les deux ordres", () => {
  it("Candidats (listerCandidats)", async () => {
    const qui = identite();
    const fiche = await creerCandidatEnBase(qui);
    for (const { saisie, trouve } of saisies(qui)) {
      const ids = (await candidats.listerCandidats({ statut: null, recherche: saisie }, contexteDe(null))).lignes.map((l) => l.id);
      expect(ids.includes(fiche.id), saisie).toBe(trouve);
    }
  });

  it("Consultants (listerConsultants)", async () => {
    const qui = identite();
    const fiche = await creerCandidatEnBase({ ...qui, statut: "CONSULTANT" });
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    for (const { saisie, trouve } of saisies(qui)) {
      const ids = (await consultants.listerConsultants({ recherche: saisie }, contexteDUn(moi))).map((l) => l.id);
      expect(ids.includes(fiche.id), saisie).toBe(trouve);
    }
  });

  it("Mode appel, recherche libre (selectionnerProspects)", async () => {
    const qui = identite();
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Entreprise ${unique()}`);
    const contact = await creerContact({ ...qui, proprietaireId: moi.id, compteId: compte.id, telephone: "0612345678" });
    for (const { saisie, trouve } of saisies(qui)) {
      const selection = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, statut: "TOUS", recherche: saisie }, contexteDUn(moi));
      expect(selection.ordre.includes(contact.id), saisie).toBe(trouve);
    }
  });

  it("Membres d'une liste (lireFicheListe)", async () => {
    const qui = identite();
    const moi = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ ...qui, proprietaireId: moi.id });
    const liste = await db.liste.create({ data: { nom: `Liste ${unique()}` } });
    await db.contactDansListe.create({ data: { contactId: contact.id, listeId: liste.id } });
    for (const { saisie, trouve } of saisies(qui)) {
      const fiche = attendreReussite(await listes.lireFicheListe(liste.id, { recherche: saisie }, contexteDUn(moi)));
      expect(fiche.lignes.some((l) => l.contact.id === contact.id), saisie).toBe(trouve);
    }
  });

  it("Missions, par le nom du consultant (listerMissions)", async () => {
    const qui = identite();
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Client ${unique()}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: moi.id });
    const candidat = await creerCandidatEnBase(qui);
    const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: moi.id });
    for (const { saisie, trouve } of saisies(qui)) {
      const ids = (await missions.listerMissions({ portee: "mistral", recherche: saisie }, contexteDUn(moi))).map((m) => m.id);
      expect(ids.includes(mission.id), saisie).toBe(trouve);
    }
  });

  it("Administration › Utilisateurs (listerUtilisateurs)", async () => {
    const qui = identite();
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER", qui);
    for (const { saisie, trouve } of saisies(qui)) {
      const ids = attendreReussite(await listerUtilisateurs(contexteDUn(admin), { recherche: saisie })).map((u) => u.id);
      expect(ids.includes(cible.id), saisie).toBe(trouve);
    }
  });
});
