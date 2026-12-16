/**
 * =============================================================================
 *  Répartir des prospects entre BM — le calcul pur (lot « Listes par BM »)
 * =============================================================================
 *  Décisions de Louis du 16/12/2026. Un Founder filtre des contacts, choisit
 *  des BM et un mode ; chaque BM reçoit sa liste. Ce fichier ne lit pas la
 *  base : `services/repartition.ts` assemble les comptes, l'APERÇU et
 *  l'EXÉCUTION relisent ce même calcul — ce qu'on a vu est ce qui s'écrit.
 *
 *  ON NE COUPE JAMAIS UN COMPTE ENTRE DEUX BM. Pour chaque compte :
 *    · attribué à A : il va à A, si A est parmi les BM choisis — sinon tous
 *      ses contacts sont écartés et nommés ;
 *    · non attribué, avec un contact déjà dans une liste active de B : il va
 *      à B (même règle) ;
 *    · un contact RÉSERVÉ par B (règle 54) entraîne le compte chez B, sauf
 *      conflit avec ce qui précède : alors le contact est écarté et nommé ;
 *    · sinon, le compte est libre : il va au BM le moins chargé (parts
 *      égales), ou à celui qui a encore de la place (nombre par BM).
 *
 *  Par défaut, seuls les contacts hors de toute liste active sont répartis.
 *  Avec « redistribuer aussi ceux déjà en liste », un compte dont TOUS les
 *  contacts en liste font partie de la sélection est déplacé, de préférence
 *  chez un autre BM que le précédent ; sinon il reste chez son BM.
 * =============================================================================
 */

export type ContactARepartir = {
  id: string;
  nom: string;
  oppose: boolean;
  /** Ni archivé, ni d'un compte client ou d'une ESN concurrente. */
  demarchable: boolean;
  /** Un numéro lisible : sans lui, on ne l'appelle pas. */
  telephone: boolean;
  /** La liste active où il est déjà, s'il y en a une. */
  liste: { id: string; nom: string; bmId: string | null; bmLibelle: string } | null;
  /** Réservé (règle 54) : par qui. */
  reservePar: { id: string; libelle: string } | null;
  /** Encore dans la campagne Flunter d'une liste qu'il a quittée. */
  campagneFlunterEnAttente: string | null;
};

export type CompteARepartir = {
  /** L'identifiant du compte, ou « sans-compte:<contact> » pour un contact seul. */
  cle: string;
  nom: string;
  /** Le porteur ACTIF du compte. */
  porteur: { id: string; libelle: string } | null;
  /** Les contacts du compte retenus par le filtre. */
  contacts: ContactARepartir[];
  /**
   * Les BM des listes actives où se trouvent des contacts du compte HORS de
   * la sélection : eux ne bougent pas, le compte reste donc chez eux.
   */
  bmHorsSelection: { id: string | null; libelle: string; liste: string }[];
};

export type BmChoisi = { id: string; libelle: string };

export type ModeRepartition = { type: "EGAL" } | { type: "NOMBRE"; parBm: Record<string, number> };

export type Affectation = {
  contactId: string;
  nom: string;
  compte: string;
  /** La liste active qu'il quitte, pour un déplacement. */
  depuis: { id: string; nom: string } | null;
};

export type PlanRepartition = {
  parBm: { bm: BmChoisi; comptes: number; contacts: Affectation[] }[];
  ecartes: { contactId: string; nom: string; compte: string; raison: string }[];
  /** Déjà dans la liste de leur BM pour cette répartition : rien à faire. */
  dejaPresents: number;
};

type Decision = { bmId: string } | { ecarter: string };

