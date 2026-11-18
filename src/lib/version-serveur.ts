/**
 * L'empreinte publique de la version, pour `/sante` (lot 3b) : les 16
 * premiers caractères du SHA-256 de `versionCrm()`.
 *
 * Le workflow de déploiement calcule la même à partir du commit qu'il livre
 * (`printf '%s' "0.1.0+abc1234" | sha256sum`) : la comparaison prouve que le
 * bon code répond, sans afficher la version à qui la demanderait.
 *
 * À PART de `version.ts`, que le navigateur lit aussi (le pied du menu) et
 * qui n'a pas à embarquer `node:crypto`.
 */

import { createHash } from "node:crypto";
import { versionCrm } from "@/lib/version";

export function empreinteVersion(version = versionCrm()): string {
  return createHash("sha256").update(version).digest("hex").slice(0, 16);
}
