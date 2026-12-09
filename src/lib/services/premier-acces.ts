/**
 * =============================================================================
 *  Service — Ouvrir le premier accès
 * =============================================================================
 *  LA PORTE D'ENTRÉE D'UNE BASE QUI N'EN A PAS ENCORE. Depuis le lot 8, l'accès
 *  se donne sur invitation (règle 10) : une identité Microsoft valide n'ouvre
 *  plus rien toute seule. C'est exactement ce qu'on voulait, et cela produit un
 *  enfermement à l'installation — une base fraîchement migrée n'a aucun
 *  utilisateur, donc personne pour inviter le premier. Cette fonction est la
 *  réponse, et la seule.
 *
 *  POURQUOI ELLE NE REÇOIT PAS DE `Contexte`, à la différence de tous les
 *  autres services : il n'y a personne à qui demander ses droits. Elle ne
 *  vérifie donc aucune permission, et son autorisation est ailleurs — dans le
 *  fait qu'on ne peut l'appeler qu'en détenant `DATABASE_URL`, c'est-à-dire les
 *  clés de la base. `tests/architecture.test.ts` la nomme parmi les fonctions
 *  qui doivent rester HORS du catalogue d'API (règle 22) : exposée derrière un
 *  jeton, elle fabriquerait des fondateurs à la demande.
 *
 *  CE N'EST PAS UNE PORTE DÉROBÉE, et trois garde-fous le garantissent :
 *
 *    1. elle REFUSE tant qu'un fondateur actif existe — s'il y a quelqu'un
 *       pour inviter, c'est à lui de le faire, depuis l'écran et sous son nom ;
 *    2. elle n'écrit sur une fiche existante que si on le demande EXPLICITEMENT
 *       (`rouvrir`), parce qu'une réouverture silencieuse réactiverait un
 *       compte qu'on avait désactivé pour de bonnes raisons ;
 *    3. elle est IDEMPOTENTE : relancée à l'identique, elle ne touche rien et
 *       le dit. Une commande d'installation se relance toujours, par doute.
 *
 *  ELLE RATTACHE AU GROUPE (lot 10·0). Un fondateur rattaché à aucune société
 *  ne voyait aucune affaire et ne pouvait rattacher personne — pas même
 *  lui-même. L'habilitation verrouillée vaut désormais rattachement au Groupe
 *  (`src/lib/rattachement-groupe.ts`), mais la fiche le dit aussi, en
 *  données : c'est ce que montre l'écran des utilisateurs, et ce qui reste
 *  vrai si l'habilitation lui est un jour retirée par quelqu'un d'autre. Une
 *  fiche fondatrice déjà en place sans ce rattachement le reçoit, sans
 *  `rouvrir` : cela n'ouvre rien que son habilitation n'ouvre déjà.
 *
 *  Et elle laisse une trace, comme toute écriture (règle 9) : l'origine
 *  INSTALLATION dit que l'écriture ne vient ni d'un écran, ni de l'API, mais
 *  d'un terminal — et l'auteur de la ligne est la personne elle-même, faute
 *  de quiconque d'autre pour en répondre.
 *
 *  La procédure d'exploitation est dans `docs/EXPLOITATION.md`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ENTITE_PAR_DEFAUT } from "@/lib/entite";
import { habilitationInitiale } from "@/lib/habilitations-initiales";
import { schemaCompteCreateurEnBase, schemaPremierAcces } from "@/lib/validations";
import {
  AUCUNE_HABILITATION,
  AUCUNE_SOCIETE,
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";

/** L'habilitation qu'on attribue, désignée par son code stable (jamais son nom). */
const FONDATEUR = habilitationInitiale("COSMIC_FOUNDER");

