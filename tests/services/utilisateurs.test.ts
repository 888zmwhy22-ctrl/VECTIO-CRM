import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  resoudreUtilisateurConnecte,
  verifierChoixUtilisateur,
} from "@/lib/services/utilisateurs";
import { decoderPrincipal, encoderPrincipal, oidLocal } from "@/lib/principal-client";
import { principalDuJeton } from "@/lib/api/jeton";
import * as comptes from "@/lib/services/comptes";
import * as contacts from "@/lib/services/contacts";
import * as besoins from "@/lib/services/besoins";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import * as listes from "@/lib/services/listes";
import { executerImport } from "@/lib/import/moteur-import";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

/**
 * Identité telle qu'App Service la transmettrait. On passe volontairement par
 * l'encodeur puis le décodeur : c'est le chemin exact qu'emprunte une vraie
 * connexion, et le même en local.
 */
function identiteDe(email: string, oid = `oid-${email}`) {
  return decoderPrincipal(
    encoderPrincipal({ oid, email, prenom: "Camille", nom: "Rivière" }),
  );
}

describe("l'identité prouvée, au format Easy Auth", () => {
  it("se relit exactement comme elle a été écrite, accents compris", () => {
    const origine = {
      oid: "oid-123",
      email: "camille.riviere@vectio.fr",
      prenom: "Camille",
      nom: "Rivière",
    };

    expect(decoderPrincipal(encoderPrincipal(origine))).toEqual(origine);
  });

  it("refuse un en-tête absent, illisible, ou sans adresse e-mail", () => {
    expect(decoderPrincipal(null)).toBeNull();
    expect(decoderPrincipal("pas-du-base64-du-tout!!")).toBeNull();
    expect(decoderPrincipal(encoderPrincipal({ oid: "x", email: "", prenom: "", nom: "" }))).toBeNull();
  });
});

describe("une personne, deux portes, une seule identité", () => {
  it("alterner entre un écran et un jeton d'API n'invente pas un changement d'identité", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, trouvé en exerçant l'API le
    // 29/10/2026. Le menu « Vous êtes » posait `local-<identifiant de fiche>`,
    // le jeton d'API `local-<adresse>`. Les deux retrouvent bien la fiche par
    // son adresse, mais chacun RÉÉCRIVAIT ensuite `entraOid` avec sa propre
    // convention — et journalisait un « Compte Microsoft : local-… → local-… »
    // que personne n'avait fait. Mesuré à l'époque : une ligne par alternance.
    const email = "double.porte@vectio.fr";
    // Invitée d'abord : depuis le lot 8, une identité prouvée n'ouvre rien
    // par elle-même.
    await db.utilisateur.create({
      data: {
        email,
        prenom: "Camille",
        nom: "Rivière",
        habilitation: { connect: { code: "MANAGER" } },
      },
    });

    const parLEcran = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe(email, oidLocal(email))),
    );

    // Le même humain, vu cette fois par un assistant qui présente son jeton.
    const avant = process.env.JETONS_API_LOCAUX;
    process.env.JETONS_API_LOCAUX = `jeton-de-test:${email}`;
    try {
      const parLeJeton = await principalDuJeton("Bearer jeton-de-test");
      expect(parLeJeton?.oid).toBe(oidLocal(email));

      const vuParLAssistant = attendreReussite(await resoudreUtilisateurConnecte(parLeJeton!));
      expect(vuParLAssistant.id).toBe(parLEcran.id);
    } finally {
      if (avant === undefined) delete process.env.JETONS_API_LOCAUX;
      else process.env.JETONS_API_LOCAUX = avant;
    }

    // UNE SEULE LIGNE, et c'est le rattachement initial : la fiche invitée
    // n'avait pas encore de compte Microsoft, la première connexion le lui
    // attache et le consigne — un changement d'identité se trace. Ce que le
    // test interdit, c'est la SUIVANTE : une ligne de plus à chaque
    // alternance entre l'écran et le jeton.
    const identites = await db.journalModification.count({
      where: { objet: "UTILISATEUR", objetId: parLEcran.id, champ: "entraOid" },
    });
    expect(identites).toBe(1);
  });
});

