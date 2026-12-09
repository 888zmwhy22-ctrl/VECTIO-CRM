/**
 * =============================================================================
 *  Admin CRM et le compte créateur protégé (09/12/2026, passation 5.3 et 5.4)
 * =============================================================================
 *  Chaque règle dans les deux sens : le geste refusé à qui ne doit pas le
 *  faire, puis réussi par qui le peut — sans quoi un refus « toujours » ne
 *  prouverait rien.
 *
 *  LA MARQUE DE CRÉATEUR EST UNIQUE EN BASE (index partiel) : ce fichier est le
 *  seul de la suite à la poser, et l'efface avant chaque test.
 * =============================================================================
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { TOUTES_LES_PERMISSIONS, estPermission } from "@/lib/permissions";
import {
  libelleDAttribution,
  nomDHabilitationAffiche,
  etoileVisible,
} from "@/lib/habilitations-affichage";
import {
  inviterUtilisateur,
  leverProtectionCreateur,
  modifierUtilisateur,
  remettreProtectionCreateur,
} from "@/lib/services/utilisateurs";
import {
  changerArchivageHabilitation,
  dupliquerHabilitation,
  listerHabilitations,
  modifierHabilitation,
} from "@/lib/services/habilitations";
import { organiserDepart, supprimerUtilisateur } from "@/lib/services/depart-utilisateur";
import { anonymiserUtilisateur } from "@/lib/services/rgpd-utilisateurs";
import { rattacherUtilisateur } from "@/lib/services/agences";
import { rattacherAuxSocietes } from "@/lib/services/societes";
import { reattribuerPortefeuille } from "@/lib/services/perimetre";
import { commencerConsultation, listerObservables } from "@/lib/services/voir-comme";
import { gererLeCompteCreateurEnBase } from "@/lib/services/premier-acces";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const MESSAGE_CREATEUR = "Ce compte est celui du créateur du CRM : lui seul peut le modifier.";
const MESSAGE_ADMIN = "Seul le créateur du CRM attribue, modifie ou retire Admin CRM.";
const nom = (fiche: { prenom: string; nom: string }) => `${fiche.prenom} ${fiche.nom}`;

async function habilitation(code: string) {
  return db.habilitation.findUniqueOrThrow({ where: { code }, include: { permissions: true } });
}

/** Le créateur : un COSMIC FOUNDER qui porte la marque. */
async function creerLeCreateur(prenom = "Louis") {
  const fiche = await creerUtilisateur("COSMIC_FOUNDER", { prenom });
  await db.utilisateur.update({ where: { id: fiche.id }, data: { createurDuCrm: true } });
  return fiche;
}

beforeEach(async () => {
  await db.utilisateur.updateMany({ where: { createurDuCrm: true }, data: { createurDuCrm: false } });
});

describe("Admin CRM : l'habilitation", () => {
  it("porte TOUT le catalogue des permissions, livrée comme en base", async () => {
    const livree = HABILITATIONS_INITIALES.find((h) => h.code === "ADMIN_CRM");
    expect(livree).toBeDefined();
    expect([...livree!.permissions].sort()).toEqual([...TOUTES_LES_PERMISSIONS].sort());
    expect(livree!.verrouillee).toBe(false);

    const enBase = await db.habilitation.findUniqueOrThrow({
      where: { code: "ADMIN_CRM" },
      include: { permissions: true },
    });
    expect(enBase.permissions.map((p) => p.permission).sort()).toEqual([...TOUTES_LES_PERMISSIONS].sort());
    expect(enBase.verrouillee).toBe(false);
  });

  it("n'est pas rattachée au Groupe d'office", async () => {
    const admin = await creerUtilisateur("ADMIN_CRM");
    const societes = await db.utilisateurSociete.findMany({ where: { utilisateurId: admin.id } });
    expect(societes.map((s) => s.societeCode)).not.toContain("groupe");
  });
});