export type OuvertureDuPremierAcces = {
  /**
   * Ce qui a été fait, et c'est tout l'intérêt du retour : la commande dit
   * laquelle des trois situations elle a rencontrée, plutôt que « terminé ».
   */
  operation: "CREATION" | "REOUVERTURE" | "RATTACHEMENT_GROUPE" | "DEJA_FAIT";
  utilisateur: { id: string; email: string; prenom: string; nom: string };
  /** Nom de l'habilitation attribuée, pour l'afficher au terminal. */
  habilitation: string;
  /** Nombre de lignes de journal écrites — zéro pour une relance à l'identique. */
  changements: number;
};

/**
 * Contexte des écritures faites « par l'installation elle-même ».
 *
 * Même raisonnement que `contexteDeConnexion` dans `utilisateurs.ts` : à cet
 * instant, personne n'est connecté, donc aucun appelant ne peut dire qui agit.
 * AUCUNE permission n'est accordée — l'écriture n'en demande pas, et lui en
 * donner ouvrirait un chemin par lequel l'installation ferait plus que poser
 * la première clé.
 */
function contexteDInstallation(utilisateurId: string): Contexte {
  return {
    utilisateurId,
    habilitation: AUCUNE_HABILITATION,
    societes: AUCUNE_SOCIETE,
    entite: ENTITE_PAR_DEFAUT,
    origine: "INSTALLATION",
  };
}

/**
 * Rattache la fiche au Groupe si elle ne l'est pas, sans toucher à ses autres
 * sociétés, et le journalise comme le ferait l'écran — un champ « Sociétés »,
 * avant et après. Rend le nombre de lignes de journal écrites : zéro si elle
 * l'était déjà, ce qui garde la commande idempotente.
 */
async function rattacherAuGroupe(
  transaction: ClientTransaction,
  utilisateurId: string,
  groupe: string,
  contexte: Contexte,
): Promise<number> {
  const actuelles = await transaction.utilisateurSociete.findMany({
    where: { utilisateurId },
    select: { societeCode: true },
  });
  const avant = actuelles.map((ligne) => ligne.societeCode).sort();
  if (avant.includes(groupe)) return 0;

  await transaction.utilisateurSociete.create({ data: { utilisateurId, societeCode: groupe } });
  return journaliserModification(
    transaction,
    "UTILISATEUR",
    utilisateurId,
    { societes: avant.join(", ") },
    { societes: [...avant, groupe].sort().join(", ") },
    contexte,
  );
}

