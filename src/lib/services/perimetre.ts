/**
 * =============================================================================
 *  Service — Périmètre : le calcul de la pyramide
 * =============================================================================
 *  `src/lib/perimetre.ts` dit CE QU'EST un périmètre et comment le traduire en
 *  filtre ; ce fichier-ci le CALCULE, et garde l'organigramme cohérent.
 *
 *  POURQUOI DANS LA COUCHE DE SERVICES, et non dans une page : le périmètre
 *  doit valoir pour l'interface, pour l'API et pour l'assistant IA du lot 6.
 *  Calculé une fois ici, il s'applique aux trois.
 *
 *  POURQUOI UNE DESCENTE NIVEAU PAR NIVEAU et non une requête récursive :
 *  PostgreSQL sait le faire (`WITH RECURSIVE`), SQLite aussi, mais chacun à sa
 *  façon, et Prisma ne l'exprime pas. Il faudrait du SQL écrit à la main, donc
 *  attaché à un moteur — exactement ce que la règle 2 de portabilité interdit.
 *  Une requête par niveau coûte trois requêtes pour trois niveaux : sur une
 *  organisation de quelques dizaines de personnes, c'est sans effet mesurable.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { comptesLibres } from "@/lib/prospection";
import {
  estDeSonEquipe,
  PERIMETRE_TOTAL,
  PERIMETRE_VIDE,
  PROFONDEUR_MAX_PYRAMIDE,
  type ComptePartage,
  type Perimetre,
} from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { schemaReattribution } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  aPorteeGroupe,
  exigerDroit,
  exigerLecture,
  peutReattribuer,
  type ActionProtegee,
  type FicheProtegee,
  type ObjetProtege,
} from "@/lib/services/droits";
import { journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";

// -----------------------------------------------------------------------------
//  Calculer un périmètre
// -----------------------------------------------------------------------------

/**
 * Tous les identifiants sous une personne, elle comprise.
 *
 * Les comptes DÉSACTIVÉS sont inclus volontairement : après un départ, les
 * fiches de la personne doivent rester visibles de son responsable — c'est
 * même la condition pour les réattribuer.
 */
export async function descendanceDe(utilisateurId: string): Promise<string[]> {
  const vus = new Set<string>([utilisateurId]);
  let niveau: string[] = [utilisateurId];

  for (
    let profondeur = 0;
    profondeur < PROFONDEUR_MAX_PYRAMIDE && niveau.length > 0;
    profondeur += 1
  ) {
    const enfants = await db.utilisateur.findMany({
      where: { responsableId: { in: niveau } },
      select: { id: true },
    });

    // Filtrer sur « déjà vu » n'est pas une optimisation mais un garde-fou :
    // si un cycle avait été introduit directement en base, en contournant
    // `verifierResponsable`, la descente s'arrêterait au lieu de tourner sans
    // fin.
    niveau = enfants.map((enfant) => enfant.id).filter((id) => !vus.has(id));
    for (const id of niveau) vus.add(id);
  }

  return [...vus];
}

/**
 * Périmètre de lecture et d'écriture de la personne qui agit.
 *
 * À appeler dans chaque service qui touche un objet cloisonné, puis à passer
 * à `exigerDroit`, `exigerLecture` ou au filtre de l'objet (`filtreBesoins`,
 * `filtreMissions`…).
 *
 * DEPUIS LE LOT 9d (règle 32), LA PORTÉE « GROUPE » N'OUVRE PLUS TOUT : elle
 * ouvre toute la PYRAMIDE, et ce sont les sociétés de la personne qui bornent
 * le reste. Seul qui cumule la portée groupe et le rattachement au Groupe
 * VECTIO — les Founders — reçoit le périmètre total.
 *
 * `partages: false` pour un CHIFFRE : un accès partagé ouvre les fiches d'un
 * compte, jamais son CA ni sa marge. Le pilotage, l'explorateur et les
 * tableaux financiers le demandent ainsi, et un compte partagé n'entre donc
 * jamais dans les totaux de qui le regarde.
 */
