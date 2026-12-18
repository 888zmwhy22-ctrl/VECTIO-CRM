/**
 * =============================================================================
 *  Service — Remonter ses échanges Outlook
 * =============================================================================
 *  Principe 2 de la vision : zéro double saisie. Un email envoyé à un contact
 *  connu est déjà la preuve d'un échange ; le retaper dans le CRM est du temps
 *  perdu.
 *
 *  LA DÉCISION DE CETTE ÉTAPE, et c'est la seule qui méritait réflexion : un
 *  EMAIL s'écrit tout seul, un RENDEZ-VOUS non.
 *
 *    - Un email reçu ou envoyé est un FAIT. Il ne porte aucune marche de
 *      l'entonnoir (`etapeBusinessDe` ne rend rien pour un email), donc rien
 *      n'est à décider : on l'écrit.
 *    - Une entrée d'agenda prouve qu'un rendez-vous a été PLANIFIÉ, pas qu'il
 *      a eu lieu, ni ce qu'il en est sorti. L'écrire comme un P+ ou un RDV en
 *      ferait une marche de l'entonnoir sur la foi d'une invitation — et le
 *      pilotage se remplirait de rendez-vous jamais tenus. La règle du projet
 *      (section 3 bis de la vision) exige d'ailleurs sur ces marches un
 *      compte rendu et une prochaine action datée, que personne ne peut
 *      inventer à la place du commercial.
 *
 *  Les rendez-vous sont donc PROPOSÉS, pas écrits : l'écran les liste, et le
 *  commercial ajoute les deux choses que lui seul sait — ce qui s'est dit, et
 *  ce qu'il fera ensuite. Il ne ressaisit ni la date, ni l'objet, ni
 *  l'interlocuteur : c'est bien « sans ressaisie », mais sans invention.
 *
 *  RIEN N'EST STOCKÉ ENTRE LES DEUX. La liste des rendez-vous à consigner est
 *  relue chez Microsoft à chaque affichage, et un rendez-vous consigné en
 *  disparaît parce que son identifiant externe est désormais en base. Pas de
 *  table de propositions à tenir à jour, donc rien qui puisse être périmé —
 *  et rien de plus à conserver au titre du RGPD.
 *
 *  RIEN NE SE DÉCLENCHE TOUT SEUL (règle 20) : aucune tâche planifiée, aucun
 *  minuteur. On remonte ses échanges quand on le demande.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  listerMessages,
  listerRendezVous,
  type Fenetre,
  type MessageOutlook,
} from "@/lib/graph/outlook";
import type { EchecGraph } from "@/lib/graph/appel";
import { porteeOuverte } from "@/lib/graph/jeton-graph";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { creerActivite } from "@/lib/services/activites";
import { jetonDAccesDe } from "@/lib/services/connexions";
import {
  echec,
  echecDroit,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";

/** Fenêtre proposée par défaut : le dernier mois, et au plus un trimestre. */
export const JOURS_PAR_DEFAUT = 30;
export const JOURS_MAX = 92;

/** Un interlocuteur reconnu dans le CRM. */
export type ContactConnu = { id: string; prenom: string; nom: string; compteId: string | null };

export type EchangeARemonter = {
  /** Identifiant chez Microsoft, qui sert de clé d'idempotence. */
  sourceId: string;
  sujet: string;
  date: Date;
  contact: { id: string; nom: string };
  /** Vrai pour une réunion Teams : sa transcription viendra à l'étape suivante. */
  enLigne: boolean;
};

export type BilanRemontee = {
  /** Emails écrits dans l'historique. */
  emailsConsignes: number;
  /** Emails déjà présents : la remontée est idempotente. */
  emailsDejaConnus: number;
  /** Rendez-vous à compléter d'un compte rendu et d'une prochaine action. */
  rendezVousAConsigner: EchangeARemonter[];
  /** Échanges écartés faute d'interlocuteur connu du CRM. */
  interlocuteursInconnus: number;
  /** Refus du service, nommés : un échange refusé n'est jamais passé sous silence. */
  refus: { sujet: string; motif: string }[];
  /**
   * VRAI tant que le CRM ne demande pas le droit de lire les emails
   * (`Mail.Read`, décision du 18/11/2026). Seuls les rendez-vous remontent
   * alors, et l'écran le DIT : un zéro email consigné ressemblerait sinon à
   * une boîte vide.
   */
  emailsFermes: boolean;
};

function fenetreDe(jours: number | null | undefined, maintenant: Date): Fenetre {
  const borne = Math.min(JOURS_MAX, Math.max(1, Math.floor(jours ?? JOURS_PAR_DEFAUT)));
  const depuis = new Date(maintenant);
  depuis.setDate(depuis.getDate() - borne);

  return { depuis, jusquA: maintenant };
}

