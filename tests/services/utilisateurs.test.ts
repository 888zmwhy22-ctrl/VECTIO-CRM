import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  corrigerAdresseUtilisateur,
  identiteAdmise,
  inviterUtilisateur,
  modifierUtilisateur,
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
  contexteDUn,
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

describe("la porte du proxy : identiteAdmise (04/12/2026)", () => {
  /**
   * La même décision que `resoudreUtilisateurConnecte`, sans rien écrire :
   * c'est elle que le proxy pose devant chaque page et chaque route.
   */
  it("une adresse inconnue du CRM n'est pas admise, et aucune fiche n'est créée", async () => {
    const avant = await db.utilisateur.count();
    expect(await identiteAdmise(identiteDe("compte.du.tenant@vectio.fr"))).toBe(false);
    expect(await db.utilisateur.count()).toBe(avant);
  });

  it("une fiche désactivée, ou sans habilitation, n'est pas admise", async () => {
    const partie = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: partie.id }, data: { actif: false } });
    expect(await identiteAdmise(identiteDe(partie.email))).toBe(false);
    // Même par son identifiant Microsoft, avec une autre adresse.
    await db.utilisateur.update({ where: { id: partie.id }, data: { entraOid: "oid-partie" } });
    expect(await identiteAdmise(identiteDe("autre-adresse@vectio.fr", "oid-partie"))).toBe(false);

    const enAttente = await db.utilisateur.create({ data: { email: "porte-attente@vectio.fr", prenom: "A", nom: "B" } });
    expect(await identiteAdmise(identiteDe(enAttente.email))).toBe(false);
  });

  it("une fiche active et habilitée est admise — sans que rien ne soit écrit", async () => {
    const invitee = await creerUtilisateur("MANAGER");
    const avant = await db.utilisateur.findUniqueOrThrow({ where: { id: invitee.id } });
    expect(await identiteAdmise(identiteDe(invitee.email))).toBe(true);
    const apres = await db.utilisateur.findUniqueOrThrow({ where: { id: invitee.id } });
    expect(apres.entraOid).toBe(avant.entraOid);
    expect(apres.derniereConnexionLe).toEqual(avant.derniereConnexionLe);
  });

  it("une identité illisible n'est pas admise", async () => {
    expect(await identiteAdmise({})).toBe(false);
    expect(await identiteAdmise(null)).toBe(false);
  });

  it("elle dit toujours la même chose que resoudreUtilisateurConnecte", async () => {
    const active = await creerUtilisateur("MANAGER");
    const desactivee = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: desactivee.id }, data: { actif: false } });
    for (const identite of [identiteDe(active.email), identiteDe(desactivee.email), identiteDe("personne@vectio.fr")]) {
      const admise = await identiteAdmise(identite);
      const resolue = await resoudreUtilisateurConnecte(identite);
      expect(admise).toBe(resolue.succes);
    }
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
    // La fiche existe, l'accès attend qu'un humain choisisse ce qu'elle peut
    // faire.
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