export async function perimetreDe(
  contexte: Contexte,
  { partages = true }: { partages?: boolean } = {},
): Promise<Perimetre> {
  const groupe = aPorteeGroupe(contexte);
  if (groupe && contexte.societes.toutLeGroupe) return PERIMETRE_TOTAL;

  // Aucune identité établie : rien n'est visible. Une base vide n'ouvre pas
  // tout, elle ne montre rien. (Un visiteur sans identité n'a de toute façon
  // aucune habilitation : la ligne au-dessus ne le concerne jamais.)
  if (!contexte.utilisateurId) return PERIMETRE_VIDE;

  const [utilisateurIds, ouverts] = await Promise.all([
    // Portée groupe : toute la pyramide, ce qui revient à tout le monde.
    groupe
      ? db.utilisateur.findMany({ select: { id: true } }).then((tous) => tous.map((u) => u.id))
      : descendanceDe(contexte.utilisateurId),
    partages ? accesOuverts(contexte.utilisateurId) : Promise.resolve([]),
  ]);

  return {
    total: false,
    utilisateurIds,
    soi: contexte.utilisateurId,
    orphelins: groupe,
    societes: contexte.societes.toutLeGroupe ? "TOUTES" : contexte.societes.codes,
    partages: ouverts,
  };
}

/**
 * Les accès partagés EN VIGUEUR d'une personne : accordés, non révoqués, et
 * pas encore échus. L'échéance se constate ICI, à chaque lecture — aucun
 * minuteur ne passe les fermer (règle 20), et c'est ce qui les rend exacts :
 * un accès « jusqu'au 30 » cesse le 30, sans que personne n'ait rien lancé.
 */
export async function accesOuverts(
  utilisateurId: string,
  maintenant: Date = new Date(),
): Promise<ComptePartage[]> {
  const lignes = await db.accesCompte.findMany({
    where: {
      utilisateurId,
      statut: "ACCORDE",
      OR: [{ expireLe: null }, { expireLe: { gt: maintenant } }],
    },
    select: { compteId: true, niveau: true },
  });
  return lignes.map((ligne) => ({ compteId: ligne.compteId, ecriture: ligne.niveau === "ECRITURE" }));
}

// -----------------------------------------------------------------------------
//  Les deux garde-fous que les services appellent
// -----------------------------------------------------------------------------
//
//  `droits.ts` ne fait aucune requête, et c'est ce qui le rend testable sans
//  base : il reçoit le périmètre déjà calculé. Ces deux fonctions font la
//  jonction — elles calculent, puis délèguent la décision. Les services
//  appellent celles-ci ; la matrice reste l'unique endroit qui décide.
//

/**
 * Refuse une ÉCRITURE hors du périmètre. À appeler APRÈS la relecture de la
 * fiche (le journal l'exige de toute façon) et AVANT l'écriture.
 */
export async function exigerDroitSurFiche(
  contexte: Contexte,
  action: ActionProtegee,
  objet: ObjetProtege,
  fiche?: FicheProtegee,
): Promise<EchecService | null> {
  const refus = exigerDroit(contexte, action, objet, fiche, await perimetreDe(contexte));
  // UN CONTACT LIBRE SE TRAVAILLE PAR TOUS (décision de Louis du 08/12/2026) :
  // sans porteur, chez un compte libre, chacun y consigne son appel, son statut
  // ou une opposition. Seul un refus de PÉRIMÈTRE cède — la permission et le
  // mode « voir comme » ont déjà répondu. Changer son porteur reste aux
  // Founders (`refusChangementDePorteur`).
  if (
    refus?.code === "PERIMETRE" &&
    contexte.utilisateurId &&
    action === "modifier" &&
    objet === "CONTACT" &&
    fiche &&
    !fiche.proprietaireId &&
    fiche.compteId &&
    (await comptesLibres(db, [fiche.compteId])).has(fiche.compteId)
  ) {
    return null;
  }
  return refus;
}