/** Message lisible pour un refus de Graph, selon ce qu'il faut aller corriger. */
export function messageGraph(echecGraph: EchecGraph): string {
  if (echecGraph.statut === 403) {
    return "Microsoft refuse l'accès à votre boîte : la permission correspondante n'a peut-être pas été accordée. Voir vos connexions.";
  }
  if (echecGraph.statut === 429) {
    return "Microsoft limite temporairement les appels. Réessayez dans quelques minutes.";
  }
  console.error("Graph — lecture Outlook refusée", echecGraph);
  return "La lecture de votre boîte Microsoft a échoué. L'incident est enregistré.";
}

/**
 * Les contacts du CRM correspondant à des adresses, par adresse.
 *
 * Le rapprochement se fait sur l'EMAIL, et sur lui seul : c'est la seule clé
 * sûre d'`src/lib/dedoublonnage.ts` pour une personne (le nom ne l'est pas, et
 * un homonyme chez deux clients différents est courant). Les deux colonnes
 * sont interrogées — un interlocuteur écrit parfois de son adresse
 * personnelle.
 */
export async function contactsParAdresse(adresses: string[]): Promise<Map<string, ContactConnu>> {
  const uniques = [...new Set(adresses.map((adresse) => adresse.toLowerCase()))];
  if (uniques.length === 0) return new Map();

  const contacts = await db.contact.findMany({
    where: {
      ...ACTIF,
      OR: [{ email: { in: uniques } }, { emailPerso: { in: uniques } }],
    },
    select: { id: true, prenom: true, nom: true, compteId: true, email: true, emailPerso: true },
  });

  const table = new Map<string, ContactConnu>();
  for (const contact of contacts) {
    const connu = {
      id: contact.id,
      prenom: contact.prenom,
      nom: contact.nom,
      compteId: contact.compteId,
    };
    for (const adresse of [contact.email, contact.emailPerso]) {
      if (adresse) table.set(adresse.toLowerCase(), connu);
    }
  }
  return table;
}

/** Le premier interlocuteur connu d'un échange, s'il y en a un. */
export function interlocuteur(
  adresses: string[],
  table: Map<string, ContactConnu>,
): ContactConnu | null {
  for (const adresse of adresses) {
    const connu = table.get(adresse.toLowerCase());
    if (connu) return connu;
  }
  return null;
}

/** Les identifiants externes déjà consignés, pour ne rien écrire deux fois. */
export async function identifiantsDejaConsignes(sourceIds: string[]): Promise<Set<string>> {
  if (sourceIds.length === 0) return new Set();

  const existantes = await db.activite.findMany({
    where: { sourceExterneId: { in: sourceIds } },
    select: { sourceExterneId: true },
  });

  return new Set(
    existantes
      .map((activite) => activite.sourceExterneId)
      .filter((identifiant): identifiant is string => identifiant !== null),
  );
}

/**
 * Remonte les échanges de la fenêtre : écrit les emails, propose les
 * rendez-vous.
 *
 * `appeler` est injectable pour les tests, comme partout ailleurs dans
 * `src/lib/graph/`.
 */
