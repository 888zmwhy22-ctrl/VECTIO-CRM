/**
 * =============================================================================
 *  La répartition suit la CASCADE du périmètre (règles 15 et 29, 16/12/2026)
 * =============================================================================
 *  « Répartir », « Changer le BM d'une liste » et « Réattribuer les comptes »
 *  se décident sur la PERMISSION `REPARTIR_SES_COMPTES`, jamais sur le nom
 *  d'une habilitation, et ne confient rien qu'à une personne active DE SON
 *  ÉQUIPE — la même vérification qu'`attribuerComptes`. Un manager à qui l'on
 *  donne la permission répartit son équipe, sans une ligne de code de plus ;
 *  un Founder garde tout.
 * =============================================================================
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as parBm from "@/lib/services/listes-par-bm";
import * as repartition from "@/lib/services/repartition";
import * as reattribution from "@/lib/services/reattribution-comptes";
import { attendreReussite, contexteDuCodeAvec, contexteDUn, creerContact, creerUtilisateur, unique } from "../outils";

let numero = 700_000;
const telephone = () => `06 ${String((numero += 1)).padStart(8, "0").replace(/(\d{2})(?=\d)/g, "$1 ")}`;

/** Marc, manager à qui l'on DONNE la permission ; Tom, son N-1 ; Paul, un pair ; Fanny, Founder. */
async function equipe() {
  const fanny = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Fanny" });
  const marc = await creerUtilisateur("MANAGER", { prenom: "Marc" });
  const tom = await creerUtilisateur("MANAGER", { prenom: "Tom", responsableId: marc.id });
  const paul = await creerUtilisateur("MANAGER", { prenom: "Paul" });
  const m = contexteDUn(marc, contexteDuCodeAvec("MANAGER", "REPARTIR_SES_COMPTES"));
  return { fanny, marc, tom, paul, m, f: contexteDUn(fanny) };
}

describe("Répartir entre BM : seulement vers son équipe", () => {
  it("le manager répartit vers son N-1, il est refusé vers un pair, nommé", async () => {
    const { marc, tom, paul, m } = await equipe();
    const marque = `Casc${unique()}`;
    for (let i = 0; i < 3; i++) await creerContact({ nom: `${marque} ${i}`, telephone: telephone(), proprietaireId: marc.id });
    const entree = (bmIds: string[]) => ({ nom: `Rep ${marque}`, requete: `societe=mistral&q=${marque}&statut=A_CONTACTER`, bmIds, mode: "EGAL" });

    const refus = await repartition.apercuRepartition(entree([paul.id]), m);
    expect(refus.succes).toBe(false);
    if (!refus.succes) expect(refus.message).toContain("Paul Martin n'est pas dans votre équipe");
    expect((await repartition.executerRepartition(entree([tom.id, paul.id]), m)).succes).toBe(false);
    expect(await db.liste.count({ where: { repartition: `Rep ${marque}` } })).toBe(0);

    const bilan = attendreReussite(await repartition.executerRepartition(entree([tom.id]), m));
    expect(bilan.listes.map((l) => l.bmId)).toEqual([tom.id]);
    expect(bilan.parBm[0].contacts).toHaveLength(3);
  });

  it("les BM proposés à l'écran sont ceux de son équipe ; le Founder les a tous", async () => {
    const { marc, tom, paul, m, f } = await equipe();
    const ids = (r: Awaited<ReturnType<typeof repartition.tousLesBm>>) => (r.succes ? r.donnees.map((b) => b.id) : []);
    const duManager = ids(await repartition.tousLesBm(m));
    expect(duManager).toEqual(expect.arrayContaining([marc.id, tom.id]));
    expect(duManager).not.toContain(paul.id);
    const proposes = await repartition.bmsProposes("societe=mistral", m);
    expect(proposes.succes && proposes.donnees.some((b) => b.id === paul.id)).toBe(false);
    expect(ids(await repartition.tousLesBm(f))).toEqual(expect.arrayContaining([marc.id, tom.id, paul.id]));
  });
});