/**
 * LES FICHES QU'UN ÉCRAN PEUT PROPOSER D'ÉCRIRE (édition sur place, 10/12/2026) :
 * la même décision que `exigerDroitSurFiche`, pour toute une liste d'un coup —
 * un seul calcul du périmètre, une seule requête pour les comptes libres. Une
 * case ne s'ouvre que si le service l'accepterait : rien en « voir comme »
 * (`exigerEcriture`), rien hors périmètre, sauf un contact libre (ci-dessus).
 * L'écran ne décide rien : le service revérifie à l'écriture (règle 15).
 */
export async function fichesModifiables(
  contexte: Contexte,
  objet: ObjetProtege,
  fiches: readonly (FicheProtegee & { id: string })[],
): Promise<Set<string>> {
  const modifiables = new Set<string>();
  if (fiches.length === 0) return modifiables;
  const perimetre = await perimetreDe(contexte);
  const peutEtreLibre: (FicheProtegee & { id: string; compteId: string })[] = [];
  for (const fiche of fiches) {
    const refus = exigerDroit(contexte, "modifier", objet, fiche, perimetre);
    if (!refus) modifiables.add(fiche.id);
    else if (refus.code === "PERIMETRE" && objet === "CONTACT" && contexte.utilisateurId && !fiche.proprietaireId && fiche.compteId) {
      peutEtreLibre.push({ ...fiche, compteId: fiche.compteId });
    }
  }
  if (peutEtreLibre.length > 0) {
    const libres = await comptesLibres(db, [...new Set(peutEtreLibre.map((f) => f.compteId))]);
    for (const fiche of peutEtreLibre) if (libres.has(fiche.compteId)) modifiables.add(fiche.id);
  }
  return modifiables;
}

/** Refuse une LECTURE hors du périmètre, pour les objets cloisonnés. */
export async function exigerLectureDansPerimetre(
  contexte: Contexte,
  objet: ObjetProtege,
  fiche: FicheProtegee | undefined,
): Promise<EchecService | null> {
  return exigerLecture(contexte, objet, fiche, await perimetreDe(contexte));
}

/**
 * Les collaborateurs du périmètre, pour les menus déroulants (« filtrer par
 * ingénieur d'affaires ») et l'écran de réattribution. Triés comme partout
 * ailleurs : nom, puis prénom.
 */
export async function listerPerimetre(contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);

  return db.utilisateur.findMany({
    // ACTIFS SEULEMENT : une personne partie ne se choisit plus dans un
    // filtre. Ses affaires, elles, restent comptées dans le périmètre de son
    // responsable (`descendanceDe` garde les désactivés) — on ne perd aucun
    // chiffre, on cesse seulement de proposer son nom.
    where: perimetre.total
      ? { actif: true }
      : { id: { in: [...perimetre.utilisateurIds] }, actif: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      intitulePoste: true,
      habilitation: { select: { id: true, nom: true } },
      actif: true,
      responsableId: true,
      agence: { select: { id: true, nom: true, entite: true } },
    },
  });
}

/**
 * Les collaborateurs À QUI l'on peut confier un portefeuille (lot 9b) : son
 * périmètre, actifs, soi-même exclu.
 *
 * POURQUOI PAS `listerOptionsUtilisateurs` : celui-là remonte TOUS les
 * collaborateurs actifs du groupe, ce qui convient à un filtre mais pas à une
 * attribution. Proposer quelqu'un hors de son périmètre fabriquerait un
 * bouton qui ment — le service refuserait après coup, et la personne
 * chercherait son erreur ailleurs.
 *
 * SOI-MÊME EST EXCLU parce qu'attribuer un compte à soi n'est pas une
 * attribution : c'est ce qu'on fait en créant la fiche, et le service
 * n'écrirait rien (le propriétaire ne change pas).
 */
