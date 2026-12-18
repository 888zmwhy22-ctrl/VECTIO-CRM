/**
 * Les domaines d'une adresse email (18/12/2026) : l'entreprise que suggère un
 * invité Outlook inconnu, et le nom qu'on lui pré-remplit. Fonctions pures.
 */
import { describe, expect, it } from "vitest";
import { domaineDeLAdresse, entrepriseDuDomaine, estDomaineGrandPublic, identiteDeLInvite } from "@/lib/domaines-email";

describe("domaines d'email", () => {
  it("lit le domaine, et rien pour ce qui n'est pas une adresse", () => {
    expect(domaineDeLAdresse(" Jean@Acme.FR ")).toBe("acme.fr");
    expect(domaineDeLAdresse("pas-une-adresse")).toBeNull();
    expect(domaineDeLAdresse("x@")).toBeNull();
  });

  it("une messagerie grand public ne propose aucune entreprise", () => {
    for (const domaine of ["gmail.com", "outlook.fr", "yahoo.fr", "hotmail.com", "free.fr", "orange.fr", "wanadoo.fr"]) {
      expect(estDomaineGrandPublic(domaine)).toBe(true);
      expect(entrepriseDuDomaine(domaine)).toBeNull();
    }
  });

  it("propose le nom de l'entreprise depuis un domaine professionnel", () => {
    expect(entrepriseDuDomaine("acme-industrie.fr")).toBe("Acme Industrie");
    expect(entrepriseDuDomaine("mail.ipsen.com")).toBe("Ipsen");
    expect(entrepriseDuDomaine("bigcorp.co.uk")).toBe("Bigcorp");
    expect(entrepriseDuDomaine("localhost")).toBeNull();
  });

  it("le nom d'un invité : son nom affiché, sinon une adresse nominative, sinon rien", () => {
    expect(identiteDeLInvite({ adresse: "x@a.fr", nom: "Jean Dupont" })).toEqual({ prenom: "Jean", nom: "Dupont" });
    expect(identiteDeLInvite({ adresse: "x@a.fr", nom: "DUPONT, Jean" })).toEqual({ prenom: "Jean", nom: "Dupont" });
    expect(identiteDeLInvite({ adresse: "jean-marc.le-goff@a.fr", nom: null })).toEqual({ prenom: "Jean-Marc", nom: "Le-Goff" });
    expect(identiteDeLInvite({ adresse: "contact@a.fr", nom: null })).toEqual({ prenom: null, nom: null });
  });
});