/** Le BM qu'impose le compte, ou la raison de l'écarter ; `null` s'il est libre. */
function bmImpose(compte: CompteARepartir, choisis: ReadonlySet<string>, redistribuer: boolean): Decision | null {
  if (compte.porteur) {
    return choisis.has(compte.porteur.id)
      ? { bmId: compte.porteur.id }
      : { ecarter: `compte attribué à ${compte.porteur.libelle}, qui n'est pas parmi les BM choisis` };
  }

  // Les BM qui tiennent déjà le compte : hors de la sélection, ils restent ;
  // dans la sélection, seulement sans « redistribuer ».
  const tenus = [
    ...compte.bmHorsSelection,
    ...(redistribuer ? [] : compte.contacts.flatMap((c) => (c.liste ? [{ id: c.liste.bmId, libelle: c.liste.bmLibelle, liste: c.liste.nom }] : []))),
  ];
  const differents = [...new Map(tenus.map((t) => [t.id ?? "", t])).values()];
  if (differents.length > 1) {
    return { ecarter: `compte déjà partagé entre ${differents.map((t) => t.libelle).join(" et ")} : à trancher à la main` };
  }
  const tenu = differents[0];
  if (tenu) {
    return tenu.id && choisis.has(tenu.id)
      ? { bmId: tenu.id }
      : { ecarter: `un autre contact du compte est dans la liste « ${tenu.liste} » de ${tenu.libelle}` };
  }

  // Une réservation entraîne le compte chez qui la tient.
  const reservants = [...new Map(compte.contacts.flatMap((c) => (c.reservePar ? [[c.reservePar.id, c.reservePar]] : []))).values()];
  if (reservants.length > 1) {
    return { ecarter: `contacts du compte réservés par ${reservants.map((r) => r.libelle).join(" et ")} : à trancher à la main` };
  }
  const reservant = reservants[0];
  if (reservant) {
    return choisis.has(reservant.id)
      ? { bmId: reservant.id }
      : { ecarter: `réservé par ${reservant.libelle}, qui n'est pas parmi les BM choisis` };
  }
  return null;
}

/** La raison d'écarter UN contact d'un compte déjà affecté, ou `null`. */
function raisonContact(contact: ContactARepartir, bmId: string, redistribuer: boolean): string | null {
  if (contact.oppose) return "opposé au démarchage";
  if (!contact.demarchable) return "archivé, chez un client ou une ESN concurrente";
  if (!contact.telephone) return "sans téléphone";
  if (contact.campagneFlunterEnAttente) return `encore dans la campagne Flunter de la liste « ${contact.campagneFlunterEnAttente} »`;
  if (contact.reservePar && contact.reservePar.id !== bmId) return `réservé par ${contact.reservePar.libelle}, mais le compte va à un autre BM`;
  if (contact.liste && !redistribuer && contact.liste.bmId !== bmId) {
    return `déjà dans la liste « ${contact.liste.nom} » de ${contact.liste.bmLibelle}`;
  }
  return null;
}

/**
 * LE PLAN : pour chaque BM, les contacts qu'il reçoit ; chaque écarté, avec
 * sa raison. `listeDeRepartition` dit, par BM, l'identifiant de sa liste pour
 * cette répartition (s'il en a déjà une) : un contact qui y est déjà ne
 * bouge pas.
 */
export function planifierRepartition(
  comptes: readonly CompteARepartir[],
  bms: readonly BmChoisi[],
  mode: ModeRepartition,
  { redistribuer = false, listeDeRepartition = new Map<string, string>() }: { redistribuer?: boolean; listeDeRepartition?: ReadonlyMap<string, string> } = {},
): PlanRepartition {
  const choisis = new Set(bms.map((bm) => bm.id));
  const charge = new Map(bms.map((bm) => [bm.id, 0]));
  const affectes = new Map<string, Affectation[]>(bms.map((bm) => [bm.id, []]));
  const comptesParBm = new Map<string, Set<string>>(bms.map((bm) => [bm.id, new Set()]));
  const ecartes: PlanRepartition["ecartes"] = [];
  let dejaPresents = 0;

  const affecter = (compte: CompteARepartir, bmId: string) => {
    for (const contact of compte.contacts) {
      const raison = raisonContact(contact, bmId, redistribuer);
      if (raison) {
        ecartes.push({ contactId: contact.id, nom: contact.nom, compte: compte.nom, raison });
        continue;
      }
      if (contact.liste && contact.liste.id === listeDeRepartition.get(bmId)) {
        dejaPresents += 1;
        continue;
      }
      // Sans « redistribuer », un contact déjà chez CE BM (autre liste) reste où il est.
      if (contact.liste && !redistribuer) {
        dejaPresents += 1;
        continue;
      }
      affectes.get(bmId)?.push({
        contactId: contact.id,
        nom: contact.nom,
        compte: compte.nom,
        depuis: contact.liste ? { id: contact.liste.id, nom: contact.liste.nom } : null,
      });
      charge.set(bmId, (charge.get(bmId) ?? 0) + 1);
      comptesParBm.get(bmId)?.add(compte.cle);
    }
  };
  const ecarterTout = (compte: CompteARepartir, raison: string) => {
    for (const contact of compte.contacts) ecartes.push({ contactId: contact.id, nom: contact.nom, compte: compte.nom, raison });
  };

  // 1. Les comptes qui imposent leur BM d'abord : ils pèsent sur la charge.
  const libres: CompteARepartir[] = [];
  for (const compte of comptes) {
    const decision = bmImpose(compte, choisis, redistribuer);
    if (!decision) libres.push(compte);
    else if ("ecarter" in decision) ecarterTout(compte, decision.ecarter);
    else affecter(compte, decision.bmId);
  }

  // 2. Les comptes libres, du plus gros au plus petit, au BM qui a le plus
  // de place. Ordre stable : à charge égale, l'ordre des BM choisis.
  const taille = (compte: CompteARepartir) => compte.contacts.filter((c) => !raisonContact(c, "", true)).length;
  const ordonnes = [...libres].sort((a, b) => taille(b) - taille(a) || a.nom.localeCompare(b.nom, "fr"));
  for (const compte of ordonnes) {
    const precedents = new Set(compte.contacts.flatMap((c) => (c.liste?.bmId ? [c.liste.bmId] : [])));
    const place = (bm: BmChoisi) =>
      mode.type === "EGAL" ? -(charge.get(bm.id) ?? 0) : (mode.parBm[bm.id] ?? 0) - (charge.get(bm.id) ?? 0);
    const candidats = mode.type === "NOMBRE" ? bms.filter((bm) => place(bm) > 0) : [...bms];
    if (candidats.length === 0) {
      ecarterTout(compte, "les nombres demandés par BM sont atteints");
      continue;
    }
    // « Redistribuer » : de préférence un BM différent du précédent.
    const meilleur = [...candidats].sort(
      (a, b) => Number(precedents.has(a.id)) - Number(precedents.has(b.id)) || place(b) - place(a),
    )[0];
    affecter(compte, meilleur.id);
  }

  return {
    parBm: bms.map((bm) => ({ bm, comptes: comptesParBm.get(bm.id)?.size ?? 0, contacts: affectes.get(bm.id) ?? [] })),
    ecartes,
    dejaPresents,
  };
}

