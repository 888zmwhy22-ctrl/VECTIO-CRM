/**
 * LA RÉSERVATION SUIT LES ÉTAPES PLANIFIÉES (décision de Louis du 16/12/2026).
 * Après un VRAI échange, le contact reste réservé à son auteur jusqu'à la plus
 * LOINTAINE de deux dates : dernier échange + la fenêtre réglée (~90 j), ou la
 * prochaine étape planifiée à venir — un RDV pris (P+ « PRIS » à venir) ou une
 * relance ouverte à échéance future. Une relance dépassée ne prolonge rien.
 * Le cas « sans réponse » (14 j) ne change pas ; l'opposition prime.
 */
import { addDays } from "date-fns";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, type FiltresBase } from "@/lib/filtres-prospection";
import {
  REGLAGES_RESERVATION_PAR_DEFAUT,
  reservationEnCours,
  type EchangeJuge,
  type EtapePlanifiee,
} from "@/lib/reservation-contact";
import { decrireLignesAppel } from "@/lib/services/liste-appel";
import * as prospection from "@/lib/services/prospection";
import * as reservations from "@/lib/services/reservations";
import { contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date();
const JOUR = 86_400_000;
const dans = (jours: number) => new Date(MAINTENANT.getTime() + jours * JOUR);
const ilYa = (jours: number) => dans(-jours);

// ---------------------------------------------------------------------------
//  La règle pure
// ---------------------------------------------------------------------------

const echange = (jours: number, nature: EchangeJuge["nature"] = "VRAI", auteurId = "a"): EchangeJuge => ({
  contactId: "c1",
  auteurId,
  dateActivite: ilYa(jours),
  consigneLe: ilYa(jours),
  nature,
});
const etape = (joursAVenir: number, consigneIlYa = 1, contactId = "c1"): EtapePlanifiee => ({
  contactId,
  date: dans(joursAVenir),
  consigneLe: ilYa(consigneIlYa),
});
const reserver = (echanges: EchangeJuge[], etapes: EtapePlanifiee[], liberations = new Map<string, Date>()) =>
  reservationEnCours(echanges, liberations, new Set(["a", "b"]), REGLAGES_RESERVATION_PAR_DEFAUT, MAINTENANT, etapes);

describe("la règle pure : la plus lointaine des deux dates", () => {
  it("un RDV pris dans 6 mois garde le contact réservé au-delà des 90 jours", () => {
    const r = reserver([echange(10)], [etape(180)]);
    expect(r?.parId).toBe("a");
    expect(r?.jusquAu.getTime()).toBe(dans(180).getTime());
  });

  it("une relance datée future le garde jusqu'à sa date", () => {
    expect(reserver([echange(10)], [etape(120)])?.jusquAu.getTime()).toBe(dans(120).getTime());
  });

  it("une étape plus proche que la fenêtre ne la raccourcit pas", () => {
    expect(reserver([echange(10)], [etape(5)])?.jusquAu.getTime()).toBe(addDays(ilYa(10), 90).getTime());
  });

  it("une étape DÉPASSÉE ne prolonge rien : la fenêtre seule", () => {
    expect(reserver([echange(10)], [etape(-5)])?.jusquAu.getTime()).toBe(addDays(ilYa(10), 90).getTime());
    expect(reserver([echange(100)], [etape(-5)])).toBeNull();
  });

  it("dernier échange hors de la fenêtre : libre, sauf étape à venir", () => {
    expect(reserver([echange(100)], [])).toBeNull();
    expect(reserver([echange(100)], [etape(30)])?.jusquAu.getTime()).toBe(dans(30).getTime());
  });

  it("le RDV pris À VENIR ne compte pas sa fenêtre depuis sa date future", () => {
    // Le P+ pris aujourd'hui pour dans 6 mois est lui-même un vrai échange :
    // il réserve jusqu'à sa date, pas six mois plus 90 jours.
    const rdv: EchangeJuge = { contactId: "c1", auteurId: "a", dateActivite: dans(180), consigneLe: MAINTENANT, nature: "VRAI" };
    expect(reserver([rdv], [etape(180, 0)])?.jusquAu.getTime()).toBe(dans(180).getTime());
  });

  it("le cas « sans réponse » reste à 14 jours, étape ou pas", () => {
    expect(reserver([echange(10, "SANS_REPONSE")], [etape(60)])?.jusquAu.getTime()).toBe(addDays(ilYa(10), 14).getTime());
    expect(reserver([echange(20, "SANS_REPONSE")], [etape(60)])).toBeNull();
  });

  it("une étape consignée avant une libération ne compte plus", () => {
    const liberations = new Map([["c1", ilYa(2)]]);
    const apres: EchangeJuge = { ...echange(1), consigneLe: ilYa(1) };
    // L'échange d'après la libération réserve, l'étape d'avant n'allonge rien.
    expect(reserver([apres], [etape(200, 5)], liberations)?.jusquAu.getTime()).toBe(addDays(ilYa(1), 90).getTime());
    // En jours CIVILS, comme le service (`addDays`) : à cheval sur le passage à
    // l'heure d'été, 90 jours ne font pas 90 × 24 h.
  });
});

// ---------------------------------------------------------------------------
//  Le service : ce que charge `reservationsDesContacts`, et le mode appel
// ---------------------------------------------------------------------------

const tous = (surcharge: Partial<FiltresBase> = {}): FiltresBase => ({ ...FILTRES_PAR_DEFAUT, statut: "TOUS", ...surcharge });

async function deuxCollegues() {
  const suiveur = await creerUtilisateur("MANAGER", { prenom: "Suzon" });
  const collegue = await creerUtilisateur("MANAGER", { prenom: "Colin" });
  return { suiveur, collegue };
}

/** Un contact LIBRE (sans porteur, compte libre) : visible des deux, réservé par l'échange seul. */
async function contactLibre(nom: string, optOut = false) {
  const compte = await creerCompte(`Étapes ${nom}`);
  return creerContact({ compteId: compte.id, nom, optOut });
}

const appelDecroche = (contactId: string, auteurId: string, jours: number) =>
  db.activite.create({
    data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", contactId, auteurId, issueAppel: "RAPPELER", dateActivite: ilYa(jours), creeLe: ilYa(jours) },
  });

const ordreDe = async (utilisateur: { id: string; code: string }) =>
  (await prospection.selectionnerProspects(tous(), contexteDUn(utilisateur), { maintenant: MAINTENANT })).ordre;

describe("le service : RDV pris, relance future, relance dépassée", () => {
  it("un RDV « PRIS » dans 6 mois garde le contact réservé, et hors du mode appel d'un collègue", async () => {
    const { suiveur, collegue } = await deuxCollegues();
    const contact = await contactLibre("RdvLointain");
    await appelDecroche(contact.id, suiveur.id, 100);
    await db.activite.create({
      data: { type: "RDV", sujet: "RDV", contactId: contact.id, auteurId: suiveur.id, etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: dans(180), creeLe: ilYa(100) },
    });
    const lue = (await reservations.reservationsDesContacts([contact.id], MAINTENANT)).get(contact.id);
    expect(lue?.parId).toBe(suiveur.id);
    expect(lue?.jusquAu.getTime()).toBe(dans(180).getTime());
    expect(await ordreDe(collegue)).not.toContain(contact.id);
    expect(await ordreDe(suiveur)).toContain(contact.id);
  });

  it("une relance ouverte datée dans 4 mois le garde jusqu'à sa date", async () => {
    const { suiveur, collegue } = await deuxCollegues();
    const contact = await contactLibre("RelanceFuture");
    await appelDecroche(contact.id, suiveur.id, 100);
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: dans(120), contactId: contact.id, assigneAId: suiveur.id } });
    const lue = (await reservations.reservationsDesContacts([contact.id], MAINTENANT)).get(contact.id);
    expect(lue?.jusquAu.getTime()).toBe(dans(120).getTime());
    expect(await ordreDe(collegue)).not.toContain(contact.id);
  });

  it("une relance DÉPASSÉE ne prolonge pas : plafond depuis l'échange, puis retour au pool chez un collègue", async () => {
    const { suiveur, collegue } = await deuxCollegues();
    const recent = await contactLibre("DepasseeRecente");
    await appelDecroche(recent.id, suiveur.id, 20);
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: ilYa(5), contactId: recent.id, assigneAId: suiveur.id } });
    expect((await reservations.reservationsDesContacts([recent.id], MAINTENANT)).get(recent.id)?.jusquAu.getTime()).toBe(addDays(ilYa(20), 90).getTime());

    const ancien = await contactLibre("DepasseeAncienne");
    await appelDecroche(ancien.id, suiveur.id, 100);
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: ilYa(5), contactId: ancien.id, assigneAId: suiveur.id } });
    // Une relance faite ou archivée n'est pas ouverte : elle ne prolonge pas non plus.
    await db.tache.create({ data: { titre: "Fait", echeanceLe: dans(60), statut: "FAITE", contactId: ancien.id, assigneAId: suiveur.id } });
    expect((await reservations.reservationsDesContacts([ancien.id], MAINTENANT)).get(ancien.id)).toBeUndefined();
    expect(await ordreDe(collegue)).toContain(ancien.id);
  });

  it("l'opposition prime : un opposé n'est dans le mode appel de personne, RDV à venir ou non", async () => {
    const { suiveur, collegue } = await deuxCollegues();
    const contact = await contactLibre("Oppose", true);
    await appelDecroche(contact.id, suiveur.id, 10);
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: dans(120), contactId: contact.id, assigneAId: suiveur.id } });
    expect(await ordreDe(suiveur)).not.toContain(contact.id);
    expect(await ordreDe(collegue)).not.toContain(contact.id);
  });
});