describe("l'accès se donne sur invitation, jamais tout seul", () => {
  it("une identité prouvée par Microsoft mais non invitée est refusée", async () => {
    // LE CHANGEMENT DU LOT 8, et c'est une décision de sécurité : Microsoft
    // Entra prouve QUI est là, le CRM décide si cette personne entre. La
    // création automatique d'une fiche à la première connexion ouvrait le CRM
    // à tout le tenant — un stagiaire d'une autre filiale voyait le pipeline.
    const refus = attendreEchec(
      await resoudreUtilisateurConnecte(identiteDe("inconnue@vectio.fr")),
    );

    expect(refus.message).toContain("Accès non autorisé");
    expect(await db.utilisateur.count({ where: { email: "inconnue@vectio.fr" } })).toBe(0);
  });

  it("le refus ne dit pas si l'adresse est connue", async () => {
    // Deux refus, deux situations différentes, UN SEUL message : un refus qui
    // distinguerait « inconnue » de « désactivée » apprendrait à un inconnu
    // qui travaille ici.
    const inconnue = attendreEchec(
      await resoudreUtilisateurConnecte(identiteDe("jamais-vue@vectio.fr")),
    );
    const desactivee = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: desactivee.id }, data: { actif: false } });
    const refusee = attendreEchec(
      await resoudreUtilisateurConnecte(identiteDe(desactivee.email)),
    );

    expect(refusee.message).toBe(inconnue.message);
  });

  it("un utilisateur désactivé est refusé dès sa requête suivante", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    attendreReussite(await resoudreUtilisateurConnecte(identiteDe(utilisateur.email)));

    await db.utilisateur.update({ where: { id: utilisateur.id }, data: { actif: false } });

    attendreEchec(await resoudreUtilisateurConnecte(identiteDe(utilisateur.email)));
  });

  it("une personne invitée sans habilitation n'entre pas non plus", async () => {
    // C'est l'état d'un ancien SUPPORT après la migration du lot 8 : la fiche
    // existe, l'accès attend qu'un humain choisisse ce qu'elle peut faire.
    const sansHabilitation = await db.utilisateur.create({
      data: { email: "en-attente@vectio.fr", prenom: "Alex", nom: "Martin" },
    });

    const refus = attendreEchec(
      await resoudreUtilisateurConnecte(identiteDe(sansHabilitation.email)),
    );
    expect(refus.message).toContain("Accès non autorisé");
  });

  it("une personne invitée entre, avec les permissions de son habilitation", async () => {
    const invitee = await creerUtilisateur("RECRUTEUR");

    const utilisateur = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe(invitee.email)),
    );

    expect(utilisateur.habilitation.nom).toBe("Recruteur");
    expect(utilisateur.habilitation.permissions.has("RECRUTEMENT_MODIFIER")).toBe(true);
    // Et pas davantage : le recruteur ne négocie pas les tarifs.
    expect(utilisateur.habilitation.permissions.has("PLACEMENT_SAISIR_TJM_VENDU")).toBe(false);
  });

  it("reprend une fiche saisie à la main, et la rattache au compte Microsoft", async () => {
    const saisi = await db.utilisateur.create({
      data: {
        email: "deja@vectio.fr",
        prenom: "Alex",
        nom: "Martin",
        habilitation: { connect: { code: "RESPONSABLE" } },
      },
    });

    const utilisateur = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe("deja@vectio.fr", "oid-microsoft")),
    );

    // Même fiche, même habilitation : la connexion ne dégrade aucun droit.
    expect([utilisateur.id, utilisateur.habilitation.nom]).toEqual([saisi.id, "Responsable"]);
    const relu = await db.utilisateur.findUniqueOrThrow({ where: { id: saisi.id } });
    expect(relu.entraOid).toBe("oid-microsoft");
  });

  it("retrouve la personne par son compte Microsoft, même si son adresse a changé", async () => {
    await db.utilisateur.create({
      data: {
        email: "marie.dupont@vectio.fr",
        prenom: "Marie",
        nom: "Dupont",
        habilitation: { connect: { code: "MANAGER" } },
      },
    });

    const ancienne = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe("marie.dupont@vectio.fr", "oid-stable")),
    );

    const apresMariage = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe("marie.martin@vectio.fr", "oid-stable")),
    );

    expect(apresMariage.id).toBe(ancienne.id);
  });

  it("refuse un compte désactivé, même si Microsoft laisse entrer", async () => {
    const parti = await creerUtilisateur();
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    attendreEchec(await resoudreUtilisateurConnecte(identiteDe(parti.email)));
  });

  it("refuse une identité sans adresse e-mail exploitable", async () => {
    attendreEchec(await resoudreUtilisateurConnecte({ email: "pas-une-adresse" }));
  });
});