describe("Voie A : « Founder » à la lecture, COSMIC FOUNDER en base", () => {
  it("le nom d'affichage, et les deux noms là où l'on attribue", async () => {
    const cosmic = await habilitation("COSMIC_FOUNDER");
    expect(cosmic.nom).toBe("COSMIC FOUNDER");
    expect(nomDHabilitationAffiche(cosmic)).toBe("Founder");
    expect(libelleDAttribution(cosmic)).toBe("Founder — COSMIC FOUNDER");
    const founder = await habilitation("FOUNDER");
    expect(libelleDAttribution(founder)).toBe(founder.nom);
  });

  it("l'étoile se voit avec « gérer les utilisateurs », jamais sans", () => {
    expect(etoileVisible(contexteDUn({ id: "x", code: "COSMIC_FOUNDER" }))).toBe(true);
    expect(etoileVisible(contexteDUn({ id: "x", code: "ADMIN_CRM" }))).toBe(true);
    expect(etoileVisible(contexteDUn({ id: "x", code: "MANAGER" }))).toBe(false);
    const founder = profilAPermission("FOUNDER", "GERER_UTILISATEURS");
    expect(etoileVisible(contexteDUn({ id: "x", code: "FOUNDER" }))).toBe(founder);
  });
});

function profilAPermission(code: string, permission: string): boolean {
  return HABILITATIONS_INITIALES.find((h) => h.code === code)!.permissions.includes(permission as never);
}

describe("COSMIC FOUNDER ne s'attribue jamais depuis l'écran", () => {
  it("même par le créateur, à l'invitation comme à la modification", async () => {
    const louis = await creerLeCreateur();
    const cosmic = await habilitation("COSMIC_FOUNDER");
    const refus = attendreEchec(
      await inviterUtilisateur(
        { email: `c-${Date.now()}@vectio.test`, prenom: "Zoé", nom: "Roux", habilitationId: cosmic.id, societes: ["mistral"] },
        contexteDUn(louis),
      ),
    );
    expect(refus.message).toContain("ne s'attribue jamais");

    const bm = await creerUtilisateur("MANAGER");
    attendreEchec(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: cosmic.id, actif: true }, contexteDUn(louis)),
    );
  });
});

