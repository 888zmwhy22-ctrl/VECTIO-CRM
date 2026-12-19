"use client";

/**
 * LE PLACEMENT ÉCLAIR (19/12/2026) : un seul écran pour mettre un candidat en
 * mission — le client (choisi, ou créé avec le placement), le poste, le TJM,
 * le contrat, les dates de chaque étape et les pièces. Tout part d'un coup :
 * le service (`placerEnMission`) écrit la chaîne en UNE transaction, ou rien.
 * Le client nouveau n'est PAS créé à part : il naît dans la même transaction.
 */

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Rocket } from "lucide-react";
import { placer, type ResultatPlacement } from "@/app/missions/placement/actions";
import { signalerNavigation } from "@/components/layout/barre-navigation";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { CONTRATS_PROPOSABLES, remunerationDe } from "@/lib/referentiels";

type Option = { id: string; libelle: string };

const PIECES_VIGILANCE = [
  { cle: "attestationVigilance", libelle: "Attestation de vigilance URSSAF (moins de 6 mois)" },
  { cle: "immatriculation", libelle: "Preuve d'immatriculation : Kbis, avis SIRENE, carte d'artisan (moins de 3 mois)" },
  { cle: "attestationFiscale", libelle: "Attestation de régularité fiscale (moins de 6 mois)" },
  { cle: "attestationRcPro", libelle: "Attestation RC Pro en cours" },
] as const;

