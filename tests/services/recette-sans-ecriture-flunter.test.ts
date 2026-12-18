/**
 * LA RECETTE N'ÉCRIT JAMAIS DANS L'ORGANISATION FLUNTER LIVE (incident du
 * 18/12/2026 : 457 contacts retirés d'une campagne live entre 10 h 52 et
 * 11 h 44, par la clé API). Tant que la recette partage l'organisation de la
 * production, `ENVOI_FLUNTER` et `FLUNTER_AUTO` y sont COUPÉS (règle 40) ; la
 * production ne change pas. Avec une clé posée, aucun rattrapage ne doit
 * envoyer une seule requête à Flunter depuis la recette.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fonctionActive, INTERRUPTEURS, interrupteurAllume } from "@/lib/interrupteurs";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import {
  relireAppelsFlunterSiDu,
  retirerLesReservesDesCampagnes,
  signalerOppositionsAFlunter,
} from "@/lib/services/flunter-envoi";
import { retirerLesSortisDesCampagnes, viderLesCampagnesDeLaListe } from "@/lib/services/flunter-sorties";
import { contexteDUn, creerUtilisateur } from "../outils";

afterEach(() => vi.unstubAllEnvs());

describe("la recette ne touche pas à l'organisation Flunter live", () => {
  it("ENVOI_FLUNTER et FLUNTER_AUTO : coupés en recette, inchangés en production", () => {
    for (const cle of ["ENVOI_FLUNTER", "FLUNTER_AUTO"] as const) {
      expect(interrupteurAllume(INTERRUPTEURS[cle], "recette"), cle).toBe(false);
      expect(interrupteurAllume(INTERRUPTEURS[cle], "production"), cle).toBe(true);
      expect(fonctionActive(cle, { ENVIRONNEMENT: "recette" }), cle).toBe(false);
      expect(fonctionActive(cle, { ENVIRONNEMENT: "prod" }), cle).toBe(true);
    }
  });

  it("clé posée, en recette : aucun rattrapage n'envoie une requête à Flunter", async () => {
    const utilisateur = await creerUtilisateur("MANAGER");
    vi.stubEnv("ENVIRONNEMENT", "recette");
    vi.stubEnv("FLUNTER_CLE_API", "cle-de-test");
    const lire = vi.fn(async () => {
      throw new Error("La recette a appelé Flunter.");
    }) as unknown as LecteurFlunter;
    const options = { lire, pause: 0 };

    expect(await signalerOppositionsAFlunter(options)).toBe(0);
    expect(await retirerLesReservesDesCampagnes(options)).toBe(0);
    expect((await retirerLesSortisDesCampagnes(options)).retires).toBe(0);
    expect(await viderLesCampagnesDeLaListe("une-liste", options)).toBe(0);
    expect(await relireAppelsFlunterSiDu(contexteDUn(utilisateur), options)).toBe(false);
    expect(lire).not.toHaveBeenCalled();
  });
});