describe("inviter, et modifier une invitation", () => {
  const invitation = {
    email: "nouvelle@vectio.fr",
    prenom: "Camille",
    nom: "Rivière",
    intitulePoste: "Ingénieure d'affaires",
    societes: ["mistral"],
  };

  it("crée une fiche qui ouvre l'accès à la première connexion", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const habilitation = await db.habilitation.findUniqueOrThrow({
      where: { code: "MANAGER" },
    });

    const invitee = attendreReussite(
      await inviterUtilisateur(
        { ...invitation, habilitationId: habilitation.id },
        contexteDUn(patron),
      ),
    );
    expect(invitee.intitulePoste).toBe("Ingénieure d'affaires");

    // LE POINT DE L'INVITATION : la fiche existe AVANT la connexion, sans
    // identifiant Microsoft, et c'est l'adresse qui les rejoint au premier
    // passage.
    const enBase = await db.utilisateur.findUniqueOrThrow({ where: { id: invitee.id } });
    expect(enBase.entraOid).toBeNull();

    const connectee = attendreReussite(
      await resoudreUtilisateurConnecte(identiteDe(invitation.email)),
    );
    expect(connectee.id).toBe(invitee.id);

    // Et la création laisse une trace : qui a ouvert la porte, et quand.
    expect(
      await db.journalModification.count({
        where: { objet: "UTILISATEUR", objetId: invitee.id, action: "CREATION" },
      }),
    ).toBe(1);
  });

  it("exige la permission de gérer les utilisateurs", async () => {
    const manager = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await inviterUtilisateur(
        { ...invitation, email: `refus-${Date.now()}@vectio.fr` },
        contexteDUn(manager),
      ),
    );

    expect(refus.code).toBe("DROIT");
  });

  it("refuse une seconde fiche à la même adresse", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const existante = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await inviterUtilisateur(
        { ...invitation, email: existante.email },
        contexteDUn(patron),
      ),
    );

    // Un refus muet enverrait créer un doublon avec une adresse légèrement
    // différente, qui détacherait la personne de son historique.
    expect(refus.message).toContain("Rien n'a été créé");
    expect(refus.message).toContain("Martin");
    expect(refus.erreurs?.email).toHaveLength(1);
  });

  it("n'attribue pas une habilitation plus large que la sienne", async () => {
    // Le garde-fou des habilitations s'applique AUSSI à l'attribution : sans
    // lui, inviter serait le chemin le plus court pour fabriquer un complice
    // mieux doté que soi.
    const delegue = await creerUtilisateur("RESPONSABLE");
    const contexte = contexteDe(delegue.id, {
      habilitation: {
        id: "hab_delegue",
        nom: "Gestionnaire des accès",
        permissions: new Set(["GERER_UTILISATEURS", "PROSPECTION_VOIR"] as const),
        portee: "EQUIPE",
      },
    });
    const cosmic = await db.habilitation.findFirstOrThrow({ where: { verrouillee: true } });

    const refus = attendreEchec(
      await inviterUtilisateur(
        { ...invitation, email: `trop-${Date.now()}@vectio.fr`, habilitationId: cosmic.id },
        contexte,
      ),
    );
    expect(refus.message).toContain("Rien n'a été créé");

    // Sans habilitation, en revanche, l'invitation passe : la personne entre
    // dans la liste, pas dans le CRM.
    attendreReussite(
      await inviterUtilisateur(
        { ...invitation, email: `sans-${Date.now()}@vectio.fr` },
        contexte,
      ),
    );
  });

  it("refuse un responsable ou une agence qui n'est plus en poste", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const parti = await creerUtilisateur("RESPONSABLE");
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    const refus = attendreEchec(
      await inviterUtilisateur(
        {
          ...invitation,
          email: `rattachement-${Date.now()}@vectio.fr`,
          responsableId: parti.id,
        },
        contexteDUn(patron),
      ),
    );

    expect(refus.message).toContain("responsable");
  });

  it("personne ne change sa propre habilitation, ni ne se désactive", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const autre = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });

    const refusHabilitation = attendreEchec(
      await modifierUtilisateur(
        patron.id,
        { prenom: patron.prenom, nom: patron.nom, habilitationId: autre.id, actif: true },
        contexteDUn(patron),
      ),
    );
    expect(refusHabilitation.message).toContain("votre propre habilitation");

    const refusDesactivation = attendreEchec(
      await modifierUtilisateur(
        patron.id,
        {
          prenom: patron.prenom,
          nom: patron.nom,
          habilitationId: patron.habilitationId,
          actif: false,
        },
        contexteDUn(patron),
      ),
    );
    expect(refusDesactivation.message).toContain("vous désactiver");
  });

  it("le dernier porteur de l'habilitation verrouillée garde son accès", async () => {
    // Sans ce garde-fou, une base peut se retrouver sans personne pour
    // rouvrir quoi que ce soit, et aucune permission ne répare cela depuis
    // l'application.
    const cosmic = await db.habilitation.findFirstOrThrow({ where: { verrouillee: true } });
    const seul = await creerUtilisateur("COSMIC_FOUNDER");
    const autreAdmin = await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });

    // Deux porteurs : on peut en rétrograder un.
    attendreReussite(
      await modifierUtilisateur(
        autreAdmin.id,
        { prenom: "Alex", nom: "Martin", habilitationId: manager.id, actif: true },
        contexteDUn(seul),
      ),
    );

    // Il faut qu'il n'en reste plus qu'un pour que le refus se déclenche : on
    // désactive tous les autres porteurs d'abord.
    await db.utilisateur.updateMany({
      where: { habilitationId: cosmic.id, id: { not: seul.id } },
      data: { actif: false },
    });

    const refus = attendreEchec(
      await modifierUtilisateur(
        seul.id,
        { prenom: "Alex", nom: "Martin", habilitationId: manager.id, actif: true },
        contexteDe(autreAdmin.id),
      ),
    );
    expect(refus.message).toContain("au moins un COSMIC FOUNDER");
  });
});