/* -----------------------------------------------------------------------------
 *  Réattribuer des COMPTES entre BM (décision de Louis du 16/12/2026)
 * -----------------------------------------------------------------------------
 *  Préalable à « Répartir » : un compte attribué va à son BM, donc des
 *  comptes tous portés par la même personne rendent la répartition inutile.
 *  Ce calcul est le porteur, pas la liste : chaque compte va à UN BM choisi
 *  rattaché à sa société, au moins chargé en contacts, du plus gros compte au
 *  plus petit. Un compte déjà chez un BM choisi ne bouge pas.
 * -------------------------------------------------------------------------- */

export type CompteAReattribuer = { id: string; nom: string; entite: string; porteurId: string | null; contacts: number };
export type BmReattribution = { id: string; libelle: string; societes: readonly string[]; auGroupe: boolean };

export type PlanReattribution = {
  parBm: { bm: BmReattribution; comptes: { id: string; nom: string; contacts: number }[] }[];
  dejaChezUnBmChoisi: number;
  ecartes: { compteId: string; nom: string; raison: string }[];
};

export function planifierReattribution(
  comptes: readonly CompteAReattribuer[],
  bms: readonly BmReattribution[],
): PlanReattribution {
  const choisis = new Set(bms.map((bm) => bm.id));
  const charge = new Map(bms.map((bm) => [bm.id, 0]));
  const parBm = new Map(bms.map((bm) => [bm.id, [] as { id: string; nom: string; contacts: number }[]]));
  const ecartes: PlanReattribution["ecartes"] = [];
  let dejaChezUnBmChoisi = 0;

  const aDeplacer: CompteAReattribuer[] = [];
  for (const compte of comptes) {
    if (compte.porteurId && choisis.has(compte.porteurId)) {
      dejaChezUnBmChoisi += 1;
      charge.set(compte.porteurId, (charge.get(compte.porteurId) ?? 0) + compte.contacts);
    } else aDeplacer.push(compte);
  }
  const ordonnes = [...aDeplacer].sort((a, b) => b.contacts - a.contacts || a.nom.localeCompare(b.nom, "fr"));
  for (const compte of ordonnes) {
    const eligibles = bms.filter((bm) => bm.auGroupe || bm.societes.includes(compte.entite));
    if (eligibles.length === 0) {
      ecartes.push({ compteId: compte.id, nom: compte.nom, raison: `aucun BM choisi n'est rattaché à sa société (${compte.entite})` });
      continue;
    }
    const meilleur = [...eligibles].sort((a, b) => (charge.get(a.id) ?? 0) - (charge.get(b.id) ?? 0))[0];
    parBm.get(meilleur.id)?.push({ id: compte.id, nom: compte.nom, contacts: compte.contacts });
    charge.set(meilleur.id, (charge.get(meilleur.id) ?? 0) + compte.contacts);
  }
  return { parBm: bms.map((bm) => ({ bm, comptes: parBm.get(bm.id) ?? [] })), dejaChezUnBmChoisi, ecartes };
}
