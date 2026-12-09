"use client";

/**
 * =============================================================================
 *  Le dossier « bilans, entretiens et formations » d'une personne (Q3b)
 * =============================================================================
 *  L'écran ne propose que ce que le service accepterait (`droits`,
 *  `modifiable`), mais c'est le service qui décide (règle 15).
 *
 *  LE RAPPEL « aucune donnée sensible » est en tête de page et sous chaque
 *  zone de texte (décision de Louis du 19/11/2026).
 * =============================================================================
 */

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { Bouton, Carte, Champ, EnTeteCarte, ZoneTexte } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import {
  RAPPEL_DONNEES_SENSIBLES,
  REDACTEURS_RUBRIQUE,
  STATUTS_BILAN,
  TYPES_ENTRETIEN_PARCOURS,
  lireReferentiel,
} from "@/lib/referentiels";
import type { DossierRh } from "@/lib/services/competences";
import { formaterDate } from "@/lib/utils";
import type { ResultatAction } from "@/lib/validations";
import * as actions from "@/app/rh/actions";

function aujourdhui(): string {
  const local = new Date();
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

function valeurDate(date: Date | null): string {
  if (!date) return "";
  const local = new Date(date);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

function useGeste() {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  function lancer(appel: () => Promise<ResultatAction>, apres?: () => void) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await appel();
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      apres?.();
      router.refresh();
    });
  }
  return { enCours, erreur, lancer };
}

function Erreur({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  ) : null;
}

function Envoi({ enCours, children, variante = "principal" }: { enCours: boolean; children: ReactNode; variante?: "principal" | "secondaire" }) {
  return (
    <Bouton type="submit" variante={variante} taille="sm" disabled={enCours}>
      {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
      {children}
    </Bouton>
  );
}

export function RappelSensible() {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-attention bg-attention-doux px-4 py-3 text-sm text-texte">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-attention" aria-hidden />
      {RAPPEL_DONNEES_SENSIBLES}
    </p>
  );
}

