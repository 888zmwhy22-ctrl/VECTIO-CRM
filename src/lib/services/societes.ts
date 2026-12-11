/**
 * =============================================================================
 *  Service — Les sociétés du groupe (lot 9d, règle 32)
 * =============================================================================
 *  Les sociétés sont des DONNÉES : VECTIO MISTRAL, VECTIO CONSULTING, et le
 *  Groupe VECTIO, qui ne porte rien mais ouvre tout. Ce service dit :
 *
 *    1. dans quelle société une fiche peut naître — l'une de celles de qui la
 *       crée, jamais le Groupe : ce sont les sociétés qui facturent ;
 *    2. si quelqu'un peut lire ou écrire sur un COMPTE, et sinon, ce qu'on a
 *       le droit de lui en dire : qu'il existe, chez qui, suivi par qui, et à
 *       quel Founder référent demander l'accès. Rien d'autre ;
 *    3. qui est rattaché à quoi — l'écran d'organigramme les règle.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { compteVisible, comptesPartages, type Perimetre } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { schemaCoordonneesSociete, schemaReferentsSociete, schemaSociete, schemaSocietesUtilisateur } from "@/lib/validations";
import { cleDeLuhnValide } from "@/lib/siret";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import { comptesLibres } from "@/lib/prospection";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";

export type SocieteAffichee = {
  code: string;
  nom: string;
  couvreLeGroupe: boolean;
  ordre: number;
  referents: { id: string; prenom: string; nom: string }[];
  membres: number;
  /** Lot 11b : ses coordonnées légales, imprimées dans les contrats. */
  coordonnees: CoordonneesSociete;
};

export type CoordonneesSociete = {
  raisonSociale: string | null;
  formeJuridique: string | null;
  adresseSiege: string | null;
  siren: string | null;
  representantNom: string | null;
  representantQualite: string | null;
};

/** Toutes les sociétés, dans l'ordre d'affichage. Sans droit : ce sont des noms. */
export async function listerSocietes(): Promise<SocieteAffichee[]> {
  const societes = await db.societe.findMany({
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    include: {
      referents: { select: { utilisateur: { select: { id: true, prenom: true, nom: true } } } },
      _count: { select: { utilisateurs: true } },
    },
  });
  return societes.map((societe) => ({
    code: societe.code,
    nom: societe.nom,
    couvreLeGroupe: societe.couvreLeGroupe,
    ordre: societe.ordre,
    referents: societe.referents.map((ligne) => ligne.utilisateur),
    membres: societe._count.utilisateurs,
    coordonnees: {
      raisonSociale: societe.raisonSociale,
      formeJuridique: societe.formeJuridique,
      adresseSiege: societe.adresseSiege,
      siren: societe.siren,
      representantNom: societe.representantNom,
      representantQualite: societe.representantQualite,
    },
  }));
}

/**
 * Les sociétés où CETTE personne peut faire naître une fiche : les siennes
 * qui portent des affaires — toutes, si elle est rattachée au Groupe.
 */
export async function societesPorteusesDe(contexte: Contexte) {
  const porteuses = await db.societe.findMany({
    where: { couvreLeGroupe: false },
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    select: { code: true, nom: true },
  });
  if (contexte.societes.toutLeGroupe) return porteuses;
  return porteuses.filter((societe) => contexte.societes.codes.includes(societe.code));
}

/**
 * La société d'une fiche qui naît : celle demandée, ou l'entité active, ou la
 * première des siennes. Refuse le Groupe, une société inconnue, et une
 * société qui n'est pas la sienne.
 */
export async function choisirSocietePorteuse(
  demandee: string | null | undefined,
  contexte: Contexte,
): Promise<ResultatService<string>> {
  const permises = await societesPorteusesDe(contexte);
  if (permises.length === 0) {
    return echecDroit(
      "Vous n'êtes rattaché à aucune société : demandez à qui gère les utilisateurs de vous rattacher à la vôtre.",
    );
  }

  const code = demandee ?? contexte.entite;
  if (permises.some((societe) => societe.code === code)) return reussite(code);
  // L'entité active n'est pas l'une des siennes (un cookie d'une autre
  // session) : on retombe sur sa première société plutôt que de refuser.
  if (!demandee) return reussite(permises[0].code);

  const existante = await db.societe.findUnique({ where: { code: demandee } });
  if (!existante) return echec("Cette société n'existe pas.", { entite: ["Société inconnue."] });
  if (existante.couvreLeGroupe) {
    return echec(
      "Le Groupe ne porte aucune affaire : choisissez la société qui la portera.",
      { entite: ["Choisissez une société, pas le Groupe."] },
    );
  }
  return echecDroit(`Vous n'êtes pas rattaché à ${existante.nom}.`);
}

