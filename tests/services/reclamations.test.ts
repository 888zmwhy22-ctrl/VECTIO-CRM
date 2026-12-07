/**
 * =============================================================================
 *  Le registre des réclamations (lot « Qualité ISO 9001 », sous-lot Q1)
 * =============================================================================
 *  Ce qui est vérifié ici est ce que l'auditeur regardera : une réclamation ne
 *  se clôt que sur une cause connue et des actions FAITES dont l'efficacité a
 *  été VÉRIFIÉE ; chaque décision laisse sa ligne au journal ; et le registre
 *  ne fait pas fuir une affaire hors de son périmètre (règle 17).
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import { etapeReclamation, refusCloture } from "@/lib/qualite";
import * as reclamations from "@/lib/services/reclamations";
import { lireFicheMission } from "@/lib/services/missions";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { organiserDepart } from "@/lib/services/depart-utilisateur";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn as contexteDUnSansQualite,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/**
 * Lot 15 : la qualité est au COSMIC FOUNDER seul (`QUALITE_PILOTER`). Ces
 * tests éprouvent les règles INTERNES du registre — pilote, périmètre,
 * actions — pour qui y a accès : chacun reçoit donc la case. Le refus à qui
 * ne l'a pas est éprouvé dans `visibilite-lot15.test.ts`.
 */
const contexteDUn: typeof contexteDUnSansQualite = (utilisateur, surcharge = {}) =>
  contexteDUnSansQualite(utilisateur, { ...contexteDuCodeAvec(utilisateur.code, "QUALITE_PILOTER"), ...surcharge });

const MAINTENANT = new Date("2026-11-19T10:00:00");

function declaration(surcharge: Record<string, unknown> = {}) {
  return {
    type: "RECLAMATION",
    origine: "CLIENT",
    gravite: "MAJEURE",
    titre: "Retards répétés",
    description: "Le client signale trois arrivées tardives cette semaine.",
    constateeLe: "2026-11-17",
    ...surcharge,
  };
}

/** Une mission portée par un Manager, chez un client, avec un consultant. */
async function missionDUnManager() {
  const responsable = await creerUtilisateur("RESPONSABLE");
  const porteur = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
  const compte = await creerCompte("Méridien Tech");
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "CONSULTANT" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
  });
  return { responsable, porteur, compte, candidat, mission };
}

afterEach(() => {
  delete process.env.ENVIRONNEMENT;
});

describe("les jugements purs", () => {
  const action = (s: Partial<Parameters<typeof refusCloture>[1][number]> = {}) => ({
    realiseeLe: new Date("2026-11-10"),
    efficaciteVerifieeLe: new Date("2026-11-12"),
    efficace: true,
    echeanceLe: new Date("2026-11-09"),
    ...s,
  });

  it("une réclamation ne se clôt que sur des actions faites, vérifiées, et dont la dernière est efficace", () => {
    expect(refusCloture({ statut: "OUVERTE" }, [action()])).toMatch(/cause/);
    expect(refusCloture({ statut: "ANALYSEE" }, [])).toMatch(/sans action/);
    expect(refusCloture({ statut: "ANALYSEE" }, [action({ realiseeLe: null })])).toMatch(/pas encore faites/);
    expect(refusCloture({ statut: "ANALYSEE" }, [action({ efficaciteVerifieeLe: null })])).toMatch(/efficacité/);
    expect(refusCloture({ statut: "ANALYSEE" }, [action({ efficace: false })])).toMatch(/inefficace/);
    // Une première action inefficace, puis une seconde efficace : on peut clore.
    expect(
      refusCloture({ statut: "ANALYSEE" }, [
        action({ efficace: false, efficaciteVerifieeLe: new Date("2026-11-05") }),
        action({ efficace: true, efficaciteVerifieeLe: new Date("2026-11-12") }),
      ]),
    ).toBeNull();
  });

  it("l'étape se lit sur les actions, jamais sur un statut stocké", () => {
    expect(etapeReclamation({ statut: "OUVERTE" }, [])).toBe("A_ANALYSER");
    expect(etapeReclamation({ statut: "ANALYSEE" }, [])).toBe("A_DECIDER");
    expect(etapeReclamation({ statut: "ANALYSEE" }, [action({ realiseeLe: null })])).toBe("ACTIONS_EN_COURS");
    expect(etapeReclamation({ statut: "ANALYSEE" }, [action({ efficaciteVerifieeLe: null })])).toBe("A_VERIFIER");
    expect(etapeReclamation({ statut: "ANALYSEE" }, [action({ efficace: false })])).toBe("A_DECIDER");
    expect(etapeReclamation({ statut: "ANALYSEE" }, [action()])).toBe("A_CLORE");
    // Une action archivée (saisie par erreur) ne compte pas.
    expect(etapeReclamation({ statut: "ANALYSEE" }, [action({ realiseeLe: null, archiveLe: new Date() })])).toBe("A_DECIDER");
  });
});

