/**
 * =============================================================================
 *  Documentation de l'API
 * =============================================================================
 *  La même liste d'opérations que l'API sert, lue depuis le catalogue et
 *  rendue avec les composants du CRM.
 *
 *  POURQUOI PAS SCALAR OU REDOC : les deux sont excellents, et tous deux se
 *  chargent depuis un CDN. La politique de sécurité du contenu du projet
 *  n'autorise que `'self'` (voir `src/middleware.ts`), et la relâcher pour
 *  faire joli sur un écran interne serait un mauvais échange. Cette page
 *  suffit à savoir quoi appeler ; le document `openapi.json`, lui, se donne à
 *  n'importe quel outil capable de le lire.
 * =============================================================================
 */

import type { Metadata } from "next";
import { z } from "zod";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { OPERATIONS, type Operation } from "@/lib/api/catalogue";
import { champsObligatoires, VERSION_API } from "@/lib/api/openapi";
import { libellePermission } from "@/lib/permissions";
import { libelle, OBJETS_JOURNALISES } from "@/lib/referentiels";

export const metadata: Metadata = { title: "API" };
export const dynamic = "force-dynamic";

/** Les tons rappellent ce que fait la méthode : lire, créer, corriger. */
const TONS_METHODE = {
  GET: "info",
  POST: "succes",
  PATCH: "attention",
} as const;

function groupees() {
  const groupes = new Map<string, Operation[]>();
  for (const operation of OPERATIONS) {
    const nom = libelle(OBJETS_JOURNALISES, operation.objet) ?? operation.objet;
    groupes.set(nom, [...(groupes.get(nom) ?? []), operation]);
  }
  return [...groupes.entries()];
}

/** Les champs qu'une écriture exige, pour les lire d'un coup d'œil. */
function obligatoires(operation: Operation): string[] {
  if (!operation.ecrit) return [];
  return champsObligatoires(operation.entree as z.ZodType) ?? [];
}

export default function PageDocumentationApi() {
  return (
    <>
      <EnTetePage
        titre="API"
        sousTitre={`Version ${VERSION_API} — ${OPERATIONS.length} opérations, au-dessus de la même couche de services que l'interface.`}
      />

      <div className="space-y-6 p-8">
        <Carte>
          <EnTeteCarte
            titre="S'authentifier"
            sousTitre="Chaque appel porte un jeton ; sans lui, l'API répond 401."
          />
          <div className="space-y-4 p-5 text-sm leading-relaxed text-texte-doux">
            <p>
              Présentez le jeton dans l&apos;en-tête{" "}
              <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                Authorization: Bearer …
              </code>
              . En ligne, c&apos;est un jeton d&apos;accès Microsoft Entra ID. En local,
              c&apos;est l&apos;un de ceux déclarés dans{" "}
              <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                JETONS_API_LOCAUX
              </code>
              .
            </p>
            <p>
              L&apos;en-tête{" "}
              <code className="rounded bg-surface-haute px-1.5 py-0.5 text-xs text-texte">
                X-Vectio-Entite
              </code>{" "}
              choisit l&apos;entité de travail. Sans lui, vous agissez pour l&apos;entité par
              défaut.
            </p>
          </div>
        </Carte>

        <Carte>
          <EnTeteCarte
            titre="Ce que l'API garantit"
            sousTitre="Les mêmes règles que l'écran, parce que c'est le même code dessous."
          />
          <ul className="space-y-3 p-5 text-sm leading-relaxed text-texte-doux">
            <li>
              <strong className="text-texte">Rien ne se supprime.</strong> Les données métier
              s&apos;archivent et se restaurent : aucune opération <code>DELETE</code>{" "}
              n&apos;existe, et ce n&apos;est pas un oubli.
            </li>
            <li>
              <strong className="text-texte">Vous ne voyez que votre périmètre.</strong> Besoins,
              positionnements et missions sont cloisonnés : les vôtres et ceux des personnes
              placées sous vous. Comptes, contacts et candidats sont partagés par tout le groupe.
            </li>
            <li>
              <strong className="text-texte">Toute écriture laisse une trace.</strong> Elle
              apparaît dans l&apos;historique de la fiche avec la mention « API », à côté du nom
              de la personne au nom de qui le jeton agit.
            </li>
            <li>
              <strong className="text-texte">La rémunération d&apos;un consultant est
              réservée</strong> à qui porte la permission « {libellePermission("FINANCE_VOIR_COUTS")} »,
              et seulement dans son périmètre. Pour les autres, le champ revient vide.
            </li>
            <li>
              Le document{" "}
              <a
                href="/api/v1/openapi.json"
                className="text-marque-texte underline-offset-2 transition-colors hover:text-marque-texte-fort hover:underline"
              >
                openapi.json
              </a>{" "}
              décrit chaque requête au champ près. Il est fabriqué depuis les schémas qui
              valident réellement les appels : il ne peut pas être en retard sur le code.
            </li>
          </ul>
        </Carte>

        {groupees().map(([groupe, operations]) => (
          <Carte key={groupe} className="overflow-hidden">
            <EnTeteCarte titre={groupe} sousTitre={`${operations.length} opération(s)`} />
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Méthode</Th>
                  <Th>Adresse</Th>
                  <Th>Ce qu&apos;elle fait</Th>
                  <Th>Outil IA</Th>
                  <Th>Champs obligatoires</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {operations.map((operation) => {
                  const requis = obligatoires(operation);
                  return (
                    <LigneTableau key={`${operation.methode} ${operation.chemin}`}>
                      <Td>
                        <Badge ton={TONS_METHODE[operation.methode]} petit>
                          {operation.methode}
                        </Badge>
                      </Td>
                      <Td>
                        <code className="text-xs text-texte">/api/v1{operation.chemin}</code>
                      </Td>
                      <Td className="max-w-[26rem]">
                        <p className="text-sm text-texte-doux">{operation.resume}</p>
                      </Td>
                      <Td>
                        <code className="text-xs text-texte-faible">{operation.nom}</code>
                      </Td>
                      <Td>
                        {operation.ecrit ? (
                          <code className="text-xs text-texte-faible">
                            {requis.length > 0 ? requis.join(", ") : "aucun"}
                          </code>
                        ) : (
                          <span className="text-xs text-texte-faible">—</span>
                        )}
                      </Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
          </Carte>
        ))}
      </div>
    </>
  );
}