export async function listerCollaborateursAQuiAttribuer(
  contexte: Contexte,
): Promise<{ id: string; libelle: string }[]> {
  const perimetre = await perimetreDe(contexte);

  const collaborateurs = await db.utilisateur.findMany({
    where: {
      actif: true,
      ...(perimetre.total ? {} : { id: { in: [...perimetre.utilisateurIds] } }),
      ...(contexte.utilisateurId ? { NOT: { id: contexte.utilisateurId } } : {}),
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true, intitulePoste: true },
  });

  return collaborateurs.map((collaborateur) => ({
    id: collaborateur.id,
    libelle: collaborateur.intitulePoste
      ? `${nomComplet(collaborateur.prenom, collaborateur.nom)} — ${collaborateur.intitulePoste}`
      : nomComplet(collaborateur.prenom, collaborateur.nom),
  }));
}

// -----------------------------------------------------------------------------
//  Garder l'organigramme cohérent
// -----------------------------------------------------------------------------

/**
 * Vérifie qu'un rattachement ne referme pas la pyramide sur elle-même.
 *
 * Un cycle (A responsable de B, B responsable de A) ne rendrait pas seulement
 * l'organigramme faux : il donnerait à chacun le périmètre de l'autre, donc à
 * deux ingénieurs d'affaires la vue de tout ce qui est au-dessus d'eux. C'est
 * un trou de cloisonnement, pas une coquetterie de modélisation — d'où le
 * refus, et non une simple alerte.
 */
export async function verifierResponsable(
  utilisateurId: string,
  responsableId: string | null,
): Promise<EchecService | null> {
  if (!responsableId) return null;

  if (responsableId === utilisateurId) {
    return echec("Personne ne peut être son propre responsable.", {
      responsableId: ["Choisissez quelqu'un d'autre."],
    });
  }

  // Le responsable désigné ne doit pas se trouver SOUS la personne : sinon
  // chacun finirait dans le périmètre de l'autre.
  const sousLui = await descendanceDe(utilisateurId);
  if (!sousLui.includes(responsableId)) return null;

  const [personne, responsable] = await Promise.all([
    db.utilisateur.findUnique({ where: { id: utilisateurId }, select: { prenom: true, nom: true } }),
    db.utilisateur.findUnique({ where: { id: responsableId }, select: { prenom: true, nom: true } }),
  ]);

  const nomPersonne = personne ? nomComplet(personne.prenom, personne.nom) : "cette personne";
  const nomResponsable = responsable ? nomComplet(responsable.prenom, responsable.nom) : "ce responsable";

  return echec(
    `${nomResponsable} est déjà sous ${nomPersonne} dans l'organigramme : ce rattachement créerait une boucle.`,
    { responsableId: [`${nomResponsable} dépend déjà de ${nomPersonne}.`] },
  );
}

// -----------------------------------------------------------------------------
//  Réattribuer un portefeuille
// -----------------------------------------------------------------------------

/** Objets qu'une réattribution déplace, dans l'ordre d'affichage du récapitulatif. */
export const OBJETS_REATTRIBUABLES = [
  "COMPTE",
  "CONTACT",
  "BESOIN",
  "CANDIDAT",
  "POSITIONNEMENT",
] as const;

export type ObjetReattribuable = (typeof OBJETS_REATTRIBUABLES)[number];

export type Reattribution = Record<ObjetReattribuable, number>;

/** Ce que porte un collaborateur, sans rien écrire : à montrer avant de confirmer. */
export async function compterPortefeuille(utilisateurId: string): Promise<Reattribution> {
  const [comptes, contacts, besoins, candidats, positionnements] = await Promise.all([
    db.compte.count({ where: { proprietaireId: utilisateurId } }),
    db.contact.count({ where: { proprietaireId: utilisateurId } }),
    db.besoin.count({ where: { proprietaireId: utilisateurId } }),
    db.candidat.count({ where: { proprietaireId: utilisateurId } }),
    db.positionnement.count({ where: { proprietaireId: utilisateurId } }),
  ]);

  return { COMPTE: comptes, CONTACT: contacts, BESOIN: besoins, CANDIDAT: candidats, POSITIONNEMENT: positionnements };
}