describe("Changer le BM d'une liste : seulement vers son équipe", () => {
  it("refusé vers un pair, nommé ; accepté vers son N-1 ; le menu ne propose que l'équipe", async () => {
    const { marc, tom, paul, m } = await equipe();
    const liste = await db.liste.create({ data: { nom: `Liste ${unique()}`, creeParId: marc.id, proprietaireId: marc.id } });

    const refus = await parBm.changerBmDeLaListe(liste.id, paul.id, m);
    expect(refus.succes).toBe(false);
    if (!refus.succes) expect(refus.message).toContain("Paul Martin n'est pas dans votre équipe");
    expect((await db.liste.findUniqueOrThrow({ where: { id: liste.id } })).proprietaireId).toBe(marc.id);

    attendreReussite(await parBm.changerBmDeLaListe(liste.id, tom.id, m));
    expect((await db.liste.findUniqueOrThrow({ where: { id: liste.id } })).proprietaireId).toBe(tom.id);

    const menu = await parBm.lireBmDeLaListe(liste.id, m);
    expect(menu.choix.map((c) => c.id)).toContain(tom.id);
    expect(menu.choix.map((c) => c.id)).not.toContain(paul.id);
  });

  it("un Founder garde tout : il confie une liste à n'importe quel BM", async () => {
    const { marc, paul, f } = await equipe();
    const liste = await db.liste.create({ data: { nom: `Liste ${unique()}`, creeParId: marc.id, proprietaireId: marc.id } });
    attendreReussite(await parBm.changerBmDeLaListe(liste.id, paul.id, f));
    expect((await db.liste.findUniqueOrThrow({ where: { id: liste.id } })).proprietaireId).toBe(paul.id);
    expect((await parBm.lireBmDeLaListe(liste.id, f)).choix.map((c) => c.id)).toContain(paul.id);
  });
});

describe("Réattribuer les comptes : seulement vers son équipe", () => {
  it("l'aperçu refuse un pair, nommé ; il réattribue vers son N-1 ; le Founder vers tous", async () => {
    const { marc, tom, paul, m, f } = await equipe();
    const marque = `Reat${unique()}`;
    const comptes = [];
    for (let i = 0; i < 2; i++) comptes.push(await db.compte.create({ data: { nom: `${marque} ${i}`, entite: "mistral", proprietaireId: marc.id } }));
    const entree = (bmIds: string[]) => ({ requete: `q=${marque}`, societe: "mistral", depuis: marc.id, bmIds });

    const refus = await reattribution.apercuReattribution(entree([paul.id]), m);
    expect(refus.succes).toBe(false);
    if (!refus.succes) expect(refus.message).toContain("Paul Martin n'est pas dans votre équipe");

    const bilan = attendreReussite(await reattribution.executerReattribution(entree([tom.id]), m));
    expect(bilan.refus).toEqual([]);
    expect(await db.compte.count({ where: { id: { in: comptes.map((c) => c.id) }, proprietaireId: tom.id } })).toBe(2);

    const founder = attendreReussite(await reattribution.apercuReattribution({ ...entree([paul.id]), depuis: tom.id }, f));
    expect(founder.parBm[0].bm.id).toBe(paul.id);
  });
});

describe("une seule écriture de la règle, aucune habilitation nommée", () => {
  const sansCommentaires = (chemin: string) =>
    readFileSync(chemin, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const FICHIERS = ["src/lib/services/listes-par-bm.ts", "src/lib/services/repartition.ts", "src/lib/services/reattribution-comptes.ts"];

  it("les trois gestes ne lisent ni le nom, ni le code, ni le verrou d'une habilitation", () => {
    for (const fichier of FICHIERS) {
      const code = sansCommentaires(fichier);
      expect(code, fichier).not.toMatch(/FOUNDER|COSMIC|"MANAGER"|ADMIN_CRM|habilitation\s*:\s*\{|verrouillee|habilitation\.(nom|code)/);
    }
  });

  it("la cascade n'est écrite qu'une fois : personne ne recopie `utilisateurIds.includes`", () => {
    for (const fichier of [...FICHIERS, "src/lib/services/comptes.ts"]) {
      expect(sansCommentaires(fichier), fichier).not.toMatch(/utilisateurIds\.includes/);
    }
  });
});