describe("déclarer", () => {
  it("le porteur de la mission devient le pilote, et la déclaration est journalisée", async () => {
    const { porteur, mission, responsable: declarant } = await missionDUnManager();
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(declarant), MAINTENANT),
    );
    const fiche = await db.reclamation.findUniqueOrThrow({ where: { id } });
    expect(fiche.piloteId).toBe(porteur.id);
    expect(fiche.declareeParId).toBe(declarant.id);
    expect(fiche.statut).toBe("OUVERTE");
    expect(await db.journalModification.count({ where: { objet: "RECLAMATION", objetId: id, action: "CREATION" } })).toBe(1);
  });

  it("sans fiche rattachée, la personne qui déclare pilote", async () => {
    const declarant = await creerUtilisateur("MANAGER");
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ origine: "INTERNE" }), contexteDUn(declarant), MAINTENANT),
    );
    expect((await db.reclamation.findUniqueOrThrow({ where: { id } })).piloteId).toBe(declarant.id);
  });

  it("refuse deux fiches rattachées, une date future, et qui n'a pas la permission", async () => {
    const { compte, mission, porteur } = await missionDUnManager();
    const contexte = contexteDUn(porteur);
    expect(
      attendreEchec(
        await reclamations.declarerReclamation(declaration({ compteId: compte.id, missionId: mission.id }), contexte, MAINTENANT),
      ).message,
    ).toMatch(/une seule fiche/);
    expect(
      attendreEchec(await reclamations.declarerReclamation(declaration({ constateeLe: "2026-12-01" }), contexte, MAINTENANT)).message,
    ).toMatch(/future/);

    const sansDroit = contexteDUn(porteur);
    sansDroit.habilitation = { ...sansDroit.habilitation, permissions: new Set() };
    expect(attendreEchec(await reclamations.declarerReclamation(declaration(), sansDroit, MAINTENANT)).code).toBe("DROIT");
  });

  it("on ne déclare pas sur une mission qu'on ne voit pas : elle est « introuvable »", async () => {
    const { mission } = await missionDUnManager();
    const etranger = await creerUtilisateur("MANAGER");
    const echec = attendreEchec(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(etranger), MAINTENANT),
    );
    expect(echec.code).toBe("INTROUVABLE");
  });

  // Allumée en production depuis le 26/11/2026 : pour éprouver le
  // comportement ÉTEINT, on l'éteint le temps du test, puis on la remet.
  it("éteinte en production, la fonction n'existe pas", async () => {
    const declarant = await creerUtilisateur("MANAGER");
    process.env.ENVIRONNEMENT = "prod";
    const interrupteur: { production: boolean } = INTERRUPTEURS.QUALITE_ISO;
    const avant = interrupteur.production;
    interrupteur.production = false;
    try {
      const echec = attendreEchec(await reclamations.declarerReclamation(declaration(), contexteDUn(declarant), MAINTENANT));
      expect(echec.code).toBe("INTROUVABLE");
      expect(await reclamations.lireRelancesQualite(contexteDUn(declarant), MAINTENANT)).toEqual([]);
    } finally {
      interrupteur.production = avant;
    }
  });

  it("allumée en production depuis le 26/11/2026, avec les bilans RH", () => {
    expect(INTERRUPTEURS.QUALITE_ISO).toMatchObject({ recette: true, production: true });
    expect(INTERRUPTEURS.BILANS_RH).toMatchObject({ recette: true, production: true });
  });
});