/**
 * Transfère tout le portefeuille d'un collaborateur vers un autre : départ,
 * congé, rééquilibrage.
 *
 * TROIS CHOSES IMPORTANTES ICI.
 *
 *  1. LES DEUX PERSONNES DOIVENT ÊTRE DANS LE PÉRIMÈTRE de qui réattribue. Un
 *     responsable d'agence redistribue son équipe ; il ne se sert pas dans
 *     celle du voisin, et il n'envoie pas un portefeuille ailleurs.
 *  2. CHAQUE FICHE EST JOURNALISÉE séparément. Une seule ligne « 120 fiches
 *     réattribuées » ne dirait pas, trois mois plus tard, qui suivait tel
 *     compte le jour où il a été perdu. Le journal des modifications est
 *     précisément là pour cette question (section 3 ter de la vision).
 *  3. TOUT EN UNE TRANSACTION : un transfert à moitié fait laisserait un
 *     portefeuille coupé en deux, sans moyen de savoir où il s'est arrêté.
 *
 *  Les fiches ARCHIVÉES sont déplacées comme les autres : elles appartiennent
 *  au portefeuille, et une restauration future doit retomber sur quelqu'un de
 *  présent.
 */
export async function reattribuerPortefeuille(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Reattribution>> {
  const analyse = schemaReattribution.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { deId, versId } = analyse.data;
  if (deId === versId) {
    return echec("Le collaborateur de départ et celui d'arrivée sont les mêmes.");
  }

  // Le droit vient de la matrice, jamais d'un raisonnement local (règle 15) :
  // un responsable d'agence n'administre pas les utilisateurs, et doit
  // pourtant pouvoir redistribuer son équipe.
  if (!peutReattribuer(contexte)) {
    return echec(
      `Votre habilitation (${contexte.habilitation.nom}) ne permet pas de réattribuer un portefeuille.`,
    );
  }

  // Les DEUX collaborateurs doivent être dans le périmètre : on redistribue à
  // l'intérieur de son équipe, on ne se sert pas dans celle du voisin et on
  // n'envoie rien ailleurs.
  const perimetre = await perimetreDe(contexte);
  const dansLePerimetre = (id: string) => perimetre.total || perimetre.utilisateurIds.includes(id);

  if (!dansLePerimetre(deId) || !dansLePerimetre(versId)) {
    return echec(
      "Vous ne pouvez réattribuer des fiches qu'entre deux collaborateurs de votre périmètre.",
    );
  }

  const [de, vers] = await Promise.all([
    db.utilisateur.findUnique({ where: { id: deId }, select: { id: true, prenom: true, nom: true } }),
    db.utilisateur.findUnique({ where: { id: versId }, select: { id: true, prenom: true, nom: true, actif: true } }),
  ]);

  if (!de) return echecIntrouvable("Le collaborateur de départ n'existe plus.");
  // Le portefeuille du compte créateur ne se transfère pas d'office (09/12/2026).
  const refusCreateur = await refusSurLeCreateur(deId, contexte);
  if (refusCreateur) return refusCreateur;
  if (!vers) return echecIntrouvable("Le collaborateur d'arrivée n'existe plus.");
  if (!vers.actif) {
    return echec(
      `${nomComplet(vers.prenom, vers.nom)} est désactivé : choisissez quelqu'un en poste.`,
    );
  }

  const deplacees = await db.$transaction((transaction) =>
    transfererPortefeuille(transaction, deId, versId, contexte),
  );

  return reussite(deplacees);
}

/**
 * Le transfert lui-même, dans la transaction de l'appelant, SANS AUCUN
 * CONTRÔLE : c'est à l'appelant d'avoir vérifié les droits et le périmètre.
 * Deux appelants, et deux seulement — la réattribution ci-dessus et le départ
 * d'un utilisateur (`depart-utilisateur.ts`), qui y ajoute missions, tâches
 * et équipe. Écrit une fois pour que les deux déplacent exactement la même
 * chose : un départ qui oublierait les candidats laisserait des dossiers à
 * une personne qui n'est plus là.
 */
export async function transfererPortefeuille(
  transaction: ClientTransaction,
  deId: string,
  versId: string,
  contexte: Contexte,
): Promise<Reattribution> {
  const compte: Reattribution = {
    COMPTE: 0,
    CONTACT: 0,
    BESOIN: 0,
    CANDIDAT: 0,
    POSITIONNEMENT: 0,
  };

  for (const objet of OBJETS_REATTRIBUABLES) {
    // Chaque fiche est relue COMPLÈTE avant d'être écrite : c'est ce que le
    // journal compare (règle 9).
    const fiches = await lireFichesAReattribuer(transaction, objet, deId);

    for (const fiche of fiches) {
      const modifiee = await ecrireProprietaire(transaction, objet, fiche.id, versId);
      await journaliserModification(transaction, objet, fiche.id, fiche, modifiee, contexte);
      compte[objet] += 1;
    }
  }

  return compte;
}

/** Les fiches d'un type porté par quelqu'un, relues en entier. */
async function lireFichesAReattribuer(
  client: ClientTransaction,
  objet: ObjetReattribuable,
  proprietaireId: string,
) {
  const ou = { where: { proprietaireId } };
  switch (objet) {
    case "COMPTE":
      return client.compte.findMany(ou);
    case "CONTACT":
      return client.contact.findMany(ou);
    case "BESOIN":
      return client.besoin.findMany(ou);
    case "CANDIDAT":
      return client.candidat.findMany(ou);
    case "POSITIONNEMENT":
      return client.positionnement.findMany(ou);
  }
}

async function ecrireProprietaire(
  client: ClientTransaction,
  objet: ObjetReattribuable,
  id: string,
  proprietaireId: string,
) {
  const ecriture = { where: { id }, data: { proprietaireId } };
  switch (objet) {
    case "COMPTE":
      return client.compte.update(ecriture);
    case "CONTACT":
      return client.contact.update(ecriture);
    case "BESOIN":
      return client.besoin.update(ecriture);
    case "CANDIDAT":
      return client.candidat.update(ecriture);
    case "POSITIONNEMENT":
      return client.positionnement.update(ecriture);
  }
}

// -----------------------------------------------------------------------------
//  Confier à quelqu'un de son équipe (règle 29)
// -----------------------------------------------------------------------------

/**
 * Le périmètre qui décide À QUI l'on confie : sans les accès partagés — on
 * répartit ce qu'on PORTE, pas un compte qu'une autre société nous laisse
 * travailler (règle 32). Le même pour la vérification et pour les menus.
 */
const perimetreDeLaCascade = (contexte: Contexte) => perimetreDe(contexte, { partages: false });

/**
 * Refus si l'une de ces personnes n'est pas de son équipe (`estDeSonEquipe`),
 * qui la NOMME : « Paul Martin n'est pas dans votre équipe. » Une personne
 * introuvable est refusée de même — on ne confie rien à une fiche inconnue.
 */
export async function refusHorsEquipe(contexte: Contexte, personneIds: readonly string[]): Promise<EchecService | null> {
  const perimetre = await perimetreDeLaCascade(contexte);
  const dehors = [...new Set(personneIds)].filter((id) => !estDeSonEquipe(perimetre, id));
  if (dehors.length === 0) return null;
  const fiches = await db.utilisateur.findMany({ where: { id: { in: dehors } }, select: { id: true, prenom: true, nom: true } });
  const noms = dehors.map((id) => {
    const fiche = fiches.find((f) => f.id === id);
    return fiche ? nomComplet(fiche.prenom, fiche.nom) : "Cette personne";
  });
  return echec(
    noms.length === 1 ? `${noms[0]} n'est pas dans votre équipe.` : `${noms.join(", ")} ne sont pas dans votre équipe.`,
    { bmIds: noms.map((nom) => `${nom} n'est pas dans votre équipe.`) },
  );
}

/** Les menus : ne garde, de ces personnes, que celles de son équipe — ce que le service accepterait. */
export async function gardeSonEquipe<T extends { id: string }>(contexte: Contexte, personnes: readonly T[]): Promise<T[]> {
  const perimetre = await perimetreDeLaCascade(contexte);
  return personnes.filter((personne) => estDeSonEquipe(perimetre, personne.id));
}
