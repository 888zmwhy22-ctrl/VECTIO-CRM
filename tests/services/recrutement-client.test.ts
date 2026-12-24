/**
 * =============================================================================
 *  Recrutement chez un client et mail no go (23/12/2026, décision de Louis)
 * =============================================================================
 *  Un recrutement chez un client n'est ni un besoin ni un positionnement : sa
 *  victoire ne crée aucune mission, fait passer le candidat « Recruté chez le
 *  client », et son fee (salaire × %) s'ajoute au CA du PORTEUR dans une source
 *  DISTINCTE — jamais dans le CA des missions, jamais dans les factures. Aucun
 *  compteur ne lit la table : seuls les fichiers nommés ici y touchent.
 *
 *  Le mail no go se compose (`mailto:`), le CRM n'envoie rien ; ses modèles se
 *  gèrent par `GERER_MODELES_MAILS`, et « marqué envoyé » laisse une trace.
 * =============================================================================
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  abandonnerRecrutementClient,
  conclureRecrutementClient,
  creerRecrutementClient,
  lireMentionsRecrutement,
  lireRecrutementClient,
  listerRecrutementsClients,
  modifierRecrutementClient,
} from "@/lib/services/recrutements-clients";
import { lireCaEstime, lireChiffresFinanciers, SANS_ACTIVITE } from "@/lib/services/pilotage";
import { changerStatutCandidat } from "@/lib/services/candidats";
import {
  archiverModeleMailNoGo,
  creerModeleMailNoGo,
  lireMailNoGoDuCandidat,
  ecarterEtRepondre,
  tracerMailNoGoOuvert,
  modifierModeleMailNoGo,
} from "@/lib/services/mails-no-go";
import { caRecrutement, feeDuRecrutement } from "@/lib/recrutements-clients";
import { lienMailNoGo, remplirVariables } from "@/lib/mail-no-go";
import { schemaConclusionRecrutementClient } from "@/lib/validations";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerCompte, creerContact, creerUtilisateur, unique } from "../outils";

const MAINTENANT = new Date("2026-12-23T10:00:00");
const ANNEE = { du: new Date("2026-01-01T00:00:00"), au: new Date("2026-12-31T23:59:59") };

async function unRecrutement() {
  const porteur = await creerUtilisateur("MANAGER");
  const contexte = contexteDUn(porteur);
  const compte = await creerCompte(`Client ${unique()}`);
  await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: porteur.id, entite: "mistral" } });
  const contact = await creerContact({ compteId: compte.id, proprietaireId: porteur.id, prenom: "Inès", nom: "Garnier" });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "EN_PROCESS", etape: "EC1", prenom: "Hugo", nom: "Lemaire" });
  const { id } = attendreReussite(
    await creerRecrutementClient(
      { compteId: compte.id, contactId: contact.id, poste: "Responsable data", candidatId: candidat.id, fourchetteMinCentimes: "5500000", fourchetteMaxCentimes: "6500000" },
      contexte,
    ),
  );
  return { porteur, contexte, compte, contact, candidat, id };
}

describe("le fee, un calcul pur", () => {
  it("salaire × pourcentage en centièmes, un seul arrondi, rien sans les deux", () => {
    expect(feeDuRecrutement(6_000_000, 2000)).toBe(1_200_000);
    expect(feeDuRecrutement(5_533_333, 1850)).toBe(1_023_667);
    expect(feeDuRecrutement(null, 2000)).toBeNull();
    expect(caRecrutement([
      { statut: "RECRUTE", salaireRecruteCentimes: 6_000_000, pourcentageFeesCentiemes: 2000 },
      { statut: "EN_COURS", salaireRecruteCentimes: 6_000_000, pourcentageFeesCentiemes: 2000 },
      { statut: "ABANDONNE", salaireRecruteCentimes: 6_000_000, pourcentageFeesCentiemes: 2000 },
    ])).toEqual({ centimes: 1_200_000, nombre: 1 });
  });

  it("« 18,5 » se lit 1850 centièmes ; 0 et plus de 100 sont refusés", () => {
    const lu = schemaConclusionRecrutementClient.parse({ salaireRecruteCentimes: "6000000", pourcentageFeesCentiemes: "18,5" });
    expect(lu.pourcentageFeesCentiemes).toBe(1850);
    expect(schemaConclusionRecrutementClient.safeParse({ salaireRecruteCentimes: "6000000", pourcentageFeesCentiemes: "0" }).success).toBe(false);
    expect(schemaConclusionRecrutementClient.safeParse({ salaireRecruteCentimes: "6000000", pourcentageFeesCentiemes: "120" }).success).toBe(false);
  });
});

describe("recrutement chez un client", () => {
  it("naît en cours, journalisé, porté par qui le crée, dans sa société", async () => {
    const { porteur, contexte, id } = await unRecrutement();
    const lu = attendreReussite(await lireRecrutementClient(id, contexte));
    expect(lu.statut).toBe("EN_COURS");
    expect(lu.proprietaireId).toBe(porteur.id);
    expect(lu.feeCentimes).toBeNull();
    expect(await db.journalModification.count({ where: { objet: "RECRUTEMENT_CLIENT", objetId: id, action: "CREATION" } })).toBe(1);
  });

  it("la victoire ne crée AUCUNE mission, fait passer le candidat « Recruté chez le client », et le fee s'ajoute au CA du porteur, à part", async () => {
    const { contexte, candidat, compte, id } = await unRecrutement();
    const missionsAvant = await db.mission.count();
    const avant = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexte, MAINTENANT, SANS_ACTIVITE);

    const conclu = attendreReussite(
      await conclureRecrutementClient(id, { salaireRecruteCentimes: "6000000", pourcentageFeesCentiemes: "20", recruteLe: "2026-12-20" }, contexte, MAINTENANT),
    );
    expect(conclu.feeCentimes).toBe(1_200_000);
    expect(await db.mission.count()).toBe(missionsAvant);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).statut).toBe("RECRUTE_CLIENT");

    const apres = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexte, MAINTENANT, SANS_ACTIVITE);
    expect(apres.caRecrutementCentimes - avant.caRecrutementCentimes).toBe(1_200_000);
    expect(apres.recrutementsConclus - avant.recrutementsConclus).toBe(1);
    // Une source DISTINCTE : rien ne bouge dans le CA des missions ni des factures.
    expect(apres.caRealiseCentimes).toBe(avant.caRealiseCentimes);
    expect(apres.caFactureHtCentimes).toBe(avant.caFactureHtCentimes);
    expect(apres.caPrevisionnelCentimes).toBe(avant.caPrevisionnelCentimes);
    expect(await db.factureClient.count({ where: { compteId: compte.id } })).toBe(0);

    const estime = attendreReussite(await lireCaEstime({ annee: 2026 }, contexte, MAINTENANT));
    expect(estime.caRecrutementCentimes).toBeGreaterThanOrEqual(1_200_000);

    // Une fois conclu, il ne se corrige plus, ni ne s'abandonne.
    attendreEchec(await modifierRecrutementClient(id, { poste: "Autre" }, contexte));
    attendreEchec(await abandonnerRecrutementClient(id, {}, contexte));
  });

  it("le fee n'est QU'AU porteur : un BM d'une autre branche ne le compte pas et ne voit pas le recrutement", async () => {
    const { id, contexte } = await unRecrutement();
    attendreReussite(await conclureRecrutementClient(id, { salaireRecruteCentimes: "5000000", pourcentageFeesCentiemes: "20" }, contexte, MAINTENANT));
    const voisin = await creerUtilisateur("MANAGER");
    const contexteVoisin = contexteDUn(voisin);
    const chiffres = await lireChiffresFinanciers({ portee: "groupe", ...ANNEE }, contexteVoisin, MAINTENANT, SANS_ACTIVITE);
    expect(chiffres.caRecrutementCentimes).toBe(0);
    attendreEchec(await lireRecrutementClient(id, contexteVoisin));
    expect((await listerRecrutementsClients({}, contexteVoisin)).some((l) => l.id === id)).toBe(false);
  });

  it("conclure exige le candidat, refuse une date future, et rien ne s'écrit en « voir comme »", async () => {
    const { porteur, contexte, compte } = await unRecrutement();
    const sansCandidat = attendreReussite(await creerRecrutementClient({ compteId: compte.id, poste: "Chef de projet" }, contexte));
    attendreEchec(await conclureRecrutementClient(sansCandidat.id, { salaireRecruteCentimes: "5000000", pourcentageFeesCentiemes: "20" }, contexte, MAINTENANT));
    const { id } = await unRecrutement();
    attendreEchec(await conclureRecrutementClient(id, { salaireRecruteCentimes: "5000000", pourcentageFeesCentiemes: "20", recruteLe: "2027-01-10" }, contexte, MAINTENANT));
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(await modifierRecrutementClient(sansCandidat.id, { etape: "ENTRETIEN" }, contexteDUn(porteur, { observateur: { id: observateur.id, prenom: "O", nom: "B" } } as never)));
  });

  it("« Recruté chez le client » ne se pose jamais à la main", async () => {
    const { contexte, candidat } = await unRecrutement();
    const refus = attendreEchec(await changerStatutCandidat(candidat.id, { statut: "RECRUTE_CLIENT" }, contexte));
    expect(refus.message).toMatch(/concluant le recrutement/);
  });

  it("la mention : « recruté par » le contact, sans chiffre, sur le client et le candidat", async () => {
    const { contexte, compte, candidat, id } = await unRecrutement();
    attendreReussite(await conclureRecrutementClient(id, { salaireRecruteCentimes: "5000000", pourcentageFeesCentiemes: "15" }, contexte, MAINTENANT));
    const surLeClient = await lireMentionsRecrutement({ compteId: compte.id }, contexte);
    expect(surLeClient).toHaveLength(1);
    expect(surLeClient[0]).toMatchObject({ statut: "RECRUTE", candidat: "Hugo Lemaire", recrutePar: "Inès Garnier" });
    expect(JSON.stringify(surLeClient)).not.toMatch(/salaire|fee|5000000/i);
    expect(await lireMentionsRecrutement({ candidatId: candidat.id }, contexte)).toHaveLength(1);
  });
});

describe("zéro statistique, par construction", () => {
  it("seuls les fichiers nommés lisent la table des recrutements chez un client", () => {
    const PERMIS = new Set([
      "src/lib/services/recrutements-clients.ts",
      // Le CA recrutement, une source distincte (règle 21).
      "src/lib/services/pilotage.ts",
      // Le journal (qui voit), le départ d'un utilisateur, le RGPD.
      "src/lib/services/journal.ts",
      "src/lib/services/depart-utilisateur.ts",
      "src/lib/services/rgpd-candidats.ts",
      "src/lib/services/export-personne.ts",
    ]);
    const lecteurs: string[] = [];
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) {
          if (nom !== "generated") parcourir(chemin);
        } else if (/\.(ts|tsx)$/.test(nom) && /\brecrutementClient\b/.test(readFileSync(chemin, "utf8"))) {
          lecteurs.push(chemin);
        }
      }
    };
    parcourir("src");
    expect(lecteurs.filter((chemin) => !PERMIS.has(chemin))).toEqual([]);
  });
});

describe("mail no go", () => {
  it("compose un mailto encodé, variables remplies (avec ou sans accent)", () => {
    const valeurs = { prenom: "Léa", poste: "Data engineer", entreprise: "Mistral" };
    expect(remplirVariables("Bonjour {prénom}, {Prenom} — {poste} chez {entreprise} {inconnue}", valeurs)).toBe(
      "Bonjour Léa, Léa — Data engineer chez Mistral {inconnue}",
    );
    const lien = lienMailNoGo("lea@exemple.fr", { objet: "Votre candidature : {poste}", corps: "Bonjour {prénom},\nMerci." }, valeurs);
    expect(lien).toBe(
      "mailto:lea@exemple.fr?subject=Votre%20candidature%20%3A%20Data%20engineer&body=Bonjour%20L%C3%A9a%2C%0D%0AMerci.",
    );
  });

  it("les modèles se gèrent par les Founders, journalisés ; un BM est refusé", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    attendreEchec(await creerModeleMailNoGo({ nom: "X", objet: "Y", corps: "Z" }, contexteDUn(bm)));
    const { id } = attendreReussite(await creerModeleMailNoGo({ nom: `Après EC1 ${unique()}`, objet: "Votre candidature", corps: "Bonjour {prénom}" }, contexteDUn(founder)));
    attendreReussite(await modifierModeleMailNoGo(id, { nom: "Après EC1", objet: "Votre candidature au poste de {poste}", corps: "Bonjour {prénom}" }, contexteDUn(founder)));
    attendreReussite(await archiverModeleMailNoGo(id, true, contexteDUn(founder)));
    expect(await db.journalModification.count({ where: { objet: "MODELE_MAIL_NO_GO", objetId: id } })).toBeGreaterThanOrEqual(3);
    attendreReussite(await archiverModeleMailNoGo(id, false, contexteDUn(founder)));
  });

  it("ouvrir le mail d'un candidat en no go pose seul la trace « ouvert », journalisée", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const porteur = await creerUtilisateur("MANAGER");
    const { id: modeleId } = attendreReussite(
      await creerModeleMailNoGo({ nom: `Modèle ${unique()}`, objet: "Candidature {poste}", corps: "Bonjour {prénom}" }, contexteDUn(founder)),
    );
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "EN_PROCESS", prenom: "Léa", email: `lea.${unique()}@exemple.fr` });
    const contexte = contexteDUn(porteur);
    expect((await lireMailNoGoDuCandidat(candidat.id, contexte))?.ecarte).toBe(false);
    attendreEchec(await tracerMailNoGoOuvert(candidat.id, modeleId, contexte, MAINTENANT));

    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "ECARTE" } });
    const mail = await lireMailNoGoDuCandidat(candidat.id, contexte);
    expect(mail?.ecarte).toBe(true);
    expect(mail?.modeles.every((m) => m.lien?.startsWith(`mailto:${candidat.email}?subject=`))).toBe(true);

    const { lien } = attendreReussite(await tracerMailNoGoOuvert(candidat.id, modeleId, contexte, MAINTENANT));
    expect(lien.startsWith(`mailto:${candidat.email}?subject=`)).toBe(true);
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.mailNoGoEnvoyeLe).toEqual(MAINTENANT);
    expect(relu.mailNoGoEnvoyeParId).toBe(porteur.id);
    expect(await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "mailNoGoEnvoyeLe" } })).toBe(1);
  });

  it("« Écarter et répondre » écarte par le chemin ordinaire puis ouvre le mail, en un geste", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const porteur = await creerUtilisateur("MANAGER");
    const { id: modeleId } = attendreReussite(
      await creerModeleMailNoGo({ nom: `Modèle ${unique()}`, objet: "Candidature", corps: "Bonjour {prénom}" }, contexteDUn(founder)),
    );
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "EN_PROCESS", prenom: "Léa", email: `lea.${unique()}@exemple.fr` });
    const { lien } = attendreReussite(await ecarterEtRepondre(candidat.id, modeleId, contexteDUn(porteur), MAINTENANT));
    expect(lien.startsWith(`mailto:${candidat.email}`)).toBe(true);
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.statut).toBe("ECARTE");
    expect(relu.mailNoGoEnvoyeLe).toEqual(MAINTENANT);
    const journal = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id }, select: { champ: true } });
    expect(journal.map((l) => l.champ)).toEqual(expect.arrayContaining(["statut", "mailNoGoEnvoyeLe"]));
    // Déjà écarté : le geste se refuse, la carte « Ouvrir le mail » prend le relais.
    attendreEchec(await ecarterEtRepondre(candidat.id, modeleId, contexteDUn(porteur), MAINTENANT));
  });

  it("sans adresse, sans modèle choisi ou en « voir comme » : rien ne s'écrit", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const porteur = await creerUtilisateur("MANAGER");
    const { id: modeleId } = attendreReussite(
      await creerModeleMailNoGo({ nom: `Modèle ${unique()}`, objet: "Candidature", corps: "Bonjour" }, contexteDUn(founder)),
    );
    const sansEmail = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "EN_PROCESS", prenom: "Léa" });
    attendreEchec(await ecarterEtRepondre(sansEmail.id, modeleId, contexteDUn(porteur), MAINTENANT));
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "EN_PROCESS", prenom: "Léa", email: `lea.${unique()}@exemple.fr` });
    attendreEchec(await ecarterEtRepondre(candidat.id, "", contexteDUn(porteur), MAINTENANT));
    const observe = contexteDUn(porteur, { observateur: { utilisateurId: founder.id, prenom: "F", nom: "O", depuisLe: MAINTENANT } as never });
    attendreEchec(await ecarterEtRepondre(candidat.id, modeleId, observe, MAINTENANT));
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "ECARTE" } });
    attendreEchec(await tracerMailNoGoOuvert(candidat.id, modeleId, observe, MAINTENANT));
    for (const id of [sansEmail.id, candidat.id]) {
      const relu = await db.candidat.findUniqueOrThrow({ where: { id } });
      expect(relu.mailNoGoEnvoyeLe).toBeNull();
    }
    expect((await db.candidat.findUniqueOrThrow({ where: { id: sansEmail.id } })).statut).toBe("EN_PROCESS");
  });
});