/**
 * LA SOCIÉTÉ D'UN CANDIDAT QUI NAÎT (11/12/2026). Comme une affaire
 * (`choisirSocietePorteuse`) : jamais le Groupe, jamais une société qui
 * n'est pas la sienne. À l'ÉCRAN (`exigee`), qui a plusieurs sociétés — un
 * Founder, un multi-société — doit CHOISIR ; qui n'en a qu'une la reçoit
 * d'office. L'import et l'API ne l'exigent pas : société du contexte.
 */
export async function choisirSocieteDuCandidat(
  demandee: string | null | undefined,
  contexte: Contexte,
  options: { exigee?: boolean } = {},
): Promise<ResultatService<string>> {
  if (!demandee && options.exigee) {
    const permises = await societesPorteusesDe(contexte);
    if (permises.length > 1) {
      return echec("Choisissez la société qui porte ce candidat.", { entite: ["Quelle société ?"] });
    }
  }
  return choisirSocietePorteuse(demandee, contexte);
}

// -----------------------------------------------------------------------------
//  Un compte d'une autre société
// -----------------------------------------------------------------------------

/**
 * Ce qu'on peut dire d'un compte qu'on ne voit pas : chez qui il est ouvert,
 * qui le suit, et à quel Founder référent demander l'accès. C'est tout — ni
 * contact, ni affaire, ni chiffre (règle 32).
 */
export async function decrireCompteAilleurs(compteId: string) {
  const compte = await db.compte.findUnique({
    where: { id: compteId },
    select: {
      id: true,
      nom: true,
      entite: true,
      proprietaire: { select: { prenom: true, nom: true } },
      societe: {
        select: {
          nom: true,
          referents: {
            where: { utilisateur: { actif: true } },
            select: { utilisateur: { select: { prenom: true, nom: true } } },
          },
        },
      },
    },
  });
  if (!compte) return null;

  const suivi = compte.proprietaire
    ? nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom)
    : null;
  const referents = compte.societe.referents.map((ligne) =>
    nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom),
  );
  return {
    id: compte.id,
    nom: compte.nom,
    societe: compte.societe.nom,
    suiviPar: suivi,
    referents,
    phrase:
      `Compte déjà ouvert chez ${compte.societe.nom}` +
      (suivi ? `, suivi par ${suivi}` : "") +
      (referents.length > 0 ? ` — Founder référent : ${referents.join(", ")}` : "") +
      ".",
  };
}

/**
 * Refuse si l'on ne peut pas LIRE — ou ÉCRIRE — sur ce compte. Le refus dit
 * chez qui il est ouvert et à qui demander l'accès : la seule information
 * qu'on donne d'un compte d'une autre société.
 */
export async function exigerAccesAuCompte(
  compteId: string,
  contexte: Contexte,
  { ecriture, perimetre }: { ecriture: boolean; perimetre?: Perimetre },
): Promise<EchecService | null> {
  const compte = await db.compte.findUnique({
    where: { id: compteId },
    select: { id: true, entite: true, proprietaireId: true },
  });
  if (!compte) return echecIntrouvable("Cette entreprise n'existe plus.");

  const p = perimetre ?? (await perimetreDe(contexte));
  // Dans sa société (ou à soi) : la règle ordinaire s'applique ensuite.
  if (p.total || compte.proprietaireId === contexte.utilisateurId) return null;
  const dansSaSociete = compteVisible({ ...p, partages: [] }, compte);
  if (dansSaSociete) return null;
  if (comptesPartages(p, ecriture).includes(compte.id)) return null;
  // Un compte LIBRE se travaille dans tout le groupe (08/12/2026) : on y
  // consigne un appel, une relance, un besoin, un nouveau contact — sans qu'il
  // change de porteur.
  if (contexte.utilisateurId && (await comptesLibres(db, [compte.id])).has(compte.id)) return null;

  const ailleurs = await decrireCompteAilleurs(compte.id);
  const lectureSeule = comptesPartages(p).includes(compte.id);
  return echecDroit(
    lectureSeule
      ? "Votre accès à ce compte est en lecture seule : demandez l'écriture au Founder référent."
      : `${ailleurs?.phrase ?? "Ce compte appartient à une autre société."} Demandez l'accès pour y travailler.`,
    "PERIMETRE",
  );
}