export async function remonterEchanges(
  entree: { jours?: number | null },
  contexte: Contexte,
  // `porteesDemandees` ne sert qu'aux tests : éprouver la remontée des emails
  // comme si `Mail.Read` était ouvert.
  options: { appeler?: typeof fetch; maintenant?: Date; porteesDemandees?: readonly string[] } = {},
): Promise<ResultatService<BilanRemontee>> {
  // Coupe-circuit de la lecture de Microsoft Graph (18/12/2026, règle 40).
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) {
    return echecDroit("Déclarez qui vous êtes avant de remonter vos échanges.");
  }

  const appeler = options.appeler ?? fetch;
  const maintenant = options.maintenant ?? new Date();
  const fenetre = fenetreDe(entree.jours, maintenant);

  const jeton = await jetonDAccesDe(contexte, appeler);
  if (!jeton.succes) return jeton;

  const acces = { jeton: jeton.donnees, appeler };
  // Sans le droit de lire les emails, on ne les demande même pas à Microsoft :
  // le refus ferait échouer la remontée ENTIÈRE, rendez-vous compris.
  const emailsFermes = !porteeOuverte("Mail.Read", options.porteesDemandees);
  const [messages, rendezVous] = await Promise.all([
    emailsFermes
      ? Promise.resolve({ succes: true as const, donnees: [] as MessageOutlook[] })
      : listerMessages(fenetre, acces),
    listerRendezVous(fenetre, acces),
  ]);
  if (!messages.succes) return echec(messageGraph(messages.echec));
  if (!rendezVous.succes) return echec(messageGraph(rendezVous.echec));

  const table = await contactsParAdresse([
    ...messages.donnees.flatMap((message) => message.adresses),
    ...rendezVous.donnees.flatMap((rdv) => rdv.adresses),
  ]);
  const connus = await identifiantsDejaConsignes([
    ...messages.donnees.map((message) => message.id),
    ...rendezVous.donnees.map((rdv) => rdv.id),
  ]);

  const bilan: BilanRemontee = {
    emailsConsignes: 0,
    emailsDejaConnus: 0,
    rendezVousAConsigner: [],
    interlocuteursInconnus: 0,
    refus: [],
    emailsFermes,
  };

  for (const message of messages.donnees) {
    if (connus.has(message.id)) {
      bilan.emailsDejaConnus += 1;
      continue;
    }

    const contact = interlocuteur(message.adresses, table);
    if (!contact) {
      bilan.interlocuteursInconnus += 1;
      continue;
    }

    const resultat = await creerActivite(
      entreeDUnEmail(message, contact),
      contexte,
      { source: "OUTLOOK_EMAIL", sourceId: message.id },
    );

    if (resultat.succes) bilan.emailsConsignes += 1;
    else bilan.refus.push({ sujet: message.sujet, motif: resultat.message });
  }

  // 18/12/2026 : un rendez-vous écarté (« Ignorer », « Déjà consigné ») depuis
  // Ma journée ne revient pas non plus ici.
  const ecartes = new Set(
    (
      await db.rdvOutlookTraite.findMany({
        where: { sourceExterneId: { in: rendezVous.donnees.map((rdv) => rdv.id) } },
        select: { sourceExterneId: true },
      })
    ).map((ligne) => ligne.sourceExterneId),
  );

  for (const rdv of rendezVous.donnees) {
    if (connus.has(rdv.id) || ecartes.has(rdv.id)) continue;

    const contact = interlocuteur(rdv.adresses, table);
    if (!contact) {
      bilan.interlocuteursInconnus += 1;
      continue;
    }

    bilan.rendezVousAConsigner.push({
      sourceId: rdv.id,
      sujet: rdv.sujet,
      date: rdv.date,
      contact: { id: contact.id, nom: `${contact.prenom} ${contact.nom}`.trim() },
      enLigne: rdv.enLigne,
    });
  }

  // Du plus récent au plus ancien : c'est l'ordre dans lequel on se souvient.
  bilan.rendezVousAConsigner.sort((a, b) => b.date.getTime() - a.date.getTime());

  return reussite(bilan);
}

/**
 * L'entrée d'une activité d'email.
 *
 * ON N'ENREGISTRE PAS LE CORPS DU MESSAGE, et ce n'est pas un oubli : savoir
 * qu'un échange a eu lieu, avec qui et quand, suffit au pilotage. Recopier le
 * contenu des emails du groupe dans le CRM créerait un fichier de données
 * personnelles bien plus lourd à justifier, pour un bénéfice nul.
 */
function entreeDUnEmail(message: MessageOutlook, contact: ContactConnu) {
  return {
    type: "EMAIL",
    sens: message.sens,
    sujet: message.sujet.slice(0, 200),
    dateActivite: message.date.toISOString(),
    contactId: contact.id,
    compteId: contact.compteId,
  };
}

/**
 * Consigne un rendez-vous que la personne vient de compléter.
 *
 * Le compte rendu et la prochaine action viennent du formulaire ; l'objet, la
 * date et l'interlocuteur viennent d'Outlook. C'est `creerActivite` qui
 * décide ensuite de la marche de l'entonnoir et qui exige, ou non, ces deux
 * champs — cette fonction ne contourne aucune règle, elle fournit les
 * éléments que seul un humain pouvait fournir.
 */
export async function consignerRendezVous(
  entree: {
    sourceId: string;
    sujet: string;
    dateActivite: string;
    contactId: string;
    compteId?: string | null;
    type?: string;
    compteRendu?: string;
    prochaineActionTitre?: string;
    prochaineActionEcheanceLe?: string;
  },
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  if (!entree.sourceId?.trim()) return echec("Ce rendez-vous n'a pas d'identifiant Outlook.");

  const deja = await identifiantsDejaConsignes([entree.sourceId]);
  if (deja.has(entree.sourceId)) {
    // Double clic, ou deux onglets ouverts : on ne double pas l'historique.
    return echec("Ce rendez-vous est déjà consigné.");
  }

  const resultat = await creerActivite(
    {
      type: entree.type ?? "RDV",
      sens: "SORTANT",
      sujet: entree.sujet,
      dateActivite: entree.dateActivite,
      contactId: entree.contactId,
      compteId: entree.compteId ?? null,
      compteRendu: entree.compteRendu,
      prochaineActionTitre: entree.prochaineActionTitre,
      prochaineActionEcheanceLe: entree.prochaineActionEcheanceLe,
    },
    contexte,
    { source: "OUTLOOK_RDV", sourceId: entree.sourceId },
  );

  return resultat.succes ? reussite({ id: resultat.donnees.id }) : resultat;
}