export function DossierRhVue({ dossier }: { dossier: DossierRh }) {
  return (
    <div className="space-y-6">
      <RappelSensible />
      <Situation dossier={dossier} />
      {dossier.concernee ? (
        <>
          <Bilans dossier={dossier} />
          <Entretiens dossier={dossier} />
          <Formations dossier={dossier} />
          <VisitesMedicales dossier={dossier} />
        </>
      ) : null}
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Situation : date d'entrée, manager, échéance
// -----------------------------------------------------------------------------

function Situation({ dossier }: { dossier: DossierRh }) {
  const geste = useGeste();
  const { personne, droits, echeance } = dossier;
  return (
    <Carte>
      <EnTeteCarte titre="Situation" sousTitre={dossier.responsable ? `Responsable : ${dossier.responsable}` : "Aucun responsable actif dans la ligne."} />
      <div className="space-y-4 px-5 py-4 text-sm">
        {!dossier.concernee ? (
          <p className="text-texte-doux">Pas de bilan ni d&apos;entretien de parcours : {dossier.motifNonConcerne ?? "personne non concernée"}.</p>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48">
            <p className="text-xs text-texte-doux">Date d&apos;entrée</p>
            <p className="text-texte">{dossier.entreeLe ? formaterDate(dossier.entreeLe) : "À renseigner"}</p>
            {dossier.entreeProposee ? (
              <p className="text-xs text-texte-faible">Proposée : {formaterDate(dossier.entreeProposee)} (démarrage de la première mission)</p>
            ) : null}
          </div>
          {droits.rh ? (
            <form className="flex items-end gap-2" action={(donnees) => geste.lancer(() => actions.definirDateEntree(personne, donnees))}>
              <ChampFormulaire id="entreeLe" libelle="Confirmer la date d'entrée" className="w-48">
                <Champ id="entreeLe" name="entreeLe" type="date" max={aujourdhui()} defaultValue={valeurDate(dossier.entreeLe ?? dossier.entreeProposee)} required />
              </ChampFormulaire>
              <Envoi enCours={geste.enCours} variante="secondaire">
                Enregistrer
              </Envoi>
            </form>
          ) : null}
        </div>

        {dossier.manager ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48">
              <p className="text-xs text-texte-doux">Manager</p>
              <p className="text-texte">{dossier.manager.nom ?? "Aucun"}</p>
              {dossier.manager.propose ? <p className="text-xs text-texte-faible">Proposé : {dossier.manager.propose.nom} (porteur de la mission)</p> : null}
            </div>
            {droits.choisirManager ? (
              <form className="flex items-end gap-2" action={(donnees) => geste.lancer(() => actions.definirManager(personne.id, donnees))}>
                <ChampFormulaire id="managerId" libelle="Confirmer le manager" className="w-64">
                  <ListeChoix id="managerId" name="managerId" options={dossier.personnesActives} valeurInitiale={dossier.manager.id ?? dossier.manager.propose?.id ?? undefined} />
                </ChampFormulaire>
                <Envoi enCours={geste.enCours} variante="secondaire">
                  Enregistrer
                </Envoi>
              </form>
            ) : null}
          </div>
        ) : null}

        {personne.genre === "UTILISATEUR" && droits.rh ? (
          <form className="flex flex-wrap items-end gap-2" action={(donnees) => geste.lancer(() => actions.declarerNonConcerne(personne.id, donnees))}>
            <ChampFormulaire id="motifNonConcerne" libelle="Hors bilans et entretiens (motif — vide : concerné)" className="min-w-72 flex-1">
              <Champ id="motifNonConcerne" name="motif" maxLength={300} defaultValue={dossier.motifNonConcerne ?? ""} placeholder="Mandataire social, dirigeant non salarié…" />
            </ChampFormulaire>
            <Envoi enCours={geste.enCours} variante="secondaire">
              Enregistrer
            </Envoi>
          </form>
        ) : null}

        {echeance ? (
          echeance.manque === "DATE_ENTREE" ? (
            <p className="text-attention">Prochain entretien de parcours : la date d&apos;entrée manque pour le calculer.</p>
          ) : (
            <p className={echeance.enRetard ? "text-danger" : echeance.alerte ? "text-attention" : "text-texte"}>
              {lireReferentiel(TYPES_ENTRETIEN_PARCOURS, echeance.type).libelle} : {echeance.enRetard ? "en retard depuis le" : "dû le"} {formaterDate(echeance.dueLe)}
              {echeance.sansFormation ? " — aucune formation non obligatoire connue sur la période (abondement du CPF possible)." : ""}
            </p>
          )
        ) : null}
        <Erreur message={geste.erreur} />
      </div>
    </Carte>
  );
}

// -----------------------------------------------------------------------------
//  Bilans
// -----------------------------------------------------------------------------

function Bilans({ dossier }: { dossier: DossierRh }) {
  const geste = useGeste();
  const attendu = dossier.bilanAttendu;
  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Bilans annuels"
        sousTitre="Le responsable rédige et soumet ; le collaborateur écrit ses rubriques et valide ; le responsable valide : le bilan est figé."
        action={
          attendu && dossier.droits.responsable ? (
            <Bouton type="button" variante="principal" taille="sm" disabled={geste.enCours} onClick={() => geste.lancer(() => actions.ouvrirBilan(dossier.personne, attendu.annee))}>
              <Plus className="size-4" />
              Ouvrir le bilan {attendu.annee}
            </Bouton>
          ) : null
        }
      />
      {attendu ? (
        <p className={`border-b border-bordure px-5 py-2 text-sm ${attendu.enRetard ? "text-danger" : "text-texte-doux"}`}>
          Bilan {attendu.annee} attendu au plus tard le {formaterDate(attendu.echeanceLe)}
          {attendu.enRetard ? " — en retard" : ""}.
        </p>
      ) : null}
      <div className="px-5">
        <Erreur message={geste.erreur} />
      </div>
      {dossier.bilans.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucun bilan.</p> : null}
      <div className="divide-y divide-bordure">
        {dossier.bilans.map((bilan) => (
          <Bilan key={bilan.id} dossier={dossier} bilan={bilan} />
        ))}
      </div>
    </Carte>
  );
}

function Bilan({ dossier, bilan }: { dossier: DossierRh; bilan: DossierRh["bilans"][number] }) {
  const geste = useGeste();
  const [reouverture, setReouverture] = useState(false);
  const statut = lireReferentiel(STATUTS_BILAN, bilan.statut);
  const { droits } = dossier;
  const consultant = dossier.personne.genre === "CANDIDAT";

  return (
    <section className="space-y-4 px-5 py-4" aria-label={`Bilan ${bilan.annee}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-texte">Bilan {bilan.annee}</h3>
        <Badge ton={statut.ton} petit>
          {statut.libelle}
        </Badge>
        <span className="text-xs text-texte-faible">Modèle n° {bilan.version}</span>
      </div>
      {bilan.motifReouverture && bilan.rouvertLe ? (
        <p className="text-xs text-texte-doux">
          Rouvert le {formaterDate(bilan.rouvertLe)} : {bilan.motifReouverture}
        </p>
      ) : null}

      {bilan.rubriques.map((rubrique) => (
        <Rubrique key={rubrique.id} bilanId={bilan.id} rubrique={rubrique} />
      ))}

      <div className="space-y-1 text-xs text-texte-doux">
        {bilan.soumisLe ? <p>Soumis le {formaterDate(bilan.soumisLe)}.</p> : null}
        {bilan.valideCollaborateurLe ? (
          <p>
            Validé par le collaborateur le {formaterDate(bilan.valideCollaborateurLe)}
            {consultant && bilan.valideCollaborateurPar ? ` (enregistré par ${bilan.valideCollaborateurPar})` : ""}
            {bilan.documentSigneId ? (
              <>
                {" · "}
                <Link href={`/documents/${bilan.documentSigneId}`} className="text-marque-texte hover:text-marque-texte-fort">
                  bilan signé
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        {bilan.valideResponsableLe ? (
          <p>
            Validé par le responsable le {formaterDate(bilan.valideResponsableLe)}
            {bilan.valideResponsablePar ? ` (${bilan.valideResponsablePar})` : ""}.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {bilan.statut === "BROUILLON" && droits.responsable ? (
          <Bouton type="button" variante="principal" taille="sm" disabled={geste.enCours} onClick={() => geste.lancer(() => actions.soumettreBilan(bilan.id))}>
            Soumettre au collaborateur
          </Bouton>
        ) : null}
        {bilan.statut === "SOUMIS" && droits.moi ? (
          <Bouton type="button" variante="principal" taille="sm" disabled={geste.enCours} onClick={() => geste.lancer(() => actions.validerMonBilan(bilan.id))}>
            <Check className="size-4" />
            Je valide mon bilan
          </Bouton>
        ) : null}
        {bilan.statut === "VALIDE_COLLABORATEUR" && droits.responsable ? (
          <Bouton type="button" variante="principal" taille="sm" disabled={geste.enCours} onClick={() => geste.lancer(() => actions.validerCommeResponsable(bilan.id))}>
            <Check className="size-4" />
            Valider comme responsable
          </Bouton>
        ) : null}
        {(bilan.statut === "VALIDE" || bilan.statut === "VALIDE_COLLABORATEUR") && droits.responsable && !reouverture ? (
          <Bouton type="button" variante="fantome" taille="sm" onClick={() => setReouverture(true)}>
            Rouvrir…
          </Bouton>
        ) : null}
      </div>

      {bilan.statut === "SOUMIS" && consultant && droits.responsable ? (
        <form className="space-y-2 rounded-lg border border-bordure px-4 py-3" action={(donnees) => geste.lancer(() => actions.validerPourLeConsultant(bilan.id, donnees))}>
          <p className="text-sm text-texte">
            Le consultant n&apos;a pas d&apos;accès au CRM : déposez le bilan qu&apos;il a signé pour enregistrer sa validation.
          </p>
          <ZoneDepot name="fichier" requis aria-label="Bilan signé" texte="Glisse le bilan signé ici ou clique pour le choisir" />
          <Envoi enCours={geste.enCours}>Enregistrer sa validation</Envoi>
        </form>
      ) : null}

      {reouverture ? (
        <form className="space-y-2" action={(donnees) => geste.lancer(() => actions.rouvrirBilan(bilan.id, donnees), () => setReouverture(false))}>
          <ChampFormulaire id={`motif-${bilan.id}`} libelle="Motif (facultatif)" aide="Les deux validations seront effacées.">
            <ZoneTexte id={`motif-${bilan.id}`} name="motif" rows={2} maxLength={600} />
          </ChampFormulaire>
          <Envoi enCours={geste.enCours}>Rouvrir le bilan</Envoi>
        </form>
      ) : null}
      <Erreur message={geste.erreur} />
    </section>
  );
}

function Rubrique({ bilanId, rubrique }: { bilanId: string; rubrique: DossierRh["bilans"][number]["rubriques"][number] }) {
  const geste = useGeste();
  const [texte, setTexte] = useState(rubrique.texte);
  const [enregistre, setEnregistre] = useState(false);
  const redacteur = lireReferentiel(REDACTEURS_RUBRIQUE, rubrique.redigeePar);
  const id = `rubrique-${bilanId}-${rubrique.id}`;

  if (!rubrique.modifiable) {
    return (
      <div>
        <p className="text-xs text-texte-doux">
          {rubrique.titre} · {redacteur.libelle}
        </p>
        <p className="text-sm break-words whitespace-pre-wrap text-texte">{rubrique.texte || <span className="text-texte-faible">Non rempli.</span>}</p>
      </div>
    );
  }
  return (
    <form
      className="space-y-2"
      action={(donnees) => {
        setEnregistre(false);
        geste.lancer(() => actions.ecrireRubrique(bilanId, donnees), () => setEnregistre(true));
      }}
    >
      <input type="hidden" name="rubriqueId" value={rubrique.id} />
      <ChampFormulaire
        id={id}
        libelle={`${rubrique.titre} — ${redacteur.libelle.toLowerCase()}`}
        obligatoire={rubrique.obligatoire}
        aide={`${rubrique.aide ? `${rubrique.aide} ` : ""}${RAPPEL_DONNEES_SENSIBLES}`}
      >
        <ZoneTexte id={id} name="texte" rows={4} maxLength={6000} value={texte} onChange={(evenement) => setTexte(evenement.target.value)} />
      </ChampFormulaire>
      <div className="flex items-center gap-3">
        <Envoi enCours={geste.enCours} variante="secondaire">
          Enregistrer
        </Envoi>
        {enregistre ? <span className="text-xs text-succes">Enregistré.</span> : null}
      </div>
      <Erreur message={geste.erreur} />
    </form>
  );
}

// -----------------------------------------------------------------------------
//  Entretiens de parcours et formations
// -----------------------------------------------------------------------------

function Entretiens({ dossier }: { dossier: DossierRh }) {
  const geste = useGeste();
  const [ouvert, setOuvert] = useState(false);
  const consultant = dossier.personne.genre === "CANDIDAT";
  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Entretiens de parcours professionnel"
        sousTitre="Loi n° 2025-989 : dans l'année qui suit l'entrée, puis tous les quatre ans ; état des lieux tous les huit ans. Aucun texte ici : le compte rendu signé fait foi."
        action={
          dossier.droits.responsable && !ouvert ? (
            <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
              <Plus className="size-4" />
              Enregistrer un entretien
            </Bouton>
          ) : null
        }
      />
      {dossier.entretiens.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucun entretien enregistré.</p> : null}
      <ul className="divide-y divide-bordure">
        {dossier.entretiens.map((entretien) => (
          <li key={entretien.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
            <span className="font-medium text-texte">{lireReferentiel(TYPES_ENTRETIEN_PARCOURS, entretien.type).libelle}</span>
            <span className="text-xs text-texte-doux">
              tenu le {formaterDate(entretien.tenuLe)}
              {entretien.menePar ? ` · ${entretien.menePar}` : ""}
              {entretien.compteRenduRemisLe ? ` · compte rendu remis le ${formaterDate(entretien.compteRenduRemisLe)}` : ""}
            </span>
            {entretien.documentId ? (
              <Link href={`/documents/${entretien.documentId}`} className="text-xs text-marque-texte hover:text-marque-texte-fort">
                compte rendu signé
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
      {ouvert ? (
        <form className="space-y-4 border-t border-bordure px-5 py-4" action={(donnees) => geste.lancer(() => actions.enregistrerEntretien(dossier.personne, donnees), () => setOuvert(false))}>
          <div className="grid gap-4 sm:grid-cols-3">
            <ChampFormulaire id="type-entretien" libelle="Type" obligatoire>
              <ListeChoix id="type-entretien" name="type" options={TYPES_ENTRETIEN_PARCOURS} valeurInitiale="PARCOURS" />
            </ChampFormulaire>
            <ChampFormulaire id="tenuLe" libelle="Tenu le" obligatoire>
              <Champ id="tenuLe" name="tenuLe" type="date" max={aujourdhui()} required />
            </ChampFormulaire>
            <ChampFormulaire id="compteRenduRemisLe" libelle="Compte rendu remis le" obligatoire={!consultant}>
              <Champ id="compteRenduRemisLe" name="compteRenduRemisLe" type="date" max={aujourdhui()} required={!consultant} />
            </ChampFormulaire>
          </div>
          {consultant ? <ZoneDepot name="fichier" requis aria-label="Compte rendu signé" texte="Glisse le compte rendu signé ici ou clique pour le choisir" /> : null}
          <Erreur message={geste.erreur} />
          <div className="flex gap-2">
            <Envoi enCours={geste.enCours}>Enregistrer</Envoi>
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
              Annuler
            </Bouton>
          </div>
        </form>
      ) : null}
    </Carte>
  );
}

function Formations({ dossier }: { dossier: DossierRh }) {
  const geste = useGeste();
  const [ouvert, setOuvert] = useState(false);
  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Formations"
        sousTitre="Celles qui ne sont pas obligatoires comptent pour l'état des lieux récapitulatif."
        action={
          dossier.droits.responsable && !ouvert ? (
            <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
              <Plus className="size-4" />
              Ajouter une formation
            </Bouton>
          ) : null
        }
      />
      {dossier.formations.length === 0 ? <p className="px-5 py-4 text-sm text-texte-doux">Aucune formation enregistrée.</p> : null}
      <ul className="divide-y divide-bordure">
        {dossier.formations.map((formation) => (
          <li key={formation.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
            <span className="font-medium text-texte">{formation.intitule}</span>
            <span className="text-xs text-texte-doux">
              {formation.organisme ? `${formation.organisme} · ` : ""}
              {formaterDate(formation.debutLe)}
              {formation.finLe ? ` → ${formaterDate(formation.finLe)}` : ""}
              {formation.dureeHeures ? ` · ${formation.dureeHeures} h` : ""}
            </span>
            {formation.obligatoire ? (
              <Badge ton="neutre" petit>
                Obligatoire
              </Badge>
            ) : null}
          </li>
        ))}
      </ul>
      {ouvert ? (
        <form className="space-y-4 border-t border-bordure px-5 py-4" action={(donnees) => geste.lancer(() => actions.ajouterFormation(dossier.personne, donnees), () => setOuvert(false))}>
          <div className="grid gap-4 sm:grid-cols-2">
            <ChampFormulaire id="intitule" libelle="Intitulé" obligatoire>
              <Champ id="intitule" name="intitule" maxLength={200} required />
            </ChampFormulaire>
            <ChampFormulaire id="organisme" libelle="Organisme">
              <Champ id="organisme" name="organisme" maxLength={200} />
            </ChampFormulaire>
            <ChampFormulaire id="debutLe" libelle="Début" obligatoire>
              <Champ id="debutLe" name="debutLe" type="date" required />
            </ChampFormulaire>
            <ChampFormulaire id="finLe" libelle="Fin">
              <Champ id="finLe" name="finLe" type="date" />
            </ChampFormulaire>
            <ChampFormulaire id="dureeHeures" libelle="Durée (heures)">
              <Champ id="dureeHeures" name="dureeHeures" type="number" min={1} max={2000} />
            </ChampFormulaire>
          </div>
          <label className="flex items-center gap-2 text-sm text-texte">
            <input type="checkbox" name="obligatoire" className="size-4" />
            Formation obligatoire (hygiène, sécurité, habilitation client…)
          </label>
          <Erreur message={geste.erreur} />
          <div className="flex gap-2">
            <Envoi enCours={geste.enCours}>Enregistrer</Envoi>
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
              Annuler
            </Bouton>
          </div>
        </form>
      ) : null}
    </Carte>
  );
}


// -----------------------------------------------------------------------------
//  Visites médicales (09/12/2026, indicateurs qualité)
// -----------------------------------------------------------------------------

function VisitesMedicales({ dossier }: { dossier: DossierRh }) {
  const geste = useGeste();
  const [ouvert, setOuvert] = useState(false);
  const echeance = dossier.echeanceVisite;
  return (
    <Carte className="overflow-hidden" data-visites-medicales>
      <EnTeteCarte
        titre="Visites médicales"
        sousTitre={
          echeance
            ? `Dernière le ${formaterDate(echeance.derniereLe)} · prochaine le ${formaterDate(echeance.prochaineLe)}`
            : "Aucune visite enregistrée : l'échéance se pose avec la première."
        }
        action={
          dossier.droits.responsable && !ouvert ? (
            <Bouton type="button" variante="secondaire" taille="sm" onClick={() => setOuvert(true)}>
              <Plus className="size-4" />
              Enregistrer une visite
            </Bouton>
          ) : null
        }
      />
      {echeance?.alerte ? (
        <p className="px-5 pt-3 text-sm" data-alerte-visite>
          <Badge ton={echeance.enRetard ? "danger" : "attention"} petit>
            {echeance.enRetard ? "Échéance dépassée" : "Échéance proche"}
          </Badge>{" "}
          <span className="text-texte-doux">Prochaine visite à organiser avant le {formaterDate(echeance.prochaineLe)}.</span>
        </p>
      ) : null}
      <ul className="divide-y divide-bordure">
        {dossier.visites.map((visite) => (
          <li key={visite.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
            <span className="font-medium text-texte">Visite du {formaterDate(visite.faiteLe)}</span>
            <span className="text-xs text-texte-doux">prochaine le {formaterDate(visite.prochaineLe)}</span>
          </li>
        ))}
      </ul>
      {ouvert ? (
        <form
          className="space-y-4 border-t border-bordure px-5 py-4"
          action={(donnees) => geste.lancer(() => actions.enregistrerVisite(dossier.personne, donnees), () => setOuvert(false))}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <ChampFormulaire id="faiteLe" libelle="Date de la visite" obligatoire>
              <Champ id="faiteLe" name="faiteLe" type="date" required defaultValue={aujourdhui()} />
            </ChampFormulaire>
            <ChampFormulaire id="prochaineLe" libelle="Prochaine visite" obligatoire aide="La date portée sur l'attestation de suivi.">
              <Champ id="prochaineLe" name="prochaineLe" type="date" required />
            </ChampFormulaire>
          </div>
          <p className="text-xs text-texte-doux">L&apos;attestation reste dans SharePoint : seules les dates sont gardées ici.</p>
          <Erreur message={geste.erreur} />
          <div className="flex gap-2">
            <Envoi enCours={geste.enCours}>Enregistrer</Envoi>
            <Bouton type="button" variante="fantome" taille="sm" onClick={() => setOuvert(false)}>
              Annuler
            </Bouton>
          </div>
        </form>
      ) : null}
    </Carte>
  );
}