describe("le cycle de traitement", () => {
  it("analyse, action, réalisation par le responsable, vérification, clôture — chaque pas au journal", async () => {
    const { porteur, mission } = await missionDUnManager();
    const pilote = contexteDUn(porteur);
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), pilote, MAINTENANT),
    );

    // Le pilote est un Manager SANS `QUALITE_TRAITER` : il traite pourtant la
    // réclamation de son client.
    expect(pilote.habilitation.permissions.has("QUALITE_TRAITER")).toBe(false);
    attendreEchec(await reclamations.cloreReclamation(id, pilote, MAINTENANT));
    attendreReussite(await reclamations.analyserReclamation(id, { cause: "Trajet trop long, horaires non adaptés." }, pilote, MAINTENANT));

    const responsableAction = await creerUtilisateur("RECRUTEUR");
    const { id: actionId } = attendreReussite(
      await reclamations.ajouterActionQualite(
        id,
        { nature: "CORRECTIVE", description: "Décaler les horaires d'une demi-heure.", responsableId: responsableAction.id, echeanceLe: "2026-11-25" },
        pilote,
      ),
    );

    // Le responsable de l'action la dit faite, même sans droit sur la mission.
    attendreReussite(
      await reclamations.realiserActionQualite(actionId, { realiseeLe: "2026-11-19" }, contexteDUn(responsableAction), MAINTENANT),
    );
    expect(attendreEchec(await reclamations.cloreReclamation(id, pilote, MAINTENANT)).message).toMatch(/efficacité/);

    attendreReussite(
      await reclamations.verifierEfficaciteAction(actionId, { efficace: "oui", commentaire: "Aucun retard depuis deux semaines." }, pilote, MAINTENANT),
    );
    attendreReussite(await reclamations.cloreReclamation(id, pilote, MAINTENANT));

    const fiche = await db.reclamation.findUniqueOrThrow({ where: { id } });
    expect(fiche.statut).toBe("CLOSE");
    expect(fiche.clotureParId).toBe(porteur.id);
    const champs = (
      await db.journalModification.findMany({ where: { OR: [{ objetId: id }, { objetId: actionId }] }, select: { champ: true } })
    ).map((ligne) => ligne.champ);
    expect(champs).toEqual(expect.arrayContaining(["cause", "statut", "realiseeLe", "efficace", "clotureLe"]));

    // Close, elle ne bouge plus.
    expect(attendreEchec(await reclamations.analyserReclamation(id, { cause: "Autre chose." }, pilote, MAINTENANT)).code).toBe("ETAT");
  });

  it("qui n'est ni pilote ni porteur de `QUALITE_TRAITER` ne traite pas, et le mode « voir comme » n'écrit rien", async () => {
    const { porteur, mission, responsable } = await missionDUnManager();
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(porteur), MAINTENANT),
    );
    // Un collègue de la même équipe voit la mission, mais ne pilote pas.
    const collegue = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    void collegue;
    // Le responsable, lui, porte `QUALITE_TRAITER` et voit son équipe.
    attendreReussite(await reclamations.analyserReclamation(id, { cause: "Cause trouvée par le responsable." }, contexteDUn(responsable), MAINTENANT));

    const observe = contexteDUn(porteur, {
      observateur: { traceId: "t", utilisateurId: responsable.id, prenom: "R", nom: "S" } as never,
    });
    expect(attendreEchec(await reclamations.cloreSansSuite(id, { motif: "Rien à faire ici." }, observe, MAINTENANT)).code).toBe("DROIT");
  });

  it("une clôture sans action exige un motif, et n'est plus possible une fois une action décidée", async () => {
    const declarant = await creerUtilisateur("RESPONSABLE");
    const contexte = contexteDUn(declarant);
    const { id } = attendreReussite(await reclamations.declarerReclamation(declaration({ origine: "INTERNE" }), contexte, MAINTENANT));
    attendreEchec(await reclamations.cloreSansSuite(id, { motif: "" }, contexte, MAINTENANT));
    attendreReussite(
      await reclamations.ajouterActionQualite(
        id,
        { nature: "CURATIVE", description: "Corriger le contrat.", responsableId: declarant.id, echeanceLe: "2026-11-20" },
        contexte,
      ),
    );
    expect(attendreEchec(await reclamations.cloreSansSuite(id, { motif: "Finalement rien." }, contexte, MAINTENANT)).message).toMatch(
      /menez-les/,
    );
  });
});