/**
 * LES SOCIÉTÉS D'UN CONTACT QUI NAÎT (11/12/2026 ; avant, une seule, celle de
 * son compte). Par défaut, celle de son compte — même si l'on n'y est pas : un
 * accès partagé permet d'y travailler (décision de Louis) —, sinon la société
 * de qui le saisit. Demandées, chacune doit être une société que l'on porte
 * (ou celle du compte) ; jamais le Groupe, au moins une. Triées, sans doublon.
 */
export async function societesDuNouveauContact(
  compteId: string | null | undefined,
  demandees: readonly string[] | null | undefined,
  contexte: Contexte,
): Promise<ResultatService<string[]>> {
  let duCompte: string | null = null;
  if (compteId) {
    const compte = await db.compte.findUnique({ where: { id: compteId }, select: { entite: true } });
    if (!compte) return echecIntrouvable("Cette entreprise n'existe plus.");
    duCompte = compte.entite;
  }
  if (!demandees || demandees.length === 0) {
    if (duCompte) return reussite([duCompte]);
    const choix = await choisirSocietePorteuse(null, contexte);
    return choix.succes ? reussite([choix.donnees]) : choix;
  }
  const permises = new Set((await societesPorteusesDe(contexte)).map((societe) => societe.code));
  if (duCompte) permises.add(duCompte);
  const voulues = [...new Set(demandees)].sort();
  const refusees = voulues.filter((code) => !permises.has(code));
  if (refusees.length > 0) return refusSocietes(refusees);
  return reussite(voulues);
}

/** Une société proposée sur un contact, et si l'on peut l'ajouter ou la retirer. */
export type ChoixSocieteContact = { code: string; nom: string; modifiable: boolean };

/**
 * Les sociétés que l'écran propose pour un contact (11/12/2026) : toutes
 * celles qui portent des affaires, jamais le Groupe ; `modifiable` dit celles
 * que l'on porte soi-même — la même règle que `verifierSocietesDuContact`,
 * qui revérifie à l'écriture (règle 15). Une lecture de noms, sans droit.
 */
export async function lireChoixSocietesContact(contexte: Contexte): Promise<ChoixSocieteContact[]> {
  const [toutes, porteuses] = await Promise.all([
    db.societe.findMany({
      where: { couvreLeGroupe: false },
      orderBy: [{ ordre: "asc" }, { nom: "asc" }],
      select: { code: true, nom: true },
    }),
    societesPorteusesDe(contexte),
  ]);
  const miennes = new Set(porteuses.map((societe) => societe.code));
  return toutes.map((societe) => ({ ...societe, modifiable: miennes.has(societe.code) }));
}

/**
 * CHANGER LES SOCIÉTÉS D'UN CONTACT (11/12/2026, miroir de la règle 15) : on
 * n'ajoute ni ne retire QUE des sociétés que l'on porte soi-même — retirer
 * une société où l'on n'est pas couperait l'accès d'un collègue —, et il en
 * reste au moins une. Un rattachement au Groupe porte toutes les sociétés
 * (`societesPorteusesDe`). Rend la liste voulue, triée.
 */
export async function verifierSocietesDuContact(
  actuelles: readonly string[],
  demandees: readonly string[],
  contexte: Contexte,
): Promise<ResultatService<string[]>> {
  const voulues = [...new Set(demandees)].sort();
  if (voulues.length === 0) {
    return echec("Un contact appartient à une société au moins.", { societes: ["Choisissez au moins une société."] });
  }
  const permises = new Set((await societesPorteusesDe(contexte)).map((societe) => societe.code));
  const touchees = [
    ...voulues.filter((code) => !actuelles.includes(code)),
    ...actuelles.filter((code) => !voulues.includes(code)),
  ];
  const refusees = touchees.filter((code) => !permises.has(code));
  if (refusees.length > 0) return refusSocietes(refusees);
  return reussite(voulues);
}

