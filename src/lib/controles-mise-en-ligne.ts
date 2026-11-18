/**
 * =============================================================================
 *  Les contrôles de mise en ligne — le jugement, sans base ni réseau (lot 3b)
 * =============================================================================
 *  Une fonction PURE : elle reçoit l'environnement du processus et ce que le
 *  service a constaté (base joignable, MFA à la connexion), et dit pour chaque
 *  sujet si c'est bon. Les tests la font tourner « comme sur Azure » sans
 *  Azure.
 *
 *  CE N'EST PAS UNE SECONDE CONFIGURATION : chaque contrôle relit la fonction
 *  qui décide déjà (`easyAuthActif`, `refusDepotSansSharePoint`,
 *  `PORTEES_DEMANDEES`). L'écran dit ce que le CRM fait, pas ce qu'on croit
 *  qu'il fait.
 * =============================================================================
 */

import { easyAuthActif, modeAuthentification } from "@/lib/authentification";
import { refusDepotSansSharePoint } from "@/lib/documents/stockage";
import { PORTEES_DEMANDEES, PORTEES_EN_ATTENTE } from "@/lib/graph/jeton-graph";
import { FUSEAU_ATTENDU } from "@/lib/fuseau";
import { etatDesInterrupteurs, type Interrupteur } from "@/lib/interrupteurs";

export type EtatControle = "ok" | "attention" | "refus" | "info";

export type Controle = {
  cle: string;
  libelle: string;
  etat: EtatControle;
  detail: string;
};

type Environnement = Partial<Record<string, string | undefined>>;

export function evaluerControles(
  env: Environnement,
  constats: { baseJoignable: boolean; mfa: boolean | null; fuseau: string },
  /** Le catalogue des interrupteurs ; les tests en passent un, l'écran lit le vrai. */
  catalogue?: Record<string, Interrupteur>,
): Controle[] {
  const environnement = env.ENVIRONNEMENT ?? "";
  const enLigne = environnement === "prod" || environnement === "recette";
  const mode = modeAuthentification(env);

  const authentification: Controle =
    mode === "azure" && easyAuthActif(env)
      ? { cle: "easy-auth", libelle: "Connexion Microsoft (Easy Auth)", etat: "ok", detail: "Active : WEBSITE_AUTH_ENABLED vaut True, posé par App Service lui-même." }
      : mode === "locale"
        ? { cle: "easy-auth", libelle: "Connexion Microsoft (Easy Auth)", etat: "info", detail: "Poste de développement : identité choisie à l'écran /connexion." }
        : { cle: "easy-auth", libelle: "Connexion Microsoft (Easy Auth)", etat: "refus", detail: "Inactive : l'application n'aurait pas dû démarrer (src/lib/authentification.ts)." };

  const mfa: Controle =
    constats.mfa === true
      ? { cle: "mfa", libelle: "Double authentification à votre connexion", etat: "ok", detail: "Entra a exigé un second facteur pour cette session." }
      : constats.mfa === false
        ? { cle: "mfa", libelle: "Double authentification à votre connexion", etat: "refus", detail: "Entra n'a PAS exigé de second facteur. Obligatoire avant l'ouverture à l'équipe : voir la page de l'administrateur Microsoft 365 (EXPLOITATION, section 3)." }
        : { cle: "mfa", libelle: "Double authentification à votre connexion", etat: mode === "locale" ? "info" : "attention", detail: mode === "locale" ? "Sans objet sur le poste." : "Non vérifiable ici : le jeton ne dit pas quelles méthodes ont servi. À vérifier dans Entra › Journaux de connexion › Détails d'authentification." };

  const refusDocuments = refusDepotSansSharePoint(env);
  const documents: Controle =
    env.STOCKAGE_DOCUMENTS === "sharepoint"
      ? { cle: "documents", libelle: "Documents des candidats", etat: "ok", detail: "SharePoint : corbeille et versions, hors du disque de l'application." }
      : refusDocuments
        ? { cle: "documents", libelle: "Documents des candidats", etat: "refus", detail: `${refusDocuments} (point I8 de l'audit)` }
        : { cle: "documents", libelle: "Documents des candidats", etat: enLigne ? "attention" : "info", detail: "Disque de l'application : à n'utiliser que pour des documents d'essai." };

  const supervision: Controle =
    env.APPLICATIONINSIGHTS_CONNECTION_STRING && env.ApplicationInsightsAgent_EXTENSION_VERSION
      ? { cle: "supervision", libelle: "Application Insights", etat: "ok", detail: "Branché : les requêtes et les erreurs y arrivent en quelques minutes." }
      : { cle: "supervision", libelle: "Application Insights", etat: enLigne ? "refus" : "info", detail: enLigne ? "Non branché : ni trace de requête, ni exception corrélée (point I12)." : "Sans objet sur le poste." };

  return [
    { cle: "environnement", libelle: "Environnement", etat: "info", detail: environnement || "poste de développement" },
    authentification,
    mfa,
    constats.baseJoignable
      ? { cle: "base", libelle: "Base de données", etat: "ok", detail: "Joignable." }
      : { cle: "base", libelle: "Base de données", etat: "refus", detail: "Injoignable : l'alerte « base injoignable » doit être partie." },
    constats.fuseau === FUSEAU_ATTENDU
      ? { cle: "fuseau", libelle: "Fuseau horaire", etat: "ok", detail: FUSEAU_ATTENDU }
      : { cle: "fuseau", libelle: "Fuseau horaire", etat: "refus", detail: `${constats.fuseau} au lieu de ${FUSEAU_ATTENDU}.` },
    documents,
    supervision,
    {
      cle: "graph",
      libelle: "Droits Microsoft Graph demandés",
      etat: "info",
      detail: `${PORTEES_DEMANDEES.join(", ")}. Pas encore demandés : ${PORTEES_EN_ATTENTE.join(", ")} (remontée des emails, analyse de réunion).`,
    },
    ...controlesInterrupteurs(env, catalogue),
  ];
}

/**
 * Règle 40 : une ligne par fonction livrée mais pas terminée, avec son état
 * ICI et dans les deux environnements en ligne. Une fonction éteinte n'est pas
 * un défaut — c'est le but —, d'où l'état « information ».
 */
function controlesInterrupteurs(env: Environnement, catalogue?: Record<string, Interrupteur>): Controle[] {
  const lignes = etatDesInterrupteurs(env, catalogue);
  if (lignes.length === 0) {
    return [
      {
        cle: "interrupteurs",
        libelle: "Interrupteurs de fonction",
        etat: "info",
        detail: "Aucun : toute fonction livrée est ouverte partout.",
      },
    ];
  }
  const mot = (allume: boolean) => (allume ? "ouverte" : "éteinte");
  return lignes.map(({ cle, interrupteur, allume }) => ({
    cle: `interrupteur-${cle}`,
    libelle: `Fonction : ${interrupteur.libelle}`,
    etat: "info",
    detail: `${allume ? "Ouverte" : "Éteinte"} ici. Recette : ${mot(interrupteur.recette)} · production : ${mot(interrupteur.production)} · ${interrupteur.chantier}.`,
  }));
}