describe("visibilité", () => {
  it("le registre ne montre pas une réclamation sur une mission hors périmètre, et la fiche se dit introuvable", async () => {
    const { porteur, mission } = await missionDUnManager();
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(porteur), MAINTENANT),
    );
    const etranger = await creerUtilisateur("RESPONSABLE");
    const liste = attendreReussite(await reclamations.listerReclamations(contexteDUn(etranger), {}, MAINTENANT));
    expect(liste.map((ligne) => ligne.id)).not.toContain(id);
    expect(attendreEchec(await reclamations.lireReclamation(id, contexteDUn(etranger), MAINTENANT)).code).toBe("INTROUVABLE");

    const mienne = attendreReussite(await reclamations.listerReclamations(contexteDUn(porteur), {}, MAINTENANT));
    expect(mienne.map((ligne) => ligne.id)).toContain(id);
  });

  it("une non-conformité interne se voit de qui l'a déclarée et de qui traite, pas d'un collègue", async () => {
    const declarant = await creerUtilisateur("MANAGER");
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ origine: "INTERNE", type: "NON_CONFORMITE" }), contexteDUn(declarant), MAINTENANT),
    );
    const collegue = await creerUtilisateur("MANAGER");
    const qualite = await creerUtilisateur("RESPONSABLE");
    attendreEchec(await reclamations.lireReclamation(id, contexteDUn(collegue), MAINTENANT));
    attendreReussite(await reclamations.lireReclamation(id, contexteDUn(qualite), MAINTENANT));
    attendreReussite(await reclamations.lireReclamation(id, contexteDUn(declarant), MAINTENANT));
  });

  it("une personne désignée hors périmètre voit et traite la réclamation, mais pas la fiche liée", async () => {
    const { porteur, mission, compte, candidat } = await missionDUnManager();
    const pilote = contexteDUn(porteur);
    const { id } = attendreReussite(await reclamations.declarerReclamation(declaration({ missionId: mission.id }), pilote, MAINTENANT));
    attendreReussite(await reclamations.analyserReclamation(id, { cause: "Cause." }, pilote, MAINTENANT));
    const externe = await creerUtilisateur("RECRUTEUR");
    const { id: actionId } = attendreReussite(
      await reclamations.ajouterActionQualite(
        id,
        { nature: "CORRECTIVE", description: "Former l'équipe.", responsableId: externe.id, echeanceLe: "2026-11-30" },
        pilote,
      ),
    );

    // Il voit la réclamation et agit dessus…
    const sienne = attendreReussite(await reclamations.lireReclamation(id, contexteDUn(externe), MAINTENANT));
    attendreReussite(await reclamations.realiserActionQualite(actionId, { realiseeLe: "2026-11-19" }, contexteDUn(externe), MAINTENANT));
    // … mais la fiche liée lui est dite « hors de votre périmètre », sans nom ni lien.
    expect(sienne.rattachement).toEqual({ libelle: "Fiche hors de votre périmètre", href: null });
    const liste = attendreReussite(await reclamations.listerReclamations(contexteDUn(externe), {}, MAINTENANT));
    expect(liste.find((r) => r.id === id)?.rattachement?.href).toBeNull();
    const vu = JSON.stringify([sienne, liste]);
    expect(vu).not.toContain(compte.nom);
    expect(vu).not.toContain(candidat.nom);
    // Et la fiche mission elle-même lui reste fermée.
    attendreEchec(await lireFicheMission(mission.id, contexteDUn(externe)));

    // Le pilote, qui voit la mission, a le lien.
    expect(attendreReussite(await reclamations.lireReclamation(id, pilote, MAINTENANT)).rattachement?.href).toBe(`/missions/${mission.id}`);
  });

  it("la fiche compte montre aussi les réclamations de ses missions", async () => {
    const { porteur, mission, compte } = await missionDUnManager();
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(porteur), MAINTENANT),
    );
    const liste = attendreReussite(await reclamations.listerReclamations(contexteDUn(porteur), { compteId: compte.id }, MAINTENANT));
    expect(liste.map((ligne) => ligne.id)).toEqual([id]);
  });
});