async function refusSocietes(codes: readonly string[]): Promise<ResultatService<never>> {
  const connues = await db.societe.findMany({
    where: { code: { in: [...codes] } },
    select: { code: true, nom: true, couvreLeGroupe: true },
  });
  const inconnues = codes.filter((code) => !connues.some((societe) => societe.code === code));
  if (inconnues.length > 0) return echec("Cette société n'existe pas.", { societes: ["Société inconnue."] });
  if (connues.some((societe) => societe.couvreLeGroupe)) {
    return echec("Un contact appartient à une société, jamais au Groupe.", {
      societes: ["Choisissez une société, pas le Groupe."],
    });
  }
  const noms = connues.map((societe) => societe.nom).join(", ");
  return echecDroit(
    `Vous n'êtes pas rattaché à ${noms} : seul un collègue de cette société peut l'ajouter ou la retirer.`,
  );
}

// -----------------------------------------------------------------------------
//  Administration : sociétés, référents, rattachements
// -----------------------------------------------------------------------------

/**
 * Ajoute une société — sans livraison, c'est tout l'intérêt. Son CODE ne
 * changera plus jamais (règle 14) : il est recopié sur chaque fiche et dans
 * le journal. Son nom, lui, se renomme ici.
 */
export async function enregistrerSociete(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ code: string }>> {
  const analyse = schemaSociete.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "AGENCE");
  if (refus) return refus;

  const { code, nom, ordre } = analyse.data;
  const existante = await db.societe.findUnique({ where: { code } });
  await db.$transaction(async (transaction) => {
    if (existante) {
      const modifiee = await transaction.societe.update({
        where: { code },
        data: { nom, ordre: ordre ?? existante.ordre },
      });
      await journaliserModification(transaction, "SOCIETE", code, existante, modifiee, contexte);
      return;
    }
    await transaction.societe.create({ data: { code, nom, ordre: ordre ?? 99 } });
    await journaliserCreation(transaction, "SOCIETE", code, contexte);
  });
  return reussite({ code });
}

/**
 * LES COORDONNÉES LÉGALES d'une société (lot 11b) : raison sociale, forme,
 * siège, SIREN, représentant. Les contrats générés les impriment ; une
 * coordonnée vide reste « [à compléter] ». Même droit que la société
 * elle-même ; chaque changement est journalisé.
 */
export async function enregistrerCoordonneesSociete(
  code: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ code: string }>> {
  const analyse = schemaCoordonneesSociete.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerDroit(contexte, "gerer", "AGENCE");
  if (refus) return refus;
  const donnees = analyse.data;
  if (donnees.siren && !cleDeLuhnValide(donnees.siren)) {
    return echec("Ce SIREN n'est pas valide : sa clé de contrôle ne correspond pas.", { siren: ["SIREN invalide."] });
  }
  const existante = await db.societe.findUnique({ where: { code } });
  if (!existante) return echecIntrouvable("Cette société n'existe pas.");
  await db.$transaction(async (transaction) => {
    const modifiee = await transaction.societe.update({ where: { code }, data: donnees });
    await journaliserModification(transaction, "SOCIETE", code, existante, modifiee, contexte);
  });
  return reussite({ code });
}