export function FormulairePlacement({
  aujourdhui,
  candidat,
  besoin,
  comptes,
  candidats,
  societes,
  societeParDefaut,
}: {
  aujourdhui: string;
  candidat: { id: string; nom: string; typeContrat: string | null } | null;
  besoin: { id: string; titre: string; client: string; tjm: number | null } | null;
  comptes: Option[];
  candidats: Option[];
  societes: { valeur: string; libelle: string }[];
  societeParDefaut: string;
}) {
  const router = useRouter();
  const [compteId, setCompteId] = useState("");
  const [nouveauCompte, setNouveauCompte] = useState<string | null>(null);
  const [decision, setDecision] = useState("");
  const [contrat, setContrat] = useState(
    candidat?.typeContrat && candidat.typeContrat !== "LES_DEUX" ? candidat.typeContrat : "SALARIE",
  );
  const [demarrer, setDemarrer] = useState(true);
  const [resultat, setResultat] = useState<Exclude<ResultatPlacement, { succes: true }> | null>(null);
  const [enCours, demarrerEnvoi] = useTransition();

  const auTjm = remunerationDe(contrat) === "TJM";
  const optionsContrat = useMemo(() => CONTRATS_PROPOSABLES.map((c) => ({ valeur: c.valeur, libelle: c.libelle })), []);
  const erreurs = resultat?.erreurs ?? {};

  function envoyer(formulaire: HTMLFormElement) {
    const donnees = new FormData(formulaire);
    setResultat(null);
    demarrerEnvoi(async () => {
      const reponse = await placer(donnees);
      if (reponse.succes) {
        signalerNavigation();
        const rappels = reponse.rappels.length > 0 ? `&rappels=${encodeURIComponent(reponse.rappels.join("|"))}` : "";
        router.push(`/missions/placement?mission=${reponse.missionId}${rappels}`);
        return;
      }
      setResultat(reponse);
    });
  }

  return (
    <form
      data-placement-eclair=""
      className="space-y-6"
      onSubmit={(evenement) => {
        evenement.preventDefault();
        envoyer(evenement.currentTarget);
      }}
    >
      <Carte>
        <EnTeteCarte titre="Qui, chez qui" />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          {candidat ? (
            <div>
              <p className="text-xs font-medium text-texte-doux">Candidat</p>
              <p className="mt-1 text-sm font-semibold text-texte">{candidat.nom}</p>
              <input type="hidden" name="candidatId" value={candidat.id} />
            </div>
          ) : (
            <ChampFormulaire id="placement-candidat" libelle="Candidat" obligatoire erreurs={erreurs.candidatId}>
              <ListeChoix id="placement-candidat" name="candidatId" options={optionsDeFiches(candidats)} placeholder="Choisir le candidat" messageVide="Aucun candidat à placer dans votre vivier." />
            </ChampFormulaire>
          )}

          {besoin ? (
            <div>
              <p className="text-xs font-medium text-texte-doux">Besoin</p>
              <p className="mt-1 text-sm font-semibold text-texte">
                {besoin.titre} · {besoin.client}
              </p>
              <input type="hidden" name="besoinId" value={besoin.id} />
            </div>
          ) : (
            <ChampFormulaire id="placement-client" libelle="Client" obligatoire erreurs={erreurs.compteId}>
              {nouveauCompte ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-bordure px-3 py-2 text-sm" data-nouveau-client="">
                  <span>
                    Nouveau client : <strong>{nouveauCompte}</strong> (créé avec le placement)
                  </span>
                  <Bouton type="button" taille="sm" variante="fantome" onClick={() => { setNouveauCompte(null); setDecision(""); }}>
                    Changer
                  </Bouton>
                  <input type="hidden" name="nouveauCompteNom" value={nouveauCompte} />
                  {decision ? <input type="hidden" name="nouveauCompteDecision" value={decision} /> : null}
                </div>
              ) : (
                <ListeChoix
                  id="placement-client"
                  name="compteId"
                  options={optionsDeFiches(comptes)}
                  valeur={compteId}
                  surChangement={setCompteId}
                  placeholder="Choisir ou créer le client"
                  rechercheDesLe={0}
                  actionSansCorrespondance={{
                    libelle: (recherche) => `Créer l'entreprise « ${recherche} »`,
                    surChoix: (recherche) => {
                      setCompteId("");
                      setNouveauCompte(recherche.trim());
                    },
                  }}
                />
              )}
            </ChampFormulaire>
          )}

          {!besoin && societes.length > 1 ? (
            <ChampFormulaire id="placement-societe" libelle="Société">
              <ListeChoix id="placement-societe" name="entite" options={societes} valeurInitiale={societes.some((s) => s.valeur === societeParDefaut) ? societeParDefaut : societes[0].valeur} />
            </ChampFormulaire>
          ) : null}

          {!besoin ? (
            <ChampFormulaire id="placement-poste" libelle="Poste" obligatoire erreurs={erreurs.poste}>
              <Champ id="placement-poste" name="poste" placeholder="Data Engineer" />
            </ChampFormulaire>
          ) : null}
        </div>
        {resultat?.ressemblances?.length ? (
          <div className="border-t border-bordure px-5 py-4 text-sm" data-ressemblances="">
            <p className="text-texte">Un client au nom voisin existe. Le nouveau est :</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {resultat.ressemblances.map((voisin) => (
                <Bouton key={voisin.id} type="button" taille="sm" variante={decision === `FILIALE:${voisin.id}` ? "principal" : "secondaire"} onClick={() => setDecision(`FILIALE:${voisin.id}`)}>
                  Filiale de {voisin.nom}
                </Bouton>
              ))}
              <Bouton type="button" taille="sm" variante={decision === "DISTINCTE" ? "principal" : "secondaire"} onClick={() => setDecision("DISTINCTE")}>
                Une entité distincte
              </Bouton>
            </div>
          </div>
        ) : null}
      </Carte>

      <Carte>
        <EnTeteCarte titre="Conditions" />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <ChampFormulaire id="placement-tjm" libelle="TJM vendu (€)" obligatoire erreurs={erreurs.tjmVendu}>
            <Champ id="placement-tjm" name="tjmVendu" type="number" min={1} max={5000} defaultValue={besoin?.tjm ?? ""} />
          </ChampFormulaire>
          <ChampFormulaire id="placement-contrat" libelle="Type de contrat" obligatoire erreurs={erreurs.contrat}>
            <ListeChoix id="placement-contrat" name="contrat" options={optionsContrat} valeur={contrat} surChangement={setContrat} />
          </ChampFormulaire>
          {auTjm ? (
            <ChampFormulaire id="placement-tjm-achat" libelle="TJM d'achat (€)">
              <Champ id="placement-tjm-achat" name="tjmPropose" type="number" min={1} max={5000} />
            </ChampFormulaire>
          ) : (
            <ChampFormulaire id="placement-salaire" libelle="Salaire brut">
              <ChampSalaire id="placement-salaire" name="salaireCentimes" compact />
            </ChampFormulaire>
          )}
        </div>
      </Carte>

      <Carte>
        <EnTeteCarte titre="Dates de chaque étape" />
        <div className="grid gap-4 p-5 md:grid-cols-4">
          <ChampFormulaire id="placement-rplus" libelle="R+ (client)" aide="Une date passée ne compte pas dans le mois en cours." erreurs={erreurs.dateRPlus}>
            <Champ id="placement-rplus" name="dateRPlus" type="date" defaultValue={aujourdhui} max={aujourdhui} />
          </ChampFormulaire>
          <ChampFormulaire id="placement-rhplus" libelle="RH+ (contrat)" erreurs={erreurs.dateRhPlus}>
            <Champ id="placement-rhplus" name="dateRhPlus" type="date" defaultValue={aujourdhui} max={aujourdhui} />
          </ChampFormulaire>
          <ChampFormulaire id="placement-dplus" libelle="Démarrage (D+)" erreurs={erreurs.dateDemarrage}>
            <Champ id="placement-dplus" name="dateDemarrage" type="date" defaultValue={aujourdhui} />
          </ChampFormulaire>
          <ChampFormulaire id="placement-fin" libelle="Fin prévue">
            <Champ id="placement-fin" name="finPrevueLe" type="date" />
          </ChampFormulaire>
        </div>
        <label className="flex items-center gap-2 border-t border-bordure px-5 py-3 text-sm text-texte">
          <input type="checkbox" name="demarrer" checked={demarrer} onChange={(e) => setDemarrer(e.target.checked)} data-placement-demarrer="" />
          Le consultant a démarré : faire le D+ maintenant
          <span className="text-xs text-texte-doux">(sinon la mission reste « à démarrer »)</span>
        </label>
      </Carte>

      {demarrer ? (
        <Carte>
          <EnTeteCarte titre="Pièces du démarrage" />
          <div className="space-y-3 p-5">
            <ChampFormulaire id="placement-piece-contrat" libelle="Contrat signé" obligatoire aide="Exigé au D+ (règle du démarrage).">
              <ZoneDepot name="contrat" compacte aria-label="Contrat signé" />
            </ChampFormulaire>
            {!auTjm ? (
              <ChampFormulaire id="placement-piece-odm" libelle="Ordre de mission signé" aide="Facultatif : un rappel s'affichera s'il manque.">
                <ZoneDepot name="ordreDeMission" compacte aria-label="Ordre de mission signé" />
              </ChampFormulaire>
            ) : (
              [...PIECES_VIGILANCE, ...(contrat === "PORTAGE" ? [{ cle: "listeSalariesEtrangers", libelle: "Liste des salariés étrangers de la société de portage" } as const] : [])].map((piece) => (
                <div key={piece.cle} className="grid gap-2 md:grid-cols-[1fr_12rem]" data-piece-vigilance={piece.cle}>
                  <ChampFormulaire id={`placement-${piece.cle}`} libelle={piece.libelle} obligatoire>
                    <ZoneDepot name={piece.cle} compacte aria-label={piece.libelle} />
                  </ChampFormulaire>
                  <ChampFormulaire id={`placement-date-${piece.cle}`} libelle="Date de la pièce">
                    <Champ id={`placement-date-${piece.cle}`} name={`date_${piece.cle}`} type="date" max={aujourdhui} />
                  </ChampFormulaire>
                </div>
              ))
            )}
          </div>
        </Carte>
      ) : null}

      {resultat ? (
        <div role="alert" className="rounded-lg border border-danger bg-danger-doux px-4 py-3 text-sm text-texte" data-placement-refus="">
          {/* La liste dit déjà chaque manque : la phrase ne la répète pas. */}
          <p className="font-medium">{resultat.manques?.length ? "Pour ce placement, il manque :" : resultat.message}</p>
          {resultat.manques?.length ? (
            <ul className="mt-2 list-disc pl-5">
              {resultat.manques.map((manque) => (
                <li key={`${manque.code}-${manque.libelle}`}>{manque.libelle}</li>
              ))}
            </ul>
          ) : null}
          {resultat.manques?.some((manque) => manque.code === "DEMARRAGE_CONFIRMATION") ? (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" name="confirmerMalgreConflit" value="true" /> Je confirme le démarrage malgré ces engagements
            </label>
          ) : null}
        </div>
      ) : null}

      {/* La bulle d'actions flotte en bas à droite : le bouton reste au-dessus d'elle. */}
      <div className="flex justify-end pb-24">
        <Bouton type="submit" variante="principal" taille="lg" disabled={enCours} data-placement-envoyer="">
          {enCours ? <Loader2 aria-hidden className="mr-2 size-4 animate-spin" /> : <Rocket aria-hidden className="mr-2 size-4" />}
          Mettre en mission
        </Bouton>
      </div>
    </form>
  );
}