describe("Admin CRM : « Louis seul »", () => {
  it("un Admin CRM ne donne pas Admin CRM, ni à l'invitation, ni par modification", async () => {
    await creerLeCreateur();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const adminCrm = await habilitation("ADMIN_CRM");
    const refusInvitation = attendreEchec(
      await inviterUtilisateur(
        { email: `a-${Date.now()}@vectio.test`, prenom: "Zoé", nom: "Roux", habilitationId: adminCrm.id, societes: ["mistral"] },
        contexteDUn(admin),
      ),
    );
    expect(refusInvitation.message).toContain("Seul le créateur du CRM attribue");

    const bm = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: adminCrm.id, actif: true }, contexteDUn(admin)),
    );
    expect(refus.message).toBe(MESSAGE_ADMIN);
  });

  it("un Admin CRM ne se la donne pas, ne la retire pas, ne désactive pas un autre porteur", async () => {
    await creerLeCreateur();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const autreAdmin = await creerUtilisateur("ADMIN_CRM");
    const manager = await habilitation("MANAGER");
    const adminCrm = await habilitation("ADMIN_CRM");

    // Se la donner : un COSMIC FOUNDER qui n'est pas le créateur ne se la
    // donne pas (ni sa propre habilitation, règle 15, ni Admin CRM).
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(
      await modifierUtilisateur(
        autreCosmic.id,
        { prenom: autreCosmic.prenom, nom: autreCosmic.nom, habilitationId: adminCrm.id, actif: true },
        contexteDUn(autreCosmic),
      ),
    );

    expect(
      attendreEchec(
        await modifierUtilisateur(autreAdmin.id, { prenom: "Alex", nom: "Martin", habilitationId: manager.id, actif: true }, contexteDUn(admin)),
      ).message,
    ).toBe(MESSAGE_ADMIN);
    expect(
      attendreEchec(
        await modifierUtilisateur(autreAdmin.id, { prenom: "Alex", nom: "Martin", habilitationId: adminCrm.id, actif: false }, contexteDUn(admin)),
      ).message,
    ).toBe(MESSAGE_ADMIN);

    const repreneur = await creerUtilisateur("MANAGER");
    expect(
      attendreEchec(
        await organiserDepart(autreAdmin.id, { versId: repreneur.id, confirmation: nom(autreAdmin) }, contexteDUn(admin)),
      ).message,
    ).toBe(MESSAGE_ADMIN);
  });

  it("un Admin CRM ne modifie, ne duplique ni n'archive Admin CRM", async () => {
    await creerLeCreateur();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const adminCrm = await habilitation("ADMIN_CRM");
    expect(attendreEchec(await dupliquerHabilitation(adminCrm.id, contexteDUn(admin))).message).toBe(MESSAGE_ADMIN);
    expect(attendreEchec(await changerArchivageHabilitation(adminCrm.id, "archiver", contexteDUn(admin))).message).toBe(
      MESSAGE_ADMIN,
    );
  });

  it("un Admin CRM gère les Founders et les Business Managers", async () => {
    await creerLeCreateur();
    const admin = await creerUtilisateur("ADMIN_CRM");
    const bm = await creerUtilisateur("MANAGER");
    const founder = await habilitation("FOUNDER");
    const manager = await habilitation("MANAGER");
    attendreReussite(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: founder.id, actif: true }, contexteDUn(admin)),
    );
    attendreReussite(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: manager.id, actif: false }, contexteDUn(admin)),
    );
    // Il modifie le Founder livré dans les limites de son socle (règle 61) ;
    // le DUPLIQUER fabriquerait une habilitation sans code, donc sans socle :
    // c'est le créateur seul (tests/services/permissions-reservees.test.ts).
    attendreReussite(
      await modifierHabilitation(
        founder.id,
        {
          nom: founder.nom,
          portee: founder.portee,
          accueil: founder.accueil,
          vuePilotage: founder.vuePilotage,
          // Les mêmes cases : le Founder livré est partagé par toute la suite.
          permissions: founder.permissions.map((ligne) => ligne.permission).filter(estPermission),
        },
        contexteDUn(admin),
      ),
    );
  });

  it("le créateur réussit tout : donner, retirer Admin CRM, désactiver qui la porte, dupliquer", async () => {
    const louis = await creerLeCreateur();
    const bm = await creerUtilisateur("MANAGER");
    const adminCrm = await habilitation("ADMIN_CRM");
    const manager = await habilitation("MANAGER");
    attendreReussite(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: adminCrm.id, actif: true }, contexteDUn(louis)),
    );
    attendreReussite(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: adminCrm.id, actif: false }, contexteDUn(louis)),
    );
    attendreReussite(
      await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: manager.id, actif: true }, contexteDUn(louis)),
    );
    attendreReussite(await dupliquerHabilitation(adminCrm.id, contexteDUn(louis)));

    // L'écran le dit : attribuable pour le créateur, grisée pour un Admin CRM.
    const vuParLouis = attendreReussite(await listerHabilitations(contexteDUn(louis)));
    expect(vuParLouis.find((h) => h.code === "ADMIN_CRM")?.attribuable).toBe(true);
    expect(vuParLouis.find((h) => h.code === "COSMIC_FOUNDER")?.attribuable).toBe(false);
    const admin = await creerUtilisateur("ADMIN_CRM");
    const vuParAdmin = attendreReussite(await listerHabilitations(contexteDUn(admin)));
    expect(vuParAdmin.find((h) => h.code === "ADMIN_CRM")?.attribuable).toBe(false);
    expect(vuParAdmin.find((h) => h.code === "FOUNDER")?.attribuable).toBe(true);
  });

  it("un COSMIC FOUNDER qui n'est pas le créateur ne donne pas Admin CRM non plus", async () => {
    await creerLeCreateur();
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const adminCrm = await habilitation("ADMIN_CRM");
    expect(
      attendreEchec(
        await modifierUtilisateur(bm.id, { prenom: bm.prenom, nom: bm.nom, habilitationId: adminCrm.id, actif: true }, contexteDUn(autreCosmic)),
      ).message,
    ).toBe(MESSAGE_ADMIN);
  });
});