export async function ouvrirLePremierAcces(
  entree: unknown,
): Promise<ResultatService<OuvertureDuPremierAcces>> {
  const analyse = schemaPremierAcces.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { email, prenom, nom, rouvrir, ancienneAdresse } = analyse.data;

  // L'habilitation verrouillée est posée par la migration du lot 8. Si elle
  // manque, le problème n'est pas celui que la commande sait résoudre : mieux
  // vaut le dire que créer une fiche sans accès et laisser croire au succès.
  const fondatrice = await db.habilitation.findUnique({
    where: { code: FONDATEUR.code },
    select: { id: true, nom: true, archiveLe: true },
  });
  if (!fondatrice) {
    return echecEtat(
      `L'habilitation « ${FONDATEUR.nom} » est absente de cette base : les migrations n'ont pas toutes été appliquées (prisma migrate deploy).`,
    );
  }
  if (fondatrice.archiveLe) {
    return echecEtat(
      `L'habilitation « ${fondatrice.nom} » est archivée, ce qui ne devrait pas pouvoir arriver : restaurez-la avant d'ouvrir un accès.`,
    );
  }

  // Le Groupe est posé par la migration du lot 9d. Même raisonnement que pour
  // l'habilitation : s'il manque, mieux vaut le dire que créer un fondateur
  // qui ne verrait rien.
  const groupe = await db.societe.findFirst({
    where: { couvreLeGroupe: true },
    select: { code: true },
    orderBy: { ordre: "asc" },
  });
  if (!groupe) {
    return echecEtat(
      "La société qui couvre le Groupe est absente de cette base : les migrations n'ont pas toutes été appliquées (prisma migrate deploy).",
    );
  }

  // LA FICHE VISÉE. C'est celle de la nouvelle adresse, sauf quand on vient
  // précisément corriger une adresse devenue fausse : alors c'est l'ancienne
  // qui désigne la personne, et la nouvelle ce qu'on veut y écrire.
  const adresseVisee = ancienneAdresse ?? email;
  // Fiche COMPLÈTE, et non une sélection : c'est elle que le journal comparera
  // champ par champ après l'écriture (règle 9).
  const visee = await db.utilisateur.findUnique({ where: { email: adresseVisee } });

  if (ancienneAdresse && !visee) {
    return echecIntrouvable(`Aucune fiche n'existe à l'adresse ${ancienneAdresse}.`);
  }

  // S'IL Y A QUELQU'UN POUR INVITER, QU'IL INVITE. La commande ne sert qu'à
  // ouvrir une porte fermée ; elle ne fabrique pas un second fondateur dans le
  // dos du premier, qui le verrait apparaître sans que personne n'en réponde.
  const fondateursActifs = await db.utilisateur.findMany({
    where: { actif: true, habilitationId: fondatrice.id },
    select: { email: true, prenom: true, nom: true, id: true },
    orderBy: { email: "asc" },
  });
  const autres = fondateursActifs.filter((fondateur) => fondateur.id !== visee?.id);
  if (autres.length > 0) {
    const noms = autres
      .map((fondateur) => `${fondateur.prenom} ${fondateur.nom} <${fondateur.email}>`)
      .join(", ");
    return echecEtat(
      `Le CRM a déjà un accès « ${fondatrice.nom} » en service : ${noms}. Les accès suivants se donnent depuis l'écran « Utilisateurs », sous le nom de celui qui les donne.`,
    );
  }

  // RELANCE À L'IDENTIQUE : rien à faire, et surtout rien à écrire. Une
  // commande d'installation se relance par doute, et un doute ne doit pas
  // produire une ligne de journal de plus. Seul manque possible : le
  // rattachement au Groupe, qu'une fiche créée avant le lot 10·0 n'a pas.
  if (
    visee &&
    visee.actif &&
    visee.habilitationId === fondatrice.id &&
    visee.email === email
  ) {
    const changements = await db.$transaction((transaction) =>
      rattacherAuGroupe(transaction, visee.id, groupe.code, contexteDInstallation(visee.id)),
    );
    return reussite({
      operation: changements > 0 ? "RATTACHEMENT_GROUPE" : "DEJA_FAIT",
      utilisateur: { id: visee.id, email: visee.email, prenom: visee.prenom, nom: visee.nom },
      habilitation: fondatrice.nom,
      changements,
    });
  }

  // ---------------------------------------------------------------------------
  //  Création : l'adresse n'a pas de fiche
  // ---------------------------------------------------------------------------
  if (!visee) {
    if (!prenom || !nom) {
      return echec(
        "Cette adresse n'a pas encore de fiche : donnez aussi un prénom et un nom pour la créer.",
      );
    }

    const creee = await db.$transaction(async (transaction) => {
      const fiche = await transaction.utilisateur.create({
        data: { email, prenom, nom, habilitationId: fondatrice.id },
        select: { id: true, email: true, prenom: true, nom: true },
      });
      // L'identifiant Microsoft reste vide : il se posera tout seul au premier
      // passage, par l'adresse e-mail (voir `etablirUtilisateur`).
      await journaliserCreation(
        transaction,
        "UTILISATEUR",
        fiche.id,
        contexteDInstallation(fiche.id),
      );
      const rattachement = await rattacherAuGroupe(
        transaction,
        fiche.id,
        groupe.code,
        contexteDInstallation(fiche.id),
      );
      return { fiche, changements: 1 + rattachement };
    });

    return reussite({
      operation: "CREATION",
      utilisateur: creee.fiche,
      habilitation: fondatrice.nom,
      changements: creee.changements,
    });
  }

  // ---------------------------------------------------------------------------
  //  Réouverture : la fiche existe, et quelque chose l'empêche d'entrer
  // ---------------------------------------------------------------------------
  if (!rouvrir) {
    const etat = [
      visee.actif ? "active" : "DÉSACTIVÉE",
      visee.habilitationId === fondatrice.id
        ? `avec l'habilitation « ${fondatrice.nom} »`
        : visee.habilitationId
          ? "avec une autre habilitation"
          : "sans habilitation",
    ].join(", ");
    return echecEtat(
      `${visee.prenom} ${visee.nom} a déjà une fiche à l'adresse ${visee.email}, ${etat} — relancez la commande en demandant explicitement la réouverture pour lui redonner l'accès.`,
    );
  }

  // Une adresse, une fiche : on ne renomme pas vers une adresse déjà prise,
  // sinon l'écriture échouerait sur la contrainte d'unicité, et le message de
  // PostgreSQL n'apprendrait rien à qui lance la commande.
  if (visee.email !== email) {
    const occupee = await db.utilisateur.findUnique({
      where: { email },
      select: { prenom: true, nom: true },
    });
    if (occupee) {
      return echecEtat(
        `${occupee.prenom} ${occupee.nom} utilise déjà l'adresse ${email} : corrigez d'abord cette fiche-là.`,
      );
    }
  }

  const resultat = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.utilisateur.update({
      where: { id: visee.id },
      // Le prénom et le nom ne sont PAS touchés : les écraser depuis un
      // terminal serait le plus mauvais endroit pour corriger un nom, et la
      // commande n'a pas été lancée pour ça.
      data: { email, actif: true, habilitationId: fondatrice.id },
    });
    const changements = await journaliserModification(
      transaction,
      "UTILISATEUR",
      visee.id,
      visee,
      modifiee,
      contexteDInstallation(visee.id),
    );
    const rattachement = await rattacherAuGroupe(
      transaction,
      visee.id,
      groupe.code,
      contexteDInstallation(visee.id),
    );
    return { modifiee, changements: changements + rattachement };
  });

  return reussite({
    operation: "REOUVERTURE",
    utilisateur: {
      id: resultat.modifiee.id,
      email: resultat.modifiee.email,
      prenom: resultat.modifiee.prenom,
      nom: resultat.modifiee.nom,
    },
    habilitation: fondatrice.nom,
    changements: resultat.changements,
  });
}

