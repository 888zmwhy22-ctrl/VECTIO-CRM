/**
 * =============================================================================
 *  Contrôle des écrans — ce que la suite de tests ne dit pas
 * =============================================================================
 *  « La suite verte dit que le code fait ce qu'on lui a demandé, pas que
 *  l'écran dit la vérité. » Sept défauts du lot 7 n'étaient visibles qu'en
 *  ouvrant un navigateur ; ce script en fabrique la version mécanique.
 *
 *  POURQUOI PAS UN VRAI NAVIGATEUR. Les sept défauts, repris un par un —
 *  fonction fléchée passée à un composant client, règle de rapprochement qui
 *  n'attachait rien, nom légal introuvable, filtre de factures écrit deux
 *  fois, total dont le détail était vide, fenêtre à cheval sur deux mois, vue
 *  de direction atteignable par l'adresse — sont TOUS visibles dans le HTML
 *  rendu par le serveur. Aucun ne demandait un clic. Un navigateur piloté
 *  ajouterait trois cents mégaoctets, une dépendance de plus à tenir à jour et
 *  des minutes d'intégration continue, pour couvrir autre chose : la
 *  réactivité, l'hydratation, la mise en page. C'est utile, c'est un autre
 *  chantier, et il ne faut pas le confondre avec celui-ci.
 *
 *  CE QUI EST VÉRIFIÉ EST UN INVARIANT, JAMAIS UNE VALEUR. « 26 760 € »
 *  deviendrait faux au prochain jeu de démonstration, et le test finirait
 *  supprimé. « Un total non nul n'a jamais un détail vide » reste vrai quelles
 *  que soient les données — et c'est exactement le défaut qu'on veut empêcher
 *  de revenir.
 *
 *  Le script se débrouille : si l'application répond déjà (votre `npm run
 *  dev`), il s'en sert ; sinon il démarre la version construite et l'arrête en
 *  partant.
 * =============================================================================
 */

import { categorieDeNationalite } from "@/lib/nationalite";
import { CLAUSE_COMPTE_CLIENT } from "@/lib/prospection";
import { ALLER_A } from "@/lib/plan-du-site";
import { createHash } from "node:crypto";
import "dotenv/config";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { creerClientPrisma } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";
import { fonctionsActives } from "../src/lib/interrupteurs";
import { encoderPrincipal } from "../src/lib/principal-client";
import { cleJour, clePeriode } from "../src/lib/periodes";
import { moisDeLaSemaine, semainesDuMois } from "../src/lib/objectifs-hebdo";
import { ACTIF } from "../src/lib/archivage";
import { cleNom } from "../src/lib/dedoublonnage";
import { nomComplet, nomCourt } from "../src/lib/utils";
import { pdfAvecTexte, pdfSansTexte } from "../tests/cv/fabriquer-cv";
import { estPermission } from "../src/lib/permissions";
import { ROLE_DEJA_RENCONTRE, TYPES_DOCUMENT_DEPOSABLES, estIndicateurQualite } from "../src/lib/referentiels";
import { LIBELLES_PRESENTATION } from "../src/lib/presentation-candidat";
import {
  administrationVisible,
  ENTREE_ADMINISTRATION,
  MENU,
  ONGLETS_TABLEAU_DE_BORD,
  REDIRECTIONS,
  satisfait,
  TUILES_ADMINISTRATION,
  tuilesVisibles,
  type EntreeMenu,
} from "../src/lib/plan-du-site";

const db = creerClientPrisma();

// TOUTE donnée choisie en base l'est dans un ORDRE FIXE (03/12/2026). Sans
// tri, PostgreSQL rend les lignes dans l'ordre où il les trouve, qui change
// après un `db:seed` ou une mise à jour : deux contrôles (10 et 26) passaient
// sur le poste et échouaient en CI, sur le même code. L'identifiant suit
// l'ordre de création du jeu de démonstration, le même partout.
// `tests/tester-ecrans-ordre.test.ts` refuse une lecture sans `orderBy`.
const ORDRE_FIXE = { id: "asc" } as const;
const BASE = process.env.URL_ECRANS ?? "http://localhost:3000";

// -----------------------------------------------------------------------------
//  Boîte à outils
// -----------------------------------------------------------------------------

type Personne = { id: string; prenom: string; nom: string; email: string; habilitation: string };

/**
 * L'IDENTITÉ D'UNE REQUÊTE, DANS LES DEUX MODES À LA FOIS.
 *
 *   - Le cookie que l'écran `/connexion` écrirait : c'est lui que lit un
 *     serveur de développement (mode « locale »), qui efface tout en-tête
 *     reçu avant de le reconstruire depuis ce cookie.
 *   - L'en-tête `X-MS-CLIENT-PRINCIPAL` qu'App Service poserait : c'est lui
 *     que lit la version construite, que ce harnais démarre en mode « azure »
 *     — la production refuse le mode local (audit du 16/11/2026, B3). Le
 *     harnais joue alors le rôle d'Easy Auth, exactement comme la plate-forme.
 *
 * On passe par la MÊME fonction que l'application (`encoderPrincipal`) : un
 * harnais qui fabriquerait son propre format testerait son format, pas le
 * vôtre.
 */
function enTetesDe(personne: Personne, entite: string): Record<string, string> {
  const principal = encoderPrincipal({
    oid: personne.id,
    email: personne.email,
    prenom: personne.prenom,
    nom: personne.nom,
  });
  return {
    cookie: `vectio-principal=${encodeURIComponent(principal)}; vectio-entite=${entite}`,
    "x-ms-client-principal": principal,
  };
}

type Page = { statut: number; html: string; texte: string };

// Lot S6 (« Simplification ») : allumé, les onglets Business et Recrutement
// sont masqués (leur adresse ramène à l'onglet « Tableau de bord »).
// Lot 0 (08/12/2026) : la saisie financière est SUPPRIMÉE — plus de page
// « Saisie », plus de « CA facturé », « à date » au lieu de « réel ». Les
// contrôles vérifient que la page reste introuvable.
const SAISIE_FINANCE: boolean = false;
// Lot 0 : la base de prospection n'existe plus ; son adresse redirige vers le Mode appel.
const MODE_APPEL_SEUL_TOUJOURS: boolean = true;
const COL_CA_REEL = SAISIE_FINANCE ? "CA réalisé" : "CA à date";
const COL_MARGE_REELLE = SAISIE_FINANCE ? "Marge réelle" : "Marge à date";
const COL_EBITDA_REEL = SAISIE_FINANCE ? "EBITDA réel" : "EBITDA à date";


/**
 * 125. EXCLUSIVITÉ DES CAMPAGNES FLUNTER ET DÉJÀ RENCONTRÉS (21/12/2026,
 * décision de Louis). À l'écran et par les VRAIES actions :
 *   · le panneau « Ce que la liste écarte » dit « Déjà rencontrés — toujours
 *     exclus » et coche « Exclure ceux déjà dans une autre campagne Flunter » ;
 *   · « Ajouter ces N contacts » écarte et NOMME le déjà rencontré (blocage
 *     dur) et celui que porte déjà la campagne Flunter d'une autre liste ;
 *   · le Mode appel ne fait pas appeler un déjà rencontré (et le dit), sauf
 *     sur la liste « Déjà rencontré » elle-même ;
 *   · le filtre « Région » restreint l'onglet Contacts.
 * Chaque point est éprouvé dans les deux sens. Flunter n'est jamais appelé :
 * la campagne de l'autre liste est posée en base, l'état même que l'envoi lit.
 */
async function lExclusiviteDesCampagnesEtLesDejaRencontres(utilisateurs: Personne[]) {
  titre("125. Flunter : un contact, une seule campagne ; un déjà rencontré n'est jamais rappelé à froid ; le filtre région");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);
  const marque = `Excl${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const toulouse = await db.compte.create({ data: { nom: `Toulouse ${marque}`, entite: "mistral", codePostal: "31000" } });
  const paris = await db.compte.create({ data: { nom: `Paris ${marque}`, entite: "mistral", codePostal: "75001" } });
  const contactDe = (prenom: string, compteId: string) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId, entite: "mistral", telephone: numeroDeControle(), proprietaireId: cosmic.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
  const libre = await contactDe("Libre", toulouse.id);
  const rencontre = await contactDe("Rencontre", toulouse.id);
  const enCampagne = await contactDe("Campagne", paris.id);
  const dejaRencontre =
    (await db.liste.findFirst({ where: { creeParId: cosmic.id, role: "DEJA_RENCONTRE" }, orderBy: { id: "asc" }, select: { id: true } })) ??
    (await db.liste.create({ data: { nom: "Déjà rencontré", role: "DEJA_RENCONTRE", creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } }));
  await db.contactDansListe.create({ data: { listeId: dejaRencontre.id, contactId: rencontre.id } });
  const autre = await db.liste.create({ data: { nom: `Occitanie · ${marque}`, creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } });
  const campagne = await db.campagneFlunter.create({ data: { listeId: autre.id, utilisateurId: cosmic.id, campagneUuid: `controle-125-${marque}` } });
  await db.contactDansListe.create({ data: { listeId: autre.id, contactId: enCampagne.id } });
  await db.membreCampagneFlunter.create({ data: { campagneId: campagne.id, contactId: enCampagne.id } });
  const liste = await db.liste.create({ data: { nom: `Contrôle 125 · ${marque}`, creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } });
  const membres = async () => (await db.contactDansListe.findMany({ where: { listeId: liste.id }, orderBy: { contactId: "asc" }, select: { contactId: true } })).map((m) => m.contactId);
  const ajouter = async (cases?: Record<string, boolean>) => {
    const id = idActionServeur("src/app/prospection/actions.ts", "ajouterALaListeDepuisContacts");
    if (!id) return null;
    const reponse = await fetch(`${BASE}/comptes?onglet=contacts&ajouterA=${liste.id}`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(cases ? [liste.id, `q=${marque}&societe=toutes`, cases] : [liste.id, `q=${marque}&societe=toutes`]),
      redirect: "manual",
    });
    return { statut: reponse.status, texte: await reponse.text() };
  };

  try {
    const page = await ouvrir(`/comptes?onglet=contacts&ajouterA=${liste.id}&q=${marque}&societe=toutes`, cosmic);
    const caseDe = (cle: string) => page.html.match(new RegExp(`<input[^>]*name="${cle}"[^>]*>`))?.[0] ?? "";
    verifier(
      "le panneau dit « Déjà rencontrés — toujours exclus » et coche « Exclure ceux déjà dans une autre campagne Flunter »",
      page.statut === 200 &&
        page.html.includes("data-deja-rencontres-toujours") &&
        page.texte.includes("Déjà rencontrés — toujours exclus") &&
        /checked/.test(caseDe("exclureDansAutreCampagne")),
      `Statut ${page.statut}.`,
    );

    const ajout = await ajouter();
    if (!ajout) return verifier("l'action « ajouterALaListeDepuisContacts » est au manifeste de Next", false);
    const apres = await membres();
    verifier(
      "par défaut : le libre entre ; le déjà rencontré et celui d'une autre campagne Flunter sont écartés et NOMMÉS",
      ajout.statut === 200 &&
        apres.includes(libre.id) &&
        !apres.includes(rencontre.id) &&
        !apres.includes(enCampagne.id) &&
        ajout.texte.includes("Déjà rencontré") &&
        ajout.texte.includes("campagne Flunter") &&
        ajout.texte.includes(`Occitanie · ${marque}`),
      `Statut ${ajout.statut}, membres : ${apres.length}.`,
    );
    // L'autre sens : la case décochée, celui de l'autre campagne entre ; le
    // déjà rencontré, jamais (aucune case ne le lève).
    const sansCase = await ajouter({ exclureDansAutreCampagne: false, exclureReservesCollegue: false });
    const ensuite = await membres();
    verifier(
      "case décochée : celui de l'autre campagne entre ; le déjà rencontré reste dehors",
      sansCase?.statut === 200 && ensuite.includes(enCampagne.id) && !ensuite.includes(rencontre.id),
      `Membres : ${ensuite.length}.`,
    );

    const depuis = encodeURIComponent(new Date().toISOString());
    const appel = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&depuis=${depuis}`, cosmic);
    verifier(
      "Mode appel : le déjà rencontré n'est pas à appeler, et la page le dit",
      appel.statut === 200 &&
        appel.html.includes(`data-ligne-appel="${libre.id}"`) &&
        !appel.html.includes(`data-ligne-appel="${rencontre.id}"`) &&
        appel.html.includes('data-motif-non-affiche="DEJA_RENCONTRES"'),
      `Statut ${appel.statut}.`,
    );
    const relance = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&liste=${dejaRencontre.id}&depuis=${depuis}`, cosmic);
    verifier(
      "…sauf sur la liste « Déjà rencontré » elle-même : la relance voulue (l'autre sens)",
      relance.statut === 200 && relance.html.includes(`data-ligne-appel="${rencontre.id}"`),
      `Statut ${relance.statut}.`,
    );

    // CORRECTION DU 21/12/2026 : la relance TIÈDE le garde. Un contact
    // rencontré avec une relance datée est dans « À recontacter » de Ma
    // journée ET hors du cold-call — les deux à la fois.
    await db.contact.update({ where: { id: rencontre.id }, data: { statut: "CONTACTE" } });
    await db.tache.create({ data: { titre: `Relancer ${marque}`, echeanceLe: new Date(2020, 0, 2, 9), contactId: rencontre.id } });
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", cosmic);
    const froid = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&depuis=${depuis}`, cosmic);
    verifier(
      "un contact rencontré reste dans « À recontacter » ET reste écarté du cold-call",
      journee.statut === 200 &&
        journee.html.includes(`data-a-recontacter-ligne="${rencontre.id}"`) &&
        froid.statut === 200 &&
        !froid.html.includes(`data-ligne-appel="${rencontre.id}"`),
      `Statuts ${journee.statut} / ${froid.statut}.`,
    );
    const ligneRelance = journee.html.match(new RegExp(`data-a-recontacter-ligne="${rencontre.id}"[\\s\\S]*?href="(/prospection/appel[^"]+)"`))?.[1]?.replace(/&amp;/g, "&");
    const sessionRelance = ligneRelance ? await ouvrir(`${ligneRelance}&depuis=${depuis}`, cosmic) : null;
    verifier(
      "son « Appeler » ouvre une session de RELANCE qui le garde (l'autre sens)",
      !!sessionRelance && sessionRelance.statut === 200 && sessionRelance.html.includes(`data-ligne-appel="${rencontre.id}"`),
      `Lien : ${ligneRelance ?? "absent"}.`,
    );

    const tous = await ouvrir(`/comptes?onglet=contacts&q=${marque}&societe=toutes`, cosmic);
    const occitanie = await ouvrir(`/comptes?onglet=contacts&q=${marque}&societe=toutes&region=OCC`, cosmic);
    verifier(
      "le filtre « Région » restreint l'onglet Contacts (Occitanie : Toulouse oui, Paris non)",
      tous.statut === 200 &&
        occitanie.statut === 200 &&
        tous.html.includes(`/contacts/${enCampagne.id}`) &&
        occitanie.html.includes(`/contacts/${libre.id}`) &&
        !occitanie.html.includes(`/contacts/${enCampagne.id}`),
      `Statuts ${tous.statut} / ${occitanie.statut}.`,
    );
  } finally {
    await db.membreCampagneFlunter.updateMany({ where: { campagneId: campagne.id }, data: { retireLe: new Date() } });
    await db.liste.updateMany({ where: { id: { in: [liste.id, autre.id] } }, data: { termineeLe: new Date() } });
    await db.tache.updateMany({ where: { contactId: rencontre.id, statut: "A_FAIRE" }, data: { archiveLe: new Date() } });
    await db.contact.updateMany({ where: { id: { in: [libre.id, rencontre.id, enCampagne.id] } }, data: { archiveLe: new Date() } });
  }
}

/**
 * 126. LE DÉPARTEMENT DU CONTACT (21/12/2026, lot « Territoires », partie A).
 * Le filtre « Département » restreint l'onglet Contacts ET le Mode appel, sur
 * le code postal du contact, sinon le siège de son compte. Deux sens : un
 * contact de Toulouse (le sien) et un contact d'un siège toulousain sortent
 * pour « 31 » ; le parisien n'y est pas, et sort pour « 75 ».
 */
async function leDepartementDuContact(utilisateurs: Personne[]) {
  titre("126. Le département du contact : son code postal, sinon le siège ; un filtre sur les deux écrans");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);
  const marque = `Dep${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const paris = await db.compte.create({ data: { nom: `Paris ${marque}`, entite: "mistral", codePostal: "75008" } });
  const toulouse = await db.compte.create({ data: { nom: `Toulouse ${marque}`, entite: "mistral", codePostal: "31200" } });
  const contactDe = (prenom: string, compteId: string, codePostal: string | null) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId, codePostal, entite: "mistral", telephone: numeroDeControle(), proprietaireId: cosmic.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
  const propre = await contactDe("Propre", paris.id, "31000");
  const replie = await contactDe("Replie", toulouse.id, null);
  const parisien = await contactDe("Parisien", paris.id, null);
  try {
    const depuis = encodeURIComponent(new Date().toISOString());
    const contacts31 = await ouvrir(`/comptes?onglet=contacts&q=${marque}&societe=toutes&dep=31`, cosmic);
    const contacts75 = await ouvrir(`/comptes?onglet=contacts&q=${marque}&societe=toutes&dep=75`, cosmic);
    verifier(
      "onglet Contacts, « 31 » : le code postal propre et le siège toulousain ; jamais le parisien",
      contacts31.statut === 200 &&
        contacts31.html.includes(`/contacts/${propre.id}`) &&
        contacts31.html.includes(`/contacts/${replie.id}`) &&
        !contacts31.html.includes(`/contacts/${parisien.id}`),
      `Statut ${contacts31.statut}.`,
    );
    verifier(
      "onglet Contacts, « 75 » : le parisien seul (l'autre sens — un code propre l'emporte sur le siège)",
      contacts75.statut === 200 && contacts75.html.includes(`/contacts/${parisien.id}`) && !contacts75.html.includes(`/contacts/${propre.id}`),
      `Statut ${contacts75.statut}.`,
    );
    const appel31 = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&dep=31&depuis=${depuis}`, cosmic);
    const appel75 = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&dep=75&depuis=${depuis}`, cosmic);
    verifier(
      "Mode appel, « 31 » puis « 75 » : la même règle",
      appel31.statut === 200 &&
        appel31.html.includes(`data-ligne-appel="${propre.id}"`) &&
        appel31.html.includes(`data-ligne-appel="${replie.id}"`) &&
        !appel31.html.includes(`data-ligne-appel="${parisien.id}"`) &&
        appel75.statut === 200 &&
        appel75.html.includes(`data-ligne-appel="${parisien.id}"`) &&
        !appel75.html.includes(`data-ligne-appel="${propre.id}"`),
      `Statuts ${appel31.statut} / ${appel75.statut}.`,
    );
  } finally {
    await db.contact.updateMany({ where: { id: { in: [propre.id, replie.id, parisien.id] } }, data: { archiveLe: new Date() } });
  }
}

/**
 * 127. LA RÉSERVATION TERRITORIALE (21/12/2026, lot « Territoires », partie B).
 * La Lozère réservée, chez Mistral, à un BM : un prospect libre de Lozère sort
 * du Mode appel d'un AUTRE BM — et la page le dit (« dans la zone réservée à
 * … ») —, reste dans celui du réservataire (l'autre sens), et sa fiche porte
 * le badge. L'écran de réglage s'ouvre au COSMIC FOUNDER, pas à un BM.
 */
async function laReservationTerritoriale(utilisateurs: Personne[]) {
  titre("127. Territoires : la zone d'un BM sort de la prospection froide des autres, avec un badge");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const autre = await unBusinessManagerSansEquipe(utilisateurs);
  const reservataire = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== autre?.id);
  if (!cosmic || !autre || !reservataire) return verifier("un COSMIC FOUNDER et deux Business Managers existent", false);
  for (const personne of [autre, reservataire]) {
    await db.utilisateurSociete.upsert({
      where: { utilisateurId_societeCode: { utilisateurId: personne.id, societeCode: "mistral" } },
      create: { utilisateurId: personne.id, societeCode: "mistral" },
      update: {},
    });
  }
  const marque = `Terr${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const deja = await db.reservationTerritoire.findFirst({ where: { societeCode: "mistral", departement: "48", retireLe: null }, orderBy: { creeLe: "asc" } });
  const reservation = deja ?? (await db.reservationTerritoire.create({ data: { societeCode: "mistral", departement: "48", utilisateurId: reservataire.id } }));
  const tenantId = reservation.utilisateurId;
  const tenant = utilisateurs.find((u) => u.id === tenantId) ?? reservataire;
  const exclu = tenant.id === autre.id ? reservataire : autre;
  const compte = await db.compte.create({ data: { nom: `Lozère ${marque}`, entite: "mistral", codePostal: "48000" } });
  const contact = await db.contact.create({
    data: { prenom: "Lozere", nom: marque, compteId: compte.id, entite: "mistral", telephone: numeroDeControle(), societes: { create: [{ societeCode: "mistral" }] } },
  });
  try {
    const depuis = encodeURIComponent(new Date().toISOString());
    const adresse = `/prospection/appel?q=${marque}&statut=TOUS&societe=toutes&depuis=${depuis}`;
    const pourExclu = await ouvrir(adresse, exclu);
    verifier(
      "Mode appel d'un autre BM : le prospect de la zone n'est pas à appeler, et la page le dit",
      pourExclu.statut === 200 &&
        !pourExclu.html.includes(`data-ligne-appel="${contact.id}"`) &&
        pourExclu.html.includes('data-motif-non-affiche="TERRITOIRES"'),
      `Statut ${pourExclu.statut}.`,
    );
    const pourTenant = await ouvrir(adresse, tenant);
    verifier(
      "Mode appel du réservataire : le prospect est là (l'autre sens)",
      pourTenant.statut === 200 && pourTenant.html.includes(`data-ligne-appel="${contact.id}"`),
      `Statut ${pourTenant.statut}.`,
    );
    const fiche = await ouvrir(`/contacts/${contact.id}`, exclu);
    verifier(
      "sa fiche reste ouverte, avec le badge « Réservé à … » — un badge, pas un masquage",
      fiche.statut === 200 && fiche.html.includes("data-territoire-reserve") && fiche.texte.includes(`Réservé à ${tenant.prenom}`),
      `Statut ${fiche.statut}.`,
    );
    const reglage = await ouvrir("/administration/territoires", cosmic);
    const reglageBm = await ouvrir("/administration/territoires", exclu);
    verifier(
      "l'écran des zones s'ouvre au COSMIC FOUNDER, pas à un Business Manager",
      reglage.statut === 200 && reglage.html.includes("data-reservations-territoire") && reglageBm.statut === 404,
      `Statuts ${reglage.statut} / ${reglageBm.statut}.`,
    );
  } finally {
    if (!deja) await db.reservationTerritoire.update({ where: { id: reservation.id }, data: { retireLe: new Date() } });
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 129. LE COMPTE RENDU D'UN RDV CONFIRMÉ (22/12/2026, `modifierActivite`).
 * Un P+ confirmé depuis l'agenda Outlook (échange remonté) porte « Compte
 * rendu » sur la fiche du contact ; l'action serveur de l'écran
 * (`corrigerActivite`) l'écrit et le journalise au nom de qui corrige. En
 * « voir comme », ni bouton ni écriture ; archivé, ni bouton ni écriture.
 */
async function leCompteRenduDUnRdvConfirme(utilisateurs: Personne[]) {
  titre("129. Compte rendu d'un RDV confirmé : modifiable à l'écran, journalisé, jamais en « voir comme » ni archivé");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, proprietaireId: bm.id },
    orderBy: ORDRE_FIXE,
    select: { id: true, compteId: true },
  });
  if (!contact) return verifier("un contact actif suivi par un Business Manager existe", false);

  const marque = `ecrans129-${Date.now()}`;
  const base = {
    type: "RDV",
    sens: "SORTANT",
    etapeBusiness: "P_PLUS",
    etatRendezVous: "PRIS",
    dateActivite: new Date(Date.now() + 7 * 86_400_000),
    contactId: contact.id,
    compteId: contact.compteId,
    auteurId: bm.id,
    sourceExterne: "OUTLOOK_RDV",
  };
  const rdv = await db.activite.create({
    data: { ...base, sujet: `RDV Outlook (${marque})`, compteRendu: "Premier jet", sourceExterneId: `${marque}-a` },
  });
  const archive = await db.activite.create({
    data: { ...base, sujet: `RDV archivé (${marque})`, compteRendu: "Figé", sourceExterneId: `${marque}-b`, archiveLe: new Date() },
  });
  const bouton = (html: string, id: string) => html.includes(`data-corriger-compte-rendu="${id}"`);
  const journal = (id: string) =>
    db.journalModification.count({ where: { objet: "ACTIVITE", objetId: id, champ: "compteRendu", action: "MODIFICATION" } });
  try {
    const page = await ouvrir(`/contacts/${contact.id}`, bm);
    verifier(
      "la fiche du contact offre « Compte rendu » sur le RDV Outlook confirmé, pas sur l'archivé",
      page.statut === 200 && bouton(page.html, rdv.id) && !bouton(page.html, archive.id),
      `Statut ${page.statut}.`,
    );

    const enTetes = enTetesDe(cosmic, "mistral");
    const vu = await fetch(`${BASE}/contacts/${contact.id}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${bm.id}.${Date.now()}` },
      redirect: "manual",
    });
    const htmlVu = await vu.text();
    verifier(
      "en « voir comme » : aucun « Compte rendu » sur la fiche",
      vu.status === 200 && htmlVu.includes(marque) && !htmlVu.includes("data-corriger-compte-rendu="),
      `Statut ${vu.status}.`,
    );

    // L'action serveur de l'écran, celle du formulaire « Compte rendu » :
    // `corrigerActivite(id, état, donnees)`, FormData préfixé « _1_ » puis
    // les arguments sous « 0 » (pièges connus).
    const idAction = idActionServeur("src/app/activites/actions.ts", "corrigerActivite");
    if (!idAction) return verifier("l'action « corrigerActivite » est au manifeste de Next", false);
    const ecrire = (id: string, texte: string, personne: Personne, cookieEnPlus = "") => {
      const corps = new FormData();
      corps.append("_1_compteRendu", texte);
      corps.append("0", JSON.stringify([id, null, "$K1"]));
      const enTetes = enTetesDe(personne, "mistral");
      return fetch(`${BASE}/contacts/${contact.id}`, {
        method: "POST",
        headers: { ...enTetes, cookie: `${enTetes.cookie}${cookieEnPlus}`, "next-action": idAction, accept: "text/x-component" },
        body: corps,
        redirect: "manual",
      });
    };
    await ecrire(rdv.id, "Besoin Java confirmé", bm);
    const relu = await db.activite.findUniqueOrThrow({ where: { id: rdv.id }, select: { compteRendu: true, sujet: true } });
    const lignes = await db.journalModification.count({
      where: { objet: "ACTIVITE", objetId: rdv.id, champ: "compteRendu", auteurId: bm.id },
    });
    verifier(
      "le compte rendu s'enregistre par l'écran, au journal au nom du Business Manager, le reste intact",
      relu.compteRendu === "Besoin Java confirmé" && relu.sujet === `RDV Outlook (${marque})` && lignes === 1,
      `Compte rendu « ${relu.compteRendu} », lignes de journal : ${lignes}.`,
    );

    await ecrire(rdv.id, "Réécrit en voir comme", cosmic, `; vectio-voir-comme=${bm.id}.${Date.now()}`);
    await ecrire(archive.id, "Réécrit", bm);
    const apres = await db.activite.findMany({ where: { id: { in: [rdv.id, archive.id] } }, orderBy: ORDRE_FIXE, select: { id: true, compteRendu: true } });
    const texte = (id: string) => apres.find((a) => a.id === id)?.compteRendu;
    verifier(
      "« voir comme » et un RDV archivé n'écrivent rien",
      texte(rdv.id) === "Besoin Java confirmé" && texte(archive.id) === "Figé" && (await journal(rdv.id)) === 1 && (await journal(archive.id)) === 0,
      `Compte rendus « ${texte(rdv.id)} » / « ${texte(archive.id)} ».`,
    );
  } finally {
    await db.journalModification.deleteMany({ where: { objet: "ACTIVITE", objetId: { in: [rdv.id, archive.id] } } });
    await db.activite.deleteMany({ where: { id: { in: [rdv.id, archive.id] } } });
  }
}

async function intereseNeSePosePlus(utilisateurs: Personne[]) {
  titre("130. « Intéressé » ne se pose plus à la main ; une fiche qui le porte l'affiche toujours");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!bm) return verifier("un Business Manager existe", false);
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, proprietaireId: bm.id },
    orderBy: ORDRE_FIXE,
    select: { id: true, statut: true },
  });
  if (!contact) return verifier("un contact actif suivi par un Business Manager existe", false);
  const proposes = (html: string) => (html.match(/data-statuts-proposes="([^"]*)"/)?.[1] ?? "").split(" ");
  const marqueJournal = new Date();
  try {
    await db.contact.update({ where: { id: contact.id }, data: { statut: "CONTACTE" } });
    const contacte = await ouvrir(`/contacts/${contact.id}`, bm);
    const choix = proposes(contacte.html);
    verifier(
      "le sélecteur de statut d'un contact « Contacté » ne propose plus « Intéressé »",
      contacte.statut === 200 && choix.includes("CONTACTE") && !choix.includes("INTERESSE"),
      `Statut ${contacte.statut}, choix : ${choix.join(", ")}.`,
    );

    // L'action serveur du sélecteur : `changerStatutContact(id, statut)`.
    const idAction = idActionServeur("src/app/contacts/actions.ts", "changerStatutContact");
    if (!idAction) return verifier("l'action « changerStatutContact » est au manifeste de Next", false);
    const enTetes = enTetesDe(bm, "mistral");
    await fetch(`${BASE}/contacts/${contact.id}`, {
      method: "POST",
      headers: { ...enTetes, "next-action": idAction, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([contact.id, "INTERESSE"]),
      redirect: "manual",
    });
    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id }, select: { statut: true } });
    verifier("le service refuse de poser « Intéressé » par l'écran", relu.statut === "CONTACTE", `Statut lu : ${relu.statut}.`);

    await db.contact.update({ where: { id: contact.id }, data: { statut: "INTERESSE" } });
    const historique = await ouvrir(`/contacts/${contact.id}`, bm);
    verifier(
      "une fiche historique « Intéressé » l'affiche et le garde dans son sélecteur",
      historique.statut === 200 && proposes(historique.html).includes("INTERESSE") && historique.html.includes("Intéressé"),
      `Statut ${historique.statut}.`,
    );
  } finally {
    await db.contact.update({ where: { id: contact.id }, data: { statut: contact.statut } });
    await db.journalModification.deleteMany({ where: { objet: "CONTACT", objetId: contact.id, champ: "statut", creeLe: { gte: marqueJournal } } });
  }
}

async function presenterAUnClientDepuisLaFiche(utilisateurs: Personne[]) {
  titre("131. Fiche candidat : « Présenter à un client » ouvre le positionnement, dans les mots du business");
  const founder = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  // Un candidat déjà présenté (pour lire son avancement), présentable encore.
  const positionnement = await db.positionnement.findFirst({
    where: { ...ACTIF, candidat: { ...ACTIF, anonymiseLe: null, optOut: false } },
    orderBy: ORDRE_FIXE,
    select: { candidatId: true },
  });
  if (!positionnement) return verifier("un candidat présenté sur un besoin existe", false);
  const fiche = await ouvrir(`/candidats/${positionnement.candidatId}`, founder);
  verifier("la fiche candidat s'ouvre", fiche.statut === 200, `Statut ${fiche.statut}.`);
  verifier(
    "« Besoin de prestation » (ou « Présenter à un client ») est sur la fiche et mène au bloc de positionnement",
    /href="#presenter"[^>]*>\s*(Présenter à un client|Besoin de prestation)/.test(fiche.html) &&
      fiche.html.includes('id="presenter"') &&
      fiche.html.includes(`data-presenter-candidat="${positionnement.candidatId}"`),
  );
  const avancements = [...fiche.html.matchAll(/data-avancement-presentation="">([^<]*)</g)].map((m) => m[1]);
  verifier(
    "l'avancement d'une présentation commence par le libellé du business",
    avancements.length > 0 && avancements.every((a) => a.startsWith(`${LIBELLES_PRESENTATION.cvEnvoye} le `)),
    `Lu : ${avancements.slice(0, 3).join(" | ") || "rien"}.`,
  );
  // Les besoins proposés sont ceux du service, et l'écran les donne à choisir.
  const besoin = await db.besoin.findFirst({
    where: { ...ACTIF, statut: { in: ["OUVERT", "SHOOTE", "RT", "R_PLUS"] }, positionnements: { none: { candidatId: positionnement.candidatId, ...ACTIF } } },
    // L'ordre du service : le premier qu'il propose (périmètre total).
    orderBy: [{ priorite: "desc" }, { creeLe: "desc" }, { id: "asc" }],
    select: { id: true },
  });
  if (besoin) {
    verifier("un besoin actif où il n'est pas encore se propose dans le bloc", fiche.html.includes(besoin.id));
  }
}

/**
 * 133. LES JAUGES DU COCKPIT (23/12/2026). Pour chaque lecteur, chaque carte
 * du bloc Business dit son état par son habillage, jamais l'inverse :
 * - sans objectif, AUCUN anneau rempli et « pas d'objectif » ;
 * - réalisé au-delà de la cible ⇔ halo doré ET badge « +X » (X = l'écart) ;
 * - jamais de barre prospects / clients sur un objectif « prospects
 *   seulement » ni sur les ETP.
 * Vérifié dans les deux sens : halo retiré, anneau rempli sans objectif, ou
 * barre posée partout, le contrôle devient rouge.
 */
async function lesJaugesDuCockpit(utilisateurs: Personne[]) {
  titre("133. Jauges du Cockpit (sans objectif, dépassement, prospects / clients) et taux réel des Objectifs");
  let sansObjectif = 0;
  let depassees = 0;
  let barres = 0;
  for (const lecteur of utilisateurs.slice(0, 6)) {
    const page = await ouvrir("/tableau-de-bord?onglet=activite", lecteur);
    if (page.statut !== 200) continue;
    const bloc = page.html.split('data-bloc-tableau="business"')[1]?.split("data-bloc-tableau=")[0] ?? "";
    const cartes = bloc.split('data-indicateur="').slice(1);
    for (const carte of cartes) {
      const indicateur = carte.slice(0, carte.indexOf('"'));
      const realise = /data-realise="([^"]*)"/.exec(carte)?.[1] ?? "";
      const cible = /data-cible="([^"]*)"/.exec(carte)?.[1] ?? "";
      const etat = /data-jauge-etat="([^"]+)"/.exec(carte)?.[1] ?? "";
      const libelle = /data-export-chiffre="([^"]*)"/.exec(carte)?.[1] ?? indicateur;
      const nom = `${lecteur.prenom} · ${libelle}`;
      if (etat === "sans-objectif") {
        sansObjectif++;
        verifier(
          `${nom} : sans objectif, aucun anneau rempli et « pas d'objectif »`,
          !carte.includes("data-anneau-rempli") && carte.includes("data-anneau-vide") && carte.includes("pas d&#x27;objectif"),
        );
      }
      const depasse = realise !== "" && cible !== "" && Number(cible) > 0 && Number(realise) > Number(cible);
      if (depasse) depassees++;
      verifier(
        `${nom} : halo doré et badge « +X » ⇔ réalisé au-delà de la cible (${realise} / ${cible || "—"})`,
        carte.includes("data-halo") === depasse && /data-depassement="\+[^"]+"/.test(carte) === depasse && (etat === "depassee") === depasse,
      );
      if (carte.includes("data-barre-prospects")) barres++;
      if (indicateur === "ETP" || libelle.includes("· prospects")) {
        verifier(`${nom} : pas de barre prospects / clients`, !carte.includes("data-barre-prospects"));
      }
    }
  }
  verifier(`au moins une jauge sans objectif a été contrôlée (${sansObjectif})`, sansObjectif > 0);
  console.log(`   (jauges dépassées vues : ${depassees} · barres prospects / clients : ${barres})`);

  // Le taux réel des Objectifs : vert ou rouge SEULEMENT face à une cible
  // SAISIE. Une cible rabattue sur le réel ou le défaut n'est pas à battre :
  // ton neutre, jamais vert (sinon « réel 33 % » sous « 33 % » se lirait en
  // réussite alors que c'est la même mesure).
  const lecteurObjectifs = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (lecteurObjectifs) {
    const objectifs = await ouvrir("/pilotage/objectifs", lecteurObjectifs);
    const reels = [...objectifs.html.replace(/<!-- -->/g, "").matchAll(/<span[^>]*data-taux-reel="([^"]+)"[^>]*>/g)].map((m) => ({
      transition: m[1],
      ton: /data-ton-reel="([^"]+)"/.exec(m[0])?.[1] ?? "",
      source: /data-source-cible="([^"]+)"/.exec(m[0])?.[1] ?? null,
    }));
    const sansSaisie = reels.filter((r) => r.ton !== "aucun" && r.source !== "SAISI");
    verifier(
      `Objectifs : au moins un taux réel mesuré face à une cible non saisie a été contrôlé (${sansSaisie.length})`,
      objectifs.statut === 200 && sansSaisie.length > 0,
    );
    for (const r of reels.filter((x) => x.ton !== "aucun")) {
      verifier(
        `Objectifs · ${r.transition} (cible ${r.source ?? "?"}) : ${r.source === "SAISI" ? "vert ou rouge" : "ton neutre, jamais vert"}`,
        r.source === "SAISI" ? r.ton === "tenu" || r.ton === "sous" : r.ton === "neutre",
        `Ton lu : ${r.ton}.`,
      );
    }
  } else {
    verifier("un COSMIC FOUNDER existe pour lire les Objectifs", false);
  }

  // Un dépassement PROVOQUÉ, pour que le contrôle sache devenir rouge même si
  // la démo n'en a aucun : un objectif de 1 sur une carte qui en a fait au
  // moins 2, posé au nom du lecteur pour le mois en cours, puis retiré.
  const founder = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const avant = await ouvrir("/tableau-de-bord?onglet=activite", founder);
  const blocAvant = avant.html.split('data-bloc-tableau="business"')[1]?.split("data-bloc-tableau=")[0] ?? "";
  const choisie = blocAvant
    .split('data-indicateur="')
    .slice(1)
    .map((carte) => ({
      indicateur: carte.slice(0, carte.indexOf('"')),
      realise: Number(/data-realise="([^"]*)"/.exec(carte)?.[1] || "0"),
      sansObjectif: carte.includes('data-jauge-etat="sans-objectif"'),
    }))
    .find((c) => c.sansObjectif && c.realise >= 2 && ["RDV", "BESOIN", "CV_ENVOYE", "RT", "R_PLUS", "P_PLUS"].includes(c.indicateur));
  if (!choisie) return verifier("une carte sans objectif avec au moins 2 faits existe pour provoquer un dépassement", false);
  const maintenant = new Date();
  const annee = maintenant.getFullYear();
  const mois = maintenant.getMonth() + 1;
  const annuelExistant = await db.objectifAnnuel.findUnique({
    where: { utilisateurId_annee_indicateur: { utilisateurId: founder.id, annee, indicateur: choisie.indicateur } },
    select: { id: true },
  });
  const annuelId =
    annuelExistant?.id ??
    (await db.objectifAnnuel.create({ data: { utilisateurId: founder.id, annee, indicateur: choisie.indicateur }, select: { id: true } })).id;
  const mensuelExistant = await db.objectifMensuel.findFirst({ where: { objectifId: annuelId, mois }, orderBy: ORDRE_FIXE });
  try {
    // Depuis le 23/12/2026, l'objectif d'une personne qui a une équipe est
    // sa PART PERSO (le périmètre en est la somme) : on pose les deux à 1.
    if (mensuelExistant) {
      await db.objectifMensuel.update({ where: { id: mensuelExistant.id }, data: { valeur: BigInt(1), partPerso: BigInt(1), prospectsSeulement: false } });
    } else await db.objectifMensuel.create({ data: { objectifId: annuelId, mois, valeur: BigInt(1), partPerso: BigInt(1) } });
    const apres = await ouvrir("/tableau-de-bord?onglet=activite", founder);
    const carte =
      (apres.html.split('data-bloc-tableau="business"')[1] ?? "").split(`data-indicateur="${choisie.indicateur}"`)[1]?.split("data-indicateur=")[0] ?? "";
    const realise = Number(/data-realise="([^"]*)"/.exec(carte)?.[1] || "0");
    // La cible lue : 1, plus ce que l'équipe a déjà comme objectif (la somme).
    const cible = Number(/data-cible="([^"]*)"/.exec(carte)?.[1] || "0");
    verifier(
      `${choisie.indicateur} à ${realise} pour un objectif de ${cible} (part perso 1) : jauge « dépassée », halo doré et badge « +${realise - cible} »`,
      cible >= 1 &&
        realise > cible &&
        carte.includes('data-jauge-etat="depassee"') &&
        carte.includes("data-halo") &&
        carte.includes(`data-depassement="+${realise - cible}"`),
      `Carte lue : ${carte.slice(0, 160)}`,
    );
  } finally {
    if (mensuelExistant) {
      await db.objectifMensuel.update({
        where: { id: mensuelExistant.id },
        data: { valeur: mensuelExistant.valeur, partPerso: mensuelExistant.partPerso, prospectsSeulement: mensuelExistant.prospectsSeulement },
      });
    } else {
      await db.objectifMensuel.deleteMany({ where: { objectifId: annuelId, mois } });
      if (!annuelExistant) await db.objectifAnnuel.deleteMany({ where: { id: annuelId } });
    }
  }
}

async function leDiplomeDUnCandidatHorsDuDossierRh(utilisateurs: Personne[]) {
  titre("132. Le diplôme d'un candidat s'affiche sur sa fiche, jamais dans le dossier RH (et réciproquement)");
  const founder = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const consultant = await db.candidat.findFirst({
    where: { ...ACTIF, anonymiseLe: null, statut: "CONSULTANT" },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  if (!consultant) return verifier("un consultant actif existe", false);
  const marque = Date.now().toString(36);
  const intituleDiplome = `Diplome controle ${marque}`;
  const intituleFormation = `Formation RH controle ${marque}`;
  const crees: string[] = [];
  try {
    crees.push(
      (await db.formation.create({ data: { candidatId: consultant.id, nature: "DIPLOME", intitule: intituleDiplome, annee: 2019, debutLe: new Date(2019, 0, 1, 12) }, select: { id: true } })).id,
      (await db.formation.create({ data: { candidatId: consultant.id, nature: "FORMATION", intitule: intituleFormation, debutLe: new Date(2026, 2, 2, 12) }, select: { id: true } })).id,
    );
    const fiche = await ouvrir(`/candidats/${consultant.id}`, founder);
    verifier(
      "la carte « Diplômes » de la fiche montre le diplôme, pas la formation RH",
      fiche.statut === 200 && fiche.html.includes(intituleDiplome) && !fiche.html.includes(intituleFormation),
      `Statut ${fiche.statut}.`,
    );
    const dossier = await ouvrir(`/rh/consultants/${consultant.id}`, founder);
    verifier(
      "le dossier RH montre la formation, pas le diplôme",
      dossier.statut === 200 && dossier.html.includes(intituleFormation) && !dossier.html.includes(intituleDiplome),
      `Statut ${dossier.statut}.`,
    );
  } finally {
    await db.formation.deleteMany({ where: { id: { in: crees } } });
  }
}

async function lesCoordonneesDesContactsDUnCollegue(utilisateurs: Personne[]) {
  titre("128. Visibilité : le contact d'un collègue se voit, ses coordonnées jamais");
  const autre = await unBusinessManagerSansEquipe(utilisateurs);
  const porteur = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== autre?.id);
  if (!autre || !porteur) return verifier("deux Business Managers existent", false);
  for (const personne of [autre, porteur]) {
    await db.utilisateurSociete.upsert({
      where: { utilisateurId_societeCode: { utilisateurId: personne.id, societeCode: "mistral" } },
      create: { utilisateurId: personne.id, societeCode: "mistral" },
      update: {},
    });
  }
  const marque = `Coord${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const email = `${marque.toLowerCase()}@controle.fr`;
  const compte = await db.compte.create({ data: { nom: `Compte ${marque}`, entite: "mistral", proprietaireId: porteur.id } });
  const contact = await db.contact.create({
    data: {
      prenom: "Suivi",
      nom: marque,
      intitulePoste: "DSI",
      email,
      compteId: compte.id,
      proprietaireId: porteur.id,
      entite: "mistral",
      telephone: numeroDeControle(),
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });
  try {
    const adresse = `/comptes?onglet=contacts&q=${marque}&societe=toutes`;
    const pourAutre = await ouvrir(adresse, autre);
    verifier(
      "Comptes & contacts d'un autre BM : le contact est listé, sans son email",
      pourAutre.statut === 200 && pourAutre.html.includes(marque) && !pourAutre.html.includes(email),
      `Statut ${pourAutre.statut}.`,
    );
    const pourPorteur = await ouvrir(adresse, porteur);
    verifier(
      "son porteur voit l'email (l'autre sens)",
      pourPorteur.statut === 200 && pourPorteur.html.includes(email),
      `Statut ${pourPorteur.statut}.`,
    );
    const parEmail = await ouvrir(`/comptes?onglet=contacts&q=${encodeURIComponent(email)}&societe=toutes`, autre);
    const parEmailPorteur = await ouvrir(`/comptes?onglet=contacts&q=${encodeURIComponent(email)}&societe=toutes`, porteur);
    verifier(
      "son email tapé ne le fait pas remonter pour l'autre BM ; pour son porteur, si",
      parEmail.statut === 200 && !parEmail.html.includes(marque) && parEmailPorteur.html.includes(marque),
      `Statuts ${parEmail.statut} / ${parEmailPorteur.statut}.`,
    );
    const fiche = await ouvrir(`/contacts/${contact.id}`, autre);
    verifier(
      "sa fiche, pour l'autre BM : qui c'est et qui le suit, aucune coordonnée",
      fiche.statut === 200 && fiche.html.includes("data-coordonnees-masquees") && fiche.texte.includes(porteur.prenom) && !fiche.html.includes(email),
      `Statut ${fiche.statut}.`,
    );
  } finally {
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * Un numéro de téléphone propre à un contrôle (lot E : sans numéro, un contact
 * n'entre pas dans le mode appel). Jamais deux fois le même : la réservation
 * d'un contact vaut sur toutes les fiches au même numéro (règle 54).
 */
let compteurNumeros = 0;
function numeroDeControle(): string {
  compteurNumeros += 1;
  const chiffres = String((Date.now() * 10 + compteurNumeros) % 100_000_000).padStart(8, "0");
  return `09 ${chiffres.replace(/(\d{2})(?=\d)/g, "$1 ")}`;
}

async function ouvrir(chemin: string, personne: Personne, entite = "mistral"): Promise<Page> {
  const reponse = await fetch(`${BASE}${chemin}`, {
    headers: enTetesDe(personne, entite),
    redirect: "manual",
  });
  const html = await reponse.text();
  // Le texte seul : on raisonne sur ce que la personne LIT, pas sur le balisage.
  const texte = html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2014;/g, "—")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;| | /g, " ")
    .replace(/\n{2,}/g, "\n");
  return { statut: reponse.status, html, texte };
}

/** Les montants en euros d'un fragment de texte, en nombres. */
function euros(texte: string): number[] {
  return [...texte.matchAll(/(\d[\d  ]*)\s*€/g)].map((m) => Number(m[1].replace(/[^\d]/g, "")));
}

function fragment(texte: string, depuis: string, jusqua?: string): string {
  const i = texte.indexOf(depuis);
  if (i < 0) return "";
  const j = jusqua ? texte.indexOf(jusqua, i + depuis.length) : -1;
  return texte.slice(i, j > 0 ? j : undefined);
}

// -----------------------------------------------------------------------------
//  Le compte rendu
// -----------------------------------------------------------------------------

let echecs = 0;

function titre(texte: string) {
  console.log(`\n${"─".repeat(72)}\n  ${texte}\n${"─".repeat(72)}`);
}

function verifier(nom: string, condition: boolean, detail = "") {
  if (condition) {
    console.log(`  ✅ ${nom}`);
  } else {
    echecs += 1;
    console.log(`  ❌ ${nom}`);
    if (detail) console.log(`     ${detail}`);
  }
}

// -----------------------------------------------------------------------------
//  Démarrer l'application si elle ne répond pas déjà
// -----------------------------------------------------------------------------

async function repond(): Promise<boolean> {
  try {
    const r = await fetch(`${BASE}/sante`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Vrai quand ce harnais a démarré lui-même la version construite : ses
 * actions serveur portent alors les identifiants de `.next/server`, quel que
 * soit le manifeste le plus récent (un serveur de développement lancé plus tôt
 * en laisse un autre, plus frais, dans `.next/dev` — 18/12/2026).
 */
let versionConstruiteDemarree = false;

/**
 * La ligne de tableau qui porte `attribut="id"` (`data-ligne-contact`,
 * `data-ligne-compte`), ou `null`. Depuis le 18/12/2026, Comptes & contacts
 * montre les fiches d'un collègue GRISÉES (`data-grise="oui"`, règle 17) : un
 * contrôle juge la ligne, plus la seule présence d'un lien.
 */
function ligneDuTableau(html: string, attribut: string, id: string): string | null {
  const debut = html.indexOf(`${attribut}="${id}"`);
  if (debut === -1) return null;
  return html.slice(html.lastIndexOf("<tr", debut), html.indexOf("</tr>", debut));
}
const estGrisee = (ligne: string | null) => !!ligne && ligne.includes('data-grise="oui"');

async function demarrer(): Promise<ChildProcess | null> {
  if (await repond()) {
    console.log(`  L'application répond déjà sur ${BASE} : on s'en sert.`);
    return null;
  }

  if (!existsSync(path.join(process.cwd(), ".next", "BUILD_ID"))) {
    console.error(
      "\n  L'application ne répond pas et n'est pas construite.\n" +
        "  Lancez `npm run dev` dans un autre terminal, ou `npm run build` d'abord.\n",
    );
    process.exit(1);
  }

  console.log("  L'application ne répond pas : démarrage de la version construite…");
  // EN MODE « azure », AVEC EASY AUTH SIMULÉ : une version de production
  // refuse le mode local (`src/lib/authentification.ts`). Les requêtes de ce
  // harnais portent l'en-tête d'identité comme App Service le poserait.
  const processus = spawn("npm", ["run", "start"], {
    env: { ...process.env, AUTHENTIFICATION: "azure", WEBSITE_AUTH_ENABLED: "True" },
    stdio: "ignore",
    shell: process.platform === "win32",
  });

  for (let essai = 0; essai < 40; essai += 1) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await repond()) {
      console.log("  Démarrée.");
      versionConstruiteDemarree = true;
      return processus;
    }
  }

  processus.kill();
  console.error("\n  L'application n'a pas démarré en quarante secondes.\n");
  process.exit(1);
}

// -----------------------------------------------------------------------------
//  Les contrôles
// -----------------------------------------------------------------------------

/**
 * 1. AUCUN ÉCRAN NE TOMBE.
 *
 * Le défaut archétypal : une fonction fléchée passée à un composant client.
 * React la refuse À L'EXÉCUTION, le typecheck ne la voit pas, et seul
 * l'affichage de la page le révèle — par un 500.
 */
async function aucunEcranNeTombe(admin: Personne, ids: Record<string, string>) {
  titre("1. Aucun écran ne tombe");

  const chemins = [
    "/",
    "/taches",
    "/echanges",
    // Lot 10h : les écrans fusionnés, à leur nouvelle adresse. Les anciennes
    // sont contrôlées par le contrôle 17 (elles redirigent).
    "/comptes",
    "/comptes?onglet=contacts",
    "/comptes?filtre=ouverts",
    "/besoins",
    "/besoins?affichage=mes-rt",
    "/listes",
    "/import",
    "/candidats",
    "/candidats?affichage=colonnes",
    "/candidats?statut=TOUS&agence=TOUS",
    // Lot 10e.
    "/candidats/sourcing",
    "/missions",
    "/consultants",
    "/pilotage/synchronisations",
    "/pilotage/rapprochement",
    "/pilotage/explorateur",
    // Lot 10a, puis lot « Objectifs : cohérence » : les quatre échelles.
    "/pilotage/objectifs",
    "/pilotage/objectifs?periodicite=SEMAINE",
    "/pilotage/objectifs?periodicite=TRIMESTRE",
    "/pilotage/objectifs?periodicite=ANNEE",
    // Lot 10b, puis 10h : le tableau de bord unique et ses cinq onglets.
    "/tableau-de-bord?onglet=journee",
    "/tableau-de-bord?onglet=activite",
    "/tableau-de-bord?onglet=activite&periodicite=SEMAINE",
    "/tableau-de-bord?onglet=activite&periodicite=TRIMESTRE",
    "/direction",
    "/direction?societe=GROUPE&vue=JOUR",
    "/direction?societe=GROUPE&vue=SEMAINE&indicateur=OCCUPATION",
    "/direction?societe=GROUPE&vue=TRIMESTRE&indicateur=EBITDA",
    "/direction?societe=GROUPE&vue=ANNEE&plage=5",
    ...(SAISIE_FINANCE ? ["/direction/saisie", "/direction/saisie?societe=GROUPE&mois=1"] : []),
    "/direction/charges",
    "/direction/charges?vue=annee",
    // Lot 10h.
    "/challenges",
    "/administration",
    "/administration/pilotage",
    // Lot 10c. Le mode appel reçoit son heure de début, sinon il redirige
    // pour la poser — et une redirection n'est pas un écran qui répond.
    // Lot 18 : sans base, l'ancienne adresse redirige — le contrôle 13 l'éprouve.
    ...(MODE_APPEL_SEUL_TOUJOURS
      ? [`/prospection/appel?portee=BASE&depuis=${encodeURIComponent(new Date().toISOString())}`]
      : ["/prospection", "/prospection?portee=BASE", "/prospection?statut=TOUS&comptes=PROSPECTS"]),
    `/prospection/appel?depuis=${encodeURIComponent(new Date().toISOString())}`,
    "/administration/utilisateurs",
    "/administration/habilitations",
    "/administration/voir-comme",
    "/administration/organigramme",
    "/administration/rgpd",
    "/administration/ia",
    "/administration/documents-sharepoint",
    "/documentation-api",
    "/utilisateur/connexions",
    "/mon-profil",
    "/connexion",
    `/comptes/${ids.compte}`,
    `/comptes/${ids.compte}/preparation`,
    `/comptes/${ids.compte}?onglet=organigramme`,
    `/comptes/${ids.compte}?onglet=besoins`,
    `/comptes/${ids.compte}?onglet=missions`,
    `/comptes/${ids.compte}?onglet=echanges&saisie=RDV`,
    `/comptes/${ids.compte}?onglet=informations`,
    `/contacts/${ids.contact}`,
    `/besoins/${ids.besoin}`,
    `/candidats/${ids.candidat}`,
    `/missions/${ids.mission}`,
    `/consultants/${ids.consultant}`,
    `/listes/${ids.liste}`,
  ];

  const tombes: string[] = [];
  for (const chemin of chemins) {
    const page = await ouvrir(chemin, admin);
    const casse =
      page.statut >= 400 ||
      /Application error|Internal Server Error|Unhandled Runtime/i.test(page.html);
    if (casse) tombes.push(`${chemin} → ${page.statut}`);
  }

  verifier(
    `${chemins.length} écrans répondent`,
    tombes.length === 0,
    tombes.join("  ·  "),
  );
}

/**
 * 1 bis. « VOUS ÊTES » NE S'OUVRE PAS À TOUT LE MONDE (lot 9a).
 *
 * L'outil qui change d'identité a quitté la navigation pour la rubrique
 * « Outils de développement » du menu « Mon profil », réservée à qui porte
 * TOUT le catalogue de permissions. Le service le revérifie — c'est lui qui
 * protège —, mais une rubrique offerte à qui ne peut pas s'en servir est un
 * bouton qui ment.
 *
 * LE CONTRÔLE PORTE SUR LE HTML ENVOYÉ, et non sur ce qui s'affiche : le menu
 * ne se déploie qu'au clic, mais ce qu'il CONTIENDRA voyage déjà dans la
 * réponse. C'est exactement ce qu'on veut vérifier — pour qui n'y a pas
 * droit, rien n'est envoyé du tout.
 */
async function loutilDIdentiteResteFerme(admin: Personne, autre: Personne) {
  titre("1 bis. L'outil qui change d'identité reste fermé");

  const RUBRIQUE = "Outils de développement";
  const pageAdmin = await ouvrir("/tableau-de-bord?onglet=journee", admin);
  const pageAutre = await ouvrir("/tableau-de-bord?onglet=journee", autre);

  // LE MODE DU SERVEUR CONTRÔLÉ se lit à l'écran `/connexion` : il n'existe
  // qu'en local, et renvoie à l'accueil en mode « azure ».
  const connexion = await ouvrir("/connexion", admin);
  const modeLocal = connexion.statut === 200;

  if (modeLocal) {
    verifier(
      `${admin.habilitation} : la rubrique est proposée (serveur en mode local)`,
      pageAdmin.html.includes(RUBRIQUE),
      "En local, qui porte tout le catalogue doit pouvoir endosser une autre fiche.",
    );
  } else {
    verifier(
      "en mode « azure », la rubrique n'existe pour personne, pas même le fondateur",
      !pageAdmin.html.includes(RUBRIQUE) && !pageAdmin.html.includes("Endosser"),
      "En ligne, changer d'identité serait une usurpation : rien ne doit être envoyé.",
    );
  }

  verifier(
    `${autre.habilitation} : aucune trace de la rubrique`,
    !pageAutre.html.includes(RUBRIQUE) && !pageAutre.html.includes("Endosser"),
    "Changer d'identité n'est pas un droit du métier : rien ne doit être envoyé.",
  );

  // Et le menu « Vous êtes » n'est plus dans la navigation, pour personne.
  verifier(
    "la navigation ne propose plus « Vous êtes »",
    !pageAdmin.texte.includes("Vous êtes"),
    "Il y occupait la place de l'identité, et laissait croire qu'on la choisit.",
  );

  // AUDIT B2 : en mode « azure », une requête sans en-tête d'identité ne passe
  // pas — même un cookie fabriqué à la main n'y fait rien. Seule la sonde reste
  // publique.
  if (!modeLocal) {
    const sansIdentite = await fetch(`${BASE}/tableau-de-bord`, { redirect: "manual" });
    verifier("sans en-tête d'identité, la requête est refusée (401)", sansIdentite.status === 401, `Statut ${sansIdentite.status}.`);
    const cookieSeul = await fetch(`${BASE}/tableau-de-bord`, {
      headers: { cookie: enTetesDe(admin, "mistral").cookie },
      redirect: "manual",
    });
    verifier("un cookie d'identité local ne vaut rien en mode « azure »", cookieSeul.status === 401, `Statut ${cookieSeul.status}.`);
    const sante = await fetch(`${BASE}/sante`);
    verifier("la sonde /sante reste publique", sante.status === 200, `Statut ${sante.status}.`);
  }
}

/**
 * 2. UN TOTAL NON NUL N'A JAMAIS UN DÉTAIL VIDE.
 *
 * Le défaut exact du lot 7 : un chiffre d'affaires de 12 710 € dont le détail
 * affichait « aucune facture », parce que le filtre des missions du détail
 * bornait la période là où celui du total ne la bornait pas.
 */
async function totalEtDetailSAccordent(admin: Personne) {
  titre("2. Un total non nul n'a jamais un détail vide");

  let total = 0;
  if (!SAISIE_FINANCE) {
    // Finance indicative : aucune facture ne se saisit, il n'y a plus de total
    // facturé ni de détail à confronter.
    verifier("finance indicative : l'espace Finance ne montre plus de « CA facturé »", !(await ouvrir("/direction?societe=GROUPE", admin)).html.includes("CA facturé"));
  } else {
    // Le total facturé de l'année, lu dans l'espace Finance du Groupe.
    const espace = await ouvrir(`/direction?societe=GROUPE&vue=MOIS&plage=12&fin=${new Date().getFullYear()}-12-15`, admin);
    const cellule = espace.html.match(/data-export-chiffre="CA facturé · total"[^>]*>([^<]*)</);
    total = cellule ? Number(cellule[1].replace(/[^\d]/g, "")) || 0 : 0;
  }

  // Même invariant sur l'explorateur, qui rappelle le service par dimension
  // plutôt que d'agréger lui-même (règle 21).
  const explorateur = await ouvrir("/pilotage/explorateur?dimension=CLIENT&portee=groupe", admin);
  const lignes = euros(fragment(explorateur.texte, "Par client"));
  verifier(
    "L'explorateur par client affiche des lignes quand le tableau de bord affiche un total",
    total === 0 || lignes.length > 0,
    "Le tableau de bord compte un chiffre d'affaires que l'explorateur ne retrouve pas.",
  );
}

/**
 * Accorde des permissions le temps d'un contrôle, puis les retire — et ne
 * retire QUE celles qu'il a posées. Depuis le lot 15, la finance et la qualité
 * ne sont livrées qu'aux Founders : sans ce prêt, les contrôles qui éprouvent
 * le masque d'un lecteur ordinaire (marge réelle, client d'un point de suivi,
 * réclamation hors périmètre) n'auraient plus personne à éprouver, et
 * passeraient au vert sans rien vérifier. La base est jetable (règle 12).
 */
async function avecPermissions<T>(codes: string[], permissions: string[], controle: () => Promise<T>): Promise<T> {
  const habilitations = await db.habilitation.findMany({ where: { code: { in: codes } }, select: { id: true }, orderBy: { code: "asc" } });
  const posees: string[] = [];
  for (const habilitation of habilitations) {
    for (const permission of permissions) {
      const existe = await db.permissionHabilitation.findFirst({ where: { habilitationId: habilitation.id, permission }, select: { id: true }, orderBy: { id: "asc" } });
      if (existe) continue;
      const creee = await db.permissionHabilitation.create({ data: { habilitationId: habilitation.id, permission }, select: { id: true } });
      posees.push(creee.id);
    }
  }
  try {
    return await controle();
  } finally {
    if (posees.length) await db.permissionHabilitation.deleteMany({ where: { id: { in: posees } } });
  }
}

/**
 * 3. LE MASQUE DE LA MARGE RÉELLE TIENT DANS CHAQUE LIGNE.
 *
 * « Sinon il suffirait d'ouvrir "Mon équipe" pour le contourner » : le défaut
 * n'était pas dans le total, mais dans les lignes de comparaison.
 */
async function leMasqueTient(direction: Personne, sansSalaire: Personne) {
  titre("3. La marge réelle reste masquée pour qui n'y a pas droit");

  // L'espace Finance : la ligne « Marge réelle » n'a aucun montant pour qui
  // ne voit pas les rémunérations — ou l'espace lui est fermé.
  const masquee = await ouvrir("/direction?societe=GROUPE", sansSalaire);
  // Chaque case de la colonne « Marge réelle », total compris.
  const cellules = [...masquee.html.matchAll(new RegExp(`data-indicateur="${COL_MARGE_REELLE}"[^>]*>([^<]*)<`, "g"))].map((m) => m[1]);
  const montants = cellules.filter((texte) => euros(texte).length > 0);
  verifier(
    `${sansSalaire.prenom} (${sansSalaire.habilitation}) ne lit aucune marge réelle dans l'espace Finance`,
    masquee.statut === 404 || montants.length === 0,
    `Statut ${masquee.statut} ; ${montants.length} case(s) portent un montant.`,
  );
}

/**
 * 4 bis. UN ÉCRAN D'ADMINISTRATION NON PLUS.
 *
 * Même défaut que le précédent, à un endroit où il coûterait plus cher :
 * depuis le lot 8, les droits sont une DONNÉE, et l'écran qui les compose
 * donne tout le CRM à qui l'ouvre. Retirer la rubrique de la navigation ne
 * protège rien — une adresse se tape, et un lien se partage.
 */
async function lAdministrationNeSeTapePas(sansAdministration: Personne) {
  titre("4 bis. Les écrans d'administration ne s'obtiennent pas par l'adresse");

  for (const chemin of [
    "/administration/utilisateurs",
    "/administration/habilitations",
    // Emprunter les yeux d'un autre est le plus court chemin vers ses
    // affaires : l'écran qui l'ouvre se tape aussi bien qu'il se clique.
    "/administration/voir-comme",
    // Le geste du jour J réécrit l'emplacement de tous les documents.
    "/administration/documents-sharepoint",
    // Lot 3b : les problèmes signalés (des textes libres), les nouveautés
    // (que tout le monde lirait), et l'état de l'installation.
    "/administration/signalements",
    "/administration/nouveautes",
    "/administration/mise-en-ligne",
  ]) {
    const page = await ouvrir(chemin, sansAdministration);
    verifier(
      `${chemin} → ${sansAdministration.prenom} (${sansAdministration.habilitation}) reçoit un refus`,
      page.statut === 404,
      `L'écran répond ${page.statut} à qui ne l'administre pas.`,
    );
  }
}

/**
 * 4 ter. LA VERSION SE LIT EN BAS DU MENU, et c'est celle du serveur (lot 3b).
 *
 * Un signalement ou une question au support doit parler de la même version
 * que l'écran ; et `/sante` en donne l'empreinte que le déploiement compare.
 */
async function laVersionSeLit(personne: Personne) {
  titre("4 ter. La version se lit en bas du menu, et /sante en donne l'empreinte");

  // L'adresse finale : `/tableau-de-bord` seul redirige, et `ouvrir` ne suit
  // pas les redirections.
  const page = await ouvrir("/tableau-de-bord?onglet=activite", personne);
  verifier("Le tableau de bord s'ouvre", page.statut === 200, `Statut ${page.statut}.`);
  const version = page.html.match(/data-version-crm="([^"]+)"/)?.[1] ?? "";
  verifier("Le menu porte la version du serveur", version.length > 0, "Aucun data-version-crm dans la page.");
  verifier("Elle se lit « Version … »", /Version\s+\S+/.test(page.texte), "Pas de « Version … » dans le texte.");

  const sante = await fetch(`${BASE}/sante`).then((reponse) => reponse.json() as Promise<{ etat?: string; version?: string }>);
  const attendue = createHash("sha256").update(version).digest("hex").slice(0, 16);
  verifier(
    "/sante donne l'empreinte de CETTE version, jamais la version",
    sante.version === attendue && !String(sante.version).includes(version.split("+")[1] ?? "§"),
    `Reçu ${JSON.stringify(sante)}, attendu l'empreinte ${attendue}.`,
  );
}

/**
 * 5. LA PORTÉE BORNE VRAIMENT, ET LE « GROUPE » ÉLARGIT VRAIMENT.
 *
 * Deux erreurs symétriques, et la seconde est la plus sournoise : une portée
 * qui n'élargit pas fait croire qu'il n'y a rien à voir.
 */
async function laPorteeBorne(admin: Personne) {
  titre("5. La portée borne, et le groupe élargit");

  // Un candidat positionné dans l'autre entité que celle qu'on regarde.
  const ailleurs = await db.positionnement.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, besoin: { is: { entite: "consulting" } } },
    select: { etape: true, candidat: { select: { prenom: true, nom: true } } },
  });

  if (!ailleurs) {
    console.log("  ⚠️  Aucun positionnement dans l'entité « consulting » : contrôle sauté.");
    return;
  }

  const nom = `${ailleurs.candidat.prenom} ${ailleurs.candidat.nom}`;
  const adresse = `/besoins?affichage=mes-rt&responsable=tous&etape=${ailleurs.etape}`;

  const entiteSeule = await ouvrir(adresse, admin, "mistral");
  const groupe = await ouvrir(`${adresse}&portee=groupe`, admin, "mistral");

  verifier(
    `${nom} (consulting) n'apparaît PAS sur l'entité MISTRAL seule`,
    !entiteSeule.texte.includes(nom),
    "Une affaire d'une autre marque fuit dans l'entité active.",
  );
  verifier(
    `${nom} apparaît en portée « groupe »`,
    groupe.texte.includes(nom),
    "La portée « groupe » n'élargit rien : on croit qu'il n'y a rien à voir.",
  );
}

/**
 * 6. UN CHIFFRE DIT TOUJOURS SUR QUELLE PÉRIODE IL PORTE.
 *
 * « 33 % du réalisé » se lisait à deux lignes d'un « CA réalisé — mois : 0 € ».
 * Un intitulé se lit seul, pas avec le titre de sa section.
 */
async function chaqueChiffreDitSaPeriode(admin: Personne) {
  titre("6. Les cartes financières annoncent leur période");
  // L'espace Finance n'a pas de cartes : chaque ligne est une période nommée.
  const espace = await ouvrir("/direction", admin);
  const periodes = [...espace.html.matchAll(/data-periode="([^"]+)"/g)].map((m) => m[1]);
  verifier(
    "l'espace Finance nomme ses douze derniers mois et son total",
    espace.statut === 200 && espace.texte.includes("12 derniers mois") && periodes.length === 13 && periodes.includes("total"),
    `Statut ${espace.statut} ; ${periodes.length} ligne(s).`,
  );
}

/**
 * 7. UNE LISTE DE PROSPECTION NE MONTRE QUE LE PÉRIMÈTRE (lot 9b).
 *
 * LE DÉFAUT QUE CE CONTRÔLE GARDE FERMÉ : jusqu'au lot 9b, l'écran lisait
 * `db.liste` en direct avec ses membres. Les contacts suivent le périmètre
 * depuis le lot 8, et on voyait donc le nom, le poste, le téléphone et le
 * commentaire des interlocuteurs d'une autre équipe.
 *
 * LE CONTRÔLE PORTE SUR UN NOM PRÉCIS, pas sur un compte de lignes : « la
 * liste est plus courte » passerait aussi si l'écran tombait en panne.
 */
async function uneListeNeMontreQueLePerimetre(admin: Personne) {
  titre("7. Une liste de prospection ne montre que le périmètre");

  // Un membre de liste porté par quelqu'un qui n'est NI l'admin NI sous lui.
  // L'admin a une portée « groupe » : son périmètre est total, il voit tout.
  const membres = await db.contactDansListe.findMany({
    orderBy: [{ contactId: "asc" }, { listeId: "asc" }],
    where: { contact: { is: { ...ACTIF, optOut: false, proprietaireId: { not: null } } } },
    select: {
      listeId: true,
      contact: {
        select: {
          prenom: true,
          nom: true,
          proprietaire: {
            select: {
              id: true,
              prenom: true,
              nom: true,
              // L'EMAIL EST INDISPENSABLE : c'est par lui que l'application
              // retrouve la fiche derrière le cookie d'identité. Un porteur
              // sans email ouvrirait l'écran « non connecté », et le contrôle
              // passerait au vert en ne montrant rien.
              email: true,
              habilitation: { select: { portee: true } },
            },
          },
        },
      },
    },
  });

  // On cherche un porteur à portée restreinte : c'est lui qui ne doit voir
  // que ses propres contacts dans une liste partagée.
  const restreint = membres.find(
    (membre) => membre.contact.proprietaire?.habilitation?.portee === "SOI"
      || membre.contact.proprietaire?.habilitation?.portee === "EQUIPE",
  );
  const etranger = restreint
    ? membres.find(
        (membre) =>
          membre.listeId === restreint.listeId &&
          membre.contact.proprietaire?.id !== restreint.contact.proprietaire?.id,
      )
    : undefined;

  if (!restreint || !etranger || !restreint.contact.proprietaire) {
    console.log("  ⚠️  Pas de liste partagée entre deux portefeuilles : contrôle sauté.");
    return;
  }

  const porteur = restreint.contact.proprietaire;
  const sien = `${restreint.contact.prenom} ${restreint.contact.nom}`;
  const autre = `${etranger.contact.prenom} ${etranger.contact.nom}`;
  const personne: Personne = {
    id: porteur.id,
    prenom: porteur.prenom,
    nom: porteur.nom,
    email: porteur.email,
    habilitation: "",
  };

  const vueDuPorteur = await ouvrir(`/listes/${restreint.listeId}`, personne);
  const vueDeLadmin = await ouvrir(`/listes/${restreint.listeId}`, admin);

  verifier(
    `${porteur.prenom} ${porteur.nom} voit son propre contact (${sien})`,
    vueDuPorteur.texte.includes(sien),
    "Le périmètre a tout coupé : la liste est vide pour son propre porteur.",
  );
  verifier(
    `…et PAS ${autre}, qui est à un autre portefeuille`,
    !vueDuPorteur.texte.includes(autre),
    "Un contact hors périmètre fuit dans la liste de prospection.",
  );
  verifier(
    "…tandis que la direction, elle, voit les deux",
    vueDeLadmin.texte.includes(sien) && vueDeLadmin.texte.includes(autre),
    "La portée « groupe » n'élargit rien : le cloisonnement coupe tout le monde.",
  );
  verifier(
    "…et l'écran ANNONCE ce qu'il ne montre pas",
    vueDuPorteur.texte.includes("hors de votre périmètre"),
    "Un effectif plus petit que prévu sans explication fait recréer la fiche qu'on ne voit pas.",
  );
}

/**
 * 8. « ATTRIBUER » N'EST PROPOSÉ QU'À QUI PEUT RÉPARTIR (lot 9b).
 *
 * Le service refuse de toute façon (règle 15, et `comptes.test.ts` le
 * vérifie) : ce contrôle-ci porte sur l'HONNÊTETÉ de l'écran. Un bouton
 * offert à quelqu'un qui recevra un refus l'envoie chercher son erreur
 * ailleurs — dans sa saisie, alors qu'elle est dans ses droits.
 *
 * LE CONTRÔLE PORTE SUR LE HTML ENVOYÉ : le panneau ne s'ouvre qu'au clic,
 * mais ce qu'il contiendra voyage déjà dans la réponse.
 */
async function attribuerResteFerme(admin: Personne, sansRepartition: Personne, compteId: string) {
  titre("8. « Attribuer » n'est proposé qu'à qui peut répartir");

  // L'INTITULÉ DU BOUTON, et non le contenu du panneau : celui-ci n'est rendu
  // qu'au clic, et le chercher dans la réponse initiale ferait échouer le
  // contrôle pour la mauvaise raison — c'est arrivé en l'écrivant.
  // SANS APOSTROPHE : React échappe `'` en `&#x27;` dans le HTML envoyé, et
  // « à quelqu'un de votre équipe » ne s'y trouve donc jamais tel quel. Le
  // contrôle échouait pour cette seule raison — un faux rouge, mais qui fait
  // chercher un défaut qui n'existe pas.
  const LIBELLE = "de votre équipe";
  // LOT 10c : la ligne « Propriétaire », et son bouton, vivent dans l'onglet
  // « Informations » de la fiche compte.
  const [pageAdmin, pageAutre] = await Promise.all([
    ouvrir(`/comptes/${compteId}?onglet=informations`, admin),
    ouvrir(`/comptes/${compteId}?onglet=informations`, sansRepartition),
  ]);

  verifier(
    `${admin.habilitation} : l'attribution est proposée`,
    pageAdmin.html.includes(LIBELLE),
    "Qui peut répartir ne trouve pas le bouton.",
  );
  verifier(
    `${sansRepartition.habilitation} : rien n'est envoyé`,
    !pageAutre.html.includes(LIBELLE),
    "Un bouton qui refusera est proposé : il envoie chercher l'erreur au mauvais endroit.",
  );
}

/**
 * 9. CRÉER ET FAIRE PARTIR UN UTILISATEUR RESTENT RÉSERVÉS.
 *
 * Les trois gestes du départ — supprimer, réattribuer, anonymiser — ne se
 * défont pas. Qui gère les utilisateurs doit trouver les deux portes ; qui ne
 * les gère pas — un Founder, dans la grille livrée — ne doit ni les voir, ni
 * les obtenir en tapant l'adresse.
 */
async function leDepartResteReserve(admin: Personne, sansGestion: Personne, cible: Personne) {
  titre("9. Créer et faire partir un utilisateur restent réservés");

  const liste = await ouvrir("/administration/utilisateurs", admin);
  verifier(
    `${admin.habilitation} : « Nouvel utilisateur » est dans l'en-tête`,
    liste.html.includes("Nouvel utilisateur"),
    "Le bouton de création n'est pas visible.",
  );
  verifier(
    `${admin.habilitation} : chaque ligne propose un départ`,
    liste.html.includes(`/administration/utilisateurs/${cible.id}/depart`),
    "Le lien « Départ… » manque sur la ligne d'un collègue.",
  );

  for (const chemin of [
    "/administration/utilisateurs/nouveau",
    `/administration/utilisateurs/${cible.id}/depart`,
  ]) {
    const pourAdmin = await ouvrir(chemin, admin);
    verifier(`${chemin} → ${admin.habilitation} l'ouvre`, pourAdmin.statut === 200, `Statut ${pourAdmin.statut}.`);

    const pourAutre = await ouvrir(chemin, sansGestion);
    verifier(
      `${chemin} → ${sansGestion.prenom} (${sansGestion.habilitation}) reçoit un refus`,
      pourAutre.statut === 404,
      `L'écran répond ${pourAutre.statut} à qui ne gère pas les utilisateurs.`,
    );
  }
}

/**
 * 11. LES RÉGLAGES DE CHARGE RESTENT RÉSERVÉS, LES OBJECTIFS S'OUVRENT À TOUS
 * (lot 10a).
 *
 * « Réglages généraux » (« Charge et point hebdo » jusqu'au 23/12/2026) :
 * qui ne porte pas `REGLER_PILOTAGE` ne l'obtient pas en tapant l'adresse.
 * « Fixer les objectifs », lui, se LIT par tous — on y voit qui a fixé les
 * siens —, mais on n'écrit que dans les cases de ses n-1 : la page envoie des
 * champs de saisie à qui peut fixer — au sommet de la pyramide, on fixe le
 * sien.
 */
async function lesObjectifsEtLaCharge(admin: Personne, sansReglage: Personne) {
  titre("11. Objectifs ouverts à tous, réglages de charge réservés");

  const pourAdmin = await ouvrir("/administration/pilotage", admin);
  verifier(`${admin.habilitation} ouvre « Réglages généraux »`, pourAdmin.statut === 200, `Statut ${pourAdmin.statut}.`);
  const pourAutre = await ouvrir("/administration/pilotage", sansReglage);
  verifier(
    `${sansReglage.prenom} (${sansReglage.habilitation}) reçoit un refus sur « Réglages généraux »`,
    pourAutre.statut === 404,
    `L'écran répond ${pourAutre.statut} à qui ne règle pas la charge.`,
  );

  const objectifsAdmin = await ouvrir("/pilotage/objectifs", admin);
  verifier(
    `${admin.habilitation} : le tableau des objectifs propose des cases à saisir`,
    // Objectifs en cascade (09/12/2026) : une case R+ — sa part perso, ou la
    // ligne d'un N-1 sans équipe (celle d'un manager est une somme, 23/12/2026).
    objectifsAdmin.statut === 200 && /aria-label="Modifier : (Part perso )?R\+/.test(objectifsAdmin.html),
    "Aucune case modifiable pour qui est au sommet de la pyramide.",
  );
}

/**
 * 11 bis. LES MOIS AFFICHÉS RETOMBENT SUR L'ANNÉE AFFICHÉE (lot « Objectifs :
 * cohérence »).
 *
 * Chaque case de la grille porte sa valeur exacte (`data-valeur`). On ouvre
 * l'année en cours et ses douze mois, et pour chaque objectif de l'année la
 * somme des mois doit égaler l'année. Une répartition faite par 12, ou un
 * mois qui oublierait un férié, ferait diverger la somme.
 */
async function lesMoisRetombentSurLAnnee(admin: Personne) {
  titre("11 bis. Les mois affichés retombent sur l'année affichée");

  const lireCases = (html: string) => {
    const cases = new Map<string, number>();
    for (const [, cle, valeur] of html.matchAll(/data-objectif="([^"]+)" data-valeur="([^"]+)"/g)) {
      cases.set(cle, Number(valeur));
    }
    return cases;
  };
  const annee = new Date().getFullYear();
  const pageAnnee = await ouvrir(`/pilotage/objectifs?periodicite=ANNEE&debut=${annee}-01-01`, admin);
  const surLAnnee = lireCases(pageAnnee.html);
  const sommeDesMois = new Map<string, number>();
  const nonEntiers: string[] = [];
  for (let mois = 1; mois <= 12; mois += 1) {
    const page = await ouvrir(`/pilotage/objectifs?periodicite=MOIS&debut=${annee}-${String(mois).padStart(2, "0")}-01`, admin);
    for (const [cle, valeur] of lireCases(page.html)) {
      sommeDesMois.set(cle, (sommeDesMois.get(cle) ?? 0) + valeur);
      // Lot 16 : un objectif du mois est un nombre entier (hors qualité).
      if (!Number.isInteger(valeur) && !estIndicateurQualite(cle.split("|").at(-1) ?? "")) nonEntiers.push(`${cle} en ${mois} : ${valeur}`);
    }
  }
  verifier("chaque objectif du mois est un nombre entier (lot 16)", nonEntiers.length === 0, nonEntiers.slice(0, 5).join(" ; "));

  // Les stocks (ETP) ne se somment pas : un niveau vaut pour chaque mois. Les
  // objectifs qualité (Q4) non plus — une moyenne, un plafond — et ils ne se
  // lisent pas au mois.
  const flux = [...surLAnnee].filter(([cle]) => !cle.endsWith("|ETP") && !estIndicateurQualite(cle.split("|").at(-1) ?? ""));
  verifier(`l'année ${annee} affiche des objectifs à comparer`, flux.length > 0, "Aucun objectif sur l'année : le contrôle ne prouverait rien.");
  const ecarts = flux.filter(([cle, valeur]) => Math.abs((sommeDesMois.get(cle) ?? 0) - valeur) > 1e-6 * Math.max(1, valeur));
  verifier(
    `${flux.length} objectif(s) : la somme des douze mois égale l'année`,
    ecarts.length === 0,
    ecarts.map(([cle, valeur]) => `${cle} : année ${valeur}, mois ${sommeDesMois.get(cle)}`).join(" ; "),
  );
}

/**
 * 10. UN COMPTE D'UNE AUTRE SOCIÉTÉ NE S'OUVRE PAS (règle 32, lot 9d).
 *
 * On choisit dans la base un compte d'une société et une personne rattachée
 * à une AUTRE seulement, sans accès partagé : la fiche doit dire chez qui le
 * compte est ouvert et offrir de demander l'accès — sans un seul nom de
 * contact. Le contrôle ne dépend d'aucune valeur du jeu de démonstration.
 */
async function laSocieteBorneLesComptes() {
  titre("10. Un compte d'une autre société ne s'ouvre pas");

  // Tri explicite : sans lui, le compte retenu dépendait de l'ordre des
  // lignes en base, et le contrôle changeait d'avis après un `db:seed`.
  const comptes = await db.compte.findMany({
    where: ACTIF,
    orderBy: { id: "asc" },
    select: { id: true, entite: true, contacts: { where: ACTIF, select: { prenom: true, nom: true } } },
  });
  // On cherche le NOM COMPLET d'un contact, et jamais celui d'un collaborateur :
  // le nom de famille seul a fait crier le contrôle sur « Benali », que la
  // page affichait parce que la personne qui regarde s'appelle Sofia Benali
  // (03/12/2026). Un homonyme d'un collaborateur ne prouverait rien non plus :
  // la fiche refusée nomme qui suit le compte.
  const collaborateurs = new Set(
    (await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, select: { prenom: true, nom: true } })).map((u) => `${u.prenom} ${u.nom}`),
  );
  for (const compte of comptes) {
    const nomsDeContacts = compte.contacts
      .map((contact) => `${contact.prenom} ${contact.nom}`)
      .filter((nomComplet) => !collaborateurs.has(nomComplet));
    const etranger = await db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: {
        actif: true,
        habilitation: { isNot: null },
        societes: { some: {}, none: { OR: [{ societeCode: compte.entite }, { societe: { couvreLeGroupe: true } }] } },
        accesRecus: { none: { compteId: compte.id, statut: "ACCORDE" } },
      },
      select: { id: true, prenom: true, nom: true, email: true, habilitation: { select: { code: true } } },
    });
    if (!etranger || nomsDeContacts.length === 0) continue;

    const personne = { ...etranger, habilitation: etranger.habilitation?.code ?? "" };
    const page = await ouvrir(`/comptes/${compte.id}`, personne);
    verifier(
      `${personne.prenom} (autre société) : la fiche se refuse et propose de demander l'accès`,
      page.statut === 200 && page.html.includes("Demander l") && page.html.includes("autre société"),
      `Statut ${page.statut} — la fiche d'un compte d'une autre société ne dit pas où demander l'accès.`,
    );
    // Une balise devient un retour à la ligne : « Sarah<!-- --> Benali » se
    // lirait sur deux lignes. On compare blancs ramenés à un espace.
    const texteSuivi = page.texte.replace(/\s+/g, " ");
    const visibles = nomsDeContacts.filter((nomComplet) => texteSuivi.includes(nomComplet));
    verifier(
      `${personne.prenom} (autre société) : aucun contact du compte n'apparaît`,
      visibles.length === 0,
      `Un contact d'une autre société est visible sans accès : ${visibles.join(", ")}.`,
    );
    return;
  }
  verifier("un compte et une personne d'une autre société existent pour ce contrôle", false, "Jeu de démonstration incomplet : `npm run db:seed`.");
}

// -----------------------------------------------------------------------------
//  Programme
// -----------------------------------------------------------------------------

/**
 * 12. MA JOURNÉE ET LE TABLEAU DE BORD (lot 10b).
 *
 * TROIS INVARIANTS, vérifiés pour chacun des actifs qui a une journée :
 *
 *   · « Ma journée » ne montre QUE l'actionnable (décision de Louis du
 *     14/12/2026) : ni état de charge, ni « Prospection en pause », ni
 *     conseil d'appels, ni « Démarrer mes appels » ;
 *   · le tableau de bord ne montre AUCUNE personne hors de la cascade de qui
 *     regarde — ses ancêtres peuvent apparaître (« fixé par »), jamais ses
 *     collègues ni leurs équipes ; un BM sans équipe ne voit que lui ;
 *   · l'équipe d'une personne hors de sa cascade ne s'obtient pas en tapant
 *     son identifiant dans l'adresse.
 */
/**
 * Portée « groupe » (COSMIC FOUNDER, Founder) : « Mon équipe » liste tout le
 * monde (décision de Louis du 09/12/2026) — la règle 32 ouvre toute la
 * pyramide à cette portée, les sociétés bornent les chiffres.
 */
async function voitToutLeMonde(id: string): Promise<boolean> {
  const fiche = await db.utilisateur.findUnique({ where: { id }, select: { habilitation: { select: { portee: true } } } });
  return fiche?.habilitation?.portee === "GROUPE";
}

async function laJourneeEtLeTableauDeBord(utilisateurs: Personne[]) {
  titre("12. Ma journée et le tableau de bord");

  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null },
    select: { id: true, prenom: true, nom: true, responsableId: true },
  });
  const enfants = (id: string) => fiches.filter((f) => f.responsableId === id).map((f) => f.id);
  const cascade = (id: string): Set<string> => {
    const vus = new Set([id]);
    const pile = [id];
    while (pile.length > 0) {
      for (const enfant of enfants(pile.pop() as string)) {
        if (!vus.has(enfant)) {
          vus.add(enfant);
          pile.push(enfant);
        }
      }
    }
    return vus;
  };
  const ancetres = (id: string): Set<string> => {
    const vus = new Set<string>();
    let courant = fiches.find((f) => f.id === id)?.responsableId ?? null;
    while (courant && !vus.has(courant)) {
      vus.add(courant);
      courant = fiches.find((f) => f.id === courant)?.responsableId ?? null;
    }
    return vus;
  };

  const BANNIERES = ["Équilibré", "Agenda à remplir", "Focus besoins"];
  // Ce qui dit « c'est bien Ma journée », avec ou sans Ma journée essentielle
  // (lot S2, qui masque l'encadré « Ma charge business ») : le sous-titre.
  const MARQUE_MA_JOURNEE = "voici ce qui rapporte le plus aujourd";
  // Le lecteur : chacun des actifs qui a une habilitation et une journée.
  const lecteurs = utilisateurs.filter((u) => u.habilitation && fiches.some((f) => f.id === u.id));

  for (const lecteur of lecteurs) {
    // « Ma journée » s'ouvre par SON adresse pour tout le monde, quel que
    // soit l'accueil — depuis le lot 10h, celle de son onglet.
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", lecteur);
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : « Ma journée » s'ouvre sans redirection`,
      journee.statut === 200 && journee.texte.includes(MARQUE_MA_JOURNEE),
      `Statut ${journee.statut}.`,
    );
    if (journee.statut === 200 && journee.texte.includes(MARQUE_MA_JOURNEE)) {
      // Le conseil calculé a quitté l'écran (14/12/2026) : aucun état de
      // charge (une ligne à lui seul), aucun conseil ni bouton d'appels.
      const etats = BANNIERES.filter((b) => new RegExp(`\\n${b}\\n`).test(journee.texte));
      const conseils = ["Prospection en pause", "Démarrer mes appels", "Ta priorité aujourd"].filter((t) => journee.texte.includes(t));
      verifier(
        `${lecteur.prenom} (${lecteur.habilitation}) : ni état de charge ni conseil d'appels`,
        etats.length === 0 && conseils.length === 0,
        `Lus : ${[...etats, ...conseils].join(", ")}.`,
      );
    }

    const tableau = await ouvrir("/tableau-de-bord?onglet=activite", lecteur);
    if (tableau.statut !== 200) {
      verifier(`${lecteur.prenom} : le tableau de bord s'ouvre`, false, `Statut ${tableau.statut}.`);
      continue;
    }
    // La PORTÉE « GROUPE » (COSMIC FOUNDER, Founder) voit tout le monde dans
    // « Mon équipe » (décision de Louis du 09/12/2026) ; les autres, leur
    // cascade seulement.
    const visibles = (await voitToutLeMonde(lecteur.id)) ? new Set(fiches.map((f) => f.id)) : cascade(lecteur.id);
    const toleres = ancetres(lecteur.id);
    // Le CONTENU de la page seulement : le menu « Mon profil » d'un
    // administrateur liste tout le monde (outil de développement), et ce
    // n'est pas le tableau de bord qui parle.
    // Le bandeau d'un challenge PUBLIC nomme qui mène, à tous ses participants
    // (lot 10g) : c'est voulu, et ce n'est pas la cascade. On le retire avant
    // de chercher des noms — sans quoi un challenge de démonstration fait
    // échouer ce contrôle chez tout le monde, comme le 13/11/2026.
    const contenu = (tableau.html.split("<main")[1] ?? "")
      .split("</main>")[0]
      .replace(/<a [^>]*data-bandeau-challenge[^>]*>[\s\S]*?<\/a>/, "")
      .replace(/<[^>]+>/g, "\n");
    const intrus = fiches
      .filter((f) => !visibles.has(f.id) && !toleres.has(f.id))
      .map((f) => `${f.prenom} ${f.nom}`)
      .filter((nom) => contenu.includes(nom));
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : personne hors de sa cascade dans le tableau de bord`,
      intrus.length === 0,
      `Visibles à tort : ${intrus.join(", ")}.`,
    );

    // Une personne hors de la cascade, tapée dans l'adresse — seule ou avec
    // son équipe (`seul-<id>`, le lien de « Mon équipe »).
    const ailleurs = fiches.find((f) => !visibles.has(f.id));
    if (ailleurs) {
      const seul = await ouvrir(`/tableau-de-bord?onglet=activite&equipe=seul-${ailleurs.id}`, lecteur);
      verifier(
        `${lecteur.prenom} : ${ailleurs.prenom} seul·e ne s'ouvre pas par l'adresse`,
        seul.texte.includes("pas dans votre équipe") && !seul.texte.includes("Grille d'activité"),
        "Le tableau de bord d'une personne hors de la cascade s'est ouvert.",
      );
    }
    if (ailleurs) {
      const tape = await ouvrir(`/tableau-de-bord?onglet=activite&equipe=${ailleurs.id}`, lecteur);
      verifier(
        `${lecteur.prenom} : l'équipe de ${ailleurs.prenom} ne s'ouvre pas par l'adresse`,
        tape.texte.includes("pas dans votre équipe") && !tape.texte.includes("Grille d'activité"),
        "Le tableau de bord d'une autre équipe s'est ouvert.",
      );
    }
  }
}


/**
 * 13. LA BASE DE PROSPECTION ET LE MODE APPEL (lot 10c).
 *
 * DEUX INVARIANTS, pour chaque actif :
 *
 *   · « Appeler cette sélection · N contacts » ouvre une session de N
 *     contacts — pour la sélection par défaut et pour une sélection filtrée.
 *     C'est le premier test du lot, éprouvé ici sur l'application réelle :
 *     la base et le mode appel sont deux pages, et rien d'autre que le
 *     service ne les tient ensemble ;
 *   · en « Toute la base Vectio », aucun NOM d'un contact suivi hors de sa
 *     cascade (et hors d'un accès partagé) n'apparaît — un nombre, oui.
 *
 * LOT 18 (`MODE_APPEL_SEUL`) : la base a quitté le menu. Le premier
 * invariant devient trois :
 *
 *   · l'ancienne adresse de la base mène au Mode appel avec EXACTEMENT les
 *     mêmes critères, et le menu ne la propose plus ;
 *   · le nombre de la session est la somme des « restants » de ses comptes —
 *     un total et son détail comptent la même chose ;
 *   · « Exporter » ne s'y montre qu'avec EXPORTER_DONNEES (règle 52).
 */
async function laBaseEtLeModeAppel(utilisateurs: Personne[]) {
  titre("13. Base de prospection et mode appel");

  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      responsableId: true,
      habilitation: { select: { portee: true } },
      societes: { select: { societeCode: true } },
    },
  });
  // Un contact qui porte le nom d'un collaborateur ne prouve rien : la barre
  // haute affiche le nom de qui regarde (vu en l'écrivant).
  const nomsDeCollaborateurs = new Set(fiches.map((f) => `${f.prenom} ${f.nom}`));
  const cascade = (id: string): Set<string> => {
    const vus = new Set([id]);
    const pile = [id];
    while (pile.length > 0) {
      const courant = pile.pop() as string;
      for (const f of fiches) {
        if (f.responsableId === courant && !vus.has(f.id)) {
          vus.add(f.id);
          pile.push(f.id);
        }
      }
    }
    return vus;
  };
  const lecteurs = utilisateurs.filter((u) => u.habilitation && fiches.some((f) => f.id === u.id));
  const depuis = encodeURIComponent(new Date().toISOString());
  // React sépare le texte et la valeur insérée par un commentaire : le texte
  // lu porte donc des retours à la ligne au milieu de la phrase.
  const nombreBase = (texte: string) => Number(/Appeler cette sélection ·\s*(\d[\d  ]*)\s*contact/.exec(texte)?.[1]?.replace(/[^\d]/g, "") ?? 0);
  const nombreSession = (texte: string) => {
    const enCours = /Contact\s*\d+\s*sur\s*(\d+)/.exec(texte);
    if (enCours) return Number(enCours[1]);
    return /Personne à appeler dans cette sélection/.test(texte) ? 0 : -1;
  };

  const MODE_APPEL_SEUL = MODE_APPEL_SEUL_TOUJOURS;
  // Les lignes de LA LISTE de la session (09/12/2026 : la colonne des comptes
  // a laissé place à une ligne par personne, appelés du jour compris).
  const sommeDesRestants = (html: string) => (html.match(/data-ligne-appel="/g) ?? []).length;

  for (const lecteur of lecteurs) {
    if (MODE_APPEL_SEUL) {
      const permissions = new Set(
        (
          await db.utilisateur.findUniqueOrThrow({
            where: { id: lecteur.id },
            select: { habilitation: { select: { permissions: { select: { permission: true } } } } },
          })
        ).habilitation?.permissions.map((p) => p.permission) ?? [],
      );
      for (const criteres of ["", "statut=TOUS&comptes=PROSPECTS"]) {
        const ancienne = await fetch(`${BASE}/prospection${criteres ? `?${criteres}` : ""}`, {
          headers: enTetesDe(lecteur, "mistral"),
          redirect: "manual",
        });
        const cible = new URL(ancienne.headers.get("location") ?? "", BASE);
        verifier(
          `${lecteur.prenom} : l'ancienne base${criteres ? " filtrée" : ""} mène au Mode appel sur les mêmes critères`,
          cible.pathname === "/prospection/appel" && cible.searchParams.toString() === new URLSearchParams(criteres).toString(),
          `Statut ${ancienne.status}, vers « ${cible.pathname}${cible.search} ».`,
        );
        const session = await ouvrir(`/prospection/appel?${criteres ? `${criteres}&` : ""}depuis=${depuis}`, lecteur);
        if (session.statut !== 200) {
          verifier(`${lecteur.prenom} : le Mode appel s'ouvre`, false, `Statut ${session.statut}.`);
          continue;
        }
        const n = nombreSession(session.texte);
        verifier(
          `${lecteur.prenom} (${lecteur.habilitation}) : la session${criteres ? " filtrée" : ""} (${n}) a une ligne par personne dans sa liste`,
          n >= 0 && sommeDesRestants(session.html) === n,
          `Session : ${n} ; lignes : ${sommeDesRestants(session.html)}.`,
        );
        verifier(
          `${lecteur.prenom} : le menu ne propose plus la base de prospection`,
          !session.html.includes('href="/prospection"'),
          "Un lien vers /prospection est encore là.",
        );
        const exporte = /href="\/exports\/prospection/.test(session.html);
        const attendu = permissions.has("EXPORTER_DONNEES");
        verifier(
          `${lecteur.prenom} (${lecteur.habilitation}) : « Exporter » ${attendu ? "est" : "n'est pas"} dans le Mode appel`,
          exporte === attendu,
          exporte ? "Le bouton est là sans EXPORTER_DONNEES." : "Le bouton manque.",
        );
      }
    }
    for (const criteres of MODE_APPEL_SEUL ? [] : ["", "statut=TOUS&comptes=PROSPECTS"]) {
      const base = await ouvrir(`/prospection${criteres ? `?${criteres}` : ""}`, lecteur);
      if (base.statut !== 200) {
        verifier(`${lecteur.prenom} : la base de prospection s'ouvre`, false, `Statut ${base.statut}.`);
        continue;
      }
      const session = await ouvrir(`/prospection/appel?${criteres ? `${criteres}&` : ""}depuis=${depuis}`, lecteur);
      const n = nombreBase(base.texte);
      verifier(
        `${lecteur.prenom} (${lecteur.habilitation}) : la sélection${criteres ? " filtrée" : ""} (${n}) est celle du mode appel`,
        nombreSession(session.texte) === n,
        `Base : ${n} ; mode appel : ${nombreSession(session.texte)}.`,
      );
    }

    // Les noms qu'on ne doit pas lire, d'après les DONNÉES et non le code :
    //   · une portée « soi » ou « équipe » ne voit que sa cascade ; une portée
    //     « groupe » toute la pyramide (règle 32) ;
    //   · hors du Groupe, une société qui n'est pas la sienne reste fermée ;
    //   · un compte qui lui est partagé ouvre ses contacts.
    const fiche = fiches.find((f) => f.id === lecteur.id);
    const portee = fiche?.habilitation?.portee ?? "SOI";
    const societes = fiche?.societes.map((s) => s.societeCode) ?? [];
    const visibles = cascade(lecteur.id);
    const partages = (await db.accesCompte.findMany({ orderBy: ORDRE_FIXE, where: { utilisateurId: lecteur.id, statut: "ACCORDE" }, select: { compteId: true } })).map((a) => a.compteId);
    const horsPyramide = portee === "GROUPE" ? [] : [{ proprietaireId: { notIn: [...visibles] } }];
    const horsSociete = societes.includes("groupe") ? [] : [{ entite: { notIn: societes } }];
    const caches = horsPyramide.length + horsSociete.length === 0 ? [] : await db.contact.findMany({
      orderBy: ORDRE_FIXE,
      where: {
        archiveLe: null,
        NOT: [{ proprietaireId: null }, { proprietaireId: lecteur.id }],
        OR: [...horsPyramide, ...horsSociete],
        ...(partages.length > 0 ? { AND: [{ OR: [{ compteId: null }, { compteId: { notIn: partages } }] }] } : {}),
      },
      select: { prenom: true, nom: true },
    });
    const toutLaBase = await ouvrir(
      MODE_APPEL_SEUL ? `/prospection/appel?portee=BASE&statut=TOUS&depuis=${depuis}` : "/prospection?portee=BASE&statut=TOUS",
      lecteur,
    );
    const contenu = (toutLaBase.html.split("<main")[1] ?? "").split("</main>")[0].replace(/<[^>]+>/g, "\n");
    // Le Founder voit tout : son périmètre est total, il n'y a rien à cacher.
    const total = toutLaBase.texte.includes("Mon périmètre") === false;
    const lus = total
      ? []
      : caches.map((c) => `${c.prenom} ${c.nom}`).filter((nom) => !nomsDeCollaborateurs.has(nom) && contenu.includes(nom));
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : « Toute la base » ne nomme personne hors de sa cascade`,
      lus.length === 0,
      `Lus à tort : ${lus.join(", ")}.`,
    );
  }
}

/**
 * 14. RT & BESOINS EN COLONNES (lot 10d).
 *
 * TROIS INVARIANTS, pour chaque actif :
 *
 *   · les six colonnes sont là, et le NOMBRE en tête de chacune est celui
 *     de ses cartes — un total et son détail comptent la même chose ;
 *   · « Seulement les besoins à réveiller » ne montre QUE des cartes qui
 *     portent une alerte ;
 *   · pour qui n'a pas la portée groupe, en « toutes mes sociétés », aucune
 *     référence d'un besoin porté hors de sa cascade (et hors d'un compte
 *     partagé) n'apparaît.
 */
async function lesBesoinsEnColonnes(utilisateurs: Personne[]) {
  titre("14. RT & besoins en colonnes");

  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null },
    select: { id: true, responsableId: true, habilitation: { select: { portee: true } } },
  });
  const cascade = (id: string): Set<string> => {
    const vus = new Set([id]);
    const pile = [id];
    while (pile.length > 0) {
      const courant = pile.pop() as string;
      for (const f of fiches) {
        if (f.responsableId === courant && !vus.has(f.id)) {
          vus.add(f.id);
          pile.push(f.id);
        }
      }
    }
    return vus;
  };
  const COLONNES = ["Besoin ouvert", "CV envoyé au client", "RT", "R+", "Démarré (D+)", "Perdu / abandonné"];

  /** Chaque colonne du HTML : son nombre annoncé et ses cartes. */
  const colonnesDe = (html: string) =>
    COLONNES.map((libelle) => {
      const debut = html.indexOf(`<section aria-label="${libelle}"`);
      const fin = html.indexOf("</section>", debut);
      const morceau = debut < 0 ? "" : html.slice(debut, fin);
      const annonce = Number(/font-bold text-texte-doux">(\d+)</.exec(morceau)?.[1] ?? NaN);
      const cartes = morceau.split("<article").slice(1);
      return { libelle, trouvee: debut >= 0, annonce, cartes };
    });

  const lecteurs = utilisateurs.filter((u) => u.habilitation && fiches.some((f) => f.id === u.id));
  for (const lecteur of lecteurs) {
    const page = await ouvrir("/besoins?portee=groupe&anciens=1", lecteur);
    if (page.statut !== 200) {
      verifier(`${lecteur.prenom} : « RT & besoins » s'ouvre`, false, `Statut ${page.statut}.`);
      continue;
    }
    const colonnes = colonnesDe(page.html);
    // Un périmètre sans aucun besoin (un recruteur, une alternante) montre
    // l'état vide à la place des colonnes : c'est juste, s'il ne cache rien.
    const vide = page.texte.includes("Aucun besoin dans le pipeline") && !page.html.includes("<article");
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : les six colonnes, chacune avec autant de cartes qu'annoncé`,
      vide || colonnes.every((c) => c.trouvee && c.annonce === c.cartes.length),
      colonnes.map((c) => `${c.libelle} : ${c.annonce} annoncé(s), ${c.cartes.length} carte(s)`).join(" · "),
    );

    const reveil = colonnesDe((await ouvrir("/besoins?portee=groupe&reveiller=1", lecteur)).html);
    const muettes = reveil.flatMap((c) => c.cartes).filter(
      (carte) => !carte.includes("Sans action depuis") && !carte.includes("Pas de prochaine action"),
    );
    verifier(
      `${lecteur.prenom} : « à réveiller » ne montre que des cartes en alerte`,
      muettes.length === 0,
      `${muettes.length} carte(s) sans alerte.`,
    );

    const portee = fiches.find((f) => f.id === lecteur.id)?.habilitation?.portee;
    if (portee === "GROUPE") continue;
    const miens = cascade(lecteur.id);
    const partages = (
      await db.accesCompte.findMany({ orderBy: ORDRE_FIXE, where: { utilisateurId: lecteur.id, statut: "ACCORDE" }, select: { compteId: true } })
    ).map((a) => a.compteId);
    const horsCascade = await db.besoin.findMany({
      orderBy: ORDRE_FIXE,
      where: {
        archiveLe: null,
        OR: [{ proprietaireId: null }, { proprietaireId: { notIn: [...miens] } }],
        compteId: { notIn: partages },
      },
      select: { numero: true },
    });
    const intrus = horsCascade
      .map((b) => `B-${String(b.numero).padStart(4, "0")}`)
      .filter((reference) => page.texte.includes(`\n${reference}\n`));
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : aucun besoin porté hors de sa cascade`,
      intrus.length === 0,
      `Visibles à tort : ${intrus.join(", ")}.`,
    );
  }
}

/**
 * 15. LE SOURCING ÉCLAIR (lot 10e).
 *
 * Il s'ouvre pour chacun, SANS entrée de menu (règle 34) : on y arrive par le
 * recrutement, la liste des candidats et le pipeline. Ses chiffres de la
 * semaine commencent un LUNDI, comme la grille d'activité. Et la fiche d'un
 * candidat sourcé montre son information RGPD.
 */
async function leSourcingEclair(utilisateurs: Personne[]) {
  titre("15. Sourcing éclair");

  const lecteurs = utilisateurs.filter((u) => u.habilitation);
  const tombes: string[] = [];
  for (const lecteur of lecteurs) {
    const page = await ouvrir("/candidats/sourcing", lecteur);
    if (page.statut !== 200 || !page.texte.includes("Sourcing éclair")) tombes.push(`${lecteur.prenom} → ${page.statut}`);

    // Le menu latéral ne porte pas d'entrée « Sourcing » : il commence à
    // `id="navigation-principale"` et finit à la fermeture de son `<aside>`.
    const debut = page.html.indexOf('id="navigation-principale"');
    const menu = debut < 0 ? "" : page.html.slice(debut, page.html.indexOf("</aside>", debut));
    if (menu.includes('href="/candidats/sourcing"')) tombes.push(`${lecteur.prenom} : entrée de menu`);

    const semaine = /data-debut-semaine="(\d{4})-(\d{2})-(\d{2})"/.exec(page.html);
    if (page.statut === 200) {
      const lundi = semaine ? new Date(Number(semaine[1]), Number(semaine[2]) - 1, Number(semaine[3])) : null;
      if (!lundi || lundi.getDay() !== 1) tombes.push(`${lecteur.prenom} : semaine ${semaine?.[0] ?? "introuvable"}`);
    }
  }
  verifier(
    `${lecteurs.length} personnes ouvrent le sourcing, sans entrée de menu, sur une semaine du lundi`,
    tombes.length === 0,
    tombes.join(" · "),
  );

  const admin = lecteurs.find((u) => u.habilitation === "COSMIC_FOUNDER") ?? lecteurs[0];
  const portes: string[] = [];
  for (const chemin of ["/candidats", "/candidats?affichage=colonnes"]) {
    const page = await ouvrir(chemin, admin);
    if (!page.html.includes('href="/candidats/sourcing"')) portes.push(chemin);
  }
  verifier("le sourcing s'ouvre depuis le recrutement, la liste et le pipeline", portes.length === 0, `Sans lien : ${portes.join(", ")}.`);

  const source = await db.candidat.findFirst({
    orderBy: ORDRE_FIXE,
    where: { archiveLe: null, anonymiseLe: null, informationRgpdAvantLe: { not: null } },
    select: { id: true },
  });
  if (source) {
    const fiche = await ouvrir(`/candidats/${source.id}`, admin);
    verifier("la fiche d'un candidat sourcé montre son information RGPD", fiche.texte.includes("Information RGPD du candidat"));
  } else {
    console.log("  (aucun candidat sourcé en base : contrôle de la fiche sauté)");
  }
}

/**
 * LOT 10f — Le point hebdo. Quatre invariants, jamais une valeur :
 *   · chaque lien « Point hebdo » de la grille mène à quelqu'un de MA ligne,
 *     et la page s'ouvre sur lui ;
 *   · le point d'un PAIR, demandé en tapant son adresse, est refusé ;
 *   · les chiffres d'un point non figé ÉGALENT les cases de la grille, pour la
 *     même personne et la même semaine (le même calcul, `lireCasesDesSemaines`) ;
 *   · un point envoyé remonte dans « Ma journée » de son validateur attendu ;
 *   · et le point n'a pas d'entrée de menu (règle 34).
 */
async function lePointHebdo(utilisateurs: Personne[]) {
  titre("16. Point hebdo");

  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { anonymiseLe: null },
    select: { id: true, prenom: true, nom: true, responsableId: true, actif: true },
  });
  const parId = new Map(fiches.map((f) => [f.id, f]));
  const ascendants = (id: string): string[] => {
    const ligne: string[] = [];
    let courant = parId.get(id)?.responsableId ?? null;
    while (courant && !ligne.includes(courant)) {
      ligne.push(courant);
      courant = parId.get(courant)?.responsableId ?? null;
    }
    return ligne;
  };
  const nomDe = (id: string) => `${parId.get(id)?.prenom ?? ""} ${parId.get(id)?.nom ?? ""}`.trim();
  const lecteurs = utilisateurs.filter((u) => u.habilitation && parId.get(u.id)?.actif);

  // 1. Les liens de la grille, et la page au bout.
  const horsLigne: string[] = [];
  const liens: { lecteur: Personne; personneId: string; semaine: string }[] = [];
  for (const lecteur of lecteurs) {
    const tableau = await ouvrir("/tableau-de-bord?onglet=activite", lecteur);
    for (const m of tableau.html.matchAll(/href="\/pilotage\/point-hebdo\?personne=([^&"]+)&amp;semaine=(\d{4}-\d{2}-\d{2})"/g)) {
      const personneId = decodeURIComponent(m[1]);
      if (personneId !== lecteur.id && !ascendants(personneId).includes(lecteur.id)) {
        horsLigne.push(`${lecteur.prenom} → ${nomDe(personneId)}`);
      }
      liens.push({ lecteur, personneId, semaine: m[2] });
    }
  }
  verifier(
    `${liens.length} liens « Point hebdo » de la grille, tous vers la ligne de qui regarde`,
    liens.length > 0 && horsLigne.length === 0,
    liens.length === 0 ? "Aucun lien vers un point hebdo dans la grille." : horsLigne.join(" · "),
  );

  const tombes: string[] = [];
  const ecarts: string[] = [];
  const comparees = new Set<string>();
  for (const { lecteur, personneId, semaine } of liens) {
    const cle = `${lecteur.id}|${personneId}`;
    if (comparees.has(cle)) continue;
    comparees.add(cle);
    const point = await ouvrir(`/pilotage/point-hebdo?personne=${personneId}&semaine=${semaine}`, lecteur);
    if (point.statut !== 200 || !point.texte.includes(`Point hebdo · ${nomDe(personneId)}`)) {
      tombes.push(`${lecteur.prenom} → ${nomDe(personneId)} (${point.statut})`);
      continue;
    }
    // 3. Les chiffres d'un point non figé contre les cases de la grille.
    if (point.texte.includes("Chiffres arrêtés le")) continue;
    const tableau = await ouvrir("/tableau-de-bord?onglet=activite", lecteur);
    const numeroSemaine = /Semaine (\d+)/.exec(point.texte)?.[1];
    for (const libelle of ["Cold calls", "P+ (RDV pris)", "RDV planifiés", "RDV effectués", "Besoins", "RT", "R+", "D+"]) {
      const debut = point.texte.indexOf(`\n${libelle}\n`, point.texte.indexOf("en chiffres"));
      const valeurPoint = debut < 0 ? null : /\d+/.exec(point.texte.slice(debut + libelle.length + 2))?.[0];
      const etiquette = `${nomDe(personneId)}, ${libelle}, S${String(numeroSemaine).padStart(2, "0")} : `;
      const i = tableau.html.indexOf(`aria-label="${etiquette.replace(/&/g, "&amp;")}`);
      const valeurGrille = i < 0 ? null : /\d+/.exec(tableau.html.slice(i + etiquette.length + 12))?.[0];
      if (valeurGrille === null || valeurGrille === undefined) continue;
      if (valeurPoint !== valeurGrille) ecarts.push(`${nomDe(personneId)} · ${libelle} : point ${valeurPoint}, grille ${valeurGrille}`);
    }
  }
  verifier("chaque lien ouvre le point de la bonne personne", tombes.length === 0, tombes.join(" · "));
  verifier("les chiffres d'un point non figé égalent les cases de la grille", ecarts.length === 0, ecarts.join(" · "));

  // 2. Le point d'un pair, tapé à la main.
  const pairs = fiches.filter((f) => f.actif && f.responsableId).flatMap((a) =>
    fiches.filter((b) => b.actif && b.id !== a.id && b.responsableId === a.responsableId).map((b) => [a, b] as const),
  );
  const paire = pairs.find(([a]) => lecteurs.some((l) => l.id === a.id));
  if (paire) {
    const [lecteurFiche, autre] = paire;
    const lecteur = lecteurs.find((l) => l.id === lecteurFiche.id) as Personne;
    const page = await ouvrir(`/pilotage/point-hebdo?personne=${autre.id}`, lecteur);
    verifier(
      `le point d'un pair est refusé (${lecteur.prenom} → ${autre.prenom})`,
      page.texte.includes("Point hebdo indisponible") && !page.texte.includes(`Point hebdo · ${autre.prenom}`),
    );
  } else {
    console.log("  (aucune paire de collègues en base : contrôle des pairs sauté)");
  }

  // 4. Un point envoyé remonte chez son validateur attendu.
  const envoye = await db.pointHebdo.findFirst({ orderBy: ORDRE_FIXE, where: { statut: "REMPLI" }, select: { utilisateurId: true } });
  const validateurId = envoye ? ascendants(envoye.utilisateurId).find((id) => parId.get(id)?.actif) : undefined;
  const validateur = validateurId ? lecteurs.find((l) => l.id === validateurId) : undefined;
  if (envoye && validateur) {
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", validateur);
    verifier(
      `un point envoyé remonte dans Ma journée de ${validateur.prenom}`,
      // React sépare le texte et le nom par un commentaire : tolérer les blancs.
      new RegExp(`À valider ·\\s*${nomDe(envoye.utilisateurId)}`).test(journee.texte),
    );
  } else {
    console.log("  (aucun point envoyé en attente : contrôle de Ma journée sauté)");
  }

  // 5. Pas d'entrée de menu.
  const avecEntree: string[] = [];
  for (const lecteur of lecteurs) {
    const page = await ouvrir("/tableau-de-bord?onglet=journee", lecteur);
    const debut = page.html.indexOf('id="navigation-principale"');
    const menu = debut < 0 ? "" : page.html.slice(debut, page.html.indexOf("</aside>", debut));
    if (menu.includes('href="/pilotage/point-hebdo')) avecEntree.push(lecteur.prenom);
  }
  verifier("aucune entrée de menu « Point hebdo » (règle 34)", avecEntree.length === 0, avecEntree.join(", "));
}

/**
 * 17. NAVIGATION (lot 10h) : LES ANCIENNES ADRESSES REDIRIGENT, ET CHACUN
 * VOIT EXACTEMENT LES ENTRÉES PRÉVUES.
 *
 * Les redirections sont lues dans le plan du site, celui que `next.config.ts`
 * déclare : le contrôle vérifie que le serveur les applique VRAIMENT, et que
 * les paramètres d'origine suivent (`?portee=groupe`). Puis, pour une
 * personne de chaque habilitation, il lit le menu RÉELLEMENT envoyé et le
 * compare à ce que le plan du site prévoit pour ses permissions — challenge
 * public compris.
 */
async function laNavigation(utilisateurs: Personne[]) {
  titre("17. Navigation : anciennes adresses et menu de chacun");

  const admin = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER") ?? utilisateurs[0];
  for (const { source, destination } of REDIRECTIONS) {
    const reponse = await fetch(`${BASE}${source}?portee=groupe`, {
      headers: enTetesDe(admin, "mistral"),
      redirect: "manual",
    });
    const vers = reponse.headers.get("location") ?? "";
    const attendus = new URLSearchParams(destination.split("?")[1] ?? "");
    const lus = new URL(vers, BASE);
    verifier(
      `${source} → ${destination}`,
      reponse.status === 307 &&
        lus.pathname === destination.split("?")[0] &&
        [...attendus.entries()].every(([cle, valeur]) => lus.searchParams.get(cle) === valeur) &&
        lus.searchParams.get("portee") === "groupe",
      `Statut ${reponse.status}, vers « ${vers} ».`,
    );
  }

  const parCode = new Map<string, Personne>();
  for (const personne of utilisateurs) {
    if (personne.habilitation && !parCode.has(personne.habilitation)) parCode.set(personne.habilitation, personne);
  }
  /**
   * Lot « Variable » : la question de `aUnVariableAVoir` (un poste, ou
   * quelqu'un dessous qui en a un), posée ici avec la connexion du script —
   * importer le service chargerait la base avant que `.env` soit lu.
   */
  const aUnVariableAVoir = async (id: string): Promise<boolean> => {
    const personnes = new Set([id]);
    let niveau = [id];
    while (niveau.length > 0) {
      const enfants = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, where: { responsableId: { in: niveau } }, select: { id: true } });
      niveau = enfants.map((enfant) => enfant.id).filter((enfant) => !personnes.has(enfant));
      niveau.forEach((enfant) => personnes.add(enfant));
    }
    return (await db.posteUtilisateur.count({ where: { utilisateurId: { in: [...personnes] }, posteId: { not: null } } })) > 0;
  };
  for (const [code, personne] of parCode) {
    const fiche = await db.utilisateur.findUnique({
      where: { id: personne.id },
      select: { actif: true, habilitation: { select: { permissions: { select: { permission: true } } } } },
    });
    if (!fiche?.actif) continue;
    const permissions = new Set(
      (fiche.habilitation?.permissions ?? []).map((ligne) => ligne.permission).filter(estPermission),
    );
    const participe =
      (await db.challenge.count({
        where: {
          archiveLe: null,
          visibilite: "PUBLIC",
          OR: [
            { participants: { some: { utilisateurId: personne.id } } },
            { membres: { some: { utilisateurId: personne.id } } },
          ],
        },
      })) > 0;
    const situation = {
      permissions,
      participeAUnChallengePublic: participe,
      // Lot « Variable » : la même question que l'écran se pose.
      aUnVariable: await aUnVariableAVoir(personne.id),
      // Q4 : les fonctions allumées, comme le serveur les lit (règle 40).
      fonctionsActives: fonctionsActives(),
    };
    const attendu = [
      ...MENU.flatMap((section) => section.entrees as readonly EntreeMenu[])
        .filter((entree) => satisfait(entree.condition, situation))
        .map((entree) => entree.libelle),
      ...(administrationVisible(situation) ? [ENTREE_ADMINISTRATION.libelle] : []),
    ];

    const page = await ouvrir("/tableau-de-bord?onglet=journee", personne);
    const aside = (page.html.split('id="navigation-principale"')[1] ?? "").split("</aside>")[0];
    // Un lien, ou un bouton d'outil (la moulinette, qui n'a pas de page).
    const lus = [...aside.matchAll(/<(a [^>]*href="[^"]*"|button [^>]*data-outil="[^"]*")[^>]*>([\s\S]*?)<\/(?:a|button)>/g)]
      .map((m) => m[2].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").trim())
      .filter(Boolean);
    verifier(
      `${personne.prenom} (${code}) : le menu porte exactement ${attendu.length} entrées prévues`,
      JSON.stringify(lus) === JSON.stringify(attendu),
      `Lu : ${lus.join(" · ")}  —  attendu : ${attendu.join(" · ")}`,
    );

    // Un onglet interdit n'apparaît pas, et le demander ramène ailleurs.
    const onglets = ONGLETS_TABLEAU_DE_BORD.filter((onglet) => !satisfait(onglet.condition, situation));
    for (const onglet of onglets) {
      const tape = await ouvrir(`/tableau-de-bord?onglet=${onglet.valeur}`, personne);
      verifier(`${personne.prenom} (${code}) : l'onglet « ${onglet.libelle} » ne s'obtient pas par l'adresse`, tape.statut === 307);
    }
  }

  // Sans onglet, le tableau de bord rouvre le DERNIER consulté.
  const dernier = "activite";
  await ouvrir(`/tableau-de-bord?onglet=${dernier}`, admin);
  const reponse = await fetch(`${BASE}/tableau-de-bord`, {
    headers: enTetesDe(admin, "mistral"),
    redirect: "manual",
  });
  verifier(
    "/tableau-de-bord sans onglet rouvre le dernier consulté",
    (reponse.headers.get("location") ?? "").includes(`onglet=${dernier}`),
    `Vers « ${reponse.headers.get("location")} ».`,
  );
}

/**
 * 18. LE VARIABLE (lot « Variable »). Chacun voit le sien et celui de sa
 * descendance — jamais un pair, ni par l'adresse. La page des règles dit le
 * barème ; l'administration et la validation restent fermées à un BM. Et
 * l'invariant de tout le harnais : un montant « en attente » non nul a
 * toujours une ligne en attente dans son détail.
 */
async function leVariable(utilisateurs: Personne[]) {
  titre("18. Variable");

  const fiches = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, where: { actif: true }, select: { id: true, responsableId: true } });
  const responsableDe = new Map(fiches.map((fiche) => [fiche.id, fiche.responsableId]));
  const bms = await db.posteUtilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { poste: { code: "BUSINESS_MANAGER" } },
    select: { utilisateurId: true },
  });
  const personnes = bms
    .map((ligne) => utilisateurs.find((u) => u.id === ligne.utilisateurId))
    .filter((u): u is Personne => u !== undefined && responsableDe.has(u.id));
  // Deux BM qui ne sont ni l'un sous l'autre : deux pairs, ou deux branches.
  const [bm, pair] = personnes.filter((u, _i, tous) => tous.length > 1);
  if (!bm || !pair) {
    verifier("le jeu de démonstration porte deux Business Managers", false, "Lancez `npm run db:seed`.");
    return;
  }

  const sien = await ouvrir("/tableau-de-bord?onglet=variable", bm);
  verifier(
    `${bm.prenom} ouvre « Mon variable »`,
    sien.statut === 200 && sien.texte.includes("Mon variable") && sien.texte.includes("Ton prochain démarrage"),
    `Statut ${sien.statut}.`,
  );

  const chezLePair = await ouvrir(`/tableau-de-bord?onglet=variable&personne=${pair.id}`, bm);
  verifier(
    `${bm.prenom} ne lit pas le variable de ${pair.prenom} en tapant l'adresse`,
    chezLePair.statut === 404 && !chezLePair.texte.includes(`Le variable de ${pair.prenom}`),
    `Statut ${chezLePair.statut}.`,
  );

  const responsable = utilisateurs.find((u) => u.id === responsableDe.get(pair.id));
  if (responsable) {
    const parLeHaut = await ouvrir(`/tableau-de-bord?onglet=variable&personne=${pair.id}`, responsable);
    verifier(
      `${responsable.prenom}, son n+1, lit le variable de ${pair.prenom}`,
      parLeHaut.statut === 200 && parLeHaut.texte.includes(`Le variable de ${pair.prenom}`),
      `Statut ${parLeHaut.statut}.`,
    );
  }

  // L'invariant : un « en attente » non nul a sa ligne dans le détail.
  const enAttente = euros(fragment(sien.texte, "En attente", "Ton prochain"))[0] ?? 0;
  const detail = fragment(sien.texte, "Le détail, ligne par ligne");
  verifier(
    "un montant en attente non nul a toujours une ligne en attente dans le détail",
    enAttente === 0 || detail.includes("En attente"),
    `En attente : ${enAttente} €, détail : ${detail.slice(0, 120)}`,
  );

  const regles = await ouvrir("/tableau-de-bord/variable/regles", bm);
  verifier(
    "la page des règles dit le barème du poste",
    regles.statut === 200 && regles.texte.includes("Business Manager") && regles.texte.includes("par D+"),
    `Statut ${regles.statut}.`,
  );

  for (const chemin of ["/administration/variables", "/administration/variables/validation"]) {
    const ferme = await ouvrir(chemin, bm);
    verifier(`${chemin} reste fermé à un Business Manager`, ferme.statut === 404, `Statut ${ferme.statut}.`);
  }
  const fichier = await ouvrir("/administration/variables/validation/export?mois=2026-01", bm);
  verifier("le fichier de paie reste fermé à un Business Manager", fichier.statut === 403, `Statut ${fichier.statut}.`);
}

/**
 * 19. UN DOCUMENT SE LIT COMME SA FICHE (audit du 16/11/2026, défaut B1).
 *
 * `/documents/<id>` servait le fichier à toute personne connectée, alors que
 * la fiche du même candidat répondait 404. Le contrôle pose une pièce de
 * CHAQUE type sur un consultant que le BM sans équipe ne voit pas — une pièce de la
 * personne et une pièce de sa mission —, puis vérifie, par la vraie route :
 * fiche en 404 ⇒ chaque pièce en 404, et le porteur, lui, les télécharge.
 *
 * Les pièces sont posées une fois (repérées par leur nom) : relancer le
 * contrôle n'en ajoute pas.
 */
/**
 * Le Business Manager au périmètre le plus étroit : sans personne sous lui,
 * il ne voit que ses propres affaires. Il tient le rôle du BM sans équipe
 * d'avant les trois habilitations (07/12/2026) — quelqu'un qui ne peut pas
 * ouvrir les fiches des autres.
 */
async function unBusinessManagerSansEquipe(utilisateurs: Personne[]): Promise<Personne | undefined> {
  // Parmi eux, celui qui porte le MOINS de fiches : un BM qui a sourcé tous
  // les candidats de la démonstration les verrait tous, et rien ne lui
  // serait « hors périmètre ».
  let retenu: { personne: Personne; fiches: number } | undefined;
  for (const personne of utilisateurs.filter((u) => u.habilitation === "MANAGER")) {
    if ((await db.utilisateur.count({ where: { responsableId: personne.id, actif: true } })) > 0) continue;
    const fiches =
      // Fiches ACTIVES seulement : les contrôles fabriquent des comptes au nom
      // du BM puis les archivent ; les compter changeait de BM d'un passage
      // à l'autre, et les contrôles suivants n'avaient plus de « hors périmètre ».
      (await db.candidat.count({ where: { proprietaireId: personne.id, ...ACTIF } })) +
      (await db.mission.count({ where: { proprietaireId: personne.id, ...ACTIF } })) +
      (await db.compte.count({ where: { proprietaireId: personne.id, ...ACTIF } }));
    if (!retenu || fiches < retenu.fiches) retenu = { personne, fiches };
  }
  return retenu?.personne;
}

async function unDocumentSeLitCommeSaFiche(utilisateurs: Personne[]) {
  titre("19. Un document se lit comme sa fiche");

  const alternant = await unBusinessManagerSansEquipe(utilisateurs);
  if (!alternant) {
    verifier("un Business Manager sans équipe existe dans le jeu de démonstration", false);
    return;
  }

  // Un consultant en mission dont le BM sans équipe ne peut pas ouvrir la fiche.
  const missions = await db.mission.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] }, proprietaireId: { not: null } },
    select: { id: true, candidatId: true, proprietaireId: true },
  });
  let choisie: (typeof missions)[number] | undefined;
  for (const mission of missions) {
    if ((await ouvrir(`/candidats/${mission.candidatId}`, alternant)).statut === 404) {
      choisie = mission;
      break;
    }
  }
  const porteur = utilisateurs.find((u) => u.id === choisie?.proprietaireId);
  if (!choisie || !porteur) {
    verifier("le jeu de démonstration a un consultant hors du périmètre du BM sans équipe", false);
    return;
  }

  const racine = path.resolve(process.env.DOSSIER_DOCUMENTS ?? path.join(process.cwd(), ".documents"));
  const pieces: { type: string; id: string; deMission: boolean }[] = [];
  // Les pièces RH (Q3b) suivent le dossier RH, pas la fiche : contrôle 23.
  for (const { valeur: type } of TYPES_DOCUMENT_DEPOSABLES) {
    for (const deMission of [false, true]) {
      const nomFichier = `controle-ecrans-${deMission ? "mission" : "personne"}-${type.toLowerCase()}.pdf`;
      const existante = await db.document.findFirst({
        orderBy: ORDRE_FIXE,
        where: { candidatId: choisie.candidatId, nomFichier },
        select: { id: true, cleStockage: true },
      });
      const document =
        existante ??
        (await db.document.create({
          data: {
            candidatId: choisie.candidatId,
            missionId: deMission ? choisie.id : null,
            type,
            nomFichier,
            typeMime: "application/pdf",
            tailleOctets: 9,
            cleStockage: `${choisie.candidatId}/controle${type.toLowerCase().replace(/[^a-z0-9]/g, "")}${deMission ? "m" : "p"}.pdf`,
          },
          select: { id: true, cleStockage: true },
        }));
      const chemin = path.join(racine, document.cleStockage);
      mkdirSync(path.dirname(chemin), { recursive: true });
      writeFileSync(chemin, "%PDF-1.7\n");
      pieces.push({ type, id: document.id, deMission });
    }
  }

  const inventee = await ouvrir("/documents/inexistant", alternant);
  verifier("une adresse de document inventée répond 404", inventee.statut === 404, `Statut ${inventee.statut}.`);

  for (const piece of pieces) {
    const libelle = `${piece.type} (${piece.deMission ? "pièce de mission" : "pièce de la personne"})`;
    const refus = await ouvrir(`/documents/${piece.id}`, alternant);
    verifier(
      `${libelle} : 404 pour le BM sans équipe, comme la fiche — et le même texte qu'une adresse inventée`,
      refus.statut === 404 && refus.texte === inventee.texte,
      `Statut ${refus.statut}.`,
    );
    const lu = await ouvrir(`/documents/${piece.id}`, porteur);
    verifier(`${libelle} : le porteur de la mission le télécharge`, lu.statut === 200, `Statut ${lu.statut}.`);
  }
}

/**
 * LOT « INTELLIGENCE DE COMPTE » : LA CARTE D'UN COMPTE N'EXPOSE JAMAIS UN
 * CANDIDAT à qui ne pourrait pas ouvrir sa fiche (règle du vivier). On prend
 * un consultant en mission dont le BM sans équipe ne peut pas ouvrir la fiche, on
 * lui donne une expérience — avec un interlocuteur cité — sur un compte que
 * le BM sans équipe VOIT, puis on lit la carte de ce compte : ni son nom, ni
 * l'interlocuteur qu'il a cité, seulement « hors de votre périmètre ». Le
 * porteur de la mission, lui, le voit.
 */
async function laCarteNExposePasUnCandidat(utilisateurs: Personne[]) {
  titre("26. La carte d'un compte n'expose pas un candidat hors périmètre");

  const alternant = await unBusinessManagerSansEquipe(utilisateurs);
  if (!alternant) {
    verifier("un Business Manager sans équipe existe dans le jeu de démonstration", false);
    return;
  }
  const missions = await db.mission.findMany({
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] }, proprietaireId: { not: null } },
    orderBy: { id: "asc" },
    select: { candidatId: true, proprietaireId: true, candidat: { select: { prenom: true, nom: true } } },
  });
  let choisie: (typeof missions)[number] | undefined;
  for (const mission of missions) {
    if ((await ouvrir(`/candidats/${mission.candidatId}`, alternant)).statut === 404) {
      choisie = mission;
      break;
    }
  }
  const porteur = utilisateurs.find((u) => u.id === choisie?.proprietaireId);
  if (!choisie || !porteur) {
    verifier("le jeu de démonstration a un consultant hors du périmètre du BM sans équipe", false);
    return;
  }

  // UN COMPTE QUE LES DEUX OUVRENT, CRÉÉ ICI. Depuis le 18/12/2026 (règle
  // 17), le compte d'un collègue ne s'ouvre qu'en RÉSUMÉ, sans carte : le
  // tirage parmi les comptes de la démonstration ne trouvait un compte commun
  // que sur un poste où d'anciens contrôles avaient laissé des comptes sans
  // porteur — jamais sur la base fraîche de la CI (run #257). Un compte LIBRE
  // (sans porteur, pas client) s'ouvre en entier pour toute personne
  // connectée : la carte se juge alors sur lui, quelle que soit la démo.
  const ouvreLaCarte = async (id: string, personne: Personne) => {
    const page = await ouvrir(`/comptes/${id}?onglet=cartographie`, personne);
    return page.statut === 200 && page.texte.includes("Carte du compte");
  };
  const societe =
    (
      await db.utilisateurSociete.findFirst({
        orderBy: { societeCode: "asc" },
        where: { utilisateurId: alternant.id, societeCode: { not: "groupe" } },
        select: { societeCode: true },
      })
    )?.societeCode ?? "mistral";
  const compte = await db.compte.create({
    data: { nom: `Compte libre du contrôle 26 ${Date.now().toString(36)}`, entite: societe },
    select: { id: true, nom: true },
  });
  try {
    if (!(await ouvreLaCarte(compte.id, alternant)) || !(await ouvreLaCarte(compte.id, porteur))) {
      verifier("le BM sans équipe et le porteur de la mission ouvrent la carte d'un même compte", false);
      return;
    }

    const INTERLOCUTEUR = "Interlocuteur du controle vingt-six";
    const existante = await db.experienceCandidat.findFirst({
      orderBy: ORDRE_FIXE,
      where: { candidatId: choisie.candidatId, compteId: compte.id, interlocuteurNom: INTERLOCUTEUR },
    });
    if (!existante) {
      await db.experienceCandidat.create({
        data: { candidatId: choisie.candidatId, entreprise: compte.nom, compteId: compte.id, interlocuteurNom: INTERLOCUTEUR },
      });
    }

    const nom = `${choisie.candidat.prenom} ${choisie.candidat.nom}`;
    const vueAlternant = await ouvrir(`/comptes/${compte.id}?onglet=cartographie`, alternant);
    verifier(
      "le BM sans équipe ne lit ni le nom du candidat, ni l'interlocuteur qu'il a cité",
      vueAlternant.statut === 200 && !vueAlternant.texte.includes(nom) && !vueAlternant.texte.includes(INTERLOCUTEUR),
      `Statut ${vueAlternant.statut}.`,
    );
    verifier(
      "il lit seulement qu'une personne est hors de son périmètre",
      /hors de votre p[ée]rim[èe]tre/.test(vueAlternant.texte),
    );
    const vuePorteur = await ouvrir(`/comptes/${compte.id}?onglet=cartographie`, porteur);
    verifier(
      "le porteur de la mission, lui, voit le candidat sur la carte",
      vuePorteur.statut === 200 && vuePorteur.texte.includes(nom),
      `Statut ${vuePorteur.statut}.`,
    );
  } finally {
    // Archivé, jamais supprimé (règle 8) : la démonstration ne le montre plus.
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * LOT I6 : LA CONSERVATION DES CONTACTS SE VOIT, ET SEULEMENT DE QUI DÉCIDE.
 * Trois contacts collectés il y a quarante mois, sur le même compte : l'un
 * n'a jamais répondu, l'autre a reçu un appel resté sans réponse, le dernier
 * a écrit il y a deux mois. Les deux premiers sont échus — une relance sans
 * réponse ne repousse rien —, le troisième non. Un interlocuteur de mission
 * en cours n'a pas d'échéance. Le BM sans équipe n'ouvre pas l'écran et ne voit ni
 * l'échéance ni le bouton sur la fiche ; une fiche anonymisée ne propose pas
 * de restauration. Aucun contact n'est réellement anonymisé ici : la liste
 * d'opposition de la base de démonstration reste vide, donc aucune clé n'est
 * exigée par les autres copies de travail qui la partagent.
 */
async function laConservationDesContacts(admin: Personne, sansGestion: Personne) {
  titre("27. La conservation des contacts : l'échéance se voit, de qui décide seulement");

  // Un compte de la société du BM sans équipe : ses fiches doivent lui être
  // ouvertes, sinon « il ne voit rien » serait vrai pour une autre raison.
  const societes = (
    await db.utilisateurSociete.findMany({ orderBy: [{ utilisateurId: "asc" }, { societeCode: "asc" }], where: { utilisateurId: sansGestion.id }, select: { societeCode: true } })
  ).map((ligne) => ligne.societeCode);
  const compte = await db.compte.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, ...(societes.length > 0 ? { entite: { in: societes } } : {}) },
    select: { id: true, entite: true },
  });
  if (!compte) {
    verifier("un compte existe dans le jeu de démonstration", false);
    return;
  }
  const ilYA = (mois: number) => {
    const date = new Date();
    date.setMonth(date.getMonth() - mois);
    return date;
  };
  const suffixe = Date.now().toString(36);
  const creer = (prenom: string) =>
    db.contact.create({
      data: {
        prenom,
        nom: `Controle27 ${suffixe}`,
        compteId: compte.id,
        entite: compte.entite,
        proprietaireId: sansGestion.id,
        dateCollecte: ilYA(40),
        societes: { create: [{ societeCode: compte.entite }] },
      },
      select: { id: true, prenom: true, nom: true },
    });
  const muet = await creer("Muet");
  const relance = await creer("Relance");
  const repondu = await creer("Repondu");
  await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", sujet: "Relance", dateActivite: ilYA(3), contactId: relance.id },
  });
  await db.activite.create({
    data: { type: "EMAIL", sens: "ENTRANT", sujet: "Réponse", dateActivite: ilYA(2), contactId: repondu.id },
  });
  const enMission = await db.mission.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: "EN_COURS", contactId: { not: null } },
    select: { contact: { select: { id: true } } },
  });

  const ecran = await ouvrir("/administration/rgpd", admin);
  const echus = fragment(ecran.texte, "Contacts : conservation échue", "Contacts : échéance");
  verifier(
    "le contact qui n'a jamais répondu est échu, avec son point de départ",
    ecran.statut === 200 && echus.includes(`Muet Controle27 ${suffixe}`) && /jamais r[ée]pondu/.test(echus),
    `Statut ${ecran.statut}.`,
  );
  verifier(
    "une relance restée sans réponse ne repousse rien",
    echus.includes(`Relance Controle27 ${suffixe}`),
  );
  verifier(
    "un email reçu il y a deux mois, si",
    !ecran.texte.includes(`Repondu Controle27 ${suffixe}`),
  );
  if (enMission?.contact) {
    const fiche = await ouvrir(`/contacts/${enMission.contact.id}`, admin);
    verifier(
      "l'interlocuteur d'une mission en cours n'a pas d'échéance",
      fiche.html.includes('data-conservation-contact="SANS_OBJET"') && fiche.texte.includes("mission en cours"),
      `Statut ${fiche.statut}.`,
    );
  }

  const ficheAdmin = await ouvrir(`/contacts/${muet.id}`, admin);
  verifier(
    "la fiche dit l'échéance échue et offre l'anonymisation à qui décide",
    ficheAdmin.statut === 200 &&
      ficheAdmin.html.includes('data-conservation-contact="ECHUE"') &&
      ficheAdmin.texte.includes("Anonymiser"),
    `Statut ${ficheAdmin.statut}.`,
  );

  const ecranRefuse = await ouvrir("/administration/rgpd", sansGestion);
  verifier("sans « Décider des anonymisations RGPD », l'écran est introuvable", ecranRefuse.statut === 404, `Statut ${ecranRefuse.statut}.`);
  const ficheSansDroit = await ouvrir(`/contacts/${muet.id}`, sansGestion);
  verifier(
    "et la fiche, qu'il ouvre, ne montre ni l'échéance ni le bouton",
    ficheSansDroit.statut === 200 &&
      !ficheSansDroit.html.includes("data-conservation-contact") &&
      !ficheSansDroit.texte.includes("Droit à l'effacement"),
    `Statut ${ficheSansDroit.statut}.`,
  );

  // Une fiche dans l'état où l'anonymisation la laisse : archivée, anonymisée.
  const anonyme = await db.contact.create({
    data: {
      prenom: "Contact",
      nom: "anonymisé",
      compteId: compte.id,
      archiveLe: new Date(),
      anonymiseLe: new Date(),
      societes: { create: [{ societeCode: "mistral" }] },
    },
    select: { id: true },
  });
  const ficheAnonyme = await ouvrir(`/contacts/${anonyme.id}`, admin);
  verifier(
    "une fiche anonymisée le dit, et ne propose pas de la restaurer",
    ficheAnonyme.statut === 200 &&
      ficheAnonyme.html.includes("data-contact-anonymise") &&
      !/Restaurer/.test(ficheAnonyme.texte),
    `Statut ${ficheAnonyme.statut}.`,
  );
}

/**
 * LOT « QUALITÉ ISO 9001 » : une réclamation se lit comme la fiche à laquelle
 * elle est rattachée (règle 17). Sur une mission hors de son périmètre,
 * le BM sans équipe ne la trouve ni par son adresse — la même réponse qu'une adresse
 * inventée — ni dans le registre ; le porteur de la mission la voit, sur la
 * fiche mission comme dans le registre.
 */
async function uneReclamationSeLitCommeSaMission(utilisateurs: Personne[]) {
  titre("21. Une réclamation se lit comme sa mission");

  const alternant = await unBusinessManagerSansEquipe(utilisateurs);
  if (!alternant) {
    verifier("un Business Manager sans équipe existe dans le jeu de démonstration", false);
    return;
  }
  const missions = await db.mission.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] }, proprietaireId: { not: null } },
    select: { id: true, proprietaireId: true },
  });
  let choisie: (typeof missions)[number] | undefined;
  for (const mission of missions) {
    if ((await ouvrir(`/missions/${mission.id}`, alternant)).statut === 404) {
      choisie = mission;
      break;
    }
  }
  const porteur = utilisateurs.find((u) => u.id === choisie?.proprietaireId);
  if (!choisie || !porteur) {
    verifier("le jeu de démonstration a une mission hors du périmètre du BM sans équipe", false);
    return;
  }

  // Idempotent : relancé, le contrôle retrouve sa réclamation au lieu d'en créer une autre.
  const TITRE = "Contrôle des écrans : réclamation de mission";
  const reclamation =
    (await db.reclamation.findFirst({ orderBy: ORDRE_FIXE, where: { missionId: choisie.id, titre: TITRE }, select: { id: true } })) ??
    (await db.reclamation.create({
      data: {
        type: "RECLAMATION",
        origine: "CLIENT",
        gravite: "MINEURE",
        titre: TITRE,
        description: "Posée par npm run test:ecrans.",
        constateeLe: new Date(),
        missionId: choisie.id,
        declareeParId: porteur.id,
        piloteId: porteur.id,
      },
      select: { id: true },
    }));

  const inventee = await ouvrir("/qualite/reclamations/inexistante", alternant);
  const refus = await ouvrir(`/qualite/reclamations/${reclamation.id}`, alternant);
  verifier(
    "hors périmètre : 404, et le même texte qu'une adresse inventée",
    refus.statut === 404 && refus.texte === inventee.texte,
    `Statut ${refus.statut}.`,
  );
  const registreAlternant = await ouvrir("/qualite/reclamations?vue=toutes", alternant);
  verifier(
    "le registre du BM sans équipe ne la montre pas",
    registreAlternant.statut === 200 && !registreAlternant.texte.includes(TITRE),
    `Statut ${registreAlternant.statut}.`,
  );

  const lue = await ouvrir(`/qualite/reclamations/${reclamation.id}`, porteur);
  verifier("le porteur de la mission l'ouvre", lue.statut === 200 && lue.texte.includes(TITRE), `Statut ${lue.statut}.`);
  const fiche = await ouvrir(`/missions/${choisie.id}`, porteur);
  verifier(
    "la fiche mission la montre, dans sa section du registre",
    fiche.texte.includes("Réclamations et non-conformités") && fiche.texte.includes(TITRE),
  );
}

const NOTE_MISSION_CONTROLE = "Mission fabriquée par npm run test:ecrans (contrôle 22).";

async function fabriquerMissionPasseeHorsPerimetre(alternant: Personne) {
  const existante = await db.mission.findFirst({
    orderBy: ORDRE_FIXE,
    where: { notes: NOTE_MISSION_CONTROLE },
    select: { id: true, candidatId: true, proprietaireId: true, compte: { select: { nom: true } } },
  });
  if (existante) return existante;

  const besoins = await db.besoin.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, proprietaireId: { not: null } },
    select: { id: true, compteId: true, proprietaireId: true, entite: true },
    take: 50,
  });
  let besoin: (typeof besoins)[number] | undefined;
  for (const candidat of besoins) {
    if ((await ouvrir(`/besoins/${candidat.id}`, alternant)).statut === 404) {
      besoin = candidat;
      break;
    }
  }
  const candidats = await db.candidat.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, anonymiseLe: null, missions: { none: { statut: { in: ["A_DEMARRER", "EN_COURS"] } } } },
    select: { id: true },
    take: 30,
  });
  let personne: string | undefined;
  for (const candidat of candidats) {
    if ((await ouvrir(`/consultants/${candidat.id}`, alternant)).statut === 200) {
      personne = candidat.id;
      break;
    }
  }
  if (!besoin || !personne) return null;
  return db.mission.create({
    data: {
      candidatId: personne,
      compteId: besoin.compteId,
      besoinId: besoin.id,
      proprietaireId: besoin.proprietaireId,
      entite: besoin.entite,
      tjmVendu: 600,
      demarragePrevuLe: new Date("2026-01-05T00:00:00"),
      demarrageReelLe: new Date("2026-01-05T00:00:00"),
      finReelleLe: new Date("2026-06-30T00:00:00"),
      statut: "TERMINEE",
      motifFin: "FIN_PROJET",
      notes: NOTE_MISSION_CONTROLE,
    },
    select: { id: true, candidatId: true, proprietaireId: true, compte: { select: { nom: true } } },
  });
}

/**
 * Q2 : l'historique « Suivi » d'un consultant revenu au vivier montre ses
 * points de suivi à tous, mais le client d'une mission qu'on ne voit pas n'en
 * sort jamais — ni son nom, ni le compte rendu « mission » (C.4).
 */
async function leSuiviNeLaissePasFuirLeClient(utilisateurs: Personne[]) {
  titre("22. Le suivi d'un consultant ne laisse pas fuir le client");

  const alternant = await unBusinessManagerSansEquipe(utilisateurs);
  if (!alternant) {
    verifier("un Business Manager sans équipe existe dans le jeu de démonstration", false);
    return;
  }
  // Une mission TERMINÉE que le BM sans équipe ne voit pas, d'un consultant qu'il voit.
  const missions = await db.mission.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: "TERMINEE", proprietaireId: { not: null }, candidat: { is: { missions: { none: { statut: { in: ["A_DEMARRER", "EN_COURS"] } } } } } },
    select: { id: true, candidatId: true, proprietaireId: true, compte: { select: { nom: true } } },
  });
  let choisie: (typeof missions)[number] | undefined;
  for (const mission of missions) {
    if (
      (await ouvrir(`/missions/${mission.id}`, alternant)).statut === 404 &&
      (await ouvrir(`/consultants/${mission.candidatId}`, alternant)).statut === 200
    ) {
      choisie = mission;
      break;
    }
  }
  // Le jeu de démonstration n'a pas toujours ce cas : on le FABRIQUE, une
  // fois — une mission terminée, d'un besoin que le BM sans équipe ne voit pas,
  // pour un consultant du vivier qu'il voit. Relancé, le contrôle la retrouve.
  if (!choisie) choisie = (await fabriquerMissionPasseeHorsPerimetre(alternant)) ?? undefined;
  if (!choisie) {
    verifier("le jeu de démonstration a un besoin hors du périmètre du BM sans équipe et un consultant au vivier", false);
    return;
  }

  const SECRET = "Contrôle des écrans : propos sur le client";
  const PERSONNEL = "Contrôle des écrans : propos sur la personne";
  const existant = await db.pointSuivi.findFirst({ orderBy: ORDRE_FIXE, where: { missionId: choisie.id, compteRenduMission: SECRET }, select: { id: true } });
  if (!existant) {
    await db.pointSuivi.create({
      data: {
        candidatId: choisie.candidatId,
        missionId: choisie.id,
        avecQui: "CONSULTANT",
        faitLe: new Date(),
        signal: "BON",
        compteRenduMission: SECRET,
        compteRenduPersonne: PERSONNEL,
        meneParId: choisie.proprietaireId,
      },
    });
  }

  // Q3a : une évaluation de fin de mission suit la même règle — son
  // commentaire parle de la mission.
  const AVIS = "Contrôle des écrans : avis sur la mission";
  const grille = await db.grilleEvaluation.findFirst({ orderBy: { version: "desc" }, select: { id: true } });
  if (grille && !(await db.evaluationPrestataire.findFirst({ orderBy: ORDRE_FIXE, where: { missionId: choisie.id, commentaire: AVIS } }))) {
    await db.evaluationPrestataire.create({
      data: {
        candidatId: choisie.candidatId,
        missionId: choisie.id,
        grilleId: grille.id,
        motif: "FIN_MISSION",
        evalueeLe: new Date(),
        conclusion: "RECONDUIRE",
        commentaire: AVIS,
        evaluateurId: choisie.proprietaireId,
      },
    });
  }

  const fiche = await ouvrir(`/consultants/${choisie.candidatId}`, alternant);
  verifier("le BM sans équipe lit le compte rendu « consultant »", fiche.texte.includes(PERSONNEL));
  verifier("ni le commentaire d'une évaluation de fin de mission", grille !== null && !fiche.texte.includes(AVIS));
  verifier("mais jamais le compte rendu « mission »", !fiche.texte.includes(SECRET));
  verifier(
    "et le point dit « hors de votre périmètre » au lieu de nommer le client",
    fiche.texte.includes("hors de votre périmètre"),
  );
  const porteur = utilisateurs.find((u) => u.id === choisie?.proprietaireId);
  if (porteur) {
    const vuParLePorteur = await ouvrir(`/consultants/${choisie.candidatId}`, porteur);
    verifier("le porteur de la mission, lui, lit les deux", vuParLePorteur.texte.includes(SECRET) && vuParLePorteur.texte.includes(PERSONNEL));
    verifier("et le commentaire de l'évaluation", vuParLePorteur.texte.includes(AVIS));
  }
}

/**
 * Q3b : le dossier « bilans et entretiens » d'un collaborateur s'ouvre à lui,
 * à sa ligne hiérarchique et aux RH — JAMAIS à un pair, même d'habilitation
 * égale. La réponse au pair est celle d'une adresse inventée (règle 10).
 */
async function unBilanNeSeLitPasEntrePairs(utilisateurs: Personne[]) {
  titre("23. Un bilan ne se lit pas entre pairs");
  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, responsableId: { not: null } },
    select: { id: true, responsableId: true },
  });
  let trio: { personne: Personne; pair: Personne; responsable: Personne } | null = null;
  for (const fiche of fiches) {
    const pair = fiches.find(
      (autre) => autre.id !== fiche.id && autre.responsableId === fiche.responsableId,
    );
    const personne = utilisateurs.find((u) => u.id === fiche.id);
    const lePair = utilisateurs.find((u) => u.id === pair?.id);
    const responsable = utilisateurs.find((u) => u.id === fiche.responsableId);
    // Le pair ne doit pas porter `RH_ENTRETIENS`, qui ouvre tout.
    if (personne && lePair && responsable && !["COSMIC_FOUNDER", "FOUNDER"].includes(lePair.habilitation)) {
      trio = { personne, pair: lePair, responsable };
      break;
    }
  }
  if (!trio) {
    verifier("le jeu de démonstration a deux collaborateurs sous un même responsable", false);
    return;
  }
  const adresse = `/rh/collaborateurs/${trio.personne.id}`;
  const inventee = await ouvrir("/rh/collaborateurs/inexistant", trio.pair);
  const refus = await ouvrir(adresse, trio.pair);
  verifier("le pair reçoit 404, et le même texte qu'une adresse inventée", refus.statut === 404 && refus.texte === inventee.texte, `Statut ${refus.statut}.`);
  verifier("la personne ouvre son dossier", (await ouvrir(adresse, trio.personne)).statut === 200);
  verifier("son responsable l'ouvre", (await ouvrir(adresse, trio.responsable)).statut === 200);
}

/**
 * Q4 : l'onglet « Qualité » s'ouvre pour qui traite ou pilote la qualité ;
 * TAPÉ dans l'adresse par quelqu'un d'autre, il ramène à un onglet permis
 * (même règle que les autres onglets). Ouvert, il ne montre jamais un délai
 * négatif : un besoin saisi après son premier CV est écarté.
 */
async function lOngletQualite(utilisateurs: Personne[]) {
  titre("24. L'onglet Qualité");
  const manager = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!manager || !fondateur) {
    verifier("un Manager et un COSMIC FOUNDER existent dans le jeu de démonstration", false);
    return;
  }
  // Lot D : la qualité est une section de l'onglet Alertes ; l'ancienne adresse y ramène.
  const ancienne = await fetch(`${BASE}/tableau-de-bord?onglet=qualite`, { headers: enTetesDe(fondateur, "mistral"), redirect: "manual" });
  verifier(
    "l'ancienne adresse de l'onglet Qualité ramène aux Alertes",
    (ancienne.headers.get("location") ?? "").includes("onglet=alertes"),
    `Statut ${ancienne.status}, vers « ${ancienne.headers.get("location")} ».`,
  );
  const refuse = await ouvrir("/tableau-de-bord?onglet=alertes", manager);
  verifier("un Manager n'y lit pas les indicateurs qualité", refuse.statut === 200 && !refuse.texte.includes("Les indicateurs qualité de votre périmètre"));
  const ouvert = await ouvrir("/tableau-de-bord?onglet=alertes", fondateur);
  verifier("le COSMIC FOUNDER les lit", ouvert.statut === 200 && ouvert.texte.includes("Les indicateurs qualité de votre périmètre"));
  const delai = /Délai jusqu'au premier CV \(jours\)\s*(-?\d+)/.exec(ouvert.texte.replace(/&#x27;/g, "'"));
  verifier("aucun délai négatif n'est affiché", !delai || Number(delai[1]) >= 0, delai ? `Lu : ${delai[1]}.` : "");
}

/**
 * Q5 : le dossier ISO 9001 ne sort que pour qui pilote la qualité, et chaque
 * export laisse sa ligne au journal — un fichier sorti sans trace serait la
 * seule porte muette du CRM (règle 22).
 */
async function leDossierIsoSeTrace(utilisateurs: Personne[]) {
  titre("25. Le dossier ISO 9001 ne sort pas sans trace");
  const manager = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!manager || !fondateur) {
    verifier("un Manager et un COSMIC FOUNDER existent dans le jeu de démonstration", false);
    return;
  }
  const adresse = "/administration/dossier-iso/export?format=csv&section=reclamations";
  const avant = await db.journalModification.count({ where: { objet: "DOSSIER_ISO", action: "EXPORT" } });
  const refus = await ouvrir(adresse, manager);
  verifier("un Manager n'obtient pas le fichier", refus.statut !== 200, `Statut ${refus.statut}.`);
  verifier("et son refus n'écrit rien", (await db.journalModification.count({ where: { objet: "DOSSIER_ISO", action: "EXPORT" } })) === avant);
  const export_ = await ouvrir(adresse, fondateur);
  verifier("le COSMIC FOUNDER obtient le CSV", export_.statut === 200 && export_.html.includes("Numéro;Type;Origine"), `Statut ${export_.statut}.`);
  verifier(
    "et l'export a laissé une ligne au journal",
    (await db.journalModification.count({ where: { objet: "DOSSIER_ISO", action: "EXPORT", auteurId: fondateur.id } })) > 0 &&
      (await db.journalModification.count({ where: { objet: "DOSSIER_ISO", action: "EXPORT" } })) === avant + 1,
  );
}

/**
 * LOT 11c : les conseils de direction ne s'adressent qu'au COSMIC FOUNDER
 * (décisions D1 et D2). Depuis le lot 15, le Founder n'a plus l'onglet
 * Qualité ; il n'ouvre ni le dépôt des modèles, ni le dossier ISO, ni la
 * qualité de l'administration, même en tapant l'adresse.
 */
async function lesConseilsDeDirection(utilisateurs: Personne[]) {
  titre("28. Les conseils de direction");
  // Le Founder : la direction, sans la qualité ni les conseils (lot 15).
  const directeur = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!directeur || !fondateur) {
    verifier("un Founder et un COSMIC FOUNDER existent dans le jeu de démonstration", false);
    return;
  }
  // Lot D : le Founder LIT les indicateurs qualité (onglet Alertes), sans le
  // registre ni le jugement des objectifs, qui restent au COSMIC FOUNDER.
  const qualite = await ouvrir("/tableau-de-bord?onglet=alertes", directeur);
  verifier("le Founder lit les indicateurs qualité", qualite.statut === 200 && qualite.texte.includes("Les indicateurs qualité de votre périmètre"));
  verifier("sans le lien vers le registre des réclamations", !qualite.texte.includes("Registre des réclamations"));
  const qualiteFondateur = await ouvrir("/tableau-de-bord?onglet=alertes", fondateur);
  verifier("le COSMIC FOUNDER les lit, registre compris", qualiteFondateur.statut === 200 && qualiteFondateur.texte.includes("Registre des réclamations"));
  verifier(
    "sans le jugement des objectifs qualité",
    !/non tenu|· tenu|Aucun objectif fixé|face à vos objectifs/.test(qualite.texte),
  );
  for (const adresse of ["/administration/modeles-documents", "/administration/dossier-iso", "/administration/qualite"]) {
    const refus = await ouvrir(adresse, directeur);
    verifier(`le Founder n'ouvre pas ${adresse}`, refus.statut === 404, `Statut ${refus.statut}.`);
  }
  const modeles = await ouvrir("/administration/modeles-documents", fondateur);
  verifier("le COSMIC FOUNDER lit « à faire valider par un avocat »", modeles.statut === 200 && modeles.texte.includes("faire valider par un avocat"));
}

/**
 * LOT 11a : la bibliothèque documentaire. Sa recherche ne montre que ce
 * qu'on ouvrirait depuis la fiche — un document hors du périmètre n'y
 * apparaît pas, même cherché par son nom — et un BM n'y lit aucun conseil de
 * direction, là où le COSMIC FOUNDER lit « à codifier » sur un modèle sans code.
 */
async function laBibliotheque(utilisateurs: Personne[]) {
  titre("29. La bibliothèque documentaire");
  const alternant = await unBusinessManagerSansEquipe(utilisateurs);
  const manager = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!alternant || !manager || !fondateur) {
    verifier("un Business Manager sans équipe et un COSMIC FOUNDER existent dans le jeu de démonstration", false);
    return;
  }

  // Un document de mission, rangé et classé, sur un consultant que le BM sans équipe ne voit pas.
  const missions = await db.mission.findMany({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] }, proprietaireId: { not: null } },
    select: { id: true, candidatId: true, proprietaireId: true, entite: true },
  });
  let choisie: (typeof missions)[number] | undefined;
  for (const mission of missions) {
    if ((await ouvrir(`/candidats/${mission.candidatId}`, alternant)).statut === 404) {
      choisie = mission;
      break;
    }
  }
  const porteur = utilisateurs.find((u) => u.id === choisie?.proprietaireId);
  if (!choisie || !porteur) {
    verifier("le jeu de démonstration a un consultant hors du périmètre du BM sans équipe", false);
    return;
  }
  const nomFichier = "controle-ecrans-bibliotheque.pdf";
  const document =
    (await db.document.findFirst({ orderBy: ORDRE_FIXE, where: { candidatId: choisie.candidatId, nomFichier }, select: { id: true } })) ??
    (await db.document.create({
      data: {
        candidatId: choisie.candidatId,
        missionId: choisie.id,
        type: "ORDRE_MISSION",
        nomFichier,
        typeMime: "application/pdf",
        tailleOctets: 9,
        cleStockage: `${choisie.candidatId}/controlebibliotheque.pdf`,
        entite: choisie.entite,
        processusCode: "GRH",
        cheminClassement: `${choisie.entite}/GRH/ORDRE_MISSION/2026/C-0000`,
        statut: "SIGNE",
      },
      select: { id: true },
    }));

  const recherche = "/bibliotheque?texte=controle-ecrans-bibliotheque";
  const parLePorteur = await ouvrir(recherche, porteur);
  verifier(
    "le porteur de la mission trouve le document",
    parLePorteur.statut === 200 && parLePorteur.html.includes(`data-document="${document.id}"`),
    `Statut ${parLePorteur.statut}.`,
  );
  const parLAlternant = await ouvrir(recherche, alternant);
  verifier(
    "le BM sans équipe ouvre la bibliothèque, mais le document hors de son périmètre n'y apparaît pas",
    parLAlternant.statut === 200 && !parLAlternant.html.includes(document.id) && parLAlternant.html.includes('data-recherche-documents="vide"'),
    `Statut ${parLAlternant.statut}.`,
  );

  // Un modèle de la bibliothèque sans code : un conseil de direction (« à codifier »).
  const societe = await db.societe.findFirst({ orderBy: { code: "asc" }, where: { couvreLeGroupe: false }, select: { code: true } });
  if (!societe) {
    verifier("une société porteuse existe", false);
    return;
  }
  const modele = await db.modeleDocument.upsert({
    where: { type_entite: { type: "BIBLIOTHEQUE:CONTROLE_ECRANS", entite: societe.code } },
    update: { code: null, retireLe: null },
    create: { type: "BIBLIOTHEQUE:CONTROLE_ECRANS", entite: societe.code, intitule: "Contrôle des écrans", processusCode: "MGT", natureCode: "PRO" },
  });
  if ((await db.modeleDocumentVersion.count({ where: { modeleId: modele.id } })) === 0) {
    await db.modeleDocumentVersion.create({
      data: { modeleId: modele.id, numero: 1, nomFichier: "controle.pdf", tailleOctets: 9, contenu: Buffer.from("%PDF-1.7\n") },
    });
  }
  const parLeFondateur = await ouvrir("/bibliotheque", fondateur);
  verifier(
    "le COSMIC FOUNDER lit le conseil « à codifier »",
    parLeFondateur.statut === 200 && parLeFondateur.texte.includes("Conseil de direction") && parLeFondateur.texte.includes("à codifier"),
  );
  const parLeManager = await ouvrir("/bibliotheque", manager);
  verifier(
    "un BM lit la bibliothèque, sans aucun conseil de direction",
    parLeManager.statut === 200 && parLeManager.texte.includes("Contrôle des écrans") && !parLeManager.texte.includes("Conseil de direction"),
  );
}

/**
 * LOT 11b : un contrat client se lit comme son COMPTE (règle 32). Le porteur
 * du compte le voit sur la fiche, le retrouve dans la bibliothèque et lit
 * « Action requise » dans Ma journée deux mois avant l'échéance ; une personne
 * d'une autre société ne le voit nulle part, même cherché par son nom. Une
 * mission de freelance montre sa vigilance à son porteur.
 */
async function lesContratsEtLaVigilance(utilisateurs: Personne[]) {
  titre("30. Contrats client et vigilance");
  const compte = await db.compte.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, proprietaireId: { in: utilisateurs.map((u) => u.id) }, entite: { in: ["mistral", "consulting"] } },
    select: { id: true, numero: true, entite: true, proprietaireId: true },
  });
  const porteur = utilisateurs.find((u) => u.id === compte?.proprietaireId);
  if (!compte || !porteur) {
    verifier("le jeu de démonstration a un compte porté par un utilisateur", false);
    return;
  }
  // Quelqu'un d'une AUTRE société seulement : ni la société du compte, ni le
  // Groupe, ni un accès partagé à ce compte, ni COSMIC FOUNDER (toujours au Groupe).
  const ailleurs = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: {
      actif: true,
      id: { in: utilisateurs.filter((u) => u.habilitation !== "COSMIC_FOUNDER").map((u) => u.id) },
      societes: { some: {}, none: { societeCode: { in: [compte.entite, "groupe"] } } },
      habilitation: { verrouillee: false },
    },
    select: { id: true },
  });
  const autre = utilisateurs.find((u) => u.id === ailleurs?.id);
  if (!autre) {
    verifier("le jeu de démonstration a quelqu'un d'une autre société que ce compte", false);
    return;
  }
  const nomFichier = "controle-ecrans-contrat-client.pdf";
  // Une échéance dans un mois : le rappel de deux mois est ouvert.
  const echeanceLe = new Date(Date.now() + 30 * 86_400_000);
  const existant = await db.document.findFirst({ orderBy: ORDRE_FIXE, where: { compteId: compte.id, nomFichier }, select: { id: true } });
  const document = existant
    ? await db.document.update({ where: { id: existant.id }, data: { echeanceLe, archiveLe: null }, select: { id: true } })
    : await db.document.create({
        data: {
          compteId: compte.id,
          type: "CONTRAT_CLIENT",
          nomFichier,
          typeMime: "application/pdf",
          tailleOctets: 9,
          cleStockage: `controle/${compte.id}-contrat-client.pdf`,
          entite: compte.entite,
          processusCode: "COM",
          cheminClassement: `${compte.entite}/COM/CONTRAT_CLIENT/2026/E-${String(compte.numero).padStart(4, "0")}`,
          statut: "SIGNE",
          echeanceLe,
        },
        select: { id: true },
      });

  const fiche = `/comptes/${compte.id}?onglet=informations`;
  const parLePorteur = await ouvrir(fiche, porteur);
  verifier(
    "le porteur lit le contrat sur la fiche du compte",
    parLePorteur.statut === 200 && parLePorteur.html.includes("data-contrats-client") && parLePorteur.html.includes(`/documents/${document.id}`),
    `Statut ${parLePorteur.statut}.`,
  );
  const recherche = "/bibliotheque?texte=controle-ecrans-contrat-client";
  const chercheParLePorteur = await ouvrir(recherche, porteur);
  verifier("le porteur le retrouve dans la bibliothèque", chercheParLePorteur.html.includes(`data-document="${document.id}"`));
  const journee = await ouvrir("/tableau-de-bord?onglet=journee", porteur);
  verifier(
    "Ma journée du porteur annonce l'échéance du contrat",
    journee.statut === 200 && journee.html.includes("data-actions-documents") && journee.html.includes(`/comptes/${compte.id}?onglet=informations#contrats-client`),
  );

  const parLAutre = await ouvrir(fiche, autre);
  verifier("une autre société ne lit pas le contrat sur la fiche", !parLAutre.html.includes(document.id), `Statut ${parLAutre.statut}.`);
  const chercheParLAutre = await ouvrir(recherche, autre);
  verifier(
    "ni dans la bibliothèque, même cherché par son nom",
    chercheParLAutre.statut === 200 && !chercheParLAutre.html.includes(document.id),
    `Statut ${chercheParLAutre.statut}.`,
  );
  // Pas de contrôle par l'adresse du fichier : ce document n'a pas de fichier
  // sur le disque, la route répondrait 404 même code cassé (vérifié). La
  // lecture d'un document est éprouvée par tests/services/contrats.test.ts.

  // La vigilance d'une mission de freelance, vue par son porteur.
  const mission = await db.mission.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] }, proprietaireId: { in: utilisateurs.map((u) => u.id) }, candidat: { typeContrat: { in: ["FREELANCE", "PORTAGE"] } } },
    select: { id: true, proprietaireId: true },
  });
  const porteurMission = utilisateurs.find((u) => u.id === mission?.proprietaireId);
  if (!mission || !porteurMission) {
    console.log("  ⚠️  Aucune mission de freelance dans le jeu : vigilance non contrôlée à l'écran.");
    return;
  }
  const page = await ouvrir(`/missions/${mission.id}`, porteurMission);
  verifier(
    "la mission d'un freelance montre sa vigilance",
    page.statut === 200 && page.html.includes('id="vigilance"') && page.html.includes("data-piece-vigilance=\"ATTESTATION_VIGILANCE\""),
    `Statut ${page.statut}.`,
  );
}

/**
 * LOT « DÉBLOQUER EN UN CLIC » : un « aller à » ouvre l'écran exact — la zone
 * dépliée, le champ désigné — et montre le bandeau qui ramènera
 * l'utilisateur. Un retour qui ne serait pas un chemin interne n'est JAMAIS
 * repris : le bandeau n'apparaît pas, aucun lien ne part ailleurs.
 */
async function lAllerRetourDUnBlocage(admin: Personne) {
  titre("20. Débloquer en un clic : l'aller-retour");

  const mission = await db.mission.findFirst({
    orderBy: ORDRE_FIXE,
    where: { ...ACTIF, statut: "A_DEMARRER" },
    select: { id: true, besoinId: true },
  });
  if (!mission) {
    console.log("  ⚠️  Aucune mission « à démarrer » : contrôle sauté.");
    return;
  }

  const retour = `/besoins/${mission.besoinId}?reprendre=positionnement%3Acontrole`;
  const parametres = (retourDonne: string) =>
    new URLSearchParams({
      manque: "POSITIONNEMENT_MISSION_A_ANNULER",
      fiche: mission.id,
      surligner: "motifAnnulation",
      retour: retourDonne,
    }).toString();

  const page = await ouvrir(`/missions/${mission.id}?${parametres(retour)}`, admin);
  verifier("la fiche mission s'ouvre", page.statut === 200, `Statut ${page.statut}.`);
  verifier("le bandeau annonce ce qu'on vient compléter", page.texte.includes("Vous complétez ici"));
  verifier("l'annulation est dépliée d'emblée", page.html.includes('id="annuler-mission"'));
  verifier("le champ à compléter est désigné", page.html.includes('data-champ="motifAnnulation"'));

  for (const piege of ["https://exemple.fr/", "//exemple.fr/", "/\\exemple.fr"]) {
    const piegee = await ouvrir(`/missions/${mission.id}?${parametres(piege)}`, admin);
    verifier(
      `un retour « ${piege} » n'est pas repris`,
      // L'adresse demandée figure forcément dans les données de la page ; ce
      // qui compte : ni bandeau, ni lien qui parte vers ce site.
      piegee.statut === 200 &&
        !piegee.texte.includes("Vous complétez ici") &&
        !/href="[^"]*exemple\.fr/.test(piegee.html),
    );
  }
}

/**
 * LOT 12 : les exports réservés aux Founders. Les boutons n'apparaissent
 * qu'à qui peut exporter, et le fichier se refuse à qui tape l'adresse sans
 * le droit — sans rien écrire. Un export accordé laisse sa ligne au journal,
 * avec son nombre de lignes. La fiche d'un besoin montre ses PTF à tous ceux
 * qui la voient.
 */
async function lesExportsSontReserves(utilisateurs: Personne[], besoinId: string) {
  titre("31. Les exports réservés aux Founders");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const manager = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const directeur = manager;
  if (!fondateur || !directeur || !manager) {
    verifier("un COSMIC FOUNDER et un Business Manager existent dans le jeu de démonstration", false);
    return;
  }
  // Lot 15 : l'explorateur exige VOIR_FINANCE ; on la prête au Business
  // Manager pour éprouver ce qui compte ici — l'écran sans l'export.
  await avecPermissions(["MANAGER"], ["VOIR_FINANCE"], async () => {
    const explorateur = await ouvrir("/pilotage/explorateur", directeur);
    verifier("le Business Manager n'a pas l'export Excel de l'explorateur", !explorateur.html.includes("/pilotage/explorateur/export"));
  });
  const contacts = await ouvrir("/comptes?onglet=contacts", manager);
  verifier("un Business Manager n'a pas de lien d'export sur sa liste de contacts", contacts.statut === 200 && !contacts.html.includes("/exports/contacts"));

  const traces = () => db.journalModification.count({ where: { objet: "EXPORT_DONNEES", action: "EXPORT" } });
  const avant = await traces();
  for (const quoi of ["contacts", "comptes", "prospection"]) {
    const refus = await ouvrir(`/exports/${quoi}`, manager);
    verifier(`un Business Manager qui tape /exports/${quoi} n'obtient pas le fichier`, refus.statut === 403, `Statut ${refus.statut}.`);
  }
  verifier("et ses refus n'écrivent rien", (await traces()) === avant);

  const reponse = await fetch(`${BASE}/exports/contacts`, { headers: enTetesDe(fondateur, "mistral"), redirect: "manual" });
  const octets = Buffer.from(await reponse.arrayBuffer());
  verifier(
    "le COSMIC FOUNDER obtient un classeur Excel",
    reponse.status === 200 && octets.subarray(0, 2).toString() === "PK",
    `Statut ${reponse.status}.`,
  );
  const ligne = await db.journalModification.findFirst({
    where: { objet: "EXPORT_DONNEES", objetId: "CONTACTS", action: "EXPORT", auteurId: fondateur.id, champ: "lignes" },
    orderBy: { creeLe: "desc" },
  });
  verifier("et l'export a laissé sa ligne, avec son nombre de lignes", Number(ligne?.nouvelleValeur) > 0 && (await traces()) > avant);

  const besoin = await ouvrir(`/besoins/${besoinId}`, fondateur);
  verifier("la fiche d'un besoin montre sa carte « PTF »", besoin.statut === 200 && besoin.html.includes("data-ptf-besoin"), `Statut ${besoin.statut}.`);
}

/**
 * 32. LE JOURNAL DES MODIFICATIONS EST RÉSERVÉ AU COSMIC FOUNDER (lot 13,
 * règle 53). Les fiches sont celles d'un Business Manager : le Founder les voit par
 * la pyramide, le Manager parce qu'elles sont à lui — chacun OUVRE donc la
 * fiche (statut 200), et c'est seulement la carte qui lui manque. Sans cette
 * précaution, un refus d'accès à la fiche passerait pour un journal masqué.
 */
async function leJournalEstReserve(utilisateurs: Personne[]) {
  titre("32. Le journal des modifications, réservé au COSMIC FOUNDER");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const directeur = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  // Un Business Manager qui porte un compte ET une mission : il en ouvre les fiches.
  const [missions, comptes] = await Promise.all([
    db.mission.findMany({ where: ACTIF, orderBy: ORDRE_FIXE, select: { proprietaireId: true } }),
    db.compte.findMany({ where: ACTIF, orderBy: ORDRE_FIXE, select: { proprietaireId: true } }),
  ]);
  const manager = utilisateurs.find(
    (u) => u.habilitation === "MANAGER" && missions.some((m) => m.proprietaireId === u.id) && comptes.some((c) => c.proprietaireId === u.id),
  );
  if (!fondateur || !directeur || !manager) {
    verifier("un COSMIC FOUNDER, un Founder et un Business Manager existent dans le jeu de démonstration", false);
    return;
  }
  const compte = await db.compte.findFirst({ where: { proprietaireId: manager.id, ...ACTIF }, orderBy: ORDRE_FIXE, select: { id: true } });
  const mission = await db.mission.findFirst({ where: { proprietaireId: manager.id, ...ACTIF }, orderBy: ORDRE_FIXE, select: { id: true } });
  if (!compte || !mission) {
    verifier("un Business Manager de démonstration porte un compte et une mission", false);
    return;
  }
  const CARTE = "data-journal-modifications";
  for (const [libelle, adresse] of [
    // Sur un compte, la carte vit dans l'onglet « Informations ».
    ["un compte", `/comptes/${compte.id}?onglet=informations`],
    ["une mission", `/missions/${mission.id}`],
  ] as const) {
    const vu = await ouvrir(adresse, fondateur);
    verifier(`le COSMIC FOUNDER voit « Journal des modifications » sur ${libelle}`, vu.statut === 200 && vu.html.includes(CARTE), `Statut ${vu.statut}.`);
    for (const qui of [directeur, manager]) {
      const page = await ouvrir(adresse, qui);
      verifier(
        `le ${qui.habilitation === "FOUNDER" ? "Founder" : "Business Manager"} ouvre ${libelle} sans le journal`,
        page.statut === 200 && !page.html.includes(CARTE),
        `Statut ${page.statut}.`,
      );
    }
  }
  for (const qui of [directeur, manager]) {
    const traces = await ouvrir("/administration/traces", qui);
    verifier(
      `le ${qui.habilitation === "FOUNDER" ? "Founder" : "Business Manager"} qui tape /administration/traces obtient une page introuvable`,
      traces.statut === 404,
      `Statut ${traces.statut}.`,
    );
  }
  const traces = await ouvrir("/administration/traces", fondateur);
  verifier("le COSMIC FOUNDER, lui, ouvre les traces d'accès", traces.statut === 200, `Statut ${traces.statut}.`);
}

/**
 * 33. UNE IDENTITÉ MICROSOFT N'EST PAS UNE INVITATION (04/12/2026).
 * L'application Entra n'exige pas d'attribution : tout compte du tenant passe
 * Easy Auth. Un compte sans fiche, ou dont la fiche est désactivée, doit être
 * refusé PARTOUT — page, fiche, action, API, MCP, document, export, flux —, avec
 * le même message, et sans qu'aucune fiche naisse. Une personne invitée et
 * active, elle, entre : sans ce témoin, un serveur qui refuserait tout le monde
 * passerait le contrôle.
 */
async function uneIdentiteNonInviteeNEntrePas(utilisateurs: Personne[]) {
  titre("33. Un compte Microsoft sans fiche active est refusé partout");
  const temoin = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const candidat = await db.candidat.findFirst({ where: { ...ACTIF, anonymiseLe: null }, orderBy: ORDRE_FIXE, select: { id: true, nom: true } });
  const document = await db.document.findFirst({ where: ACTIF, orderBy: ORDRE_FIXE, select: { id: true } });
  if (!temoin || !candidat || !document) {
    verifier("le jeu de démonstration a un témoin, un candidat et un document", false);
    return;
  }
  const habilitation = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" }, select: { id: true } });
  const suffixe = Date.now().toString(36);
  const partie = await db.utilisateur.create({
    data: { email: `partie-${suffixe}@vectio.test`, prenom: "Partie", nom: "Controle", actif: false, habilitationId: habilitation.id },
  });
  const inconnu: Personne = { id: `oid-inconnu-${suffixe}`, prenom: "Compte", nom: "DuTenant", email: `tenant-${suffixe}@vectio.test`, habilitation: "" };
  const desactive: Personne = { id: partie.id, prenom: partie.prenom, nom: partie.nom, email: partie.email, habilitation: "MANAGER" };
  try {

    const adresses = [
      "/",
      "/tableau-de-bord",
      "/candidats",
      `/candidats/${candidat.id}`,
      "/comptes",
      "/administration",
      `/documents/${document.id}`,
      "/exports/contacts",
      "/api/v1/comptes",
      "/api/v1/openapi.json",
      "/mcp",
      "/api/annonces",
    ];
    const MESSAGE = "Accès non autorisé";
    const avant = await db.utilisateur.count();

    for (const [libelle, qui] of [
      ["un compte du tenant sans fiche", inconnu],
      ["une fiche désactivée", desactive],
    ] as const) {
      const fuites: string[] = [];
      for (const adresse of adresses) {
        const reponse = await fetch(`${BASE}${adresse}`, { headers: enTetesDe(qui, "mistral"), redirect: "manual" });
        const corps = await reponse.text();
        if (reponse.status !== 403 || !corps.startsWith(MESSAGE) || corps.includes(candidat.nom)) {
          fuites.push(`${adresse} → ${reponse.status}`);
        }
      }
      // Une ACTION serveur est un POST : elle passe par la même porte.
      const action = await fetch(`${BASE}/candidats`, {
        method: "POST",
        headers: { ...enTetesDe(qui, "mistral"), "next-action": "0".repeat(42), "content-type": "text/plain;charset=UTF-8" },
        body: "[]",
        redirect: "manual",
      });
      if (action.status !== 403) fuites.push(`action serveur → ${action.status}`);
      verifier(`${libelle} : 403 « ${MESSAGE} » sur les ${adresses.length + 1} portes`, fuites.length === 0, fuites.join(", "));
    }
    verifier("aucune fiche n'est née de ces requêtes", (await db.utilisateur.count()) === avant);
    verifier(
      "ni la fiche désactivée n'a été rattachée au compte Microsoft",
      (await db.utilisateur.findUniqueOrThrow({ where: { id: partie.id }, select: { entraOid: true } })).entraOid === null,
    );
  } finally {
    // La fiche du contrôle n'a laissé AUCUNE trace (règle 31) : elle part.
    // Restée en base, le passage suivant la comptait parmi les personnes qui
    // ouvrent le sourcing (contrôle 15), et la porte lui répondait 403.
    await db.utilisateur.delete({ where: { id: partie.id } });
  }

  const page = await ouvrir(`/candidats/${candidat.id}`, temoin);
  verifier("une personne invitée et active, elle, ouvre la même fiche", page.statut === 200, `Statut ${page.statut}.`);
  const sante = await fetch(`${BASE}/sante`);
  verifier("la sonde /sante reste publique", sante.status === 200, `Statut ${sante.status}.`);
}

/**
 * 34. PAS DE DOUBLE APPEL (lot 14). Un contact NEUF, porté par un Manager, sur
 * un prospect neuf — rien d'avant ne le réserve. Dans les DEUX sens :
 *   · avant l'appel, le Manager ET son responsable l'ont dans leur mode appel ;
 *   · après l'appel du Manager, il sort du mode appel du responsable (la base
 *     l'affiche « Suivi par … », la fiche aussi) et reste dans celui du Manager ;
 *   · les étapes planifiées (16/12/2026) : un échange de 100 jours le rend au
 *     pool, un RDV pris dans six mois ou une relance dans quatre mois le
 *     réservent de nouveau, une relance dépassée ne prolonge rien ;
 *   · le compte devient client : il sort du mode appel de TOUS, Manager compris.
 * Sans le premier temps, un mode appel qui ne montrerait plus rien passerait.
 */
async function pasDeDoubleAppel(utilisateurs: Personne[]) {
  titre("34. Pas de double appel");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, responsable: { is: { actif: true } } },
    select: { id: true, responsableId: true, societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } } },
  });
  const choisi = managers.find((m) => m.societes.some((s) => s.societeCode !== "groupe"));
  const appelant = utilisateurs.find((u) => u.id === choisi?.id);
  const responsable = utilisateurs.find((u) => u.id === choisi?.responsableId);
  if (!choisi || !appelant || !responsable) {
    verifier("un Manager actif et son responsable existent dans le jeu de démonstration", false);
    return;
  }
  const societe = choisi.societes.find((s) => s.societeCode !== "groupe")!.societeCode;
  const marque = `Zephyrin${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: societe, proprietaireId: appelant.id } });
  const contact = await db.contact.create({
    // Lot E : un contact sans numéro sort de la file (« à enrichir »). Un numéro
    // UNIQUE : la réservation vaut sur toutes les fiches au même numéro (règle 54).
    data: { prenom: "Octave", nom: marque, compteId: compte.id, proprietaireId: appelant.id, entite: societe, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } },
  });
  const criteres = `statut=TOUS&q=${marque}`;
  // La recherche ne retient que ce contact : la session en compte un, ou aucun.
  // On lit le décompte, pas le nom — l'écran répète la recherche « Zephyrin… ».
  const dansLeModeAppel = async (qui: Personne) => {
    // Depuis le 09/12/2026, un appelé du jour reste dans la liste, grisé : on
    // lit donc sa LIGNE, pas « Contact 1 sur 1 » (il n'est plus proposé).
    const depuis = encodeURIComponent(new Date().toISOString());
    const page = await ouvrir(`/prospection/appel?${criteres}&depuis=${depuis}`, qui, societe);
    return page.html.includes(`data-ligne-appel="${contact.id}"`) && !/Personne à appeler dans cette sélection/.test(page.texte);
  };

  try {
    verifier("avant tout appel, le contact est dans le mode appel du Manager", await dansLeModeAppel(appelant));
    verifier("avant tout appel, il est aussi dans celui de son responsable", await dansLeModeAppel(responsable));

    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel",
        issueAppel: "PAS_INTERESSE",
        contactId: contact.id,
        compteId: compte.id,
        auteurId: appelant.id,
        // Une minute plus tôt : la session ouverte ensuite ne le compte pas traité.
        creeLe: new Date(Date.now() - 60_000),
        dateActivite: new Date(Date.now() - 60_000),
      },
    });
    verifier("après l'appel du Manager, il reste dans SON mode appel", await dansLeModeAppel(appelant));
    // Depuis le 09/12/2026, un Founder (VOIR_CONTACTS_RESERVES) voit le réservé, badge au nom de qui suit.
    const voitLesReserves = (
      await db.permissionHabilitation.findMany({
        orderBy: { id: "asc" },
        where: { permission: "VOIR_CONTACTS_RESERVES", habilitation: { utilisateurs: { some: { id: responsable.id } } } },
        select: { id: true },
      })
    ).length > 0;
    verifier(
      voitLesReserves
        ? "après l'appel du Manager, son responsable Founder le voit encore, marqué « Réservé »"
        : "après l'appel du Manager, il sort du mode appel de son responsable",
      voitLesReserves ? await dansLeModeAppel(responsable) : !(await dansLeModeAppel(responsable)),
    );
    // Lot 18 : sans base de prospection, c'est la fiche (ci-dessous) qui dit qui suit.
    if (!MODE_APPEL_SEUL_TOUJOURS) {
      const base = await ouvrir(`/prospection?${criteres}`, responsable, societe);
      verifier(
        "la base du responsable l'affiche encore, « Suivi par » le Manager",
        base.html.includes("data-blocage-prospect") && base.texte.includes(`Suivi par ${appelant.prenom} ${appelant.nom}`),
      );
    }
    const fiche = await ouvrir(`/contacts/${contact.id}`, responsable, societe);
    verifier(
      "la fiche s'ouvre pour le responsable et dit qui suit, avec « Libérer »",
      fiche.statut === 200 && fiche.html.includes("data-reservation-contact") && fiche.texte.includes("Libérer"),
      `Statut ${fiche.statut}.`,
    );

    // LES ÉTAPES PLANIFIÉES (16/12/2026) : la réservation court jusqu'à la plus
    // lointaine de la fenêtre et des étapes À VENIR. Chaque temps se lit chez
    // le responsable : réservé = absent de son mode appel, ou (Founder) présent
    // avec le badge « Réservé ».
    const reserveChezLeResponsable = async () => {
      const depuis = encodeURIComponent(new Date().toISOString());
      const page = await ouvrir(`/prospection/appel?${criteres}&depuis=${depuis}`, responsable, societe);
      const present = page.html.includes(`data-ligne-appel="${contact.id}"`);
      return voitLesReserves ? present && page.html.includes("data-reserve-par") : !present;
    };
    const jour = 86_400_000;
    await db.activite.updateMany({
      where: { contactId: contact.id },
      data: { dateActivite: new Date(Date.now() - 100 * jour), creeLe: new Date(Date.now() - 100 * jour) },
    });
    verifier("un échange vieux de 100 jours, sans étape à venir : le contact revient au pool", !(await reserveChezLeResponsable()));
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sujet: "RDV",
        contactId: contact.id,
        compteId: compte.id,
        auteurId: appelant.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        dateActivite: new Date(Date.now() + 180 * jour),
        creeLe: new Date(Date.now() - 100 * jour),
      },
    });
    verifier("un RDV pris dans six mois le garde réservé au Manager", await reserveChezLeResponsable());
    await db.activite.update({ where: { id: rdv.id }, data: { archiveLe: new Date() } });
    const relance = await db.tache.create({
      data: { titre: "Relancer", echeanceLe: new Date(Date.now() + 120 * jour), contactId: contact.id, assigneAId: appelant.id },
    });
    verifier("une relance prévue dans quatre mois le garde réservé", await reserveChezLeResponsable());
    await db.tache.update({ where: { id: relance.id }, data: { echeanceLe: new Date(Date.now() - 5 * jour) } });
    verifier("une relance dépassée ne prolonge rien : il revient au pool", !(await reserveChezLeResponsable()));

    await db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true } });
    verifier("chez un client, il sort du mode appel du Manager aussi", !(await dansLeModeAppel(appelant)));
    verifier("et de celui de son responsable", !(await dansLeModeAppel(responsable)));
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    await db.tache.updateMany({ where: { contactId: contact.id }, data: { archiveLe: new Date() } });
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 35. QUI VOIT QUOI (lot 15). Dans les DEUX sens, à l'écran :
 *   · la finance : un Business Manager (sans `VOIR_FINANCE`) n'obtient ni l'onglet
 *     Finance ni l'explorateur, même en tapant l'adresse ; un Founder, si ;
 *   · la qualité : un Manager n'ouvre pas le registre (introuvable) mais
 *     ouvre « Signaler une réclamation » ; le COSMIC FOUNDER ouvre le registre.
 * Sans le second temps de chaque paire, un écran cassé pour tous passerait.
 */
/**
 * 36. LE TABLEAU DE BORD DU LOT 16 : l'onglet Business ne montre plus
 * d'argent, le pipeline pondéré a quitté le tableau de bord, et l'onglet
 * Finance porte le prévisionnel mois par mois.
 */
async function leTableauDeBordDuLot16(utilisateurs: Personne[]) {
  titre("36. Tableau de bord : Business sans argent, prévisionnel en Finance (lot 16)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  // Lot S6 : allumé, les chiffres Business se lisent dans le tableau unique.
  const business = await ouvrir(
    "/tableau-de-bord?onglet=activite&portee=groupe",
    fondateur,
  );
  const argent = ["CA en cours", "Marge en cours", "Pipeline pondéré"].filter((mot) => business.texte.includes(mot));
  verifier("l'onglet Business ne montre ni CA, ni marge, ni pipeline", argent.length === 0, `Encore affiché : ${argent.join(", ")}.`);
  verifier("l'onglet Business montre les besoins actifs", business.texte.includes("Besoins actifs"));

  const annee = new Date().getFullYear();
  // Lot 17 : le prévisionnel vit dans l'espace Finance, et l'onglet a disparu.
  const espace = await ouvrir(`/direction?vue=MOIS&plage=12&fin=${annee - 1}-12-15`, fondateur);
  verifier(
    "l'espace Finance porte le prévu de l'année demandée, mois par mois",
    espace.statut === 200 && espace.texte.includes(String(annee - 1)) && espace.texte.includes("CA prévu") && espace.texte.includes("Marge prévue"),
  );
  verifier("le pipeline pondéré n'y est pas", !espace.texte.includes("Pipeline pondéré"));
  const onglet = await ouvrir("/tableau-de-bord?onglet=finance", fondateur);
  verifier("l'ancien onglet Finance ne s'obtient plus", onglet.statut === 307, `Statut ${onglet.statut}.`);
}

/**
 * 37. L'ESPACE FINANCE (lot 17). Trois invariants, aucune valeur :
 *  - le Groupe est la SOMME de ses sociétés, case par case ;
 *  - un coût inconnu n'est jamais compté zéro : sans marge réelle, pas
 *    d'EBITDA réel ;
 *  - aucune facture en double : deux factures ne portent jamais le même
 *    numéro, saisie et Qonto confondus.
 */
async function lEspaceFinance(utilisateurs: Personne[]) {
  titre("37. L'espace Finance : Groupe = somme, coût inconnu jamais zéro, aucune facture en double (lot 17)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  const annee = new Date().getFullYear();
  /** Les cases d'une colonne du tableau, lues sur leurs attributs : période → texte. */
  const cases = (html: string, indicateur: string) => {
    const resultat = new Map<string, string>();
    for (const ligne of html.split('data-periode="').slice(1)) {
      const periode = ligne.slice(0, ligne.indexOf('"'));
      const fin = ligne.indexOf("</tr>");
      const m = ligne.slice(0, fin).match(new RegExp(`data-indicateur="${indicateur}"[^>]*>([^<]*)<`));
      if (m) resultat.set(periode, m[1].replace(/&nbsp;| | /g, " ").trim());
    }
    return resultat;
  };
  const enCentimes = (texte: string | undefined) =>
    !texte || texte === "—" ? null : Number(texte.replace(/[^\d-]/g, ""));

  const plage = `vue=MOIS&plage=12&fin=${annee}-12-15`;
  const groupe = await ouvrir(`/direction?societe=GROUPE&${plage}`, fondateur);
  const codes = [...groupe.html.matchAll(/href="\/direction\?societe=([^&"]+)&amp;vue/g)].map((m) => decodeURIComponent(m[1])).filter((c) => c !== "GROUPE");
  const societes = [...new Set(codes)];
  verifier("l'espace Finance du Groupe répond, avec ses sociétés", groupe.statut === 200 && societes.length > 0, `Statut ${groupe.statut}.`);
  const parSociete = await Promise.all(societes.map((code) => ouvrir(`/direction?societe=${encodeURIComponent(code)}&${plage}`, fondateur)));

  const ecarts: string[] = [];
  for (const indicateur of ["CA prévu", SAISIE_FINANCE ? "CA facturé" : COL_CA_REEL]) {
    const duGroupe = cases(groupe.html, indicateur);
    verifier(`la colonne « ${indicateur} » a ses douze mois et son total`, duGroupe.size === 13, `${duGroupe.size} case(s).`);
    for (const [mois, texte] of duGroupe) {
      const attendu = enCentimes(texte);
      if (attendu === null) continue;
      const somme = parSociete.reduce((total, page) => total + (enCentimes(cases(page.html, indicateur).get(mois)) ?? 0), 0);
      // Chaque case est arrondie à l'euro : une société par case peut perdre
      // un euro d'arrondi.
      if (Math.abs(somme - attendu) > societes.length) ecarts.push(`${indicateur} ${mois} : ${attendu} ≠ ${somme}`);
    }
  }
  verifier("le Groupe est la somme de ses sociétés, case par case", ecarts.length === 0, ecarts.slice(0, 3).join(" ; "));

  const marges = cases(groupe.html, COL_MARGE_REELLE);
  const ebitda = cases(groupe.html, COL_EBITDA_REEL);
  const inventes = [...marges].filter(([mois, texte]) => texte === "—" && ebitda.get(mois) !== undefined && ebitda.get(mois) !== "—");
  verifier("sans marge réelle connue, aucun EBITDA réel n'est affiché", inventes.length === 0, inventes.map(([m]) => m).join(", "));

  if (!SAISIE_FINANCE) {
    // Finance indicative (08/12/2026) : ni saisie, ni facture, ni créance ; et
    // l'écran dit que, sans CRA, seules les astreintes planifiées comptent.
    const saisie = await ouvrir("/direction/saisie", fondateur);
    verifier("finance indicative : la page « Saisie » est introuvable", saisie.statut === 404, `Statut ${saisie.statut}.`);
    verifier("ni créances, ni « Facturer », ni « CA facturé » dans l'espace", !groupe.html.includes("data-creances") && !groupe.texte.includes("Facturer") && !groupe.texte.includes("CA facturé"));
    verifier("l'écran dit que sans CRA seules les astreintes planifiées comptent", groupe.html.includes("data-note-indicative") && groupe.texte.includes("seules les astreintes planifiées"));
  }

  const numeros = await db.factureClient.findMany({ orderBy: ORDRE_FIXE, where: { numero: { not: null }, absenteDepuisLe: null }, select: { numero: true } });
  const vus = new Map<string, number>();
  for (const { numero } of numeros) {
    const cle = (numero ?? "").replace(/\s+/g, "").toUpperCase();
    vus.set(cle, (vus.get(cle) ?? 0) + 1);
  }
  const doubles = [...vus].filter(([, n]) => n > 1).map(([cle]) => cle);
  verifier("aucune facture en double : un numéro, une facture", doubles.length === 0, doubles.slice(0, 5).join(", "));
}

/**
 * 41. FINANCE AU JOUR ET HNO (07/12/2026). Quatre invariants, aucune valeur :
 *  - une case ESTIMÉE (CRA théorique) le dit : « ≈ », `data-estime` et un
 *    survol qui nomme l'estimation — et une case qui porte « ≈ » est estimée ;
 *  - un mois sans AUCUN CRA en base n'a, s'il a du réalisé, qu'un réalisé
 *    estimé : il ne passe jamais pour du réel ;
 *  - rien de réel ni d'estimé après aujourd'hui ;
 *  - au jour et à la semaine, sans marge réelle connue, aucun EBITDA réel.
 * Et la carte « Aujourd'hui » est là.
 */
async function laFinanceAuJour(utilisateurs: Personne[]) {
  titre("41. Finance au jour : l'estimé se dit, rien après aujourd'hui, coût inconnu jamais zéro");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  type Case = { periode: string; indicateur: string; texte: string; estime: boolean; titre: string };
  const lireCases = (html: string): Case[] => {
    const resultat: Case[] = [];
    for (const ligne of html.split('data-periode="').slice(1)) {
      const periode = ligne.slice(0, ligne.indexOf('"'));
      const corps = ligne.slice(0, ligne.indexOf("</tr>"));
      for (const m of corps.matchAll(/<td([^>]*)>([^<]*)</g)) {
        const attributs = m[1];
        const indicateur = attributs.match(/data-indicateur="([^"]*)"/)?.[1];
        if (!indicateur) continue;
        resultat.push({
          periode,
          indicateur,
          texte: m[2].replace(/&nbsp;|\u00a0|\u202f/g, " ").trim(),
          estime: /data-estime/.test(attributs),
          titre: (attributs.match(/title="([^"]*)"/)?.[1] ?? "").replace(/&#x27;/g, "'"),
        });
      }
    }
    return resultat;
  };
  const jour = (date: Date) => cleJour(date);
  const aujourdhui = new Date();
  const dans10 = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + 10);
  const moisCourant = jour(aujourdhui).slice(0, 7);

  const pages = {
    jour: await ouvrir(`/direction?societe=GROUPE&vue=JOUR&plage=31&fin=${jour(dans10)}`, fondateur),
    semaine: await ouvrir("/direction?societe=GROUPE&vue=SEMAINE&plage=13", fondateur),
    mois: await ouvrir(`/direction?societe=GROUPE&vue=MOIS&plage=12&fin=${jour(aujourdhui)}`, fondateur),
  };
  verifier(
    "l'espace Finance répond au jour, à la semaine et au mois",
    Object.values(pages).every((p) => p.statut === 200),
    Object.entries(pages).map(([v, p]) => `${v} ${p.statut}`).join(", "),
  );
  verifier("la carte « Aujourd'hui » est là", pages.mois.html.includes("data-aujourdhui"));

  const toutes = Object.values(pages).flatMap((p) => lireCases(p.html));
  const malDites = toutes.filter(
    (c) => c.estime !== c.texte.startsWith("≈") || (c.estime && !c.titre.includes("CRA théorique")),
  );
  verifier(
    "une case estimée porte « ≈ », data-estime et le survol « CRA théorique » — et seulement elle",
    toutes.length > 0 && malDites.length === 0,
    malDites.slice(0, 3).map((c) => `${c.periode} ${c.indicateur} « ${c.texte} »`).join(" ; ") || "aucune case lue",
  );

  const crasDuMois = await db.craMensuel.count({ where: { mois: moisCourant } });
  const realiseDuMois = lireCases(pages.mois.html).find((c) => c.periode === moisCourant && c.indicateur === COL_CA_REEL);
  verifier(
    "un mois sans aucun CRA n'affiche qu'un réalisé estimé, jamais du réel",
    crasDuMois > 0 || !realiseDuMois || realiseDuMois.texte === "—" || realiseDuMois.estime,
    `${moisCourant} : « ${realiseDuMois?.texte} » sans data-estime.`,
  );
  verifier(
    "le mois en cours a bien un réalisé (estimé) quand des missions courent",
    realiseDuMois !== undefined && realiseDuMois.texte !== "—",
    `${moisCourant} : « ${realiseDuMois?.texte ?? "absent"} ».`,
  );

  const futurs = lireCases(pages.jour.html).filter(
    (c) => /^\d{4}-\d{2}-\d{2}$/.test(c.periode) && c.periode > jour(aujourdhui) && [COL_CA_REEL, COL_MARGE_REELLE, COL_EBITDA_REEL].includes(c.indicateur),
  );
  const futursRemplis = futurs.filter((c) => c.texte !== "—" || c.estime);
  verifier(
    "rien de réel ni d'estimé après aujourd'hui",
    futurs.length > 0 && futursRemplis.length === 0,
    futursRemplis.slice(0, 3).map((c) => `${c.periode} ${c.indicateur} « ${c.texte} »`).join(" ; ") || "aucun jour futur lu",
  );

  const inventes: string[] = [];
  for (const page of [pages.jour, pages.semaine]) {
    const cases = lireCases(page.html);
    for (const marge of cases.filter((c) => c.indicateur === COL_MARGE_REELLE && c.texte === "—")) {
      const ebitda = cases.find((c) => c.periode === marge.periode && c.indicateur === COL_EBITDA_REEL);
      if (ebitda && ebitda.texte !== "—") inventes.push(marge.periode);
    }
  }
  verifier("au jour et à la semaine, sans marge réelle, aucun EBITDA réel", inventes.length === 0, inventes.slice(0, 5).join(", "));
}

/**
 * 40. CHAQUE LIEN DE L'ESPACE FINANCE S'OUVRE (Finance v2, 07/12/2026). En
 * « voir comme » un Founder, « Charges mensuelles » tombait en 404 : la page
 * lisait les charges derrière le contrôle d'ÉCRITURE, que « voir comme »
 * refuse toujours. Aucun contrôle ne suivait les liens d'un écran ; celui-ci
 * les suit TOUS, depuis l'écran Finance (chaque vue), la page Saisie et la
 * page des charges, pour un COSMIC FOUNDER, un Founder et un COSMIC FOUNDER
 * qui regarde comme un Founder. Un lien qui ne répond pas 200 (ou une
 * redirection) est nommé.
 */
async function chaqueLienDeLaFinanceSOuvre(utilisateurs: Personne[]) {
  titre("40. Chaque lien de l'espace Finance s'ouvre, « voir comme » compris (Finance v2)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!fondateur || !founder) {
    verifier("un COSMIC FOUNDER et un Founder existent dans le jeu de démonstration", false);
    return;
  }
  const regards: { nom: string; enTetes: Record<string, string> }[] = [
    { nom: "COSMIC FOUNDER", enTetes: enTetesDe(fondateur, "mistral") },
    { nom: "Founder", enTetes: enTetesDe(founder, "mistral") },
    {
      nom: "COSMIC FOUNDER en « voir comme » un Founder",
      enTetes: (() => {
        const enTetes = enTetesDe(fondateur, "mistral");
        return { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` };
      })(),
    },
  ];
  const DEPARTS = ["/direction", "/direction?vue=JOUR", "/direction?vue=SEMAINE", "/direction?vue=TRIMESTRE", "/direction?vue=ANNEE", ...(SAISIE_FINANCE ? ["/direction/saisie"] : []), "/direction/charges", "/direction/charges?vue=annee"];
  for (const regard of regards) {
    const lire = (chemin: string) => fetch(`${BASE}${chemin}`, { headers: regard.enTetes, redirect: "manual" });
    const liens = new Set<string>();
    const departsEnPanne: string[] = [];
    for (const depart of DEPARTS) {
      const reponse = await lire(depart);
      if (reponse.status !== 200) departsEnPanne.push(`${depart} → ${reponse.status}`);
      const html = await reponse.text();
      // Le contenu de la page seulement : le menu a ses propres contrôles.
      const principal = html.slice(Math.max(0, html.indexOf("<main")));
      for (const m of principal.matchAll(/href="(\/direction[^"#]*)/g)) {
        liens.add(m[1].replace(/&amp;/g, "&"));
      }
    }
    verifier(`${regard.nom} : les écrans de départ s'ouvrent`, departsEnPanne.length === 0, departsEnPanne.join(" ; "));
    const enPanne: string[] = [];
    for (const lien of liens) {
      const reponse = await lire(lien);
      if (reponse.status !== 200 && (reponse.status < 300 || reponse.status >= 400)) enPanne.push(`${lien} → ${reponse.status}`);
    }
    verifier(
      `${regard.nom} : les ${liens.size} liens de l'espace Finance s'ouvrent`,
      liens.size > 10 && enPanne.length === 0,
      enPanne.length > 0 ? enPanne.slice(0, 5).join(" ; ") : `${liens.size} lien(s) trouvé(s) seulement.`,
    );
  }
}

/**
 * 38. LES PROFILS QUI CORRESPONDENT À UN BESOIN (lot 19). Pour chaque actif :
 *   · le nombre annoncé sur un besoin et celui de l'alerte de Ma journée sont
 *     le même — un total et sa reprise comptent la même chose ;
 *   · la carte montre min(N, 5) profils, et « Voir les » quand il y en a plus ;
 *   · chaque profil montré s'ouvre pour qui le voit (règle du vivier) ;
 *   · un badge « Intercontrat » ne se pose que sur quelqu'un sans mission en
 *     cours ni à démarrer.
 */
async function lesProfilsQuiCorrespondent(utilisateurs: Personne[]) {
  titre("38. Les profils qui correspondent à un besoin (lot 19)");
  if (!fonctionsActives().has("CORRESPONDANCE_BESOIN")) return;
  const lecteurs = utilisateurs.filter((u) => u.habilitation);
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }

  /** Ce que la carte du besoin annonce et montre, pour cette personne. */
  const carte = async (besoinId: string, qui: Personne) => {
    const page = await ouvrir(`/besoins/${besoinId}`, qui);
    const total = Number(/data-profils-total="(\d+)"/.exec(page.html)?.[1] ?? -1);
    const lignes = [...page.html.matchAll(/<li[^>]*data-profil[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({
      id: /href="\/candidats\/([^"#?]+)"/.exec(m[1])?.[1] ?? "",
      intercontrat: m[1].includes("Intercontrat"),
    }));
    return { statut: page.statut, total, lignes, voirPlus: page.texte.includes("Voir les") };
  };

  // Les besoins à staffer de la démonstration, vus par le fondateur.
  const besoins = await db.besoin.findMany({
    orderBy: ORDRE_FIXE,
    where: { archiveLe: null, statut: { in: ["OUVERT", "SHOOTE"] } },
    select: { id: true, titre: true },
    take: 8,
  });
  let avecProfils = 0;
  for (const besoin of besoins) {
    const lu = await carte(besoin.id, fondateur);
    if (lu.statut !== 200 || lu.total < 0) {
      verifier(`« ${besoin.titre} » montre sa carte de profils`, false, `Statut ${lu.statut}.`);
      continue;
    }
    if (lu.total > 0) avecProfils++;
    verifier(
      `« ${besoin.titre} » : ${lu.total} annoncé(s), ${lu.lignes.length} montré(s)${lu.total > 5 ? ", et « Voir les »" : ""}`,
      lu.lignes.length === Math.min(lu.total, 5) && lu.voirPlus === lu.total > 5,
      `Annoncé ${lu.total}, lignes ${lu.lignes.length}, « Voir les » ${lu.voirPlus}.`,
    );
    const marques = lu.lignes.filter((l) => l.intercontrat).map((l) => l.id);
    if (marques.length > 0) {
      const fiches = await db.candidat.findMany({
        orderBy: ORDRE_FIXE,
        where: { id: { in: marques } },
        select: { missions: { where: { archiveLe: null, statut: { in: ["A_DEMARRER", "EN_COURS"] } }, select: { id: true } } },
      });
      verifier(
        `« ${besoin.titre} » : « Intercontrat » ne marque qu'un consultant sans mission`,
        fiches.length === marques.length && fiches.every((f) => f.missions.length === 0),
      );
    }
  }
  verifier("au moins un besoin de la démonstration a des profils (sinon ce contrôle ne prouve rien)", avecProfils > 0);

  for (const lecteur of lecteurs) {
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", lecteur);
    const alertes = [...new Set([...journee.html.matchAll(/href="\/besoins\/([^"#]+)#profils"/g)].map((m) => m[1]))];
    for (const besoinId of alertes.slice(0, 3)) {
      const lu = await carte(besoinId, lecteur);
      const phrase = `${lu.total} profil${lu.total > 1 ? "s correspondent" : " correspond"}`;
      verifier(
        `${lecteur.prenom} : l'alerte de Ma journée annonce les ${lu.total} profil(s) du besoin`,
        lu.total > 0 && journee.texte.includes(phrase),
        `Carte : ${lu.total} ; « ${phrase} » ${journee.texte.includes(phrase) ? "présent" : "absent"} dans Ma journée.`,
      );
      for (const ligne of lu.lignes) {
        const fiche = await ouvrir(`/candidats/${ligne.id}`, lecteur);
        verifier(`${lecteur.prenom} : un profil montré s'ouvre`, fiche.statut === 200, `Statut ${fiche.statut}.`);
      }
    }
  }
}

/**
 * 39. CLAUDE RESTE ÉTEINT TANT QUE LOUIS NE L'ALLUME PAS (lot 20). Sans clé
 * Anthropic posée — l'état du poste et de la recette —, pour le COSMIC
 * FOUNDER :
 *   · Administration › IA montre « Activer Claude », dit que la clé est
 *     absente, et ses deux interrupteurs sont grisés ;
 *   · ni la fiche d'un besoin ni le dossier de compétences ne proposent
 *     Claude.
 * Et un Founder n'a pas d'interrupteur à actionner (ACTIVER_CLAUDE est au
 * COSMIC FOUNDER seul).
 */
async function claudeResteEteint(utilisateurs: Personne[]) {
  titre("39. Claude reste éteint tant qu'on ne l'active pas (lot 20)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const directeur = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!fondateur || !directeur) {
    verifier("un COSMIC FOUNDER et un Founder existent dans le jeu de démonstration", false);
    return;
  }
  if (process.env.IA_FOURNISSEUR?.trim()) {
    verifier("ce contrôle se mène sans clé Anthropic sur le poste", false, "IA_FOURNISSEUR est renseigné.");
    return;
  }
  const page = await ouvrir("/administration/ia", fondateur);
  const bascules = [...page.html.matchAll(/<input[^>]*data-bascule-claude="([A-Z]+)"[^>]*>/g)];
  verifier(
    "Administration › IA : « Activer Claude », clé absente, trois interrupteurs grisés — dossier, profils, PTF et ordre de mission (plus d’analyse de réunion ni d’actualités)",
    page.statut === 200 &&
      page.html.includes("data-activation-claude") &&
      page.html.includes("data-cle-absente") &&
      page.texte.includes("Clé Anthropic absente") &&
      bascules.length === 3 &&
      bascules.some((b) => b[1] === "DOCUMENTS") &&
      bascules.every((b) => /\sdisabled(?:=""|\s|>|\/)/.test(b[0])),
    `Statut ${page.statut}, ${bascules.length} interrupteur(s).`,
  );
  verifier("la consommation du mois s'y lit", page.html.includes("data-consommation-ia"));

  const besoin = await db.besoin.findFirst({ orderBy: ORDRE_FIXE, where: { archiveLe: null, statut: { in: ["OUVERT", "SHOOTE"] } }, select: { id: true } });
  if (besoin) {
    const fiche = await ouvrir(`/besoins/${besoin.id}`, fondateur);
    verifier("la fiche d'un besoin ne propose pas « Chercher avec Claude »", fiche.statut === 200 && !fiche.html.includes("data-reclasser-claude"), `Statut ${fiche.statut}.`);
    // Lot I : sans le bouton, une phrase dit pourquoi ; au COSMIC FOUNDER, où l'allumer.
    verifier(
      "la fiche dit pourquoi Claude n'est pas proposé, et au COSMIC FOUNDER où l'allumer",
      fiche.html.includes("data-claude-indisponible") && fiche.html.includes('href="/administration/ia"'),
    );
    const vueDirecteur = await ouvrir(`/besoins/${besoin.id}`, directeur);
    verifier(
      "un Founder lit pourquoi, sans le lien d'administration",
      vueDirecteur.statut !== 200 || (vueDirecteur.html.includes("data-claude-indisponible") && !vueDirecteur.html.includes('href="/administration/ia"')),
      `Statut ${vueDirecteur.statut}.`,
    );
  }
  const candidat = await db.candidat.findFirst({ orderBy: ORDRE_FIXE, where: { archiveLe: null, anonymiseLe: null }, select: { id: true } });
  if (candidat) {
    const dossier = await ouvrir(`/candidats/${candidat.id}/dossier-competences`, fondateur);
    verifier("le dossier de compétences ne propose pas « Rédiger avec Claude »", !dossier.html.includes("data-rediger-claude"), `Statut ${dossier.statut}.`);
  }

  const pageDirecteur = await ouvrir("/administration/ia", directeur);
  const actifs = [...pageDirecteur.html.matchAll(/<input[^>]*data-bascule-claude="[A-Z]+"[^>]*>/g)].filter((b) => !/\sdisabled(?:=""|\s|>|\/)/.test(b[0]));
  verifier("un Founder n'a aucun interrupteur à actionner", actifs.length === 0, `${actifs.length} interrupteur(s) actif(s).`);
}

async function quiVoitQuoi(utilisateurs: Personne[]) {
  titre("35. Qui voit quoi : finance et qualité (lot 15)");
  const manager = utilisateurs.find((u) => u.habilitation === "MANAGER");
  const directeur = manager;
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  // Le jeu de démonstration n'a pas toujours de Founder : le COSMIC FOUNDER
  // porte les mêmes permissions du lot 15.
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER") ?? fondateur;
  if (!directeur || !founder || !manager || !fondateur) {
    verifier("un Business Manager et un COSMIC FOUNDER existent dans le jeu de démonstration", false);
    return;
  }
  // Lot C : la Direction (marge, EBITDA, charges) aux Founders seulement —
  // adresse tapée, charges et API comprises ; la Finance (CA estimé) à tous.
  const espaceDirecteur = await ouvrir("/direction", directeur);
  verifier("la Direction est introuvable pour un Business Manager", espaceDirecteur.statut === 404, `Statut ${espaceDirecteur.statut}.`);
  const chargesDirecteur = await ouvrir("/direction/charges", directeur);
  verifier("ses charges aussi", chargesDirecteur.statut === 404, `Statut ${chargesDirecteur.statut}.`);
  const espaceFounder = await ouvrir("/direction", founder);
  verifier("un Founder l'ouvre", espaceFounder.statut === 200 && espaceFounder.texte.includes("CA prévu"), `Statut ${espaceFounder.statut}.`);
  const financeDirecteur = await ouvrir("/finance", directeur);
  verifier(
    "la Finance s'ouvre pour un Business Manager, sans marge ni EBITDA",
    financeDirecteur.statut === 200 && financeDirecteur.texte.includes("CA estimé") && !/marge|EBITDA/i.test(financeDirecteur.texte.slice(financeDirecteur.texte.indexOf("Finance"))),
    `Statut ${financeDirecteur.statut}.`,
  );
  const explorateur = await ouvrir("/pilotage/explorateur", directeur);
  verifier("l'explorateur est introuvable pour le Business Manager", explorateur.statut === 404, `Statut ${explorateur.statut}.`);
  const explorateurFounder = await ouvrir("/pilotage/explorateur", founder);
  verifier("et s'ouvre pour le Founder", explorateurFounder.statut === 200, `Statut ${explorateurFounder.statut}.`);

  const registre = await ouvrir("/qualite/reclamations", manager);
  verifier("le registre des réclamations est introuvable pour un Business Manager", registre.statut === 404, `Statut ${registre.statut}.`);
  const signaler = await ouvrir("/qualite/reclamations/nouvelle", manager);
  verifier(
    "mais il ouvre « Signaler une réclamation »",
    signaler.statut === 200 && signaler.texte.includes("Signaler une réclamation") && signaler.texte.includes("responsable qualité"),
    `Statut ${signaler.statut}.`,
  );
  const registreFondateur = await ouvrir("/qualite/reclamations", fondateur);
  verifier("le COSMIC FOUNDER ouvre le registre", registreFondateur.statut === 200, `Statut ${registreFondateur.statut}.`);
  // Sur la fiche d'une mission qu'il porte, le Business Manager garde le bouton seul.
  const sienne = await db.mission.findFirst({ orderBy: ORDRE_FIXE, where: { ...ACTIF, proprietaireId: manager.id }, select: { id: true, entite: true } });
  if (sienne) {
    const fiche = await ouvrir(`/missions/${sienne.id}`, manager, sienne.entite);
    verifier(
      "sa fiche mission propose « Signaler une réclamation », sans registre ni suivi qualité",
      fiche.statut === 200 && fiche.texte.includes("Signaler une réclamation") && !fiche.texte.includes("Registre qualité"),
      `Statut ${fiche.statut}.`,
    );
  }
}

/**
 * 42. LES COMPTES NON ATTRIBUÉS (décision de Louis du 08/12/2026) : un
 * Business Manager voit et appelle un compte que personne ne suit, de tout le
 * groupe ; il ne voit jamais dans ses listes le compte d'un collègue, et
 * « Comptes que personne ne suit » a disparu.
 */
async function lesComptesNonAttribues(utilisateurs: Personne[]) {
  titre("42. Comptes non attribués : visibles et appelables par un BM, ceux d'un collègue non");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  const collegue = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== bm?.id);
  if (!bm || !collegue) {
    verifier("deux Business Managers existent dans le jeu de démonstration", false);
    return;
  }
  const societes = await db.utilisateurSociete.findMany({ orderBy: { societeCode: "asc" }, where: { utilisateurId: bm.id }, select: { societeCode: true } });
  const societe = societes.map((s) => s.societeCode).find((c) => c !== "groupe") ?? "mistral";
  const marque = `Libre${Date.now().toString(36)}`;
  const libre = await db.compte.create({ data: { nom: `Prospect libre ${marque}`, entite: societe } });
  const contactLibre = await db.contact.create({ data: { prenom: "Ninon", nom: marque, compteId: libre.id, entite: societe, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } } });
  const pris = await db.compte.create({ data: { nom: `Prospect suivi ${marque}`, entite: societe, proprietaireId: collegue.id } });
  const contactPris = await db.contact.create({
    data: { prenom: "Ninon", nom: `${marque}suivi`, compteId: pris.id, entite: societe, proprietaireId: collegue.id, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } },
  });
  try {
    const page = await ouvrir(`/comptes?onglet=comptes&q=${marque}`, bm, societe);
    const liste = page.texte;
    verifier("la liste des comptes du BM montre le compte non attribué", liste.includes(`Prospect libre ${marque}`));
    // 18/12/2026 (décision de Louis, règle 17) : le compte d'un collègue de la
    // même société est LISTÉ, mais GRISÉ — qui le suit, rien de plus.
    const debutLigne = page.html.indexOf(`data-ligne-compte="${pris.id}"`);
    const lignePris = debutLigne === -1 ? "" : page.html.slice(page.html.lastIndexOf("<tr", debutLigne), page.html.indexOf("</tr>", debutLigne));
    verifier("celui d'un collègue apparaît GRISÉ, avec « Suivi par »", lignePris.includes('data-grise="oui"') && lignePris.includes("data-suivi-par"));
    const depuis = encodeURIComponent(new Date().toISOString());
    const appel = (await ouvrir(`/prospection/appel?statut=TOUS&porteur=libres&q=${marque}&depuis=${depuis}`, bm, societe)).texte;
    verifier(
      "le mode appel « Non attribués » lui propose le contact libre, et lui seul",
      /Contact\s*1\s*sur\s*1/.test(appel),
      "La session devrait compter un contact.",
    );
    verifier("« Comptes que personne ne suit » a disparu du mode appel", !appel.includes("Comptes que personne ne suit"));
    const fiche = await ouvrir(`/contacts/${contactLibre.id}`, bm, societe);
    verifier("la fiche du contact libre s'ouvre", fiche.statut === 200, `Statut ${fiche.statut}.`);
    const autre = await ouvrir(`/contacts/${contactPris.id}`, bm, societe);
    verifier(
      "celle du contact d'un collègue n'en montre que le résumé",
      autre.statut === 200 && autre.html.includes("data-resume-ailleurs"),
      `Statut ${autre.statut}.`,
    );
  } finally {
    const maintenant = new Date();
    await db.contact.updateMany({ where: { id: { in: [contactLibre.id, contactPris.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [libre.id, pris.id] } }, data: { archiveLe: maintenant } });
  }
}

/**
 * 43. LES HNO AU PLUS SIMPLE (lot A, décision de Louis du 08/12/2026) : la
 * carte « Jours du mois » du variable a disparu ; une mission en cours SANS
 * HNO montre sa carte « Heures non ouvrées » sans tableau (« Ajouter » dans
 * l'en-tête, depuis le 10/12/2026) ; et les
 * anciennes « Conditions HNO » (majorations par type) n'existent plus.
 */
async function lesHnoSimples(utilisateurs: Personne[]) {
  titre("43. HNO : un bouton, deux montants par mois ; plus de « Jours du mois »");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  const validation = await ouvrir("/administration/variables/validation", fondateur);
  verifier(
    "« Variable à valider » n'a plus de carte « Jours du mois »",
    validation.statut === 200 && !validation.html.includes("data-jours-variable") && !validation.texte.includes("Jours du mois"),
    `Statut ${validation.statut}.`,
  );
  const mission = await db.mission.findFirst({
    where: { archiveLe: null, statut: "EN_COURS", hnoMensuels: { none: {} } },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  if (!mission) {
    verifier("une mission en cours sans HNO existe dans le jeu de démonstration", false);
    return;
  }
  const fiche = await ouvrir(`/missions/${mission.id}`, fondateur);
  verifier("la fiche mission s'ouvre", fiche.statut === 200, `Statut ${fiche.statut}.`);
  verifier("sans HNO, la carte dit « aucune » et offre « Ajouter »", fiche.html.includes("Ajouter des HNO") && !fiche.texte.includes("Facturé en plus"));
  verifier("les anciennes « Conditions HNO » ont disparu", !fiche.texte.includes("Conditions HNO") && !fiche.html.includes("data-conditions-hno"));
}

/**
 * 44. L'espace Finance se lit d'un coup d'œil (08/12/2026)
 *  - quatre grandes cartes, et un clic sur l'une choisit l'indicateur ;
 *  - le tableau court ne porte que l'indicateur choisi, en k€, avec son
 *    écart, coloré dans le bon sens ;
 *  - le tableau de tous les indicateurs reste là, replié.
 */
async function lEspaceFinanceLisible(utilisateurs: Personne[]) {
  titre("44. Finance lisible : cartes, tableau court en k€, écart coloré");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  const page = await ouvrir("/direction?societe=GROUPE&indicateur=MARGE", fondateur);
  const cartes = [...page.html.matchAll(/data-carte-finance="([A-Z]+)"/g)].map((m) => m[1]);
  verifier(
    "quatre cartes : CA, marge brute, occupation, EBITDA",
    ["CA", "MARGE", "OCCUPATION", "EBITDA"].every((c) => cartes.includes(c)) && cartes.length === 4,
    `Cartes : ${cartes.join(", ") || "aucune"}.`,
  );
  const active = page.html.match(/<a[^>]*aria-current="true"[^>]*data-carte-finance="([A-Z]+)"/)?.[1];
  verifier("la carte de l'indicateur choisi est marquée", active === "MARGE", `Carte active : ${active ?? "aucune"}.`);

  const debut = page.html.indexOf("data-tableau-indicateur=");
  const tableau = debut < 0 ? "" : page.html.slice(debut, page.html.indexOf("</table>", debut));
  verifier("le tableau court porte l'indicateur choisi", tableau.startsWith('data-tableau-indicateur="MARGE"'), tableau.slice(0, 40));
  const entetes = [...tableau.matchAll(/<th scope="col"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
  verifier("ses colonnes : Période, Prévu, À date (ou Réel), Écart", entetes.length === 4 && entetes[0] === "Période" && entetes[3] === "Écart", entetes.join(" | "));
  const montants = [...tableau.matchAll(/<td[^>]*>([^<]*\d[^<]*)</g)].map((m) => m[1]);
  const pasEnK = montants.filter((m) => !m.includes("k€"));
  verifier("ses montants sont en k€", montants.length > 0 && pasEnK.length === 0, `${montants.length} montant(s), hors k€ : ${pasEnK.slice(0, 3).join(" ; ")}`);
  const mauvaisSens = [...tableau.matchAll(/<td class="([^"]*)" data-ecart="(positif|negatif)"/g)].filter(
    ([, classes, sens]) => !classes.includes(sens === "positif" ? "text-succes" : "text-danger"),
  );
  verifier("un écart positif est vert, un écart négatif rouge", mauvaisSens.length === 0, `${mauvaisSens.length} écart(s) mal colorés.`);
  verifier("le tableau de tous les indicateurs reste là, replié", /<details[^>]*data-detail-indicateurs/.test(page.html) && page.html.includes("data-espace-finance-periodes"));
}

/**
 * 45. Des boutons qui sautent aux yeux (08/12/2026)
 *  - une seule action principale par écran (`data-action-principale`) ;
 *  - les fiches compte, candidat et besoin en ont une, et ce n'est jamais
 *    « Modifier », devenu secondaire.
 */
async function lesActionsPrincipales(utilisateurs: Personne[]) {
  titre("45. Boutons qui sautent aux yeux : une action principale, jamais « Modifier »");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
    return;
  }
  const [compte, besoin, candidat] = await Promise.all([
    db.compte.findFirst({ where: { archiveLe: null }, orderBy: { creeLe: "asc" }, select: { id: true } }),
    db.besoin.findFirst({ where: { archiveLe: null, statut: { in: ["OUVERT", "SHOOTE", "RT"] } }, orderBy: { creeLe: "asc" }, select: { id: true } }),
    db.candidat.findFirst({ where: { archiveLe: null, etape: "RH_PLUS" }, orderBy: { creeLe: "asc" }, select: { id: true } }),
  ]);
  const fiches = [compte && `/comptes/${compte.id}`, besoin && `/besoins/${besoin.id}`, candidat && `/candidats/${candidat.id}`].filter((x): x is string => Boolean(x));
  const listes = ["/candidats", "/comptes", "/besoins", "/listes", "/challenges", "/administration/utilisateurs"];
  /** Les libellés des actions principales d'une page, balises retirées. */
  const principales = (html: string) =>
    [...html.matchAll(/<a[^>]*data-action-principale[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
  const deTrop: string[] = [];
  for (const adresse of [...fiches, ...listes]) {
    const page = await ouvrir(adresse, fondateur);
    if (principales(page.html).length > 1) deTrop.push(`${adresse} : ${principales(page.html).join(" / ")}`);
  }
  verifier("au plus une action principale par écran", deTrop.length === 0, deTrop.slice(0, 3).join(" ; "));
  const sansAction: string[] = [];
  for (const adresse of fiches) {
    const libelles = principales((await ouvrir(adresse, fondateur)).html);
    if (libelles.length !== 1 || /^Modifier$/i.test(libelles[0])) sansAction.push(`${adresse} : ${libelles.join(" / ") || "aucune"}`);
  }
  verifier(
    "les fiches compte, besoin et candidat ont leur action principale, et ce n'est pas « Modifier »",
    fiches.length > 0 && sansAction.length === 0,
    sansAction.join(" ; ") || `${fiches.length} fiche(s).`,
  );

  // LES ÉTATS VIDES (08/12/2026) : leur gros bouton mène à un écran qui
  // s'ouvre. On parcourt des fiches où la démo laisse des cartes vides
  // (préparation de rendez-vous, organigramme, besoins d'un prospect).
  const [comptes, contacts] = await Promise.all([
    db.compte.findMany({
      where: { archiveLe: null, OR: [{ contacts: { none: {} } }, { besoins: { none: {} } }, { compteParentId: null }] },
      orderBy: { creeLe: "asc" },
      take: 12,
      select: { id: true },
    }),
    db.contact.findMany({
      where: { archiveLe: null, anonymiseLe: null, OR: [{ compteId: null }, { managerId: null }] },
      orderBy: { creeLe: "asc" },
      take: 8,
      select: { id: true },
    }),
  ]);
  const pagesAVides = [
    ...comptes.flatMap((c) => [`/comptes/${c.id}`, `/comptes/${c.id}/preparation`]),
    ...contacts.map((c) => `/contacts/${c.id}`),
    "/taches",
    "/import",
    "/challenges",
  ];
  const boutons = new Map<string, string>();
  for (const adresse of pagesAVides) {
    const page = await ouvrir(adresse, fondateur);
    for (const m of page.html.matchAll(/<a[^>]*data-etat-vide-action[^>]*>/g)) {
      const cible = /href="([^"]+)"/.exec(m[0])?.[1]?.replace(/&amp;/g, "&");
      if (cible && !boutons.has(cible)) boutons.set(cible, adresse);
    }
  }
  const morts: string[] = [];
  for (const [cible, depuis] of boutons) {
    const page = await ouvrir(cible, fondateur);
    if (page.statut >= 400) morts.push(`${depuis} → ${cible} (${page.statut})`);
  }
  verifier(
    "le bouton d'un état vide ouvre un écran qui existe",
    boutons.size > 0 && morts.length === 0,
    morts.slice(0, 3).join(" ; ") || `${boutons.size} bouton(s) d'état vide suivi(s).`,
  );
}

/**
 * 46. L'administration regroupée (08/12/2026)
 *  - pour chaque habilitation livrée, CHACUNE des 30 pages d'administration
 *    qui lui était ouverte s'ouvre toujours (200), Synchronisations et À
 *    rapprocher comprises, par leur adresse, même connexions éteintes ;
 *  - chaque tuile visible est sur la page (section, réglages avancés ou lien
 *    secondaire), « Réglages avancés » est replié, « Import » est déplié ;
 *  - un Business Manager lit « Rien à administrer », sans bloc « À faire ».
 */
/**
 * LOT D — L'ONGLET ALERTES : chaque bouton mène à un écran qui existe, pour
 * un Business Manager comme pour un Founder ; et le Business Manager n'y lit
 * pas les indicateurs qualité.
 */
async function lesAlertesMenentALAction(utilisateurs: Personne[]) {
  titre("47. Onglet Alertes : chaque alerte mène à son action");
  const fondateur = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!fondateur || !bm) {
    verifier("un Founder et un Business Manager existent dans le jeu de démonstration", false);
    return;
  }
  for (const [qui, personne] of [["le Founder", fondateur], ["un Business Manager", bm]] as const) {
    const page = await ouvrir("/tableau-de-bord?onglet=alertes", personne);
    verifier(`${qui} ouvre l'onglet Alertes`, page.statut === 200, `Statut ${page.statut}.`);
    const liens = [
      ...new Set(
        page.html
          .split("data-alerte=")
          .slice(1)
          .map((morceau) => /href="([^"]+)"/.exec(morceau)?.[1]?.replace(/&amp;/g, "&"))
          .filter((href): href is string => Boolean(href)),
      ),
    ].slice(0, 20);
    const enPanne: string[] = [];
    for (const href of liens) {
      const cible = await ouvrir(href.split("#")[0], personne);
      if (cible.statut !== 200) enPanne.push(`${href} → ${cible.statut}`);
    }
    verifier(`chaque bouton de ${qui} ouvre un écran (${liens.length} essayé(s))`, enPanne.length === 0, enPanne.join(" ; "));
  }
  const bmPage = await ouvrir("/tableau-de-bord?onglet=alertes", bm);
  verifier("le Business Manager n'y lit pas les indicateurs qualité", !bmPage.texte.includes("Indicateurs qualité ISO 9001"));
}

async function laFicheBesoinLisible(utilisateurs: Personne[]) {
  titre("48. Fiche besoin : le bandeau, une ligne par candidat, les refusés en bas (lot I)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);
  const besoins = await db.besoin.findMany({
    orderBy: ORDRE_FIXE,
    where: { archiveLe: null, positionnements: { some: { archiveLe: null } } },
    select: { id: true, statut: true, positionnements: { where: { archiveLe: null }, select: { etape: true } } },
    take: 8,
  });
  verifier("au moins un besoin de la démonstration a des candidats (sinon ce contrôle ne prouve rien)", besoins.length > 0);
  for (const besoin of besoins) {
    const page = await ouvrir(`/besoins/${besoin.id}`, fondateur);
    const bandeau = page.html.indexOf("data-bandeau-besoin");
    const suivi = page.html.indexOf("data-suivi-candidats");
    verifier(
      `besoin ${besoin.id} : le bandeau (statut, phrase, TJM) vient avant le suivi des candidats`,
      page.statut === 200 && bandeau >= 0 && suivi > bandeau && page.html.includes(`data-statut-besoin="${besoin.statut}"`) && page.html.includes("data-phrase-statut"),
      `Statut ${page.statut}.`,
    );
    const etapes = [...page.html.matchAll(/data-positionnement="([A-Z_]+)"/g)].map((m) => m[1]);
    verifier(`besoin ${besoin.id} : une ligne par candidat`, etapes.length === besoin.positionnements.length, `${etapes.length} ligne(s) pour ${besoin.positionnements.length}.`);
    const premierRefus = etapes.indexOf("REFUSE");
    verifier(
      `besoin ${besoin.id} : les refusés sont en bas`,
      premierRefus === -1 || etapes.slice(premierRefus).every((e) => e === "REFUSE"),
      etapes.join(" → "),
    );
    verifier(`besoin ${besoin.id} : chaque ligne dit quand l'étape a été faite`, (page.html.match(/data-etape-faite/g) ?? []).length === etapes.length);
    verifier(`besoin ${besoin.id} : on n'y lit plus « Shooté »`, !page.texte.includes("Shooté"));
  }
}

async function lesCelebrations(utilisateurs: Personne[]) {
  titre("50. Célébrations du lot K : le son coupé par défaut, déposé par les Founders seulement");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!fondateur || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent dans le jeu de démonstration", false);

  // Le son se lit sur la fiche : on ne contrôle la case que chez qui ne l'a jamais allumé.
  const preference = await db.utilisateur.findUniqueOrThrow({ where: { id: bm.id }, select: { sonAnimations: true } });
  const profil = await ouvrir("/mon-profil", bm);
  const caseSon = profil.html.match(/<input[^>]*data-preference-son[^>]*>/)?.[0] ?? "";
  verifier("Mon profil propose « Jouer le son des célébrations »", profil.statut === 200 && caseSon !== "", `Statut ${profil.statut}.`);
  verifier(
    "la case du son suit la fiche — décochée tant qu'on ne l'a pas allumée",
    / checked(=""|\s|>|\/)/.test(caseSon) === preference.sonAnimations,
    caseSon,
  );

  const admin = await ouvrir("/administration/animations", fondateur);
  verifier("Administration › Animations a sa section « Sons » pour un Founder", admin.statut === 200 && admin.html.includes("data-sons-animations"), `Statut ${admin.statut}.`);
  const refuse = await ouvrir("/administration/animations", bm);
  verifier("un Business Manager n'y entre pas", refuse.statut === 404, `Statut ${refuse.statut}.`);
  const inconnu = await ouvrir("/animations/son/inexistant", fondateur);
  verifier("un son inconnu est introuvable", inconnu.statut === 404, `Statut ${inconnu.statut}.`);
}

/** Lit le flux des annonces jusqu'à son événement « curseur » (ou cinq secondes), puis le ferme. */
async function lireLeFluxDesAnnonces(personne: Personne, dernierVu?: string): Promise<{ statut: number; texte: string }> {
  const arret = new AbortController();
  const delai = setTimeout(() => arret.abort(), 5000);
  let texte = "";
  let statut = 0;
  try {
    const reponse = await fetch(`${BASE}/api/annonces`, {
      headers: { ...enTetesDe(personne, "mistral"), ...(dernierVu ? { "last-event-id": dernierVu } : {}) },
      signal: arret.signal,
    });
    statut = reponse.status;
    const lecteur = reponse.body?.getReader();
    const decodeur = new TextDecoder();
    while (lecteur && !texte.includes("event: curseur")) {
      const { value, done } = await lecteur.read();
      if (done) break;
      texte += decodeur.decode(value, { stream: true });
    }
  } catch {
    // Fermé par le délai : on garde ce qui a été lu.
  } finally {
    clearTimeout(delai);
    arret.abort();
  }
  return { statut, texte };
}

async function lesCelebrationsJusquAuClic(utilisateurs: Personne[]) {
  titre("51. Célébrations jusqu'au clic : le flux pose un curseur « t: », rejoue le R+ manqué, et l'ouverture se célèbre au premier R+");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);

  const neuf = await lireLeFluxDesAnnonces(fondateur);
  const curseur = neuf.texte.match(/id: (t:\d+)\nevent: curseur/)?.[1];
  verifier("le flux s'ouvre et pose un curseur « t: » à la connexion", neuf.statut === 200 && Boolean(curseur), neuf.texte.slice(0, 200));
  verifier("sans repère, rien n'est rejoué (le direct commence à la connexion)", !neuf.texte.includes("event: rplus") && !neuf.texte.includes("event: ouverture"));

  // Le jeu de démonstration ne date pas ses R+ (`etapeLe` vide) : on date le
  // premier d'il y a une minute — comme s'il était tombé pendant la veille —,
  // puis on rend la valeur d'avant (la base est jetable, `exigerBaseJetable`).
  const unRPlus = await db.positionnement.findFirst({
    where: { etape: "R_PLUS", archiveLe: null, supprimeLe: null },
    orderBy: ORDRE_FIXE,
    select: { id: true, etapeLe: true },
  });
  if (!unRPlus) return verifier("le jeu de démonstration a au moins un R+", false);
  const instant = Date.now() - 60_000;
  await db.positionnement.update({ where: { id: unRPlus.id }, data: { etapeLe: new Date(instant) } });
  try {
    const avant = await lireLeFluxDesAnnonces(fondateur, `t:${instant - 1}`);
    const posRPlus = avant.texte.indexOf(`"positionnementId":"${unRPlus.id}"`);
    verifier(
      "un curseur d'avant le R+ le rejoue, avant le nouveau curseur",
      posRPlus >= 0 && posRPlus < avant.texte.indexOf("event: curseur"),
      avant.texte.slice(0, 300),
    );
    // 08/12/2026 : le PREMIER R+ d'un client se célèbre en ouverture de compte,
    // et le D+ ne diffuse plus rien — même un curseur très ancien ne rejoue
    // aucune « ouverture » consignée au D+.
    const ligneRPlus = avant.texte.split("\n").find((ligne) => ligne.includes(`"positionnementId":"${unRPlus.id}"`)) ?? "";
    const annonce = JSON.parse(ligneRPlus.replace(/^data: /, "") || "{}") as { ouverture?: { compteId: string } | null };
    const mission = await db.mission.findUnique({ where: { positionnementId: unRPlus.id }, select: { id: true, compteId: true, compte: { select: { dejaClientAvantCrm: true } } } });
    const ouvreLeCompte = Boolean(
      mission &&
        !mission.compte.dejaClientAvantCrm &&
        // Une mission annulée avant démarrage ne compte pas : le compte reste « à ouvrir ».
        (await db.mission.count({
          where: { compteId: mission.compteId, id: { not: mission.id }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" }, creeLe: { lt: new Date(instant) } },
        })) === 0 &&
        (await db.ouvertureDeCompte.count({ where: { compteId: mission.compteId, ouvertLe: { lt: new Date(instant) } } })) === 0,
    );
    verifier(
      `l'annonce du R+ dit s'il ouvre le compte (${ouvreLeCompte ? "premier R+ du client" : "client déjà ouvert"})`,
      "ouverture" in annonce && (ouvreLeCompte ? annonce.ouverture?.compteId === mission?.compteId : annonce.ouverture === null),
      ligneRPlus.slice(0, 300),
    );
    const ancien = await lireLeFluxDesAnnonces(fondateur, `t:${Date.UTC(2000, 0, 1)}`);
    verifier("aucune ouverture consignée au D+ n'est rejouée, même depuis l'an 2000", ancien.statut === 200 && !ancien.texte.includes("event: ouverture"));
    const apres = await lireLeFluxDesAnnonces(fondateur, `t:${instant + 20_000}`);
    verifier(
      "un curseur d'après ne le rejoue pas",
      apres.statut === 200 && apres.texte.includes("event: curseur") && !apres.texte.includes(`"positionnementId":"${unRPlus.id}"`),
      apres.texte.slice(0, 300),
    );
  } finally {
    await db.positionnement.update({ where: { id: unRPlus.id }, data: { etapeLe: unRPlus.etapeLe } });
  }
}

/**
 * 52. AUCUN CHIFFRE FINANCIER DANS LES MISSIONS (décision de Louis du
 * 10/12/2026, qui remplace « la finance des missions est aux Founders ») :
 * ni bandeau de CA ou de marge, ni coût ni marge sur la fiche mission, ni
 * « CA du mois » sur la fiche compte, ni coût calculé sur la fiche
 * consultant — POUR TOUT LE MONDE, Founders compris. Le TJM vendu reste, et
 * « Missions en cours ». Les HNO (une saisie, pas un agrégat) restent aux
 * Founders. La finance vit dans Finance et Direction.
 */
async function laFinanceDesMissionsAuxFounders(utilisateurs: Personne[]) {
  titre("52. Missions : aucun CA, aucune marge, aucun coût, pour personne ; le TJM vendu reste");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const managers = new Set(utilisateurs.filter((u) => u.habilitation === "MANAGER").map((u) => u.id));
  const mission = await db.mission.findFirst({
    where: { archiveLe: null, supprimeLe: null, statut: "EN_COURS", proprietaireId: { in: [...managers] } },
    orderBy: ORDRE_FIXE,
    select: { id: true, compteId: true, candidatId: true, tjmVendu: true, proprietaireId: true },
  });
  const bm = utilisateurs.find((u) => u.id === mission?.proprietaireId);
  if (!fondateur || !mission || !bm) return verifier("une mission en cours portée par un Business Manager existe dans le jeu de démonstration", false);

  for (const [qui, lecteur] of [["le Business Manager", bm], ["un Founder", fondateur]] as const) {
    const liste = await ouvrir("/missions?statut=EN_COURS&portee=groupe", lecteur);
    verifier(`liste des missions pour ${qui} : « Missions en cours » et le TJM vendu`, liste.statut === 200 && liste.texte.includes("Missions en cours") && liste.texte.includes("TJM vendu"), `Statut ${liste.statut}.`);
    verifier(
      `liste des missions pour ${qui} : ni « Chiffre d'affaires » ni « Marge »`,
      !liste.texte.includes("Chiffre d'affaires") && !/\nMarge\n/.test(liste.texte) && !/marge \d/i.test(liste.texte),
    );
    const fiche = await ouvrir(`/missions/${mission.id}`, lecteur);
    verifier(
      `fiche mission pour ${qui} : le TJM vendu, ni coût ni marge affichés`,
      fiche.statut === 200 && fiche.texte.includes("TJM vendu") && !/\nMarge\n/.test(fiche.texte) && !fiche.html.includes("data-marge-mission"),
      `Statut ${fiche.statut}.`,
    );
    const compte = await ouvrir(`/comptes/${mission.compteId}`, lecteur);
    verifier(`fiche compte pour ${qui} : plus de « CA du mois »`, compte.statut === 200 && !compte.texte.includes("CA du mois") && !/marge \d/i.test(compte.texte), `Statut ${compte.statut}.`);
    const consultant = await ouvrir(`/consultants/${mission.candidatId}`, lecteur);
    verifier(
      `fiche consultant pour ${qui} : ni coût calculé ni marge par mission`,
      consultant.statut === 200 && !consultant.texte.includes("Coût journalier calculé") && !/marge \d/i.test(consultant.texte),
      `Statut ${consultant.statut}.`,
    );
  }
  const ficheBm = await ouvrir(`/missions/${mission.id}`, bm);
  const ficheFondateur = await ouvrir(`/missions/${mission.id}`, fondateur);
  verifier(
    "les HNO (une saisie) restent aux Founders, jamais au Business Manager",
    !ficheBm.html.includes("Ajouter des HNO") && ficheFondateur.html.includes("Ajouter des HNO"),
  );
}

/**
 * 53. MODE APPEL — TOUT SAVOIR AVANT DE COMPOSER (08/12/2026) : tentatives,
 * trois derniers échanges et dernier échange du compte, AVANT le numéro ; et
 * un contact client ne s'appelle qu'avec « Clients seulement ».
 */
/**
 * 54. LE TABLEAU DE BORD PAR PERSONNE (09/12/2026).
 *
 * Pour chaque lecteur : le bloc Business s'affiche ; le bloc Recrutement
 * s'affiche dès qu'il porte `RECRUTEMENT_VOIR` (le défaut : il n'apparaissait
 * pas en recette) ; « Mon équipe » ne liste que sa cascade — tout le monde
 * pour un périmètre total —, n'existe pas sans n-1, et sa ligne « Total
 * équipe » est la SOMME EXACTE des lignes, colonne par colonne. Un clic sur
 * une ligne ouvre le tableau de bord de cette personne seule.
 */
/**
 * 55. Créer un candidat, c'est le sourcing éclair (09/12/2026, décision de
 * Louis) : l'ancienne adresse redirige, le bouton principal de la page
 * Candidats et le tableau de bord y mènent, et un besoin d'origine n'est
 * repris que s'il se lit dans le périmètre — sinon il est ignoré, sans rien
 * dire de lui.
 */
async function laCreationParLeSourcing(utilisateurs: Personne[]) {
  titre("55. « + Nouveau candidat » ouvre le sourcing éclair, et propose le besoin d'origine");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER pour ouvrir les écrans", false, "Aucun dans la démo.");
    return;
  }
  const ancienne = await fetch(`${BASE}/candidats/nouveau`, { headers: enTetesDe(fondateur, "mistral"), redirect: "manual" });
  verifier(
    "/candidats/nouveau redirige vers le sourcing éclair",
    ancienne.status >= 300 && ancienne.status < 400 && (ancienne.headers.get("location") ?? "").endsWith("/candidats/sourcing"),
    `Statut ${ancienne.status}, vers ${ancienne.headers.get("location")}.`,
  );

  const liste = await ouvrir("/candidats", fondateur);
  const principale = liste.html.match(/<a[^>]*data-action-principale[^>]*>/)?.[0] ?? "";
  verifier(
    "page Candidats : l'action principale « Nouveau candidat » mène au sourcing éclair",
    principale.includes('href="/candidats/sourcing"') && fragment(liste.texte, "Nouveau candidat").length > 0,
    `Action principale : ${principale || "aucune"}.`,
  );
  verifier(
    "page Candidats : plus aucun lien vers l'ancien formulaire",
    !liste.html.includes('href="/candidats/nouveau"'),
    "Un lien vers /candidats/nouveau reste.",
  );

  const tableau = await ouvrir("/tableau-de-bord?onglet=activite", fondateur);
  // 09/12/2026 (décision de Louis) : plus de « Nouveau candidat » sur le
  // tableau de bord — il reste sur la page Candidats et dans la bulle.
  verifier(
    "tableau de bord : plus de « Nouveau candidat »",
    tableau.statut === 200 &&
      !tableau.html.includes("data-nouveau-candidat-tableau") &&
      fragment(tableau.texte, "Recrutement ·").length > 0 &&
      !fragment(tableau.texte, "Recrutement ·", "Mon équipe").includes("Nouveau candidat"),
    "Le tableau de bord mène encore au sourcing.",
  );

  const page = await ouvrir("/candidats/sourcing", fondateur);
  verifier(
    "le sourcing s'intitule « Nouveau candidat » et accepte un lien LinkedIn",
    page.statut === 200 && page.texte.includes("Nouveau candidat") && page.texte.includes("colle un lien LinkedIn"),
    `Statut ${page.statut}.`,
  );

  // LE BESOIN D'ORIGINE, DANS LES DEUX SENS : un besoin actif que le
  // fondateur voit est repris ; le même, ouvert par quelqu'un qui ne le voit
  // pas, est ignoré.
  const besoins = await db.besoin.findMany({
    orderBy: ORDRE_FIXE,
    where: { archiveLe: null, supprimeLe: null, statut: { in: ["OUVERT", "SHOOTE", "RT"] } },
    select: { id: true, titre: true, proprietaireId: true },
    take: 40,
  });
  const besoin = besoins[0];
  if (!besoin) {
    verifier("un besoin actif dans la démo", false, "Aucun.");
    return;
  }
  const avecBesoin = await ouvrir(`/candidats/sourcing?besoin=${besoin.id}`, fondateur);
  verifier(
    `besoin « ${besoin.titre} » repris pour qui le voit`,
    avecBesoin.html.includes(`data-besoin-origine="${besoin.id}"`),
    "Le bandeau du besoin d'origine manque.",
  );
  const fiche = await ouvrir(`/besoins/${besoin.id}`, fondateur);
  verifier(
    "fiche besoin : « Nouveau candidat » part avec ce besoin",
    fiche.html.includes(`href="/candidats/sourcing?besoin=${besoin.id}"`),
    "Le lien vers le sourcing avec le besoin manque.",
  );

  let eprouve = false;
  for (const autre of utilisateurs.filter((u) => u.habilitation === "MANAGER")) {
    const voit = await ouvrir(`/besoins/${besoin.id}`, autre);
    if (voit.statut === 200 && !voit.texte.includes("introuvable")) continue;
    const page = await ouvrir(`/candidats/sourcing?besoin=${besoin.id}`, autre);
    verifier(
      `${autre.prenom}, qui ne voit pas ce besoin : il est ignoré, le sourcing s'ouvre`,
      page.statut === 200 && !page.html.includes("data-besoin-origine") && !page.texte.includes(besoin.titre),
      "Le besoin d'un autre périmètre est repris, ou son titre fuit.",
    );
    eprouve = true;
    break;
  }
  verifier("au moins un lecteur hors du périmètre du besoin éprouvé", eprouve, "Aucun Business Manager sans accès trouvé.");
}

/**
 * 56. RECRUTEMENT : QUI A SOURCÉ, D'OÙ VIENT LE CANDIDAT (09/12/2026). Des
 * invariants, jamais des valeurs : le filtre « Sourcé par » ne rend que les
 * fiches de cette personne (et pas celles d'une autre), le sourcing propose
 * les sources ACTIVES en puces (jamais « Job board »), la page
 * d'administration s'ouvre aux Founders et à eux seuls, et la ligne Total
 * de « Par source » retombe sur la carte « Candidats sourcés ».
 */
async function leSourcingParPersonneEtParSource(utilisateurs: Personne[]) {
  titre("56. Recrutement : « Sourcé par », la source détaillée et le tableau « Par source »");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER pour ouvrir les écrans", false, "Aucun dans la démo.");
    return;
  }

  // Le sourcing : les puces des sources actives, sans « Job board ».
  const sourcing = await ouvrir("/candidats/sourcing", fondateur);
  const actives = await db.sourceCandidat.findMany({ orderBy: { ordre: "asc" }, where: { archiveLe: null }, select: { code: true } });
  // Les puces ne s'affichent qu'après la recherche (rendu côté navigateur) :
  // on lit les sources que le serveur transmet à l'écran (`valeur` de chaque
  // option, dans les données de la page).
  const proposee = (code: string) => new RegExp(`valeur\\\\?"\\s*:\\s*\\\\?"${code}\\\\?"`).test(sourcing.html);
  const manquantes = actives.filter((source) => !proposee(source.code)).map((source) => source.code);
  verifier(
    "le sourcing propose les sources actives de l'administration",
    sourcing.statut === 200 && actives.length > 0 && manquantes.length === 0,
    `${actives.length} source(s) active(s), manquantes : ${manquantes.join(", ") || "aucune"}.`,
  );
  verifier("« Job board » (archivé) n'est plus proposé", !proposee("JOBBOARD"), "« Job board » est proposé.");

  // Le filtre « Sourcé par », dans les deux sens.
  const parPersonne = await db.candidat.groupBy({
    by: ["sourceParId"],
    where: { archiveLe: null, supprimeLe: null, sourceParId: { not: null } },
    _count: { _all: true },
    orderBy: { sourceParId: "asc" },
  });
  if (parPersonne.length === 0) {
    verifier("des candidats avec « Sourcé par » dans la démo", false, "Aucun.");
  }
  const lus = new Set<string>();
  for (const { sourceParId } of parPersonne.slice(0, 2)) {
    const page = await ouvrir(`/candidats?statut=TOUS&agence=TOUS&sourcePar=${sourceParId}`, fondateur);
    const valeurs = [...page.html.matchAll(/data-source-par="([^"]*)"/g)].map((m) => m[1]);
    verifier(
      `filtre « Sourcé par » : seules les fiches de cette personne (${valeurs.length})`,
      page.statut === 200 && valeurs.length > 0 && valeurs.every((v) => v === sourceParId),
      `Valeurs lues : ${[...new Set(valeurs)].join(", ") || "aucune"}.`,
    );
    for (const valeur of valeurs) lus.add(valeur);
  }
  if (parPersonne.length > 1) verifier("deux personnes, deux listes distinctes", lus.size === 2, `${lus.size} personne(s) lue(s).`);

  // La fiche dit qui a sourcé, et qui a coopté.
  const coopte = await db.candidat.findFirst({
    orderBy: ORDRE_FIXE,
    where: { source: "COOPTATION", coopteParNom: { not: null }, archiveLe: null, supprimeLe: null },
    select: { id: true, coopteParNom: true, sourceParId: true },
  });
  if (coopte) {
    const fiche = await ouvrir(`/candidats/${coopte.id}`, fondateur);
    verifier(
      "fiche candidat : « Sourcé par » et « Coopté par »",
      fiche.html.includes(`data-source-par="${coopte.sourceParId ?? ""}"`) && fiche.texte.includes(coopte.coopteParNom ?? "—"),
      "La fiche ne dit pas qui a sourcé ou coopté.",
    );
  }

  // L'administration : aux Founders, et à eux seuls.
  const admin = await ouvrir("/administration/sources-candidat", fondateur);
  verifier("Administration › Sources des candidats s'ouvre au COSMIC FOUNDER", admin.statut === 200 && admin.html.includes("data-ajouter-source"), `Statut ${admin.statut}.`);
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (bm) {
    const refus = await ouvrir("/administration/sources-candidat", bm);
    verifier("… et pas à un Business Manager", refus.statut === 404 || !refus.html.includes("data-ajouter-source"), `Statut ${refus.statut}.`);
  }

  // 10/12/2026 (décision de Louis) : « Par source » et « Par origine »
  // QUITTENT le tableau de bord pour la page Indicateurs qualité, où le total
  // des sourcés compte les candidats créés dans le mois (« Sourcé par »).
  const tableau = await ouvrir("/tableau-de-bord?onglet=activite", fondateur);
  verifier(
    "tableau de bord : ni « Par source » ni « Par origine »",
    tableau.statut === 200 && !tableau.html.includes("data-tableau-par-source") && !tableau.html.includes("data-tableau-par-origine"),
    "Un des deux tableaux est encore sur le tableau de bord.",
  );
  const maintenant = new Date();
  const mois = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
  const qualite = await ouvrir(`/qualite/indicateurs?societe=groupe&mois=${mois}`, fondateur);
  const total = qualite.html.match(/<tr[^>]*data-total-par-source[^>]*>[\s\S]*?data-indicateur="SOURCE"[^>]*data-realise="(\d+)"/)?.[1];
  const debutMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
  const sources = await db.candidat.count({
    where: { sourceParId: { not: null }, creeLe: { gte: debutMois, lte: maintenant }, supprimeLe: null },
  });
  verifier(
    "Indicateurs qualité : « Par origine » et « Par source » s'affichent",
    qualite.statut === 200 && qualite.html.includes("data-tableau-par-source") && qualite.html.includes("data-tableau-par-origine"),
    `Statut ${qualite.statut}.`,
  );
  verifier(
    "…et le total des sourcés du mois retombe sur les candidats créés dans le mois",
    total !== undefined && Number(total) <= sources && (sources === 0 || Number(total) > 0),
    `Total ${total ?? "absent"}, candidats sourcés en base ${sources}.`,
  );
  if (bm) {
    const refus = await ouvrir(`/qualite/indicateurs?mois=${mois}`, bm);
    verifier("…et un Business Manager ne les voit pas", !refus.html.includes("data-tableau-par-source"), `Statut ${refus.statut}.`);
  }
}

/**
 * 57. UN TABLEAU DE BORD PROPRE ET LISIBLE (décision de Louis du 09/12/2026).
 * Des invariants : chaque carte d'activité s'ouvre en détail (le tiroir),
 * plus aucun bloc « Détail de la case » en bas ; le bloc Recrutement dit
 * « Candidats en RT », « Candidats R+ », « RH+ » et jamais « D+ » ; « Mon
 * équipe » a sa bascule Business | Recrutement, huit colonnes au plus et
 * aucun défilement de côté.
 */
async function leModeAppelSimple(utilisateurs: Personne[]) {
  titre("58. Mode appel simple : trois filtres visibles, la liste à gauche, la carte à droite, l'ordre d'appel");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!bm) return verifier("un Business Manager existe dans le jeu de démonstration", false);
  const societes = await db.utilisateurSociete.findMany({ orderBy: { societeCode: "asc" }, where: { utilisateurId: bm.id }, select: { societeCode: true } });
  const societe = societes.map((s) => s.societeCode).find((c) => c !== "groupe") ?? "mistral";
  const marque = `Simple${Date.now().toString(36)}`;
  // Deux comptes : la relance du jour est chez le SECOND par l'alphabet, pour
  // qu'un ordre regroupé par entreprise la fasse passer derrière.
  const a = await db.compte.create({ data: { nom: `Aaa ${marque}`, entite: societe, proprietaireId: bm.id } });
  const b = await db.compte.create({ data: { nom: `Bbb ${marque}`, entite: societe, proprietaireId: bm.id } });
  const contact = (prenom: string, compteId: string, extra: Record<string, unknown> = {}) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId, entite: societe, proprietaireId: bm.id, telephone: numeroDeControle(), ...extra, societes: { create: [{ societeCode: societe }] } },
    });
  const neuf = await contact("Nina", a.id);
  const relance = await contact("Rémi", b.id, { statut: "NRP" });
  const essaye = await contact("Eva", b.id, { statut: "NRP", dernierContactLe: new Date(Date.now() - 5 * 86_400_000) });
  const tache = await db.tache.create({ data: { titre: "Rappeler", echeanceLe: new Date(), contactId: relance.id, assigneAId: bm.id } });
  const appel = await db.activite.create({
    data: { type: "APPEL", sujet: "Appel", issueAppel: "REPONDEUR", contactId: essaye.id, auteurId: bm.id, dateActivite: new Date() },
  });
  try {
    // La session commence APRÈS l'appel d'Eva : elle reste grisée quand même.
    const depuis = encodeURIComponent(new Date(Date.now() + 1000).toISOString());
    const tous = await ouvrir(`/prospection/appel?statut=TOUS&q=${marque}&depuis=${depuis}`, bm, societe);
    verifier("le Mode appel s'ouvre", tous.statut === 200, `Statut ${tous.statut}.`);

    // Trois filtres visibles, le reste replié.
    const avantPlus = tous.html.slice(0, tous.html.indexOf("data-plus-de-filtres"));
    verifier("« Liste », « À appeler » et la recherche sont visibles", /aria-label="Liste de prospection"/.test(avantPlus) && avantPlus.includes("data-filtre-a-appeler") && avantPlus.includes("data-recherche-appel"));
    for (const libelle of ["Aujourd&#x27;hui", "À relancer", "Tous"]) {
      verifier(`« À appeler » propose « ${libelle.replace("&#x27;", "'")} »`, avantPlus.includes(`>${libelle}<`));
    }
    const plus = tous.html.slice(tous.html.indexOf("data-plus-de-filtres"));
    verifier("« Plus de filtres » est replié, et range les autres critères", /<details(?![^>]*\sopen)[^>]*data-plus-de-filtres/.test(tous.html) && plus.includes("Métier") && plus.includes("Suivis par"));
    verifier("l'ancienne colonne des comptes a disparu", !tous.texte.includes("Comptes de la session"));

    // La liste : une ligne par personne, l'ordre d'appel, l'appelé du jour en fin et grisé.
    const lignes = [...tous.html.matchAll(/data-ligne-appel="([^"]+)"/g)].map((m) => m[1]);
    verifier(
      "l'ordre : relance du jour, jamais appelé, puis l'appelé du jour — quelle que soit l'entreprise",
      lignes.join(",") === [relance.id, neuf.id, essaye.id].join(","),
      `Ordre lu : ${lignes.map((id) => [relance.id, neuf.id, essaye.id].indexOf(id)).join(", ")}.`,
    );
    verifier("l'appelé du jour est marqué avec son résultat", new RegExp(`data-ligne-appel="${essaye.id}"[^>]*data-appele-aujourdhui="REPONDEUR"`).test(tous.html));
    verifier("la ligne en cours est surlignée", new RegExp(`data-ligne-appel="${relance.id}"[^>]*data-en-cours`).test(tous.html));
    verifier("la carte porte les résultats en un clic et le téléphone", tous.html.includes("data-carte-appel") && tous.html.includes('data-issue="NRP"') && tous.html.includes("data-telephone-appel"));
    verifier("deux parties qui défilent seules", tous.html.includes("data-mode-appel-deux-parties") && tous.html.includes("data-defilement-liste"));

    // « Aujourd'hui » : la relance du jour et le jamais appelé, pas Eva.
    const aujourdhui = await ouvrir(`/prospection/appel?q=${marque}&depuis=${depuis}`, bm, societe);
    const restants = [...aujourdhui.html.matchAll(/data-ligne-appel="([^"]+)"(?![^>]*data-appele-aujourdhui)/g)].map((m) => m[1]);
    verifier("« Aujourd'hui » : la relance du jour puis le jamais appelé", restants.join(",") === [relance.id, neuf.id].join(","), `${restants.length} restants.`);

    // Un ancien lien « À rappeler » s'ouvre sur « À relancer ».
    const ancien = await ouvrir(`/prospection/appel?statut=A_RAPPELER&q=${marque}&depuis=${depuis}`, bm, societe);
    verifier("un ancien lien « À rappeler » s'ouvre sur « À relancer »", /data-statut="A_RELANCER"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-statut="A_RELANCER"/.test(ancien.html));

    // Une liste qui n'existe plus ne filtre pas en silence.
    const perdue = await ouvrir(`/prospection/appel?statut=TOUS&liste=listeDisparue&q=${marque}&depuis=${depuis}`, bm, societe);
    verifier("une liste disparue n'efface pas la session", (perdue.html.match(/data-ligne-appel="/g) ?? []).length === 3);
  } finally {
    const maintenant = new Date();
    await db.activite.updateMany({ where: { id: appel.id }, data: { archiveLe: maintenant } });
    await db.tache.updateMany({ where: { id: tache.id }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [neuf.id, relance.id, essaye.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { archiveLe: maintenant } });
  }
}

async function leModeAppelSuitEtDitCeQuIlCache(utilisateurs: Personne[]) {
  titre("59. Mode appel : « Tous » par défaut, la colonne Relance ne dit qu'une date, ce qui est caché se dit, les réservés aux Founders");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  const fondateur = utilisateurs.find((u) => u.habilitation === "FOUNDER") ?? utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!bm || !fondateur) return verifier("un Business Manager et un Founder existent dans le jeu de démonstration", false);
  const societes = await db.utilisateurSociete.findMany({ orderBy: { societeCode: "asc" }, where: { utilisateurId: bm.id }, select: { societeCode: true } });
  const societe = societes.map((s) => s.societeCode).find((c) => c !== "groupe") ?? "mistral";
  const collegue = await db.utilisateur.findFirst({
    orderBy: { id: "asc" },
    where: { actif: true, id: { notIn: [bm.id, fondateur.id] }, societes: { some: { societeCode: societe } } },
    select: { id: true, prenom: true },
  });
  if (!collegue) return verifier("un collègue de la même société existe dans le jeu de démonstration", false);
  const marque = `Suivant${Date.now().toString(36)}`;
  // Un compte LIBRE (sans porteur) : ses contacts libres sont à tous (règle 17).
  const libre = await db.compte.create({ data: { nom: `Libre ${marque}`, entite: societe } });
  const client = await db.compte.create({ data: { nom: `Client ${marque}`, entite: societe, proprietaireId: bm.id, dejaClientAvantCrm: true } });
  const contact = (prenom: string, compteId: string, extra: Record<string, unknown> = {}) =>
    db.contact.create({ data: { prenom, nom: marque, compteId, entite: societe, telephone: numeroDeControle(), ...extra, societes: { create: [{ societeCode: societe }] } } });
  const premier = await contact("Paula", libre.id);
  const second = await contact("Simon", libre.id);
  const troisieme = await contact("Tina", libre.id, { statut: "NRP" });
  const reserve = await contact("Rita", libre.id);
  const sansNumero = await contact("Nils", libre.id, { telephone: null });
  const chezLeClient = await contact("Cora", client.id, { proprietaireId: bm.id });
  const activites = await Promise.all([
    // Un appel décroché par un collègue réserve Rita (règle 54).
    db.activite.create({ data: { type: "APPEL", sujet: "Appel", contactId: reserve.id, auteurId: collegue.id, dateActivite: new Date(Date.now() - 86_400_000) } }),
    // Un « ne répond pas » SANS relance : la colonne Relance reste vide.
    db.activite.create({ data: { type: "APPEL", sujet: "Appel", issueAppel: "NRP", contactId: troisieme.id, auteurId: bm.id, dateActivite: new Date(Date.now() - 3 * 86_400_000) } }),
  ]);
  try {
    const accueil = await ouvrir("/comptes", bm, societe);
    verifier("le menu ouvre le Mode appel sans « Mes contacts » imposé", accueil.html.includes('href="/prospection/appel"') && !accueil.html.includes("/prospection/appel?porteur="),
      `Statut ${accueil.statut} ; liens : ${[...accueil.html.matchAll(/href="([^"]*prospection\/appel[^"]*)"/g)].map((m) => m[1]).slice(0, 4).join(" ")}`,
    );

    const depuis = encodeURIComponent(new Date(Date.now() + 1000).toISOString());
    const page = await ouvrir(`/prospection/appel?q=${marque}&depuis=${depuis}`, bm, societe);
    verifier("le Mode appel s'ouvre", page.statut === 200, `Statut ${page.statut}.`);
    verifier("« À appeler » vaut « Tous » par défaut", /data-statut="TOUS"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-statut="TOUS"/.test(page.html));
    const lignes = [...page.html.matchAll(/data-ligne-appel="([^"]+)"/g)].map((m) => m[1]);
    verifier("les trois appelables sont dans la liste, pas un seul", [premier.id, second.id, troisieme.id].every((id) => lignes.includes(id)), `${lignes.length} lignes.`);
    verifier("un Business Manager ne voit ni le client, ni le réservé par un collègue", !lignes.includes(chezLeClient.id) && !lignes.includes(reserve.id));
    verifier("…ni le contact sans numéro", !lignes.includes(sansNumero.id));

    const cellules = [...page.html.matchAll(/data-colonne-relance="">([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    verifier(
      "la colonne Relance ne dit qu'une date, ou rien",
      cellules.length === lignes.length && cellules.every((c) => c === "" || c === "Aujourd&#x27;hui" || /^\d{2}\/\d{2}$/.test(c)),
      cellules.filter((c) => c && !/^\d{2}\/\d{2}$/.test(c)).join(" | "),
    );

    const ligneCache = fragment(page.texte.replace(/\s+/g, " "), "non affiché", "Contact").replace(/\s+/g, " ");
    verifier("la ligne « non affichés » est là", page.html.includes("data-non-affiches="), ligneCache.slice(0, 200));
    verifier("…elle nomme le client, la réservation et son auteur", page.html.includes('data-motif-non-affiche="CLIENTS"') && page.html.includes('data-motif-non-affiche="RESERVES"') && page.texte.includes(`réservé par ${collegue.prenom}`));
    verifier("…et « sans téléphone » mène aux contacts à compléter", page.html.includes('data-motif-non-affiche="SANS_TELEPHONE"') && page.html.includes("/comptes?onglet=contacts&amp;telephone=sans"));
    const aCompleter = await ouvrir(`/comptes?onglet=contacts&telephone=sans&q=${marque}`, bm, societe);
    verifier("Comptes & contacts liste le contact sans numéro, pas les autres", aCompleter.html.includes(`/contacts/${sansNumero.id}`) && !aCompleter.html.includes(`/contacts/${premier.id}`),
      `Statut ${aCompleter.statut} ; Nils ${aCompleter.html.includes(sansNumero.id)}, Paula ${aCompleter.html.includes(premier.id)} ; ${fragment(aCompleter.texte, "Contacts").slice(0, 300).replace(/\s+/g, " ")}`);

    const vueFondateur = await ouvrir(`/prospection/appel?q=${marque}&depuis=${depuis}`, fondateur, societe);
    const lignesFondateur = [...vueFondateur.html.matchAll(/data-ligne-appel="([^"]+)"/g)].map((m) => m[1]);
    verifier("un Founder voit le contact réservé, badge au nom de qui le suit", lignesFondateur.includes(reserve.id) && vueFondateur.html.includes("data-reserve-par="));
    verifier("…mais jamais le client sans le filtre", !lignesFondateur.includes(chezLeClient.id));
  } finally {
    const maintenant = new Date();
    await db.activite.updateMany({ where: { id: { in: activites.map((a) => a.id) } }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [premier.id, second.id, troisieme.id, reserve.id, sansNumero.id, chezLeClient.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [libre.id, client.id] } }, data: { archiveLe: maintenant } });
  }
}

async function lesDocumentsOntUnSignataire(utilisateurs: Personne[]) {
  titre("60. Documents générés : la délégation de signature se règle dans l'organigramme, la fiche besoin offre ses passages, l'ordre de mission dit qui signe");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent dans le jeu de démonstration", false);
  const organigramme = await ouvrir("/administration/organigramme", cosmic);
  verifier("l'organigramme offre la délégation de signature", organigramme.statut === 200 && organigramme.html.includes("data-delegation-signature"), `Statut ${organigramme.statut}.`);

  const besoin = await db.besoin.findFirst({
    orderBy: { id: "asc" },
    where: { proprietaireId: { not: null }, archiveLe: null, supprimeLe: null, proprietaire: { actif: true } },
    select: { id: true, entite: true, proprietaire: { select: { id: true } } },
  });
  const porteur = besoin ? utilisateurs.find((u) => u.id === besoin.proprietaire?.id) : undefined;
  verifier("un besoin actif et son porteur existent dans le jeu de démonstration", Boolean(besoin && porteur));
  if (besoin && porteur) {
    const fiche = await ouvrir(`/besoins/${besoin.id}`, porteur, besoin.entite);
    verifier("la fiche besoin offre les passages de la PTF et de l'ordre de mission à son porteur", fiche.statut === 200 && fiche.html.includes("data-redaction-besoin"), `Statut ${fiche.statut}.`);
    const etranger = utilisateurs.find((u) => u.id !== porteur.id && u.habilitation === "MANAGER");
    if (etranger) {
      const vue = await ouvrir(`/besoins/${besoin.id}`, etranger, besoin.entite);
      verifier("…et pas de bouton d'écriture à qui ne peut pas modifier le besoin", !vue.html.includes("data-rediger-claude") && !vue.html.includes("data-redaction-edition"));
    }
  }

  const freelance = await db.mission.findFirst({
    orderBy: { id: "asc" },
    where: { archiveLe: null, supprimeLe: null, candidat: { typeContrat: "FREELANCE" } },
    select: { id: true, entite: true },
  });
  if (freelance) {
    const page = await ouvrir(`/missions/${freelance.id}`, cosmic, freelance.entite);
    verifier("la mission d'un freelance ne propose pas d'ordre de mission", page.statut === 200 && !page.texte.includes("Générer l'ordre de mission"), `Statut ${page.statut}.`);
  }
}

async function leTableauDeBordLisible(utilisateurs: Personne[]) {
  titre("57. Tableau de bord lisible : tiroir de détail, vocabulaire du recrutement, « Mon équipe » sans défilement");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) {
    verifier("un COSMIC FOUNDER pour ouvrir les écrans", false, "Aucun dans la démo.");
    return;
  }
  const page = await ouvrir("/tableau-de-bord?onglet=activite", fondateur);
  verifier("le tableau de bord s'ouvre", page.statut === 200, `Statut ${page.statut}.`);

  const ouvrables = [...page.html.matchAll(/data-ouvre-detail="([^"]+)"/g)].map((m) => m[1]);
  for (const attendu of ["BUSINESS:P_PLUS", "BUSINESS:RT", "BUSINESS:D_PLUS", "RECRUTEMENT:SOURCE", "RECRUTEMENT:RH_PLUS"]) {
    verifier(`la carte ${attendu} s'ouvre en détail`, ouvrables.includes(attendu), `Ouvrables : ${ouvrables.slice(0, 12).join(", ")}…`);
  }
  verifier("les ETP n'ouvrent rien (un stock)", !ouvrables.includes("BUSINESS:ETP"), "La carte ETP s'ouvre.");
  verifier("plus de bloc « Détail de la case » en bas de page", !page.texte.includes("Détail de la case"), "Le bloc est encore là.");

  const recrutement = fragment(page.texte, "Recrutement ·", "Mon équipe");
  verifier(
    "bloc Recrutement : « Candidats en RT », « Candidats R+ », « RH+ »",
    ["Candidats en RT", "Candidats R+", "RH+"].every((mot) => recrutement.includes(mot)),
    `Lu : ${recrutement.slice(0, 200)}`,
  );
  verifier("bloc Recrutement : jamais « D+ »", recrutement.length > 0 && !/(^|[^H])D\+/.test(recrutement), "« D+ » apparaît dans le recrutement.");
  const business = fragment(page.texte, "Business ·", "Recrutement ·");
  verifier("bloc Business : garde RT, R+, D+", ["RT", "R+", "D+"].every((mot) => business.includes(mot)), "Un libellé business manque.");

  // La carte n'est pas forcément une <section> : on part de son attribut.
  const debut = page.html.search(/<[a-z]+[^>]*data-tableau-equipe/);
  const equipe = debut < 0 ? "" : (page.html.slice(debut).match(/^[\s\S]*?<\/table>/)?.[0] ?? "");
  if (!equipe) {
    verifier("« Mon équipe » affiché pour le COSMIC FOUNDER", false, "Le tableau manque.");
    return;
  }
  const entetes = (equipe.match(/<thead[\s\S]*?<\/thead>/)?.[0].match(/<th\b/g) ?? []).length;
  verifier("« Mon équipe » : huit colonnes au plus (le nom et sept chiffres)", entetes > 1 && entetes <= 8, `${entetes} colonnes.`);
  verifier(
    "« Mon équipe » : la bascule Business | Recrutement",
    equipe.includes('data-vue="BUSINESS"') && equipe.includes('data-vue="RECRUTEMENT"'),
    "La bascule manque.",
  );
  verifier("« Mon équipe » : aucun défilement de côté", !equipe.includes("overflow-x-auto") && !equipe.includes("min-w-max"), "Le tableau défile encore.");
  verifier("« Mon équipe » : chaque case de personne s'ouvre en détail", /data-ouvre-detail="BUSINESS:[A-Z_]+:[^"]+"/.test(equipe), "Aucune case ouvrable.");
}

async function leTableauDeBordParPersonne(utilisateurs: Personne[]) {
  titre("54. Tableau de bord par personne : Business, Recrutement, « Mon équipe » et son total");
  const fiches = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      responsableId: true,
      horsPilotageCommercial: true,
      habilitation: { select: { code: true, permissions: { select: { permission: true } } } },
    },
  });
  // Un profil hors pilotage commercial (CFO, CTO…) n'a jamais de ligne (11/12/2026).
  const horsPilotage = new Set(fiches.filter((f) => f.horsPilotageCommercial).map((f) => f.id));
  const enfants = (id: string) => fiches.filter((f) => f.responsableId === id).map((f) => f.id);
  const descendance = (id: string) => {
    const vus = new Set<string>();
    const pile = [...enfants(id)];
    while (pile.length > 0) {
      const courant = pile.pop() as string;
      if (vus.has(courant)) continue;
      vus.add(courant);
      pile.push(...enfants(courant));
    }
    return vus;
  };
  const lecteurs = utilisateurs.filter((u) => fiches.some((f) => f.id === u.id && f.habilitation));
  const parHabilitation = new Map<string, number>();
  for (const lecteur of lecteurs) {
    const fiche = fiches.find((f) => f.id === lecteur.id)!;
    const page = await ouvrir("/tableau-de-bord?onglet=activite", lecteur);
    if (page.statut !== 200) {
      verifier(`${lecteur.prenom} : le tableau de bord s'ouvre`, false, `Statut ${page.statut}.`);
      continue;
    }
    const voitRecrutement = fiche.habilitation!.permissions.some((p) => p.permission === "RECRUTEMENT_VOIR");
    verifier(
      `${lecteur.prenom} (${lecteur.habilitation}) : bloc Business, et Recrutement ${voitRecrutement ? "affiché" : "absent"}`,
      page.html.includes('data-bloc-tableau="business"') &&
        page.html.includes('data-bloc-tableau="recrutement"') === voitRecrutement,
      "Un bloc manque, ou le Recrutement s'affiche sans sa permission.",
    );
    const code = fiche.habilitation!.code ?? "";
    parHabilitation.set(code, (parHabilitation.get(code) ?? 0) + 1);

    const tableau = page.html.split("data-tableau-equipe")[1]?.split("</table>")[0] ?? null;
    const total = await voitToutLeMonde(lecteur.id);
    // Le lecteur en tête, racine de l'arbre (21/12/2026) : moi + ma cascade.
    const equipeSansMoi = new Set(
      [...(total ? fiches.map((f) => f.id).filter((id) => id !== lecteur.id) : descendance(lecteur.id))].filter(
        (id) => !horsPilotage.has(id),
      ),
    );
    const attendus = new Set([...equipeSansMoi, ...(horsPilotage.has(lecteur.id) ? [] : [lecteur.id])]);
    if (equipeSansMoi.size === 0) {
      verifier(`${lecteur.prenom} : sans n-1, pas de « Mon équipe »`, tableau === null, "Le tableau « Mon équipe » s'affiche sans n-1.");
      continue;
    }
    if (!tableau) {
      verifier(`${lecteur.prenom} : « Mon équipe » s'affiche`, false, "Aucun tableau « Mon équipe » alors qu'il a des n-1.");
      continue;
    }
    const lignes = [...tableau.matchAll(/<tr[^>]*data-personne="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)];
    const intrus = lignes.map((m) => m[1]).filter((id) => !attendus.has(id));
    verifier(
      `${lecteur.prenom} : « Mon équipe » ne liste que ${total ? "les actifs" : "sa cascade"} (${lignes.length} ligne(s))`,
      intrus.length === 0 && lignes.length > 0,
      intrus.length > 0 ? `Hors cascade : ${intrus.join(", ")}.` : "Aucune ligne.",
    );
    if (!total) {
      const manquants = [...attendus].filter((id) => !lignes.some((m) => m[1] === id));
      verifier(
        `${lecteur.prenom} : « Mon équipe » = moi + toute ma descendance`,
        manquants.length === 0,
        `Absents : ${manquants.join(", ")}.`,
      );
    }
    // LA RACINE, puis des frères au même niveau (correctif du 21/12/2026).
    const balises = [...tableau.matchAll(/<tr([^>]*data-personne="([^"]+)"[^>]*)>/g)].map((m) => ({
      id: m[2],
      profondeur: Number(/data-profondeur="(\d+)"/.exec(m[1])?.[1] ?? -1),
      racine: m[1].includes("data-racine"),
    }));
    if (!horsPilotage.has(lecteur.id)) {
      verifier(
        `${lecteur.prenom} : la première ligne est la sienne, racine marquée « moi »`,
        balises[0]?.id === lecteur.id &&
          balises[0].racine &&
          balises[0].profondeur === 0 &&
          balises.filter((b) => b.racine).length === 1 &&
          /data-marque-moi[^>]*>moi</.test(tableau),
        `Première ligne : ${balises[0]?.id ?? "aucune"}.`,
      );
    }
    // LE LIBELLÉ COMPACT (21/12/2026) : « Prénom N. », le nom complet au survol.
    const libellesFaux = lignes
      .map((m) => {
        const fiche = fiches.find((f) => f.id === m[1]);
        const affiche = /data-libelle-personne[^>]*>([^<]*)</.exec(m[2])?.[1]?.trim() ?? "";
        const survol = /title="([^"]*)"/.exec(m[2])?.[1] ?? "";
        const attendu = fiche ? nomCourt(fiche.prenom, fiche.nom) : "";
        const complet = fiche ? nomComplet(fiche.prenom, fiche.nom) : "";
        const juste = affiche === attendu && survol.replace(/&#x27;/g, "'") === complet && !affiche.includes("…");
        return juste ? null : `${affiche || "∅"} (attendu ${attendu}, survol ${survol})`;
      })
      .filter((x): x is string => x !== null);
    verifier(
      `${lecteur.prenom} : chaque ligne dit « Prénom N. », le nom complet au survol`,
      lignes.length > 0 && libellesFaux.length === 0,
      libellesFaux.slice(0, 3).join(" ; "),
    );
    const profondeurDe = new Map(balises.map((b) => [b.id, b.profondeur]));
    const parResponsable = new Map<string, number[]>();
    const enfantMalPlace: string[] = [];
    for (const b of balises) {
      if (b.id === lecteur.id) continue;
      const resp = fiches.find((f) => f.id === b.id)?.responsableId;
      if (!resp || !profondeurDe.has(resp) || horsPilotage.has(resp)) continue;
      parResponsable.set(resp, [...(parResponsable.get(resp) ?? []), b.profondeur]);
      if (b.profondeur !== profondeurDe.get(resp)! + 1) enfantMalPlace.push(b.id);
    }
    const fratriesInegales = [...parResponsable].filter(([, p]) => new Set(p).size > 1).map(([id]) => id);
    verifier(
      `${lecteur.prenom} : des frères au même niveau, chacun un cran sous son responsable`,
      fratriesInegales.length === 0 && enfantMalPlace.length === 0,
      `Fratries inégales sous ${fratriesInegales.join(", ") || "—"} ; mal placés : ${enfantMalPlace.join(", ") || "—"}.`,
    );
    const valeurs = (html: string) => [...html.matchAll(/<td[^>]*data-realise="(-?\d+)"/g)].map((m) => Number(m[1]));
    const ligneTotal = /<tr[^>]*data-total-equipe[^>]*>([\s\S]*?)<\/tr>/.exec(tableau)?.[1] ?? "";
    const totaux = valeurs(ligneTotal);
    const sommes = totaux.map((_, colonne) => lignes.reduce((somme, m) => somme + (valeurs(m[2])[colonne] ?? 0), 0));
    verifier(
      `${lecteur.prenom} : « Total · moi + mon équipe » = somme des lignes, colonne par colonne`,
      totaux.length > 0 &&
        totaux.every((valeur, colonne) => valeur === sommes[colonne]) &&
        ligneTotal.includes("Total · moi + mon équipe"),
      `Total ${totaux.join(",")} ; somme ${sommes.join(",")}.`,
    );
    // Le lien d'une ligne ouvre cette personne seule.
    const premiere = lignes[0][1];
    const seul = await ouvrir(`/tableau-de-bord?onglet=activite&equipe=seul-${premiere}`, lecteur);
    verifier(
      `${lecteur.prenom} : un clic sur une ligne ouvre le tableau de bord de cette personne`,
      seul.statut === 200 && seul.html.includes('data-bloc-tableau="business"') && !seul.texte.includes("pas dans votre équipe"),
      `Statut ${seul.statut}.`,
    );
  }
  for (const code of ["COSMIC_FOUNDER", "FOUNDER", "MANAGER"]) {
    verifier(`au moins un lecteur ${code} éprouvé`, (parHabilitation.get(code) ?? 0) > 0, "Aucun lecteur de cette habilitation.");
  }
  await horsPilotageEtSociete(utilisateurs);
}

/**
 * 54 bis (11/12/2026). Dans les deux sens : une personne cochée « hors
 * pilotage commercial » quitte « Mon équipe » et le total reste la somme des
 * lignes ; décochée, elle revient. Et la société choisie restreint la LISTE :
 * Mistral ne montre que des personnes rattachées à Mistral, le Groupe en
 * montre d'autres.
 */
async function horsPilotageEtSociete(utilisateurs: Personne[]) {
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER pour éprouver « Mon équipe »", false);
  const lignesDe = async (adresse: string) => {
    const page = await ouvrir(adresse, fondateur);
    const tableau = page.html.split("data-tableau-equipe")[1]?.split("</table>")[0] ?? "";
    const lignes = [...tableau.matchAll(/<tr[^>]*data-personne="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)];
    const valeurs = (html: string) => [...html.matchAll(/<td[^>]*data-realise="(-?\d+)"/g)].map((m) => Number(m[1]));
    const totaux = valeurs(/<tr[^>]*data-total-equipe[^>]*>([\s\S]*?)<\/tr>/.exec(tableau)?.[1] ?? "");
    const juste =
      totaux.length > 0 &&
      totaux.every((valeur, colonne) => valeur === lignes.reduce((somme, m) => somme + (valeurs(m[2])[colonne] ?? 0), 0));
    return { ids: lignes.map((m) => m[1]), juste };
  };
  const adresse = "/tableau-de-bord?onglet=activite";
  const avant = await lignesDe(adresse);
  // La première ligne est le lecteur lui-même (racine, 21/12/2026) : on éprouve un autre.
  const cible = avant.ids.find((id) => id !== fondateur.id);
  if (!cible) return verifier("« Mon équipe » du COSMIC FOUNDER a au moins une ligne", false);
  await db.utilisateur.update({ where: { id: cible }, data: { horsPilotageCommercial: true } });
  try {
    const pendant = await lignesDe(adresse);
    verifier(
      "hors pilotage commercial : sa ligne disparaît de « Mon équipe », le total reste la somme des lignes",
      !pendant.ids.includes(cible) && pendant.juste && pendant.ids.length === avant.ids.length - 1,
      `Lignes ${avant.ids.length} → ${pendant.ids.length}, total juste : ${pendant.juste}.`,
    );
  } finally {
    await db.utilisateur.update({ where: { id: cible }, data: { horsPilotageCommercial: false } });
  }
  const apres = await lignesDe(adresse);
  verifier("décochée, la personne revient dans « Mon équipe »", apres.ids.includes(cible), "Elle n'est pas revenue.");

  const societes = new Map(
    (await db.utilisateurSociete.findMany({ orderBy: { societeCode: "asc" }, select: { utilisateurId: true, societeCode: true } })).reduce(
      (carte, ligne) => carte.set(ligne.utilisateurId, [...(carte.get(ligne.utilisateurId) ?? []), ligne.societeCode]),
      new Map<string, string[]>(),
    ),
  );
  for (const societe of ["mistral", "consulting"]) {
    const filtree = await lignesDe(`${adresse}&portee=${societe}`);
    // Une personne au Groupe couvre toutes les sociétés (règle 32).
    // Le lecteur, racine, est toujours là (21/12/2026) : on juge les autres.
    const intrus = filtree.ids.filter(
      (id) => id !== fondateur.id && !(societes.get(id) ?? []).some((code) => code === societe || code === "groupe"),
    );
    verifier(
      `société ${societe} : « Mon équipe » ne liste que ses membres (${filtree.ids.length} ligne(s)), total = somme`,
      intrus.length === 0 && (filtree.ids.length === 0 || filtree.juste),
      intrus.length > 0 ? `Hors société : ${intrus.join(", ")}.` : "Le total ne retombe pas.",
    );
  }
  const horsMistral = apres.ids.filter((id) => id !== fondateur.id && !(societes.get(id) ?? []).includes("mistral"));
  verifier(
    "Groupe : « Mon équipe » liste aussi des personnes hors Mistral (l'autre sens)",
    horsMistral.length > 0,
    "Le jeu de démonstration n'a personne hors Mistral : le filtre ne s'éprouve pas dans l'autre sens.",
  );

  // UNE PERSONNE AU GROUPE APPARAÎT SOUS CHAQUE SOCIÉTÉ (11/12/2026) : on
  // rattache au seul Groupe une personne absente de Mistral, puis on rend
  // ses sociétés telles qu'elles étaient.
  const auGroupe = horsMistral[0];
  if (auGroupe) {
    const anciennes = societes.get(auGroupe) ?? [];
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: auGroupe } });
    await db.utilisateurSociete.create({ data: { utilisateurId: auGroupe, societeCode: "groupe" } });
    try {
      const mistral = await lignesDe(`${adresse}&portee=mistral`);
      const consulting = await lignesDe(`${adresse}&portee=consulting`);
      verifier(
        "une personne au seul Groupe apparaît sous Mistral ET sous Consulting, total = somme",
        mistral.ids.includes(auGroupe) && consulting.ids.includes(auGroupe) && mistral.juste && consulting.juste,
        `Mistral : ${mistral.ids.includes(auGroupe)}, Consulting : ${consulting.ids.includes(auGroupe)}.`,
      );
    } finally {
      await db.utilisateurSociete.deleteMany({ where: { utilisateurId: auGroupe } });
      await db.utilisateurSociete.createMany({ data: anciennes.map((societeCode) => ({ utilisateurId: auGroupe, societeCode })) });
    }
    const retour = await lignesDe(`${adresse}&portee=mistral`);
    verifier("rendue à ses sociétés, elle quitte de nouveau Mistral", !retour.ids.includes(auGroupe), "Elle reste sous Mistral.");
  }
}

async function avantDAppeler(utilisateurs: Personne[]) {
  titre("53. Mode appel : tentatives et derniers échanges avant le numéro ; les clients seulement si on les choisit");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!bm) return verifier("un Business Manager existe dans le jeu de démonstration", false);
  const societes = await db.utilisateurSociete.findMany({ orderBy: { societeCode: "asc" }, where: { utilisateurId: bm.id }, select: { societeCode: true } });
  const societe = societes.map((s) => s.societeCode).find((c) => c !== "groupe") ?? "mistral";
  const marque = `Avant${Date.now().toString(36)}`;
  const jour = (n: number) => new Date(Date.now() - n * 86_400_000);
  const compte = await db.compte.create({ data: { nom: `Nova ${marque}`, entite: societe, proprietaireId: bm.id } });
  const appele = await db.contact.create({
    data: { prenom: "Aude", nom: marque, compteId: compte.id, entite: societe, proprietaireId: bm.id, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } },
  });
  const autre = await db.contact.create({ data: { prenom: "Claire", nom: `${marque}autre`, compteId: compte.id, entite: societe, proprietaireId: bm.id, societes: { create: [{ societeCode: societe }] } } });
  const client = await db.compte.create({ data: { nom: `Client ${marque}`, entite: societe, proprietaireId: bm.id, dejaClientAvantCrm: true } });
  const chezLeClient = await db.contact.create({
    data: { prenom: "Cyril", nom: `${marque}client`, compteId: client.id, entite: societe, proprietaireId: bm.id, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } },
  });
  const activites = await Promise.all([
    db.activite.create({ data: { type: "APPEL", sujet: "Appel", issueAppel: "NRP", contactId: appele.id, auteurId: bm.id, dateActivite: jour(40) } }),
    db.activite.create({
      data: { type: "APPEL", sujet: "Appel", issueAppel: "NRP", contactId: appele.id, auteurId: bm.id, dateActivite: jour(30), compteRendu: `répondeur ${marque}\nsuite` },
    }),
    db.activite.create({
      data: { type: "RDV", sujet: "RDV", etapeBusiness: "P_PLUS", etatRendezVous: "REALISE", contactId: autre.id, auteurId: bm.id, dateActivite: jour(20) },
    }),
  ]);
  try {
    const depuis = encodeURIComponent(new Date().toISOString());
    const session = await ouvrir(`/prospection/appel?statut=TOUS&q=${marque}&contact=${appele.id}&depuis=${depuis}`, bm, societe);
    const bloc = session.html.indexOf("data-avant-appel");
    verifier("la carte du contact porte « Avant d'appeler »", session.statut === 200 && bloc >= 0, `Statut ${session.statut}.`);
    verifier("…avant le numéro", bloc >= 0 && bloc < session.html.indexOf('href="tel:'));
    verifier("« 2 tentatives, dernière le … », calculé des appels consignés", /2 tentatives, dernière le \d{2}\/\d{2}/.test(session.texte) && session.html.includes('data-tentatives="2"'));
    verifier("les derniers échanges : qui, résultat, première ligne de la note", session.texte.includes(`répondeur ${marque}`) && !session.texte.includes("\nsuite\n") && session.texte.includes("Ne répond pas"));
    verifier("« Tout voir » mène à l'historique complet", session.html.includes(`/contacts/${appele.id}#echanges`));
    // React sépare texte et valeurs par des commentaires : on lit la ligne d'un bloc (pièges connus).
    const ligneCompte = fragment(session.texte.replace(/\s+/g, " "), "Chez Nova", "Listes de prospection").replace(/\s+/g, " ");
    verifier(
      "le dernier échange du compte, avec un autre contact",
      ligneCompte.includes(`Chez Nova ${marque} :`) && ligneCompte.includes(`Claire ${marque}autre`) && /RDV le \d{2}\/\d{2}/.test(ligneCompte),
      ligneCompte.slice(0, 200),
    );
    const fiche = await ouvrir(`/contacts/${appele.id}`, bm, societe);
    verifier("l'historique complet porte bien son ancre", fiche.html.includes('id="echanges"'));

    const parDefaut = (await ouvrir(`/prospection/appel?statut=TOUS&q=${marque}client&depuis=${depuis}`, bm, societe)).texte;
    verifier("un contact client sort du mode appel par défaut", !/Contact\s*1\s*sur\s*1/.test(parDefaut));
    const clients = (await ouvrir(`/prospection/appel?statut=TOUS&comptes=CLIENTS&q=${marque}client&depuis=${depuis}`, bm, societe)).texte;
    verifier("…et s'appelle avec « Clients seulement »", /Contact\s*1\s*sur\s*1/.test(clients));
  } finally {
    const maintenant = new Date();
    await db.activite.updateMany({ where: { id: { in: activites.map((a) => a.id) } }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [appele.id, autre.id, chezLeClient.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [compte.id, client.id] } }, data: { archiveLe: maintenant } });
  }
}

async function laSuppressionDefinitive(utilisateurs: Personne[]) {
  titre("49. Suppression définitive : le bouton, les blocages, « Voir les archivés », puis plus rien (lot J)");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!fondateur || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent dans le jeu de démonstration", false);
  const nom = `Compte à supprimer ${Date.now()}`;
  const archiveLe = new Date();
  // Un compte archivé SANS rien d'actif, et un autre qui porte encore un besoin ouvert.
  const libre = await db.compte.create({ data: { nom, entite: "mistral", archiveLe } });
  const bloque = await db.compte.create({ data: { nom: `${nom} (bloqué)`, entite: "mistral", archiveLe } });
  await db.besoin.create({ data: { titre: "Besoin encore ouvert", compteId: bloque.id, entite: "mistral", statut: "OUVERT" } });

  const ficheFondateur = await ouvrir(`/comptes/${libre.id}`, fondateur);
  verifier("le COSMIC FOUNDER voit « Supprimer définitivement » sur un compte archivé", ficheFondateur.html.includes('data-supprimer-definitivement="COMPTE"'));
  verifier("sans blocage, la fenêtre offre la confirmation", ficheFondateur.html.includes("data-confirmer-suppression") && !ficheFondateur.html.includes("data-blocages-suppression"));
  const ficheBloquee = await ouvrir(`/comptes/${bloque.id}`, fondateur);
  verifier(
    "un compte qui porte un besoin actif dit ce qui bloque, avec son lien, sans confirmation possible",
    ficheBloquee.html.includes("data-blocages-suppression") && ficheBloquee.texte.includes("Besoin encore ouvert") && !ficheBloquee.html.includes("data-confirmer-suppression"),
  );
  const ficheBm = await ouvrir(`/comptes/${libre.id}`, bm);
  verifier("un Business Manager n'a pas le bouton", !ficheBm.html.includes("data-supprimer-definitivement"));

  // L'onglet Comptes, choisi : sans lui, la recherche montre comptes ET contacts (contrôle 88).
  const liste = await ouvrir(`/comptes?onglet=comptes&q=${encodeURIComponent(nom)}`, fondateur);
  verifier("la liste ne montre que les actifs, et offre « Voir les archivés (n) »", !liste.texte.includes(nom) && liste.html.includes('data-lien-archives="archives"'));
  const combinee = await ouvrir(`/comptes?q=${encodeURIComponent(nom)}`, fondateur);
  verifier(
    "la recherche combinée n'affiche pas le compte archivé, et offre « Voir les archivés (n) »",
    combinee.html.includes("data-recherche-combinee") && !combinee.html.includes(`data-resultat-compte="${libre.id}"`) && combinee.html.includes('data-lien-archives="archives"'),
  );
  const archives = await ouvrir(`/comptes?archives=archives&q=${encodeURIComponent(nom)}`, fondateur);
  verifier("« Voir les archivés » montre le compte archivé", archives.texte.includes(nom) && archives.html.includes('data-lien-archives="actifs"'));

  // Ce que fait le service une fois confirmé (ses effets sont éprouvés par `tests/services/suppression.test.ts`).
  await db.compte.update({ where: { id: libre.id }, data: { supprimeLe: new Date() } });
  const apres = await ouvrir(`/comptes?archives=archives&q=${encodeURIComponent(nom)}`, fondateur);
  verifier("une fois supprimé, il n'est plus dans les archives", !apres.texte.includes(`${nom}<`) && !apres.html.includes(libre.id));
  const ficheApres = await ouvrir(`/comptes/${libre.id}`, fondateur);
  verifier("et sa fiche n'existe plus", ficheApres.statut === 404, `Statut ${ficheApres.statut}.`);
}

async function lAdministrationRegroupee(utilisateurs: Personne[]) {
  titre("46. Administration regroupée : les 36 pages s'ouvrent toujours pour qui y avait droit");
  const parCode = new Map<string, Personne>();
  for (const personne of utilisateurs) {
    if (personne.habilitation && !parCode.has(personne.habilitation)) parCode.set(personne.habilitation, personne);
  }
  // Les connexions comptées ALLUMÉES : leur page existe, seule sa tuile attend Qonto ou Payfit.
  const avecConnexions = new Set([...fonctionsActives(), "CONNEXION_QONTO", "CONNEXION_PAYFIT"]);
  verifier("les 36 tuiles sont toutes décrites (Modèles de mail no go, 23/12/2026)", TUILES_ADMINISTRATION.length === 36, `${TUILES_ADMINISTRATION.length} tuile(s).`);
  for (const code of ["COSMIC_FOUNDER", "FOUNDER", "MANAGER"]) {
    const personne = parCode.get(code);
    if (!personne) {
      verifier(`un utilisateur ${code} existe dans le jeu de démonstration`, false);
      continue;
    }
    const fiche = await db.utilisateur.findUnique({
      where: { id: personne.id },
      select: { habilitation: { select: { permissions: { select: { permission: true } } } } },
    });
    const permissions = new Set((fiche?.habilitation?.permissions ?? []).map((ligne) => ligne.permission).filter(estPermission));
    const situation = { permissions, participeAUnChallengePublic: false, fonctionsActives: avecConnexions };
    const ouvertes = administrationVisible(situation)
      ? TUILES_ADMINISTRATION.filter((tuile) => satisfait(tuile.condition, situation))
      : [];
    const enPanne: string[] = [];
    for (const tuile of ouvertes) {
      const page = await ouvrir(tuile.href, personne);
      if (page.statut !== 200) enPanne.push(`${tuile.href} → ${page.statut}`);
    }
    verifier(
      `${code} : chacune de ses ${ouvertes.length} pages d'administration s'ouvre`,
      enPanne.length === 0 && (code === "MANAGER" || ouvertes.length > 0),
      enPanne.join(" ; "),
    );

    const accueil = await ouvrir("/administration", personne);
    const visibles = tuilesVisibles({ ...situation, fonctionsActives: fonctionsActives() });
    const absentes = visibles.filter((tuile) => !accueil.html.includes(`data-tuile="${tuile.cle}"`)).map((tuile) => tuile.cle);
    verifier(`${code} : chaque tuile visible est sur la page Administration`, absentes.length === 0, absentes.join(", "));
    if (code === "MANAGER") {
      verifier("un Business Manager lit « Rien à administrer », sans « À faire »", accueil.texte.includes("Rien à administrer") && !accueil.html.includes("data-a-faire"));
    }
    if (code === "COSMIC_FOUNDER") {
      const avances = /<details[^>]*data-reglages-avances[^>]*>/.exec(accueil.html)?.[0] ?? "";
      const avant = accueil.html.split("data-reglages-avances")[0];
      verifier(
        "« Réglages avancés » est replié, « Import » est déplié",
        avances !== "" && !/\sopen(=|\s|>)/.test(avances) && avant.includes('data-tuile="import"'),
      );
    }
  }
}

async function lesIndicateursQualite(utilisateurs: Personne[]) {
  titre("61. Indicateurs qualité MGT-TAB-001 : les Founders lisent et exportent, un BM ne voit rien, un total et son détail comptent la même chose, l'origine d'un besoin se choisit à la création");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!cosmic || !founder || !bm) return verifier("un COSMIC FOUNDER, un Founder et un Business Manager existent dans le jeu de démonstration", false);

  const refus = await ouvrir("/qualite/indicateurs", bm);
  verifier("un Business Manager n'ouvre pas la page des indicateurs qualité", refus.statut !== 200 || !refus.html.includes("data-tableau-mgt"), `Statut ${refus.statut}.`);
  const exportRefuse = await fetch(`${BASE}/exports/indicateurs-qualite`, { headers: enTetesDe(bm, "mistral"), redirect: "manual" });
  verifier("…ni son export", exportRefuse.status !== 200, `Statut ${exportRefuse.status}.`);

  const page = await ouvrir("/qualite/indicateurs", founder);
  const lignes = (page.html.match(/data-indicateur-mgt="/g) ?? []).length;
  verifier("un Founder lit les 41 indicateurs", page.statut === 200 && lignes === 41, `Statut ${page.statut}, ${lignes} ligne(s).`);
  verifier("…sans les formulaires de saisie, réservés au COSMIC FOUNDER", !page.html.includes("data-saisie-mensuelle"));
  const fichier = await fetch(`${BASE}/exports/indicateurs-qualite`, { headers: enTetesDe(founder, "mistral"), redirect: "manual" });
  verifier("…et l'exporte en Excel", fichier.status === 200 && (fichier.headers.get("content-type") ?? "").includes("spreadsheetml"), `Statut ${fichier.status}.`);

  const piloteur = await ouvrir("/qualite/indicateurs", cosmic);
  verifier("le COSMIC FOUNDER y saisit les chiffres du mois", piloteur.statut === 200 && piloteur.html.includes("data-saisie-mensuelle"), `Statut ${piloteur.statut}.`);

  // Un total et son détail : la valeur de « besoins reçus » (en centièmes) = le nombre de fiches du détail.
  const detail = await ouvrir("/qualite/indicateurs?detail=COM_BESOINS", founder);
  const valeur = Number(detail.html.match(/data-indicateur-mgt="COM_BESOINS"[\s\S]*?data-valeur="(\d*)"/)?.[1] ?? "NaN") / 100;
  const fiches = Number(detail.html.match(/data-fiches-indicateur="(\d+)"/)?.[1] ?? "0");
  verifier("le détail d'un indicateur compte ce que dit sa valeur", detail.html.includes('data-detail-indicateur="COM_BESOINS"') && valeur === fiches, `Valeur ${valeur}, ${fiches} fiche(s).`);

  const nouveau = await ouvrir("/besoins/nouveau?type=prestation", bm);
  verifier("la création d'un besoin propose l'origine, obligatoire", nouveau.statut === 200 && nouveau.html.includes("data-origine="), `Statut ${nouveau.statut}.`);
}

async function main() {
  // Le harnais crée des fiches et en archive : jamais sur la base réelle.
  await exigerBaseJetable("npm run test:ecrans");

  console.log(`\n  Contrôle des écrans — ${BASE}\n`);
  const serveur = await demarrer();

  try {
    // Pas de `ACTIF` ici : un utilisateur ne s'archive pas, il se désactive.
    const utilisateurs = (await db.utilisateur.findMany({
      orderBy: ORDRE_FIXE,
      select: {
        id: true,
        prenom: true,
        nom: true,
        email: true,
        habilitation: { select: { code: true, nom: true } },
      },
    })).map((personne) => ({
      ...personne,
      habilitation: personne.habilitation?.code ?? "",
    })) as Personne[];

    /**
     * Le premier rôle DE LA LISTE qui existe en base, et non le premier
     * utilisateur dont le rôle y figure : l'ordre des rôles est une priorité,
     * celui des utilisateurs est un hasard. La nuance a d'abord fait choisir
     * un MANAGER là où il fallait un COMMERCIAL — et le contrôle a signalé un
     * défaut qui n'existait pas.
     */
    const parHabilitation = (...codes: string[]) => {
      for (const code of codes) {
        const trouve = utilisateurs.find((u) => u.habilitation === code);
        if (trouve) return trouve;
      }
      return undefined;
    };

    const admin = parHabilitation("COSMIC_FOUNDER");
    const direction = parHabilitation("FOUNDER", "COSMIC_FOUNDER");
    // Depuis les trois habilitations (07/12/2026) : le Business Manager ne
    // porte ni « Voir toutes les rémunérations », ni la vue de direction.
    const sansSalaire = parHabilitation("MANAGER");
    const sansDirection = parHabilitation("MANAGER");
    // Qui ne gère PAS les utilisateurs, au plus haut : le Founder.
    const sansGestion = parHabilitation("FOUNDER");
    // Le départ de qui ouvrir : un collègue, jamais soi-même.
    const cible = parHabilitation("MANAGER");

    if (!admin || !direction || !sansSalaire || !sansDirection || !sansGestion || !cible) {
      console.error(
        "\n  Il manque des habilitations en base pour mener ces contrôles.\n" +
          "  Lancez `npm run db:seed` pour le jeu de démonstration.\n",
      );
      process.exit(1);
    }

    const [compte, contact, besoin, candidat, mission, liste] = await Promise.all([
      db.compte.findFirst({ orderBy: ORDRE_FIXE, where: ACTIF, select: { id: true } }),
      db.contact.findFirst({ orderBy: ORDRE_FIXE, where: ACTIF, select: { id: true } }),
      db.besoin.findFirst({ orderBy: ORDRE_FIXE, where: ACTIF, select: { id: true } }),
      db.candidat.findFirst({ orderBy: ORDRE_FIXE, where: ACTIF, select: { id: true } }),
      db.mission.findFirst({ orderBy: ORDRE_FIXE, where: ACTIF, select: { id: true, candidatId: true } }),
      db.liste.findFirst({ orderBy: ORDRE_FIXE, select: { id: true } }),
    ]);

    if (!compte || !contact || !besoin || !candidat || !mission || !liste) {
      console.error("\n  Base trop vide pour ces contrôles : `npm run db:seed`.\n");
      process.exit(1);
    }

    const ids = {
      compte: compte.id,
      contact: contact.id,
      besoin: besoin.id,
      candidat: candidat.id,
      mission: mission.id,
      consultant: mission.candidatId,
      liste: liste.id,
    };

    await aucunEcranNeTombe(admin, ids);
    await loutilDIdentiteResteFerme(admin, sansDirection);
    await totalEtDetailSAccordent(admin);
    // Lot 15 : l'onglet Finance exige VOIR_FINANCE, que seuls les Founders portent.
    await avecPermissions([direction.habilitation, sansSalaire.habilitation], ["VOIR_FINANCE"], () => leMasqueTient(direction, sansSalaire));
    await lAdministrationNeSeTapePas(sansDirection);
    await laVersionSeLit(admin);
    await laPorteeBorne(admin);
    await chaqueChiffreDitSaPeriode(admin);
    await uneListeNeMontreQueLePerimetre(admin);
    // Le Business Manager ne porte pas « Répartir ses comptes » dans la grille livrée.
    await attribuerResteFerme(admin, sansSalaire, compte.id);
    await leDepartResteReserve(admin, sansGestion, cible);
    await laSocieteBorneLesComptes();
    await lesObjectifsEtLaCharge(admin, sansGestion);
    await lesMoisRetombentSurLAnnee(admin);
    await laJourneeEtLeTableauDeBord(utilisateurs);
    await laBaseEtLeModeAppel(utilisateurs);
    await lesBesoinsEnColonnes(utilisateurs);
    await leSourcingEclair(utilisateurs);
    await lePointHebdo(utilisateurs);
    await laNavigation(utilisateurs);
    await leVariable(utilisateurs);
    await unDocumentSeLitCommeSaFiche(utilisateurs);
    await lAllerRetourDUnBlocage(admin);
    // Lot 15 : la qualité n'est livrée qu'au COSMIC FOUNDER, qui voit tout.
    // La règle « une réclamation, un point de suivi se lisent comme leur
    // fiche » vaut pour quiconque reçoit la qualité : on la prête le temps
    // du contrôle aux habilitations non verrouillées.
    const NON_VERROUILLEES = ["FOUNDER", "MANAGER"];
    await avecPermissions(NON_VERROUILLEES, ["QUALITE_PILOTER"], async () => {
      await uneReclamationSeLitCommeSaMission(utilisateurs);
      await leSuiviNeLaissePasFuirLeClient(utilisateurs);
    });
    await unBilanNeSeLitPasEntrePairs(utilisateurs);
    await lOngletQualite(utilisateurs);
    await leDossierIsoSeTrace(utilisateurs);
    await lesConseilsDeDirection(utilisateurs);
    await laBibliotheque(utilisateurs);
    await lesContratsEtLaVigilance(utilisateurs);
    await lesExportsSontReserves(utilisateurs, besoin.id);
    await leJournalEstReserve(utilisateurs);
    await uneIdentiteNonInviteeNEntrePas(utilisateurs);
    await pasDeDoubleAppel(utilisateurs);
    await quiVoitQuoi(utilisateurs);
    await leTableauDeBordDuLot16(utilisateurs);
    await lEspaceFinance(utilisateurs);
    await chaqueLienDeLaFinanceSOuvre(utilisateurs);
    await laFinanceAuJour(utilisateurs);
    await lesProfilsQuiCorrespondent(utilisateurs);
    await claudeResteEteint(utilisateurs);
    await laConservationDesContacts(admin, sansDirection);
    await laCarteNExposePasUnCandidat(utilisateurs);
    await lesComptesNonAttribues(utilisateurs);
    await lesHnoSimples(utilisateurs);
    await lEspaceFinanceLisible(utilisateurs);
    await lesActionsPrincipales(utilisateurs);
    await lAdministrationRegroupee(utilisateurs);
    await lesAlertesMenentALAction(utilisateurs);
    await laFicheBesoinLisible(utilisateurs);
    await lesCelebrations(utilisateurs);
    await lesCelebrationsJusquAuClic(utilisateurs);
    await laSuppressionDefinitive(utilisateurs);
    await laFinanceDesMissionsAuxFounders(utilisateurs);
    await avantDAppeler(utilisateurs);
    await leTableauDeBordParPersonne(utilisateurs);
    await laCreationParLeSourcing(utilisateurs);
    await leSourcingParPersonneEtParSource(utilisateurs);
    await leTableauDeBordLisible(utilisateurs);
    await leModeAppelSimple(utilisateurs);
    await leModeAppelSuitEtDitCeQuIlCache(utilisateurs);
    await lesDocumentsOntUnSignataire(utilisateurs);
    await lesIndicateursQualite(utilisateurs);
    await lesObjectifsEnCascade(utilisateurs);
    await lEtoileDuCreateur(utilisateurs);
    await lesPermissionsReservees(utilisateurs);
    await lOrganigrammeDessine(utilisateurs);
    await flunterEnrichi(utilisateurs);
    await editionSurPlaceDesListes(utilisateurs);
    await moinsDeClics(utilisateurs);
    await moinsDeClicsSuite(utilisateurs);
    await flunterLibellesExacts(utilisateurs);
    await leDepotSuitLePerimetre(utilisateurs);
    await laFicheMissionReorganisee(utilisateurs);
    await lesRdvFlunterAConfirmer(utilisateurs);
    await laJourneeRefondue(utilisateurs);
    await laSocieteDuCandidat(utilisateurs);
    await lInterfaceInstantanee(utilisateurs);
    await laListeDepuisLaSelection(utilisateurs);
    await lesSocietesDuContact(utilisateurs);
    await laCorrectionDUnEchange(utilisateurs);
    await lesVuesPartageesDesContacts(utilisateurs);
    await laBulleDeplacable(utilisateurs);
    await lesStatutsNettoyes(utilisateurs);
    await laCorrectionDeLAdresse(utilisateurs);
    await laTranscriptionFlunter(utilisateurs);
    await aRecontacter(utilisateurs);
    await lEntrepriseEnSaisieManuelle(utilisateurs);
    await lesRendezVous(utilisateurs);
    await laRechercheComptesEtContacts(utilisateurs);
    await leBadgeDejaContacte(utilisateurs);
    await lesListesParBm(utilisateurs);
    await lesAppelsFlunterDeLEquipe(utilisateurs);
    await laVisibiliteDesConsultantsEtLeRetourArriere(utilisateurs);
    await lesBonusEtMalusDeChallenge(utilisateurs);
    await laNationaliteDuCandidat(utilisateurs);

    await lAttributionEtLaRecherche(utilisateurs);
    await lesRdvOutlookAConfirmer(utilisateurs);
    await lesObjectifsPersoATouteEchelle(utilisateurs);
    await lImportDeCvEnMasse(utilisateurs);
    await laCompositionSansRefus(utilisateurs);
    await plusieursListesSansRefus(utilisateurs);
    await lesRendezVousClairs(utilisateurs);
    await lesRdvOutlookActionnables(utilisateurs);
    await lEditionDUnChallengeEnCours(utilisateurs);
    await lesMissionsDuGroupe(utilisateurs);
    await leTauxDIntercontrat(utilisateurs);
    await unSeulTauxDIntercontrat(utilisateurs);
    await laDateDEntreeRh(utilisateurs);
    await leFormulaireDuRdvOutlook(utilisateurs);
    await leSuiviDesCandidats(utilisateurs);
    await lesEtapesEnUnClic(utilisateurs);
    await lAutorisationDeTravail(utilisateurs);
    await lesRegionsEtReferents(utilisateurs);
    await leCompteEnLigneDuBesoin(utilisateurs);
    await lePlacementEclair(utilisateurs);
    await lesRdvDejaBookes(utilisateurs);
    await leRapprochementParNom(utilisateurs);
    await laRechercheParMots(utilisateurs);
    await laCorrectionDUnEc(utilisateurs);
    await leTypeDAcquisition(utilisateurs);
    await laPriseDeReferences(utilisateurs);
    await lOngletPointHebdoDesObjectifs(utilisateurs);
    await leCockpit(utilisateurs);
    await lePosteEtLaPretentionDuSuivi(utilisateurs);
    await lExclusiviteDesCampagnesEtLesDejaRencontres(utilisateurs);
    await leDepartementDuContact(utilisateurs);
    await laReservationTerritoriale(utilisateurs);
    await lesCoordonneesDesContactsDUnCollegue(utilisateurs);
    await leCompteRenduDUnRdvConfirme(utilisateurs);
    await intereseNeSePosePlus(utilisateurs);
    await presenterAUnClientDepuisLaFiche(utilisateurs);
    await leDiplomeDUnCandidatHorsDuDossierRh(utilisateurs);
    await lesJaugesDuCockpit(utilisateurs);
    await lAuteurDUnEchange(utilisateurs);
    await lesObjectifsDUnFounder();
    await laGrilleEtLeTotalDesObjectifs();
    await lesTauxADoubleSensEtLesReglagesGeneraux(utilisateurs);
    await leRecrutementChezUnClientEtLeMailNoGo();
    await lesFlechesDeLEntonnoirPointentVersRPlus(utilisateurs);
    await leChoixDuTypeDeBesoin(utilisateurs);
    await ecarterEtRepondre(utilisateurs);
    await disponibiliteEtNationalite(utilisateurs);
    console.log(`\n${"═".repeat(72)}`);
    if (echecs === 0) {
      console.log("  ✅ LES ÉCRANS DISENT LA VÉRITÉ");
    } else {
      console.log(`  ❌ ${echecs} CONTRÔLE(S) EN ÉCHEC`);
    }
    console.log(`${"═".repeat(72)}\n`);
  } finally {
    await db.$disconnect();
    if (serveur) serveur.kill();
  }

  process.exit(echecs === 0 ? 0 : 1);
}

/**
 * 66. FLUNTER ENRICHI (10/12/2026) : la correspondance des statuts de lead
 * se règle dans Administration › Aide à l'appel, pré-remplie même sans clé,
 * et un Business Manager n'y entre pas ; la fiche d'un contact connu de
 * Flunter montre son statut de lead et ses appels, celle d'un contact
 * inconnu de Flunter ne montre rien.
 */
/*
 * 70. FLUNTER, LES VRAIS LIBELLÉS (décision de Louis du 10/12/2026) : la fiche
 * d'un contact montre le résultat Flunter par son libellé exact, jamais
 * « Issue n° X » ; un résultat inconnu dit « Résultat Flunter » ; et le statut
 * CRM se lit en badge en tête de fiche.
 */
async function flunterLibellesExacts(utilisateurs: Personne[]) {
  titre("70. Flunter : le libellé exact du résultat, jamais un numéro, et le badge du statut CRM");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);
  const [connu, inconnu] = await db.contact.findMany({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null } },
    orderBy: ORDRE_FIXE,
    take: 2,
    select: { id: true, statut: true },
  });
  if (!connu || !inconnu) return verifier("deux contacts actifs existent", false);
  const valeurConnue = 900_000 + (Date.now() % 50_000);
  const valeurInconnue = valeurConnue + 50_001;
  const libelle = "Pas de réponse (contrôle 70)";
  await db.referentielFlunter.create({ data: { genre: "ISSUE", cle: String(valeurConnue), libelle, luLe: new Date() } });
  await db.contactFlunter.createMany({
    data: [
      { contactId: connu.id, flunterUuid: `ecrans70-${Date.now()}`, issueFlunter: valeurConnue, appelsFlunter: 1, dernierAppelFlunterLe: new Date(), reluLe: new Date() },
      { contactId: inconnu.id, flunterUuid: `ecrans70b-${Date.now()}`, issueFlunter: valeurInconnue, appelsFlunter: 1, dernierAppelFlunterLe: new Date(), reluLe: new Date() },
    ],
  });
  try {
    const fiche = await ouvrir(`/contacts/${connu.id}`, cosmic);
    verifier("la carte Flunter dit le libellé exact du résultat", fiche.statut === 200 && fiche.html.includes(libelle), `Statut ${fiche.statut}.`);
    verifier("aucune fiche ne montre « Issue n° »", !fiche.html.includes("Issue n°"));
    verifier(
      "le statut CRM se lit en badge en tête de fiche",
      fiche.html.includes(`data-statut-contact="${connu.statut}"`),
    );
    const autre = await ouvrir(`/contacts/${inconnu.id}`, cosmic);
    verifier(
      "un résultat inconnu dit « Résultat Flunter », jamais son numéro",
      autre.html.includes("Résultat Flunter") && !autre.html.includes("Issue n°") && !autre.html.includes(`>${valeurInconnue}<`),
    );
  } finally {
    // Lignes techniques (règle 26) : le contrôle les retire.
    await db.contactFlunter.deleteMany({ where: { contactId: { in: [connu.id, inconnu.id] } } });
    await db.referentielFlunter.delete({ where: { genre_cle: { genre: "ISSUE", cle: String(valeurConnue) } } });
  }
}

async function flunterEnrichi(utilisateurs: Personne[]) {
  titre("66. Flunter : statuts de lead réglables, état Flunter sur la fiche du contact");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);

  const reglage = await ouvrir("/administration/aide-appel", cosmic);
  verifier(
    "la correspondance des statuts Flunter s'affiche, pré-remplie",
    reglage.statut === 200 && reglage.html.includes("data-statuts-flunter=") && reglage.html.includes("Statuts de lead Flunter") && reglage.html.includes("En cours"),
    `Statut ${reglage.statut}.`,
  );
  const pourLeBm = await ouvrir("/administration/aide-appel", bm);
  verifier("un Business Manager ne la règle pas", !pourLeBm.html.includes("data-statuts-flunter="), `Statut ${pourLeBm.statut}.`);

  const [connu, inconnu] = await db.contact.findMany({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null } },
    orderBy: ORDRE_FIXE,
    take: 2,
    select: { id: true },
  });
  if (!connu || !inconnu) return verifier("deux contacts actifs existent", false);

  // DEPUIS LE 10/12/2026, la carte affiche le LIBELLÉ EXACT de Flunter, lu
  // dans le cache `referentiels_flunter` (contrôle 70) — plus « Lead tiède ».
  // Le contrôle sème l'entrée warm_lead → « Warm lead », comme le ferait une
  // relecture de Flunter, puis remet le cache tel qu'il l'a trouvé.
  const cleWarm = { genre: "STATUT", cle: "warm_lead" };
  const avantWarm = await db.referentielFlunter.findUnique({ where: { genre_cle: cleWarm } });
  await db.referentielFlunter.upsert({
    where: { genre_cle: cleWarm },
    create: { ...cleWarm, libelle: LIBELLE_WARM_LEAD, luLe: new Date() },
    update: { libelle: LIBELLE_WARM_LEAD, active: true, luLe: new Date() },
  });
  try {
    await flunterEnrichiSurLaFiche(cosmic, connu, inconnu);
  } finally {
    if (avantWarm) await db.referentielFlunter.update({ where: { genre_cle: cleWarm }, data: avantWarm });
    else await db.referentielFlunter.delete({ where: { genre_cle: cleWarm } });
  }
}

/** Le libellé de Flunter pour « warm_lead », tel que son API le rend. */
const LIBELLE_WARM_LEAD = "Warm lead";

async function flunterEnrichiSurLaFiche(cosmic: Personne, connu: { id: string }, inconnu: { id: string }) {
  await db.contactFlunter.create({
    data: { contactId: connu.id, flunterUuid: `ecrans-${Date.now()}`, statutFlunter: "warm_lead", appelsFlunter: 3, dernierAppelFlunterLe: new Date(), reluLe: new Date() },
  });
  try {
    const fiche = await ouvrir(`/contacts/${connu.id}`, cosmic);
    verifier(
      "la fiche d'un contact connu de Flunter montre son statut de lead et ses appels",
      fiche.statut === 200 && fiche.html.includes("data-flunter-contact=") && fiche.html.includes(LIBELLE_WARM_LEAD),
      `Statut ${fiche.statut}.`,
    );
    const autre = await ouvrir(`/contacts/${inconnu.id}`, cosmic);
    verifier("celle d'un contact inconnu de Flunter n'en montre rien", autre.statut === 200 && !autre.html.includes("data-flunter-contact="), `Statut ${autre.statut}.`);
  } finally {
    // Une ligne de miroir, technique (règle 26) : le contrôle la retire.
    await db.contactFlunter.delete({ where: { contactId: connu.id } });
  }

  // Décision du 10/12/2026 : un contact CHEZ UN CLIENT part à Flunter comme
  // un autre ; son retour s'affiche donc pareil sur sa fiche.
  const chezUnClient = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null }, compte: { is: CLAUSE_COMPTE_CLIENT } },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  if (!chezUnClient) return verifier("un contact actif chez un client existe", false);
  await db.contactFlunter.create({
    data: { contactId: chezUnClient.id, flunterUuid: `ecrans-client-${Date.now()}`, statutFlunter: "warm_lead", issueFlunter: 11, appelsFlunter: 2, dernierAppelFlunterLe: new Date(), reluLe: new Date() },
  });
  try {
    const fiche = await ouvrir(`/contacts/${chezUnClient.id}`, cosmic);
    verifier(
      "la fiche d'un contact chez un client montre aussi son état Flunter",
      fiche.statut === 200 && fiche.html.includes("data-flunter-contact=") && fiche.html.includes(LIBELLE_WARM_LEAD),
      `Statut ${fiche.statut}.`,
    );
  } finally {
    await db.contactFlunter.delete({ where: { contactId: chezUnClient.id } });
  }
}

/**
 * 67. L'ÉDITION SUR PLACE DANS LES LISTES (décision de Louis du 10/12/2026) :
 * dans Comptes & contacts et dans une liste de prospection, poste,
 * téléphone et email se modifient dans la case — le nom reste un lien vers
 * la fiche — et RIEN ne s'ouvre en « voir comme ».
 */
async function editionSurPlaceDesListes(utilisateurs: Personne[]) {
  titre("67. Édition sur place : poste, téléphone, email dans la case, jamais en « voir comme »");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!cosmic || !founder) return verifier("un COSMIC FOUNDER et un Founder existent", false);
  const casesOuvrables = (html: string) => [...html.matchAll(/aria-label="(?:Modifier|Renseigner) : (?:Poste|Téléphone|Mobile|Email) de /g)].length;
  const enVoirComme = (chemin: string) => {
    const enTetes = enTetesDe(cosmic, "mistral");
    return fetch(`${BASE}${chemin}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
      redirect: "manual",
    }).then((r) => r.text());
  };

  const liste = await ouvrir("/comptes?onglet=contacts", cosmic);
  verifier(
    "Comptes & contacts : les cases poste, téléphone et email s'ouvrent sur place",
    liste.statut === 200 && liste.html.includes("data-cellule-sur-place=") && casesOuvrables(liste.html) > 0,
    `Statut ${liste.statut}, ${casesOuvrables(liste.html)} case(s).`,
  );
  verifier("le nom de chaque ligne reste un lien vers la fiche", /href="\/contacts\/[^"]+"/.test(liste.html));
  const vu = await enVoirComme("/comptes?onglet=contacts");
  verifier(
    "en « voir comme », les cases se lisent et ne s'ouvrent pas",
    vu.includes("data-cellule-sur-place=") && casesOuvrables(vu) === 0,
    `${casesOuvrables(vu)} case(s) ouvrable(s).`,
  );

  const membre = await db.contactDansListe.findFirst({
    where: { contact: { is: { ...ACTIF } } },
    orderBy: { ajouteLe: "asc" },
    select: { listeId: true },
  });
  if (!membre) return verifier("une liste de prospection a au moins un contact", false);
  const page = await ouvrir(`/listes/${membre.listeId}`, cosmic);
  verifier(
    "une liste de prospection : les mêmes cases s'ouvrent sur place",
    page.statut === 200 && casesOuvrables(page.html) > 0,
    `Statut ${page.statut}, ${casesOuvrables(page.html)} case(s).`,
  );
  const pageVue = await enVoirComme(`/listes/${membre.listeId}`);
  verifier("et pas en « voir comme »", casesOuvrables(pageVue) === 0, `${casesOuvrables(pageVue)} case(s) ouvrable(s).`);
}

/**
 * 68. MOINS DE CLICS (audit du 10/12/2026) : sur chaque écran touché, les
 * cases et les gestes s'ouvrent pour qui peut écrire, le nom reste un lien,
 * et RIEN ne s'ouvre en « voir comme » (le COSMIC FOUNDER regarde un Founder).
 */
/*
 * 69. MOINS DE CLICS, LIGNES 11 À 15 (décision de Louis du 10/12/2026).
 * Des invariants : chaque geste s'offre au COSMIC FOUNDER sur l'écran réel,
 * et AUCUN en « voir comme ». Rien n'est écrit : on lit l'écran.
 */
async function moinsDeClicsSuite(utilisateurs: Personne[]) {
  titre("69. Moins de clics (suite) : reconduire le mois, corriger une mission, sortir d'une liste, inviter comme, déposer une pièce");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!cosmic || !founder) return verifier("un COSMIC FOUNDER et un Founder existent", false);
  const enVoirComme = (chemin: string) => {
    const enTetes = enTetesDe(cosmic, "mistral");
    return fetch(`${BASE}${chemin}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
      redirect: "manual",
    }).then((r) => r.text());
  };
  const compter = (html: string, motif: RegExp) => [...html.matchAll(motif)].length;
  const ecran = async (libelle: string, chemin: string, motif: RegExp) => {
    const page = await ouvrir(chemin, cosmic);
    const nombre = compter(page.html, motif);
    verifier(`${libelle} : s'offre au COSMIC FOUNDER`, page.statut === 200 && nombre > 0, `Statut ${page.statut}, ${nombre} élément(s).`);
    const nombreVu = compter(await enVoirComme(chemin), motif);
    verifier(`${libelle} : rien en « voir comme »`, nombreVu === 0, `${nombreVu} élément(s).`);
  };

  await ecran("Objectifs, « Reconduire le mois précédent »", "/pilotage/objectifs?periodicite=MOIS", /data-reconduire-mois=/g);

  const mission = await db.mission.findFirst({
    where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS"] } },
    orderBy: { creeLe: "asc" },
    select: { id: true },
  });
  if (mission) {
    await ecran("Fiche mission, démarrage, fin, lieu, télétravail", `/missions/${mission.id}`, /aria-label="(?:(?:Modifier|Renseigner) : (?:Démarrage prévu|Démarrage réel|Fin prévue|Lieu) de la mission|Télétravail de la mission)/g);
    const page = await ouvrir(`/missions/${mission.id}`, cosmic);
    verifier("Fiche mission : le TJM et le coût ne s'ouvrent pas sur place", !/aria-label="(?:Modifier|Renseigner) : (?:TJM|Coût)/.test(page.html));
  } else verifier("une mission en cours ou à démarrer existe", false);

  const liste = await db.liste.findFirst({
    where: { membres: { some: { contact: { ...ACTIF } } } },
    orderBy: { creeLe: "asc" },
    select: { id: true },
  });
  if (liste) await ecran("Liste de prospection, cocher pour retirer ou déplacer", `/listes/${liste.id}`, /data-case-contact=/g);
  else verifier("une liste avec des contacts existe", false);

  await ecran("Utilisateurs, « Inviter comme… »", "/administration/utilisateurs", /data-inviter-comme=/g);
  await ecran("Consultants, déposer une pièce depuis la ligne", "/consultants", /data-deposer-piece=/g);
}

async function moinsDeClics(utilisateurs: Personne[]) {
  titre("68. Moins de clics : cases et gestes sur place, lien gardé, rien en « voir comme »");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!cosmic || !founder) return verifier("un COSMIC FOUNDER et un Founder existent", false);
  const enVoirComme = (chemin: string) => {
    const enTetes = enTetesDe(cosmic, "mistral");
    return fetch(`${BASE}${chemin}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
      redirect: "manual",
    }).then((r) => r.text());
  };
  const compter = (html: string, motif: RegExp) => [...html.matchAll(motif)].length;
  /** Un écran : ce qui s'ouvre pour le COSMIC FOUNDER, et 0 en « voir comme ». */
  const ecran = async (libelle: string, chemin: string, motif: RegExp, lien?: RegExp) => {
    const page = await ouvrir(chemin, cosmic);
    const nombre = compter(page.html, motif);
    verifier(`${libelle} : s'ouvre sur place`, page.statut === 200 && nombre > 0, `Statut ${page.statut}, ${nombre} élément(s).`);
    if (lien) verifier(`${libelle} : le nom reste un lien vers la fiche`, lien.test(page.html));
    const vu = await enVoirComme(chemin);
    const nombreVu = compter(vu, motif);
    verifier(`${libelle} : rien en « voir comme »`, nombreVu === 0, `${nombreVu} élément(s) ouvrable(s).`);
  };

  await ecran("Comptes & contacts, cocher et Relancer", "/comptes?onglet=contacts", /data-case-contact=|data-relancer=/g, /href="\/contacts\/[^"]+"/);
  await ecran("Liste des comptes, secteur, type et statut", "/comptes", /aria-label="(?:(?:Modifier|Renseigner) : Secteur|Type|Statut) de /g, /href="\/comptes\/[^"?]+"/);
  await ecran("Liste des candidats, disponibilité, statut, Noter", "/candidats?statut=TOUS&agence=TOUS", /data-noter-echange=|aria-label="(?:Modifier|Renseigner) : Disponibilité de /g, /href="\/candidats\/c[^"]+"/);

  const contact = await db.contact.findFirst({ where: { ...ACTIF, optOut: false, anonymiseLe: null }, orderBy: { creeLe: "asc" }, select: { id: true } });
  if (contact) await ecran("Fiche contact, LinkedIn, département, séniorité, Relancer", `/contacts/${contact.id}`, /data-relancer=|aria-label="(?:(?:Modifier|Renseigner) : (?:LinkedIn|Département)|Séniorité) de /g);
  else verifier("un contact actif existe", false);

  const candidat = await db.candidat.findFirst({ where: { ...ACTIF, anonymiseLe: null, statut: "EN_PROCESS" }, orderBy: { creeLe: "asc" }, select: { id: true } });
  if (candidat) await ecran("Fiche candidat, poste, disponibilité, localisation", `/candidats/${candidat.id}`, /aria-label="(?:Modifier|Renseigner) : (?:Poste|Disponibilité|Localisation) de /g);
  else verifier("un candidat en process existe", false);

  const besoin = await db.besoin.findFirst({ where: { ...ACTIF, statut: { notIn: ["PERDU", "ANNULE"] } }, orderBy: { creeLe: "asc" }, select: { id: true } });
  if (besoin) {
    await ecran("Fiche besoin, TJM, démarrage, durée, compétences", `/besoins/${besoin.id}`, /aria-label="(?:Modifier|Renseigner) : (?:TJM minimum|TJM maximum|Démarrage|Durée en mois|Compétences)/g);
    const vu = await enVoirComme(`/besoins/${besoin.id}`);
    verifier("en « voir comme », le TJM du besoin se lit toujours", vu.includes("data-tjm-besoin"));
  } else verifier("un besoin actif existe", false);

  // Le mode appel : un prospect de contrôle, sa carte porte ses coordonnées
  // sur place et « Interlocuteur chez … » ; archivé à la fin.
  const marque = `Clics${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: "mistral", proprietaireId: cosmic.id } });
  const prospect = await db.contact.create({
    data: { prenom: "Lina", nom: marque, compteId: compte.id, entite: "mistral", proprietaireId: cosmic.id, telephone: numeroDeControle(), societes: { create: [{ societeCode: "mistral" }] } },
  });
  try {
    const adresse = `/prospection/appel?statut=TOUS&q=${marque}&depuis=${encodeURIComponent(new Date(Date.now() + 1000).toISOString())}`;
    const appel = await ouvrir(adresse, cosmic);
    verifier("Mode appel : la carte du prospect s'ouvre", appel.html.includes(`data-carte-appel="${prospect.id}"`), `Statut ${appel.statut}.`);
    verifier(
      "Mode appel : numéros et email se corrigent sur la carte, « Interlocuteur chez … » est là",
      appel.html.includes("data-coordonnees-sur-place=") && appel.html.includes("data-ajouter-interlocuteur="),
    );
    const vu = await enVoirComme(adresse);
    verifier("Mode appel : rien à corriger ni à créer en « voir comme »", !vu.includes("data-coordonnees-sur-place=") && !vu.includes("data-ajouter-interlocuteur="));
  } finally {
    const maintenant = new Date();
    await db.contact.updateMany({ where: { id: prospect.id }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: compte.id }, data: { archiveLe: maintenant } });
  }
}

/**
 * 65. L'ORGANIGRAMME DESSINÉ (décision de Louis du 10/12/2026) : un arbre
 * par société, une bulle par personne EN POSTE, chaque N-1 sous SON
 * responsable de la même société ; chaque bulle mène à son rattachement, où
 * les gestes restent ; un Business Manager n'ouvre pas l'écran.
 */
async function lOrganigrammeDessine(utilisateurs: Personne[]) {
  titre("65. Organigramme : des bulles par société, reliées à leur responsable, les gestes toujours là");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const page = await ouvrir("/administration/organigramme", cosmic);
  verifier("l'organigramme s'ouvre et dessine au moins un arbre", page.statut === 200 && page.html.includes("data-arbre-societe="), `Statut ${page.statut}.`);

  const fiches = await db.utilisateur.findMany({
    where: { actif: true },
    orderBy: ORDRE_FIXE,
    select: { id: true, responsableId: true, societes: { select: { societeCode: true } } },
  });
  const parId = new Map(fiches.map((f) => [f.id, f]));
  // Chaque section : ses bulles, et pour chaque bulle son parent dans le dessin.
  const sections = page.html.split(/data-arbre-societe="/).slice(1);
  const ecarts: string[] = [];
  const dessines = new Set<string>();
  for (const section of sections) {
    const code = section.slice(0, section.indexOf('"'));
    const pile: string[] = [];
    // Les balises d'ouverture et de fermeture de <li data-noeud> donnent la profondeur.
    for (const m of section.matchAll(/<li data-noeud="([^"]+)"|<\/li>/g)) {
      if (m[1]) {
        const parent = pile[pile.length - 1] ?? null;
        dessines.add(m[1]);
        const fiche = parId.get(m[1]);
        if (!fiche) ecarts.push(`${m[1]} dessiné mais pas en poste`);
        else if (parent && fiche.responsableId !== parent) ecarts.push(`${m[1]} sous ${parent}, responsable ${fiche.responsableId} (${code})`);
        pile.push(m[1]);
      } else {
        pile.pop();
      }
    }
  }
  verifier("chaque N-1 est dessiné sous SON responsable", ecarts.length === 0, ecarts.slice(0, 3).join(" ; "));
  const absents = fiches.filter((f) => !dessines.has(f.id));
  verifier("chaque personne en poste a sa bulle", absents.length === 0, `${absents.length} absente(s).`);
  const inactif = await db.utilisateur.findFirst({ where: { actif: false }, orderBy: ORDRE_FIXE, select: { id: true } });
  verifier("une personne désactivée n'a pas de bulle", !inactif || !page.html.includes(`data-bulle="${inactif.id}"`));
  const sansCible = [...page.html.matchAll(/href="#rattachement-([^"]+)"/g)].filter((m) => !page.html.includes(`id="rattachement-${m[1]}"`));
  verifier("chaque bulle mène à son rattachement, où les gestes restent", sansCible.length === 0 && page.html.includes("data-delegation-signature"));

  const pourLeBm = await ouvrir("/administration/organigramme", bm);
  verifier("un Business Manager n'ouvre pas l'organigramme", pourLeBm.statut === 404 && !pourLeBm.html.includes("data-arbre-societe="), `Statut ${pourLeBm.statut}.`);
}

/**
 * 62. OBJECTIFS EN CASCADE (décision de Louis du 09/12/2026). Le total
 * réparti est la somme exacte de la part perso et des N-1 ; un Founder règle
 * les sociétés, un BM sans équipe ne voit que son objectif et le bandeau de
 * sa société, en lecture ; aucun texte technique ; on n'ouvre pas la
 * répartition de quelqu'un hors de son équipe.
 */
async function lesObjectifsEnCascade(utilisateurs: Personne[]) {
  titre("62. Objectifs en cascade : périmètre = part perso + N-1, sociétés aux Founders, BM en lecture");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager sans équipe existent", false);

  const page = await ouvrir("/pilotage/objectifs", cosmic);
  verifier("la page des objectifs s'ouvre", page.statut === 200, `Statut ${page.statut}.`);
  verifier("un Founder règle l'objectif d'une société", page.html.includes('aria-label="Modifier : Objectif R+ — '));
  verifier("…et ses taux", page.html.includes('aria-label="Modifier : Taux RT → R+ — '));
  const techniques = ["réparti ·", "ta part", "mois ÷", "proposé :"].filter((mot) => page.html.includes(mot));
  verifier("aucun texte technique dans l'écran", techniques.length === 0, techniques.join(", "));

  // Le total réparti = part perso + chaque N-1, colonne par colonne.
  const valeurs = new Map<string, number>();
  for (const [, cle, valeur] of page.html.matchAll(/data-objectif="([^"]+)" data-valeur="([^"]+)"/g)) valeurs.set(cle, Number(valeur));
  const ecarts: string[] = [];
  let totaux = 0;
  for (const [, colonne, somme] of page.html.matchAll(/data-total="([^"]+)" data-somme="([^"]+)"/g)) {
    totaux += 1;
    const attendu = [...valeurs]
      .filter(([cle]) => cle.endsWith(`|${colonne}`) && !cle.startsWith("perimetre|"))
      .reduce((total, [, v]) => total + v, 0);
    if (attendu !== Number(somme)) ecarts.push(`${colonne} : total ${somme}, lignes ${attendu}`);
  }
  verifier(`le total réparti retombe sur ses lignes (${totaux} colonnes)`, totaux > 0 && ecarts.length === 0, ecarts.join(" ; ") || "Aucun total affiché.");

  const pourLeBm = await ouvrir("/pilotage/objectifs", bm);
  verifier("un BM sans équipe ouvre ses objectifs", pourLeBm.statut === 200, `Statut ${pourLeBm.statut}.`);
  verifier("…sans part perso ni total réparti : son objectif EST sa part", !pourLeBm.html.includes('data-ligne="perso"') && !pourLeBm.html.includes('data-ligne="total"'));
  verifier("…le bandeau de sa société, en lecture seule", pourLeBm.html.includes("data-bandeau-societe=") && !pourLeBm.html.includes('aria-label="Modifier : Objectif R+ — '));
  verifier("…et pas l'objectif qu'il a reçu à modifier", !pourLeBm.html.includes('aria-label="Modifier : R+ — '));
  const ailleurs = await ouvrir(`/pilotage/objectifs?personne=${cosmic.id}`, bm);
  verifier("un BM n'ouvre pas la répartition de quelqu'un hors de son équipe", !ailleurs.html.includes(`Périmètre de ${cosmic.prenom}`));

  // 10/12/2026 : le même sens partout, R+ → Calls, et une période qui change les chiffres.
  const etapes = [...page.html.matchAll(/data-etape="([A-Z_]+)"/g)].map((m) => m[1]);
  verifier(
    "le bandeau va de R+ à Calls : R+, RT, CV envoyés, Besoins, RDV, P+, Calls",
    etapes.slice(0, 7).join(",") === "R_PLUS,RT,CV_ENVOYE,BESOIN,RDV,P_PLUS,COLD_CALL",
    `Ordre lu : ${etapes.slice(0, 7).join(", ") || "aucun"}.`,
  );
  verifier("le sélecteur de période est là, avec ses positions", /data-periodicite="[A-Z]+"/.test(page.html) && page.html.includes('data-segment="SEMAINE"') && page.html.includes('data-segment="ANNEE"'));
  const faitsDe = (html: string) =>
    new Map(
      // React glisse « <!-- --> » entre un nombre et son texte (pièges connus).
      [...html.matchAll(/data-fait-societe="([A-Z_]+)"[^>]*>([\s\S]*?)fait/g)].map((m) => [m[1], Number(m[2].replace(/<[^>]*>/g, "").replace(/\D/g, ""))]),
    );
  const mois = await ouvrir("/pilotage/objectifs?periodicite=MOIS", cosmic);
  const annee = await ouvrir("/pilotage/objectifs?periodicite=ANNEE", cosmic);
  const semaine = await ouvrir("/pilotage/objectifs?periodicite=SEMAINE", cosmic);
  const faitsMois = faitsDe(mois.html);
  const faitsAnnee = faitsDe(annee.html);
  const plusPetits = [...faitsMois].filter(([cle, n]) => (faitsAnnee.get(cle) ?? -1) < n);
  verifier(
    "l'année compte au moins autant que le mois, étape par étape",
    faitsMois.size > 0 && faitsAnnee.size === faitsMois.size && plusPetits.length === 0,
    plusPetits.map(([cle]) => cle).join(", ") || `${faitsMois.size} / ${faitsAnnee.size} étapes lues.`,
  );
  verifier("en vue Semaine, plus de « Cette semaine : … »", semaine.statut === 200 && !semaine.html.includes("data-cette-semaine"));

  // 10/12/2026 (soir) : le grand chiffre de chaque carte se saisit d'un clic,
  // pour TOUTES les sociétés, par les Founders seulement.
  const bandeauxDe = (html: string) =>
    html.split("data-bandeau-societe=").slice(1).map((morceau) => ({
      code: morceau.slice(1, morceau.indexOf('"', 1)),
      grands: (morceau.match(/data-grand-chiffre-modifiable/g) ?? []).length,
    }));
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  for (const [qui, personne] of [["le COSMIC FOUNDER", cosmic], ["un Founder", founder]] as const) {
    if (!personne) {
      verifier(`${qui} existe dans la démo`, false);
      continue;
    }
    // Dans TOUTES les vues (10/12/2026, nuit) : Semaine, Mois, Trimestre, Année.
    for (const vue of ["SEMAINE", "MOIS", "TRIMESTRE", "ANNEE"]) {
      const lus = bandeauxDe((await ouvrir(`/pilotage/objectifs?periodicite=${vue}`, personne)).html);
      const incomplets = lus.filter((b) => b.grands !== 7);
      verifier(
        `${qui} saisit les sept grands chiffres de chaque société en vue ${vue} (${lus.length} sociétés)`,
        lus.length >= 2 && incomplets.length === 0,
        incomplets.map((b) => `${b.code} : ${b.grands}`).join(", ") || `${lus.length} bandeau(x).`,
      );
    }
  }
  for (const vue of ["SEMAINE", "MOIS", "TRIMESTRE", "ANNEE"]) {
    const vuParLeBm = await ouvrir(`/pilotage/objectifs?periodicite=${vue}`, bm);
    verifier(
      `un BM n'a aucun grand chiffre à saisir en vue ${vue}`,
      vuParLeBm.statut === 200 && vuParLeBm.html.includes("data-bandeau-societe") && !vuParLeBm.html.includes("data-grand-chiffre-modifiable"),
    );
  }
  verifier(
    "le lien « Saisir l'objectif en vue Mois » a disparu",
    !(await ouvrir("/pilotage/objectifs?periodicite=TRIMESTRE", cosmic)).html.includes("data-saisie-en-vue-mois"),
  );

  // « Autres objectifs » (ETP) : le rendu de « Mon équipe », jamais l'escalier.
  const debutGrille = page.html.indexOf("data-tableau-objectifs");
  const grille = debutGrille < 0 ? "" : page.html.slice(debutGrille, page.html.indexOf("</table>", debutGrille));
  const profondeurs = [...grille.matchAll(/data-profondeur="(\d+)"/g)].map((m) => Number(m[1]));
  const lignesN1 = profondeurs.filter((p) => p > 0).length;
  verifier(
    `« Autres objectifs » range ses ${profondeurs.length} lignes en arborescence`,
    profondeurs.length > 0 && profondeurs[0] === 0,
    debutGrille < 0 ? "Tableau absent." : `Profondeurs : ${profondeurs.join(",")}.`,
  );
  verifier("…sans indentation en escalier", grille.length > 0 && !/padding-left/i.test(grille));
  verifier(
    "…des traits de liaison pour chaque N-1, un manager mis en avant",
    lignesN1 === 0 || ((grille.match(/data-liaisons/g) ?? []).length === lignesN1 && grille.includes("data-manager")),
    `${lignesN1} N-1, ${(grille.match(/data-liaisons/g) ?? []).length} liaisons.`,
  );
  const equipe = await ouvrir("/tableau-de-bord?onglet=activite", cosmic);
  const debutEquipe = equipe.html.indexOf("data-tableau-equipe");
  const tableEquipe = debutEquipe < 0 ? "" : equipe.html.slice(debutEquipe, equipe.html.indexOf("</table>", debutEquipe));
  const n1Equipe = [...tableEquipe.matchAll(/data-profondeur="(\d+)"/g)].filter((m) => Number(m[1]) > 0).length;
  verifier(
    "…et le même composant que « Mon équipe » du tableau de bord",
    n1Equipe > 0 && (tableEquipe.match(/data-liaisons/g) ?? []).length === n1Equipe,
    debutEquipe < 0 ? "« Mon équipe » absent." : `${n1Equipe} N-1, ${(tableEquipe.match(/data-liaisons/g) ?? []).length} liaisons.`,
  );
}

/**
 * 63. L'ÉTOILE DU CRÉATEUR (09/12/2026, passation 5.4.2). Le compte créateur
 * se lit « Founder ★ » pour qui gère les utilisateurs, « Founder » sans
 * étoile pour un Founder et un Business Manager — dans le HTML lui-même, pas
 * seulement à l'écran. Et là où l'on attribue, « Founder — COSMIC FOUNDER ».
 */
async function lEtoileDuCreateur(utilisateurs: Personne[]) {
  titre("63. L'étoile du créateur : visible pour qui gère les utilisateurs, absente du HTML sinon");
  const fiche = await db.utilisateur.findFirst({ where: { createurDuCrm: true, actif: true }, select: { id: true }, orderBy: { id: "asc" } });
  const createur = utilisateurs.find((u) => u.id === fiche?.id);
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!createur || !founder || !bm) {
    return verifier("un compte créateur, un Founder et un Business Manager existent dans la démo", false);
  }

  const liste = await ouvrir("/administration/utilisateurs", createur);
  verifier("la liste des utilisateurs s'ouvre pour le créateur", liste.statut === 200, `Statut ${liste.statut}.`);
  verifier("…et l'étoile y est, avec son info-bulle", liste.html.includes("data-etoile-createur") && liste.html.includes("Créateur du CRM"));
  verifier("…COSMIC FOUNDER s'y attribue sous ses deux noms", liste.html.includes("Founder — COSMIC FOUNDER"));
  const profil = await ouvrir("/mon-profil", createur);
  verifier("Mon profil du créateur porte l'étoile et la protection", profil.html.includes("data-etoile-createur") && profil.html.includes('data-protection-createur="active"'));

  for (const [qui, personne] of [["un Founder", founder], ["un Business Manager", bm]] as const) {
    for (const chemin of ["/", "/administration/organigramme", "/administration/utilisateurs", "/mon-profil"]) {
      const page = await ouvrir(chemin, personne);
      verifier(
        `${qui} ne reçoit pas l'étoile sur ${chemin}`,
        !page.html.includes("data-etoile-createur") && !page.html.includes("★"),
      );
    }
  }
}

/**
 * 64. LES PERMISSIONS RÉSERVÉES (09/12/2026, règle 61). Un Admin CRM gère le
 * Founder et le Business Manager livrés, mais une habilitation renommée qui
 * porte une permission réservée ne s'attribue, ne se modifie ni ne se
 * duplique que par le créateur — et l'écran le dit. Les cases réservées de
 * « Composer une habilitation » sont grisées pour l'Admin CRM, pas pour le
 * créateur. Le contrôle prête Admin CRM à un Business Manager le temps de
 * l'ouvrir, puis rend tout tel quel.
 */
async function lesPermissionsReservees(utilisateurs: Personne[]) {
  titre("64. Permissions réservées : l'Admin CRM gère Founder et BM, pas un super-admin renommé");
  const fiche = await db.utilisateur.findFirst({ where: { createurDuCrm: true, actif: true }, select: { id: true }, orderBy: { id: "asc" } });
  const createur = utilisateurs.find((u) => u.id === fiche?.id);
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  const adminCrm = await db.habilitation.findFirst({ where: { code: "ADMIN_CRM" }, select: { id: true }, orderBy: { id: "asc" } });
  if (!createur || !bm || !adminCrm) {
    return verifier("un compte créateur, un Business Manager et l'habilitation Admin CRM existent dans la démo", false);
  }
  const avant = await db.utilisateur.findUniqueOrThrow({ where: { id: bm.id }, select: { habilitationId: true } });
  const support = await db.habilitation.create({
    data: {
      nom: `Support renommé (contrôle 64) ${Date.now()}`,
      portee: "GROUPE",
      permissions: { create: [{ permission: "PROSPECTION_VOIR" }, { permission: "VOIR_JOURNAL" }] },
    },
    select: { id: true },
  });
  try {
    await db.utilisateur.update({ where: { id: bm.id }, data: { habilitationId: adminCrm.id } });
    const pourLAdmin = await ouvrir("/administration/habilitations", bm);
    verifier("l'écran des habilitations s'ouvre pour un Admin CRM", pourLAdmin.statut === 200, `Statut ${pourLAdmin.statut}.`);
    const carte = (html: string, cle: string) => {
      const debut = html.indexOf(`data-habilitation="${cle}"`);
      return debut < 0 ? "" : html.slice(debut, debut + 400);
    };
    for (const code of ["FOUNDER", "MANAGER"]) {
      const bloc = carte(pourLAdmin.html, code);
      verifier(
        `…${code} y reste attribuable, sans mention réservée`,
        bloc.includes('data-reservee-au-createur="non"') && bloc.includes('data-attribuable="oui"'),
      );
    }
    const blocSupport = carte(pourLAdmin.html, support.id);
    verifier(
      "…le super-admin renommé y est réservé au créateur, et non attribuable",
      blocSupport.includes('data-reservee-au-createur="oui"') && blocSupport.includes('data-attribuable="non"'),
    );
    verifier("…l'écran dit pourquoi", pourLAdmin.texte.includes("seul le créateur du CRM la modifie, la duplique ou l"));
    verifier("…et grise les cases réservées", pourLAdmin.html.includes("Permission réservée : seul le créateur du CRM l"));

    const pourLeCreateur = await ouvrir("/administration/habilitations", createur);
    const blocCreateur = carte(pourLeCreateur.html, support.id);
    verifier(
      "pour le créateur, le même super-admin est attribuable, sans mention réservée",
      blocCreateur.includes('data-reservee-au-createur="non"') && blocCreateur.includes('data-attribuable="oui"'),
    );
    verifier("…et aucune case n'est grisée comme réservée", !pourLeCreateur.html.includes("Permission réservée : seul le créateur"));
  } finally {
    await db.utilisateur.update({ where: { id: bm.id }, data: { habilitationId: avant.habilitationId } });
    await db.permissionHabilitation.deleteMany({ where: { habilitationId: support.id } });
    await db.habilitation.delete({ where: { id: support.id } });
  }
}

/**
 * 71. DÉPOSER UNE PIÈCE, C'EST ÉCRIRE SUR LA FICHE (10/12/2026, règles 15
 * et 17). Un candidat disponible s'ouvre pour tous ; la zone de dépôt, elle,
 * ne s'offre qu'à qui le service accepterait — son porteur, sa ligne, la
 * direction —, jamais à un Business Manager hors périmètre.
 */
async function leDepotSuitLePerimetre(utilisateurs: Personne[]) {
  titre("71. Dépôt de document : la zone s'offre à qui voit la fiche candidat");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!bm || !cosmic) return verifier("un Business Manager sans équipe et un COSMIC FOUNDER existent", false);

  const candidats = await db.candidat.findMany({
    where: { ...ACTIF, anonymiseLe: null, proprietaireId: { notIn: [bm.id] } },
    orderBy: ORDRE_FIXE,
    take: 80,
    select: { id: true, proprietaireId: true },
  });
  let visible: { candidatId: string; porteur: Personne } | undefined;
  let invisible: string | undefined;
  for (const candidat of candidats) {
    const porteur = utilisateurs.find((u) => u.id === candidat.proprietaireId);
    if (!porteur) continue;
    const statut = (await ouvrir(`/candidats/${candidat.id}`, bm)).statut;
    if (statut === 200 && !visible) visible = { candidatId: candidat.id, porteur };
    if (statut !== 200 && !invisible) invisible = candidat.id;
    if (visible && invisible) break;
  }
  if (!visible) return verifier("un candidat d'un collègue, lisible par le BM sans équipe, existe dans la démo", false);

  // Une pièce de candidat se dépose par QUICONQUE voit la fiche (décision du
  // 10/12/2026) : le BM qui lit le candidat d'un collègue y trouve la zone.
  const pourLeBm = await ouvrir(`/candidats/${visible.candidatId}`, bm);
  verifier("le BM qui VOIT le candidat d'un collègue y trouve la zone de dépôt", pourLeBm.statut === 200 && pourLeBm.html.includes("data-depot-document="), `Statut ${pourLeBm.statut}.`);
  const pourLePorteur = await ouvrir(`/candidats/${visible.candidatId}`, visible.porteur);
  verifier("son porteur aussi", pourLePorteur.html.includes("data-depot-document="), `Statut ${pourLePorteur.statut}.`);
  const pourLaDirection = await ouvrir(`/candidats/${visible.candidatId}`, cosmic);
  verifier("la direction aussi", pourLaDirection.html.includes("data-depot-document="), `Statut ${pourLaDirection.statut}.`);

  // Qui ne voit PAS la fiche (consultant en mission hors périmètre) n'a ni la
  // fiche ni la zone — le service refuse de même (tests unitaires).
  if (invisible) {
    const horsDeVue = await ouvrir(`/candidats/${invisible}`, bm);
    verifier("un candidat que le BM ne voit pas ne lui offre aucune zone de dépôt", horsDeVue.statut !== 200 && !horsDeVue.html.includes("data-depot-document="), `Statut ${horsDeVue.statut}.`);
  }
}

/**
 * 72. LA FICHE MISSION RÉORGANISÉE (10/12/2026) : un bandeau d'identité, les
 * conditions à gauche (trois tuiles, les dates, la frise), « D'où elle vient »
 * à droite avec l'interlocuteur client ; les heures non ouvrées sont une
 * vraie carte, aux Founders seuls ; aucun coût ni marge (règle 55) ; au plus
 * une action principale (règle 64).
 */
async function laFicheMissionReorganisee(utilisateurs: Personne[]) {
  titre("72. Fiche mission : bandeau, conditions, origine, HNO en carte, aucun coût");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe dans le jeu de démonstration", false);

  const mission = await db.mission.findFirst({
    where: { archiveLe: null, statut: "EN_COURS", besoin: { contact: { isNot: null } } },
    orderBy: { id: "asc" },
    select: { id: true, besoin: { select: { contact: { select: { prenom: true, nom: true } } } } },
  });
  if (!mission) return verifier("une mission en cours dont le besoin a un demandeur existe dans la démo", false);

  const fiche = await ouvrir(`/missions/${mission.id}`, cosmic);
  verifier("la fiche mission s'ouvre", fiche.statut === 200, `Statut ${fiche.statut}.`);
  verifier(
    "bandeau d'identité, conditions, origine et frise sont là",
    ["data-bandeau-mission=", "data-conditions-mission=", "data-origine-mission=", "data-frise-mission="].every((m) => fiche.html.includes(m)),
  );
  verifier("les trois tuiles : TJM vendu, Occupation, Télétravail", ["TJM vendu", "Occupation", "Télétravail"].every((t) => fiche.texte.includes(t)));
  const contact = mission.besoin.contact;
  verifier(
    "l'interlocuteur client (demandeur du besoin) est nommé",
    !!contact && fiche.texte.includes(contact.nom ?? "") && fiche.texte.includes("Interlocuteur client"),
  );
  verifier(
    "les HNO sont une carte « Heures non ouvrées » avec son bouton, plus de « + HNO » flottant",
    fiche.html.includes("data-hno-mission") && fiche.texte.includes("Heures non ouvrées") && fiche.html.includes("Ajouter des HNO"),
  );
  verifier("aucun coût ni marge sur la fiche (règle 55)", !/Coût journalier|Marge brute|Marge réelle/.test(fiche.texte));
  const principales = (fiche.html.match(/data-action-principale/g) ?? []).length;
  verifier("au plus une action principale (règle 64)", principales <= 1, `${principales} trouvées.`);

  // Le Business Manager porteur : la fiche, sans la carte des HNO (Founders).
  const bms = utilisateurs.filter((u) => u.habilitation === "MANAGER").map((u) => u.id);
  const sienne = await db.mission.findFirst({
    where: { archiveLe: null, statut: "EN_COURS", proprietaireId: { in: bms } },
    orderBy: { id: "asc" },
    select: { id: true, proprietaireId: true },
  });
  const bm = utilisateurs.find((u) => u.id === sienne?.proprietaireId);
  if (!sienne || !bm) return verifier("une mission en cours portée par un Business Manager existe", false);
  const pourLeBm = await ouvrir(`/missions/${sienne.id}`, bm);
  verifier(
    "le BM porteur a le bandeau, mais pas la carte des HNO",
    pourLeBm.statut === 200 && pourLeBm.html.includes("data-bandeau-mission=") && !pourLeBm.html.includes("data-hno-mission"),
    `Statut ${pourLeBm.statut}.`,
  );
}

/**
 * 73. LES RDV PRIS VIA FLUNTER, À CONFIRMER (10/12/2026) : l'auteur du dernier
 * appel Flunter (résultat « Rendez-vous pris ») le lit dans Ma journée, avec
 * le contact nommé et son bouton ; personne d'autre ; et un P+ consigné après
 * l'appel le fait disparaître (calculé à l'affichage, règle 20). Depuis le
 * 15/12/2026, la ligne offre « Voir la fiche » et « C'est déjà fait », qui la
 * retire sans P+ — et n'écrit rien en « voir comme ».
 */
async function lesRdvFlunterAConfirmer(utilisateurs: Personne[]) {
  titre("73. Ma journée : les rendez-vous pris via Flunter, à confirmer en P+");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const managers = utilisateurs.filter((u) => u.habilitation === "MANAGER");
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null }, proprietaireId: { in: managers.map((m) => m.id) } },
    orderBy: ORDRE_FIXE,
    select: { id: true, nom: true, compteId: true, proprietaireId: true },
  });
  const bm = managers.find((m) => m.id === contact?.proprietaireId);
  if (!cosmic || !contact || !bm) return verifier("un contact actif suivi par un Business Manager existe", false);

  const valeur = 950_000 + (Date.now() % 40_000);
  const appelLe = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const marque = `ecrans73-${Date.now()}`;
  await db.referentielFlunter.create({ data: { genre: "ISSUE", cle: String(valeur), libelle: "outcome.meeting_booked", luLe: new Date() } });
  await db.contactFlunter.create({
    data: { contactId: contact.id, flunterUuid: marque, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: appelLe, reluLe: new Date() },
  });
  const appel = await db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter (contrôle 73)",
      dateActivite: appelLe,
      contactId: contact.id,
      compteId: contact.compteId,
      auteurId: bm.id,
      sourceExterne: "FLUNTER_APPEL",
      sourceExterneId: `flunter:${marque}`,
    },
  });
  let rdvId: string | null = null;
  try {
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", bm);
    verifier(
      "l'auteur de l'appel lit l'alerte, le contact nommé, avec son bouton",
      journee.statut === 200 &&
        journee.html.includes("data-rdv-flunter=") &&
        journee.html.includes(`data-confirmer-rdv-flunter="${contact.id}"`) &&
        journee.texte.includes(contact.nom ?? ""),
      `Statut ${journee.statut}.`,
    );
    const pourUnAutre = await ouvrir("/tableau-de-bord?onglet=journee", cosmic);
    verifier("personne d'autre ne la reçoit", !pourUnAutre.html.includes(`data-confirmer-rdv-flunter="${contact.id}"`));

    // Le CHECK MANUEL (15/12/2026) : « Voir la fiche » mène aux échanges du
    // contact, « C'est déjà fait » écarte la ligne sans créer de P+.
    verifier(
      "la ligne offre « Voir la fiche » (vers ses échanges) et « C'est déjà fait »",
      journee.html.includes(`data-voir-fiche-rdv-flunter="${contact.id}"`) &&
        journee.html.includes(`href="/contacts/${contact.id}#echanges"`) &&
        journee.html.includes(`data-deja-fait-rdv-flunter="${contact.id}"`),
    );
    const idDejaFait = idActionServeur("src/app/journee/actions.ts", "marquerRdvFlunterDejaConsigne");
    if (!idDejaFait) return verifier("l'action « marquerRdvFlunterDejaConsigne » est au manifeste de Next", false);
    // Un seul argument, une chaîne : React l'envoie en texte, « [contactId] ».
    const dejaFait = (qui: Personne, cookieEnPlus = "") => {
      const enTetes = enTetesDe(qui, "mistral");
      return fetch(`${BASE}/tableau-de-bord?onglet=journee`, {
        method: "POST",
        headers: {
          ...enTetes,
          cookie: `${enTetes.cookie}${cookieEnPlus}`,
          "next-action": idDejaFait,
          accept: "text/x-component",
          "content-type": "text/plain;charset=UTF-8",
        },
        body: JSON.stringify([contact.id]),
        redirect: "manual",
      });
    };
    await dejaFait(cosmic, `; vectio-voir-comme=${bm.id}.${Date.now()}`);
    verifier(
      "en « voir comme » l'auteur, « C'est déjà fait » n'écrit rien",
      (await db.rdvFlunterTraite.count({ where: { contactId: contact.id } })) === 0,
    );
    const reponse = await dejaFait(bm);
    const marqueur = await db.rdvFlunterTraite.count({ where: { contactId: contact.id } });
    const pPlus = await db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS", creeLe: { gte: appelLe } } });
    const decision = await db.journalModification.count({ where: { objet: "CONTACT", objetId: contact.id, action: "DECISION", champ: "RDV Flunter", auteurId: bm.id } });
    const sansLaLigne = await ouvrir("/tableau-de-bord?onglet=journee", bm);
    verifier(
      "« C'est déjà fait » retire la ligne, sans P+, avec sa décision au journal du contact",
      reponse.status === 200 && marqueur === 1 && pPlus === 0 && decision === 1 && !sansLaLigne.html.includes(`data-confirmer-rdv-flunter="${contact.id}"`),
      `Statut ${reponse.status}, marqueur ${marqueur}, P+ ${pPlus}, décision ${decision}.`,
    );
    // L'alerte revient pour la suite du contrôle (le P+ qui l'éteint).
    await db.rdvFlunterTraite.delete({ where: { contactId: contact.id } });

    // Le P+ consigné après l'appel : l'alerte disparaît d'elle-même.
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sens: "SORTANT",
        sujet: "Rendez-vous (contrôle 73)",
        dateActivite: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        contactId: contact.id,
        compteId: contact.compteId,
        auteurId: bm.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: new Date(),
      },
    });
    rdvId = rdv.id;
    const apres = await ouvrir("/tableau-de-bord?onglet=journee", bm);
    verifier("une fois le P+ consigné, l'alerte disparaît", apres.statut === 200 && !apres.html.includes(`data-confirmer-rdv-flunter="${contact.id}"`));
  } finally {
    // Lignes du contrôle : retirées (miroir et cache sont techniques, règle 26).
    await db.activite.deleteMany({ where: { id: { in: [appel.id, ...(rdvId ? [rdvId] : [])] } } });
    await db.rdvFlunterTraite.deleteMany({ where: { contactId: contact.id } });
    await db.journalModification.deleteMany({ where: { objet: "CONTACT", objetId: contact.id, action: "DECISION", champ: "RDV Flunter" } });
    await db.contactFlunter.delete({ where: { contactId: contact.id } });
    await db.referentielFlunter.delete({ where: { genre_cle: { genre: "ISSUE", cle: String(valeur) } } });
  }
}

/**
 * 74. MA JOURNÉE (refondue le 10/12/2026 ; seulement l'actionnable depuis le
 * 14/12/2026) : le business d'abord, toujours visible. La priorité du jour,
 * la carte des objectifs du mois et les comptes à travailler ont QUITTÉ
 * l'écran — leur absence est vérifiée. Les trois cartes business (RDV Flunter à confirmer, clients à rappeler, pipeline) se lisent
 * SANS RIEN DÉPLIER — avant le premier <details> de la page —, un RDV Flunter
 * y est nommé avec son bouton, et « Suivi & administration » est UNE section
 * repliée, fermée, qui montre ses compteurs dans son <summary>, APRÈS le
 * business. Casser l'ordre (l'admin au-dessus) fait rougir ce contrôle.
 */
async function laJourneeRefondue(utilisateurs: Personne[]) {
  titre("74. Ma journée refondue : le business d'abord, l'administration repliée");
  const managers = utilisateurs.filter((u) => u.habilitation === "MANAGER");
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null }, proprietaireId: { in: managers.map((m) => m.id) } },
    orderBy: ORDRE_FIXE,
    select: { id: true, nom: true, compteId: true, proprietaireId: true },
  });
  const bm = managers.find((m) => m.id === contact?.proprietaireId);
  if (!contact || !bm) return verifier("un contact actif suivi par un Business Manager existe", false);

  const contenuDe = (html: string) => (html.split("<main")[1] ?? "").split("</main>")[0];
  const premierRepli = (contenu: string) => {
    const i = contenu.indexOf("<details");
    return i < 0 ? Number.POSITIVE_INFINITY : i;
  };

  // Le même rendez-vous Flunter que le contrôle 73 : la carte doit le nommer.
  const valeur = 990_000 + (Date.now() % 9_000);
  const appelLe = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const marque = `ecrans74-${Date.now()}`;
  await db.referentielFlunter.create({ data: { genre: "ISSUE", cle: String(valeur), libelle: "outcome.meeting_booked", luLe: new Date() } });
  await db.contactFlunter.create({
    data: { contactId: contact.id, flunterUuid: marque, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: appelLe, reluLe: new Date() },
  });
  const appel = await db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter (contrôle 74)",
      dateActivite: appelLe,
      contactId: contact.id,
      compteId: contact.compteId,
      auteurId: bm.id,
      sourceExterne: "FLUNTER_APPEL",
      sourceExterneId: `flunter:${marque}`,
    },
  });
  try {
    const page = await ouvrir("/tableau-de-bord?onglet=journee", bm);
    const contenu = contenuDe(page.html);
    const repli = premierRepli(contenu);
    const positions = {
      rdv: contenu.indexOf('data-bloc-business="rdv-flunter"'),
      clients: contenu.indexOf('data-bloc-business="clients"'),
      pipeline: contenu.indexOf('data-bloc-business="pipeline"'),
      bouton: contenu.indexOf(`data-confirmer-rdv-flunter="${contact.id}"`),
    };
    const absents = Object.entries(positions).filter(([, i]) => i < 0).map(([cle]) => cle);
    const replies = Object.entries(positions).filter(([, i]) => i > repli).map(([cle]) => cle);
    const retires = [
      ["priorité du jour", contenu.includes("data-journee-priorite=") || page.texte.includes("Ta priorité aujourd")],
      ["objectifs du mois", contenu.includes('aria-label="Objectifs du mois"') || /Objectifs · /.test(page.texte)],
      ["comptes à travailler", /omptes à travailler/.test(page.texte)],
    ].filter(([, present]) => present).map(([nom]) => nom);
    verifier(
      "ni priorité du jour, ni objectifs du mois, ni comptes à travailler",
      page.statut === 200 && retires.length === 0,
      `Encore là : ${retires.join(", ")}.`,
    );
    verifier(
      "les trois cartes business sont là, le RDV Flunter nommé avec son bouton",
      page.statut === 200 && contenu.includes("data-journee-refondue=") && absents.length === 0 && page.texte.includes(contact.nom ?? ""),
      `Statut ${page.statut} ; absents : ${absents.join(", ") || "aucun"}.`,
    );
    verifier(
      "tout le business se lit SANS RIEN DÉPLIER (avant le premier <details>)",
      absents.length === 0 && replies.length === 0,
      `Derrière un repli : ${replies.join(", ") || "aucun"}.`,
    );
  } finally {
    await db.activite.delete({ where: { id: appel.id } });
    await db.contactFlunter.delete({ where: { contactId: contact.id } });
    await db.referentielFlunter.delete({ where: { genre_cle: { genre: "ISSUE", cle: String(valeur) } } });
  }

  // La section « Suivi & administration » : chez la première personne qui en a une.
  let vue = false;
  for (const lecteur of utilisateurs.filter((u) => u.habilitation)) {
    const contenu = contenuDe((await ouvrir("/tableau-de-bord?onglet=journee", lecteur)).html);
    const balise = contenu.match(/<details[^>]*data-suivi-administration[^>]*>/);
    if (!balise || balise.index === undefined) continue;
    vue = true;
    const resume = contenu.slice(balise.index, contenu.indexOf("</summary>", balise.index));
    const dernierBusiness = Math.max(
      contenu.indexOf('data-bloc-business="rdv-flunter"'),
      contenu.indexOf('data-bloc-business="clients"'),
      contenu.indexOf('data-bloc-business="pipeline"'),
    );
    verifier(
      `${lecteur.prenom} : « Suivi & administration » est fermée, sous le business, compteurs visibles`,
      !/\sopen(=|\s|>)/.test(balise[0]) &&
        balise.index > dernierBusiness &&
        dernierBusiness >= 0 &&
        resume.includes("data-compteur-famille="),
      `Ouverte : ${/\sopen(=|\s|>)/.test(balise[0])} ; après le business : ${balise.index > dernierBusiness} ; compteurs : ${resume.includes("data-compteur-famille=")}.`,
    );
    verifier(
      `${lecteur.prenom} : une seule section d'administration`,
      (contenu.match(/data-suivi-administration=/g) ?? []).length === 1,
    );
    break;
  }
  verifier("au moins une journée de la démonstration a une section « Suivi & administration » (sinon rien n'est prouvé)", vue);
}

main().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});

/**
 * 75 (11/12/2026). La société d'un candidat ou d'un consultant : chaque ligne
 * des listes la dit, le filtre ne garde que la société demandée (et sans
 * filtre, les deux sociétés restent : le vivier est ouvert, règle 17), la
 * fiche l'affiche. Une fiche est passée chez Consulting le temps du contrôle,
 * pour que les deux sociétés soient présentes quel que soit le jeu de démo.
 */
async function laSocieteDuCandidat(utilisateurs: Personne[]) {
  titre("75. Société d'un candidat ou d'un consultant : affichée, filtrée, jamais cloisonnée");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER pour éprouver la société des candidats", false);
  const consultant = await db.candidat.findFirst({
    where: { ...ACTIF, anonymiseLe: null, statut: "CONSULTANT", entite: "mistral" },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  if (!consultant) return verifier("un consultant actif chez Mistral existe", false);
  await db.candidat.update({ where: { id: consultant.id }, data: { entite: "consulting" } });
  try {
    const societesDe = (html: string, attribut: string) =>
      [...html.matchAll(new RegExp(`${attribut}="([^"]*)"`, "g"))].map((m) => m[1]);

    const tous = await ouvrir("/consultants", fondateur);
    const codesTous = societesDe(tous.html, "data-societe-consultant");
    verifier(
      "Consultants : chaque ligne dit sa société, et sans filtre les deux sociétés sont là",
      codesTous.length > 0 && codesTous.every(Boolean) && codesTous.includes("consulting") && codesTous.includes("mistral"),
      `Sociétés lues : ${[...new Set(codesTous)].join(", ") || "aucune"}.`,
    );
    const filtres = societesDe((await ouvrir("/consultants?societe=consulting", fondateur)).html, "data-societe-consultant");
    verifier(
      "Consultants filtrés « Consulting » : uniquement Consulting, et le consultant déplacé y est",
      filtres.length > 0 && filtres.every((code) => code === "consulting") && filtres.length < codesTous.length,
      `Lignes filtrées : ${filtres.join(", ") || "aucune"}.`,
    );

    const candidatsFiltres = societesDe(
      (await ouvrir("/candidats?statut=TOUS&agence=TOUS&societe=consulting", fondateur)).html,
      "data-societe-candidat",
    );
    verifier(
      "Candidats filtrés « Consulting » : uniquement Consulting",
      candidatsFiltres.length > 0 && candidatsFiltres.every((code) => code === "consulting"),
      `Lignes : ${candidatsFiltres.join(", ") || "aucune"}.`,
    );

    const fiche = await ouvrir(`/consultants/${consultant.id}`, fondateur);
    verifier(
      "la fiche consultant affiche sa société, modifiable sur place pour qui le peut",
      fiche.statut === 200 && fiche.html.includes('data-societe-candidat="consulting"') && fiche.html.includes("Modifier : Société de "),
      `Statut ${fiche.statut}.`,
    );
  } finally {
    await db.candidat.update({ where: { id: consultant.id }, data: { entite: "mistral" } });
  }
}


/**
 * 76. Interface instantanée (11/12/2026). Le comportement au clic (barre qui
 * s'allume, valeur anticipée puis retour arrière, garde d'envoi du mode appel)
 * vit dans le navigateur et se vérifie là ; ce contrôle tient ce que le
 * serveur rend : la barre de navigation est montée sur CHAQUE écran, au repos,
 * et la carte d'appel n'arrive jamais « en cours ».
 */
async function lInterfaceInstantanee(utilisateurs: Personne[]) {
  titre("76. Interface instantanée : la barre de navigation sur chaque écran, au repos");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER pour éprouver la barre de navigation", false);
  const compte = await db.compte.findFirst({ where: { ...ACTIF }, orderBy: ORDRE_FIXE, select: { id: true } });
  // Les adresses FINALES : `ouvrir` ne suit pas une redirection (307).
  const appelAdresse = `/prospection/appel?comptes=CLIENTS&statut=TOUS&depuis=${encodeURIComponent(new Date().toISOString())}`;
  const ecrans = ["/tableau-de-bord?onglet=activite", "/candidats", "/comptes", appelAdresse, ...(compte ? [`/comptes/${compte.id}`] : [])];
  for (const chemin of ecrans) {
    const page = await ouvrir(chemin, fondateur);
    const barres = [...page.html.matchAll(/data-barre-navigation="([^"]*)"/g)].map((m) => m[1]);
    verifier(
      `${chemin} : une barre de navigation, au repos`,
      page.statut === 200 && barres.length === 1 && barres[0] === "repos",
      `Statut ${page.statut}, barres lues : ${barres.join(", ") || "aucune"}.`,
    );
  }
  const appel = await ouvrir(appelAdresse, fondateur);
  if (appel.html.includes("data-carte-appel")) {
    verifier(
      "Mode appel : la carte arrive prête, jamais « en cours »",
      !/data-carte-appel="[^"]*"[^>]*data-envoi=/.test(appel.html) && !/aria-busy="true"[^>]*data-carte-appel/.test(appel.html),
    );
  }
}

/**
 * 77. « Nouvelle liste depuis cette sélection » (11/12/2026). Le Mode appel
 * offre le bouton à qui crée des listes — un Founder, un Business Manager —
 * et JAMAIS en « voir comme », où le service refuserait de toute façon. Ce
 * que la liste contient (la sélection, moins les écartés nommés) est tenu par
 * `tests/services/liste-depuis-selection.test.ts`.
 */
async function laListeDepuisLaSelection(utilisateurs: Personne[]) {
  titre("77. Nouvelle liste depuis la sélection : Mode appel et onglet Contacts, jamais en « voir comme »");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!cosmic || !founder || !bm) return verifier("un COSMIC FOUNDER, un Founder et un Business Manager existent", false);
  const adresse = `/prospection/appel?statut=TOUS&depuis=${encodeURIComponent(new Date().toISOString())}`;
  const offert = (html: string) => html.includes("data-liste-depuis-selection=") && html.includes("Nouvelle liste depuis cette sélection");

  for (const personne of [cosmic, bm]) {
    const page = await ouvrir(adresse, personne);
    verifier(
      `${personne.prenom} : le Mode appel offre « Nouvelle liste depuis cette sélection »`,
      page.statut === 200 && offert(page.html),
      `Statut ${page.statut}.`,
    );
  }

  const enTetes = enTetesDe(cosmic, "mistral");
  const vu = await fetch(`${BASE}${adresse}`, {
    headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
    redirect: "manual",
  });
  const html = await vu.text();
  verifier(
    "en « voir comme » un Founder : le Mode appel s'ouvre, sans le bouton",
    vu.status === 200 && html.includes("data-mode-appel-deux-parties") && !offert(html),
    `Statut ${vu.status}, bouton présent : ${offert(html)}.`,
  );

  // Comptes & contacts, onglet Contacts : les filtres de l'onglet deviennent
  // une liste (même composant, même refus en « voir comme »).
  const adresseContacts = "/comptes?onglet=contacts";
  const offertContacts = (html: string) => html.includes("data-liste-depuis-selection=") && html.includes("Nouvelle liste avec ces filtres");
  for (const personne of [cosmic, bm]) {
    const page = await ouvrir(adresseContacts, personne);
    verifier(
      `${personne.prenom} : l'onglet Contacts offre « Nouvelle liste avec ces filtres »`,
      page.statut === 200 && offertContacts(page.html),
      `Statut ${page.statut}.`,
    );
  }
  const vuContacts = await fetch(`${BASE}${adresseContacts}`, {
    headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
    redirect: "manual",
  });
  const htmlContacts = await vuContacts.text();
  verifier(
    "en « voir comme » un Founder : l'onglet Contacts s'ouvre, sans le bouton",
    vuContacts.status === 200 && htmlContacts.includes("Comptes &amp; contacts") && !offertContacts(htmlContacts),
    `Statut ${vuContacts.status}, bouton présent : ${offertContacts(htmlContacts)}.`,
  );

  // « Ajouter depuis la base » (11/12/2026) : sur une liste qu'on peut
  // modifier, le bouton mène à l'onglet Contacts, qui offre « Ajouter ces N
  // contacts à la liste » à la place de « Nouvelle liste ». En « voir comme »,
  // ni l'un ni l'autre. Ce qui entre est tenu par le test du service.
  const sienne =
    (await db.liste.findFirst({ where: { creeParId: cosmic.id }, select: { id: true }, orderBy: { id: "asc" } })) ??
    (await db.liste.create({ data: { nom: `Contrôle 77 · ${Date.now()}`, creeParId: cosmic.id }, select: { id: true } }));
  const lien = `/comptes?onglet=contacts&amp;ajouterA=${sienne.id}`;
  const fiche = await ouvrir(`/listes/${sienne.id}`, cosmic);
  verifier(
    "la page d'une liste à soi offre « Ajouter depuis la base », vers l'onglet Contacts",
    fiche.statut === 200 && fiche.html.includes("Ajouter depuis la base") && fiche.html.includes(lien),
    `Statut ${fiche.statut}.`,
  );
  const ajout = await ouvrir(`/comptes?onglet=contacts&ajouterA=${sienne.id}`, cosmic);
  const offertAjout = (html: string) => html.includes(`data-ajout-depuis-la-base="${sienne.id}"`) && /Ajouter ces\s*[\d\s ]+\s*contacts à la liste/.test(html.replace(/<!-- -->/g, ""));
  verifier(
    "l'onglet Contacts ouvert depuis la liste offre « Ajouter ces N contacts à la liste », pas « Nouvelle liste »",
    ajout.statut === 200 && offertAjout(ajout.html) && !offertContacts(ajout.html),
    `Statut ${ajout.statut}.`,
  );
  const voirComme = { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` };
  const ficheVue = await fetch(`${BASE}/listes/${sienne.id}`, { headers: voirComme, redirect: "manual" });
  const htmlFicheVue = await ficheVue.text();
  verifier(
    "en « voir comme » : la page de la liste n'offre pas « Ajouter depuis la base »",
    !htmlFicheVue.includes("Ajouter depuis la base"),
    `Statut ${ficheVue.status}.`,
  );
  const ajoutVu = await fetch(`${BASE}/comptes?onglet=contacts&ajouterA=${sienne.id}`, { headers: voirComme, redirect: "manual" });
  const htmlAjoutVu = await ajoutVu.text();
  verifier(
    "en « voir comme » : l'onglet Contacts ouvert depuis la liste n'offre pas l'ajout",
    ajoutVu.status === 200 && !offertAjout(htmlAjoutVu),
    `Statut ${ajoutVu.status}.`,
  );
}

/**
 * 78. UN CONTACT, UNE OU PLUSIEURS SOCIÉTÉS (11/12/2026). Deux contacts sur un
 * même compte Mistral : l'un {Mistral, Consulting}, l'autre {Mistral}. Le
 * filtre Société de Comptes & contacts et du Mode appel lit la LIAISON du
 * contact, jamais son compte — dans les deux sens : Consulting montre le
 * premier et cache le second, Mistral montre les deux, et sans filtre c'est
 * la société ACTIVE qui décide. Le sélecteur s'ouvre pour qui peut modifier
 * la fiche, jamais en « voir comme ». Les règles elles-mêmes sont tenues par
 * `tests/services/contacts-societes.test.ts`.
 */
async function lesSocietesDuContact(utilisateurs: Personne[]) {
  titre("78. Sociétés d'un contact : filtre sur la liaison, sélecteur sur place, jamais en « voir comme »");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!cosmic || !founder) return verifier("un COSMIC FOUNDER et un Founder existent", false);

  const marque = `Ctl78${Date.now()}`;
  const compte = await db.compte.create({ data: { nom: `Compte ${marque}`, entite: "mistral", proprietaireId: cosmic.id } });
  const creer = (prenom: string, societes: string[]) =>
    db.contact.create({
      data: {
        prenom,
        nom: marque,
        compteId: compte.id,
        proprietaireId: cosmic.id,
        telephone: numeroDeControle(),
        entite: "mistral",
        societes: { create: societes.map((societeCode) => ({ societeCode })) },
      },
    });
  const duo = await creer("Ambre", ["mistral", "consulting"]);
  const seul = await creer("Basile", ["mistral"]);
  const present = (html: string, id: string) => html.includes(`/contacts/${id}`);

  // Comptes & contacts, onglet Contacts.
  const liste = (societe: string | null, entite = "mistral") =>
    ouvrir(`/comptes?onglet=contacts&q=${marque}${societe ? `&societe=${societe}` : ""}`, cosmic, entite);
  const consulting = await liste("consulting");
  verifier(
    "Contacts, Société = Consulting : le contact {Mistral, Consulting} y est, le contact {Mistral} n'y est pas",
    consulting.statut === 200 && present(consulting.html, duo.id) && !present(consulting.html, seul.id),
    `Statut ${consulting.statut}.`,
  );
  const mistral = await liste("mistral");
  verifier(
    "Contacts, Société = Mistral : les deux y sont",
    mistral.statut === 200 && present(mistral.html, duo.id) && present(mistral.html, seul.id),
    `Statut ${mistral.statut}.`,
  );
  const parDefaut = await liste(null, "consulting");
  verifier(
    "Contacts sans filtre, société active Consulting : la société active décide",
    parDefaut.statut === 200 && present(parDefaut.html, duo.id) && !present(parDefaut.html, seul.id),
    `Statut ${parDefaut.statut}.`,
  );
  const lesDeux = await liste("toutes", "consulting");
  verifier(
    "Contacts, « Les deux » : les deux y sont, et le sélecteur de société est proposé",
    lesDeux.statut === 200 &&
      present(lesDeux.html, duo.id) &&
      present(lesDeux.html, seul.id) &&
      lesDeux.html.includes("data-filtre-societe-contacts") &&
      lesDeux.html.includes("data-societes-modifiables"),
    `Statut ${lesDeux.statut}.`,
  );

  // Le Mode appel lit le même filtre.
  const appel = (societe: string) =>
    ouvrir(`/prospection/appel?statut=TOUS&q=${marque}&societe=${societe}&depuis=${encodeURIComponent(new Date().toISOString())}`, cosmic);
  const appelConsulting = await appel("consulting");
  verifier(
    "Mode appel, Société = Consulting : le contact {Mistral} n'est pas dans la liste",
    appelConsulting.statut === 200 &&
      appelConsulting.html.includes(`data-ligne-appel="${duo.id}"`) &&
      !appelConsulting.html.includes(`data-ligne-appel="${seul.id}"`),
    `Statut ${appelConsulting.statut}.`,
  );
  const appelToutes = await appel("toutes");
  verifier(
    "Mode appel, « Les deux » : les deux sont dans la liste",
    appelToutes.statut === 200 &&
      appelToutes.html.includes(`data-ligne-appel="${duo.id}"`) &&
      appelToutes.html.includes(`data-ligne-appel="${seul.id}"`),
    `Statut ${appelToutes.statut}.`,
  );

  // La fiche : le sélecteur s'ouvre pour qui peut la modifier…
  const fiche = await ouvrir(`/contacts/${duo.id}`, cosmic);
  verifier(
    "la fiche montre ses deux sociétés, modifiables par qui peut la modifier",
    fiche.statut === 200 && fiche.html.includes(`data-societes-contact="consulting,mistral"`) && fiche.html.includes("data-societes-modifiables"),
    `Statut ${fiche.statut}.`,
  );
  // … et jamais en « voir comme », où elles restent lisibles.
  const enTetes = enTetesDe(cosmic, "mistral");
  const vu = await fetch(`${BASE}/contacts/${duo.id}`, {
    headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
    redirect: "manual",
  });
  const htmlVu = await vu.text();
  verifier(
    "en « voir comme » un Founder : les sociétés se lisent, le sélecteur ne s'ouvre pas",
    vu.status === 200 && htmlVu.includes(`data-societes-contact="consulting,mistral"`) && !htmlVu.includes("data-societes-modifiables"),
    `Statut ${vu.status}.`,
  );
}

/**
 * 79. CORRIGER UN ÉCHANGE (14/12/2026, `modifierActivite`). Sur la fiche d'un
 * contact, un échange SAISI À LA MAIN porte « Modifier », un échange REMONTÉ
 * (Flunter) seulement « Compte rendu » (22/12/2026) ; en « voir comme »,
 * aucun. Par l'API, la même correction s'écrit et se journalise ; toute
 * correction d'un échange remonté AUTRE que son compte rendu est refusée
 * (409) et ne change rien. Éprouvé dans les deux sens.
 */
async function laCorrectionDUnEchange(utilisateurs: Personne[]) {
  titre("79. Corriger un échange : le manuel se corrige et se journalise, le remonté refuse, rien en « voir comme »");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!cosmic || !bm) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, proprietaireId: bm.id },
    orderBy: ORDRE_FIXE,
    select: { id: true, compteId: true },
  });
  if (!contact) return verifier("un contact actif suivi par un Business Manager existe", false);

  const marque = `ecrans79-${Date.now()}`;
  const base = { type: "APPEL", sens: "ENTRANT", dateActivite: new Date(Date.now() - 86_400_000), contactId: contact.id, compteId: contact.compteId, auteurId: bm.id };
  const manuel = await db.activite.create({ data: { ...base, sujet: `Appel manuel (${marque})`, compteRendu: "Faute de frape" } });
  const remonte = await db.activite.create({
    data: { ...base, sujet: `Appel Flunter (${marque})`, compteRendu: "Copie Flunter", sourceExterne: "FLUNTER_APPEL", sourceExterneId: `flunter:${marque}` },
  });
  const bouton = (html: string, id: string) => html.includes(`data-corriger-echange="${id}"`);
  try {
    const page = await ouvrir(`/contacts/${contact.id}`, bm);
    verifier(
      "la fiche du contact offre « Modifier » sur l'échange saisi à la main",
      page.statut === 200 && bouton(page.html, manuel.id),
      `Statut ${page.statut}.`,
    );
    verifier(
      "l'échange remonté de Flunter n'a pas « Modifier », seulement « Compte rendu »",
      page.statut === 200 && page.html.includes(marque) && !bouton(page.html, remonte.id) && page.html.includes(`data-corriger-compte-rendu="${remonte.id}"`),
    );

    const enTetes = enTetesDe(cosmic, "mistral");
    const vu = await fetch(`${BASE}/contacts/${contact.id}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${bm.id}.${Date.now()}` },
      redirect: "manual",
    });
    const htmlVu = await vu.text();
    verifier(
      "en « voir comme » : aucun « Modifier » sur la fiche",
      vu.status === 200 && htmlVu.includes(marque) && !htmlVu.includes("data-corriger-echange="),
      `Statut ${vu.status}.`,
    );

    const corriger = (id: string, corps: Record<string, unknown> = { compteRendu: "Faute de frappe" }) =>
      fetch(`${BASE}/api/v1/activites/${id}`, {
        method: "PATCH",
        headers: { ...enTetesDe(bm, "mistral"), "content-type": "application/json" },
        body: JSON.stringify(corps),
        redirect: "manual",
      });
    const ok = await corriger(manuel.id);
    const relu = await db.activite.findUniqueOrThrow({ where: { id: manuel.id }, select: { compteRendu: true } });
    const journal = await db.journalModification.count({ where: { objet: "ACTIVITE", objetId: manuel.id, champ: "compteRendu", auteurId: bm.id } });
    verifier(
      "l'échange manuel se corrige, et la correction est au journal à son nom",
      ok.status === 200 && relu.compteRendu === "Faute de frappe" && journal === 1,
      `Statut ${ok.status}, compte rendu « ${relu.compteRendu} », lignes de journal : ${journal}.`,
    );
    const refus = await corriger(remonte.id, { sujet: "Autre objet" });
    const reluRemonte = await db.activite.findUniqueOrThrow({ where: { id: remonte.id }, select: { compteRendu: true, sujet: true } });
    verifier(
      "l'échange remonté refuse toute correction autre que son compte rendu (409) et ne change pas",
      refus.status === 409 && reluRemonte.sujet === `Appel Flunter (${marque})`,
      `Statut ${refus.status}, objet « ${reluRemonte.sujet} ».`,
    );
  } finally {
    await db.journalModification.deleteMany({ where: { objet: "ACTIVITE", objetId: { in: [manuel.id, remonte.id] } } });
    await db.activite.deleteMany({ where: { id: { in: [manuel.id, remonte.id] } } });
  }
}


async function lesVuesPartageesDesContacts(utilisateurs: Personne[]) {
  titre("80. Vues partagées des contacts : vues de tous, dans le périmètre de chacun, gérées par les Founders");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  const collegue = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== bm?.id);
  if (!cosmic || !bm || !collegue) return verifier("un COSMIC FOUNDER et deux Business Managers existent", false);

  const marque = `Ecrans80x${Date.now()}`;
  const nouveau = (nom: string, proprietaireId: string) =>
    db.contact.create({
      data: { prenom: "Vue", nom, proprietaireId, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
      select: { id: true },
    });
  const aLui = await nouveau(`${marque} A`, bm.id);
  const auCollegue = await nouveau(`${marque} B`, collegue.id);
  const vue = await db.filtreProspection.create({
    data: { nom: `Vue ${marque}`, parametres: `q=${marque}&societe=toutes`, partage: "SOCIETES", ecran: "CONTACTS", auteurId: cosmic.id },
    select: { id: true, parametres: true },
  });
  const adresse = `/comptes?onglet=contacts&${vue.parametres}`;
  try {
    const parBm = await ouvrir(adresse, bm);
    verifier("un Business Manager voit la vue partagée", parBm.statut === 200 && parBm.html.includes(`data-vue-contacts="${vue.id}"`), `Statut ${parBm.statut}.`);
    verifier(
      "ouverte par lui, elle montre son contact, et celui d'un collègue seulement GRISÉ",
      parBm.html.includes(`/contacts/${aLui.id}`) &&
        !estGrisee(ligneDuTableau(parBm.html, "data-ligne-contact", aLui.id)) &&
        estGrisee(ligneDuTableau(parBm.html, "data-ligne-contact", auCollegue.id)),
    );
    verifier("aucun bouton pour créer une vue sans la permission", !parBm.html.includes("data-creer-vue-contacts"));

    const parCosmic = await ouvrir(adresse, cosmic);
    verifier(
      "ouverte par un Founder, elle montre les deux contacts, et le bouton de création",
      parCosmic.statut === 200 &&
        parCosmic.html.includes(`/contacts/${aLui.id}`) &&
        parCosmic.html.includes(`/contacts/${auCollegue.id}`) &&
        parCosmic.html.includes("data-creer-vue-contacts"),
      `Statut ${parCosmic.statut}.`,
    );

    const enTetes = enTetesDe(cosmic, "mistral");
    const vu = await fetch(`${BASE}${adresse}`, {
      headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${bm.id}.${Date.now()}` },
      redirect: "manual",
    });
    const htmlVu = await vu.text();
    verifier(
      "en « voir comme » ce Business Manager : la vue, le contact du collègue GRISÉ, sans la gestion",
      vu.status === 200 &&
        htmlVu.includes(`data-vue-contacts="${vue.id}"`) &&
        estGrisee(ligneDuTableau(htmlVu, "data-ligne-contact", auCollegue.id)) &&
        !htmlVu.includes("data-creer-vue-contacts"),
      `Statut ${vu.status}.`,
    );

    await db.filtreProspection.update({ where: { id: vue.id }, data: { archiveLe: new Date() } });
    const apres = await ouvrir("/comptes?onglet=contacts", bm);
    verifier("archivée, la vue ne se propose plus", apres.statut === 200 && !apres.html.includes(`data-vue-contacts="${vue.id}"`));
  } finally {
    await db.filtreProspection.deleteMany({ where: { id: vue.id } });
    await db.contactSociete.deleteMany({ where: { contactId: { in: [aLui.id, auCollegue.id] } } });
    await db.contact.deleteMany({ where: { id: { in: [aLui.id, auCollegue.id] } } });
  }
}

/**
 * 81. La bulle d'actions déplaçable (14/12/2026). Le glissé lui-même se
 * vérifie au navigateur (règle 78) ; ici, ce que le serveur rend : la bulle à
 * sa place par défaut, sa poignée, son rôle et son libellé, et l'aide
 * accessible qui dit comment la déplacer et la remettre.
 */
async function laBulleDeplacable(utilisateurs: Personne[]) {
  titre("81. Bulle d'actions déplaçable : poignée, libellé et aide rendus, place par défaut");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!bm) return verifier("un Business Manager existe", false);
  const page = await ouvrir("/tableau-de-bord?onglet=activite", bm);
  const bouton = page.html.match(/<button[^>]*data-poignee-bulle[^>]*>/)?.[0] ?? "";
  verifier("la bulle est rendue à sa place par défaut", page.statut === 200 && page.html.includes('data-bulle-actions="par-defaut"'), `Statut ${page.statut}.`);
  verifier(
    "sa poignée garde son rôle et son libellé, et renvoie à l'aide",
    bouton.includes('type="button"') && bouton.includes('aria-label="Actions rapides et recherche"') && bouton.includes('aria-describedby="bulle-actions-aide"'),
  );
  verifier("l'aide dit comment la déplacer et la remettre", /id="bulle-actions-aide"[^>]*>[^<]*glissant[^<]*double-clic/.test(page.html));
}

/**
 * 82. STATUTS ET RÉSULTATS D'APPEL NETTOYÉS (14/12/2026, règle 14 : des
 * libellés, jamais des valeurs). Le Mode appel ne PROPOSE plus « Besoin
 * détecté » ; un ancien appel qui le porte s'affiche encore sur la fiche.
 * Depuis le 18/12/2026, « Rencontré » a sa valeur (RENCONTRE), INTERESSE se
 * relit « Intéressé », et EN_DISCUSSION, retiré, se relit « ancien statut ».
 */
async function lesStatutsNettoyes(utilisateurs: Personne[]) {
  titre("82. Statuts nettoyés : « Rencontré », « Intéressé », « Besoin détecté » relu mais plus proposé");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!bm) return verifier("un Business Manager existe", false);
  const marque = `Ecrans82x${Date.now()}`;
  const nouveau = (nom: string, statut: string, telephone: string) =>
    db.contact.create({
      data: { prenom: "Statut", nom: `${marque} ${nom}`, statut, telephone, proprietaireId: bm.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
      select: { id: true },
    });
  const rencontre = await nouveau("Rencontre", "RENCONTRE", "01 45 82 00 01");
  const aRelancer = await nouveau("Relance", "EN_DISCUSSION", "01 45 82 00 02");
  const ancien = await db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: `Appel ancien (${marque})`,
      dateActivite: new Date(Date.now() - 30 * 86_400_000),
      etapeBusiness: "COLD_CALL",
      issueAppel: "BESOIN",
      contactId: rencontre.id,
      auteurId: bm.id,
    },
    select: { id: true },
  });
  try {
    const depuis = encodeURIComponent(new Date().toISOString());
    const appel = await ouvrir(`/prospection/appel?q=${marque}&statut=TOUS&depuis=${depuis}`, bm, "mistral");
    const issues = [...appel.html.matchAll(/data-issue="([A-Z_]+)"/g)].map((m) => m[1]);
    verifier(
      "le Mode appel propose cinq résultats, sans « Besoin détecté »",
      appel.statut === 200 && issues.join(",") === "REPONDEUR,NRP,PAS_INTERESSE,RAPPELER,RDV_PRIS",
      `Statut ${appel.statut}, résultats lus : ${issues.join(", ") || "aucun"}.`,
    );

    const fiche = await ouvrir(`/contacts/${rencontre.id}`, bm, "mistral");
    verifier(
      "un ancien appel « Besoin détecté » s'affiche encore sur la fiche",
      fiche.statut === 200 && fiche.html.includes(marque) && fiche.texte.includes("Besoin détecté"),
      `Statut ${fiche.statut}.`,
    );
    verifier("RENCONTRE se lit « Rencontré »", /data-statut-contact="RENCONTRE"[\s\S]{0,400}Rencontré/.test(fiche.html));

    const autre = await ouvrir(`/contacts/${aRelancer.id}`, bm, "mistral");
    verifier(
      "EN_DISCUSSION, retiré, se relit « ancien statut », jamais « En discussion »",
      autre.statut === 200 && autre.texte.includes("ancien statut") && !autre.texte.includes("En discussion"),
      `Statut ${autre.statut}.`,
    );
  } finally {
    await db.activite.deleteMany({ where: { id: ancien.id } });
    await db.contactSociete.deleteMany({ where: { contactId: { in: [rencontre.id, aRelancer.id] } } });
    await db.contact.deleteMany({ where: { id: { in: [rencontre.id, aRelancer.id] } } });
  }
}

/**
 * 134. CHANGER L'AUTEUR D'UN ÉCHANGE (23/12/2026, `reassignerAuteurActivite`).
 * Sur la fiche contact, « Changer l'auteur » est sur la ligne d'un rendez-vous
 * pour un Founder, absent pour le Business Manager qui l'a consigné. L'action,
 * appelée comme le navigateur l'appelle, ne change rien pour ce Business
 * Manager ni en « voir comme » ; pour le Founder, l'auteur change, se
 * journalise à son nom, et le contact entre dans « Déjà rencontré » du nouvel
 * auteur. Éprouvé dans les deux sens.
 */
async function lAuteurDUnEchange(utilisateurs: Personne[]) {
  titre("134. Changer l'auteur d'un échange : bouton aux Founders, recrédité et journalisé");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bms = utilisateurs.filter((u) => u.habilitation === "MANAGER");
  const [bm, autre] = bms;
  if (!founder || !cosmic || !bm || !autre) {
    return verifier("un COSMIC FOUNDER, un Founder et deux Business Managers existent dans le jeu de démonstration", false);
  }

  const listesAvant = (await db.liste.findMany({ where: { role: ROLE_DEJA_RENCONTRE }, orderBy: ORDRE_FIXE, select: { id: true } })).map((l) => l.id);
  const contact = await db.contact.create({
    data: { prenom: "Recrédit", nom: `Ecrans134-${Date.now()}`, proprietaireId: bm.id, societes: { create: [{ societeCode: "mistral" }] } },
    select: { id: true },
  });
  const rdv = await db.activite.create({
    data: {
      type: "RDV",
      sens: "SORTANT",
      sujet: "Rendez-vous du panel (contrôle 134)",
      dateActivite: new Date(Date.now() - 2 * 86_400_000),
      rendezVousPrisLe: new Date(Date.now() - 5 * 86_400_000),
      etapeBusiness: "P_PLUS",
      etatRendezVous: "REALISE",
      contactId: contact.id,
      auteurId: bm.id,
    },
    select: { id: true },
  });
  const bouton = `data-changer-auteur="${rdv.id}"`;
  try {
    const pourFounder = await ouvrir(`/contacts/${contact.id}`, founder);
    verifier("un Founder voit « Changer l'auteur » sur la ligne du rendez-vous", pourFounder.statut === 200 && pourFounder.html.includes(bouton), `Statut ${pourFounder.statut}.`);
    const pourBm = await ouvrir(`/contacts/${contact.id}`, bm);
    verifier(
      "le Business Manager qui l'a consigné ne voit pas le bouton",
      pourBm.statut === 200 && !pourBm.html.includes("data-changer-auteur="),
      `Statut ${pourBm.statut}.`,
    );

    const id = idActionServeur("src/app/activites/actions.ts", "changerAuteurActivite");
    if (!id) return verifier("l'action « changerAuteurActivite » est au manifeste de Next", false);
    // Deux chaînes, sans FormData : React envoie le tableau des arguments tel quel.
    const appeler = (qui: Personne, cookieEnPlus = "") => {
      const enTetes = enTetesDe(qui, "mistral");
      return fetch(`${BASE}/contacts/${contact.id}`, {
        method: "POST",
        headers: { ...enTetes, cookie: `${enTetes.cookie}${cookieEnPlus}`, "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([rdv.id, autre.id]),
        redirect: "manual",
      });
    };
    const auteurDuRdv = async () => (await db.activite.findUniqueOrThrow({ where: { id: rdv.id }, select: { auteurId: true } })).auteurId;

    await appeler(bm);
    verifier("pour le Business Manager, l'action ne change rien", (await auteurDuRdv()) === bm.id);
    // Le COSMIC FOUNDER (qui seul a « voir comme ») regarde AVEC LES YEUX D'UN
    // FOUNDER, qui porte la permission : seul le verrou du mode peut arrêter.
    // D'abord, le mode est bien pris (sinon le contrôle ne prouverait rien) et
    // la fiche n'offre pas le bouton.
    const enTetesVu = enTetesDe(cosmic, "mistral");
    const vu = await fetch(`${BASE}/contacts/${contact.id}`, {
      headers: { ...enTetesVu, cookie: `${enTetesVu.cookie}; vectio-voir-comme=${founder.id}.${Date.now()}` },
      redirect: "manual",
    }).then((r) => r.text());
    verifier(
      "en « voir comme » un Founder, la fiche est bien vue par ses yeux et n'offre pas « Changer l'auteur »",
      vu.includes("Vous voyez le CRM avec les yeux") && !vu.includes("data-changer-auteur="),
    );
    await appeler(cosmic, `; vectio-voir-comme=${founder.id}.${Date.now()}`);
    verifier("en « voir comme » un Founder, l'action ne change rien", (await auteurDuRdv()) === bm.id);

    const reponse = await appeler(founder);
    const journal = await db.journalModification.count({
      where: { objet: "ACTIVITE", objetId: rdv.id, champ: "auteurId", nouvelleValeur: autre.id, auteurId: founder.id },
    });
    const dansSaListe = await db.contactDansListe.count({
      where: { contactId: contact.id, liste: { role: ROLE_DEJA_RENCONTRE, creeParId: autre.id } },
    });
    verifier(
      "pour le Founder, l'auteur change, se journalise à son nom, et le contact entre dans « Déjà rencontré » du nouvel auteur",
      reponse.status === 200 && (await auteurDuRdv()) === autre.id && journal === 1 && dansSaListe === 1,
      `Statut ${reponse.status}, auteur ${await auteurDuRdv()}, journal ${journal}, liste ${dansSaListe}.`,
    );
  } finally {
    await db.contactDansListe.deleteMany({ where: { contactId: contact.id } });
    await db.liste.deleteMany({ where: { role: ROLE_DEJA_RENCONTRE, id: { notIn: listesAvant }, membres: { none: {} } } });
    await db.journalModification.deleteMany({ where: { OR: [{ objet: "ACTIVITE", objetId: rdv.id }, { objet: "CONTACT", objetId: contact.id }] } });
    await db.activite.deleteMany({ where: { id: rdv.id } });
    await db.contactSociete.deleteMany({ where: { contactId: contact.id } });
    await db.contact.deleteMany({ where: { id: contact.id } });
  }
}

/**
 * 135. OBJECTIFS : UN FOUNDER FIXE LES SIENS, ET L'ÉCHELLE SE DIT (correctif
 * du 23/12/2026). Une pyramide de passage — un COSMIC FOUNDER sans
 * responsable, un Founder livré sous lui, un Business Manager sous le Founder
 * — pour ne rien toucher des objectifs de la démo. Tout se passe l'an
 * prochain : chaque mois y est ouvert, quel que soit le jour du contrôle.
 *
 *  (a) chacun des deux Founders tape SA part perso puis SON périmètre, en
 *      Mois, Trimestre et Année, par l'action même de l'écran ; la page
 *      rechargée relit exactement ce qui a été tapé ;
 *  (b) 2 R+ par mois au BM et à la société : 2, 6 et 24 au tableau comme au
 *      bandeau ;
 *  (c) l'échelle affichée (« Objectifs annuels », « la somme des 12 mois »)
 *      est sur le tableau et sur chaque bandeau.
 */
async function lesObjectifsDUnFounder() {
  titre("135. Objectifs : un Founder fixe les siens dans chaque période, la période somme ses mois, et l'échelle se lit");
  const annee = new Date().getFullYear() + 1;
  const janvier = `${annee}-01-01`;
  const marque = `ecrans135-${Date.now().toString(36)}`;
  const habilitations = await db.habilitation.findMany({
    where: { code: { in: ["COSMIC_FOUNDER", "FOUNDER", "MANAGER"] } },
    orderBy: ORDRE_FIXE,
    select: { id: true, code: true },
  });
  const habilitationDe = (code: string) => habilitations.find((h) => h.code === code)!.id;
  const societesAvant = (
    await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee }, orderBy: ORDRE_FIXE, select: { id: true } })
  ).map((o) => o.id);
  if (societesAvant.length > 0) {
    return verifier(`la société Mistral n'a encore aucun objectif en ${annee} (sinon le contrôle les modifierait)`, false);
  }
  const creer = async (code: string, prenom: string, responsableId: string | null): Promise<Personne> => {
    const fiche = await db.utilisateur.create({
      data: {
        email: `${marque}-${prenom.toLowerCase()}@vectio.test`,
        prenom,
        nom: "Controle135",
        habilitationId: habilitationDe(code),
        responsableId,
        societes: { create: [{ societeCode: "mistral" }] },
      },
      select: { id: true, prenom: true, nom: true, email: true },
    });
    return { ...fiche, habilitation: code };
  };
  const cosmic = await creer("COSMIC_FOUNDER", "Cosmic", null);
  const founder = await creer("FOUNDER", "Founder", cosmic.id);
  const bm = await creer("MANAGER", "Bm", founder.id);
  const ids = [cosmic.id, founder.id, bm.id];

  const idPerso = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerPartPerso");
  const idPerimetre = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectif");
  const idSociete = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectifSociete");
  try {
    if (!idPerso || !idPerimetre || !idSociete) {
      return verifier("les actions des objectifs sont au manifeste de Next", false);
    }
    const agir = (qui: Personne, id: string, entree: unknown) => {
      const enTetes = enTetesDe(qui, "mistral");
      return fetch(`${BASE}/pilotage/objectifs`, {
        method: "POST",
        headers: { ...enTetes, "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([entree]),
        redirect: "manual",
      }).then((r) => r.text());
    };
    const page = (qui: Personne, periodicite: string) => ouvrir(`/pilotage/objectifs?periodicite=${periodicite}&debut=${janvier}`, qui);
    const valeur = (html: string, cle: string) => {
      const trouve = html.match(new RegExp(`data-objectif="${cle.replace("|", "\\|")}" data-valeur="(\\d+)"`));
      return trouve ? Number(trouve[1]) : null;
    };

    // (a) Chacun des deux Founders, dans chaque période : sa part perso se
    // relit, et son périmètre — une SOMME depuis le 23/12/2026, son équipe
    // n'ayant encore rien — la vaut ; le taper ne change rien.
    for (const moi of [cosmic, founder]) {
      for (const [periodicite, perso, perimetre] of [
        ["MOIS", 4, 8],
        ["TRIMESTRE", 10, 20],
        ["ANNEE", 30, 60],
      ] as const) {
        const commun = { periodicite, debutPeriode: janvier, indicateur: "R_PLUS" };
        await agir(moi, idPerso, { ...commun, cible: String(perso), utilisateurId: moi.id });
        const apresPerso = await page(moi, periodicite);
        await agir(moi, idPerimetre, { ...commun, cible: String(perimetre), utilisateurId: moi.id, prospectsSeulement: false });
        const apresPerimetre = await page(moi, periodicite);
        const qui = moi === cosmic ? "COSMIC FOUNDER sans responsable" : "Founder livré avec un responsable";
        verifier(
          `${qui}, ${periodicite} : sa part perso (${perso}) se relit après rechargement, et son total (la somme) la vaut — taper ${perimetre} n'y change rien`,
          valeur(apresPerso.html, "perso|R_PLUS") === perso &&
            valeur(apresPerimetre.html, "perso|R_PLUS") === perso &&
            valeur(apresPerimetre.html, "perimetre|R_PLUS") === perso,
          `Part perso ${valeur(apresPerso.html, "perso|R_PLUS")} puis ${valeur(apresPerimetre.html, "perso|R_PLUS")}, total ${valeur(apresPerimetre.html, "perimetre|R_PLUS")}.`,
        );
      }
    }

    // (b) 2 R+ par mois toute l'année, au BM et à la société.
    await agir(founder, idPerimetre, {
      utilisateurId: bm.id,
      periodicite: "MOIS",
      debutPeriode: janvier,
      indicateur: "R_PLUS",
      cible: "2",
      prospectsSeulement: false,
      jusquALaFinDeLAnnee: true,
    });
    await agir(cosmic, idSociete, { societe: "mistral", periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "2", jusquALaFinDeLAnnee: true });
    const auBandeau = (html: string) => {
      const debut = html.indexOf('data-bandeau-societe="mistral"');
      if (debut < 0) return null;
      const depuis = html.indexOf('data-objectif-societe="R_PLUS"', debut);
      if (depuis < 0) return null;
      const texte = html.slice(depuis, depuis + 1500).replace(/<[^>]+>/g, " ");
      // Les milliers s'écrivent avec une espace fine insécable (fr-FR), jamais une espace ordinaire.
      const nombre = texte.match(/\d[\d\u202f\u00a0]*/);
      return nombre ? Number(nombre[0].replace(/[\u202f\u00a0]/g, "")) : null;
    };
    for (const [periodicite, attendu] of [
      ["MOIS", 2],
      ["TRIMESTRE", 6],
      ["ANNEE", 24],
    ] as const) {
      const vue = await page(founder, periodicite);
      verifier(
        `${periodicite} : 2 R+ par mois valent ${attendu} au tableau (ligne du BM) comme au bandeau de la société`,
        valeur(vue.html, `${bm.id}|R_PLUS`) === attendu && auBandeau(vue.html) === attendu,
        `Tableau ${valeur(vue.html, `${bm.id}|R_PLUS`)}, bandeau ${auBandeau(vue.html)}.`,
      );
      // (c) L'échelle affichée.
      const titreAttendu = { MOIS: "Objectifs mensuels", TRIMESTRE: "Objectifs trimestriels", ANNEE: "Objectifs annuels" }[periodicite];
      const marques = vue.html.split(`data-periodicite-affichee="${periodicite}"`).length - 1;
      verifier(
        `${periodicite} : « ${titreAttendu} » se lit sur le tableau et sur chaque bandeau${periodicite === "MOIS" ? "" : ", avec « la somme des … mois »"}`,
        marques >= 2 && vue.texte.includes(titreAttendu) && (periodicite === "MOIS" || vue.texte.includes(`la somme des ${periodicite === "ANNEE" ? 12 : 3} mois`)),
        `${marques} marque(s).`,
      );
    }
  } finally {
    const annuels = (await db.objectifAnnuel.findMany({ where: { utilisateurId: { in: ids } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const mensuels = (await db.objectifMensuel.findMany({ where: { objectifId: { in: annuels } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const hebdos = (await db.objectifHebdomadaire.findMany({ where: { objectifId: { in: annuels } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const societes = (
      await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee, id: { notIn: societesAvant } }, orderBy: ORDRE_FIXE, select: { id: true } })
    ).map((o) => o.id);
    await db.journalModification.deleteMany({
      where: { OR: [{ auteurId: { in: ids } }, { objetId: { in: [...ids, ...annuels, ...mensuels, ...hebdos, ...societes] } }] },
    });
    await db.objectifSociete.deleteMany({ where: { id: { in: societes } } });
    await db.objectifHebdomadaire.deleteMany({ where: { id: { in: hebdos } } });
    await db.objectifMensuel.deleteMany({ where: { id: { in: mensuels } } });
    await db.rythmeObjectif.deleteMany({ where: { objectifId: { in: annuels } } });
    await db.objectifAnnuel.deleteMany({ where: { id: { in: annuels } } });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.updateMany({ where: { id: { in: ids } }, data: { responsableId: null } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
  }
}

/**
 * 136. LA GRILLE COLORÉE ET LE TOTAL EN SOMME (23/12/2026). Un COSMIC FOUNDER
 * temporaire, avec un BM sous lui, pose SES objectifs du mois : la grille
 * colore la semaine en cours et les semaines à venir (« RDV planifiés » sur
 * l'objectif de P+), en dégradé du rouge au vert ; le point hebdo lit la même
 * part. Sur l'écran Objectifs, « Total du périmètre » est la somme exacte des
 * lignes, en lecture seule, et suit une ligne qui change ; la cible de la
 * société, absente, ne dit rien, posée, dit l'écart. Tout est retiré à la fin.
 */
async function laGrilleEtLeTotalDesObjectifs() {
  titre("136. Objectifs : la grille se colore en dégradé, « RDV planifiés » suit P+, le total du périmètre est la somme");
  const maintenant = new Date();
  const courante = clePeriode(maintenant, "SEMAINE");
  const lundi = (decalage: number) => {
    const d = new Date(`${courante}T12:00:00`);
    d.setDate(d.getDate() + 7 * decalage);
    return clePeriode(d, "SEMAINE");
  };
  const precedente = lundi(-1);
  const suivante = lundi(1);
  const marque = `ecrans136-${Date.now().toString(36)}`;
  const habilitations = await db.habilitation.findMany({
    where: { code: { in: ["COSMIC_FOUNDER", "MANAGER"] } },
    orderBy: ORDRE_FIXE,
    select: { id: true, code: true },
  });
  const habilitationDe = (code: string) => habilitations.find((h) => h.code === code)!.id;
  const annee = new Date().getFullYear() + 1;
  const janvier = `${annee}-01-01`;
  const societesAvant = (
    await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee }, orderBy: ORDRE_FIXE, select: { id: true } })
  ).map((o) => o.id);
  if (societesAvant.length > 0) {
    return verifier(`la société Mistral n'a encore aucun objectif en ${annee} (sinon le contrôle les modifierait)`, false);
  }
  const creer = async (code: string, prenom: string, responsableId: string | null): Promise<Personne> => {
    const fiche = await db.utilisateur.create({
      data: {
        email: `${marque}-${prenom.toLowerCase()}@vectio.test`,
        prenom,
        nom: "Controle136",
        habilitationId: habilitationDe(code),
        responsableId,
        societes: { create: [{ societeCode: "mistral" }] },
      },
      select: { id: true, prenom: true, nom: true, email: true },
    });
    return { ...fiche, habilitation: code };
  };
  const cosmic = await creer("COSMIC_FOUNDER", "Cosmic", null);
  const bm = await creer("MANAGER", "Bm", cosmic.id);
  const ids = [cosmic.id, bm.id];
  const activites: string[] = [];

  const idPerso = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerPartPerso");
  const idPerimetre = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectif");
  const idSociete = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectifSociete");
  try {
    if (!idPerso || !idPerimetre || !idSociete) {
      return verifier("les actions des objectifs sont au manifeste de Next", false);
    }
    const agir = (qui: Personne, id: string, entree: unknown) =>
      fetch(`${BASE}/pilotage/objectifs`, {
        method: "POST",
        headers: { ...enTetesDe(qui, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([entree]),
        redirect: "manual",
      }).then((r) => r.text());

    // L'objectif de chaque mois touché, posé pour que CHAQUE semaine vaille
    // exactement 5 : 5 × le nombre de semaines du mois (une semaine appartient
    // au mois de son jeudi).
    const moisTouches = [...new Set([precedente, courante, suivante].map((s) => JSON.stringify(moisDeLaSemaine(s))))].map(
      (m) => JSON.parse(m) as { annee: number; mois: number },
    );
    for (const m of moisTouches) {
      const debut = `${m.annee}-${String(m.mois).padStart(2, "0")}-01`;
      const cible = String(5 * semainesDuMois(m).length);
      for (const indicateur of ["P_PLUS", "COLD_CALL"]) {
        await agir(cosmic, idPerso, { utilisateurId: cosmic.id, periodicite: "MOIS", debutPeriode: debut, indicateur, cible });
      }
    }

    const grille = async () => {
      const { html } = await ouvrir("/tableau-de-bord?onglet=activite&periodicite=SEMAINE", cosmic);
      const cases = [...html.matchAll(/<button[^>]*data-etat-case="[^"]*"[^>]*>/g)].map((m) => {
        const attribut = (nom: string) => m[0].match(new RegExp(`${nom}="([^"]*)"`))?.[1] ?? null;
        return {
          etat: attribut("data-etat-case"),
          indicateur: attribut("data-indicateur-case"),
          semaine: attribut("data-semaine-case"),
          personne: attribut("data-personne-case"),
          objectif: attribut("data-objectif-case"),
        };
      });
      return (indicateur: string, semaine: string) => cases.find((c) => c.personne === cosmic.id && c.indicateur === indicateur && c.semaine === semaine) ?? null;
    };

    // (1) L'objectif posé colore la semaine en cours et la suivante.
    let lire = await grille();
    const pCourante = lire("P_PLUS", courante);
    verifier(
      "semaine en cours : la case P+ du Founder porte son objectif (5) et se colore, jamais grise",
      pCourante?.objectif === "5" && pCourante.etat !== "NEUTRE",
      JSON.stringify(pCourante),
    );
    const rdvCourante = lire("RDV_PLANIFIE", courante);
    const rdvSuivante = lire("RDV_PLANIFIE", suivante);
    verifier(
      "« RDV planifiés » prend l'objectif de P+, semaine en cours ET semaine à venir, et s'y colore",
      rdvCourante?.objectif === "5" && rdvCourante.etat !== "NEUTRE" && rdvSuivante?.objectif === "5" && rdvSuivante.etat !== "NEUTRE",
      `${JSON.stringify(rdvCourante)} · ${JSON.stringify(rdvSuivante)}`,
    );
    const dPlus = lire("D_PLUS", courante);
    verifier("D+, hors de l'entonnoir et sans objectif posé, reste neutre", dPlus?.etat === "NEUTRE" && dPlus.objectif === null, JSON.stringify(dPlus));

    // (2) Le dégradé, sur la semaine passée (jugée en entier) : 0, 2, 3, 5 cold calls sur 5.
    const BANDES = ["TRES_EN_RETARD", "EN_RETARD", "A_MI_CHEMIN", "PRESQUE", "ATTEINT"];
    const lundiPrecedent = new Date(`${precedente}T10:00:00`);
    const etats: (string | null)[] = [];
    let faits = 0;
    for (const total of [0, 2, 3, 5]) {
      while (faits < total) {
        const cree = await db.activite.create({
          data: { type: "APPEL", sujet: "Cold call", dateActivite: new Date(lundiPrecedent.getTime() + faits * 60_000), etapeBusiness: "COLD_CALL", auteurId: cosmic.id },
          select: { id: true },
        });
        activites.push(cree.id);
        faits += 1;
      }
      lire = await grille();
      etats.push(lire("COLD_CALL", precedente)?.etat ?? null);
    }
    const rangs = etats.map((etat) => BANDES.indexOf(etat ?? ""));
    verifier(
      "objectif 5 : 0 rouge, 2 orange, 3 ambre, 5 vert — un dégradé monotone, sans saut",
      JSON.stringify(etats) === JSON.stringify(["TRES_EN_RETARD", "EN_RETARD", "A_MI_CHEMIN", "ATTEINT"]) &&
        rangs.every((rang, i) => rang >= 0 && (i === 0 || rang >= rangs[i - 1])),
      etats.join(" → "),
    );

    // (3) Le point hebdo lit la même part.
    const point = await ouvrir(`/pilotage/point-hebdo?personne=${cosmic.id}&semaine=${courante}`, cosmic);
    const objectifPoint = (indicateur: string) =>
      point.html.match(new RegExp(`data-chiffre-point="${indicateur}" data-objectif-point="([^"]*)"`))?.[1] ?? null;
    verifier(
      "le point hebdo de la semaine juge P+ et « RDV planifiés » sur la même part (5) que la grille",
      objectifPoint("P_PLUS") === "5" && objectifPoint("RDV_PLANIFIE") === "5",
      `P+ ${objectifPoint("P_PLUS")}, RDV planifiés ${objectifPoint("RDV_PLANIFIE")}.`,
    );

    // (4) « Total du périmètre » : la somme, en lecture seule, qui suit ses lignes.
    const page = () => ouvrir(`/pilotage/objectifs?periodicite=MOIS&debut=${janvier}`, cosmic);
    const valeur = (html: string, cle: string) => {
      const trouve = html.match(new RegExp(`data-objectif="${cle.replace("|", "\\|")}" data-valeur="(\\d+)"`));
      return trouve ? Number(trouve[1]) : null;
    };
    const somme = (html: string) => Number(html.match(/data-total="R_PLUS" data-somme="(\d+)"/)?.[1] ?? "NaN");
    await agir(cosmic, idPerso, { utilisateurId: cosmic.id, periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "2" });
    await agir(cosmic, idPerimetre, { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "3", prospectsSeulement: false });
    let vue = await page();
    verifier(
      "Total du périmètre = part perso (2) + BM (3) = 5, exactement la somme des lignes, en lecture seule",
      valeur(vue.html, "perimetre|R_PLUS") === 5 &&
        somme(vue.html) === 5 &&
        valeur(vue.html, "perso|R_PLUS")! + valeur(vue.html, `${bm.id}|R_PLUS`)! === 5 &&
        vue.html.includes('data-lecture-seule="oui"'),
      `total ${valeur(vue.html, "perimetre|R_PLUS")}, somme ${somme(vue.html)}.`,
    );
    const refus = await agir(cosmic, idPerimetre, { utilisateurId: cosmic.id, periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "20", prospectsSeulement: false });
    await agir(cosmic, idPerimetre, { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "4", prospectsSeulement: false });
    vue = await page();
    verifier(
      "taper le total est refusé (« somme »), et une ligne qui change le fait suivre : 2 + 4 = 6",
      refus.includes("somme") && valeur(vue.html, "perimetre|R_PLUS") === 6 && somme(vue.html) === 6,
      `total ${valeur(vue.html, "perimetre|R_PLUS")}.`,
    );
    const badge = (html: string) => {
      const debut = html.indexOf('data-bandeau-societe="mistral"');
      return debut < 0 ? null : (html.slice(debut, debut + 4000).match(/data-repartition-societe="([A-Z_]+)"/)?.[1] ?? null);
    };
    verifier("sans cible de société : pas de badge d'écart, le total est la somme pure", badge(vue.html) === null, String(badge(vue.html)));
    await agir(cosmic, idSociete, { societe: "mistral", periodicite: "MOIS", debutPeriode: janvier, indicateur: "R_PLUS", cible: "10" });
    vue = await page();
    verifier(
      "avec une cible de société (10) : le bandeau dit l'écart, et le total reste la somme (6)",
      badge(vue.html) === "NON_REPARTI" && valeur(vue.html, "perimetre|R_PLUS") === 6,
      `badge ${badge(vue.html)}, total ${valeur(vue.html, "perimetre|R_PLUS")}.`,
    );
  } finally {
    await db.activite.deleteMany({ where: { id: { in: activites } } });
    const annuels = (await db.objectifAnnuel.findMany({ where: { utilisateurId: { in: ids } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const mensuels = (await db.objectifMensuel.findMany({ where: { objectifId: { in: annuels } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const hebdos = (await db.objectifHebdomadaire.findMany({ where: { objectifId: { in: annuels } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const societes = (
      await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee, id: { notIn: societesAvant } }, orderBy: ORDRE_FIXE, select: { id: true } })
    ).map((o) => o.id);
    await db.journalModification.deleteMany({
      where: { OR: [{ auteurId: { in: ids } }, { objetId: { in: [...ids, ...annuels, ...mensuels, ...hebdos, ...societes, ...activites] } }] },
    });
    await db.objectifSociete.deleteMany({ where: { id: { in: societes } } });
    await db.objectifHebdomadaire.deleteMany({ where: { id: { in: hebdos } } });
    await db.objectifMensuel.deleteMany({ where: { id: { in: mensuels } } });
    await db.rythmeObjectif.deleteMany({ where: { objectifId: { in: annuels } } });
    await db.objectifAnnuel.deleteMany({ where: { id: { in: annuels } } });
    // Un point échu part de lui-même à la lecture (règle 63) : on retire ceux du contrôle.
    const points = (await db.pointHebdo.findMany({ where: { utilisateurId: { in: ids } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((p) => p.id);
    await db.journalModification.deleteMany({ where: { objetId: { in: points } } });
    await db.pointHebdoChiffre.deleteMany({ where: { pointId: { in: points } } });
    await db.pointHebdoFait.deleteMany({ where: { pointId: { in: points } } });
    await db.pointHebdo.deleteMany({ where: { id: { in: points } } });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.updateMany({ where: { id: { in: ids } }, data: { responsableId: null } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
  }
}

/**
 * 137. LES TAUX À DOUBLE SENS ET LES RÉGLAGES GÉNÉRAUX (23/12/2026).
 *
 * (a) « Réglages généraux » ne montre plus que ses cinq blocs — point hebdo,
 *     pas de double appel, appels à Claude, calendrier, score des comptes —
 *     et la case des annonces ; rien des seuils de charge, des probabilités
 *     d'aboutir ni des conversions d'objectifs.
 * (b) Ma journée n'a plus de bloc de charge.
 * (c) Personne d'actif ne perd son objectif : une personne sans équipe dont
 *     l'objectif du mois vient de l'ancien rythme le lit toujours.
 * (d) Sur le bandeau d'une société (janvier prochain, vide), taper une valeur
 *     met à jour le % entrant ; taper un % met à jour la valeur aval ; le R+
 *     tapé ne bouge pas ; relire ne fait pas dériver. Les taux de Mistral et
 *     les objectifs posés sont remis en l'état à la fin.
 */
async function lesTauxADoubleSensEtLesReglagesGeneraux(utilisateurs: Personne[]) {
  titre("137. Taux de l'entonnoir dans les deux sens, et « Réglages généraux » réduits à l'essentiel");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);

  // (a) Les blocs de la page.
  const reglages = await ouvrir("/administration/pilotage", cosmic);
  const blocs = [...reglages.html.matchAll(/data-bloc-reglage="([a-z-]+)"/g)].map((m) => m[1]).sort();
  verifier(
    "« Réglages généraux » : exactement point hebdo, double appel, Claude, calendrier, score des comptes (et la case des annonces)",
    reglages.statut === 200 &&
      JSON.stringify(blocs) === JSON.stringify(["annonces", "calendrier", "claude", "double-appel", "point-hebdo", "score-comptes"]) &&
      reglages.texte.includes("Réglages généraux"),
    `Blocs lus : ${blocs.join(", ")}.`,
  );
  const restes = [
    "Seuils personnels",
    "Pause prospection",
    "Appels de prospection par jour",
    "RDV minimum planifiés",
    "Probabilité qu",
    "Objectifs en mois entiers",
    "Objectifs du lot 10a",
    "Charge et point hebdo",
  ].filter((mot) => reglages.texte.includes(mot));
  verifier("plus aucun seuil de charge, probabilité d'aboutir ni conversion d'objectifs sur la page", restes.length === 0, restes.join(" · "));
  for (const ancienne of ["/administration/pilotage/arrondi-objectifs", "/administration/pilotage/conversion-objectifs"]) {
    const reponse = await fetch(`${BASE}${ancienne}`, { headers: enTetesDe(cosmic, "mistral"), redirect: "manual" });
    verifier(
      `${ancienne} ramène aux Réglages généraux`,
      [307, 308].includes(reponse.status) && (reponse.headers.get("location") ?? "").endsWith("/administration/pilotage"),
      `Statut ${reponse.status}, vers ${reponse.headers.get("location")}.`,
    );
  }

  // (b) Ma journée sans jauge de charge.
  const journee = await ouvrir("/tableau-de-bord?onglet=journee", cosmic);
  const charge = ["data-charge", "Focus besoins", "Agenda à remplir", "FOCUS_BESOINS", "AGENDA_A_REMPLIR"].filter((mot) => journee.html.includes(mot));
  verifier("Ma journée n'a plus de bloc de charge (focus besoins, agenda à remplir)", journee.statut === 200 && charge.length === 0, charge.join(" · "));

  // (c) L'ancien rythme, relu en silence par qui n'a pas d'équipe.
  const maintenant = new Date();
  const annee = maintenant.getFullYear();
  const mois = maintenant.getMonth() + 1;
  const actifs = await db.utilisateur.findMany({ where: { actif: true }, orderBy: ORDRE_FIXE, select: { id: true, responsableId: true } });
  const avecEquipe = new Set(actifs.map((u) => u.responsableId).filter((id): id is string => id !== null));
  const surRythme = await db.objectifAnnuel.findMany({
    where: {
      annee,
      indicateur: { in: ["R_PLUS", "RT", "CV_ENVOYE", "BESOIN", "RDV", "P_PLUS", "COLD_CALL"] },
      utilisateurId: { in: actifs.filter((u) => !avecEquipe.has(u.id)).map((u) => u.id) },
      rythmes: { some: {} },
      mensuels: { none: { mois } },
    },
    orderBy: ORDRE_FIXE,
    select: { utilisateurId: true, indicateur: true },
  });
  const perdus: string[] = [];
  for (const objectif of surRythme.slice(0, 6)) {
    const vue = await ouvrir(`/pilotage/objectifs?periodicite=MOIS&personne=${objectif.utilisateurId}`, cosmic);
    const lu = vue.html.match(new RegExp(`data-objectif="perimetre\\|${objectif.indicateur}" data-valeur="(\\d+)"`))?.[1];
    if (!lu) perdus.push(`${objectif.utilisateurId} · ${objectif.indicateur}`);
  }
  verifier(
    `personne d'actif sans équipe ne perd l'objectif que lui donne l'ancien rythme (${Math.min(6, surRythme.length)} contrôlé(s))`,
    surRythme.length > 0 && perdus.length === 0,
    perdus.length ? `Sans objectif : ${perdus.join(", ")}.` : "Aucune personne sur l'ancien rythme en démo : rien à prouver.",
  );

  // (d) Le double sens, sur le bandeau de Mistral, janvier prochain.
  const idSociete = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectifSociete");
  const idTaux = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerTauxEntonnoir");
  if (!idSociete || !idTaux) return verifier("les actions du bandeau sont au manifeste de Next", false);
  const anneeProchaine = annee + 1;
  const janvier = `${anneeProchaine}-01-01`;
  const deja = await db.objectifSociete.count({ where: { societeCode: "mistral", annee: anneeProchaine } });
  if (deja > 0) return verifier(`Mistral n'a encore aucun objectif en ${anneeProchaine} (sinon le contrôle les modifierait)`, false);
  const tauxAvant = await db.tauxEntonnoir.findMany({ where: { societeCode: "mistral" }, orderBy: ORDRE_FIXE });
  const debutControle = new Date();
  const agir = (id: string, entree: unknown) =>
    fetch(`${BASE}/pilotage/objectifs`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([entree]),
      redirect: "manual",
    }).then((r) => r.text());
  const bandeau = async () => {
    const { html } = await ouvrir(`/pilotage/objectifs?periodicite=MOIS&debut=${janvier}&societe=mistral`, cosmic);
    const debut = html.indexOf('data-bandeau-societe="mistral"');
    const zone = debut < 0 ? "" : html.slice(debut);
    const valeur = (colonne: string) => {
      const m = zone.match(new RegExp(`data-objectif-societe="${colonne}"[^>]*?data-valeur-societe="(\\d+)"[^>]*?data-proposee-societe="(oui|non)"`));
      return m ? { valeur: Number(m[1]), proposee: m[2] === "oui" } : null;
    };
    const taux = (transition: string) => Number(zone.match(new RegExp(`data-fleche="${transition}" data-pour-mille="(\\d+)"`))?.[1] ?? "NaN");
    return { valeur, taux };
  };
  const objectif = (indicateur: string, cible: string) =>
    agir(idSociete, { societe: "mistral", periodicite: "MOIS", debutPeriode: janvier, indicateur, cible });
  try {
    await objectif("R_PLUS", "3");
    await objectif("RT", "13");
    let vue = await bandeau();
    verifier(
      "taper une VALEUR (RT = 13, sous 3 R+) met à jour le % entrant : 23,1 %, et le R+ tapé ne bouge pas",
      vue.taux("RT_R_PLUS") === 231 && JSON.stringify(vue.valeur("RT")) === JSON.stringify({ valeur: 13, proposee: false }) &&
        JSON.stringify(vue.valeur("R_PLUS")) === JSON.stringify({ valeur: 3, proposee: false }),
      `taux ${vue.taux("RT_R_PLUS")}, RT ${JSON.stringify(vue.valeur("RT"))}, R+ ${JSON.stringify(vue.valeur("R_PLUS"))}.`,
    );
    await objectif("RT", "13");
    vue = await bandeau();
    verifier("relire puis retaper 13 : ni la valeur ni le taux ne dérivent", vue.taux("RT_R_PLUS") === 231 && vue.valeur("RT")?.valeur === 13, `taux ${vue.taux("RT_R_PLUS")}, RT ${vue.valeur("RT")?.valeur}.`);
    await agir(idTaux, { societe: "mistral", transition: "RT_R_PLUS", pourcentage: "50", periodicite: "MOIS", debutPeriode: janvier });
    vue = await bandeau();
    verifier(
      "taper un % (50 %) met à jour la valeur aval : RT = 3 ÷ 50 % = 6, proposée ; le R+ tapé reste 3",
      JSON.stringify(vue.valeur("RT")) === JSON.stringify({ valeur: 6, proposee: true }) &&
        JSON.stringify(vue.valeur("R_PLUS")) === JSON.stringify({ valeur: 3, proposee: false }),
      `RT ${JSON.stringify(vue.valeur("RT"))}, R+ ${JSON.stringify(vue.valeur("R_PLUS"))}.`,
    );
  } finally {
    const ecrits = (await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee: anneeProchaine }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const tauxApres = await db.tauxEntonnoir.findMany({ where: { societeCode: "mistral" }, orderBy: ORDRE_FIXE });
    await db.journalModification.deleteMany({
      where: { objetId: { in: [...ecrits, ...tauxApres.map((t) => t.id)] }, creeLe: { gte: debutControle } },
    });
    await db.objectifSociete.deleteMany({ where: { id: { in: ecrits } } });
    for (const t of tauxApres) {
      const avant = tauxAvant.find((a) => a.id === t.id);
      if (!avant) await db.tauxEntonnoir.delete({ where: { id: t.id } });
      else await db.tauxEntonnoir.update({ where: { id: t.id }, data: { pourMille: avant.pourMille, fixeParId: avant.fixeParId } });
    }
  }
}

/**
 * 139. LES FLÈCHES DE L'ENTONNOIR POINTENT VERS R+ (23/12/2026).
 *
 * Un changement PUREMENT visuel : la pointe de chaque flèche du bandeau
 * d'une société va vers R+ (←). Pour s'assurer qu'en touchant au glyphe on
 * n'a rien touché d'autre, le contrôle fixe un jeu de taux connu sur Mistral
 * (février de l'an prochain, R+ = 3 tapé) et relit, étape par étape, le
 * nombre déduit et le % affiché sur la flèche — calculés ICI à la main, pas
 * en rappelant le code. Une modification de `deduireEntonnoir`,
 * `amontNecessaire`, de la paire d'étapes que porte une flèche
 * (`TRANSITION_ENTRE`) ou de l'ordre des colonnes fait virer au rouge. Taux et
 * objectifs d'avant sont rendus à la fin.
 */
async function lesFlechesDeLEntonnoirPointentVersRPlus(utilisateurs: Personne[]) {
  titre("139. Les flèches de l'entonnoir des objectifs pointent vers R+ ; nombres et % inchangés");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);
  const idSociete = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerObjectifSociete");
  const idTaux = idActionServeur("src/app/pilotage/objectifs/actions.ts", "fixerTauxEntonnoir");
  if (!idSociete || !idTaux) return verifier("les actions du bandeau sont au manifeste de Next", false);
  const anneeProchaine = new Date().getFullYear() + 1;
  const fevrier = `${anneeProchaine}-02-01`;
  const deja = await db.objectifSociete.count({ where: { societeCode: "mistral", annee: anneeProchaine } });
  if (deja > 0) return verifier(`Mistral n'a encore aucun objectif en ${anneeProchaine} (sinon le contrôle les modifierait)`, false);
  const tauxAvant = await db.tauxEntonnoir.findMany({ where: { societeCode: "mistral" }, orderBy: ORDRE_FIXE });
  const debutControle = new Date();
  const agir = (id: string, entree: unknown) =>
    fetch(`${BASE}/pilotage/objectifs`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([entree]),
      redirect: "manual",
    }).then((r) => r.text());

  // Le jeu de taux (pour mille) et ce qu'il doit donner, calculé à la main :
  // chaque étape = ⌈ étape de gauche ÷ taux ⌉, en partant de R+ = 3. Les taux
  // sont choisis pour que la plupart des divisions NE tombent PAS juste :
  // l'arrondi au-dessus est éprouvé (12 ÷ 35 % = 34,3 → 35, etc.).
  const TAUX: [string, number, string][] = [
    ["RT_R_PLUS", 250, "25 %"],
    ["CV_RT", 350, "35 %"],
    ["BESOIN_CV", 1500, "150 %"],
    ["RDV_BESOIN", 400, "40 %"],
    ["P_PLUS_RDV", 700, "70 %"],
    ["CALL_RDV", 70, "7 %"],
  ];
  const ATTENDU: [string, number][] = [
    ["R_PLUS", 3],
    ["RT", 12],
    ["CV_ENVOYE", 35],
    ["BESOIN", 24],
    ["RDV", 60],
    ["P_PLUS", 86],
    ["COLD_CALL", 858],
  ];
  // La flèche posée DEVANT chaque étape, de gauche à droite.
  const FLECHE_DEVANT: Record<string, string> = {
    RT: "RT_R_PLUS",
    CV_ENVOYE: "CV_RT",
    BESOIN: "BESOIN_CV",
    RDV: "RDV_BESOIN",
    P_PLUS: "P_PLUS_RDV",
    COLD_CALL: "CALL_RDV",
  };
  try {
    for (const [transition, pourMille] of TAUX) {
      await agir(idTaux, { societe: "mistral", transition, pourcentage: String(pourMille / 10) });
    }
    await agir(idSociete, { societe: "mistral", periodicite: "MOIS", debutPeriode: fevrier, indicateur: "R_PLUS", cible: "3" });
    const { html } = await ouvrir(`/pilotage/objectifs?periodicite=MOIS&debut=${fevrier}&societe=mistral`, cosmic);
    const debut = html.indexOf('data-bandeau-societe="mistral"');
    const zone = debut < 0 ? "" : html.slice(debut, html.indexOf("</section>", debut));

    // (a) L'ordre des étapes, et la flèche devant chacune.
    const ordre = [...zone.matchAll(/data-(?:fleche|etape)="([A-Z_]+)"/g)].map((m) => m[1]);
    const ordreAttendu = ATTENDU.flatMap(([colonne]) => (FLECHE_DEVANT[colonne] ? [FLECHE_DEVANT[colonne], colonne] : [colonne]));
    verifier(
      "l'ordre ne change pas : R+ · RT · CV envoyés · Besoins · RDV · P+ · Calls, chaque taux sur la même flèche",
      JSON.stringify(ordre) === JSON.stringify(ordreAttendu),
      `Lu : ${ordre.join(" · ")}.`,
    );

    // (b) Les nombres déduits.
    const lus = ATTENDU.map(([colonne]) => [
      colonne,
      Number(zone.match(new RegExp(`data-objectif-societe="${colonne}"[^>]*?data-valeur-societe="(\\d+)"`))?.[1] ?? "NaN"),
    ]);
    verifier(
      "R+ = 3 donne, pour ce jeu de taux, RT 12 · CV 35 · Besoins 24 · RDV 60 · P+ 86 · Calls 858 (calculés à la main)",
      JSON.stringify(lus) === JSON.stringify(ATTENDU),
      `Lu : ${lus.map(([c, v]) => `${c} ${v}`).join(" · ")}.`,
    );

    // (c) Les % affichés, chacun sur sa flèche, et la pointe vers R+.
    const fleches = TAUX.map(([transition, pourMille, affiche]) => {
      const i = zone.indexOf(`data-fleche="${transition}"`);
      const morceau = i < 0 ? "" : zone.slice(i, zone.indexOf("data-etape=", i));
      const texte = morceau.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      return {
        transition,
        pourMille: Number(morceau.match(/data-pour-mille="(\d+)"/)?.[1] ?? "NaN") === pourMille,
        affiche: texte.includes(affiche),
        versRPlus: morceau.includes('data-sens-fleche="vers-r-plus"') && morceau.includes("lucide-arrow-left") && !morceau.includes("lucide-arrow-right"),
      };
    });
    const mauvaisTaux = fleches.filter((f) => !f.pourMille || !f.affiche).map((f) => f.transition);
    verifier("chaque flèche porte le même % qu'avant (25 · 35 · 150 · 40 · 70 · 7 %)", mauvaisTaux.length === 0, `En écart : ${mauvaisTaux.join(", ")}.`);
    const mauvaisSens = fleches.filter((f) => !f.versRPlus).map((f) => f.transition);
    verifier("chaque flèche pointe vers R+ (←), aucune vers les calls (→)", mauvaisSens.length === 0, `Dans l'autre sens : ${mauvaisSens.join(", ")}.`);
  } finally {
    const ecrits = (await db.objectifSociete.findMany({ where: { societeCode: "mistral", annee: anneeProchaine }, orderBy: ORDRE_FIXE, select: { id: true } })).map((o) => o.id);
    const tauxApres = await db.tauxEntonnoir.findMany({ where: { societeCode: "mistral" }, orderBy: ORDRE_FIXE });
    await db.journalModification.deleteMany({
      where: { objetId: { in: [...ecrits, ...tauxApres.map((t) => t.id)] }, creeLe: { gte: debutControle } },
    });
    await db.objectifSociete.deleteMany({ where: { id: { in: ecrits } } });
    for (const t of tauxApres) {
      const avant = tauxAvant.find((a) => a.id === t.id);
      if (!avant) await db.tauxEntonnoir.delete({ where: { id: t.id } });
      else await db.tauxEntonnoir.update({ where: { id: t.id }, data: { pourMille: avant.pourMille, fixeParId: avant.fixeParId } });
    }
  }
}

/**
 * 140. Créer un besoin : UN point d'entrée, un choix Prestation / Recrutement
 * (24/12/2026, `src/lib/choix-type-besoin.ts`). (a) Besoins & RT (les deux
 * onglets), ⌘K et la bulle mènent au choix, deux cartes décrites, rien de
 * pré-coché ; (b) chaque carte ouvre SON formulaire, avec son bandeau, et un
 * formulaire ouvert sans le choix y renvoie ; (c) un recrutement créé par ce
 * chemin ne bouge aucun compteur du Cockpit ; (d) le type se lit sur les deux
 * fiches ; (e) aucun lien du code ne vise un formulaire en direct.
 */
async function leChoixDuTypeDeBesoin(utilisateurs: Personne[]) {
  titre("140. Créer un besoin : un seul point d'entrée, Prestation ou Recrutement");
  const { founder, manager: bm } = await unFounderEtUnBm(utilisateurs);
  if (!bm || !founder) return verifier("un Founder et un Business Manager MISTRAL existent", false);
  const marque = `ecrans140-${Date.now().toString(36)}`;
  const debut = new Date();

  // (a) Les entrées mènent au choix, avec un verbe.
  const actionPrincipale = (html: string) => html.match(/<a[^>]*data-action-principale=""[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
  for (const [nom, chemin] of [["Prestation", "/besoins"], ["Recrutement", "/besoins?onglet=recrutement"]] as const) {
    const page = await ouvrir(chemin, bm);
    const action = actionPrincipale(page.html).replace(/<!-- -->/g, "");
    verifier(
      `Besoins & RT (onglet ${nom}) : l'action principale « Créer un besoin » ouvre le choix`,
      page.statut === 200 && /href="\/besoins\/creer"/.test(action) && action.replace(/<[^>]+>/g, "").trim() === "Créer un besoin",
      action.slice(0, 200),
    );
    verifier(
      `Besoins & RT (onglet ${nom}) ne mène à aucun formulaire de création en direct`,
      !/href="\/besoins\/(recrutements\/)?nouveau/.test(page.html),
    );
  }
  const cmdK = ALLER_A.filter((r) => /besoin/i.test(r.libelle) && /creer|nouveau/.test(r.href));
  verifier("⌘K propose « Créer un besoin » et ne mène qu'au choix", cmdK.length > 0 && cmdK.every((r) => r.href === "/besoins/creer"), JSON.stringify(cmdK.map((r) => r.href)));
  const bulle = readFileSync("src/components/layout/bulle-actions.tsx", "utf8");
  verifier(
    "la bulle d'actions crée un besoin par le choix, jamais par un formulaire",
    /adresseDuChoix|ADRESSE_DU_CHOIX/.test(bulle) && !/\/besoins\/(recrutements\/)?nouveau/.test(bulle),
  );

  const choix = await ouvrir("/besoins/creer", bm);
  const cartes = [...choix.html.matchAll(/<a[^>]*data-choix-type="(prestation|recrutement)"[^>]*>[\s\S]*?<\/a>/g)];
  const texte = choix.texte.replace(/\s+/g, " ");
  verifier(
    "le choix montre deux cartes décrites, Prestation et Recrutement",
    choix.statut === 200 &&
      cartes.map((c) => c[1]).join(",") === "prestation,recrutement" &&
      texte.includes("Une mission chez le client, le consultant reste chez Vectio.") &&
      texte.includes("Compte dans tes stats commerciales") &&
      texte.includes("Le client embauche directement le candidat (chasse de tête).") &&
      texte.includes("Hors stats commerciales — un fee one-shot pour le BM"),
    `Statut ${choix.statut}, cartes ${cartes.map((c) => c[1]).join(",")}.`,
  );
  const zone = choix.html.match(/data-choix-type-besoin=""[\s\S]*$/)?.[0] ?? "";
  verifier(
    "rien n'est pré-coché : ni case, ni bouton radio, ni carte marquée choisie",
    zone.length > 0 && !/<input|<select|aria-checked|aria-pressed="true"|aria-current|aria-selected="true"|data-choisi/.test(zone.split("</main>")[0]),
  );

  // (b) Chaque carte ouvre SON formulaire, avec son bandeau.
  const hrefDe = (type: string) =>
    cartes.find((c) => c[1] === type)?.[0].match(/href="([^"]*)"/)?.[1].replace(/&amp;/g, "&") ?? "";
  const formPrestation = await ouvrir(hrefDe("prestation"), bm);
  verifier(
    "Prestation → le formulaire d'un besoin, sous le bandeau « Besoin de prestation »",
    formPrestation.statut === 200 &&
      formPrestation.html.includes('data-type-besoin="prestation"') &&
      formPrestation.html.includes("data-origine=") &&
      !formPrestation.html.includes('data-type-besoin="recrutement"') &&
      /BESOIN DE PRESTATION/i.test(formPrestation.texte),
    `${hrefDe("prestation")} → ${formPrestation.statut}`,
  );
  const formRecrutement = await ouvrir(hrefDe("recrutement"), bm);
  verifier(
    "Recrutement → le formulaire d'un recrutement, sous le bandeau « Recrutement — le client embauche le candidat »",
    formRecrutement.statut === 200 &&
      formRecrutement.html.includes('data-type-besoin="recrutement"') &&
      formRecrutement.html.includes("data-formulaire-recrutement=") &&
      !formRecrutement.html.includes('data-type-besoin="prestation"') &&
      /Recrutement — le client embauche le candidat/i.test(formRecrutement.texte),
    `${hrefDe("recrutement")} → ${formRecrutement.statut}`,
  );
  // (e) Un formulaire ouvert sans le choix y renvoie, en gardant d'où l'on vient.
  for (const [chemin, attendu] of [
    ["/besoins/nouveau?compte=abc", "/besoins/creer?compte=abc"],
    ["/besoins/nouveau?type=recrutement", "/besoins/creer"],
    ["/besoins/recrutements/nouveau?candidat=xyz", "/besoins/creer?candidat=xyz"],
    ["/besoins/recrutements/nouveau?type=prestation&compte=abc", "/besoins/creer?compte=abc"],
  ] as const) {
    const reponse = await fetch(`${BASE}${chemin}`, { headers: enTetesDe(bm, "mistral"), redirect: "manual" });
    const vers = (reponse.headers.get("location") ?? "").replace(BASE, "");
    verifier(`${chemin} sans le bon type renvoie au choix`, reponse.status >= 300 && reponse.status < 400 && vers === attendu, `${reponse.status} → ${vers}`);
  }
  // (e) Dans le code, aucun lien ne vise un formulaire : seul le choix les nomme.
  const fichiers: string[] = [];
  const parcourir = (dossier: string) => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      const chemin = path.join(dossier, entree.name);
      if (entree.isDirectory()) parcourir(chemin);
      else if (/\.tsx?$/.test(entree.name)) fichiers.push(chemin);
    }
  };
  parcourir("src");
  const directs = fichiers.filter((f) => {
    if (f === path.join("src", "lib", "choix-type-besoin.ts") || f === path.join("src", "lib", "plan-du-site.ts")) return false;
    return readFileSync(f, "utf8")
      .split("\n")
      .some((ligne) => /["'`]\/besoins\/(recrutements\/)?nouveau/.test(ligne) && !/revalidatePath|^\s*(\*|\/\/)/.test(ligne));
  });
  verifier("aucun chemin du code ne crée un besoin sans passer par le choix", directs.length === 0, directs.join(", "));

  // (c) et (d) : un recrutement créé PAR CE CHEMIN ne compte nulle part, et le type se lit sur les fiches.
  const compte = await db.compte.create({ data: { nom: `Client ${marque}`, entite: "mistral", proprietaireId: bm.id }, select: { id: true } });
  try {
    const lireCockpit = async () =>
      [...(await ouvrir("/tableau-de-bord?onglet=activite", bm)).html.matchAll(/data-export-valeur="([^"]*)"/g)].map((m) => m[1]).join("|");
    const idCreer = idActionServeur("src/app/besoins/recrutements/actions.ts", "creerRecrutement");
    if (!idCreer) return verifier("l'action de création d'un recrutement est au manifeste de Next", false);
    const cheminCarte = hrefDe("recrutement");
    const cockpitAvant = await lireCockpit();
    const corps = new FormData();
    for (const [cle, valeur] of Object.entries({ compteId: compte.id, poste: `Data ${marque}` })) corps.append(`_1_${cle}`, valeur);
    corps.append("0", JSON.stringify([null, "$K1"]));
    await fetch(`${BASE}${cheminCarte}`, {
      method: "POST",
      headers: { ...enTetesDe(bm, "mistral"), "next-action": idCreer, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    const recrutement = await db.recrutementClient.findFirst({ where: { compteId: compte.id }, orderBy: ORDRE_FIXE, select: { id: true } });
    verifier("un recrutement se crée depuis la carte « Recrutement » du choix", recrutement !== null);
    const cockpitApres = await lireCockpit();
    verifier("ce recrutement ne bouge aucun compteur du Cockpit", cockpitAvant === cockpitApres && cockpitAvant.length > 0, `${cockpitAvant} → ${cockpitApres}`);
    if (recrutement) {
      const fiche = await ouvrir(`/besoins/recrutements/${recrutement.id}`, bm);
      verifier(
        "la fiche d'un recrutement dit son type",
        fiche.statut === 200 && fiche.html.includes('data-type-besoin="recrutement"') && !fiche.html.includes('data-type-besoin="prestation"'),
        `Statut ${fiche.statut}.`,
      );
    }
    const besoin = await db.besoin.findFirst({ where: { archiveLe: null, supprimeLe: null, entite: "mistral" }, orderBy: ORDRE_FIXE, select: { id: true } });
    if (!besoin) return verifier("un besoin Mistral existe", false);
    const ficheBesoin = await ouvrir(`/besoins/${besoin.id}`, founder);
    verifier(
      "la fiche d'un besoin dit son type « Besoin de prestation »",
      ficheBesoin.statut === 200 && ficheBesoin.html.includes('data-type-besoin="prestation"') && !ficheBesoin.html.includes('data-type-besoin="recrutement"'),
      `Statut ${ficheBesoin.statut}.`,
    );
    const pasDeConversion = fichiers.filter((f) => /convertir.{0,30}(besoin|recrutement)|(besoin|recrutement).{0,30}convertir/i.test(readFileSync(f, "utf8")));
    verifier("aucune conversion d'un type vers l'autre n'existe", pasDeConversion.length === 0, pasDeConversion.join(", "));
  } finally {
    const recrutements = (await db.recrutementClient.findMany({ where: { compteId: compte.id }, orderBy: ORDRE_FIXE, select: { id: true } })).map((r) => r.id);
    await db.journalModification.deleteMany({ where: { creeLe: { gte: debut }, objetId: { in: [...recrutements, compte.id] } } });
    await db.recrutementClient.deleteMany({ where: { id: { in: recrutements } } });
    await db.compte.deleteMany({ where: { id: compte.id } });
  }
}

/**
 * 142. CANDIDATS : LA DISPONIBILITÉ EN DÉLAI, LA NATIONALITÉ EN CHOIX
 * (29/12/2026, décision de Louis).
 *   (a) un délai « Sous 3 mois » se lit sur la fiche et dans la liste avec sa
 *       date indicative (« ≈ »), entre dans « disponible sous 90 jours » et
 *       pas dans « sous 30 jours », et le suivi le montre « ≈ » ;
 *   (b) la nationalité se choisit parmi Française / UE / Hors UE : la fiche ne
 *       propose rien d'autre, l'écran refuse un texte libre et « À préciser » ;
 *   (c) l'autorisation de travail reste sur la fiche, à part : choisir une
 *       nationalité ne la remplit jamais ;
 *   (d) la reprise n'a rien perdu : chaque fiche reprise par la migration a
 *       gardé son texte d'origine, rangé comme le code le range.
 * Éprouvé dans les deux sens.
 */
async function disponibiliteEtNationalite(utilisateurs: Personne[]) {
  titre("142. Candidats : la disponibilité en délai, la nationalité en choix");
  const founder = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const marque = `Dispo${Date.now().toString(36)}`;
  const maintenant = new Date();
  const candidat = await db.candidat.create({
    data: {
      prenom: "Iris",
      nom: marque,
      proprietaireId: founder.id,
      statut: "EN_PROCESS",
      source: "SAISIE_MANUELLE",
      cleNom: cleNom("Iris", marque),
      entite: "mistral",
      delaiDisponibilite: "SOUS_3_MOIS",
      delaiDisponibilitePoseLe: maintenant,
      autorisationTravail: null,
    },
    select: { id: true },
  });
  try {
    // (a) La fiche, la liste, les filtres et le suivi.
    const fiche = await ouvrir(`/candidats/${candidat.id}`, founder);
    const delais = fiche.html.match(/data-delais-proposes="([^"]*)"/)?.[1] ?? "";
    verifier(
      "(a) la fiche propose les cinq délais et affiche « Sous 3 mois · ≈ date »",
      fiche.statut === 200 &&
        delais === "IMMEDIATE SOUS_1_MOIS SOUS_3_MOIS SOUS_6_MOIS AU_DELA_6_MOIS" &&
        /Sous 3 mois\s*·\s*≈/.test(fiche.texte),
      `Statut ${fiche.statut}, délais « ${delais} ».`,
    );
    const liste = await ouvrir(`/candidats?q=${marque}`, founder);
    verifier(
      "(a) la liste dit le délai et sa date indicative",
      liste.statut === 200 && liste.html.includes(`data-disponibilite-candidat="${candidat.id}"`) && /Sous 3 mois\s*·\s*≈/.test(liste.texte),
      `Statut ${liste.statut}.`,
    );
    const sous90 = await ouvrir(`/candidats?q=${marque}&dispo=90`, founder);
    const sous30 = await ouvrir(`/candidats?q=${marque}&dispo=30`, founder);
    verifier(
      "(a) « disponible sous 90 jours » le trouve, « sous 30 jours » non",
      sous90.html.includes(`/candidats/${candidat.id}`) && !sous30.html.includes(`/candidats/${candidat.id}`),
      `90 j : ${sous90.html.includes(`/candidats/${candidat.id}`)} ; 30 j : ${sous30.html.includes(`/candidats/${candidat.id}`)}.`,
    );
    const suivi = await ouvrir(`/candidats/suivi?q=${marque}`, founder);
    verifier("(a) le suivi montre la date indicative, marquée « ≈ »", suivi.statut === 200 && suivi.texte.includes(marque) && suivi.texte.includes("≈"), `Statut ${suivi.statut}.`);

    // (b) Un choix fermé.
    const proposees = fiche.html.match(/data-nationalites-proposees="([^"]*)"/)?.[1] ?? "";
    verifier("(b) la fiche ne propose que Française, UE, Hors UE", proposees === "FRANCAISE UE HORS_UE", `Proposées : « ${proposees} ».`);
    const idAction = idActionServeur("src/app/candidats/actions.ts", "modifierChampCandidatSurPlace");
    if (!idAction) return verifier("l'action « modifierChampCandidatSurPlace » est au manifeste de Next", false);
    const poser = (champ: string, valeur: string) =>
      fetch(`${BASE}/candidats/${candidat.id}`, {
        method: "POST",
        headers: { ...enTetesDe(founder, "mistral"), "next-action": idAction, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([candidat.id, champ, valeur]),
        redirect: "manual",
      });
    const lire = () => db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, select: { nationalite: true, nationaliteCategorie: true, autorisationTravail: true, titreSejourJusquau: true } });
    await poser("nationaliteCategorie", "Italienne");
    await poser("nationaliteCategorie", "A_PRECISER");
    await poser("nationalite", "Italienne");
    const refuse = await lire();
    verifier(
      "(b) un texte libre et « À préciser » sont refusés par l'écran",
      refuse.nationaliteCategorie === null && refuse.nationalite === null,
      `Lu : ${refuse.nationaliteCategorie} / ${refuse.nationalite}.`,
    );
    await poser("nationaliteCategorie", "HORS_UE");
    const choisi = await lire();
    const ficheChoisie = await ouvrir(`/candidats/${candidat.id}`, founder);
    verifier(
      "(b) « Hors UE » s'enregistre et se lit sur la fiche",
      choisi.nationaliteCategorie === "HORS_UE" && ficheChoisie.html.includes('data-nationalite-choix="HORS_UE"') && ficheChoisie.texte.includes("Hors UE"),
      `Lu : ${choisi.nationaliteCategorie}.`,
    );

    // (c) L'autorisation de travail reste à part.
    verifier(
      "(c) choisir une nationalité ne remplit ni l'autorisation de travail ni le titre de séjour",
      choisi.autorisationTravail === null && choisi.titreSejourJusquau === null,
      `Autorisation : ${choisi.autorisationTravail}.`,
    );
    verifier("(c) la fiche montre toujours l'autorisation de travail, à part", ficheChoisie.texte.includes("Autorisation de travail"), "");
    const formulaire = await ouvrir(`/candidats/${candidat.id}/modifier`, founder);
    verifier(
      "(c) le formulaire garde l'autorisation de travail et propose la nationalité en choix",
      formulaire.statut === 200 &&
        formulaire.html.includes('name="autorisationTravail"') &&
        formulaire.html.includes('name="nationaliteCategorie"') &&
        !formulaire.html.includes('name="nationalite"'),
      `Statut ${formulaire.statut}.`,
    );

    // (d) La reprise n'a rien perdu.
    const repris = await db.journalModification.findMany({
      where: { objet: "CANDIDAT", champ: "nationaliteCategorie", origine: "MIGRATION" },
      orderBy: ORDRE_FIXE,
      select: { objetId: true, nouvelleValeur: true },
      take: 2000,
    });
    const fiches = await db.candidat.findMany({
      where: { id: { in: repris.map((ligne) => ligne.objetId) }, anonymiseLe: null },
      orderBy: ORDRE_FIXE,
      select: { id: true, nationalite: true },
    });
    const perdues = fiches.filter((fiche) => {
      const ligne = repris.find((r) => r.objetId === fiche.id);
      return !fiche.nationalite || categorieDeNationalite(fiche.nationalite) !== ligne?.nouvelleValeur;
    });
    verifier(
      "(d) chaque fiche reprise par la migration garde son texte d'origine, rangé comme le code",
      perdues.length === 0,
      `${repris.length} reprises, ${perdues.length} en écart.`,
    );
  } finally {
    await db.journalModification.deleteMany({ where: { objet: "CANDIDAT", objetId: candidat.id } });
    await db.candidat.update({ where: { id: candidat.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 141. « Écarter et répondre » et la trace automatique du mail de no go
 * (24/12/2026). (a) Sur un candidat en recrutement, le geste écarte par le
 * chemin ordinaire (statut journalisé) ET rend le mail, en un geste ; (b) un
 * candidat écarté garde « Ouvrir le mail » ; (c) ouvrir le mail pose seul la
 * trace « ouvert le … », et « Marquer comme envoyé » n'existe plus ; (d) en
 * « voir comme », aucune trace. Éprouvé dans les deux sens.
 */
async function ecarterEtRepondre(utilisateurs: Personne[]) {
  titre("141. Mail de no go en un geste : « Écarter et répondre », trace automatique");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const manager = await db.habilitation.findFirst({ where: { code: "MANAGER" }, orderBy: ORDRE_FIXE, select: { id: true } });
  if (!cosmic || !manager) return verifier("un COSMIC FOUNDER et l'habilitation Business Manager existent", false);
  const marque = `ecrans141-${Date.now().toString(36)}`;
  const fiche = await db.utilisateur.create({
    data: { email: `${marque}@vectio.test`, prenom: "Bm", nom: "Controle141", habilitationId: manager.id, societes: { create: [{ societeCode: "mistral" }] } },
    select: { id: true, prenom: true, nom: true, email: true },
  });
  const bm: Personne = { ...fiche, habilitation: "MANAGER" };
  const creerCandidat = (nom: string, statut: string) =>
    db.candidat.create({
      data: { prenom: "Léa", nom, cleNom: cleNom("Léa", nom), source: "SAISIE_MANUELLE", email: `${nom.toLowerCase()}@exemple.fr`, proprietaireId: bm.id, statut, etape: "EC1", entite: "mistral" },
      select: { id: true },
    });
  const enProcess = await creerCandidat(`Process${marque.replace(/[^a-z0-9]/g, "")}`, "EN_PROCESS");
  const observe = await creerCandidat(`Observe${marque.replace(/[^a-z0-9]/g, "")}`, "EN_PROCESS");
  const dejaEcarte = await creerCandidat(`Ecarte${marque.replace(/[^a-z0-9]/g, "")}`, "ECARTE");
  const modele = await db.modeleMailNoGo.create({ data: { nom: `${marque}-modele`, objet: "Votre candidature", corps: "Bonjour {prénom}" }, select: { id: true } });
  const debut = new Date();
  const voirComme = (() => {
    const t = enTetesDe(cosmic, "mistral");
    return { ...t, cookie: `${t.cookie}; vectio-voir-comme=${bm.id}.${Date.now()}` };
  })();
  const appeler = async (nom: string, candidatId: string, enTetes: Record<string, string>) => {
    const id = idActionServeur("src/app/candidats/actions.ts", nom);
    if (!id) return null;
    const reponse = await fetch(`${BASE}/candidats/${candidatId}`, {
      method: "POST",
      headers: { ...enTetes, "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([candidatId, modele.id]),
      redirect: "manual",
    });
    return reponse.text();
  };
  const relire = (id: string) => db.candidat.findUniqueOrThrow({ where: { id }, select: { statut: true, mailNoGoEnvoyeLe: true, mailNoGoEnvoyeParId: true } });
  try {
    // (a) Le bouton, puis le geste.
    const avant = await ouvrir(`/candidats/${enProcess.id}`, bm);
    verifier(
      "un candidat en recrutement porte « Écarter et répondre », et aucun « Marquer comme envoyé »",
      avant.statut === 200 && avant.html.includes("data-ecarter-et-repondre=") && !avant.texte.includes("Marquer comme envoyé"),
      `Statut ${avant.statut}.`,
    );
    const reponse = await appeler("ecarterEtRepondre", enProcess.id, enTetesDe(bm, "mistral"));
    if (reponse === null) return verifier("les actions du mail no go sont au manifeste de Next", false);
    const apres = await relire(enProcess.id);
    const journal = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: enProcess.id, creeLe: { gte: debut } }, orderBy: ORDRE_FIXE, select: { champ: true, auteurId: true } });
    verifier(
      "« Écarter et répondre » écarte (journalisé, par qui agit) et rend le mail pré-rempli, en un geste",
      apres.statut === "ECARTE" &&
        reponse.includes(`mailto:${`Process${marque.replace(/[^a-z0-9]/g, "")}`.toLowerCase()}@exemple.fr?subject=`) &&
        journal.some((l) => l.champ === "statut" && l.auteurId === bm.id),
      `Statut ${apres.statut} ; journal ${journal.map((l) => l.champ).join(",")}.`,
    );
    // (b) Écarté : la carte « Ouvrir le mail » prend le relais.
    for (const [quoi, id] of [["écarté par le geste", enProcess.id], ["déjà écarté", dejaEcarte.id]] as const) {
      const page = await ouvrir(`/candidats/${id}`, bm);
      verifier(
        `un candidat ${quoi} garde « Ouvrir le mail », sans « Écarter et répondre »`,
        page.html.includes("data-ouvrir-mail-no-go=") && !page.html.includes("data-ecarter-et-repondre="),
      );
    }
    // (c) Ouvrir le mail pose SEUL la trace « ouvert ».
    verifier("un candidat jamais ouvert n'a pas de trace", (await relire(dejaEcarte.id)).mailNoGoEnvoyeLe === null);
    const ouverture = await appeler("ouvrirMailNoGo", dejaEcarte.id, enTetesDe(bm, "mistral"));
    const trace = await relire(dejaEcarte.id);
    const pageTracee = await ouvrir(`/candidats/${dejaEcarte.id}`, bm);
    verifier(
      "« Ouvrir le mail » pose tout seul la trace « Mail de no go ouvert le … par … », sans confirmation",
      trace.mailNoGoEnvoyeLe !== null && trace.mailNoGoEnvoyeParId === bm.id && (ouverture ?? "").includes("mailto:") &&
        /Mail de no go ouvert le .{1,30}? par Bm Controle141/.test(pageTracee.texte.replace(/\s+/g, " ")),
      `Trace ${trace.mailNoGoEnvoyeLe?.toISOString() ?? "aucune"} ; réponse ${(ouverture ?? "").slice(0, 160)} ; ${pageTracee.texte.replace(/\s+/g, " ").match(/Mail de no go[^.]{0,80}/)?.[0] ?? "pas de phrase"}`,
    );
    verifier(
      "« Marquer comme envoyé » n'existe plus nulle part",
      !pageTracee.texte.includes("Marquer comme envoyé") &&
        !readFileSync("src/components/recrutement/mail-no-go.tsx", "utf8").includes("Marquer comme envoyé") &&
        !readFileSync("src/app/candidats/actions.ts", "utf8").includes("marquerMailNoGoEnvoye"),
    );
    // (d) En « voir comme » : rien ne s'écrit, ni l'écart ni la trace.
    const vue = await fetch(`${BASE}/candidats/${observe.id}`, { headers: voirComme, redirect: "manual" }).then((r) => r.text());
    await appeler("ecarterEtRepondre", observe.id, voirComme);
    await db.candidat.update({ where: { id: observe.id }, data: { statut: "ECARTE" } });
    await appeler("ouvrirMailNoGo", observe.id, voirComme);
    const vueEcarte = await fetch(`${BASE}/candidats/${observe.id}`, { headers: voirComme, redirect: "manual" }).then((r) => r.text());
    const observeRelu = await relire(observe.id);
    verifier(
      "en « voir comme » : ni « Écarter et répondre », ni trace — seul un lien mailto qui n'écrit rien",
      !vue.includes("data-ecarter-et-repondre=") &&
        observeRelu.mailNoGoEnvoyeLe === null &&
        vueEcarte.includes("data-lien-mail-no-go=") &&
        !vueEcarte.includes("data-ouvrir-mail-no-go=") &&
        (await db.journalModification.count({ where: { objetId: observe.id, champ: { in: ["statut", "mailNoGoEnvoyeLe"] }, creeLe: { gte: debut } } })) === 0,
      `Trace ${observeRelu.mailNoGoEnvoyeLe?.toISOString() ?? "aucune"}.`,
    );
  } finally {
    const ids = [enProcess.id, observe.id, dejaEcarte.id];
    await db.journalModification.deleteMany({ where: { creeLe: { gte: debut }, objetId: { in: [...ids, modele.id] } } });
    await db.candidat.deleteMany({ where: { id: { in: ids } } });
    await db.modeleMailNoGo.deleteMany({ where: { id: modele.id } });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: bm.id } });
    await db.utilisateur.deleteMany({ where: { id: bm.id } });
  }
}

/**
 * 138. RECRUTEMENT CHEZ UN CLIENT, PROFIL RECHERCHÉ ET MAIL NO GO (23/12/2026).
 *
 * Un BM (créé pour le contrôle) crée un recrutement chez SON client par
 * l'action de l'écran, puis le conclut : aucune mission, aucun positionnement,
 * le candidat passe « Recruté chez le client », les chiffres du Cockpit ne
 * bougent pas, le fee s'ajoute au « CA recrutement » de SA page Finance — pas
 * à celle d'un BM voisin, ni au CA estimé des missions —, et la mention
 * « recruté par » paraît sur le client. Les deux onglets de Besoins & RT, les
 * deux boutons de la fiche candidat, la grande zone « Profil recherché », le
 * `mailto:` pré-rempli d'un candidat en no go et la gestion des modèles
 * (Founders oui, BM non) sont lus à l'écran. Tout est retiré à la fin.
 */
async function leRecrutementChezUnClientEtLeMailNoGo() {
  titre("138. Recrutement chez un client (hors stats, CA à part), profil recherché agrandi, mail no go");
  const marque = `ecrans138-${Date.now().toString(36)}`;
  const habilitations = await db.habilitation.findMany({
    where: { code: { in: ["FOUNDER", "MANAGER"] } },
    orderBy: ORDRE_FIXE,
    select: { id: true, code: true },
  });
  const creer = async (code: string, prenom: string): Promise<Personne> => {
    const fiche = await db.utilisateur.create({
      data: {
        email: `${marque}-${prenom.toLowerCase()}@vectio.test`,
        prenom,
        nom: "Controle138",
        habilitationId: habilitations.find((h) => h.code === code)!.id,
        societes: { create: [{ societeCode: "mistral" }] },
      },
      select: { id: true, prenom: true, nom: true, email: true },
    });
    return { ...fiche, habilitation: code };
  };
  const founder = await creer("FOUNDER", "Founder");
  const bm = await creer("MANAGER", "Bm");
  const voisin = await creer("MANAGER", "Voisin");
  const compte = await db.compte.create({ data: { nom: `Client ${marque}`, entite: "mistral", proprietaireId: bm.id }, select: { id: true } });
  const contact = await db.contact.create({
    data: { prenom: "Inès", nom: `Recruteuse${marque}`, compteId: compte.id, proprietaireId: bm.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
    select: { id: true },
  });
  const candidat = await db.candidat.create({
    data: { prenom: "Hugo", nom: `Presente${marque}`, cleNom: cleNom("Hugo", `Presente${marque}`), source: "SAISIE_MANUELLE", proprietaireId: bm.id, statut: "EN_PROCESS", etape: "EC1", entite: "mistral" },
    select: { id: true },
  });
  const ecarte = await db.candidat.create({
    data: { prenom: "Léa", nom: `Ecartee${marque}`, cleNom: cleNom("Léa", `Ecartee${marque}`), source: "SAISIE_MANUELLE", email: `${marque}@exemple.fr`, proprietaireId: bm.id, statut: "ECARTE", etape: "EC1", entite: "mistral" },
    select: { id: true },
  });
  const debut = new Date();
  try {
    // --- Le profil recherché, la grande zone --------------------------------
    const nouveauBesoin = await ouvrir("/besoins/nouveau?type=prestation", bm);
    verifier(
      "« Profil recherché » du besoin est une grande zone de texte (textarea, plusieurs lignes)",
      /<textarea[^>]*id="competences"[^>]*data-profil-recherche=""|<textarea[^>]*data-profil-recherche=""[^>]*id="competences"/.test(nouveauBesoin.html),
    );

    // --- Les deux onglets, les deux boutons ---------------------------------
    const prestation = await ouvrir("/besoins", bm);
    const ongletRecrutement = await ouvrir("/besoins?onglet=recrutement", bm);
    verifier(
      "Besoins & RT a deux onglets, Prestation et Recrutement, et l'onglet Recrutement s'ouvre",
      prestation.html.includes('data-onglet-besoins="prestation"') &&
        prestation.html.includes('data-onglet-besoins="recrutement"') &&
        ongletRecrutement.statut === 200 &&
        ongletRecrutement.html.includes("data-onglet-recrutement="),
    );
    const ficheCandidat = await ouvrir(`/candidats/${candidat.id}`, bm);
    verifier(
      "la fiche candidat porte deux boutons séparés, « Besoin de prestation » et « Recrutement » (qui passe par le choix)",
      ficheCandidat.html.includes("data-bouton-besoin-rt=") &&
        new RegExp(`<a[^>]*data-bouton-recrutement=""[^>]*href="/besoins/creer\\?candidat=${candidat.id}"`).test(ficheCandidat.html),
    );

    // --- Créer et conclure par les actions de l'écran -----------------------
    // L'écran de création s'ouvre (et, en développement, compile ses actions).
    const pageNouveau = await ouvrir(`/besoins/recrutements/nouveau?type=recrutement&candidat=${candidat.id}`, bm);
    verifier("« Nouveau recrutement » s'ouvre, le candidat proposé", pageNouveau.statut === 200 && pageNouveau.html.includes("data-formulaire-recrutement="));
    const idCreer = idActionServeur("src/app/besoins/recrutements/actions.ts", "creerRecrutement");
    const idConclure = idActionServeur("src/app/besoins/recrutements/actions.ts", "conclureRecrutement");
    if (!idCreer || !idConclure) return verifier("les actions du recrutement sont au manifeste de Next", false);
    const envoyer = async (id: string, args: unknown[], champs: Record<string, string>, chemin: string) => {
      const corps = new FormData();
      for (const [cle, valeur] of Object.entries(champs)) corps.append(`_1_${cle}`, valeur);
      corps.append("0", JSON.stringify(args));
      const reponse = await fetch(`${BASE}${chemin}`, {
        method: "POST",
        headers: { ...enTetesDe(bm, "mistral"), "next-action": id, accept: "text/x-component" },
        body: corps,
        redirect: "manual",
      });
      return reponse.text();
    };
    const lireCaRecrutement = async (qui: Personne) =>
      Number((await ouvrir("/finance", qui)).html.match(/data-ca-recrutement="(\d+)"/)?.[1] ?? "NaN");
    const lireCaEstime = async (qui: Personne) =>
      (await ouvrir("/finance", qui)).html.replace(/<!-- -->/g, "").match(/data-export-chiffre="CA estimé">([^<]*)</)?.[1] ?? "?";
    const lireCockpit = async () =>
      [...(await ouvrir("/tableau-de-bord?onglet=activite", bm)).html.matchAll(/data-export-valeur="([^"]*)"/g)].map((m) => m[1]).join("|");

    const cockpitAvant = await lireCockpit();
    const caBmAvant = await lireCaRecrutement(bm);
    const caVoisinAvant = await lireCaRecrutement(voisin);
    const estimeAvant = await lireCaEstime(bm);
    await envoyer(idCreer, [null, "$K1"], { compteId: compte.id, contactId: contact.id, poste: `Responsable data ${marque}`, candidatId: candidat.id }, "/besoins/recrutements/nouveau?type=recrutement");
    const recrutement = await db.recrutementClient.findFirst({ where: { compteId: compte.id }, orderBy: ORDRE_FIXE, select: { id: true } });
    if (!recrutement) return verifier("le recrutement se crée par l'action de l'écran", false);
    await envoyer(idConclure, [recrutement.id, null, "$K1"], { salaireRecruteCentimes: "6000000", pourcentageFeesCentiemes: "20" }, `/besoins/recrutements/${recrutement.id}`);

    const relu = await db.recrutementClient.findUniqueOrThrow({ where: { id: recrutement.id }, select: { statut: true } });
    const statutCandidat = (await db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, select: { statut: true } })).statut;
    const missions = await db.mission.count({ where: { candidatId: candidat.id } });
    const positionnements = await db.positionnement.count({ where: { candidatId: candidat.id } });
    verifier(
      "la victoire ne crée ni mission ni positionnement, et le candidat passe « Recruté chez le client »",
      relu.statut === "RECRUTE" && statutCandidat === "RECRUTE_CLIENT" && missions === 0 && positionnements === 0,
      `Recrutement ${relu.statut}, candidat ${statutCandidat}, ${missions} mission(s), ${positionnements} positionnement(s).`,
    );
    const cockpitApres = await lireCockpit();
    verifier(
      "le Cockpit du BM ne bouge pas : un recrutement chez un client n'entre dans aucune statistique",
      cockpitAvant.length > 0 && cockpitAvant === cockpitApres,
      cockpitAvant === cockpitApres ? undefined : `Avant ${cockpitAvant.slice(0, 120)} · après ${cockpitApres.slice(0, 120)}.`,
    );
    const caBmApres = await lireCaRecrutement(bm);
    const caVoisinApres = await lireCaRecrutement(voisin);
    const estimeApres = await lireCaEstime(bm);
    verifier(
      "le fee (60 000 € × 20 % = 12 000 €) s'ajoute au « CA recrutement » du BM, pas d'un voisin, pas au CA estimé des missions",
      caBmApres - caBmAvant === 1_200_000 && caVoisinApres === caVoisinAvant && estimeApres === estimeAvant,
      `BM ${caBmAvant} → ${caBmApres}, voisin ${caVoisinAvant} → ${caVoisinApres}, CA estimé « ${estimeAvant} » → « ${estimeApres} ».`,
    );
    const ficheCompte = await ouvrir(`/comptes/${compte.id}`, bm);
    verifier(
      "la fiche du client porte la mention « Recrutement — … recruté par Inès … », sans chiffre",
      /data-mention-recrutement="">Recrutement — Hugo Presente[^<]*recruté[^<]*par Inès Recruteuse/.test(ficheCompte.html.replace(/<!-- -->/g, "")) &&
        !/12[\s\u202f ]?000/.test(ficheCompte.html.slice(ficheCompte.html.indexOf("data-mentions-recrutement"), ficheCompte.html.indexOf("data-mentions-recrutement") + 1500)),
    );

    // --- Le mail no go ------------------------------------------------------
    const pageAdmin = await ouvrir("/administration/modeles-mails", founder);
    const idModele = idActionServeur("src/app/administration/modeles-mails/actions.ts", "creerModele");
    if (!idModele) return verifier("l'action des modèles de mail est au manifeste de Next", false);
    const creerModele = (qui: Personne, nom: string) => {
      const corps = new FormData();
      corps.append("_1_nom", nom);
      corps.append("_1_objet", "Votre candidature : {poste}");
      corps.append("_1_corps", "Bonjour {prénom},\nMerci pour votre temps.");
      corps.append("0", JSON.stringify([null, "$K1"]));
      return fetch(`${BASE}/administration/modeles-mails`, {
        method: "POST",
        headers: { ...enTetesDe(qui, "mistral"), "next-action": idModele, accept: "text/x-component" },
        body: corps,
        redirect: "manual",
      }).then((r) => r.text());
    };
    await creerModele(bm, `${marque}-bm`);
    await creerModele(founder, `${marque}-founder`);
    const modeles = await db.modeleMailNoGo.findMany({ where: { nom: { startsWith: marque } }, orderBy: ORDRE_FIXE, select: { nom: true } });
    const pageAdminBm = await ouvrir("/administration/modeles-mails", bm);
    verifier(
      "les modèles de mail se gèrent dans l'administration par un Founder ; un BM est refusé (page et action)",
      pageAdmin.statut === 200 && pageAdmin.html.includes("data-gestion-modeles-mails=") && pageAdminBm.statut === 404 &&
        modeles.map((m) => m.nom).join(",") === `${marque}-founder`,
      `Modèles créés : ${modeles.map((m) => m.nom).join(", ") || "aucun"} ; page BM ${pageAdminBm.statut}.`,
    );
    const ficheEcartee = await ouvrir(`/candidats/${ecarte.id}`, bm);
    // 24/12/2026 : « Ouvrir le mail » est un bouton qui pose la trace et rend
    // le mailto (contrôle 141) : on lit le mailto dans la réponse de l'action.
    const modeleFounder = await db.modeleMailNoGo.findFirst({ where: { nom: `${marque}-founder` }, orderBy: ORDRE_FIXE, select: { id: true } });
    const idOuvrir = idActionServeur("src/app/candidats/actions.ts", "ouvrirMailNoGo");
    const lienRendu =
      modeleFounder && idOuvrir
        ? await fetch(`${BASE}/candidats/${ecarte.id}`, {
            method: "POST",
            headers: { ...enTetesDe(bm, "mistral"), "next-action": idOuvrir, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
            body: JSON.stringify([ecarte.id, modeleFounder.id]),
            redirect: "manual",
          }).then((r) => r.text())
        : "";
    verifier(
      "un candidat en no go : « Ouvrir le mail » est sur la fiche, et son mailto est pré-rempli (destinataire, objet, texte)",
      ficheEcartee.html.includes("data-mail-no-go=") &&
        ficheEcartee.html.includes("data-ouvrir-mail-no-go=") &&
        new RegExp(`mailto:${marque}@exemple\\.fr\\?subject=Votre%20candidature%20%3A%20[^"&]+&body=Bonjour%20L%C3%A9a%2C%0D%0AMerci`).test(lienRendu),
    );
    verifier("un candidat qui n'est pas en no go n'a pas de mail de réponse négative", !ficheCandidat.html.includes("data-mail-no-go="));
  } finally {
    const recrutements = (await db.recrutementClient.findMany({ where: { compteId: compte.id }, orderBy: ORDRE_FIXE, select: { id: true } })).map((r) => r.id);
    const modeles = (await db.modeleMailNoGo.findMany({ where: { nom: { startsWith: marque } }, orderBy: ORDRE_FIXE, select: { id: true } })).map((m) => m.id);
    await db.journalModification.deleteMany({
      where: { creeLe: { gte: debut }, objetId: { in: [...recrutements, ...modeles, candidat.id, ecarte.id, compte.id, contact.id] } },
    });
    await db.recrutementClient.deleteMany({ where: { id: { in: recrutements } } });
    await db.modeleMailNoGo.deleteMany({ where: { id: { in: modeles } } });
    await db.mission.deleteMany({ where: { candidatId: candidat.id } });
    await db.positionnement.deleteMany({ where: { candidatId: candidat.id } });
    await db.besoin.deleteMany({ where: { compteId: compte.id } });
    await db.candidat.deleteMany({ where: { id: { in: [candidat.id, ecarte.id] } } });
    await db.contactSociete.deleteMany({ where: { contactId: contact.id } });
    await db.contact.deleteMany({ where: { id: contact.id } });
    await db.compte.deleteMany({ where: { id: compte.id } });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: { in: [founder.id, bm.id, voisin.id] } } });
    await db.utilisateur.deleteMany({ where: { id: { in: [founder.id, bm.id, voisin.id] } } });
  }
}

/**
 * L'IDENTIFIANT D'UNE ACTION SERVEUR, lu dans le manifeste que Next écrit en
 * compilant (version construite, ou serveur de développement une fois la page
 * ouverte). C'est l'appel exact que fait le navigateur au clic : un contrôle
 * qui passerait par le service prouverait le service, pas l'écran.
 */
function idActionServeur(fichier: string, nom: string): string | null {
  // Le PLUS RÉCENT d'abord : la version construite et le serveur de
  // développement ne donnent pas le même identifiant à une action, et un
  // manifeste resté d'une construction précédente fait répondre « Server
  // Action unavailable » au serveur de développement.
  const construit = ".next/server/server-reference-manifest.json";
  const manifestes = [construit, ".next/dev/server/server-reference-manifest.json"]
    .filter((chemin) => existsSync(chemin))
    .sort((a, b) =>
      versionConstruiteDemarree ? Number(b === construit) - Number(a === construit) : statSync(b).mtimeMs - statSync(a).mtimeMs,
    );
  for (const chemin of manifestes) {
    const manifeste = JSON.parse(readFileSync(chemin, "utf8")) as { node: Record<string, { filename?: string; exportedName?: string }> };
    const trouve = Object.entries(manifeste.node).find(([, action]) => action.filename === fichier && action.exportedName === nom);
    if (trouve) return trouve[0];
  }
  return null;
}

/**
 * 83. CORRIGER L'ADRESSE E-MAIL (15/12/2026, `corrigerAdresseUtilisateur`).
 * Le lien est sur la ligne pour qui gère les utilisateurs — le COSMIC FOUNDER,
 * qui se lit « Founder » —, absent pour un Founder de la grille livrée, qui ne
 * les gère pas. L'action du formulaire, appelée comme le navigateur
 * l'appelle, corrige l'adresse et la journalise ; en « voir comme », elle ne
 * change rien. Éprouvé dans les deux sens.
 */
async function laCorrectionDeLAdresse(utilisateurs: Personne[]) {
  titre("83. Corriger l'adresse e-mail : réservé à qui gère les utilisateurs, corrigé et journalisé");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const founder = utilisateurs.find((u) => u.habilitation === "FOUNDER");
  if (!cosmic || !founder) return verifier("un COSMIC FOUNDER et un Founder existent dans le jeu de démonstration", false);

  const marque = `ecrans83-${Date.now()}`;
  const manager = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" }, select: { id: true } });
  const cible = await db.utilisateur.create({
    data: { email: `${marque}@vectio.tset`, prenom: "Faute", nom: "Defrappe", habilitationId: manager.id, societes: { create: [{ societeCode: "mistral" }] } },
    select: { id: true, email: true },
  });
  const corrigee = `${marque}@vectio.test`;
  const lien = `data-corriger-adresse="${cible.id}"`;
  try {
    const page = await ouvrir("/administration/utilisateurs", cosmic);
    verifier(
      "COSMIC FOUNDER (« Founder ») : « Corriger l'adresse e-mail » est sur la ligne",
      page.statut === 200 && page.html.includes(lien),
      `Statut ${page.statut}.`,
    );
    const organigramme = await ouvrir("/administration/organigramme", cosmic);
    verifier("… et sur la ligne de l'organigramme", organigramme.statut === 200 && organigramme.html.includes(lien), `Statut ${organigramme.statut}.`);
    const pourFounder = await ouvrir("/administration/organigramme", founder);
    verifier(
      "un Founder de la grille livrée, qui ne gère pas les utilisateurs, ne voit pas le lien",
      !pourFounder.html.includes("data-corriger-adresse="),
      `Statut ${pourFounder.statut}.`,
    );

    const id = idActionServeur("src/app/administration/utilisateurs/actions.ts", "corrigerAdresse");
    if (!id) return verifier("l'action « corrigerAdresse » est au manifeste de Next", false);
    // Le format d'envoi de React pour `corrigerAdresse(id, donnees)` : les
    // champs du FormData préfixés « _1_ », PUIS les arguments sous « 0 », le
    // FormData y étant la référence « $K1 ». L'ordre compte : le serveur lit
    // le flux dans l'ordre et résout « $K1 » avec ce qu'il a déjà reçu.
    const appeler = (qui: Personne, cookieEnPlus = "") => {
      const corps = new FormData();
      corps.append("_1_email", corrigee.toUpperCase());
      corps.append("0", JSON.stringify([cible.id, "$K1"]));
      const enTetes = enTetesDe(qui, "mistral");
      return fetch(`${BASE}/administration/utilisateurs`, {
        method: "POST",
        headers: { ...enTetes, cookie: `${enTetes.cookie}${cookieEnPlus}`, "next-action": id, accept: "text/x-component" },
        body: corps,
        redirect: "manual",
      });
    };

    await appeler(cosmic, `; vectio-voir-comme=${founder.id}.${Date.now()}`);
    const apresVoirComme = await db.utilisateur.findUniqueOrThrow({ where: { id: cible.id }, select: { email: true } });
    verifier("en « voir comme », l'action ne change rien", apresVoirComme.email === cible.email, `Adresse : ${apresVoirComme.email}.`);

    const reponse = await appeler(cosmic);
    const relue = await db.utilisateur.findUniqueOrThrow({ where: { id: cible.id }, select: { email: true } });
    const journal = await db.journalModification.count({
      where: { objet: "UTILISATEUR", objetId: cible.id, champ: "email", ancienneValeur: cible.email, nouvelleValeur: corrigee, auteurId: cosmic.id },
    });
    verifier(
      "l'action corrige l'adresse (nettoyée comme à l'invitation) et la journalise à son nom",
      reponse.status === 200 && relue.email === corrigee && journal === 1,
      `Statut ${reponse.status}, adresse « ${relue.email} », lignes de journal : ${journal}.`,
    );
    const apres = await ouvrir("/administration/utilisateurs", cosmic);
    verifier("la liste affiche la nouvelle adresse", apres.texte.includes(corrigee));
  } finally {
    await db.journalModification.deleteMany({ where: { objet: "UTILISATEUR", objetId: cible.id } });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: cible.id } });
    await db.utilisateur.delete({ where: { id: cible.id } });
  }
}

/**
 * 84. LA TRANSCRIPTION D'UN APPEL FLUNTER (15/12/2026, décision de Louis,
 * règle 25) : sur la fiche contact, un appel Flunter qui porte une
 * transcription la montre REPLIÉE (« Transcription Flunter », un
 * `<details>`), avec son résumé ; un appel sans transcription ne montre rien ;
 * aucun lecteur audio. Éprouvé dans les deux sens.
 */
async function laTranscriptionFlunter(utilisateurs: Personne[]) {
  titre("84. Fiche contact : la transcription d'un appel Flunter, repliée, et rien sans elle");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const contact = await db.contact.findFirst({ where: { ...ACTIF, optOut: false }, orderBy: ORDRE_FIXE, select: { id: true, compteId: true } });
  if (!cosmic || !contact) return verifier("un COSMIC FOUNDER et un contact actif existent", false);

  const marque = `ecrans84-${Date.now()}`;
  const ecrire = (avecTranscription: boolean) =>
    db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: `Appel Flunter (contrôle 84${avecTranscription ? "" : ", sans transcription"})`,
        dateActivite: new Date(),
        contactId: contact.id,
        compteId: contact.compteId,
        auteurId: cosmic.id,
        sourceExterne: "FLUNTER_APPEL",
        sourceExterneId: `flunter:${marque}-${avecTranscription ? "avec" : "sans"}`,
        ...(avecTranscription ? { transcriptFlunter: `Transcription ${marque}`, resumeTranscriptFlunter: `Résumé ${marque}` } : {}),
      },
    });
  const avec = await ecrire(true);
  const sans = await ecrire(false);
  try {
    const fiche = await ouvrir(`/contacts/${contact.id}`, cosmic);
    const bloc = fiche.html.match(new RegExp(`<details[^>]*data-transcription-flunter="${avec.id}"[\\s\\S]*?</details>`))?.[0] ?? "";
    verifier(
      "un appel transcrit montre « Transcription Flunter », replié, avec sa transcription et son résumé",
      fiche.statut === 200 && bloc.includes("Transcription Flunter") && bloc.includes(`Transcription ${marque}`) && bloc.includes(`Résumé ${marque}`) && !/<details[^>]*\sopen/.test(bloc),
      `Statut ${fiche.statut}.`,
    );
    verifier("un appel sans transcription ne montre rien", !fiche.html.includes(`data-transcription-flunter="${sans.id}"`));
    verifier("aucun lecteur audio sur la fiche", !/<audio\b/i.test(fiche.html));
  } finally {
    await db.journalModification.deleteMany({ where: { objet: "ACTIVITE", objetId: { in: [avec.id, sans.id] } } });
    await db.activite.deleteMany({ where: { id: { in: [avec.id, sans.id] } } });
  }
}

/**
 * 85. MA JOURNÉE — « À RECONTACTER » (15/12/2026, décisions de Louis) : mes
 * relances DATÉES convenues, la date en face (une relance passée en retard),
 * jamais un contact là par son seul statut, jamais un RDV pris à venir ; le
 * lien ouvre le Mode appel filtré sur « À relancer », où chaque contact du
 * bloc se retrouve — le bloc en est un sous-ensemble, pas un égal. Éprouvé
 * dans les deux sens.
 */
async function aRecontacter(utilisateurs: Personne[]) {
  titre("85. Ma journée : « À recontacter », relances datées seulement, hors RDV pris");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" } },
    select: { id: true, societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } } },
  });
  const choisi = managers.find((m) => m.societes.some((s) => s.societeCode !== "groupe"));
  const appelant = utilisateurs.find((u) => u.id === choisi?.id);
  if (!choisi || !appelant) return verifier("un Business Manager rattaché à une société existe", false);
  const societe = choisi.societes.find((s) => s.societeCode !== "groupe")!.societeCode;
  const marque = `Recontacter${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: societe, proprietaireId: appelant.id } });
  const creer = (prenom: string, statut: string) =>
    db.contact.create({
      data: {
        prenom,
        nom: marque,
        statut,
        compteId: compte.id,
        proprietaireId: appelant.id,
        entite: societe,
        telephone: numeroDeControle(),
        societes: { create: [{ societeCode: societe }] },
      },
    });
  const enRetard = await creer("Retard", "NRP");
  const sansDate = await creer("SansDate", "NRP");
  const rdvAVenir = await creer("RdvPris", "NRP");
  const relanceLe = new Date(Date.now() - 3 * 86_400_000);
  const taches = await Promise.all(
    [enRetard, rdvAVenir].map((c) => db.tache.create({ data: { titre: "Relancer", echeanceLe: relanceLe, contactId: c.id, assigneAId: appelant.id } })),
  );
  const rdv = await db.activite.create({
    data: {
      type: "RDV",
      sujet: "Rendez-vous (contrôle 85)",
      dateActivite: new Date(Date.now() + 5 * 86_400_000),
      contactId: rdvAVenir.id,
      compteId: compte.id,
      auteurId: appelant.id,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
    },
  });
  try {
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", appelant, societe);
    const bloc = journee.html.match(/<[^>]*data-a-recontacter=""[\s\S]*?<\/section>/)?.[0] ?? "";
    const ligne = (id: string) => bloc.match(new RegExp(`data-a-recontacter-ligne="${id}"[\\s\\S]*?</li>`))?.[0] ?? "";
    verifier(
      "une relance datée passée est listée avec sa date, en retard",
      journee.statut === 200 && ligne(enRetard.id).includes(`data-relance="${relanceLe.toISOString()}"`) && ligne(enRetard.id).includes("en retard"),
      `Statut ${journee.statut}.`,
    );
    // Le bloc doit être là (la relance datée y est) : sans quoi « pas listé » passerait à vide.
    const blocLu = ligne(enRetard.id) !== "";
    verifier("un contact sans relance datée (son seul statut) n'est pas listé", blocLu && !bloc.includes(`data-a-recontacter-ligne="${sansDate.id}"`));
    verifier("un RDV pris à venir prime : pas listé, malgré sa relance datée", blocLu && !bloc.includes(`data-a-recontacter-ligne="${rdvAVenir.id}"`));
    verifier(
      "« Appeler » et « Voir la fiche » mènent au Mode appel sur ce contact et à sa fiche",
      ligne(enRetard.id).includes(`contact=${enRetard.id}`) && ligne(enRetard.id).includes(`href="/contacts/${enRetard.id}"`),
    );
    // Le lien, quel que soit l'ordre de ses attributs.
    const lien = journee.html.match(/<a[^>]*data-a-recontacter-tous[^>]*>/)?.[0] ?? "";
    const tous = lien.match(/href="([^"]*)"/)?.[1]?.replace(/&amp;/g, "&") ?? "";
    verifier("le lien ouvre le Mode appel filtré sur « À relancer »", tous.startsWith("/prospection/appel?") && tous.includes("statut=A_RELANCER"), tous);
    const modeAppel = await ouvrir(`${tous || "/prospection/appel?"}&depuis=${encodeURIComponent(new Date().toISOString())}`, appelant, societe);
    const fileAppel = [...modeAppel.html.matchAll(/data-ligne-appel="([^"]+)"/g)].map((m) => m[1]);
    const duBloc = [...bloc.matchAll(/data-a-recontacter-ligne="([^"]+)"/g)].map((m) => m[1]);
    verifier(
      "chaque contact du bloc est dans le Mode appel « À relancer » (un sous-ensemble)",
      modeAppel.statut === 200 && duBloc.length > 0 && duBloc.every((id) => fileAppel.includes(id)),
      `Statut ${modeAppel.statut}, ${duBloc.length} au bloc, ${fileAppel.length} au Mode appel.`,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    await db.activite.update({ where: { id: rdv.id }, data: { archiveLe: new Date() } });
    await db.tache.updateMany({ where: { id: { in: taches.map((t) => t.id) } }, data: { archiveLe: new Date() } });
    await db.contact.updateMany({ where: { id: { in: [enRetard.id, sansDate.id, rdvAVenir.id] } }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 86. « NOUVEAU CONTACT » : CRÉER L'ENTREPRISE EN SAISIE MANUELLE (15/12/2026,
 * décision de Louis). Sans fichier déposé, le champ « Entreprise » offre
 * « Créer une nouvelle entreprise » ; l'envoi passe par la MÊME action et le
 * MÊME service que la création depuis un export LinkedIn (`compteEnCreation`,
 * `preparerCreationCompte`), donc ses contrôles (règle 43) :
 *   · un nom inconnu crée le contact AVEC son nouveau compte ;
 *   · un nom voisin demande « filiale ou entité distincte », puis crée, le
 *     choix journalisé ;
 *   · la même clé qu'un compte existant ne crée AUCUN doublon.
 */
async function lEntrepriseEnSaisieManuelle(utilisateurs: Personne[]) {
  titre("86. Nouveau contact : créer l'entreprise en saisie manuelle, sans doublon");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" } },
    select: { id: true, societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } } },
  });
  const choisi = managers.find((m) => m.societes.some((s) => s.societeCode !== "groupe"));
  const bm = utilisateurs.find((u) => u.id === choisi?.id);
  if (!choisi || !bm) return verifier("un Business Manager rattaché à une société existe", false);
  const societe = choisi.societes.find((s) => s.societeCode !== "groupe")!.societeCode;

  const page = await ouvrir("/contacts/nouveau", bm, societe);
  verifier(
    "sans fichier déposé, le champ « Entreprise » offre « Créer une nouvelle entreprise »",
    page.statut === 200 && /data-creer-entreprise=""/.test(page.html) && page.texte.includes("Créer une nouvelle entreprise"),
    `Statut ${page.statut}.`,
  );

  const id = idActionServeur("src/app/contacts/actions.ts", "creerContact");
  if (!id) return verifier("l'action « creerContact » est au manifeste de Next", false);
  const marque = `Zorglub${Date.now().toString(36)}`;
  // Un nom SANS RAPPORT avec le compte existant : « Atelier Zorglub… »
  // contiendrait son nom, donc serait un voisin (règle 43).
  const inconnu = `Nebuleuse${Date.now().toString(36)}`;
  // `creerContact(etatPrecedent, donnees)` par `useActionState` : l'état
  // précédent (null), puis le FormData en « $K1 », ses champs préfixés « _1_ ».
  const envoyer = async (prenom: string, champs: Record<string, string>) => {
    const corps = new FormData();
    corps.append("_1_prenom", prenom);
    corps.append("_1_nom", marque);
    corps.append("_1_nouveauCompte_creer", "on");
    for (const [cle, valeur] of Object.entries(champs)) corps.append(`_1_${cle}`, valeur);
    corps.append("0", JSON.stringify([null, "$K1"]));
    const reponse = await fetch(`${BASE}/contacts/nouveau`, {
      method: "POST",
      headers: { ...enTetesDe(bm, societe), "next-action": id, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    return reponse.text();
  };
  const contactDe = (prenom: string) =>
    db.contact.findFirst({ where: { nom: marque, prenom }, orderBy: ORDRE_FIXE, select: { id: true, compte: { select: { id: true, nom: true, compteParentId: true } } } });
  const existant = await db.compte.create({ data: { nom: marque, entite: societe, proprietaireId: bm.id } });
  const crees: string[] = [existant.id];
  try {
    await envoyer("Nouveau", { nouveauCompte_nom: inconnu });
    const nouveau = await contactDe("Nouveau");
    if (nouveau?.compte) crees.push(nouveau.compte.id);
    verifier(
      "un nom inconnu crée le contact AVEC son nouveau compte rattaché",
      nouveau?.compte?.nom === inconnu,
      `Compte : ${nouveau?.compte?.nom ?? "aucun"}.`,
    );

    const voisin = `${marque} Conseil`;
    const sansChoix = await envoyer("Voisin", { nouveauCompte_nom: voisin });
    verifier(
      "un nom voisin d'un compte existant demande « filiale ou entité distincte », sans rien créer",
      sansChoix.includes("nom voisin") && !(await contactDe("Voisin")) && (await db.compte.count({ where: { nom: voisin } })) === 0,
    );
    await envoyer("Voisin", { nouveauCompte_nom: voisin, decisionRessemblance: `FILIALE:${existant.id}` });
    const filiale = await contactDe("Voisin");
    if (filiale?.compte) crees.push(filiale.compte.id);
    verifier(
      "le choix « filiale » crée le compte rattaché à sa maison-mère, journalisé",
      filiale?.compte?.nom === voisin &&
        filiale.compte.compteParentId === existant.id &&
        (await db.journalModification.count({ where: { objet: "COMPTE", objetId: filiale.compte.id, action: "DECISION" } })) > 0,
    );

    const memeCle = `${marque} SAS`;
    const refus = await envoyer("Doublon", { nouveauCompte_nom: memeCle });
    verifier(
      "la même clé qu'un compte existant ne crée ni compte ni contact en double",
      !(await contactDe("Doublon")) && (await db.compte.count({ where: { nom: memeCle } })) === 0 && refus.length > 0,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    await db.contact.updateMany({ where: { nom: marque }, data: { archiveLe: new Date() } });
    await db.compte.updateMany({ where: { id: { in: crees } }, data: { archiveLe: new Date() } });
  }
}

/**
 * 87. « MES RDV » ET « RENCONTRÉ » À LA CONFIRMATION (16/12/2026, décision de
 * Louis, lot « RDV »).
 *   · l'onglet « Mes RDV » montre MES rendez-vous, teintés par état — rien
 *     pour un « Prévu », `bg-succes-doux` pour un « Effectué »,
 *     `bg-danger-doux` pour un « No-show » —, les « Prévu » à venir d'abord ;
 *   · « Mon équipe » ajoute ma descendance ; un rendez-vous chez un contact
 *     hors de mon périmètre n'apparaît jamais ;
 *   · le filtre « No-show » ne garde que lui ; les deux sélecteurs sont là ;
 *   · sur la fiche contact, « Réalisé » (l'action ordinaire) conclut le RDV
 *     et fait passer le contact « Rencontré » — un RDV pris ne l'avait pas fait.
 */
async function lesRendezVous(utilisateurs: Personne[]) {
  titre("87. « Mes RDV » au Tableau de bord, et « Rencontré » au RDV réalisé");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" } },
    select: {
      id: true,
      responsableId: true,
      societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } },
    },
  });
  const societeDe = (m: (typeof managers)[number]) => m.societes.find((s) => s.societeCode !== "groupe")?.societeCode;
  const chef = managers.find((m) => societeDe(m) && managers.some((n) => n.responsableId === m.id && societeDe(n) === societeDe(m)));
  const membre = chef ? managers.find((n) => n.responsableId === chef.id && societeDe(n) === societeDe(chef)) : undefined;
  // Un pair : ni moi, ni sous moi à aucune profondeur (sa fiche ne m'est pas ouverte).
  const tous = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, select: { id: true, responsableId: true } });
  const sousLeChef = (id: string): boolean => {
    for (let courant = tous.find((u) => u.id === id)?.responsableId, pas = 0; courant && pas < 20; pas += 1) {
      if (courant === chef?.id) return true;
      courant = tous.find((u) => u.id === courant)?.responsableId;
    }
    return false;
  };
  const pair = chef ? managers.find((n) => n.id !== chef.id && !sousLeChef(n.id)) : undefined;
  const moi = utilisateurs.find((u) => u.id === chef?.id);
  if (!chef || !membre || !pair || !moi) return verifier("un Business Manager avec un N-1 de sa société, et un pair, existent", false);
  const societe = societeDe(chef)!;
  const marque = `MesRdv${Date.now().toString(36)}`;

  const compteDe = (proprietaireId: string) =>
    db.compte.create({ data: { nom: `Compte ${marque} ${proprietaireId.slice(-4)}`, entite: societe, proprietaireId } });
  const [compteChef, compteMembre, comptePair] = await Promise.all([compteDe(chef.id), compteDe(membre.id), compteDe(pair.id)]);
  const contactDe = (prenom: string, compteId: string, proprietaireId: string, statut = "CONTACTE") =>
    db.contact.create({
      data: {
        prenom,
        nom: marque,
        statut,
        compteId,
        proprietaireId,
        entite: societe,
        intitulePoste: "DSI",
        societes: { create: [{ societeCode: societe }] },
      },
    });
  const chezChef = await contactDe("Chef", compteChef.id, chef.id);
  const aConclure = await contactDe("Conclure", compteChef.id, chef.id);
  const chezMembre = await contactDe("Membre", compteMembre.id, membre.id);
  const horsChamp = await contactDe("Ailleurs", comptePair.id, pair.id);
  const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000);
  const rdv = (auteurId: string, contact: { id: string; compteId: string | null }, date: Date, etat: string) =>
    db.activite.create({
      data: {
        type: "RDV",
        sujet: `RDV ${marque}`,
        dateActivite: date,
        contactId: contact.id,
        compteId: contact.compteId,
        auteurId,
        etapeBusiness: "P_PLUS",
        etatRendezVous: etat,
        compteRendu: etat === "REALISE" ? `Compte rendu ${marque}` : null,
      },
    });
  const prevu = await rdv(chef.id, chezChef, jour(3), "PRIS");
  const loin = await rdv(chef.id, chezChef, jour(8), "PRIS");
  const effectue = await rdv(chef.id, chezChef, jour(-4), "REALISE");
  const noShow = await rdv(chef.id, chezChef, jour(-6), "NON_HONORE");
  const duMembre = await rdv(membre.id, chezMembre, jour(2), "PRIS");
  const cache = await rdv(chef.id, horsChamp, jour(4), "PRIS");
  const pris = await rdv(chef.id, aConclure, jour(-1), "PRIS");
  // Consigné quand le contact n'avait pas encore de compte (correctif du 20/12/2026) :
  // la colonne Client lit alors le compte ACTUEL du contact.
  const sansCompte = await rdv(chef.id, { id: chezChef.id, compteId: null }, jour(5), "PRIS");
  const crees = [prevu, loin, effectue, noShow, duMembre, cache, pris, sansCompte].map((a) => a.id);

  try {
    const tag = (html: string, id: string) => html.match(new RegExp(`<tr[^>]*data-rdv="${id}"[^>]*>`))?.[0] ?? "";
    const moiSeul = await ouvrir("/tableau-de-bord?onglet=rdv&portee=moi", moi, societe);
    const lignes = [...moiSeul.html.matchAll(/data-rdv="([^"]+)"/g)].map((m) => m[1]);
    verifier(
      "« Moi » montre mes RDV, teintés par état (Prévu sans teinte, Effectué vert, No-show rouge)",
      moiSeul.statut === 200 &&
        tag(moiSeul.html, prevu.id) !== "" &&
        !/bg-(succes|danger)-doux/.test(tag(moiSeul.html, prevu.id)) &&
        tag(moiSeul.html, effectue.id).includes("bg-succes-doux") &&
        tag(moiSeul.html, noShow.id).includes("bg-danger-doux") &&
        moiSeul.texte.includes(`Compte rendu ${marque}`),
      `Statut ${moiSeul.statut}.`,
    );
    verifier(
      "les « Prévu » à venir d'abord, puis le passé du plus récent au plus ancien",
      [prevu, loin, pris, effectue, noShow].every((a, rang, tous) => lignes.indexOf(a.id) >= 0 && (rang === 0 || lignes.indexOf(tous[rang - 1].id) < lignes.indexOf(a.id))),
    );
    const ligneEntiere = moiSeul.html.match(new RegExp(`<tr[^>]*data-rdv="${sansCompte.id}"[^>]*>[\\s\\S]*?</tr>`))?.[0] ?? "";
    verifier(
      "un RDV consigné sans compte montre dans « Client » le compte actuel de son contact",
      ligneEntiere !== "" && ligneEntiere.includes(compteChef.nom) && ligneEntiere.includes(`/comptes/${compteChef.id}`),
      ligneEntiere === "" ? "Ligne absente." : "Colonne Client vide.",
    );
    // La liste est lue (le RDV prévu y est) : sans quoi « absent » passerait à vide.
    const lue = lignes.includes(prevu.id);
    verifier("« Moi » ne montre pas le RDV de mon N-1", lue && !lignes.includes(duMembre.id));
    verifier("un RDV chez un contact hors de mon périmètre n'apparaît pas", lue && !lignes.includes(cache.id));
    verifier(
      "les sélecteurs « Moi | Mon équipe » et « Tous | Prévu | Effectué | No-show | Annulé » sont là",
      moiSeul.html.includes("data-portee-rdv") && moiSeul.html.includes("data-statut-rdv") && moiSeul.texte.includes("Mon équipe") && moiSeul.texte.includes("No-show"),
    );

    const equipe = await ouvrir("/tableau-de-bord?onglet=rdv&portee=equipe", moi, societe);
    verifier(
      "« Mon équipe » ajoute le RDV de mon N-1, jamais celui hors périmètre",
      equipe.statut === 200 && equipe.html.includes(`data-rdv="${duMembre.id}"`) && equipe.html.includes(`data-rdv="${prevu.id}"`) && !equipe.html.includes(`data-rdv="${cache.id}"`),
      `Statut ${equipe.statut}.`,
    );
    const filtre = await ouvrir("/tableau-de-bord?onglet=rdv&statut=NON_HONORE", moi, societe);
    verifier(
      "le filtre « No-show » ne garde que lui",
      filtre.statut === 200 && filtre.html.includes(`data-rdv="${noShow.id}"`) && !filtre.html.includes(`data-rdv="${prevu.id}"`) && !filtre.html.includes(`data-rdv="${effectue.id}"`),
    );

    // Partie A : la fiche contact conclut le RDV passé, et le contact devient « Rencontré ».
    const fiche = await ouvrir(`/contacts/${aConclure.id}`, moi, societe);
    verifier("la fiche contact propose « Réalisé » sur le RDV pris passé", fiche.statut === 200 && fiche.html.includes(`data-conclure-rdv="${pris.id}"`), `Statut ${fiche.statut}.`);
    const id = idActionServeur("src/app/activites/actions.ts", "conclureRendezVous");
    if (!id) return verifier("l'action « conclureRendezVous » est au manifeste de Next", false);
    const reponse = await fetch(`${BASE}/contacts/${aConclure.id}`, {
      method: "POST",
      headers: { ...enTetesDe(moi, societe), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([pris.id, { issue: "REALISE" }]),
      redirect: "manual",
    });
    const [apres, conclu] = await Promise.all([
      db.contact.findUniqueOrThrow({ where: { id: aConclure.id }, select: { statut: true } }),
      db.activite.findUniqueOrThrow({ where: { id: pris.id }, select: { etatRendezVous: true } }),
    ]);
    verifier(
      "« Réalisé » depuis la fiche conclut le RDV et fait passer le contact « Rencontré »",
      reponse.status === 200 && conclu.etatRendezVous === "REALISE" && apres.statut === "RENCONTRE",
      `Statut ${reponse.status}, RDV ${conclu.etatRendezVous}, contact ${apres.statut}.`,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    const maintenant = new Date();
    const contacts = [chezChef.id, aConclure.id, chezMembre.id, horsChamp.id];
    await db.activite.updateMany({ where: { id: { in: crees } }, data: { archiveLe: maintenant } });
    await db.tache.updateMany({ where: { contactId: { in: contacts } }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: contacts } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [compteChef.id, compteMembre.id, comptePair.id] } }, data: { archiveLe: maintenant } });
  }
}

/**
 * 88. « COMPTES & CONTACTS » : UNE RECHERCHE, DEUX SECTIONS (16/12/2026,
 * décision de Louis).
 *   · une saisie qui touche un compte ET un contact montre « Comptes (N) » et
 *     « Contacts (N) », chaque ligne vers sa fiche ;
 *   · « prénom nom » trouve le contact (la recherche se fait par mots) ;
 *   · le compte et le contact d'un collègue de la même société s'y montrent
 *     avec « Suivi par » (18/12/2026, règle 17), les siens sans ;
 *   · une saisie vide ramène les onglets.
 */
async function laRechercheComptesEtContacts(utilisateurs: Personne[]) {
  titre("88. Comptes & contacts : une recherche, deux sections, « prénom nom »");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" } },
    select: { id: true, responsableId: true, societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } } },
  });
  const societeDe = (m: (typeof managers)[number]) => m.societes.find((x) => x.societeCode !== "groupe")?.societeCode;
  const tous = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, select: { id: true, responsableId: true } });
  const sousLui = (chefId: string, id: string): boolean => {
    for (let courant = tous.find((u) => u.id === id)?.responsableId, pas = 0; courant && pas < 20; pas += 1) {
      if (courant === chefId) return true;
      courant = tous.find((u) => u.id === courant)?.responsableId;
    }
    return false;
  };
  // Un pair : même société, ni lui ni sous lui — sa fiche ne lui est pas ouverte.
  const pairDe = (m: (typeof managers)[number]) =>
    managers.find((n) => n.id !== m.id && !sousLui(m.id, n.id) && societeDe(n) && societeDe(n) === societeDe(m));
  const moiFiche = managers.find((m) => societeDe(m) && pairDe(m));
  const pair = moiFiche ? pairDe(moiFiche) : undefined;
  const moi = utilisateurs.find((u) => u.id === moiFiche?.id);
  if (!moiFiche || !pair || !moi) return verifier("un Business Manager et un pair de la même société existent", false);
  const societe = societeDe(moiFiche)!;
  const marque = `Quasar${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `${marque} Industries`, entite: societe, proprietaireId: moi.id } });
  const compteAutre = await db.compte.create({ data: { nom: `Autre ${marque}`, entite: societe, proprietaireId: pair.id } });
  const contactDe = (compteId: string, proprietaireId: string) =>
    db.contact.create({
      data: { prenom: "Jean", nom: `Dupont${marque}`, compteId, proprietaireId, entite: societe, societes: { create: [{ societeCode: societe }] } },
    });
  const jean = await contactDe(compte.id, moi.id);
  const cache = await contactDe(compteAutre.id, pair.id);
  try {
    const combinee = await ouvrir(`/comptes?q=${encodeURIComponent(marque)}`, moi, societe);
    verifier(
      "une saisie qui touche un compte et un contact montre les deux sections, chaque ligne vers sa fiche",
      combinee.statut === 200 &&
        combinee.html.includes("data-recherche-combinee") &&
        combinee.html.includes("data-section-comptes") &&
        combinee.html.includes("data-section-contacts") &&
        combinee.html.includes(`data-resultat-compte="${compte.id}"`) &&
        combinee.html.includes(`href="/comptes/${compte.id}"`) &&
        combinee.html.includes(`data-resultat-contact="${jean.id}"`) &&
        combinee.html.includes(`href="/contacts/${jean.id}"`),
      `Statut ${combinee.statut}.`,
    );
    // Les sections sont lues (le compte et Jean y sont) : « absent » ne passe pas à vide.
    const lue = combinee.html.includes(`data-resultat-contact="${jean.id}"`);
    // Le lien d'un résultat, de son ouverture à sa fermeture.
    const lien = (attribut: string, id: string) => {
      const debut = combinee.html.indexOf(`${attribut}="${id}"`);
      return debut === -1 ? null : combinee.html.slice(debut, combinee.html.indexOf("</a>", debut));
    };
    const autreContact = lien("data-resultat-contact", cache.id);
    const autreCompte = lien("data-resultat-compte", compteAutre.id);
    verifier(
      "ceux d'un collègue s'y montrent avec « Suivi par », les siens sans",
      lue &&
        !!autreContact?.includes("data-suivi-par") &&
        !!autreCompte?.includes("data-suivi-par") &&
        !lien("data-resultat-contact", jean.id)?.includes("data-suivi-par"),
    );
    for (const saisie of [`Jean Dupont${marque}`, `Dupont${marque} Jean`]) {
      const page = await ouvrir(`/comptes?q=${encodeURIComponent(saisie)}`, moi, societe);
      verifier(`« ${saisie.replace(marque, "…")} » trouve le contact`, page.statut === 200 && page.html.includes(`data-resultat-contact="${jean.id}"`), `Statut ${page.statut}.`);
    }
    const vide = await ouvrir("/comptes", moi, societe);
    verifier(
      "une saisie vide ramène les onglets (la liste des comptes, sans sections)",
      vide.statut === 200 && !vide.html.includes("data-recherche-combinee") && vide.html.includes('href="/comptes/nouveau"'),
      `Statut ${vide.statut}.`,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8).
    const maintenant = new Date();
    await db.contact.updateMany({ where: { id: { in: [jean.id, cache.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [compte.id, compteAutre.id] } }, data: { archiveLe: maintenant } });
  }
}

/**
 * 89. « DÉJÀ CONTACTÉ » SUR LA LIGNE DU MODE APPEL (16/12/2026, décision de
 * Louis, règle 74). Trois contacts neufs d'un même prospect, sous les yeux du
 * Manager qui les porte :
 *   · revenu au pool après un vrai échange de 100 jours : badge « Déjà
 *     contacté par <lui> · dernier échange le JJ/MM » sur SA ligne ;
 *   · jamais contacté : aucune mention (et la ligne est bien là) ;
 *   · encore réservé (appel d'il y a une minute) : pas de badge non plus.
 */
async function leBadgeDejaContacte(utilisateurs: Personne[]) {
  titre("89. Mode appel : « Déjà contacté par … » sur la ligne");
  const managers = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" } },
    select: { id: true, prenom: true, nom: true, societes: { select: { societeCode: true }, orderBy: { societeCode: "asc" } } },
  });
  const choisi = managers.find((m) => m.societes.some((x) => x.societeCode !== "groupe"));
  const moi = utilisateurs.find((u) => u.id === choisi?.id);
  if (!choisi || !moi) return verifier("un Business Manager existe dans le jeu de démonstration", false);
  const societe = choisi.societes.find((x) => x.societeCode !== "groupe")!.societeCode;
  const marque = `Ondine${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: societe, proprietaireId: moi.id } });
  const nouveau = (prenom: string) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId: compte.id, proprietaireId: moi.id, entite: societe, telephone: numeroDeControle(), societes: { create: [{ societeCode: societe }] } },
    });
  const revenu = await nouveau("Revenu");
  const jamais = await nouveau("Jamais");
  const reserve = await nouveau("Reserve");
  const ilYa = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const appel = (contactId: string, quand: Date) =>
    db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", issueAppel: "RAPPELER", contactId, compteId: compte.id, auteurId: moi.id, dateActivite: quand, creeLe: quand },
    });
  const ancien = ilYa(100 * 24 * 60);
  await appel(revenu.id, ancien);
  await appel(reserve.id, ilYa(1));
  try {
    const depuis = encodeURIComponent(new Date().toISOString());
    const page = await ouvrir(`/prospection/appel?statut=TOUS&q=${marque}&depuis=${depuis}`, moi, societe);
    // La ligne de chaque contact, du `<tr data-ligne-appel>` au suivant.
    const ligneDe = (id: string) => {
      const debut = page.html.indexOf(`data-ligne-appel="${id}"`);
      if (debut < 0) return null;
      const fin = page.html.indexOf("data-ligne-appel=", debut + 20);
      return page.html.slice(debut, fin < 0 ? undefined : fin);
    };
    const [ligneRevenu, ligneJamais, ligneReserve] = [ligneDe(revenu.id), ligneDe(jamais.id), ligneDe(reserve.id)];
    const date = ancien.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });
    const nom = `${choisi.prenom} ${choisi.nom}`;
    const texteRevenu = (ligneRevenu ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    verifier(
      "revenu au pool après un vrai échange : « Déjà contacté par … · dernier échange le JJ/MM » sur sa ligne",
      page.statut === 200 && !!ligneRevenu && ligneRevenu.includes("data-deja-contacte") && texteRevenu.includes(`Déjà contacté par ${nom} · dernier échange le ${date}`),
      `Statut ${page.statut}, ligne : ${texteRevenu.slice(0, 200)}`,
    );
    verifier("jamais contacté : la ligne est là, sans mention", !!ligneJamais && !ligneJamais.includes("data-deja-contacte"));
    verifier("encore réservé : la ligne est là, sans badge « Déjà contacté »", !!ligneReserve && !ligneReserve.includes("data-deja-contacte"));
  } finally {
    // Archivés, jamais supprimés (règle 8).
    await db.contact.updateMany({ where: { id: { in: [revenu.id, jamais.id, reserve.id] } }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 90. Lot « Listes par BM » (16/12/2026) : le BM se lit sur la liste, une
 * liste terminée le dit, les chevauchements d'avant se lisent sans être
 * corrigés, et « Répartir » n'existe que pour les Founders — à l'écran comme
 * à l'adresse tapée.
 */
async function lesListesParBm(utilisateurs: Personne[]) {
  titre("90. Listes par BM : BM, « Terminée », chevauchements, « Répartir », porteurs et « Terminer » en masse aux Founders");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true, prenom: true, nom: true },
  });
  const bm = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true, prenom: true, nom: true },
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const manager = utilisateurs.find((u) => u.id === bm?.id);
  if (!fondatrice || !bm || !founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);

  const marque = `Ondin${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: "mistral" } });
  const contact = await db.contact.create({
    data: { prenom: "Double", nom: marque, compteId: compte.id, entite: "mistral", telephone: numeroDeControle(), societes: { create: [{ societeCode: "mistral" }] } },
  });
  const active = await db.liste.create({ data: { nom: `Active ${marque}`, creeParId: fondatrice.id, proprietaireId: bm.id } });
  const autre = await db.liste.create({ data: { nom: `Autre ${marque}`, creeParId: fondatrice.id, proprietaireId: fondatrice.id } });
  const terminee = await db.liste.create({
    data: { nom: `Finie ${marque}`, creeParId: fondatrice.id, proprietaireId: bm.id, termineeLe: new Date(), termineeParId: fondatrice.id },
  });
  // Un chevauchement « d'avant la règle », écrit à la main.
  await db.contactDansListe.createMany({ data: [{ contactId: contact.id, listeId: active.id }, { contactId: contact.id, listeId: autre.id }] });
  try {
    const fiche = await ouvrir(`/listes/${active.id}`, founder);
    const texte = fiche.html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    verifier(
      "la page d'une liste nomme son BM, et offre « Changer de BM » et « Terminer » au Founder",
      fiche.statut === 200 && fiche.html.includes("data-bm-liste") && texte.includes(`${bm.prenom} ${bm.nom}`) && texte.includes("Changer de BM") && fiche.html.includes("data-terminer-liste"),
      `Statut ${fiche.statut}`,
    );
    const finie = await ouvrir(`/listes/${terminee.id}`, founder);
    verifier("une liste terminée le dit, et propose de la rouvrir", finie.html.replace(/<[^>]+>/g, "").includes("Terminée le") && finie.html.includes("Rouvrir la liste"));
    const vueBm = await ouvrir(`/listes/${active.id}`, manager);
    verifier("un Business Manager lit le BM sans pouvoir le changer", vueBm.statut === 200 && vueBm.html.includes("data-bm-liste") && !vueBm.html.replace(/<[^>]+>/g, "").includes("Changer de BM"));

    const chevauchements = await ouvrir("/administration/chevauchements", founder);
    verifier(
      "Chevauchements : le contact présent dans deux listes actives est listé, avec ses deux listes",
      chevauchements.statut === 200 && chevauchements.html.includes(`data-chevauchement="${contact.id}"`) && chevauchements.html.includes(`Active ${marque}`) && chevauchements.html.includes(`Autre ${marque}`),
      `Statut ${chevauchements.statut}`,
    );
    const resteLa = await db.contactDansListe.count({ where: { contactId: contact.id } });
    verifier("…et rien n'est corrigé tout seul", resteLa === 2);
    const chevauchementsBm = await ouvrir("/administration/chevauchements", manager);
    verifier("Chevauchements : introuvable pour un Business Manager", chevauchementsBm.statut === 404, `Statut ${chevauchementsBm.statut}`);

    const contactsFounder = await ouvrir("/comptes?onglet=contacts", founder);
    const contactsBm = await ouvrir("/comptes?onglet=contacts", manager);
    verifier(
      "« Répartir entre BM » dans Comptes & contacts : pour le Founder, jamais pour un Business Manager",
      contactsFounder.html.includes("data-repartir-entre-bm") && !contactsBm.html.includes("data-repartir-entre-bm"),
    );
    const appelFounder = await ouvrir(`/prospection/appel?statut=TOUS&depuis=${encodeURIComponent(new Date().toISOString())}`, founder);
    verifier("« Répartir entre BM » aussi dans le Mode appel, pour le Founder", appelFounder.html.includes("data-repartir-entre-bm"));
    const repartirFounder = await ouvrir(`/listes/repartir?q=${marque}`, founder);
    const repartirBm = await ouvrir(`/listes/repartir?q=${marque}`, manager);
    verifier(
      "la page « Répartir » s'ouvre pour le Founder, introuvable pour un Business Manager qui tape l'adresse",
      repartirFounder.statut === 200 && repartirFounder.html.includes("data-formulaire-repartition") && repartirBm.statut === 404,
      `Founder ${repartirFounder.statut}, BM ${repartirBm.statut}`,
    );
    const porteursFounder = await ouvrir("/comptes/porteurs?societe=mistral", founder);
    const porteursBm = await ouvrir("/comptes/porteurs?societe=mistral", manager);
    verifier(
      "« Porteurs des comptes » : la répartition par porteur et la réattribution pour le Founder, introuvable pour un Business Manager",
      porteursFounder.statut === 200 && porteursFounder.html.includes("data-porteur-comptes") && porteursFounder.html.includes("data-formulaire-reattribution") && porteursBm.statut === 404,
      `Founder ${porteursFounder.statut}, BM ${porteursBm.statut}`,
    );
    const comptesFounder = await ouvrir("/comptes?onglet=comptes", founder);
    const comptesBm = await ouvrir("/comptes?onglet=comptes", manager);
    verifier(
      "le lien « Porteurs des comptes » : pour le Founder, jamais pour un Business Manager",
      comptesFounder.html.includes("data-porteurs-comptes") && !comptesBm.html.includes("data-porteurs-comptes"),
    );
    const listesFounder = await ouvrir("/listes", founder);
    const listesBm = await ouvrir("/listes", manager);
    verifier(
      "« Terminer plusieurs listes » : pour le Founder, jamais pour un Business Manager",
      listesFounder.html.includes("data-terminer-en-masse") && !listesBm.html.includes("data-terminer-en-masse"),
    );
  } finally {
    // Les listes ne s'archivent pas : on les vide et on les termine. Le contact et le compte s'archivent (règle 8).
    await db.contactDansListe.deleteMany({ where: { contactId: contact.id } });
    await db.liste.updateMany({ where: { id: { in: [active.id, autre.id, terminee.id] } }, data: { termineeLe: new Date() } });
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 91. Lot « Listes par BM » 2 et 3 (16/12/2026) : « Appels Flunter de
 * l'équipe » n'existe que pour les Founders — un appel à auteur à confirmer y
 * attend, jamais compté comme un échange ; la correspondance Flunter ↔ CRM se
 * règle dans Aide à l'appel ; la fiche contact dit de quelle liste, et de quel
 * BM, venait un appel Flunter.
 */
async function lesAppelsFlunterDeLEquipe(utilisateurs: Personne[]) {
  titre("91. Flunter par BM : appels de l'équipe aux Founders, auteur à confirmer, correspondances, provenance");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true, prenom: true, nom: true },
  });
  const bm = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true, prenom: true, nom: true },
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const manager = utilisateurs.find((u) => u.id === bm?.id);
  if (!fondatrice || !bm || !founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);

  const marque = `Ondine${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: "mistral", proprietaireId: bm.id } });
  const contact = await db.contact.create({
    data: { prenom: "Appelee", nom: marque, compteId: compte.id, entite: "mistral", proprietaireId: bm.id, telephone: numeroDeControle(), societes: { create: [{ societeCode: "mistral" }] } },
  });
  const liste = await db.liste.create({ data: { nom: `Campagne ${marque}`, creeParId: fondatrice.id, proprietaireId: bm.id } });
  const appelUuid = `controle-91-${marque}`;
  const sansAuteur = await db.appelFlunterSansAuteur.create({
    data: { appelUuid, le: new Date(), dureeSecondes: 42, flunterUserNom: `Appelant ${marque}`, contactId: contact.id },
  });
  const activite = await db.activite.create({
    data: {
      type: "APPEL", sens: "SORTANT", sujet: "Appel Flunter (1 min)", dateActivite: new Date(), contactId: contact.id, compteId: compte.id,
      auteurId: bm.id, sourceExterne: "FLUNTER_APPEL", sourceExterneId: `flunter:${appelUuid}-consigne`,
    },
  });
  await db.provenanceAppelFlunter.create({ data: { activiteId: activite.id, listeId: liste.id, listeNom: liste.nom, bmId: bm.id } });
  try {
    const pageFounder = await ouvrir("/administration/appels-equipe", founder);
    const pageBm = await ouvrir("/administration/appels-equipe", manager);
    verifier(
      "« Appels Flunter de l'équipe » : le bouton de relecture pour le Founder, introuvable pour un Business Manager qui tape l'adresse",
      pageFounder.statut === 200 && pageFounder.html.includes("data-relecture-equipe") && pageBm.statut === 404,
      `Founder ${pageFounder.statut}, BM ${pageBm.statut}`,
    );
    verifier(
      "l'appel dont l'auteur n'est pas reconnu attend sa confirmation, avec son appelant Flunter et son contact",
      pageFounder.html.includes("data-appels-a-confirmer") && pageFounder.html.includes(`Appelant ${marque}`) && pageFounder.html.includes(`/contacts/${contact.id}`),
    );
    const echanges = await db.activite.count({ where: { sourceExterneId: `flunter:${appelUuid}` } });
    verifier("…et il n'est compté comme aucun échange tant que son auteur n'est pas confirmé", echanges === 0);

    const admin = await ouvrir("/administration", founder);
    const adminBm = await ouvrir("/administration", manager);
    verifier(
      "la tuile « Appels Flunter de l'équipe » : pour le Founder, jamais pour un Business Manager",
      admin.html.includes("/administration/appels-equipe") && !adminBm.html.includes("/administration/appels-equipe"),
    );
    const aide = await ouvrir("/administration/aide-appel", founder);
    verifier("Aide à l'appel règle la correspondance des utilisateurs Flunter", aide.statut === 200 && aide.html.includes("data-correspondances-flunter"), `Statut ${aide.statut}`);

    const fiche = await ouvrir(`/contacts/${contact.id}`, founder);
    const texte = fiche.html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    verifier(
      "la fiche contact dit de quelle liste et de quel BM venait l'appel Flunter",
      fiche.html.includes(`data-provenance-flunter="${activite.id}"`) && texte.includes(`Campagne ${marque}`) && texte.includes(`BM ${bm.prenom} ${bm.nom}`),
      `Statut ${fiche.statut}`,
    );
  } finally {
    await db.appelFlunterSansAuteur.update({ where: { id: sansAuteur.id }, data: { traiteLe: new Date(), ignore: true } });
    await db.activite.update({ where: { id: activite.id }, data: { archiveLe: new Date() } });
    await db.liste.update({ where: { id: liste.id }, data: { termineeLe: new Date() } });
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 96. LES RDV DE L'AGENDA OUTLOOK, À CONFIRMER (18/12/2026). Sur le poste, le
 * coupe-circuit `AGENDA_OUTLOOK` est allumé (règle 40) :
 *   · un Business Manager a la carte « Rendez-vous Outlook à confirmer » dans
 *     Ma journée ; en « voir comme », elle n'existe pas (on n'ouvre pas
 *     l'agenda de l'autre) ;
 *   · l'action de lecture, sans compte Microsoft connecté, répond « non
 *     connecté » — et « fermé » en « voir comme » ;
 *   · la confirmation d'un rendez-vous qui n'est pas dans l'agenda n'écrit
 *     RIEN (rien n'est écrit sans confirmation, et la confirmation relit
 *     l'agenda).
 * Éprouvé dans les deux sens.
 */
async function lesRdvOutlookAConfirmer(utilisateurs: Personne[]) {
  titre("96. Ma journée : les rendez-vous de l'agenda Outlook, à confirmer en P+");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const sansConnexion = await db.utilisateur.findFirst({
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, connexionMicrosoft: { is: null } },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  const bm = utilisateurs.find((u) => u.id === sansConnexion?.id);
  if (!cosmic || !bm) return verifier("un Business Manager sans compte Microsoft connecté existe", false);
  const voirComme = `; vectio-voir-comme=${bm.id}.${Date.now()}`;

  const journee = await ouvrir("/tableau-de-bord?onglet=journee", bm);
  verifier("le Business Manager a la carte des RDV Outlook", journee.statut === 200 && journee.html.includes("data-rdv-outlook="), `Statut ${journee.statut}.`);
  const enTetesCosmic = enTetesDe(cosmic, "mistral");
  const observee = await fetch(`${BASE}/tableau-de-bord?onglet=journee`, {
    headers: { ...enTetesCosmic, cookie: `${enTetesCosmic.cookie}${voirComme}` },
  });
  const htmlObserve = await observee.text();
  verifier(
    "en « voir comme », la carte n'existe pas",
    observee.status === 200 && htmlObserve.includes("data-journee-refondue") && !htmlObserve.includes("data-rdv-outlook="),
    `Statut ${observee.status}.`,
  );

  const appeler = (nom: string, corps: unknown[], qui: Personne, cookieEnPlus = "") => {
    const id = idActionServeur("src/app/journee/actions.ts", nom);
    if (!id) return null;
    const enTetes = enTetesDe(qui, "mistral");
    return fetch(`${BASE}/tableau-de-bord?onglet=journee`, {
      method: "POST",
      headers: {
        ...enTetes,
        cookie: `${enTetes.cookie}${cookieEnPlus}`,
        "next-action": id,
        accept: "text/x-component",
        "content-type": "text/plain;charset=UTF-8",
      },
      body: JSON.stringify(corps),
      redirect: "manual",
    });
  };

  const lecture = appeler("lireMesRdvOutlook", [], bm);
  if (!lecture) return verifier("l'action « lireMesRdvOutlook » est au manifeste de Next", false);
  const texte = await (await lecture).text();
  verifier("sans compte Microsoft connecté, la lecture dit « non connecté »", texte.includes("non-connecte"), texte.slice(-200));
  const lectureObservee = await (await appeler("lireMesRdvOutlook", [], cosmic, voirComme))!.text();
  verifier("en « voir comme », la lecture est fermée", lectureObservee.includes('"ferme"') && !lectureObservee.includes("non-connecte"), lectureObservee.slice(-200));

  const marque = `ecrans93-${Date.now()}`;
  const avant = await db.activite.count();
  const confirmation = appeler("confirmerRdvOutlook", [{ sourceId: marque, compteRendu: "Contrôle 93" }], bm);
  if (!confirmation) return verifier("l'action « confirmerRdvOutlook » est au manifeste de Next", false);
  const reponse = await confirmation;
  verifier(
    "confirmer un RDV absent de l'agenda n'écrit rien",
    reponse.status === 200 && (await db.activite.count({ where: { sourceExterneId: marque } })) === 0 && (await db.activite.count()) === avant,
    `Statut ${reponse.status}.`,
  );
}

/**
 * 103. LES RDV OUTLOOK ACTIONNABLES (18/12/2026). Lier, créer, ignorer, « déjà
 * consigné » : chaque geste RELIT l'agenda chez Microsoft, donc sur le poste,
 * sans compte connecté, ils ne doivent RIEN écrire — ni ligne écartée, ni
 * échange, ni email posé sur une fiche — et rien non plus en « voir comme ».
 * La page « Nouveau contact » partie d'un rendez-vous qui n'est plus à traiter
 * s'ouvre VIDE : l'adresse ne porte jamais l'email de l'invité. Les chemins
 * réussis sont éprouvés contre un faux Microsoft
 * (`tests/services/rdv-outlook-inconnus.test.ts`).
 */
async function lesRdvOutlookActionnables(utilisateurs: Personne[]) {
  titre("103. Ma journée : RDV Outlook inconnus à lier, créer ou ignorer ; reconnus à écarter");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const sansConnexion = await db.utilisateur.findFirst({
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, connexionMicrosoft: { is: null } },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  const bm = utilisateurs.find((u) => u.id === sansConnexion?.id);
  const fiche = await db.contact.findFirst({
    where: { archiveLe: null, supprimeLe: null, email: null, optOut: false },
    orderBy: ORDRE_FIXE,
    select: { id: true },
  });
  if (!cosmic || !bm || !fiche) return verifier("un Business Manager sans compte Microsoft et une fiche sans email existent", false);
  const voirComme = `; vectio-voir-comme=${bm.id}.${Date.now()}`;

  const appeler = (nom: string, corps: unknown[], qui: Personne, cookieEnPlus = "") => {
    const id = idActionServeur("src/app/journee/actions.ts", nom);
    if (!id) return null;
    const enTetes = enTetesDe(qui, "mistral");
    return fetch(`${BASE}/tableau-de-bord?onglet=journee`, {
      method: "POST",
      headers: {
        ...enTetes,
        cookie: `${enTetes.cookie}${cookieEnPlus}`,
        "next-action": id,
        accept: "text/x-component",
        "content-type": "text/plain;charset=UTF-8",
      },
      body: JSON.stringify(corps),
      redirect: "manual",
    });
  };

  const marque = `ecrans103-${Date.now()}`;
  const adresse = `invite-${Date.now()}@ecrans.test`;
  const traitesAvant = await db.rdvOutlookTraite.count();
  const activitesAvant = await db.activite.count();
  for (const [nom, corps, qui, cookie, libelle] of [
    ["ecarterRdvOutlook", [{ sourceId: marque, issue: "IGNORE" }], bm, "", "« Ignorer » un RDV absent de l'agenda"],
    ["ecarterRdvOutlook", [{ sourceId: marque, issue: "DEJA_CONSIGNE" }], bm, "", "« Déjà consigné » sur un RDV absent de l'agenda"],
    ["lierRdvOutlook", [{ sourceId: marque, adresse, contactId: fiche.id }], bm, "", "« Lier » un RDV absent de l'agenda"],
    ["ecarterRdvOutlook", [{ sourceId: marque, issue: "IGNORE" }], cosmic, voirComme, "« Ignorer » en « voir comme »"],
  ] as const) {
    const envoi = appeler(nom, [...corps], qui, cookie);
    if (!envoi) return verifier(`l'action « ${nom} » est au manifeste de Next`, false);
    const reponse = await envoi;
    const ficheApres = await db.contact.findUniqueOrThrow({ where: { id: fiche.id }, select: { email: true } });
    verifier(
      `${libelle} n'écrit rien`,
      reponse.status === 200 &&
        (await db.rdvOutlookTraite.count()) === traitesAvant &&
        (await db.activite.count()) === activitesAvant &&
        ficheApres.email === null,
      `Statut ${reponse.status}.`,
    );
  }

  const recherche = appeler("chercherContactsALier", ["ab"], cosmic, voirComme);
  if (!recherche) return verifier("l'action « chercherContactsALier » est au manifeste de Next", false);
  const texteRecherche = await (await recherche).text();
  verifier("la recherche de fiches à lier ne rend rien en « voir comme »", texteRecherche.trim().endsWith("[]"), texteRecherche.slice(-120));

  const page = await ouvrir(`/contacts/nouveau?rdvOutlook=${encodeURIComponent(marque)}&invite=0`, bm);
  verifier(
    "« Nouveau contact » parti d'un RDV qui n'est plus à traiter s'ouvre vide",
    page.statut === 200 && page.html.includes("Nouveau contact") && !page.html.includes("data-depuis-rdv-outlook"),
    `Statut ${page.statut}.`,
  );
}

/**
 * 92. VISIBILITÉ DES CONSULTANTS ET RETOUR ARRIÈRE DANS BESOIN & RT
 * (17/12/2026, décisions de Louis).
 *   · un consultant EN MISSION ne se voit que de ceux qui le suivent : un
 *     Business Manager hors de ce périmètre ne le trouve ni dans la liste ni
 *     par l'adresse de sa fiche ; le Founder le voit ;
 *   · un consultant DISPONIBLE se voit de tous ;
 *   · chaque ligne dit à qui il est rattaché (« Suivi par … ») ;
 *   · une carte en RT offre le retour arrière ; l'action ramène RT → Shooté,
 *     et R+ → RT après l'annulation de la mission « à démarrer » ;
 *   · un D+ le verrouille : l'action refuse, rien ne bouge.
 * Éprouvé dans les deux sens.
 */
async function laVisibiliteDesConsultantsEtLeRetourArriere(utilisateurs: Personne[]) {
  titre("92. Consultants : en mission, visibles de ceux qui les suivent ; Besoin & RT : retour arrière, verrouillé par le D+");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const bm = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true },
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const manager = utilisateurs.find((u) => u.id === bm?.id);
  if (!founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);

  const marque = `Visib${Date.now().toString(36)}`;
  const maintenant = new Date();
  const personne = (nom: string, proprietaireId: string) =>
    db.candidat.create({
      data: { prenom: "Conso", nom, proprietaireId, statut: "CONSULTANT", source: "SAISIE_MANUELLE", cleNom: cleNom("Conso", nom), entite: "mistral" },
      select: { id: true },
    });
  // Partie A : deux consultants suivis par la fondatrice, l'un en mission chez
  // elle, l'autre disponible. Le Business Manager n'est pas dans sa ligne.
  const compteA = await db.compte.create({ data: { nom: `Client ${marque}`, entite: "mistral", proprietaireId: founder.id } });
  const besoinA = await db.besoin.create({ data: { titre: `Mission ${marque}`, compteId: compteA.id, entite: "mistral", proprietaireId: founder.id, statut: "D_PLUS" } });
  const pris = await personne(`Pris${marque}`, founder.id);
  const libre = await personne(`Libre${marque}`, founder.id);
  const missionA = await db.mission.create({
    data: {
      candidatId: pris.id, compteId: compteA.id, besoinId: besoinA.id, proprietaireId: founder.id, entite: "mistral",
      tjmVendu: 600, demarragePrevuLe: new Date("2026-11-02T00:00:00"), demarrageReelLe: new Date("2026-11-02T00:00:00"),
      finPrevueLe: new Date("2027-11-02T00:00:00"), statut: "EN_COURS",
    },
  });

  // Partie B : un besoin du Business Manager, un candidat en RT, un autre en
  // R+ (mission « à démarrer »), un troisième en R+ DÉMARRÉ.
  const compteB = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: "mistral", proprietaireId: manager.id } });
  const besoinB = await db.besoin.create({ data: { titre: `Retour ${marque}`, compteId: compteB.id, entite: "mistral", proprietaireId: manager.id, statut: "RT" } });
  const besoinD = await db.besoin.create({ data: { titre: `Demarre ${marque}`, compteId: compteB.id, entite: "mistral", proprietaireId: manager.id, statut: "D_PLUS" } });
  const enRt = await personne(`Rt${marque}`, manager.id);
  const enRPlus = await personne(`Rplus${marque}`, manager.id);
  const demarre = await personne(`Dplus${marque}`, manager.id);
  const posRt = await db.positionnement.create({ data: { besoinId: besoinB.id, candidatId: enRt.id, proprietaireId: manager.id, etape: "RT", rtLe: maintenant } });
  const posRPlus = await db.positionnement.create({
    data: { besoinId: besoinB.id, candidatId: enRPlus.id, proprietaireId: manager.id, etape: "R_PLUS", rtLe: maintenant, rPlusLe: maintenant, tjmVendu: 600 },
  });
  const missionRPlus = await db.mission.create({
    data: {
      candidatId: enRPlus.id, compteId: compteB.id, besoinId: besoinB.id, positionnementId: posRPlus.id, proprietaireId: manager.id, entite: "mistral",
      tjmVendu: 600, demarragePrevuLe: new Date("2027-02-01T00:00:00"), statut: "A_DEMARRER",
    },
  });
  const posD = await db.positionnement.create({
    data: { besoinId: besoinD.id, candidatId: demarre.id, proprietaireId: manager.id, etape: "R_PLUS", rtLe: maintenant, rPlusLe: maintenant, tjmVendu: 600 },
  });
  const missionD = await db.mission.create({
    data: {
      candidatId: demarre.id, compteId: compteB.id, besoinId: besoinD.id, positionnementId: posD.id, proprietaireId: manager.id, entite: "mistral",
      tjmVendu: 600, demarragePrevuLe: new Date("2026-11-02T00:00:00"), demarrageReelLe: new Date("2026-11-02T00:00:00"), statut: "EN_COURS",
    },
  });
  try {
    const pourLeBm = await ouvrir("/consultants", manager);
    verifier(
      "un Business Manager hors de sa ligne ne voit pas le consultant EN MISSION de la fondatrice",
      pourLeBm.statut === 200 && !pourLeBm.html.includes(`data-rattachement-consultant="${pris.id}"`),
      `Statut ${pourLeBm.statut}.`,
    );
    verifier(
      "… mais voit le consultant DISPONIBLE, avec son rattachement (« Suivi par »)",
      pourLeBm.html.includes(`data-rattachement-consultant="${libre.id}"`) && pourLeBm.texte.includes(`Suivi par ${founder.prenom} ${founder.nom}`),
    );
    const ficheCachee = await ouvrir(`/consultants/${pris.id}`, manager);
    verifier("… et l'adresse de la fiche cachée répond « introuvable »", ficheCachee.statut === 404, `Statut ${ficheCachee.statut}.`);
    const pourLaFondatrice = await ouvrir("/consultants", founder);
    verifier(
      "la fondatrice, qui le suit, le voit dans la liste, rattachement compris",
      pourLaFondatrice.html.includes(`data-rattachement-consultant="${pris.id}"`),
    );
    const effectifDe = (html: string) => /data-effectif-consultants="([^"]+)"/.exec(html)?.[1] ?? null;
    verifier(
      "les chiffres du haut (consultants, en mission, intercontrat, taux) sont les mêmes pour le BM et la fondatrice",
      effectifDe(pourLeBm.html) !== null && effectifDe(pourLeBm.html) === effectifDe(pourLaFondatrice.html),
      `BM ${effectifDe(pourLeBm.html)}, fondatrice ${effectifDe(pourLaFondatrice.html)}.`,
    );
    const ficheVue = await ouvrir(`/consultants/${pris.id}`, founder);
    verifier("… et ouvre sa fiche, qui dit qui le suit", ficheVue.statut === 200 && ficheVue.html.includes(`data-rattachement-consultant="${pris.id}"`), `Statut ${ficheVue.statut}.`);

    const tableau = await ouvrir("/besoins?bm=tous", manager);
    verifier(
      "Besoin & RT : la carte en RT offre le retour arrière, la carte démarrée (D+) non",
      tableau.statut === 200 && tableau.html.includes(`data-retour-arriere="${besoinB.id}"`) && !tableau.html.includes(`data-retour-arriere="${besoinD.id}"`),
      `Statut ${tableau.statut}.`,
    );

    const idEtape = idActionServeur("src/app/positionnements/actions.ts", "changerEtapePositionnement");
    const idAnnuler = idActionServeur("src/app/missions/actions.ts", "annuler");
    if (!idEtape || !idAnnuler) return verifier("les actions « changerEtapePositionnement » et « annuler » sont au manifeste de Next", false);
    const etape = (positionnementId: string, cible: string) =>
      fetch(`${BASE}/besoins`, {
        method: "POST",
        headers: { ...enTetesDe(manager, "mistral"), "next-action": idEtape, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([positionnementId, cible]),
        redirect: "manual",
      });
    const etapeDe = async (id: string) => (await db.positionnement.findUniqueOrThrow({ where: { id }, select: { etape: true } })).etape;

    // D+ d'abord : le retour est refusé, rien ne bouge.
    await etape(posD.id, "RT");
    const missionDApres = await db.mission.findUniqueOrThrow({ where: { id: missionD.id }, select: { statut: true } });
    verifier(
      "après un D+, le retour R+ → RT est refusé : le candidat reste en R+, la mission en cours",
      (await etapeDe(posD.id)) === "R_PLUS" && missionDApres.statut === "EN_COURS",
      `Étape ${await etapeDe(posD.id)}, mission ${missionDApres.statut}.`,
    );

    // RT → Shooté.
    const reponse = await etape(posRt.id, "SHOOTE");
    verifier("l'action ramène un RT au simple CV envoyé", reponse.status === 200 && (await etapeDe(posRt.id)) === "SHOOTE", `Statut ${reponse.status}, étape ${await etapeDe(posRt.id)}.`);

    // R+ → RT : sans annuler la mission d'abord, refusé ; après, accepté.
    await etape(posRPlus.id, "RT");
    verifier("tant que la mission « à démarrer » vit, le retour R+ → RT est refusé", (await etapeDe(posRPlus.id)) === "R_PLUS");
    // Le mauvais clic se défait avec son motif (17/12/2026).
    const corps = new FormData();
    corps.append("_1_motifAnnulation", "ERREUR_SAISIE");
    corps.append("0", JSON.stringify([missionRPlus.id, "$K1"]));
    await fetch(`${BASE}/besoins`, {
      method: "POST",
      headers: { ...enTetesDe(manager, "mistral"), "next-action": idAnnuler, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    await etape(posRPlus.id, "RT");
    const [missionApres, besoinApres, trace] = await Promise.all([
      db.mission.findUniqueOrThrow({ where: { id: missionRPlus.id }, select: { statut: true, motifAnnulation: true } }),
      db.besoin.findUniqueOrThrow({ where: { id: besoinB.id }, select: { statut: true } }),
      db.journalModification.count({ where: { objet: "POSITIONNEMENT", objetId: posRPlus.id, champ: "etape", ancienneValeur: "R_PLUS", nouvelleValeur: "RT" } }),
    ]);
    verifier(
      "mission annulée pour « Erreur de saisie », le candidat revient en RT, le besoin est recalculé et le retour journalisé",
      missionApres.statut === "ANNULEE_AVANT_DEMARRAGE" && missionApres.motifAnnulation === "ERREUR_SAISIE" && (await etapeDe(posRPlus.id)) === "RT" && besoinApres.statut === "RT" && trace === 1,
      `Mission ${missionApres.statut} (${missionApres.motifAnnulation}), étape ${await etapeDe(posRPlus.id)}, besoin ${besoinApres.statut}, journal ${trace}.`,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    const fin = new Date();
    await db.mission.updateMany({ where: { id: { in: [missionA.id, missionRPlus.id, missionD.id] } }, data: { archiveLe: fin } });
    await db.positionnement.updateMany({ where: { id: { in: [posRt.id, posRPlus.id, posD.id] } }, data: { archiveLe: fin } });
    await db.besoin.updateMany({ where: { id: { in: [besoinA.id, besoinB.id, besoinD.id] } }, data: { archiveLe: fin } });
    await db.candidat.updateMany({ where: { id: { in: [pris.id, libre.id, enRt.id, enRPlus.id, demarre.id] } }, data: { archiveLe: fin } });
    await db.compte.updateMany({ where: { id: { in: [compteA.id, compteB.id] } }, data: { archiveLe: fin } });
  }
}

/**
 * 93. BONUS / MALUS MANUEL D'UN CHALLENGE (18/12/2026). Un challenge public,
 * deux participants, un bonus « RDV physique » : un PARTICIPANT voit la ligne
 * et son motif, et son total compte le bonus ; seul qui gère les challenges
 * voit « Ajouter un bonus / malus ». Le challenge est archivé ensuite.
 * Éprouvé dans les deux sens.
 */
async function lesBonusEtMalusDeChallenge(utilisateurs: Personne[]) {
  titre("93. Challenge : bonus et malus manuels, visibles de tous les participants, ajoutés par qui gère");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const bms = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true },
    take: 2,
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const [a, b] = bms.map((bm) => utilisateurs.find((u) => u.id === bm.id));
  if (!founder || !a || !b) return verifier("un COSMIC FOUNDER et deux Business Managers MISTRAL existent", false);

  const motif = `RDV physique ${Date.now().toString(36)}`;
  const challenge = await db.challenge.create({
    data: {
      nom: `Challenge bonus ${Date.now().toString(36)}`,
      creeParId: founder.id,
      entite: "mistral",
      visibilite: "PUBLIC",
      mode: "INDIVIDUEL",
      periodeType: "DEPUIS_DEBUT",
      periodeDebut: "2026-01-01",
      indicateurs: { create: [{ indicateur: "RT", points: 1 }] },
      participants: { create: [{ utilisateurId: a.id }, { utilisateurId: b.id }] },
    },
  });
  try {
    const avant = await ouvrir(`/challenges/${challenge.id}`, b);
    const totalDe = (html: string) => {
      const valeur = new RegExp(`data-total-challenge="${a.id}"[^>]*>([^<]+)<`).exec(html.replace(/<!-- -->/g, ""));
      return valeur ? Number(valeur[1].replace(/[^\d-]/g, "")) : null;
    };
    const totalAvant = totalDe(avant.html);
    await db.ajustementChallenge.create({ data: { challengeId: challenge.id, utilisateurId: a.id, points: 7, motif, creeParId: founder.id } });

    const pourB = await ouvrir(`/challenges/${challenge.id}`, b);
    verifier(
      "un autre participant voit le bonus et son motif",
      pourB.statut === 200 && pourB.html.includes("data-ajustements-challenge") && pourB.texte.includes(motif),
      `Statut ${pourB.statut}.`,
    );
    verifier(
      "le total du participant compte le bonus (+7)",
      totalAvant !== null && totalDe(pourB.html) === totalAvant + 7,
      `Avant ${totalAvant}, après ${totalDe(pourB.html)}.`,
    );
    verifier("un participant ne voit pas « Ajouter un bonus / malus »", !pourB.html.includes("data-ajouter-ajustement"));
    const pourFounder = await ouvrir(`/challenges/${challenge.id}`, founder);
    verifier("qui gère les challenges voit « Ajouter un bonus / malus »", pourFounder.html.includes("data-ajouter-ajustement"));
  } finally {
    await db.challenge.update({ where: { id: challenge.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 104. ÉDITER UN CHALLENGE EN COURS (18/12/2026). Sur un challenge EN COURS,
 * qui gère les challenges voit « Modifier », qui ouvre le formulaire
 * PRÉ-REMPLI ; un participant ne le voit pas. La VRAIE action ajoute un
 * Business Manager : il apparaît au classement, et le journal le dit. Sur un
 * challenge CLÔTURÉ, ni « Modifier » ni formulaire (retour au classement), et
 * l'action ne change rien. Éprouvé dans les deux sens.
 */
async function lEditionDUnChallengeEnCours(utilisateurs: Personne[]) {
  titre("104. Challenge : « Modifier » un challenge en cours, jamais un challenge clôturé");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const bms = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true },
    take: 2,
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const [a, b] = bms.map((bm) => utilisateurs.find((u) => u.id === bm.id));
  if (!founder || !a || !b) return verifier("un COSMIC FOUNDER et deux Business Managers MISTRAL existent", false);
  const idAction = idActionServeur("src/app/challenges/actions.ts", "modifierChallengeAction");
  if (!idAction) return verifier("l'action « modifierChallengeAction » est au manifeste de Next", false);

  const marque = Date.now().toString(36);
  const creer = (nom: string, clotureLe: Date | null) =>
    db.challenge.create({
      data: {
        nom,
        creeParId: founder.id,
        entite: "mistral",
        visibilite: "PUBLIC",
        mode: "INDIVIDUEL",
        periodeType: "DEPUIS_DEBUT",
        periodeDebut: "2026-01-01",
        clotureLe,
        indicateurs: { create: [{ indicateur: "RT", points: 1 }] },
        participants: { create: [{ utilisateurId: a.id }] },
      },
    });
  const enCours = await creer(`En cours ${marque}`, null);
  const clos = await creer(`Clos ${marque}`, new Date("2026-06-30T20:00:00Z"));

  // `modifierChallengeAction(id, etatPrecedent, donnees)` : l'identifiant lié,
  // l'état précédent (null), puis le FormData en « $K1 », champs préfixés « _1_ ».
  const modifier = async (id: string, participants: string[]) => {
    const corps = new FormData();
    const champs: [string, string][] = [
      ["nom", `En cours ${marque}`],
      ["visibilite", "PUBLIC"],
      ["mode", "INDIVIDUEL"],
      ["periodeType", "DEPUIS_DEBUT"],
      ["periodeDebut", "2026-01-01"],
      ["ind_RT", "on"],
      ["pts_RT", "1"],
      ...participants.map((p): [string, string] => ["utilisateurIds", p]),
    ];
    for (const [cle, valeur] of champs) corps.append(`_1_${cle}`, valeur);
    corps.append("0", JSON.stringify([id, null, "$K1"]));
    const reponse = await fetch(`${BASE}/challenges/${id}/modifier`, {
      method: "POST",
      headers: { ...enTetesDe(founder, "mistral"), "next-action": idAction, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    return reponse.status;
  };
  const participantsDe = async (id: string) =>
    (await db.challengeParticipant.findMany({ where: { challengeId: id }, orderBy: { utilisateurId: "asc" }, select: { utilisateurId: true } })).map(
      (p) => p.utilisateurId,
    );

  try {
    const pourFounder = await ouvrir(`/challenges/${enCours.id}`, founder);
    verifier("sur un challenge en cours, qui gère voit « Modifier »", pourFounder.statut === 200 && pourFounder.html.includes("data-modifier-challenge"), `Statut ${pourFounder.statut}.`);
    const pourParticipant = await ouvrir(`/challenges/${enCours.id}`, a);
    verifier("un participant ne voit pas « Modifier »", pourParticipant.statut === 200 && !pourParticipant.html.includes("data-modifier-challenge"), `Statut ${pourParticipant.statut}.`);

    const formulaire = await ouvrir(`/challenges/${enCours.id}/modifier`, founder);
    verifier(
      "« Modifier » ouvre le formulaire PRÉ-REMPLI",
      formulaire.statut === 200 && formulaire.html.includes(`value="En cours ${marque}"`) && formulaire.html.includes(`value="${a.id}"`) && formulaire.texte.includes("Enregistrer les modifications"),
      `Statut ${formulaire.statut}.`,
    );

    const statut = await modifier(enCours.id, [a.id, b.id]);
    const apres = await ouvrir(`/challenges/${enCours.id}`, founder);
    const journalise = await db.journalModification.count({ where: { objet: "CHALLENGE", objetId: enCours.id, champ: "participants" } });
    verifier(
      "ajouter un Business Manager le fait apparaître au classement, au journal",
      statut === 200 && (await participantsDe(enCours.id)).length === 2 && apres.html.includes(`data-total-challenge="${b.id}"`) && journalise === 1,
      `Statut ${statut}, participants ${(await participantsDe(enCours.id)).length}, journal ${journalise}.`,
    );
    await modifier(enCours.id, [b.id]);
    const retire = await ouvrir(`/challenges/${enCours.id}`, founder);
    verifier("en retirer un le fait disparaître du classement", !retire.html.includes(`data-total-challenge="${a.id}"`) && retire.html.includes(`data-total-challenge="${b.id}"`));

    const closPage = await ouvrir(`/challenges/${clos.id}`, founder);
    verifier("un challenge clôturé n'offre pas « Modifier »", closPage.statut === 200 && !closPage.html.includes("data-modifier-challenge"), `Statut ${closPage.statut}.`);
    const closFormulaire = await fetch(`${BASE}/challenges/${clos.id}/modifier`, { headers: enTetesDe(founder, "mistral"), redirect: "manual" });
    verifier("son formulaire ramène au classement", [303, 307, 308].includes(closFormulaire.status) || (closFormulaire.status === 200 && !(await closFormulaire.text()).includes("Enregistrer les modifications")), `Statut ${closFormulaire.status}.`);
    await modifier(clos.id, [a.id, b.id]);
    verifier("l'action ne change rien à un challenge clôturé", (await participantsDe(clos.id)).join() === a.id);
  } finally {
    await db.challenge.updateMany({ where: { id: { in: [enCours.id, clos.id] } }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 105. LES MISSIONS DU GROUPE (18/12/2026, décision de Louis). Une mission EN
 * COURS de CONSULTING, montée ici avec un TJM et un coût reconnaissables, se
 * lit par un Business Manager rattaché à MISTRAL SEULEMENT : sur Missions, le
 * nombre par société et une ligne résumée (client, consultant), sans lien vers
 * sa fiche ; sur Consultants, « en mission chez <client> ». Jamais son TJM, son
 * coût ni ses dates ; sa fiche reste « introuvable ». Le BM CONSULTING qui la
 * porte la voit en détail, avec son lien. Éprouvé dans les deux sens.
 */
/**
 * Les compteurs de missions EN TÊTE de la page Missions : ceux du bloc de
 * tuiles, lus SEULEMENT avant la liste « Toutes les missions » — un compteur
 * plus bas n'est pas en tête. « mes » est la tuile de ses propres missions.
 */
function compteursEnTete(html: string): Map<string, number> {
  const debut = html.indexOf("data-compteurs-missions");
  const fin = html.indexOf("Toutes les missions", debut);
  const lus = new Map<string, number>();
  if (debut < 0 || fin < 0) return lus;
  const bloc = html.slice(debut, fin);
  for (const m of bloc.matchAll(/data-compteur-missions="([^"]+)"[^>]*data-compteur-valeur="(\d+)"/g)) lus.set(m[1], Number(m[2]));
  const mes = /data-export-chiffre="Missions en cours"[^>]*data-export-valeur="(\d+)"/.exec(bloc);
  if (mes) lus.set("mes", Number(mes[1]));
  return lus;
}

async function lesMissionsDuGroupe(utilisateurs: Personne[]) {
  titre("105. Missions : l'existence se voit dans tout le groupe, le détail reste au rattachement");
  const seulement = (code: string) =>
    db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: {
        actif: true,
        anonymiseLe: null,
        habilitation: { code: "MANAGER" },
        societes: { some: { societeCode: code }, none: { societeCode: { not: code } } },
      },
      select: { id: true },
    });
  const [cMistral, cConsulting] = await Promise.all([seulement("mistral"), seulement("consulting")]);
  const bmMistral = utilisateurs.find((u) => u.id === cMistral?.id);
  const bmConsulting = utilisateurs.find((u) => u.id === cConsulting?.id);
  if (!bmMistral || !bmConsulting) return verifier("un Business Manager MISTRAL seul et un CONSULTING seul existent", false);

  const marque = Date.now().toString(36);
  const client = `Atlas${marque}`;
  const nom = `Diop${marque}`;
  const compte = await db.compte.create({ data: { nom: client, entite: "consulting", proprietaireId: bmConsulting.id } });
  const besoin = await db.besoin.create({
    data: { titre: `Architecte ${marque}`, compteId: compte.id, entite: "consulting", proprietaireId: bmConsulting.id },
  });
  const candidat = await db.candidat.create({
    data: { prenom: "Awa", nom, cleNom: cleNom("Awa", nom), statut: "CONSULTANT", source: "SAISIE_MANUELLE", proprietaireId: bmConsulting.id, entite: "consulting" },
  });
  const mission = await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: bmConsulting.id,
      entite: "consulting",
      statut: "EN_COURS",
      tjmVendu: 7_531,
      coutJournalier: 5_317,
      demarragePrevuLe: new Date("2026-03-04T00:00:00"),
      demarrageReelLe: new Date("2026-03-04T00:00:00"),
      finPrevueLe: new Date("2027-05-06T00:00:00"),
    },
  });
  try {
    const missions = await ouvrir("/missions", bmMistral);
    const ligne = /<tr[^>]*data-mission-ailleurs="consulting"[^>]*>([\s\S]*?)<\/tr>/g;
    const lignes = [...missions.html.matchAll(ligne)].map((m) => m[1]).filter((html) => html.includes(client));
    verifier(
      "Missions : un BM MISTRAL voit le nombre des missions CONSULTING",
      missions.statut === 200 && (compteursEnTete(missions.html).get("consulting") ?? 0) >= 1,
      `Statut ${missions.statut}.`,
    );
    verifier("… et la ligne résumée (client, consultant)", lignes.length === 1 && lignes[0].includes(nom), `${lignes.length} ligne(s).`);
    verifier("… sans lien vers la fiche, ni TJM, ni coût, ni date", lignes.length === 1 && !lignes[0].includes("href") && !/7[\s\u202f]?531|5[\s\u202f]?317|04\/03\/2026|06\/05\/2027/.test(lignes[0]) && !missions.html.includes(`/missions/${mission.id}`));
    const fiche = await ouvrir(`/missions/${mission.id}`, bmMistral);
    verifier("sa fiche reste introuvable pour lui", fiche.statut === 404 || !fiche.html.includes(nom), `Statut ${fiche.statut}.`);

    const consultants = await ouvrir("/consultants", bmMistral);
    verifier(
      "Consultants : « en mission chez <client> », sans lien vers la fiche",
      consultants.statut === 200 && new RegExp(`en mission chez\\s*${client}`).test(consultants.texte) && !consultants.html.includes(`/consultants/${candidat.id}`),
      `Statut ${consultants.statut}.`,
    );

    const porteur = await ouvrir("/missions", bmConsulting);
    verifier(
      "le BM CONSULTING la lit en détail, avec son lien et son TJM, pas en résumé",
      porteur.html.includes(`/missions/${mission.id}`) && /7[\s\u202f]?531/.test(porteur.texte) && ![...porteur.html.matchAll(ligne)].some((m) => m[1].includes(client)),
    );

    // EN TÊTE DE PAGE (décision de Louis du 19/12/2026) : ses missions, le
    // groupe et CHAQUE société en tuiles, AVANT la liste — donc sans faire
    // défiler, même sous l'état vide « Aucune mission » —, pour tout le monde
    // et quel que soit le filtre. Le groupe est la somme de ses sociétés.
    const enTeteJuste = (html: string) => {
      const c = compteursEnTete(html);
      return (
        c.has("mes") && c.has("mistral") && (c.get("consulting") ?? 0) >= 1 &&
        c.get("groupe") === (c.get("mistral") ?? 0) + (c.get("consulting") ?? 0)
      );
    };
    for (const filtre of ["", "?statut=A_DEMARRER", "?statut=TERMINEE&portee=groupe", "?portee=groupe"]) {
      const page = await ouvrir(`/missions${filtre}`, bmMistral);
      verifier(`en tête de Missions, un BM MISTRAL lit ses missions, le groupe, Mistral et Consulting (${filtre || "sans filtre"})`, page.statut === 200 && enTeteJuste(page.html), `Statut ${page.statut} ; ${JSON.stringify([...compteursEnTete(page.html)])}.`);
    }
    const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
    if (!fondateur) return verifier("un COSMIC FOUNDER existe, pour le « voir comme »", false);
    const pageFondateur = await ouvrir("/missions", fondateur);
    verifier("… le Founder lit les mêmes compteurs en tête", pageFondateur.statut === 200 && enTeteJuste(pageFondateur.html));

    // Un BM SANS AUCUNE mission (« Aucune mission » à l'écran), en « voir
    // comme » : le compteur de l'autre société est quand même en tête.
    const sansMission = await db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, missionsPortees: { none: {} }, equipe: { none: {} }, societes: { some: { societeCode: "mistral" } } },
      select: { id: true },
    });
    if (!sansMission) return verifier("un Business Manager sans aucune mission existe", false);
    for (const entite of ["mistral", "consulting"]) {
      const enTetes = enTetesDe(fondateur, entite);
      const reponse = await fetch(`${BASE}/missions?portee=groupe`, {
        headers: { ...enTetes, cookie: `${enTetes.cookie}; vectio-voir-comme=${sansMission.id}.${Date.now()}` },
        redirect: "manual",
      });
      const html = await reponse.text();
      verifier(
        `… un BM sans mission, en « voir comme » (entité ${entite}), lit « Aucune mission » ET les compteurs du groupe en tête`,
        reponse.status === 200 && html.includes("Vous voyez le CRM avec les yeux") && html.includes("Aucune mission") && enTeteJuste(html) && compteursEnTete(html).get("mes") === 0,
        `Statut ${reponse.status} ; ${JSON.stringify([...compteursEnTete(html)])}.`,
      );
    }
  } finally {
    await db.mission.update({ where: { id: mission.id }, data: { archiveLe: new Date(), archiveParId: bmConsulting.id } });
  }
}

/**
 * 106. LE TAUX D'INTERCONTRAT (19/12/2026, décision de Louis). Sur la page
 * Consultants, un Business Manager MISTRAL seul et une Business Manager
 * CONSULTING seule lisent chacun leur taux en %, et LE MÊME taux du groupe et
 * de chaque société — un agrégat, pas la somme de ce qu'ils voient. Le taux
 * du groupe est celui des chiffres du haut (un seul calcul). Chaque taux est
 * en danger SI ET SEULEMENT SI il dépasse 15 %, et la carte ne porte aucun
 * montant. Des invariants, jamais une valeur de la démo.
 */
async function leTauxDIntercontrat(utilisateurs: Personne[]) {
  titre("106. Consultants : le taux d'intercontrat en %, le sien, le groupe et par société");
  const seulement = (code: string) =>
    db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: {
        actif: true,
        anonymiseLe: null,
        habilitation: { code: "MANAGER" },
        societes: { some: { societeCode: code }, none: { societeCode: { not: code } } },
      },
      select: { id: true },
    });
  const [a, b] = await Promise.all([seulement("mistral"), seulement("consulting")]);
  const bmMistral = utilisateurs.find((u) => u.id === a?.id);
  const bmConsulting = utilisateurs.find((u) => u.id === b?.id);
  if (!bmMistral || !bmConsulting) return verifier("un Business Manager MISTRAL seul et un CONSULTING seul existent", false);

  type Taux = { cle: string; ton: string; valeur: number | null };
  const lire = (html: string): Taux[] =>
    [...html.replace(/<!-- -->/g, "").matchAll(/<span[^>]*data-taux-intercontrat="([^"]+)"[^>]*data-ton="([^"]+)"[^>]*>([^<]*)<\/span>/g)].map((m) => ({
      cle: m[1],
      ton: m[2],
      valeur: /\d+/.test(m[3]) ? Number(m[3].replace(/[^\d]/g, "")) : null,
    }));
  const [pageA, pageB] = await Promise.all([ouvrir("/consultants", bmMistral), ouvrir("/consultants", bmConsulting)]);
  const tauxA = lire(pageA.html);
  const tauxB = lire(pageB.html);
  const cles = (taux: Taux[]) => taux.map((t) => t.cle).join(",");
  verifier(
    "le BM voit son taux, celui du groupe et de chaque société",
    pageA.statut === 200 && ["soi", "groupe", "mistral", "consulting"].every((cle) => tauxA.some((t) => t.cle === cle)),
    `Statut ${pageA.statut}, cases ${cles(tauxA)}.`,
  );
  verifier("chaque taux s'écrit en %", /data-taux-intercontrat="groupe"[^>]*>[^<]*%/.test(pageA.html.replace(/<!-- -->/g, "")));
  const horsSoi = (taux: Taux[]) => JSON.stringify(taux.filter((t) => t.cle !== "soi"));
  verifier("groupe et sociétés : les mêmes pour deux BM de sociétés différentes", horsSoi(tauxA) === horsSoi(tauxB), `${horsSoi(tauxA)} / ${horsSoi(tauxB)}`);
  const effectif = /data-effectif-consultants="[^"]*·(\d+)"/.exec(pageA.html)?.[1];
  const groupe = tauxA.find((t) => t.cle === "groupe");
  verifier(
    "le taux du groupe est celui des chiffres du haut : un seul calcul",
    groupe !== undefined && (groupe.valeur === null || String(groupe.valeur) === effectif),
    `Carte ${groupe?.valeur}, chiffres ${effectif}.`,
  );
  const coherent = [...tauxA, ...tauxB].every((t) => (t.valeur !== null && t.valeur > 15 ? t.ton === "danger" : t.ton === "neutre"));
  verifier("chaque taux est en danger si et seulement s'il dépasse 15 %", coherent, JSON.stringify(tauxA));
  const carte = /data-export-chiffre="Taux d&#x27;intercontrat"[\s\S]*?<\/a>/.exec(pageA.html)?.[0] ?? "";
  verifier("la carte ne porte aucun montant", carte.length > 0 && !carte.includes("€"), `${carte.length} caractères lus.`);
}

/**
 * 107. UN SEUL TAUX D'INTERCONTRAT (19/12/2026, règle 21). Pour une même
 * personne et un même périmètre — un responsable qui a une équipe, puis le
 * COSMIC FOUNDER, en portée « groupe » —, la tuile « Intercontrat » du tableau
 * de bord et la carte « Toi » de la page Consultants disent le MÊME taux, et
 * le même nombre de salariés. Des invariants, jamais une valeur de la démo.
 */
async function unSeulTauxDIntercontrat(utilisateurs: Personne[]) {
  titre("107. Un seul taux d'intercontrat : la tuile du tableau de bord = la carte Consultants");
  const [fondatrice, responsable] = await Promise.all([
    db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
      select: { id: true },
    }),
    db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: {
        actif: true,
        anonymiseLe: null,
        habilitation: { code: { not: "COSMIC_FOUNDER" }, permissions: { some: { permission: "PLACEMENT_VOIR" } } },
        equipe: { some: { actif: true } },
      },
      select: { id: true },
    }),
  ]);
  const personnes = [responsable, fondatrice].map((p) => utilisateurs.find((u) => u.id === p?.id)).filter((p): p is Personne => p !== undefined);
  if (personnes.length === 0) return verifier("un responsable avec une équipe ou un COSMIC FOUNDER existe", false);

  for (const personne of personnes) {
    const [tableau, consultants] = await Promise.all([
      ouvrir("/tableau-de-bord?onglet=activite&portee=groupe", personne),
      ouvrir("/consultants", personne),
    ]);
    const tuile = /data-export-chiffre="Intercontrat"[^>]*data-export-precision="(\d+) % des (\d+) salariés"/.exec(tableau.html);
    const carte = /data-taux-intercontrat="soi"[^>]*title="\d+ salarié\(s\) sans mission sur (\d+)"[^>]*>([^<]*)</.exec(consultants.html.replace(/<!-- -->/g, ""));
    const tauxCarte = carte ? (/\d+/.test(carte[2]) ? carte[2].replace(/[^\d]/g, "") : "0") : null;
    verifier(
      `${personne.prenom} : la tuile et la carte disent le même taux et le même nombre de salariés`,
      tuile !== null && carte !== null && tuile[1] === tauxCarte && tuile[2] === carte[1],
      `Tuile ${tuile?.[1]} % / ${tuile?.[2]}, carte ${tauxCarte} % / ${carte?.[1]} (statuts ${tableau.statut}, ${consultants.statut}).`,
    );
  }
}

/**
 * 108. RH : DATE D'ENTRÉE FUTURE, ET PAS DE BILAN SANS ELLE (19/12/2026). Sur
 * le dossier RH d'un collaborateur, le champ « date d'entrée » n'a plus de
 * borne `max` (une arrivée prévue s'enregistre) ; sans date d'entrée, la page
 * ne propose aucun « Ouvrir le bilan » ; avec une date ancienne et sans bilan
 * de la campagne, elle le propose. La date du collaborateur est rendue telle
 * qu'elle était. Éprouvé dans les deux sens.
 */
async function laDateDEntreeRh(utilisateurs: Personne[]) {
  titre("108. RH : date d'entrée future permise, aucun bilan réclamé sans date d'entrée");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const campagne = new Date().getMonth() === 11 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const cible = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: {
      actif: true,
      anonymiseLe: null,
      rhNonConcerneMotif: null,
      id: { not: fondatrice?.id },
      bilansRecus: { none: { annee: campagne } },
    },
    select: { id: true, entreeLe: true },
  });
  if (!founder || !cible) return verifier("un COSMIC FOUNDER et un collaborateur concerné sans bilan de la campagne existent", false);

  const chemin = `/rh/collaborateurs/${cible.id}`;
  try {
    await db.utilisateur.update({ where: { id: cible.id }, data: { entreeLe: null } });
    const sansDate = await ouvrir(chemin, founder);
    const champ = /<input[^>]*id="entreeLe"[^>]*>/.exec(sansDate.html)?.[0] ?? "";
    verifier("le champ « date d'entrée » existe et n'a pas de borne max", champ !== "" && !/\smax=/.test(champ), `Champ : ${champ || "absent"} (statut ${sansDate.statut}).`);
    verifier("sans date d'entrée, la page ne propose aucun bilan", sansDate.statut === 200 && !sansDate.texte.includes("Ouvrir le bilan"), `Statut ${sansDate.statut}.`);
    verifier("sans date d'entrée, la page demande la date", sansDate.texte.includes("la date d") && sansDate.texte.includes("manque pour le calculer"));

    await db.utilisateur.update({ where: { id: cible.id }, data: { entreeLe: new Date(2020, 0, 6) } });
    const avecDate = await ouvrir(chemin, founder);
    if (campagne >= 2026) {
      verifier(`avec une date d'entrée ancienne, « Ouvrir le bilan ${campagne} » revient`, avecDate.texte.replace(/\s+/g, " ").includes(`Ouvrir le bilan ${campagne}`), `Statut ${avecDate.statut}.`);
    }
  } finally {
    await db.utilisateur.update({ where: { id: cible.id }, data: { entreeLe: cible.entreeLe } });
  }
}

/**
 * 109. « CONSIGNER LE P+ » D'UN RDV OUTLOOK : LE FORMULAIRE SIMPLE (19/12/2026).
 * Sans compte Microsoft sur le poste, aucun rendez-vous de l'agenda ne
 * s'affiche, donc le formulaire ne s'ouvre pas ici : on lit le code que Ma
 * journée ENVOIE réellement au navigateur d'un Business Manager. Le
 * formulaire du RDV Outlook y est celui du RDV Flunter (« Date du
 * rendez-vous », « Note ») et l'ancien formulaire de conclusion (« Prochaine
 * action », « Relancer, envoyer des profils… ») n'y est plus. La date
 * pré-remplie et le P+ « pris » à cette date sont éprouvés contre un faux
 * Microsoft (`tests/services/rdv-outlook-formulaire.test.ts`). Éprouvé dans
 * les deux sens.
 */
async function leFormulaireDuRdvOutlook(utilisateurs: Personne[]) {
  titre("109. Ma journée : « Consigner le P+ » d'un RDV Outlook ouvre le formulaire simple (date + note)");
  const bm = utilisateurs.find((u) => u.habilitation === "MANAGER");
  if (!bm) return verifier("un Business Manager existe", false);
  const page = await ouvrir("/tableau-de-bord?onglet=journee", bm);
  const scripts = [...page.html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const codes = await Promise.all(
    scripts.map(async (src) => {
      const reponse = await fetch(new URL(src, BASE), { headers: enTetesDe(bm, "mistral") });
      return reponse.ok ? await reponse.text() : "";
    }),
  );
  const code = codes.join("\n");
  verifier("Ma journée envoie la carte « Rendez-vous Outlook à confirmer »", page.statut === 200 && code.includes("Rendez-vous Outlook à confirmer"), `${scripts.length} scripts lus (statut ${page.statut}).`);
  verifier("le formulaire simple (« Date du rendez-vous », « Note ») est envoyé", code.includes("Date du rendez-vous (obligatoire)") && code.includes("Note (facultatif)"));
  verifier("l'ancien formulaire de conclusion (« Relancer, envoyer des profils… ») n'est plus envoyé", !code.includes("Relancer, envoyer des profils"));
}

/** Le COSMIC FOUNDER et un Business Manager MISTRAL, dans un ordre fixe. */
async function unFounderEtUnBm(utilisateurs: Personne[]) {
  const [fondatrice, bm] = await Promise.all([
    db.utilisateur.findFirst({ orderBy: ORDRE_FIXE, where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } }, select: { id: true } }),
    db.utilisateur.findFirst({
      orderBy: ORDRE_FIXE,
      where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
      select: { id: true },
    }),
  ]);
  return { founder: utilisateurs.find((u) => u.id === fondatrice?.id), manager: utilisateurs.find((u) => u.id === bm?.id) };
}

/**
 * 110. LE SUIVI DES CANDIDATS (19/12/2026, retours de Sophie) : un tableau
 * dense, une ligne par candidat, le dernier entretien le plus récent d'abord,
 * un clic → la fiche ; présent sous le bloc Recrutement du tableau de bord.
 * Éprouvé dans les deux sens.
 */
async function leSuiviDesCandidats(utilisateurs: Personne[]) {
  titre("110. Recrutement : le tableau « Suivi des candidats » (dernier entretien, issue, clic → fiche)");
  const { founder } = await unFounderEtUnBm(utilisateurs);
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const marque = `Suivi${Date.now().toString(36)}`;
  const creer = (nom: string, etape: string) =>
    db.candidat.create({
      data: { prenom: "Inès", nom, proprietaireId: founder.id, statut: "EN_PROCESS", etape, source: "SAISIE_MANUELLE", cleNom: cleNom("Inès", nom), entite: "mistral" },
      select: { id: true },
    });
  const vu = await creer(`${marque}A`, "EC1");
  const pasVu = await creer(`${marque}B`, "SOURCING");
  await db.entretien.create({ data: { candidatId: vu.id, niveau: 1, dateEntretien: new Date(), compteRendu: "Vu", avis: "GO", intervieweurId: founder.id } });
  try {
    const page = await ouvrir(`/candidats/suivi?q=${marque}`, founder);
    const rangs = [vu.id, pasVu.id].map((id) => page.html.indexOf(`data-suivi-ligne="${id}"`));
    verifier("la page liste les deux candidats", page.statut === 200 && rangs.every((rang) => rang >= 0), `Statut ${page.statut}, rangs ${rangs.join(", ")}.`);
    verifier("le candidat vu en entretien passe devant", rangs[0] >= 0 && rangs[0] < rangs[1]);
    verifier("la colonne « Dernier entretien » dit EC1", page.texte.includes("EC1 ·"));
    const fiche = await ouvrir(`/candidats/${vu.id}`, founder);
    verifier("la ligne mène à une fiche qui s'ouvre", page.html.includes(`href="/candidats/${vu.id}"`) && fiche.statut === 200);
    // Audit du 19/12/2026 : des lignes DENSES, comme « Rendez-vous à
    // confirmer » — aucune cellule d'une ligne ne passe à la ligne.
    const cellules = [...page.html.matchAll(/<tr[^>]*data-suivi-ligne="[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)].flatMap((ligne) =>
      [...ligne[1].matchAll(/<td\b[^>]*class="([^"]*)"/g)].map((td) => td[1]),
    );
    verifier(
      "chaque cellule d'une ligne du suivi tient sur une ligne (lignes denses)",
      cellules.length >= 7 && cellules.every((classe) => classe.split(/\s+/).includes("whitespace-nowrap")),
      `${cellules.length} cellule(s), ${cellules.filter((classe) => !classe.split(/\s+/).includes("whitespace-nowrap")).length} sans « whitespace-nowrap ».`,
    );
    // 19/12/2026 (décision de Louis) : le suivi n'est QUE sur sa page — aucun
    // onglet du tableau de bord, Ma journée comprise, ne le montre ni n'y renvoie.
    const ongletsAvecSuivi: string[] = [];
    for (const onglet of ONGLETS_TABLEAU_DE_BORD) {
      const vue = await ouvrir(`/tableau-de-bord?onglet=${onglet.valeur}`, founder);
      if (vue.statut !== 200 || vue.html.includes("data-suivi-candidats") || vue.html.includes("data-suivi-voir-tout") || vue.html.includes("Suivi des candidats en process")) {
        ongletsAvecSuivi.push(`${onglet.valeur} (${vue.statut})`);
      }
    }
    verifier(
      "aucun onglet du tableau de bord ne montre le suivi des candidats",
      ongletsAvecSuivi.length === 0,
      `Onglets en cause : ${ongletsAvecSuivi.join(", ")}.`,
    );
    const candidatsPage = await ouvrir("/candidats", founder);
    verifier(
      "la page Candidats mène au suivi",
      candidatsPage.statut === 200 && /<a\b(?=[^>]*href="\/candidats\/suivi")[^>]*>/.test(candidatsPage.html),
      `Statut ${candidatsPage.statut}.`,
    );
  } finally {
    await db.candidat.updateMany({ where: { id: { in: [vu.id, pasVu.id] } }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 111. EC3 RETIRÉ, TOUTES LES ÉTAPES EN UN CLIC (19/12/2026) : depuis
 * Sourcing, la fiche propose EC1, EC2, Propal et RH+ — jamais EC3.
 */
async function lesEtapesEnUnClic(utilisateurs: Personne[]) {
  titre("111. Fiche candidat : EC1, EC2, Propal et RH+ en un clic, sans EC3");
  const { founder } = await unFounderEtUnBm(utilisateurs);
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const nom = `Etapes${Date.now().toString(36)}`;
  const candidat = await db.candidat.create({
    data: { prenom: "Léo", nom, proprietaireId: founder.id, statut: "EN_PROCESS", etape: "SOURCING", source: "SAISIE_MANUELLE", cleNom: cleNom("Léo", nom), entite: "mistral" },
    select: { id: true },
  });
  try {
    const fiche = await ouvrir(`/candidats/${candidat.id}`, founder);
    const etapes = [...fiche.html.matchAll(/data-etape-atteignable="([A-Z_0-9]+)"/g)].map((m) => m[1]);
    verifier("la fiche propose EC1, EC2, Propal et RH+", fiche.statut === 200 && etapes.join(",") === "EC1,EC2,PROPAL,RH_PLUS", `Étapes : ${etapes.join(", ") || "aucune"} (statut ${fiche.statut}).`);
    verifier("EC3 n'est proposé nulle part", !etapes.includes("EC3") && !fiche.texte.includes("EC3"));
  } finally {
    await db.candidat.update({ where: { id: candidat.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 112. L'AUTORISATION DE TRAVAIL DANS LA LISTE (19/12/2026) : une colonne
 * modifiable sur place, un filtre qui restreint, et la page Candidats ne
 * demande plus la validité d'un titre de séjour.
 */
async function lAutorisationDeTravail(utilisateurs: Personne[]) {
  titre("112. Candidats : l'autorisation de travail se voit, se modifie et se filtre");
  const { founder } = await unFounderEtUnBm(utilisateurs);
  if (!founder) return verifier("un COSMIC FOUNDER existe", false);
  const marque = `Aut${Date.now().toString(36)}`;
  const creer = (nom: string, autorisationTravail: string | null) =>
    db.candidat.create({
      data: { prenom: "Sam", nom, proprietaireId: founder.id, statut: "EN_PROCESS", source: "SAISIE_MANUELLE", cleNom: cleNom("Sam", nom), entite: "mistral", autorisationTravail },
      select: { id: true },
    });
  const non = await creer(`${marque}N`, "NON");
  const ue = await creer(`${marque}U`, "UE");
  try {
    const base = `/candidats?q=${marque}&agence=TOUS`;
    const tous = await ouvrir(base, founder);
    verifier(
      "la colonne « Autorisation de travail » porte l'autorisation de chaque ligne",
      tous.statut === 200 && tous.html.includes(`data-autorisation-candidat="NON"`) && tous.html.includes(`data-autorisation-candidat="UE"`),
      `Statut ${tous.statut}.`,
    );
    verifier("la case s'ouvre pour qui peut modifier", tous.html.includes("Autorisation de travail de Sam"));
    // Audit du 19/12/2026 : la colonne s'intitule comme le cahier des charges.
    verifier("la liste a une colonne « Autorisation de travail »", /<th[^>]*>Autorisation de travail<\/th>/.test(tous.html));
    const filtree = await ouvrir(`${base}&autorisation=NON`, founder);
    verifier(
      "le filtre « Non » ne garde que la ligne « Non »",
      filtree.statut === 200 && filtree.html.includes(`/candidats/${non.id}`) && !filtree.html.includes(`/candidats/${ue.id}`),
      `Statut ${filtree.statut}.`,
    );
    const fiche = await ouvrir(`/candidats/${non.id}`, founder);
    verifier("la fiche ne parle plus de la validité d'un titre de séjour", fiche.statut === 200 && !fiche.texte.includes("titre de séjour expire"));
  } finally {
    await db.candidat.updateMany({ where: { id: { in: [non.id, ue.id] } }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 113. RÉGIONS ET RÉFÉRENTS (19/12/2026) : un compte du Doubs donne
 * « Bourgogne-Franche-Comté » et son référent sur la fiche du contact ; le
 * Mode appel filtre par région sans rien fermer ; le réglage est aux
 * Founders. Éprouvé dans les deux sens.
 */
async function lesRegionsEtReferents(utilisateurs: Personne[]) {
  titre("113. Régions : déduites du code postal, référent affiché, filtre du Mode appel, réglage aux Founders");
  const { founder, manager } = await unFounderEtUnBm(utilisateurs);
  if (!founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);
  const marque = `Reg${Date.now().toString(36)}`;
  const compte = await db.compte.create({ data: { nom: `Doubs ${marque}`, codePostal: "25000", ville: "Besançon", entite: "mistral", proprietaireId: founder.id }, select: { id: true } });
  const contact = await db.contact.create({
    data: { prenom: "Paul", nom: marque, compteId: compte.id, telephone: "0611223344", proprietaireId: founder.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
    select: { id: true },
  });
  const referentAvant = await db.referentRegion.findUnique({ where: { region_utilisateurId: { region: "BFC", utilisateurId: manager.id } } });
  await db.referentRegion.upsert({ where: { region_utilisateurId: { region: "BFC", utilisateurId: manager.id } }, create: { region: "BFC", utilisateurId: manager.id }, update: { retireLe: null } });
  try {
    const fiche = await ouvrir(`/contacts/${contact.id}`, founder);
    verifier(
      "la fiche contact dit « Région Bourgogne-Franche-Comté — référent : … »",
      fiche.statut === 200 && fiche.html.includes(`data-region-prospect="BFC"`) && fiche.texte.includes("Bourgogne-Franche-Comté") && fiche.texte.includes(manager.prenom),
      `Statut ${fiche.statut}.`,
    );
    const depuis = encodeURIComponent(new Date().toISOString());
    const avecRegion = await ouvrir(`/prospection/appel?q=${marque}&region=BFC&depuis=${depuis}`, founder);
    const autreRegion = await ouvrir(`/prospection/appel?q=${marque}&region=OCC&depuis=${depuis}`, founder);
    verifier("le Mode appel garde le contact sous « Bourgogne-Franche-Comté »", avecRegion.statut === 200 && avecRegion.html.includes(`/contacts/${contact.id}`), `Statut ${avecRegion.statut}.`);
    verifier("et l'écarte sous « Occitanie »", autreRegion.statut === 200 && !autreRegion.html.includes(`/contacts/${contact.id}`));
    // Audit du 19/12/2026 : le réglage vit dans Administration › Territoires.
    const admin = await ouvrir("/administration/territoires", founder);
    const adminBm = await ouvrir("/administration/territoires", manager);
    verifier("le réglage des référents est dans Administration › Territoires pour un Founder", admin.statut === 200 && admin.html.includes("data-referents-regions"), `Statut ${admin.statut}.`);
    const aideAppel = await ouvrir("/administration/aide-appel", founder);
    verifier("et n'est plus dans Aide à l'appel", aideAppel.statut === 200 && !aideAppel.html.includes("data-referents-regions"), `Statut ${aideAppel.statut}.`);
    verifier("un Business Manager ne l'ouvre pas", adminBm.statut === 404 || !adminBm.html.includes("data-referents-regions"), `Statut ${adminBm.statut}.`);
  } finally {
    if (referentAvant) await db.referentRegion.update({ where: { id: referentAvant.id }, data: { retireLe: referentAvant.retireLe } });
    else await db.referentRegion.update({ where: { region_utilisateurId: { region: "BFC", utilisateurId: manager.id } }, data: { retireLe: new Date() } });
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 114. « NOUVEAU COMPTE » DEPUIS UN BESOIN (19/12/2026) : le formulaire du
 * besoin offre le mini-formulaire en ligne, sans quitter la page.
 */
async function leCompteEnLigneDuBesoin(utilisateurs: Personne[]) {
  titre("114. Nouveau besoin : « Nouveau compte » s'ouvre dans le formulaire");
  const { manager } = await unFounderEtUnBm(utilisateurs);
  if (!manager) return verifier("un Business Manager MISTRAL existe", false);
  const page = await ouvrir("/besoins/nouveau?type=prestation", manager);
  verifier("le bouton « Nouveau compte » est dans le formulaire du besoin", page.statut === 200 && page.html.includes("data-nouveau-compte-en-ligne"), `Statut ${page.statut}.`);
}

/**
 * 115. LE PLACEMENT ÉCLAIR (19/12/2026) : « Mettre en mission » sur la fiche
 * d'un candidat pour qui peut la modifier, jamais pour un Business Manager
 * qui ne le porte pas ; « Placer un candidat directement » sur un besoin
 * actif ; l'écran unique s'ouvre, et l'écran d'arrivée propose les documents
 * (PTF au moins). Éprouvé dans les deux sens.
 */
async function lePlacementEclair(utilisateurs: Personne[]) {
  titre("115. Placement éclair : les deux portes, l'écran unique, les documents proposés");
  const { founder, manager } = await unFounderEtUnBm(utilisateurs);
  if (!founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);
  const marque = `Plac${Date.now().toString(36)}`;
  const candidat = await db.candidat.create({
    data: { prenom: "Pia", nom: marque, proprietaireId: founder.id, statut: "EN_PROCESS", source: "SAISIE_MANUELLE", cleNom: cleNom("Pia", marque), entite: "mistral" },
    select: { id: true },
  });
  try {
    const parLaFondatrice = await ouvrir(`/candidats/${candidat.id}`, founder);
    verifier("la fondatrice voit « Mettre en mission » sur la fiche", parLaFondatrice.html.includes("data-mettre-en-mission"), `Statut ${parLaFondatrice.statut}.`);
    const parLeBm = await ouvrir(`/candidats/${candidat.id}`, manager);
    verifier(
      "un Business Manager qui ne porte pas le candidat ne le voit pas",
      parLeBm.statut === 200 && !parLeBm.html.includes("data-mettre-en-mission"),
      `Statut ${parLeBm.statut}.`,
    );
    const ecran = await ouvrir(`/missions/placement?candidat=${candidat.id}`, founder);
    verifier("l'écran unique du placement s'ouvre", ecran.statut === 200 && ecran.html.includes("data-placement-eclair"), `Statut ${ecran.statut}.`);

    const besoin = await db.besoin.findFirst({
      orderBy: ORDRE_FIXE,
      where: { statut: { in: ["OUVERT", "SHOOTE", "RT"] }, archiveLe: null, supprimeLe: null, entite: "mistral" },
      select: { id: true },
    });
    if (besoin) {
      const fiche = await ouvrir(`/besoins/${besoin.id}`, founder);
      verifier("un besoin actif offre « Placer un candidat directement »", fiche.html.includes("data-placer-directement"), `Statut ${fiche.statut}.`);
    } else {
      verifier("un besoin actif MISTRAL existe pour ce contrôle", false, "Lancez `npm run db:seed`.");
    }

    const mission = await db.mission.findFirst({ orderBy: ORDRE_FIXE, where: { archiveLe: null, supprimeLe: null, entite: "mistral" }, select: { id: true } });
    if (mission) {
      const arrivee = await ouvrir(`/missions/placement?mission=${mission.id}`, founder);
      verifier(
        "l'écran d'arrivée propose la PTF à générer (ou dit qu'aucun modèle n'est déposé)",
        arrivee.statut === 200 && arrivee.html.includes('data-document-propose="PTC"'),
        `Statut ${arrivee.statut}.`,
      );
    }
  } finally {
    await db.candidat.delete({ where: { id: candidat.id } }).catch(() => undefined);
  }
}

/**
 * 116. LES RENDEZ-VOUS DÉJÀ BOOKÉS (19/12/2026) : un RDV pris via Flunter sur
 * un contact qui a déjà un P+ planifié. La carte de Ma journée le montre sous
 * la ligne, mis en évidence, avec « C'est déjà fait » en action principale ;
 * consigner le P+ à la même heure ne crée RIEN sans « consigner quand même »,
 * puis crée le second. La carte et le service lisent la même détection.
 */
async function lesRdvDejaBookes(utilisateurs: Personne[]) {
  titre("116. Ma journée : les RDV déjà bookés, et la confirmation d'un doublon");
  const managers = utilisateurs.filter((u) => u.habilitation === "MANAGER");
  const contact = await db.contact.findFirst({
    where: { ...ACTIF, optOut: false, contactFlunter: { is: null }, proprietaireId: { in: managers.map((m) => m.id) } },
    orderBy: ORDRE_FIXE,
    select: { id: true, compteId: true, proprietaireId: true },
  });
  const bm = managers.find((m) => m.id === contact?.proprietaireId);
  if (!contact || !bm) return verifier("un contact actif suivi par un Business Manager existe", false);
  const idConfirmer = idActionServeur("src/app/journee/actions.ts", "confirmerRdvFlunter");
  if (!idConfirmer) return verifier("l'action « confirmerRdvFlunter » est au manifeste de Next", false);

  const valeur = 990_000 + (Date.now() % 9_000);
  const appelLe = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const marque = `ecrans116-${Date.now()}`;
  const planifie = new Date();
  planifie.setDate(planifie.getDate() + 9);
  planifie.setHours(10, 0, 0, 0);
  const saisie = `${planifie.getFullYear()}-${String(planifie.getMonth() + 1).padStart(2, "0")}-${String(planifie.getDate()).padStart(2, "0")}T10:00`;
  await db.referentielFlunter.create({ data: { genre: "ISSUE", cle: String(valeur), libelle: "outcome.meeting_booked", luLe: new Date() } });
  await db.contactFlunter.create({
    data: { contactId: contact.id, flunterUuid: marque, issueFlunter: valeur, appelsFlunter: 1, dernierAppelFlunterLe: appelLe, reluLe: new Date() },
  });
  const creees: string[] = [];
  // Ce que le P+ consigné touchera sur le contact : rendu tel quel à la fin.
  const debut = new Date();
  const avantContact = await db.contact.findUniqueOrThrow({ where: { id: contact.id }, select: { statut: true, dernierContactLe: true } });
  const listesAvant = new Set((await db.contactDansListe.findMany({ where: { contactId: contact.id }, select: { listeId: true }, orderBy: { listeId: "asc" } })).map((l) => l.listeId));
  const appel = await db.activite.create({
    data: {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter (contrôle 116)",
      dateActivite: appelLe,
      contactId: contact.id,
      compteId: contact.compteId,
      auteurId: bm.id,
      sourceExterne: "FLUNTER_APPEL",
      sourceExterneId: `flunter:${marque}`,
    },
  });
  creees.push(appel.id);
  // Le RDV déjà planifié, saisi AVANT l'appel : l'alerte Flunter reste.
  const existant = await db.activite.create({
    data: {
      type: "RDV",
      sens: "SORTANT",
      sujet: "RDV planifié (contrôle 116)",
      dateActivite: planifie,
      contactId: contact.id,
      compteId: contact.compteId,
      auteurId: bm.id,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      rendezVousPrisLe: new Date(appelLe.getTime() - 24 * 60 * 60 * 1000),
      creeLe: new Date(appelLe.getTime() - 24 * 60 * 60 * 1000),
    },
  });
  creees.push(existant.id);
  try {
    const journee = await ouvrir("/tableau-de-bord?onglet=journee", bm);
    verifier(
      "la carte Flunter montre le RDV déjà booké sous la ligne, mis en évidence",
      journee.statut === 200 &&
        journee.html.includes(`data-rdv-deja-bookes="${contact.id}"`) &&
        /<li\b(?=[^>]*data-rdv-booke="[^"]+")(?=[^>]*data-proche="oui")[^>]*>/.test(journee.html) &&
        journee.html.includes(`data-rdv-booke="${existant.id}"`),
      `Statut ${journee.statut}.`,
    );
    verifier(
      "« C'est déjà fait » y est l'action d'un clic",
      journee.html.includes(`data-deja-fait-rdv-flunter="${contact.id}"`),
    );

    const confirmer = (confirmerDoublon: boolean) => {
      const enTetes = enTetesDe(bm, "mistral");
      return fetch(`${BASE}/tableau-de-bord?onglet=journee`, {
        method: "POST",
        headers: { ...enTetes, "next-action": idConfirmer, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([{ contactId: contact.id, dateRendezVous: saisie, ...(confirmerDoublon ? { confirmerDoublon: true } : {}) }]),
        redirect: "manual",
      });
    };
    const pPlus = () => db.activite.count({ where: { contactId: contact.id, etapeBusiness: "P_PLUS", supprimeLe: null } });
    const avant = await pPlus();
    const refus = await confirmer(false);
    const texteRefus = await refus.text();
    verifier(
      "consigner à la même heure ne crée rien et nomme le RDV existant",
      refus.status === 200 && (await pPlus()) === avant && texteRefus.includes("consigner quand même") && texteRefus.includes("RDV planifié (contrôle 116)"),
      `Statut ${refus.status}, P+ ${avant} → ${await pPlus()}.`,
    );
    const accord = await confirmer(true);
    const apres = await pPlus();
    verifier("après « consigner quand même », le second est créé", accord.status === 200 && apres === avant + 1, `Statut ${accord.status}, P+ ${avant} → ${apres}.`);
  } finally {
    const nouveaux = await db.activite.findMany({
      where: { contactId: contact.id, auteurId: bm.id, creeLe: { gte: appelLe }, etapeBusiness: "P_PLUS", id: { notIn: creees } },
      select: { id: true },
      orderBy: ORDRE_FIXE,
    });
    const ids = [...creees, ...nouveaux.map((a) => a.id)];
    await db.journalModification.deleteMany({ where: { OR: [{ objetId: { in: ids } }, { objet: "CONTACT", objetId: contact.id, creeLe: { gte: debut } }] } });
    await db.contactDansListe.deleteMany({ where: { contactId: contact.id, listeId: { notIn: [...listesAvant] } } });
    await db.activite.deleteMany({ where: { id: { in: ids } } });
    await db.contact.update({ where: { id: contact.id }, data: avantContact });
    // La liste « Déjà rencontré » née pendant le contrôle, si elle est restée vide.
    await db.liste.deleteMany({ where: { proprietaireId: bm.id, role: "DEJA_RENCONTRE", creeLe: { gte: debut }, membres: { none: {} } } });
    await db.contactFlunter.delete({ where: { contactId: contact.id } });
    await db.referentielFlunter.delete({ where: { genre_cle: { genre: "ISSUE", cle: String(valeur) } } });
  }
}

/**
 * 94. NATIONALITÉ SUR LA FICHE CANDIDAT (18/12/2026, décision de Louis). Un
 * candidat DISPONIBLE (visible de tous, règle 17) et un consultant reçoivent
 * une nationalité : la fiche candidat et la fiche consultant l'affichent à un
 * Business Manager qui ne les porte pas, sans permission dédiée ; la fiche
 * d'une personne sans nationalité n'affiche pas celle d'une autre.
 * Éprouvé dans les deux sens.
 */
async function laNationaliteDuCandidat(utilisateurs: Personne[]) {
  titre("94. Candidat et consultant : la nationalité s'affiche à qui voit la fiche");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const bm = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true },
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  const manager = utilisateurs.find((u) => u.id === bm?.id);
  if (!founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager MISTRAL existent", false);

  const marque = `Nat${Date.now().toString(36)}`;
  const nationalite = `Islandaise ${marque}`;
  const creer = (nom: string, statut: string) =>
    db.candidat.create({
      data: { prenom: "Nora", nom, proprietaireId: founder.id, statut, source: "SAISIE_MANUELLE", cleNom: cleNom("Nora", nom), entite: "mistral", nationalite },
      select: { id: true },
    });
  const candidat = await creer(`Cand${marque}`, "EN_VEILLE");
  const consultant = await creer(`Cons${marque}`, "CONSULTANT");
  const sans = await db.candidat.create({
    data: { prenom: "Nora", nom: `Sans${marque}`, proprietaireId: founder.id, statut: "EN_VEILLE", source: "SAISIE_MANUELLE", cleNom: cleNom("Nora", `Sans${marque}`), entite: "mistral" },
    select: { id: true },
  });
  try {
    const fiche = await ouvrir(`/candidats/${candidat.id}`, manager);
    verifier(
      "la fiche candidat affiche la nationalité à un Business Manager qui ne la porte pas",
      fiche.statut === 200 && fiche.html.includes(`data-nationalite-candidat="${candidat.id}"`) && fiche.texte.includes(nationalite),
      `Statut ${fiche.statut}.`,
    );
    const ficheConsultant = await ouvrir(`/consultants/${consultant.id}`, founder);
    verifier(
      "la fiche consultant affiche le même champ",
      ficheConsultant.statut === 200 && ficheConsultant.html.includes(`data-nationalite-candidat="${consultant.id}"`) && ficheConsultant.texte.includes(nationalite),
      `Statut ${ficheConsultant.statut}.`,
    );
    const ficheSans = await ouvrir(`/candidats/${sans.id}`, manager);
    verifier(
      "une fiche sans nationalité ne montre que la ligne, vide",
      ficheSans.statut === 200 && ficheSans.html.includes(`data-nationalite-candidat="${sans.id}"`) && !ficheSans.texte.includes(nationalite),
      `Statut ${ficheSans.statut}.`,
    );
  } finally {
    await db.candidat.updateMany({
      where: { id: { in: [candidat.id, consultant.id, sans.id] } },
      data: { archiveLe: new Date(), archiveParId: founder.id },
    });
  }
}

/**
 * 95. LOT « ATTRIBUTION, VISIBILITÉ, RECHERCHE » (18/12/2026).
 *   · Comptes & contacts : un compte et un contact SUIVIS PAR UN COLLÈGUE de la
 *     même société apparaissent GRISÉS, « Suivi par » nommé, « Demander
 *     l'accès » offert — et l'email du contact N'EST PAS dans la page ;
 *   · la fiche de ce contact ne montre que son résumé, sans l'email ;
 *   · « Neomi » trouve « Néomi » (recherche sans accents) ;
 *   · Porteurs des comptes offre « Libérer » à un Founder ;
 *   · le dossier de compétences s'ouvre sans Claude (interrupteur retiré).
 * Éprouvé dans les deux sens.
 */
async function lAttributionEtLaRecherche(utilisateurs: Personne[]) {
  titre("95. Attribution : fiches d'un collègue grisées, recherche sans accents, « Libérer », dossier sans Claude");
  const fondatrice = await db.utilisateur.findFirst({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, habilitation: { code: "COSMIC_FOUNDER" } },
    select: { id: true },
  });
  const bms = await db.utilisateur.findMany({
    orderBy: ORDRE_FIXE,
    where: { actif: true, anonymiseLe: null, responsableId: { not: null }, habilitation: { code: "MANAGER" }, societes: { some: { societeCode: "mistral" } } },
    select: { id: true },
    take: 6,
  });
  const founder = utilisateurs.find((u) => u.id === fondatrice?.id);
  // Deux BM dont aucun n'est dans la ligne de l'autre.
  let lecteur: Personne | undefined;
  let collegue: Personne | undefined;
  for (const a of bms) {
    for (const b of bms) {
      if (a.id === b.id) continue;
      const lignesB = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, where: { responsableId: b.id }, select: { id: true } });
      const lignesA = await db.utilisateur.findMany({ orderBy: ORDRE_FIXE, where: { responsableId: a.id }, select: { id: true } });
      if (lignesA.length === 0 && lignesB.length === 0) {
        lecteur = utilisateurs.find((u) => u.id === a.id);
        collegue = utilisateurs.find((u) => u.id === b.id);
        break;
      }
    }
    if (lecteur) break;
  }
  if (!founder || !lecteur || !collegue) return verifier("un COSMIC FOUNDER et deux Business Managers MISTRAL sans équipe existent", false);

  const marque = `Attr${Date.now().toString(36)}`;
  const email = `neomi.${marque.toLowerCase()}@exemple.test`;
  const compte = await db.compte.create({ data: { nom: `Énergie Boréale ${marque}`, entite: "mistral", proprietaireId: collegue.id } });
  const contact = await db.contact.create({
    data: {
      prenom: "Néomi",
      nom: `Hélène${marque}`,
      email,
      compteId: compte.id,
      entite: "mistral",
      proprietaireId: collegue.id,
      source: "SAISIE_MANUELLE",
      dateCollecte: new Date(),
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });
  const candidat = await db.candidat.findFirst({
    orderBy: [{ creeLe: "asc" }, { id: "asc" }],
    where: { archiveLe: null, anonymiseLe: null, supprimeLe: null, statut: "EN_PROCESS" },
    select: { id: true },
  });
  try {
    const ligne = (html: string, attribut: string, id: string) => {
      const debut = html.indexOf(`${attribut}="${id}"`);
      if (debut === -1) return null;
      const ouvre = html.lastIndexOf("<tr", debut);
      const ferme = html.indexOf("</tr>", debut);
      return html.slice(ouvre, ferme);
    };
    const contacts = await ouvrir(`/comptes?onglet=contacts&q=${encodeURIComponent(`Neomi Helene${marque}`)}&societe=toutes`, lecteur);
    const ligneContact = ligne(contacts.html, "data-ligne-contact", contact.id);
    verifier(
      "« Neomi Helene » trouve « Néomi Hélène » (recherche sans accents)",
      contacts.statut === 200 && ligneContact !== null,
      `Statut ${contacts.statut}.`,
    );
    verifier(
      "le contact d'un collègue est GRISÉ, nomme qui le suit et offre « Demander l'accès »",
      !!ligneContact && ligneContact.includes('data-grise="oui"') && ligneContact.includes("data-suivi-par") && ligneContact.includes("data-demander-acces"),
    );
    verifier("… et son email n'est nulle part dans la page", !contacts.html.includes(email));

    const comptes = await ouvrir(`/comptes?onglet=comptes&q=${encodeURIComponent(`Energie Boreale ${marque}`)}`, lecteur);
    const ligneCompte = ligne(comptes.html, "data-ligne-compte", compte.id);
    verifier(
      "le compte d'un collègue est listé, GRISÉ, avec « Suivi par »",
      comptes.statut === 200 && !!ligneCompte && ligneCompte.includes('data-grise="oui"') && ligneCompte.includes("data-suivi-par"),
      `Statut ${comptes.statut}.`,
    );
    const pourLeCollegue = await ouvrir(`/comptes?onglet=contacts&q=${encodeURIComponent(`Neomi Helene${marque}`)}&societe=toutes`, collegue);
    const sienne = ligne(pourLeCollegue.html, "data-ligne-contact", contact.id);
    verifier("son porteur, lui, le voit en clair, email compris", !!sienne && !sienne.includes('data-grise="oui"') && pourLeCollegue.html.includes(email));

    const fiche = await ouvrir(`/contacts/${contact.id}`, lecteur);
    verifier(
      "la fiche du contact d'un collègue n'en montre que le résumé, sans l'email",
      fiche.statut === 200 && fiche.html.includes("data-resume-ailleurs") && !fiche.html.includes(email),
      `Statut ${fiche.statut}.`,
    );

    const porteurs = await ouvrir("/comptes/porteurs", founder);
    verifier("Porteurs des comptes offre « Libérer » à un Founder", porteurs.statut === 200 && porteurs.html.includes("data-formulaire-liberation"), `Statut ${porteurs.statut}.`);

    if (candidat) {
      const dossier = await ouvrir(`/candidats/${candidat.id}/dossier-competences`, founder);
      verifier(
        "le dossier de compétences s'ouvre sans Claude (plus d'invitation à l'activer)",
        dossier.statut === 200 && !dossier.html.includes("data-dossier-a-activer"),
        `Statut ${dossier.statut}.`,
      );
    }
  } finally {
    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}

/**
 * 97. OBJECTIFS PERSONNELS À TOUTES LES ÉCHELLES (18/12/2026, décision de
 * Louis). Sur l'écran Objectifs, le grand chiffre de « Mon périmètre » se
 * saisit dans les QUATRE vues — Semaine, Mois, Trimestre, Année —, comme le
 * bandeau d'une société ; au trimestre et à l'année, l'écran dit que la valeur
 * se répartit dans les mois en cours et à venir. Éprouvé dans les deux sens.
 */
async function lesObjectifsPersoATouteEchelle(utilisateurs: Personne[]) {
  titre("97. Objectifs personnels : le grand chiffre se saisit dans les quatre vues");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!cosmic) return verifier("un COSMIC FOUNDER existe", false);
  for (const periodicite of ["SEMAINE", "MOIS", "TRIMESTRE", "ANNEE"] as const) {
    const page = await ouvrir(`/pilotage/objectifs?periodicite=${periodicite}`, cosmic);
    // Les lignes du tableau (« perimetre » seule sans équipe ; sinon « perso »,
    // une par N-1, « total ») : la première, jusqu'à la fin du tableau.
    const debut = page.html.indexOf('data-ligne="');
    const tableau = debut === -1 ? "" : page.html.slice(debut, page.html.indexOf("</table>", debut));
    verifier(
      `vue ${periodicite} : « Mon périmètre » se saisit d'un clic`,
      // Une case du tableau se modifie par son bouton « Modifier : … ».
      page.statut === 200 && tableau.includes('aria-label="Modifier : '),
      `Statut ${page.statut}.`,
    );
    const aide = page.html.includes("data-aide-division");
    verifier(
      `vue ${periodicite} : ${periodicite === "TRIMESTRE" || periodicite === "ANNEE" ? "l'écran dit que la valeur se répartit dans les mois" : "pas d'aide à la répartition"}`,
      periodicite === "TRIMESTRE" || periodicite === "ANNEE" ? aide : !aide,
    );
  }
}

/**
 * 98. IMPORT DE CV EN MASSE (18/12/2026). La page d'import mène à « Importer
 * des CV » ; la VRAIE action reçoit un lot de deux CV — un lisible, un scanné —
 * et le bilan nomme chacun : la fiche naît avec son CV, le scanné est un
 * échec et le lot continue. Relancer le même CV ne recrée rien. En « voir
 * comme », l'écran se ferme et l'action n'écrit rien. Éprouvé dans les deux sens.
 */
async function lImportDeCvEnMasse(utilisateurs: Personne[]) {
  titre("98. Importer des CV en masse : un lot, un bilan nommé, rien de recréé");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);

  const accueil = await ouvrir("/import", fondateur);
  verifier("la page d'import mène à « Importer des CV »", accueil.statut === 200 && accueil.html.includes('href="/import/cv"'));
  const page = await ouvrir("/import/cv", fondateur);
  verifier(
    "l'écran s'ouvre, avec la zone de dépôt à plusieurs fichiers",
    page.statut === 200 && /data-lancer-import-cv=""/.test(page.html) && /<input[^>]*type="file"[^>]*multiple/.test(page.html),
    `Statut ${page.statut}.`,
  );

  const id = idActionServeur("src/app/import/cv/actions.ts", "importerUnLotDeCv");
  if (!id) return verifier("l'action « importerUnLotDeCv » est au manifeste de Next", false);
  const marque = `Lotcv${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const email = `${marque.toLowerCase()}@exemple.test`;
  const lisible = pdfAvecTexte([`Camille ${marque.toUpperCase()}`, "Ingénieur DevOps", "44000 Nantes", email, "Compétences : Kubernetes, AWS"]);
  // Un contenu UNIQUE à chaque passage : depuis l'import robuste, un même
  // fichier retrouve la fiche d'un passage précédent (son empreinte).
  const unique = (octets: Uint8Array) => new Uint8Array([...octets, ...new TextEncoder().encode(`\n%${marque}\n`)]);
  const scanne = unique(pdfSansTexte());
  // `importerUnLotDeCv(donnees)` : un seul argument, le FormData en « $K1 »,
  // ses champs préfixés « _1_ ».
  const envoyer = async (qui: Personne, fichiers: { nom: string; contenu: Uint8Array }[], observateur = false) => {
    const corps = new FormData();
    corps.append("_1_choix", JSON.stringify({ entite: "mistral", source: "VIVIER_INTERNE", sourceParId: "" }));
    for (const fichier of fichiers) corps.append("_1_fichiers", new Blob([new Uint8Array(fichier.contenu)], { type: "application/pdf" }), fichier.nom);
    corps.append("0", JSON.stringify(["$K1"]));
    const enTetes = enTetesDe(qui, "mistral");
    const autre = utilisateurs.find((u) => u.id !== qui.id && u.habilitation !== "COSMIC_FOUNDER");
    const reponse = await fetch(`${BASE}/import/cv`, {
      method: "POST",
      headers: {
        ...enTetes,
        ...(observateur && autre ? { cookie: `${enTetes.cookie}; vectio-voir-comme=${autre.id}.${Date.now()}` } : {}),
        "next-action": id,
        accept: "text/x-component",
      },
      body: corps,
      redirect: "manual",
    });
    return reponse.text();
  };
  const fiches = () => db.candidat.findMany({ where: { nom: { contains: marque, mode: "insensitive" } }, orderBy: ORDRE_FIXE, select: { id: true } });

  const reponse = await envoyer(fondateur, [
    // Ni nom dans le fichier ni texte lisible : l'échec nommé.
    { nom: "scan_0001.pdf", contenu: scanne },
    { nom: `CV_${marque}.pdf`, contenu: lisible },
  ]);
  const creees = await fiches();
  try {
    verifier(
      "le CV lisible crée sa fiche, avec son CV attaché",
      creees.length === 1 && (await db.document.count({ where: { candidatId: creees[0]?.id, type: "CV" } })) === 1,
      `Fiches : ${creees.length}.`,
    );
    verifier(
      "le bilan nomme le CV scanné en échec, et le lot a continué",
      reponse.includes("scan_0001.pdf") && reponse.includes('"ECHEC"') && reponse.includes('"CREEE"'),
    );
    const relance = await envoyer(fondateur, [{ nom: `CV_${marque}.pdf`, contenu: lisible }]);
    verifier("relancer le même CV ne recrée pas la fiche", (await fiches()).length === 1 && relance.includes('"DEJA_CONNU"'));

    const autreId = utilisateurs.find((u) => u.id !== fondateur.id && u.habilitation !== "COSMIC_FOUNDER")?.id;
    if (autreId) {
      const autreMarque = `${marque}bis`;
      const autreCv = pdfAvecTexte([`Lou ${autreMarque.toUpperCase()}`, "Data engineer", `${autreMarque.toLowerCase()}@exemple.test`]);
      await envoyer(fondateur, [{ nom: "CV_voir_comme.pdf", contenu: unique(autreCv) }], true);
      verifier(
        "en « voir comme », l'action n'écrit rien",
        (await db.candidat.count({ where: { nom: { contains: autreMarque, mode: "insensitive" } } })) === 0,
      );
    }
  } finally {
    // Archivé, jamais supprimé (règle 8) : la démonstration ne le montre plus.
    await db.candidat.updateMany({ where: { id: { in: (await fiches()).map((f) => f.id) } }, data: { archiveLe: new Date() } });
  }
  await lImportDeCvRobuste(fondateur, envoyer, unique);
}

/**
 * 99. COMPOSER UNE LISTE : LE CRM NE REFUSE RIEN TOUT SEUL (18/12/2026). Sur
 * l'onglet Contacts ouvert depuis une liste, les cases se montrent — la
 * réservation d'un collègue cochée par défaut, les autres non — avec la ligne
 * fixe de l'opposition. Les VRAIES actions : « Ajouter ces N contacts » écarte
 * par défaut le réservé et l'opposé, chacun nommé ; « Ajouter quand même »
 * fait entrer le réservé d'un clic, jamais l'opposé. Éprouvé dans les deux sens.
 */
async function laCompositionSansRefus(utilisateurs: Personne[]) {
  titre("99. Composer une liste : des cases, l'opposition seule toujours exclue, le réservé inclus d'un clic");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const collegue = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== cosmic?.id);
  if (!cosmic || !collegue) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const marque = `Compo${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const compte = await db.compte.create({ data: { nom: `Compte ${marque}`, entite: "mistral" } });
  const contactDe = (prenom: string, optOut = false) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId: compte.id, entite: "mistral", optOut, intitulePoste: "DSI", societes: { create: [{ societeCode: "mistral" }] } },
    });
  const libre = await contactDe("Libre");
  const reserve = await contactDe("Reserve");
  const oppose = await contactDe("Oppose", true);
  const appel = await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: `Appel ${marque}`, dateActivite: new Date(Date.now() - 3_600_000), contactId: reserve.id, compteId: compte.id, auteurId: collegue.id },
  });
  const liste = await db.liste.create({ data: { nom: `Contrôle 99 · ${marque}`, creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } });
  const membres = async () => (await db.contactDansListe.findMany({ where: { listeId: liste.id }, orderBy: { contactId: "asc" }, select: { contactId: true } })).map((m) => m.contactId);
  const appeler = async (nom: string, args: unknown[]) => {
    const id = idActionServeur("src/app/prospection/actions.ts", nom);
    if (!id) return null;
    const reponse = await fetch(`${BASE}/comptes?onglet=contacts&ajouterA=${liste.id}`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(args),
      redirect: "manual",
    });
    return { statut: reponse.status, texte: await reponse.text() };
  };

  try {
    const page = await ouvrir(`/comptes?onglet=contacts&ajouterA=${liste.id}&q=${marque}`, cosmic);
    const caseDe = (cle: string) => page.html.match(new RegExp(`<input[^>]*name="${cle}"[^>]*>`))?.[0] ?? "";
    verifier(
      "les cases se montrent : l'opposition toujours exclue, « réservés par un collègue » cochée, les autres non",
      page.statut === 200 &&
        page.html.includes("data-cases-composition") &&
        page.html.includes("data-opposition-toujours") &&
        /checked/.test(caseDe("exclureReservesCollegue")) &&
        ["exclureClients", "exclureRdvAVenir", "exclureAppelesRecemment"].every((cle) => caseDe(cle) !== "" && !/checked/.test(caseDe(cle))),
      `Statut ${page.statut}.`,
    );

    const ajout = await appeler("ajouterALaListeDepuisContacts", [liste.id, `q=${marque}`]);
    if (!ajout) return verifier("l'action « ajouterALaListeDepuisContacts » est au manifeste de Next", false);
    const apresAjout = await membres();
    verifier(
      "par défaut : le libre entre, le réservé par un collègue et l'opposé sont écartés et NOMMÉS",
      ajout.statut === 200 &&
        apresAjout.includes(libre.id) &&
        !apresAjout.includes(reserve.id) &&
        !apresAjout.includes(oppose.id) &&
        ajout.texte.includes("Réservé par") &&
        /Opposé\(e\) au démarchage/.test(ajout.texte),
      `Statut ${ajout.statut}, membres : ${apresAjout.length}.`,
    );

    const clic = await appeler("ajouterEcartesALaListe", [liste.id, [reserve.id, oppose.id]]);
    if (!clic) return verifier("l'action « ajouterEcartesALaListe » est au manifeste de Next", false);
    const apresClic = await membres();
    verifier(
      "« Ajouter quand même » : le réservé entre d'un clic, l'opposé jamais",
      clic.statut === 200 && apresClic.includes(reserve.id) && !apresClic.includes(oppose.id),
      `Statut ${clic.statut}, membres : ${apresClic.length}.`,
    );
  } finally {
    // Terminée et archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    const maintenant = new Date();
    await db.liste.update({ where: { id: liste.id }, data: { termineeLe: maintenant } });
    await db.activite.update({ where: { id: appel.id }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [libre.id, reserve.id, oppose.id] } }, data: { archiveLe: maintenant } });
    await db.compte.update({ where: { id: compte.id }, data: { archiveLe: maintenant } });
  }
}

/**
 * 100. « Le CRM ne refuse rien PARTOUT, et un contact peut être dans plusieurs
 * listes » (décision de Louis du 18/12/2026). Par les VRAIES actions : la case
 * de la fiche fait entrer un contact déjà dans la liste d'un autre BM, et un
 * client ; elle refuse un réservé par défaut en le disant « inclusible », et
 * « Ajouter quand même » le fait entrer ; un opposé est refusé même ainsi.
 * L'ajout en masse, cases décochées, fait entrer client et réservé, jamais
 * l'opposé. Un P+ consigné par le Mode appel AJOUTE « Déjà rencontré » sans
 * retirer le contact de ses listes, et sa fiche le montre coché partout.
 */
async function plusieursListesSansRefus(utilisateurs: Personne[]) {
  titre("100. Plusieurs listes par contact ; fiche, masse et P+ : seule l'opposition refuse");
  const cosmic = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const collegue = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== cosmic?.id);
  if (!cosmic || !collegue) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const marque = `Multi${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const prospect = await db.compte.create({ data: { nom: `Prospect ${marque}`, entite: "mistral" } });
  const client = await db.compte.create({ data: { nom: `Client ${marque}`, entite: "mistral", dejaClientAvantCrm: true } });
  const contactDe = (prenom: string, compteId: string, optOut = false) =>
    db.contact.create({
      data: { prenom, nom: marque, compteId, entite: "mistral", optOut, telephone: numeroDeControle(), societes: { create: [{ societeCode: "mistral" }] } },
    });
  const double = await contactDe("Double", prospect.id);
  const chezClient = await contactDe("Client", client.id);
  const reserve = await contactDe("Reserve", prospect.id);
  const oppose = await contactDe("Oppose", prospect.id, true);
  const appel = await db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", issueAppel: "RAPPELER", sujet: `Appel ${marque}`, dateActivite: new Date(Date.now() - 3_600_000), contactId: reserve.id, compteId: prospect.id, auteurId: collegue.id },
  });
  const sienne = await db.liste.create({ data: { nom: `Sienne · ${marque}`, creeParId: collegue.id, proprietaireId: collegue.id }, select: { id: true } });
  const mienne = await db.liste.create({ data: { nom: `Mienne · ${marque}`, creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } });
  const masse = await db.liste.create({ data: { nom: `Masse · ${marque}`, creeParId: cosmic.id, proprietaireId: cosmic.id }, select: { id: true } });
  await db.contactDansListe.create({ data: { contactId: double.id, listeId: sienne.id } });
  const dans = async (contactId: string, listeId: string) => (await db.contactDansListe.count({ where: { contactId, listeId } })) === 1;
  const appeler = async (fichier: string, nom: string, args: unknown[]) => {
    const id = idActionServeur(fichier, nom);
    if (!id) return null;
    const reponse = await fetch(`${BASE}/listes`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(args),
      redirect: "manual",
    });
    return { statut: reponse.status, texte: await reponse.text() };
  };
  const cocher = (contactId: string, quandMeme = false) =>
    appeler("src/app/listes/actions.ts", "basculerContactDansListe", [contactId, mienne.id, true, quandMeme]);
  const creees: string[] = [];

  try {
    const second = await cocher(double.id);
    if (!second) return verifier("l'action « basculerContactDansListe » est au manifeste de Next", false);
    verifier(
      "la case de la fiche : un contact déjà dans la liste d'un autre BM entre AUSSI dans la mienne",
      second.statut === 200 && (await dans(double.id, sienne.id)) && (await dans(double.id, mienne.id)),
      `Statut ${second.statut}.`,
    );
    await cocher(chezClient.id);
    verifier("…et un client entre (aucune case ne l'écarte par défaut)", await dans(chezClient.id, mienne.id));

    const refus = await cocher(reserve.id);
    verifier(
      "un réservé par un collègue est refusé par défaut, le refus dit « Réservé par » et qu'on peut l'inclure",
      !(await dans(reserve.id, mienne.id)) && (refus?.texte ?? "").includes("Réservé par") && /"inclusible":true/.test(refus?.texte ?? ""),
    );
    await cocher(reserve.id, true);
    verifier("« Ajouter quand même » : le réservé entre", await dans(reserve.id, mienne.id));
    const refusOppose = await cocher(oppose.id, true);
    verifier(
      "un opposé est refusé même « quand même », sans offre d'inclusion",
      !(await dans(oppose.id, mienne.id)) && !/"inclusible":true/.test(refusOppose?.texte ?? ""),
    );

    const enMasse = await appeler("src/app/listes/actions.ts", "ajouterContactsAListeEnMasse", [
      masse.id,
      [double.id, chezClient.id, reserve.id, oppose.id],
      { exclureClients: false, exclureRdvAVenir: false, exclureAppelesRecemment: false, exclureReservesCollegue: false },
    ]);
    if (!enMasse) return verifier("l'action « ajouterContactsAListeEnMasse » est au manifeste de Next", false);
    const membresMasse = (await db.contactDansListe.findMany({ where: { listeId: masse.id }, orderBy: { contactId: "asc" }, select: { contactId: true } })).map((m) => m.contactId);
    verifier(
      "l'ajout en masse, cases décochées : client, réservé et contact déjà ailleurs entrent ; l'opposé jamais",
      enMasse.statut === 200 && [double.id, chezClient.id, reserve.id].every((id) => membresMasse.includes(id)) && !membresMasse.includes(oppose.id),
      `Statut ${enMasse.statut}, membres : ${membresMasse.length}.`,
    );

    // Un P+ par le Mode appel : `enregistrerAppel(suite, etatPrecedent, donnees)`.
    const idAppel = idActionServeur("src/app/prospection/actions.ts", "enregistrerAppel");
    if (!idAppel) return verifier("l'action « enregistrerAppel » est au manifeste de Next", false);
    const dans3Jours = new Date(Date.now() + 3 * 86_400_000);
    const rdvLe = `${dans3Jours.getFullYear()}-${String(dans3Jours.getMonth() + 1).padStart(2, "0")}-${String(dans3Jours.getDate()).padStart(2, "0")}T10:00`;
    const corps = new FormData();
    corps.append("_1_contactId", double.id);
    corps.append("_1_issue", "RDV_PRIS");
    corps.append("_1_rdvLe", rdvLe);
    corps.append("0", JSON.stringify(["/prospection/appel", null, "$K1"]));
    await fetch(`${BASE}/prospection/appel`, {
      method: "POST",
      headers: { ...enTetesDe(cosmic, "mistral"), "next-action": idAppel, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    const deja = await db.liste.findFirst({ where: { role: "DEJA_RENCONTRE", creeParId: cosmic.id }, orderBy: ORDRE_FIXE, select: { id: true } });
    const rdvs = await db.activite.findMany({ where: { contactId: double.id, etapeBusiness: "P_PLUS" }, orderBy: { id: "asc" }, select: { id: true } });
    creees.push(...rdvs.map((r) => r.id));
    verifier(
      "un P+ consigné AJOUTE « Déjà rencontré » sans retirer le contact de ses listes",
      rdvs.length > 0 && Boolean(deja) && (await dans(double.id, deja?.id ?? "")) && (await dans(double.id, sienne.id)) && (await dans(double.id, mienne.id)) && (await dans(double.id, masse.id)),
      `P+ : ${rdvs.length}.`,
    );

    const fiche = await ouvrir(`/contacts/${double.id}`, cosmic);
    const coche = (listeId: string) => new RegExp(`data-liste-cochable="${listeId}" data-present="oui"`).test(fiche.html);
    verifier(
      "la fiche du contact le montre coché dans ses listes ET dans « Déjà rencontré »",
      fiche.statut === 200 && coche(sienne.id) && coche(mienne.id) && coche(deja?.id ?? "-"),
      `Statut ${fiche.statut}.`,
    );
  } finally {
    // Terminées et archivés, jamais supprimés (règle 8).
    const maintenant = new Date();
    await db.liste.updateMany({ where: { id: { in: [sienne.id, mienne.id, masse.id] } }, data: { termineeLe: maintenant } });
    await db.activite.updateMany({ where: { id: { in: [appel.id, ...creees] } }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [double.id, chezClient.id, reserve.id, oppose.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: { in: [prospect.id, client.id] } }, data: { archiveLe: maintenant } });
  }
}

/**
 * 101. Import CV robuste (18/12/2026) : par la VRAIE action, un CV scanné
 * « NOM Prénom.pdf » crée sa fiche du nom du fichier, CV attaché ; ré-importé,
 * il la RETROUVE (zéro doublon) ; une fiche d'un premier import nommée
 * « Centres d'intérêt », retrouvée par son fichier, prend le nom du fichier,
 * et le bilan le dit ; un email invalide n'empêche pas la fiche. Appelé par
 * le contrôle 98, dont il reprend l'envoi.
 */
async function lImportDeCvRobuste(
  fondateur: Personne,
  envoyer: (qui: Personne, fichiers: { nom: string; contenu: Uint8Array }[]) => Promise<string>,
  unique: (octets: Uint8Array) => Uint8Array,
) {
  titre("101. Import CV robuste : nom du fichier, CV scanné, zéro doublon, nom réparé");
  const marque = `Robuste${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const MARQUE = marque.toUpperCase();
  const fiches = () => db.candidat.findMany({ where: { nom: { contains: marque, mode: "insensitive" } }, orderBy: ORDRE_FIXE, select: { id: true, prenom: true, nom: true } });
  const scanne = { nom: `${MARQUE} Jean.pdf`, contenu: unique(pdfSansTexte()) };
  const rate = await db.candidat.create({
    data: { prenom: "Centres", nom: `D'intérêt ${marque}x`, entite: "mistral", source: "VIVIER_INTERNE", dateCollecte: new Date(), cleNom: `centres-${marque}` },
  });
  // Le nom bidon contient la marque (pour le nettoyage) : on le garde hors du
  // nom réparé en ajoutant « x », qui ne partage aucun mot avec « Lou ».
  const fichierRate = `RATE${MARQUE} Lou.pdf`;
  await db.document.create({
    data: { candidatId: rate.id, type: "CV", nomFichier: fichierRate, typeMime: "application/pdf", tailleOctets: 10, cleStockage: `controle/${marque}` },
  });
  try {
    const premier = await envoyer(fondateur, [scanne]);
    const apresPremier = (await fiches()).filter((f) => f.id !== rate.id);
    verifier(
      "un CV scanné « NOM Prénom.pdf » crée la fiche du nom du fichier, CV attaché",
      premier.includes('"CREEE"') && apresPremier.length === 1 && apresPremier[0].prenom === "Jean" &&
        (await db.document.count({ where: { candidatId: apresPremier[0]?.id, type: "CV" } })) === 1,
      `Fiches : ${apresPremier.length}.`,
    );
    const second = await envoyer(fondateur, [scanne]);
    verifier(
      "ré-importé, il RETROUVE sa fiche : zéro doublon",
      second.includes('"DEJA_CONNU"') && (await fiches()).filter((f) => f.id !== rate.id).length === 1,
    );
    const repare = await envoyer(fondateur, [{ nom: fichierRate, contenu: unique(pdfAvecTexte(["Centres d'intérêt", "Lecture"])) }]);
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: rate.id }, select: { prenom: true, nom: true } });
    verifier(
      "une fiche « Centres d'intérêt » retrouvée par son fichier prend le nom du fichier, et le bilan le dit",
      apres.prenom === "Lou" && apres.nom.toLowerCase() === `rate${marque.toLowerCase()}` && repare.includes("Centres D") && repare.includes("nomCorrige"),
      `Nom : ${apres.prenom} ${apres.nom}.`,
    );
    const mail = await envoyer(fondateur, [{ nom: `MAIL${MARQUE} Ines.pdf`, contenu: unique(pdfAvecTexte(["Ines MAIL", `ines..${marque.toLowerCase()}@exemple.test`])) }]);
    verifier("un email invalide n'empêche pas la fiche", mail.includes('"CREEE"') && (await fiches()).some((f) => f.prenom === "Ines"));
  } finally {
    // Archivées, jamais supprimées (règle 8).
    await db.candidat.updateMany({ where: { id: { in: [rate.id, ...(await fiches()).map((f) => f.id)] } }, data: { archiveLe: new Date() } });
  }
}

/**
 * 102. RDV PLUS CLAIRS ET STATUTS EN COULEUR (18/12/2026). Sur la fiche
 * contact, un RDV planifié a UN badge d'état coloré et sa date en évidence,
 * sans les trois étiquettes « Rendez-vous / P+ / Pris » ; le contact reste
 * « Contacté » tant que le RDV n'a pas eu lieu. Un contact « Pas le bon
 * interlocuteur » offre « Créer le bon interlocuteur ».
 */
async function lesRendezVousClairs(utilisateurs: Personne[]) {
  titre("102. RDV plus clairs : un badge coloré, sa date, et « Rencontré » seulement une fois effectué");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  if (!bm) return verifier("un Business Manager existe", false);
  const marque = `Ecrans102x${Date.now()}`;
  const compte = await db.compte.create({ data: { nom: `${marque} SA`, entite: "mistral", proprietaireId: bm.id }, select: { id: true } });
  const nouveau = (nom: string, statut: string) =>
    db.contact.create({
      data: { prenom: "Rdv", nom: `${marque} ${nom}`, statut, compteId: compte.id, proprietaireId: bm.id, entite: "mistral", societes: { create: [{ societeCode: "mistral" }] } },
      select: { id: true },
    });
  const planifie = await nouveau("Planifie", "CONTACTE");
  const intermediaire = await nouveau("Intermediaire", "PAS_BON_INTERLOCUTEUR");
  const date = new Date();
  date.setDate(date.getDate() + 20);
  date.setHours(14, 0, 0, 0);
  const rdv = await db.activite.create({
    data: { type: "RDV", sens: "SORTANT", sujet: `Démo ${marque}`, etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: date, contactId: planifie.id, compteId: compte.id, auteurId: bm.id },
    select: { id: true },
  });
  try {
    const fiche = await ouvrir(`/contacts/${planifie.id}`, bm, "mistral");
    const debut = fiche.html.indexOf(`data-echange="${rdv.id}"`);
    const carte = debut < 0 ? "" : fiche.html.slice(debut, fiche.html.indexOf("</li>", debut));
    const texteCarte = carte.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const deux = (n: number) => String(n).padStart(2, "0");
    const attendue = `${deux(date.getDate())}/${deux(date.getMonth() + 1)}/${date.getFullYear()} à 14h00`;
    verifier(
      "le RDV planifié a son badge « RDV planifié » et sa date en évidence",
      fiche.statut === 200 && carte.includes('data-rdv-etat="PRIS"') && texteCarte.includes("RDV planifié") && texteCarte.includes(attendue),
      `Statut ${fiche.statut} ; carte : ${texteCarte.slice(0, 160)}.`,
    );
    verifier(
      "plus d'étiquettes redondantes « Rendez-vous », « P+ » ni « Pris » sur la carte",
      carte !== "" && !/>\s*(Rendez-vous|P\+|Pris)\s*</.test(carte),
      texteCarte.slice(0, 160),
    );
    verifier("le badge porte la couleur de son ton (bordure pleine, jamais une couleur en dur)", /border-marque[" ]/.test(carte) && !/#[0-9a-f]{3,6}\b/i.test(carte));
    verifier(
      "un RDV seulement planifié laisse le contact « Contacté », jamais « Rencontré »",
      /data-statut-contact="CONTACTE"/.test(fiche.html) && !/data-statut-contact="RENCONTRE"/.test(fiche.html),
    );

    const autre = await ouvrir(`/contacts/${intermediaire.id}`, bm, "mistral");
    verifier(
      "« Pas le bon interlocuteur » se lit, et offre « Créer le bon interlocuteur »",
      autre.statut === 200 && autre.texte.includes("Pas le bon interlocuteur") && autre.html.includes("data-creer-bon-interlocuteur") && autre.texte.includes("Créer le bon interlocuteur"),
      `Statut ${autre.statut}.`,
    );
  } finally {
    // Archivés, jamais supprimés (règle 8) : la démonstration ne les montre plus.
    const maintenant = new Date();
    await db.activite.updateMany({ where: { id: rdv.id }, data: { archiveLe: maintenant } });
    await db.contact.updateMany({ where: { id: { in: [planifie.id, intermediaire.id] } }, data: { archiveLe: maintenant } });
    await db.compte.updateMany({ where: { id: compte.id }, data: { archiveLe: maintenant } });
  }
}

/**
 * 117. IMPORT DE CANDIDATS : « RAPPROCHER PAR NOM » (20/12/2026, décision de
 * Louis). La case est dans l'assistant (son code client la porte) ; les VRAIES
 * actions analysent un fichier sans email, LinkedIn ni téléphone, puis le
 * confirment :
 *   · cochée : la seule fiche active du même nom est complétée (champ vide), un
 *     nom inconnu n'est PAS créé et le compte rendu le nomme ;
 *   · décochée : rien ne se rapproche par le nom, la ligne crée une fiche
 *     comme avant (dans les deux sens).
 */
async function leRapprochementParNom(utilisateurs: Personne[]) {
  titre("117. Import de candidats : « Rapprocher par nom », opt-in, sans création");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);

  const page = await ouvrir("/import?objet=CANDIDAT", fondateur);
  // La case ne se montre qu'après l'analyse (état client) : on la cherche dans
  // le code client que la page charge.
  const scripts = [...page.html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]);
  let caseTrouvee = false;
  for (const src of scripts) {
    const code = await (await fetch(`${BASE}${src}`, { headers: enTetesDe(fondateur, "mistral") })).text();
    if (code.includes("data-rapprocher-par-nom") && code.includes("Rapprocher par nom")) caseTrouvee = true;
  }
  verifier("la page d'import des candidats s'ouvre, et l'assistant porte la case « Rapprocher par nom »", page.statut === 200 && caseTrouvee, `Statut ${page.statut}.`);

  const analyser = idActionServeur("src/app/import/actions.ts", "analyserFichier");
  const confirmer = idActionServeur("src/app/import/actions.ts", "confirmerImport");
  if (!analyser || !confirmer) return verifier("les actions d'import sont au manifeste de Next", false);
  const marque = `Parnom${Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)])}`;
  const inconnu = `${marque}inconnu`;
  const existant = await db.candidat.create({
    data: {
      prenom: "Iris",
      nom: marque,
      // La clé de nom suit la normalisation du CRM, jamais une écriture à la main.
      cleNom: cleNom("Iris", marque),
      etape: "SOURCING",
      statut: "EN_VEILLE",
      source: "IMPORT_EXCEL",
      entite: "mistral",
      dateCollecte: new Date(),
    },
    select: { id: true },
  });

  const enTetes = enTetesDe(fondateur, "mistral");
  const importer = async (rapprocherParNom: boolean) => {
    const csv = ["Prénom,Nom,Localisation", `Iris,${marque.toUpperCase()},Nantes`, `Hugo,${inconnu},Lyon`].join("\n");
    const corps = new FormData();
    corps.append("_1_objet", "CANDIDAT");
    corps.append("_1_fichier", new Blob([csv], { type: "text/csv" }), "historique.csv");
    corps.append("0", JSON.stringify([null, "$K1"]));
    const analyse = await (
      await fetch(`${BASE}/import?objet=CANDIDAT`, {
        method: "POST",
        headers: { ...enTetes, "next-action": analyser, accept: "text/x-component" },
        body: corps,
        redirect: "manual",
      })
    ).text();
    const batchId = analyse.match(/"batchId":"([^"]+)"/)?.[1];
    if (!batchId) return { texte: analyse, ok: false };
    const reponse = await fetch(`${BASE}/import?objet=CANDIDAT`, {
      method: "POST",
      headers: { ...enTetes, "next-action": confirmer, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify([batchId, { "0": "prenom", "1": "nom", "2": "localisation" }, { entite: "mistral", rapprocherParNom }]),
      redirect: "manual",
    });
    return { texte: await reponse.text(), ok: reponse.status === 200 };
  };
  const fiches = () => db.candidat.findMany({ where: { nom: { contains: marque, mode: "insensitive" } }, orderBy: ORDRE_FIXE, select: { id: true } });

  try {
    const coche = await importer(true);
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: existant.id }, select: { localisation: true } });
    verifier(
      "cochée : la seule fiche du même nom est complétée, l'inconnu n'est pas créé et le compte rendu le nomme",
      coche.ok && apres.localisation === "Nantes" && (await fiches()).length === 1 && coche.texte.includes(inconnu) && coche.texte.includes("non trouvée"),
      `Réponse ${coche.ok}, localisation ${apres.localisation}, fiches ${(await fiches()).length}.`,
    );
    const avant = (await fiches()).length;
    const decoche = await importer(false);
    const apresDecoche = (await fiches()).length;
    verifier(
      "décochée : rien ne se rapproche par le nom, les deux lignes créent leur fiche comme avant",
      decoche.ok && apresDecoche === avant + 2,
      `Fiches ${avant} → ${apresDecoche}.`,
    );
  } finally {
    // Archivées, jamais supprimées (règle 8).
    await db.candidat.updateMany({ where: { id: { in: (await fiches()).map((f) => f.id) } }, data: { archiveLe: new Date() } });
  }
}

/**
 * 118. RECHERCHE « PRÉNOM NOM » (21/12/2026). La page Candidats, cherchée avec
 * le prénom ET le nom d'une fiche, dans les deux ordres, la montre ; avec un
 * mot que la fiche ne porte pas, elle ne la montre plus (dans les deux sens :
 * la saisie entière cherchée dans un seul champ ne trouvait rien).
 */
async function laRechercheParMots(utilisateurs: Personne[]) {
  titre("118. Recherche « Prénom Nom » : chaque mot dans au moins un champ");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);
  const marque = Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)]);
  const prenom = `Prenommot${marque}`;
  const nom = `Nommot${marque}`;
  const fiche = await db.candidat.create({
    // « En process » : le statut que la page Candidats montre par défaut.
    data: { prenom, nom, cleNom: cleNom(prenom, nom), etape: "EC1", statut: "EN_PROCESS", source: "IMPORT_EXCEL", entite: "mistral", dateCollecte: new Date() },
    select: { id: true },
  });
  const chercher = async (q: string) => (await ouvrir(`/candidats?statut=TOUS&agence=TOUS&q=${encodeURIComponent(q)}`, fondateur)).html.includes(fiche.id);
  try {
    verifier("« Prénom Nom » trouve la fiche", await chercher(`${prenom} ${nom}`));
    verifier("« Nom Prénom » trouve la fiche", await chercher(`${nom} ${prenom}`));
    verifier("un seul mot la trouve toujours", await chercher(nom));
    verifier("un mot absent l'exclut", !(await chercher(`${prenom} Absentissime`)));
  } finally {
    await db.candidat.updateMany({ where: { id: fiche.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 119. CORRIGER UN EC ENREGISTRÉ (21/12/2026). La fiche d'un candidat montre
 * « Modifier » sur chacun de ses EC à qui peut modifier la fiche, et pas en
 * « voir comme » un Business Manager qui ne le suit pas ; le bouton rouvre les
 * notes (le formulaire de correction est dans le code client de la page) ; la
 * VRAIE action enregistre la correction, relue en base.
 */
async function laCorrectionDUnEc(utilisateurs: Personne[]) {
  titre("119. Corriger un EC : « Modifier » rouvre les notes, la correction s'enregistre");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);
  const marque = Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)]);
  const candidat = await db.candidat.create({
    data: { prenom: "Ec", nom: `Correction${marque}`, cleNom: cleNom("Ec", `Correction${marque}`), etape: "EC1", statut: "EN_PROCESS", source: "IMPORT_EXCEL", entite: "mistral", dateCollecte: new Date(), proprietaireId: fondateur.id },
    select: { id: true },
  });
  const entretien = await db.entretien.create({
    data: { candidatId: candidat.id, niveau: 1, dateEntretien: new Date(Date.now() - 2 * 86_400_000), intervieweurId: fondateur.id, compteRendu: "Notes d'origine", avis: "GO" },
    select: { id: true },
  });
  try {
    const page = await ouvrir(`/candidats/${candidat.id}`, fondateur);
    verifier("la fiche montre « Modifier » sur l'EC", page.statut === 200 && page.html.includes(`data-modifier-ec="${entretien.id}"`), `Statut ${page.statut}.`);
    const scripts = [...page.html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]);
    let formulaire = false;
    for (const src of scripts) {
      const code = await (await fetch(`${BASE}${src}`, { headers: enTetesDe(fondateur, "mistral") })).text();
      if (code.includes("data-ec-en-correction") && code.includes("Enregistrer les corrections")) formulaire = true;
    }
    verifier("le bouton rouvre les notes : le formulaire de correction est servi à la page", formulaire);

    const etranger = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== fondateur.id);
    if (etranger) {
      const vue = await ouvrir(`/candidats/${candidat.id}`, etranger);
      verifier("un Business Manager qui ne suit pas le candidat ne voit pas « Modifier »", !vue.html.includes(`data-modifier-ec="${entretien.id}"`));
    }

    const action = idActionServeur("src/app/candidats/actions.ts", "modifierEntretien");
    if (!action) return verifier("l'action modifierEntretien est au manifeste de Next", false);
    const corps = new FormData();
    const date = new Date(Date.now() - 86_400_000);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    corps.append("_3_dateEntretien", date.toISOString().slice(0, 16));
    corps.append("_3_intervieweurId", fondateur.id);
    corps.append("_3_compteRendu", "Notes corrigées à l'écran");
    corps.append("_3_avis", "GO");
    corps.append("0", JSON.stringify([candidat.id, entretien.id, null, "$K3"]));
    const reponse = await fetch(`${BASE}/candidats/${candidat.id}`, {
      method: "POST",
      headers: { ...enTetesDe(fondateur, "mistral"), "next-action": action, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    const relu = await db.entretien.findUniqueOrThrow({ where: { id: entretien.id }, select: { compteRendu: true } });
    verifier("la vraie action enregistre la correction, relue en base", reponse.status === 200 && relu.compteRendu === "Notes corrigées à l'écran", `Statut ${reponse.status}, compte rendu « ${relu.compteRendu} ».`);
  } finally {
    await db.entretien.updateMany({ where: { id: entretien.id }, data: { archiveLe: new Date() } });
    await db.candidat.updateMany({ where: { id: candidat.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 120. TYPE D'ACQUISITION (21/12/2026). La fiche candidat montre « Arrivé
 * par » ; le sourcing éclair propose Annonce / Sourcing ; Indicateurs qualité
 * ventile par type d'acquisition, et son total est EXACTEMENT celui de « Par
 * source » (mêmes faits, règle 21).
 */
async function leTypeDAcquisition(utilisateurs: Personne[]) {
  titre("120. Type d'acquisition : fiche, sourcing éclair, ventilation = Par source");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);
  const marque = Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)]);
  const candidat = await db.candidat.create({
    data: { prenom: "Acq", nom: `Annonce${marque}`, cleNom: cleNom("Acq", `Annonce${marque}`), etape: "SOURCING", statut: "EN_VEILLE", source: "LINKEDIN", typeAcquisition: "ANNONCE", entite: "mistral", dateCollecte: new Date(), proprietaireId: fondateur.id, sourceParId: fondateur.id },
    select: { id: true },
  });
  try {
    const fiche = await ouvrir(`/candidats/${candidat.id}`, fondateur);
    verifier("la fiche montre « Arrivé par : Annonce »", fiche.statut === 200 && fiche.html.includes(`data-type-acquisition-candidat="ANNONCE"`) && fiche.texte.includes("Arrivé par"));

    const sourcing = await ouvrir("/candidats/sourcing", fondateur);
    const scripts = [...sourcing.html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]);
    let puces = false;
    for (const src of scripts) {
      const code = await (await fetch(`${BASE}${src}`, { headers: enTetesDe(fondateur, "mistral") })).text();
      if (code.includes("data-type-acquisition") && code.includes("Arrivé par")) puces = true;
    }
    verifier("le sourcing éclair propose Annonce / Sourcing", sourcing.statut === 200 && puces);

    const mois = new Date().toISOString().slice(0, 7);
    const page = await ouvrir(`/qualite/indicateurs?mois=${mois}`, fondateur);
    const totalDe = (attribut: string) => {
      const bloc = page.html.split(attribut)[1] ?? "";
      const m = bloc.match(/data-indicateur="SOURCE" data-realise="(\d+)"/);
      return m ? Number(m[1]) : null;
    };
    const parType = totalDe("data-total-par-type-acquisition");
    const parSource = totalDe("data-total-par-source");
    verifier(
      "Indicateurs qualité ventile par type d'acquisition, avec le même total de sourcés que « Par source »",
      page.statut === 200 && page.html.includes("data-tableau-par-type-acquisition") && parType !== null && parType === parSource && parType >= 1,
      `Par type ${parType}, par source ${parSource}.`,
    );
  } finally {
    await db.candidat.updateMany({ where: { id: candidat.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 121. RÉFÉRENCES DE CANDIDATS (21/12/2026). Une référence « À prendre », avec
 * l'accord du candidat, se voit sur la fiche, dans la séance du porteur et
 * dans sa Ma journée ; pas chez un autre BM. La VRAIE action consigne la
 * prise : la référence quitte la séance, et aucun échange n'est créé (règle 54).
 */
async function laPriseDeReferences(utilisateurs: Personne[]) {
  titre("121. Références de candidats : fiche, séance, Ma journée, prise consignée sans échange");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  if (!fondateur) return verifier("un COSMIC FOUNDER existe", false);
  const marque = Date.now().toString(36).replace(/\d/g, (c) => "abcdefghij"[Number(c)]);
  const candidat = await db.candidat.create({
    data: { prenom: "Ref", nom: `Candidat${marque}`, cleNom: cleNom("Ref", `Candidat${marque}`), etape: "EC1", statut: "EN_PROCESS", source: "IMPORT_EXCEL", entite: "mistral", dateCollecte: new Date(), proprietaireId: fondateur.id },
    select: { id: true },
  });
  const reference = await db.referenceCandidat.create({
    data: { candidatId: candidat.id, nom: `Claire ${marque}`, relation: "Ancienne manager", telephone: "0600000121", accordReference: "OUI", accordReferenceLe: new Date(), creeParId: fondateur.id },
    select: { id: true },
  });
  try {
    const fiche = await ouvrir(`/candidats/${candidat.id}`, fondateur);
    verifier("la fiche candidat montre la carte « Références » et la référence", fiche.statut === 200 && fiche.html.includes("data-references-candidat") && fiche.html.includes(`data-reference="${reference.id}"`), `Statut ${fiche.statut}.`);

    const seance = await ouvrir("/candidats/references", fondateur);
    verifier("la séance du porteur liste la référence, numéro cliquable", seance.statut === 200 && seance.html.includes(`data-reference="${reference.id}"`) && seance.html.includes("tel:0600000121"), `Statut ${seance.statut}.`);

    const journee = await ouvrir("/tableau-de-bord?onglet=journee", fondateur);
    verifier("Ma journée du porteur compte « Références à prendre »", journee.statut === 200 && journee.html.includes(`data-reference-a-prendre="${reference.id}"`));

    const etranger = utilisateurs.find((u) => u.habilitation === "MANAGER" && u.id !== fondateur.id);
    if (etranger) {
      const autre = await ouvrir("/candidats/references", etranger);
      verifier("un autre Business Manager ne la voit pas dans sa séance", autre.statut === 200 && !autre.html.includes(reference.id));
    }

    const action = idActionServeur("src/app/candidats/[id]/actions-references.ts", "consignerAppelDeReference");
    if (!action) return verifier("l'action consignerAppelDeReference est au manifeste de Next", false);
    const corps = new FormData();
    corps.append("0", JSON.stringify([candidat.id, reference.id, "PRISE", "Très bon retour"]));
    const reponse = await fetch(`${BASE}/candidats/references`, {
      method: "POST",
      headers: { ...enTetesDe(fondateur, "mistral"), "next-action": action, accept: "text/x-component" },
      body: corps,
      redirect: "manual",
    });
    const relue = await db.referenceCandidat.findUniqueOrThrow({ where: { id: reference.id }, select: { statut: true, prisLe: true } });
    verifier("la vraie action consigne la prise, relue en base", reponse.status === 200 && relue.statut === "PRISE" && relue.prisLe !== null, `Statut ${reponse.status}, référence « ${relue.statut} ».`);
    const apres = await ouvrir("/candidats/references", fondateur);
    verifier("une référence prise quitte la séance", !apres.html.includes(`data-reference="${reference.id}"`));
    const echanges = await db.activite.count({ where: { candidatId: candidat.id } });
    verifier("aucun échange n'est créé par une prise de référence", echanges === 0, `${echanges} échange(s).`);
  } finally {
    await db.referenceCandidat.updateMany({ where: { id: reference.id }, data: { archiveLe: new Date() } });
    await db.candidat.updateMany({ where: { id: candidat.id }, data: { archiveLe: new Date() } });
  }
}

/**
 * 122. « MON POINT HEBDO » DEPUIS OBJECTIFS (21/12/2026). La page Objectifs
 * porte un onglet « Mon point hebdo » (la barre d'onglets du tableau de bord)
 * qui ouvre le point hebdo de la personne CONNECTÉE — pour un COSMIC FOUNDER
 * comme pour un Business Manager. Le menu de gauche ne change pas (règle 34).
 */
async function lOngletPointHebdoDesObjectifs(utilisateurs: Personne[]) {
  titre("122. Objectifs : l'onglet « Mon point hebdo » ouvre le point hebdo de la personne");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  for (const personne of [fondateur, bm]) {
    if (!personne) {
      verifier("une personne de chaque habilitation existe", false);
      continue;
    }
    const objectifs = await ouvrir("/pilotage/objectifs", personne);
    const barre = objectifs.html.match(/<nav aria-label="Objectifs"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const onglet = barre.match(/<a[^>]*href="([^"]+)"[^>]*>Mon point hebdo<\/a>/);
    verifier(
      `${personne.habilitation} : la page Objectifs porte l'onglet « Mon point hebdo »`,
      objectifs.statut === 200 && onglet !== null,
      `Statut ${objectifs.statut}.`,
    );
    if (!onglet) continue;
    const point = await ouvrir(onglet[1].replace(/&amp;/g, "&"), personne);
    verifier(
      `${personne.habilitation} : l'onglet ouvre SON point hebdo`,
      point.statut === 200 && point.texte.includes(`Point hebdo · ${personne.prenom}`),
      `Statut ${point.statut}, adresse ${onglet[1]}.`,
    );
  }
}

/**
 * 123. LE COCKPIT (21/12/2026). L'onglet du tableau de bord qui doublonnait
 * l'entrée de menu se lit « Cockpit » (valeur et adresse inchangées,
 * règle 14), « Ma journée » reste le premier, et le menu de gauche garde
 * « Tableau de bord » (règle 34). « Détail par semaine » s'ouvre déplié.
 */
async function leCockpit(utilisateurs: Personne[]) {
  titre("123. Tableau de bord : l'onglet « Cockpit », le détail par semaine ouvert d'emblée");
  const fondateur = utilisateurs.find((u) => u.habilitation === "COSMIC_FOUNDER");
  const bm = await unBusinessManagerSansEquipe(utilisateurs);
  for (const personne of [fondateur, bm]) {
    if (!personne) {
      verifier("une personne de chaque habilitation existe", false);
      continue;
    }
    const page = await ouvrir("/tableau-de-bord?onglet=activite", personne);
    const barre = page.html.match(/<nav aria-label="Tableau de bord"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const libelles = [...barre.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    verifier(
      `${personne.habilitation} : les onglets disent « Ma journée » puis « Cockpit », plus « Tableau de bord »`,
      page.statut === 200 && libelles[0] === "Ma journée" && libelles[1] === "Cockpit" && !libelles.includes("Tableau de bord"),
      `Statut ${page.statut}, onglets : ${libelles.join(" | ") || "aucun"}.`,
    );
    verifier(
      `${personne.habilitation} : le menu de gauche garde « Tableau de bord »`,
      (() => {
        const aside = (page.html.split('id="navigation-principale"')[1] ?? "").split("</aside>")[0];
        return aside.includes('href="/tableau-de-bord"') && aside.includes(">Tableau de bord</span>") && !aside.includes(">Cockpit<");
      })(),
      "L'entrée de menu a changé.",
    );
    const details = /<details([^>]*)data-detail-semaine([^>]*)>/.exec(page.html);
    verifier(
      `${personne.habilitation} : « Détail par semaine » est déplié d'emblée`,
      details !== null && /\sopen(=""|\s|$)/.test(`${details[1]} ${details[2]}`),
      details ? `Balise : <details${details[1]}data-detail-semaine${details[2]}>.` : "Section introuvable.",
    );
  }
}

/**
 * 124. SUIVI DES CANDIDATS : POSTE ET PRÉTENTION (21/12/2026). Deux colonnes :
 * le poste (`titre`), et la prétention selon le contrat — salaire pour un
 * CDI, TJM pour un freelance — avec son étiquette. Une donnée RÉSERVÉE
 * (règle 55) : un Business Manager lit « réservé » pour un candidat hors
 * recrutement, le COSMIC FOUNDER le montant — dans le HTML, pas seulement à
 * l'écran.
 */
async function lePosteEtLaPretentionDuSuivi(utilisateurs: Personne[]) {
  titre("124. Suivi des candidats : colonnes « Poste » et « Prétention », la prétention réservée");
  const { founder, manager } = await unFounderEtUnBm(utilisateurs);
  if (!founder || !manager) return verifier("un COSMIC FOUNDER et un Business Manager existent", false);
  const marque = `Pret${Date.now().toString(36)}`;
  const creer = (nom: string, donnees: Record<string, unknown>) =>
    db.candidat.create({
      data: { prenom: "Inès", nom, proprietaireId: founder.id, etape: "SOURCING", source: "SAISIE_MANUELLE", cleNom: cleNom("Inès", nom), entite: "mistral", ...donnees },
      select: { id: true },
    });
  const enProcess = await creer(`${marque}A`, {
    statut: "EN_PROCESS", titre: "Architecte cloud et sécurité des systèmes", typeContrat: "FREELANCE", pretentionTjm: 650,
  });
  const ecarte = await creer(`${marque}B`, { statut: "ECARTE", typeContrat: "SALARIE", pretentionSalaireCentimes: 7_300_000 });
  try {
    const cellule = (html: string, id: string) => {
      const debut = html.indexOf(`data-suivi-ligne="${id}"`);
      const tr = debut < 0 ? "" : html.slice(debut, html.indexOf("</tr>", debut));
      return {
        poste: /data-suivi-poste[^>]*>([\s\S]*?)<\/td>/.exec(tr)?.[1].replace(/<[^>]+>/g, "") ?? null,
        pretention: /data-suivi-pretention="([A-Z]+)"[^>]*>([\s\S]*?)<\/td>/.exec(tr),
      };
    };
    const adresse = `/candidats/suivi?q=${marque}&statut=TOUS&agence=TOUS`;
    const vuFondateur = await ouvrir(adresse, founder);
    const vuBm = await ouvrir(adresse, manager);
    const entetes = (html: string) => (html.match(/<thead[\s\S]*?<\/thead>/)?.[0] ?? "").replace(/<[^>]+>/g, " ");
    verifier(
      "les colonnes « Poste » et « Prétention » sont dans l'en-tête",
      vuFondateur.statut === 200 && /\bPoste\b/.test(entetes(vuFondateur.html)) && /Prétention/.test(entetes(vuFondateur.html)),
      `Statut ${vuFondateur.statut}.`,
    );
    const a = cellule(vuFondateur.html, enProcess.id);
    verifier("le poste du candidat s'affiche", a.poste?.includes("Architecte cloud") === true, `Lu : ${a.poste ?? "rien"}.`);
    verifier(
      "un freelance : « Freelance » et son TJM",
      a.pretention?.[1] === "VISIBLE" && a.pretention[2].includes("Freelance") && /650\s*€\/j/.test(a.pretention[2].replace(/&nbsp;|\u202f|\u00a0/g, " ")),
      `Lu : ${a.pretention?.[2] ?? "rien"}.`,
    );
    const b = cellule(vuFondateur.html, ecarte.id);
    verifier(
      "le COSMIC FOUNDER lit la prétention d'un CDI hors recrutement (« CDI », 73 k€/an)",
      b.pretention?.[1] === "VISIBLE" && b.pretention[2].includes("CDI") && b.pretention[2].includes("73 k€/an"),
      `Lu : ${b.pretention?.[2] ?? "rien"}.`,
    );
    verifier("un poste absent se lit « — »", b.poste?.trim() === "—", `Lu : ${b.poste ?? "rien"}.`);
    const c = cellule(vuBm.html, ecarte.id);
    verifier(
      "un Business Manager lit « réservé », jamais le montant (règle 55)",
      vuBm.statut === 200 && c.pretention?.[1] === "RESERVEE" && c.pretention[2].includes("réservé") && !vuBm.html.includes("73 k€"),
      `Statut ${vuBm.statut}, lu : ${c.pretention?.[2] ?? "ligne absente"}.`,
    );
    const d = cellule(vuBm.html, enProcess.id);
    verifier(
      "…mais la prétention d'un candidat EN RECRUTEMENT lui reste visible (l'autre sens)",
      d.pretention?.[1] === "VISIBLE" && /650/.test(d.pretention[2]),
      `Lu : ${d.pretention?.[2] ?? "ligne absente"}.`,
    );
  } finally {
    await db.candidat.updateMany({ where: { id: { in: [enProcess.id, ecarte.id] } }, data: { archiveLe: new Date(), archiveParId: founder.id } });
  }
}