describe("corriger l'adresse e-mail d'un utilisateur (15/12/2026)", () => {
  const adresse = (prefixe: string) => `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@vectio.test`;

  it("accepte une adresse libre, sans rien exiger de la fiche, et la journalise", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER");
    // Une trace : la suppression est fermée, la correction ne l'est pas.
    const compte = await creerCompte();
    await db.compte.update({ where: { id: compte.id }, data: { proprietaireId: cible.id } });
    const nouvelle = adresse("Corrigee");

    const corrigee = attendreReussite(
      await corrigerAdresseUtilisateur(cible.id, { email: `  ${nouvelle.toUpperCase()} ` }, contexteDUn(patron)),
    );
    // Même nettoyage qu'à l'invitation : espaces retirés, minuscules.
    expect(corrigee.email).toBe(nouvelle.toLowerCase());

    const lignes = await db.journalModification.findMany({
      where: { objet: "UTILISATEUR", objetId: cible.id, action: "MODIFICATION" },
    });
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({
      champ: "email",
      ancienneValeur: cible.email,
      nouvelleValeur: nouvelle.toLowerCase(),
      auteurId: patron.id,
    });

    // Rien d'autre n'a bougé.
    const enBase = await db.utilisateur.findUniqueOrThrow({ where: { id: cible.id } });
    expect(enBase).toMatchObject({ prenom: cible.prenom, nom: cible.nom, habilitationId: cible.habilitationId, actif: true });
  });

  it("refuse une adresse invalide, comme l'invitation", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(await corrigerAdresseUtilisateur(cible.id, { email: "pas-une-adresse" }, contexteDUn(patron)));
    expect(refus.erreurs?.email).toEqual(["Adresse email invalide."]);
  });

  it("refuse une adresse déjà prise en nommant qui l'utilise, active ou désactivée", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER");
    const active = await creerUtilisateur("MANAGER", { prenom: "Sofia" });
    const partie = await creerUtilisateur("MANAGER", { prenom: "Hugo" });
    await db.utilisateur.update({ where: { id: partie.id }, data: { actif: false } });

    const refusActive = attendreEchec(
      await corrigerAdresseUtilisateur(cible.id, { email: active.email }, contexteDUn(patron)),
    );
    expect(refusActive.erreurs?.email).toEqual(["Sofia Martin utilise déjà cette adresse"]);

    const refusPartie = attendreEchec(
      await corrigerAdresseUtilisateur(cible.id, { email: partie.email }, contexteDUn(patron)),
    );
    expect(refusPartie.erreurs?.email?.[0]).toContain("Hugo Martin a déjà une fiche à cette adresse, désactivée");

    // Retaper sa propre adresse n'est pas un conflit avec soi-même.
    attendreReussite(await corrigerAdresseUtilisateur(cible.id, { email: cible.email }, contexteDUn(patron)));
    expect(
      await db.journalModification.count({ where: { objet: "UTILISATEUR", objetId: cible.id, action: "MODIFICATION" } }),
    ).toBe(0);
  });

  it("refuse une fiche anonymisée, qui est figée", async () => {
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER");
    await db.utilisateur.update({ where: { id: cible.id }, data: { actif: false, anonymiseLe: new Date() } });
    const refus = attendreEchec(await corrigerAdresseUtilisateur(cible.id, { email: adresse("figee") }, contexteDUn(patron)));
    expect(refus.code).toBe("ETAT");
  });

  it("protège le compte créateur et les porteurs d'Admin CRM", async () => {
    await db.utilisateur.updateMany({ where: { createurDuCrm: true }, data: { createurDuCrm: false } });
    const createur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    await db.utilisateur.update({ where: { id: createur.id }, data: { createurDuCrm: true } });
    const autreCosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const adminCrm = await creerUtilisateur("ADMIN_CRM");
    try {
      // Le créateur ne se corrige que par lui-même…
      const refusCreateur = attendreEchec(
        await corrigerAdresseUtilisateur(createur.id, { email: adresse("louis") }, contexteDUn(autreCosmic)),
      );
      expect(refusCreateur.manques?.[0]?.code).toBe("COMPTE_CREATEUR");
      attendreReussite(await corrigerAdresseUtilisateur(createur.id, { email: adresse("louis") }, contexteDUn(createur)));

      // … et un Admin CRM ne se corrige que par le créateur.
      const refusAdmin = attendreEchec(
        await corrigerAdresseUtilisateur(adminCrm.id, { email: adresse("admin") }, contexteDUn(autreCosmic)),
      );
      expect(refusAdmin.message).toContain("créateur du CRM");
      attendreReussite(await corrigerAdresseUtilisateur(adminCrm.id, { email: adresse("admin") }, contexteDUn(createur)));
    } finally {
      await db.utilisateur.update({ where: { id: createur.id }, data: { createurDuCrm: false } });
    }
  });

  it("exige de gérer les utilisateurs, et n'écrit rien en « voir comme »", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const patron = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("MANAGER");

    expect(attendreEchec(await corrigerAdresseUtilisateur(cible.id, { email: adresse("bm") }, contexteDUn(manager))).code).toBe(
      "DROIT",
    );

    const observe = contexteDUn(patron, {
      observateur: { utilisateurId: manager.id, prenom: "A", nom: "B", depuisLe: new Date() },
    });
    attendreEchec(await corrigerAdresseUtilisateur(cible.id, { email: adresse("vu") }, observe));
    const enBase = await db.utilisateur.findUniqueOrThrow({ where: { id: cible.id } });
    expect(enBase.email).toBe(cible.email);
  });
});