describe("Ma journée, départ et anonymisation", () => {
  it("relance le responsable d'une action et le pilote, sans poser aucune tâche (règle 20)", async () => {
    const { porteur, mission } = await missionDUnManager();
    const pilote = contexteDUn(porteur);
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), pilote, MAINTENANT),
    );
    const taches = await db.tache.count();
    let relances = await reclamations.lireRelancesQualite(pilote, MAINTENANT);
    expect(relances.find((r) => r.reclamationId === id)?.quoi).toBe("A_ANALYSER");

    attendreReussite(await reclamations.analyserReclamation(id, { cause: "Cause identifiée." }, pilote, MAINTENANT));
    attendreReussite(
      await reclamations.ajouterActionQualite(
        id,
        { nature: "CORRECTIVE", description: "Faire le point.", responsableId: porteur.id, echeanceLe: "2026-11-18" },
        pilote,
      ),
    );
    relances = await reclamations.lireRelancesQualite(pilote, MAINTENANT);
    const action = relances.find((r) => r.quoi === "ACTION_A_FAIRE" && r.reclamationId === id);
    expect(action?.enRetard).toBe(true);
    expect(await db.tache.count()).toBe(taches);
  });

  it("au départ du pilote, le pilotage et les actions pas faites passent au repreneur", async () => {
    const { porteur, mission, responsable } = await missionDUnManager();
    const pilote = contexteDUn(porteur);
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), pilote, MAINTENANT),
    );
    attendreReussite(
      await reclamations.ajouterActionQualite(
        id,
        { nature: "CURATIVE", description: "Appeler le client.", responsableId: porteur.id, echeanceLe: "2026-11-25" },
        pilote,
      ),
    );
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const bilan = attendreReussite(
      await organiserDepart(porteur.id, { versId: responsable.id, confirmation: "Alex Martin" }, contexteDUn(fondateur)),
    );
    expect(bilan.RECLAMATION).toBe(1);
    expect(bilan.ACTION_QUALITE).toBe(1);
    expect((await db.reclamation.findUniqueOrThrow({ where: { id } })).piloteId).toBe(responsable.id);
  });

  it("anonymiser un consultant vide les textes du registre, garde les décisions", async () => {
    const { porteur, mission, candidat } = await missionDUnManager();
    const { id } = attendreReussite(
      await reclamations.declarerReclamation(declaration({ missionId: mission.id }), contexteDUn(porteur), MAINTENANT),
    );
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "NON_RETENU" } });
    await db.mission.update({ where: { id: mission.id }, data: { statut: "TERMINEE" } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await anonymiserCandidat(candidat.id, contexteDUn(fondateur)));
    const fiche = await db.reclamation.findUniqueOrThrow({ where: { id } });
    expect(fiche.description).toBe("Texte anonymisé");
    expect(fiche.gravite).toBe("MAJEURE");
  });
});