// -----------------------------------------------------------------------------
//  Le compte créateur, en base (09/12/2026)
// -----------------------------------------------------------------------------
//  LA MARQUE DU CRÉATEUR NE SE POSE PAS À L'ÉCRAN (passation 5.4.1) : sinon,
//  n'importe quel administrateur pourrait se déclarer créateur. Elle se pose
//  ici, par qui détient la base — la même autorisation que tout ce fichier.
//
//  ET LE SECOURS NE DOIT JAMAIS EXIGER DE SQL À LA MAIN. Si le compte
//  Microsoft du créateur est perdu (supprimé, piraté), personne ne peut le
//  toucher depuis l'écran : c'est l'effet voulu de la protection. Cette même
//  commande sait donc LEVER sa protection, ou DÉSACTIVER le compte perdu —
//  après quoi `ouvrirLePremierAcces` crée ou rouvre un accès, et MARQUER pose
//  la marque sur le nouveau compte.
//
//  Trois garde-fous : on ne marque qu'un COSMIC FOUNDER actif ; une seule
//  marque à la fois (et l'index unique partiel de la base le redit) ; on ne
//  désactive ici QUE le compte qui porte la marque — tout autre départ se fait
//  à l'écran, sous le nom de qui le décide. Chaque geste est journalisé,
//  origine « Installation » ; relancé à l'identique, il ne fait rien.

export type GesteSurLeCompteCreateur = {
  operation: "MARQUE" | "PROTECTION_LEVEE" | "DESACTIVE" | "DEJA_FAIT";
  utilisateur: { id: string; email: string; prenom: string; nom: string };
  changements: number;
};

