/**
 * Lot « Connexions API » — l'import des appels Flunter, sur réponses
 * enregistrées (aucun appel réseau). Formes : spécification publique
 * `api.flunter.com/v1/doc.json`, relue le 03/12/2026.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { importerAppelsFlunter, lireEtatFlunter } from "@/lib/services/flunter";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 11, 3, 18, 0);
let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

function appel(extra: Record<string, unknown>) {
  return {
    uuid: `appel-${unique()}`,
    from: "+33100000000",
    to: "+33600000000",
    isIncoming: false,
    callStatus: 7,
    callOutcome: null,
    callDuration: 192,
    // Gardés sur l'échange depuis le 15/12/2026 (décision de Louis, règle 25).
    transcript: "Transcription de l'appel",
    transcriptResume: "Résumé de l'appel",
    recordingUrl: null,
    voiceMailMessageUrl: null,
    createdAt: "2026-12-03T09:30:00Z",
    contact: { uuid: "c-1", email: null, name: "Inconnu" },
    campaign: null,
    user: { uuid: "u-1", email: "x", name: "x" },
    ...extra,
  };
}

/** Un faux Flunter : la liste des utilisateurs, une page d'appels, des contacts. */
function fauxFlunter(email: string, appels: unknown[], options: { statut?: number; contacts?: Record<string, unknown> } = {}) {
  const adresses: string[] = [];
  const lire: LecteurFlunter = async (adresse, init) => {
    adresses.push(adresse);
    expect(init.headers["x-api-key"]).toBe("cle-de-test");
    const statut = options.statut ?? 200;
    const chemin = new URL(adresse).pathname;
    const corps = chemin.endsWith("/users")
      ? { data: [{ uuid: "u-1", email: email.toUpperCase() }], errors: [] }
      : chemin.includes("/contacts/")
        ? { data: options.contacts?.[chemin.split("/").pop() ?? ""] ?? {}, errors: [] }
        : { data: { results: appels, totalItems: appels.length, limitPerPage: 1000, totalPages: 1, currentPage: 1 }, errors: [] };
    return { ok: statut === 200, status: statut, json: async () => corps };
  };
  return { lire, adresses };
}

afterEach(() => vi.unstubAllEnvs());

describe("importer ses appels Flunter", () => {
  it("sans clé : « non configuré », rien n'est appelé", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "");
    const moi = await creerUtilisateur("MANAGER");
    const etat = attendreReussite(await lireEtatFlunter(contexteDUn(moi)));
    expect(etat.configure).toBe(false);
    const { lire, adresses } = fauxFlunter(moi.email, []);
    expect(attendreEchec(await importerAppelsFlunter({}, contexteDUn(moi), { lire, maintenant: MAINTENANT })).message).toContain(
      "n'est pas configuré",
    );
    expect(adresses).toEqual([]);
  });

  it("consigne SES appels en cold calls, par email ou par numéro, une seule fois", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Prospect ${unique()}`);
    const parEmail = await creerContact({ email: `achat-${unique()}@prospect.fr`, compteId: compte.id, proprietaireId: moi.id });
    const telephone = `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, "0").replace(/(\d\d)(?=\d)/g, "$1 ")}`;
    const parNumero = await creerContact({ telephone, compteId: compte.id, proprietaireId: moi.id });
    const e164 = `+33${telephone.replace(/\D/g, "").slice(1)}`;

    const appels = [
      appel({ contact: { uuid: "c-a", email: parEmail.email, name: "A" } }),
      appel({ to: e164, callStatus: 4, callDuration: 0 }),
      appel({ to: "+33799999999" }),
      appel({ callStatus: 2 }),
    ];
    const { lire } = fauxFlunter(moi.email, appels);
    const contexte = contexteDUn(moi);

    const premier = attendreReussite(await importerAppelsFlunter({ jours: 7 }, contexte, { lire, maintenant: MAINTENANT }));
    expect(premier.consignes).toBe(2);
    expect(premier.ecartes.map((e) => e.motif)).toEqual([
      expect.stringContaining("Contact inconnu"),
      expect.stringContaining("pas encore terminé"),
    ]);

    const activites = await db.activite.findMany({ where: { contactId: { in: [parEmail.id, parNumero.id] } }, orderBy: { sujet: "asc" } });
    expect(activites).toHaveLength(2);
    expect(activites.every((a) => a.etapeBusiness === "COLD_CALL" && a.auteurId === moi.id && a.sourceExterne === "FLUNTER_APPEL")).toBe(true);
    expect(activites.find((a) => a.contactId === parNumero.id)?.issueAppel).toBe("NRP");
    // 15/12/2026 (décision de Louis) : la transcription et son résumé sont
    // gardés sur l'échange ; ce test exigeait leur absence, il exige leur présence.
    expect(activites.every((a) => a.transcriptFlunter === "Transcription de l'appel" && a.resumeTranscriptFlunter === "Résumé de l'appel")).toBe(true);
    // `etapeBusiness` COLD_CALL : c'est la clause même que compte `indicateurs.ts`.

    const second = attendreReussite(await importerAppelsFlunter({ jours: 7 }, contexte, { lire, maintenant: MAINTENANT }));
    expect(second).toMatchObject({ consignes: 0, dejaConnus: 2 });
  });

  it("un contact opposé au démarchage n'est pas consigné, et c'est dit", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const oppose = await creerContact({ email: `oppose-${unique()}@prospect.fr`, optOut: true, proprietaireId: moi.id });
    const { lire } = fauxFlunter(moi.email, [appel({ contact: { uuid: "c-o", email: oppose.email, name: "O" } })]);
    const bilan = attendreReussite(await importerAppelsFlunter({}, contexteDUn(moi), { lire, maintenant: MAINTENANT }));
    expect(bilan.consignes).toBe(0);
    expect(bilan.ecartes[0].motif).toContain("opposé");
  });

  it("une clé refusée donne un message, et rien n'est écrit", async () => {
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const moi = await creerUtilisateur("MANAGER");
    const { lire } = fauxFlunter(moi.email, [], { statut: 401 });
    expect(attendreEchec(await importerAppelsFlunter({}, contexteDUn(moi), { lire, maintenant: MAINTENANT })).message).toContain(
      "refuse la clé",
    );
  });
});