describe("le menu « Vous êtes » du développement", () => {
  it("refuse de mémoriser un utilisateur inactif ou inconnu", async () => {
    const parti = await creerUtilisateur();
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: parti.id }));
    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: "inconnu" }));
    attendreEchec(await verifierChoixUtilisateur({}));
  });
});

describe("toute création renseigne propriétaire ou auteur", () => {
  it("un compte, un contact, un besoin appartiennent à qui les crée", async () => {
    const moi = await creerUtilisateur();
    const contexte = contexteDe(moi.id);

    const compte = attendreReussite(
      await comptes.creerCompte(
        { nom: "Banque Exemple", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" },
        contexte,
      ),
    );
    const contact = attendreReussite(
      await contacts.creerContact(
        { prenom: "Léa", nom: "Fontaine", statut: "A_CONTACTER", source: "SAISIE_MANUELLE" },
        contexte,
      ),
    );
    const besoin = attendreReussite(
      await besoins.creerBesoin(
        { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" },
        contexte,
      ),
    );

    expect([compte.proprietaireId, contact.proprietaireId, besoin.proprietaireId]).toEqual([
      moi.id,
      moi.id,
      moi.id,
    ]);
  });

  it("un propriétaire choisi explicitement est respecté", async () => {
    const [moi, collegue] = await Promise.all([creerUtilisateur(), creerUtilisateur()]);

    const compte = attendreReussite(
      await comptes.creerCompte(
        {
          nom: "Banque Exemple",
          statut: "PROSPECT",
          typeCompte: "CLIENT_FINAL",
          proprietaireId: collegue.id,
        },
        contexteDe(moi.id),
      ),
    );

    expect(compte.proprietaireId).toBe(collegue.id);
  });

  it("un échange a pour auteur qui le consigne, une tâche est assignée à qui la crée", async () => {
    const moi = await creerUtilisateur();
    const contact = await creerContact();

    const activite = attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Appel", dateActivite: "2026-10-14T10:00", contactId: contact.id },
        contexteDe(moi.id),
      ),
    );
    const tache = attendreReussite(
      await taches.creerTache(
        {
          titre: "Relancer",
          echeanceLe: "2026-10-20T09:00",
          statut: "A_FAIRE",
          priorite: "NORMALE",
          contactId: contact.id,
        },
        contexteDe(moi.id),
      ),
    );

    expect(activite.auteurId).toBe(moi.id);
    expect(tache.assigneAId).toBe(moi.id);
  });

  it("une liste garde trace de qui l'a créée", async () => {
    const moi = await creerUtilisateur();

    const liste = attendreReussite(
      await listes.creerListe({ nom: "Salon Big Data", couleur: "#1E5EFF" }, contexteDe(moi.id)),
    );

    expect(liste.creeParId).toBe(moi.id);
  });

  it("l'import attribue à qui importe, sauf colonne BM ou choix dans l'assistant", async () => {
    const [moi, bm] = await Promise.all([creerUtilisateur(), creerUtilisateur()]);
    await db.utilisateur.update({ where: { id: bm.id }, data: { prenom: "Inès", nom: "Garnier" } });
    const batch = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });

    await executerImport({
      batchId: batch.id,
      lignes: [
        ["Léa", "Fontaine", "lea@exemple.test", "Nova Retail", ""],
        ["Hugo", "Lemoine", "hugo@exemple.test", "Nova Retail", "Inès Garnier"],
      ],
      correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "compte.nom", 4: "proprietaire" },
      contexte: contexteDe(moi.id, { origine: "IMPORT" }),
    });

    const [lea, hugo, compte] = await Promise.all([
      db.contact.findUniqueOrThrow({ where: { email: "lea@exemple.test" } }),
      db.contact.findUniqueOrThrow({ where: { email: "hugo@exemple.test" } }),
      db.compte.findFirstOrThrow({ where: { nom: "Nova Retail" } }),
    ]);
    expect(lea.proprietaireId).toBe(moi.id);
    expect(hugo.proprietaireId).toBe(bm.id);
    expect(compte.proprietaireId).toBe(moi.id);
  });

  it("le journal porte le nom de l'utilisateur courant", async () => {
    const moi = await creerUtilisateur();
    const compte = await creerCompte();

    await comptes.archiverCompte(compte.id, contexteDe(moi.id));

    const ligne = await db.journalModification.findFirstOrThrow({ where: { objetId: compte.id } });
    expect(ligne.auteurId).toBe(moi.id);
  });
});