describe("Le compte créateur est protégé, même contre un autre COSMIC FOUNDER", () => {
  it("chaque geste est refusé, puis réussit une fois la protection levée", async () => {
    const louis = await creerLeCreateur();
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const ctx = contexteDUn(autreCosmic);
    const manager = await habilitation("MANAGER");
    const repreneur = await creerUtilisateur("MANAGER");
    const cosmic = await habilitation("COSMIC_FOUNDER");

    const gestes: Record<string, () => Promise<{ succes: boolean; message?: string; manques?: { code: string }[] }>> = {
      retrograder: () => modifierUtilisateur(louis.id, { prenom: louis.prenom, nom: louis.nom, habilitationId: manager.id, actif: true }, ctx),
      retirerHabilitation: () => modifierUtilisateur(louis.id, { prenom: louis.prenom, nom: louis.nom, habilitationId: "", actif: true }, ctx),
      desactiver: () => modifierUtilisateur(louis.id, { prenom: louis.prenom, nom: louis.nom, habilitationId: cosmic.id, actif: false }, ctx),
      renommer: () => modifierUtilisateur(louis.id, { prenom: "Autre", nom: louis.nom, habilitationId: cosmic.id, actif: true }, ctx),
      responsable: () => rattacherUtilisateur(louis.id, { responsableId: autreCosmic.id }, ctx),
      societes: () => rattacherAuxSocietes(louis.id, { codes: ["mistral"] }, ctx),
      portefeuille: () => reattribuerPortefeuille({ deId: louis.id, versId: repreneur.id }, ctx),
      depart: () => organiserDepart(louis.id, { versId: repreneur.id, confirmation: nom(louis) }, ctx),
      supprimer: () => supprimerUtilisateur(louis.id, { confirmation: nom(louis) }, ctx),
      voirComme: () => commencerConsultation({ utilisateurId: louis.id }, ctx),
    };
    for (const [geste, faire] of Object.entries(gestes)) {
      const resultat = await faire();
      expect(resultat.succes, geste).toBe(false);
      expect(resultat.message, geste).toBe(MESSAGE_CREATEUR);
    }
    // Le refus est un MANQUE de nature REFUS : aucun bouton pour le contourner.
    const refus = await gestes.retrograder();
    expect(refus.manques?.[0]?.code).toBe("COMPTE_CREATEUR");
    // Et il ne se propose pas dans « voir comme ».
    const observables = attendreReussite(await listerObservables(ctx));
    expect(observables.some((o) => o.id === louis.id)).toBe(false);

    // Il lève sa protection : les gestes ordinaires repassent.
    attendreReussite(await leverProtectionCreateur({ confirmation: nom(louis) }, contexteDUn(louis)));
    expect((await gestes.renommer()).succes, "renommer").toBe(true);
    expect((await gestes.responsable()).succes, "responsable").toBe(true);
    expect((await gestes.societes()).succes, "societes").toBe(true);
    expect((await gestes.voirComme()).succes, "voirComme").toBe(true);
  });

  it("l'anonymisation d'un compte créateur désactivé est refusée", async () => {
    const louis = await creerLeCreateur();
    await db.utilisateur.update({ where: { id: louis.id }, data: { actif: false } });
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const refus = attendreEchec(
      await anonymiserUtilisateur(louis.id, { confirmation: nom(louis) }, contexteDUn(autreCosmic)),
    );
    expect(refus.message).toBe(MESSAGE_CREATEUR);
  });

  it("le départ d'un responsable dont le créateur dépend est refusé", async () => {
    const chef = await creerUtilisateur("FOUNDER");
    const louis = await creerLeCreateur();
    await db.utilisateur.update({ where: { id: louis.id }, data: { responsableId: chef.id } });
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const repreneur = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await organiserDepart(chef.id, { versId: repreneur.id, confirmation: nom(chef) }, contexteDUn(autreCosmic)),
    );
    expect(refus.message).toContain("son responsable ne change que par lui-même");
  });

  it("le créateur modifie sa propre fiche (son nom), comme tout le monde", async () => {
    const louis = await creerLeCreateur();
    const cosmic = await habilitation("COSMIC_FOUNDER");
    attendreReussite(
      await modifierUtilisateur(louis.id, { prenom: "Louis", nom: "Martin-Dupont", habilitationId: cosmic.id, actif: true }, contexteDUn(louis)),
    );
  });
});