describe("« Vous êtes », devenu outil de développement (lot 9a)", () => {
  /** L'écran de connexion local : personne n'est encore là. */
  const PERSONNE = contexteDe(null);

  it("refuse de mémoriser un utilisateur inactif ou inconnu", async () => {
    const parti = await creerUtilisateur();
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });

    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: parti.id }, PERSONNE));
    attendreEchec(await verifierChoixUtilisateur({ utilisateurId: "inconnu" }, PERSONNE));
    attendreEchec(await verifierChoixUtilisateur({}, PERSONNE));
  });

  it("laisse entrer quand personne n'est connecté", async () => {
    // SANS CETTE PORTE, L'APPLICATION SERAIT INATTEIGNABLE en local : exiger
    // une habilitation pour entrer, c'est demander d'être déjà entré.
    const alternant = await creerUtilisateur("ALTERNANT");

    const entre = attendreReussite(
      await verifierChoixUtilisateur({ utilisateurId: alternant.id }, PERSONNE),
    );

    expect(entre.id).toBe(alternant.id);
  });

  it("refuse de changer d'identité à qui ne porte pas tout le catalogue", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const cible = await creerUtilisateur("RECRUTEUR");

    const refus = attendreEchec(
      await verifierChoixUtilisateur({ utilisateurId: cible.id }, contexteDUn(manager)),
    );

    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("outil de développement");
  });

  it("l'accepte de qui porte toutes les permissions", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const cible = await creerUtilisateur("RECRUTEUR");

    const endosse = attendreReussite(
      await verifierChoixUtilisateur({ utilisateurId: cible.id }, contexteDUn(fondateur)),
    );

    expect(endosse.id).toBe(cible.id);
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

  // 18/12/2026 (lot Attribution, partie A) : plus de repli sur qui importe —
  // sans colonne BM ni « Attribuer à », la fiche naît SANS porteur.
  it("l'import n'attribue qu'à la colonne BM ou au choix de l'assistant, jamais à qui importe", async () => {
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
    expect(lea.proprietaireId).toBeNull();
    expect(hugo.proprietaireId).toBe(bm.id);
    // Le compte naît avec la première ligne (Léa, sans BM) : sans porteur.
    expect(compte.proprietaireId).toBeNull();
  });

  it("le journal porte le nom de l'utilisateur courant", async () => {
    const moi = await creerUtilisateur();
    const compte = await creerCompte();

    await comptes.archiverCompte(compte.id, contexteDe(moi.id));

    const ligne = await db.journalModification.findFirstOrThrow({ where: { objetId: compte.id } });
    expect(ligne.auteurId).toBe(moi.id);
  });
});