/** Les Founders référents d'une société : ceux à qui l'on demande l'accès. */
export async function definirReferents(
  code: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ code: string }>> {
  const analyse = schemaReferentsSociete.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "AGENCE");
  if (refus) return refus;

  const societe = await db.societe.findUnique({ where: { code } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");

  const actifs = await db.utilisateur.count({
    where: { id: { in: analyse.data.utilisateurIds }, actif: true },
  });
  if (actifs !== analyse.data.utilisateurIds.length) {
    return echec("Un référent choisi n'existe pas ou n'est plus en poste.");
  }

  const avant = await db.societeReferent.findMany({
    where: { societeCode: code },
    select: { utilisateurId: true },
  });
  const liste = (ids: string[]) => [...ids].sort().join(", ");

  await db.$transaction(async (transaction) => {
    await transaction.societeReferent.deleteMany({ where: { societeCode: code } });
    await transaction.societeReferent.createMany({
      data: analyse.data.utilisateurIds.map((utilisateurId) => ({ societeCode: code, utilisateurId })),
    });
    // La liste des identifiants, avant et après : qui répondait aux
    // demandes d'accès, et qui y répond désormais.
    await journaliserModification(
      transaction,
      "SOCIETE",
      code,
      { referents: liste(avant.map((ligne) => ligne.utilisateurId)) },
      { referents: liste(analyse.data.utilisateurIds) },
      contexte,
    );
  });
  return reussite({ code });
}

/**
 * Les sociétés qu'on peut donner à quelqu'un, ou la raison du refus.
 *
 * ON NE DONNE PAS CE QU'ON N'A PAS (règle 15) : rattacher quelqu'un au Groupe,
 * ou à une société qu'on ne voit pas soi-même, est refusé — sinon gérer les
 * utilisateurs ouvrirait toutes les sociétés à un complice. Qui est au Groupe
 * — par rattachement ou par l'habilitation verrouillée — les donne toutes.
 *
 * ÉCRITE UNE FOIS pour les deux portes : rattacher une fiche existante, et
 * créer une fiche avec ses sociétés (`inviterUtilisateur`). Écrite deux fois,
 * l'une aurait fini par laisser passer ce que l'autre refuse.
 */
export async function verifierSocietesAttribuables(
  codesDemandes: readonly string[],
  contexte: Contexte,
): Promise<{ codes: string[]; refus: null } | { codes: null; refus: string }> {
  const codes = [...new Set(codesDemandes)].sort();
  const societes = await db.societe.findMany({ where: { code: { in: codes } } });

  const inconnue = codes.find((code) => !societes.some((societe) => societe.code === code));
  if (inconnue) return { codes: null, refus: `la société « ${inconnue} » n'existe pas` };

  const auDela = societes.find(
    (societe) =>
      !contexte.societes.toutLeGroupe &&
      (societe.couvreLeGroupe || !contexte.societes.codes.includes(societe.code)),
  );
  if (auDela) {
    return {
      codes: null,
      refus: `vous ne pouvez pas rattacher quelqu'un à ${auDela.nom} : vous n'y êtes pas rattaché vous-même`,
    };
  }
  return { codes, refus: null };
}

/** Met la première lettre d'un motif de refus en capitale, pour un message seul. */
function phrase(motif: string): string {
  return `${motif.charAt(0).toUpperCase()}${motif.slice(1)}.`;
}

/**
 * Rattache une personne à ses sociétés — une ou plusieurs. C'est ce qui
 * décide de ce qu'elle voit : le changement est journalisé sur sa fiche,
 * comme un champ « Sociétés ».
 *
 * SES PROPRES SOCIÉTÉS, seul le COSMIC FOUNDER les règle (lot 10·0) — reconnu
 * à son verrou, jamais à son nom (règle 15). Il est au Groupe d'office, donc
 * ne s'ouvre rien qu'il ne voie déjà : il range sa fiche. Pour tout autre,
 * c'est la même règle que l'habilitation — on ne décide pas soi-même de ce
 * qu'on voit.
 */
export async function rattacherAuxSocietes(
  utilisateurId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ codes: string[] }>> {
  const analyse = schemaSocietesUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refus) return refus;

  const verification = await verifierSocietesAttribuables(analyse.data.codes, contexte);
  if (verification.refus !== null) return echecDroit(phrase(verification.refus));
  const { codes } = verification;

  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: {
      id: true,
      anonymiseLe: true,
      societes: { select: { societeCode: true } },
      habilitation: { select: { verrouillee: true } },
    },
  });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (fiche.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");

  // Les sociétés du compte créateur ne changent que par lui (09/12/2026).
  const refusCreateur = await refusSurLeCreateur(utilisateurId, contexte);
  if (refusCreateur) return refusCreateur;

  if (utilisateurId === contexte.utilisateurId && fiche.habilitation?.verrouillee !== true) {
    return echecDroit(
      "Vous ne pouvez pas changer vos propres sociétés : demandez-le à quelqu'un qui gère les utilisateurs.",
    );
  }

  const avant = fiche.societes.map((ligne) => ligne.societeCode).sort().join(", ");
  const apres = codes.join(", ");
  if (avant === apres) return reussite({ codes });

  await db.$transaction(async (transaction) => {
    await transaction.utilisateurSociete.deleteMany({ where: { utilisateurId } });
    await transaction.utilisateurSociete.createMany({
      data: codes.map((societeCode) => ({ utilisateurId, societeCode })),
    });
    await journaliserModification(
      transaction,
      "UTILISATEUR",
      utilisateurId,
      { societes: avant },
      { societes: apres },
      contexte,
    );
  });
  return reussite({ codes });
}