export async function gererLeCompteCreateurEnBase(
  entree: unknown,
): Promise<ResultatService<GesteSurLeCompteCreateur>> {
  const analyse = schemaCompteCreateurEnBase.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { email, operation } = analyse.data;

  // Fiche COMPLÈTE : c'est elle que le journal compare (règle 9).
  const fiche = await db.utilisateur.findUnique({
    where: { email },
    include: { habilitation: { select: { verrouillee: true, nom: true } } },
  });
  if (!fiche) return echecIntrouvable(`Aucune fiche n'existe à l'adresse ${email}.`);
  const { habilitation, ...avant } = fiche;
  const qui = { id: fiche.id, email: fiche.email, prenom: fiche.prenom, nom: fiche.nom };
  const contexte = contexteDInstallation(fiche.id);

  if (operation === "MARQUER") {
    if (fiche.createurDuCrm) return reussite({ operation: "DEJA_FAIT", utilisateur: qui, changements: 0 });
    if (!fiche.actif || habilitation?.verrouillee !== true) {
      return echecEtat(
        `${fiche.prenom} ${fiche.nom} doit être actif et porter l'habilitation « ${FONDATEUR.nom} » pour recevoir la marque de créateur : ouvrez d'abord son accès (--rouvrir).`,
      );
    }
    const autre = await db.utilisateur.findFirst({
      where: { createurDuCrm: true },
      select: { prenom: true, nom: true, email: true },
    });
    if (autre) {
      return echecEtat(
        `${autre.prenom} ${autre.nom} <${autre.email}> porte déjà la marque de créateur : il n'y en a qu'une. Levez-la d'abord (--lever-protection --email ${autre.email}).`,
      );
    }
    const changements = await db.$transaction(async (transaction) => {
      const apres = await transaction.utilisateur.update({ where: { id: fiche.id }, data: { createurDuCrm: true } });
      return journaliserModification(transaction, "UTILISATEUR", fiche.id, avant, apres, contexte);
    });
    return reussite({ operation: "MARQUE", utilisateur: qui, changements });
  }

  if (operation === "LEVER") {
    if (!fiche.createurDuCrm) return reussite({ operation: "DEJA_FAIT", utilisateur: qui, changements: 0 });
    const changements = await db.$transaction(async (transaction) => {
      const apres = await transaction.utilisateur.update({ where: { id: fiche.id }, data: { createurDuCrm: false } });
      return journaliserModification(transaction, "UTILISATEUR", fiche.id, avant, apres, contexte);
    });
    return reussite({ operation: "PROTECTION_LEVEE", utilisateur: qui, changements });
  }

  // DÉSACTIVER : le compte créateur PERDU seulement. On lève sa marque dans la
  // même écriture — un compte désactivé ne doit plus rien protéger — et on
  // coupe sa connexion Microsoft (donnée technique, règle 25).
  if (!fiche.createurDuCrm && !fiche.actif) {
    return reussite({ operation: "DEJA_FAIT", utilisateur: qui, changements: 0 });
  }
  if (!fiche.createurDuCrm) {
    return echecEtat(
      `${fiche.prenom} ${fiche.nom} ne porte pas la marque de créateur : cette commande ne désactive que le compte créateur perdu. Tout autre départ se fait depuis l'écran Utilisateurs.`,
    );
  }
  const changements = await db.$transaction(async (transaction) => {
    const apres = await transaction.utilisateur.update({
      where: { id: fiche.id },
      data: { createurDuCrm: false, actif: false },
    });
    await transaction.connexionMicrosoft.deleteMany({ where: { utilisateurId: fiche.id } });
    return journaliserModification(transaction, "UTILISATEUR", fiche.id, avant, apres, contexte);
  });
  return reussite({ operation: "DESACTIVE", utilisateur: qui, changements });
}