// ---------------------------------------------------------------------------
//  « Déjà contacté » sur la ligne du mode appel
// ---------------------------------------------------------------------------

describe("la liste du mode appel dit « Déjà contacté par X · le JJ/MM »", () => {
  it("un prospect revenu au pool, déjà échangé : qui, et la date du dernier vrai échange", async () => {
    const { suiveur } = await deuxCollegues();
    const contact = await contactLibre("RevenuAuPool");
    await appelDecroche(contact.id, suiveur.id, 120);
    // Un appel sans réponse plus récent n'est pas un vrai échange : la date reste celle d'avant.
    await db.activite.create({
      data: { type: "APPEL", sens: "SORTANT", sujet: "Appel", contactId: contact.id, auteurId: suiveur.id, issueAppel: "REPONDEUR", dateActivite: ilYa(100) },
    });
    const { lignes } = await decrireLignesAppel([contact.id], new Map(), MAINTENANT);
    expect(lignes[0].dejaContacte?.par).toBe("Suzon Martin");
    expect(lignes[0].dejaContacte?.le.getTime()).toBe(ilYa(120).getTime());
  });

  it("un jamais-contacté n'affiche rien, ni un contact encore réservé", async () => {
    const { suiveur } = await deuxCollegues();
    const jamais = await contactLibre("JamaisContacte");
    const reserve = await contactLibre("EncoreReserve");
    await appelDecroche(reserve.id, suiveur.id, 10);
    const { lignes } = await decrireLignesAppel([jamais.id, reserve.id], new Map(), MAINTENANT);
    expect(lignes.map((l) => l.dejaContacte)).toEqual([null, null]);
  });
});