describe("Lever et remettre la protection", () => {
  it("se lève en retapant son nom, jamais en « voir comme », et se journalise", async () => {
    const louis = await creerLeCreateur();
    const autre = await creerUtilisateur("COSMIC_FOUNDER");

    const mauvaisNom = attendreEchec(await leverProtectionCreateur({ confirmation: "Quelqu'un" }, contexteDUn(louis)));
    expect(mauvaisNom.message).toContain("ne correspond pas");

    const enVoirComme = attendreEchec(
      await leverProtectionCreateur(
        { confirmation: nom(louis) },
        contexteDUn(louis, { observateur: { utilisateurId: autre.id, prenom: "A", nom: "B", depuisLe: new Date() } }),
      ),
    );
    expect(enVoirComme.message).toBeTruthy();

    // Un autre ne lève rien : sa propre fiche n'est pas protégée.
    attendreEchec(await leverProtectionCreateur({ confirmation: nom(autre) }, contexteDUn(autre)));

    attendreReussite(
      await leverProtectionCreateur({ confirmation: nom(louis), motif: "Essai de recette" }, contexteDUn(louis)),
    );
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: louis.id } });
    expect(fiche.createurDuCrm).toBe(false);
    const lignes = await db.journalModification.findMany({ where: { objet: "UTILISATEUR", objetId: louis.id } });
    expect(lignes.some((l) => l.champ === "createurDuCrm" && l.action === "DECISION" && (l.nouvelleValeur ?? "").includes("Essai de recette"))).toBe(true);
    expect(lignes.some((l) => l.champ === "createurDuCrm" && l.action !== "DECISION")).toBe(true);
  });

  it("se remet par lui-même tant qu'il porte l'habilitation verrouillée, jamais par un autre", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const founder = await creerUtilisateur("FOUNDER");
    attendreEchec(await remettreProtectionCreateur({}, contexteDUn(founder)));
    attendreReussite(await remettreProtectionCreateur({}, contexteDUn(louis)));
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: louis.id } })).createurDuCrm).toBe(true);
    // Une seule marque : un autre COSMIC FOUNDER ne la pose pas à côté.
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(await remettreProtectionCreateur({}, contexteDUn(autre)));
  });
});

describe("La commande en base (creer-fondateur)", () => {
  it("marque, lève et désactive le compte créateur perdu, sans SQL", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");

    // Pas un Business Manager.
    attendreEchec(await gererLeCompteCreateurEnBase({ email: bm.email, operation: "MARQUER" }));
    expect(attendreReussite(await gererLeCompteCreateurEnBase({ email: louis.email, operation: "MARQUER" })).operation).toBe("MARQUE");
    // Idempotente.
    expect(attendreReussite(await gererLeCompteCreateurEnBase({ email: louis.email, operation: "MARQUER" })).operation).toBe("DEJA_FAIT");
    // Une seule marque.
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(await gererLeCompteCreateurEnBase({ email: autre.email, operation: "MARQUER" }));
    // Elle ne désactive QUE le compte créateur.
    attendreEchec(await gererLeCompteCreateurEnBase({ email: autre.email, operation: "DESACTIVER" }));

    expect(attendreReussite(await gererLeCompteCreateurEnBase({ email: louis.email, operation: "LEVER" })).operation).toBe(
      "PROTECTION_LEVEE",
    );
    await db.utilisateur.update({ where: { id: louis.id }, data: { createurDuCrm: true } });
    expect(attendreReussite(await gererLeCompteCreateurEnBase({ email: louis.email, operation: "DESACTIVER" })).operation).toBe(
      "DESACTIVE",
    );
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: louis.id } });
    expect(fiche.actif).toBe(false);
    expect(fiche.createurDuCrm).toBe(false);
    const lignes = await db.journalModification.findMany({ where: { objetId: louis.id, champ: "createurDuCrm" } });
    expect(lignes.length).toBeGreaterThanOrEqual(3);
  });
});
