"use client";

/**
 * =============================================================================
 *  Panneau Démarrage — R+ → (Propal) → RH+ → D+ en un geste (lot 11b)
 * =============================================================================
 *  UN PANNEAU, PAS UNE PAGE (règle 34) : il s'ouvre depuis la fiche mission,
 *  la checklist D+ de « Ma journée » et la colonne D+ du tableau des besoins,
 *  là où l'on est quand le consultant démarre.
 *
 *  L'ÉCRAN NE DÉCIDE RIEN. Il lit l'état calculé par le service
 *  (`lireDemarrage`), n'offre que les champs qui manquent, et c'est le refus
 *  du service, au clic, qui nomme tout ce qui reste à faire. Le bouton reste
 *  donc cliquable même quand quelque chose manque.
 * =============================================================================
 */

import { celebrer } from "@/lib/animations";
import { EVENEMENT_ANNONCE_LOCALE } from "@/lib/annonce-ouverture";
import { PropositionPropal } from "@/components/recrutement/proposition-propal";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Circle, Loader2, Rocket, X } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { Badge } from "@/components/ui/badge";
import { CONTRATS_PROPOSABLES, ETAPES_RECRUTEMENT, STATUTS_ACCORD_DEMARRAGE, libelle } from "@/lib/referentiels";
import { ListeChoix } from "@/components/ui/liste-choix";
import { cn, formaterDate } from "@/lib/utils";
import { demanderAccord, demarrerAvecPieces, lireEtatDemarrage } from "@/app/missions/actions";
import { ListeManques } from "@/components/manques/liste-manques";
import {
  effacerBrouillon,
  ecrireBrouillon,
  useReprise,
  type ValeursBrouillon,
} from "@/components/manques/brouillon";
import type { EtatDemarrage } from "@/lib/services/demarrage";

/** Date du jour pour un `<input type="date">`, en heure LOCALE (pas UTC). */
function aujourdhui(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

/** Le bouton qui ouvre le panneau, et le panneau. */
export function BoutonDemarrage({
  missionId,
  libelle: texte = "Démarrer",
  variante = "principal",
  taille,
  className,
}: {
  missionId: string;
  libelle?: string;
  variante?: "principal" | "secondaire";
  taille?: "sm";
  className?: string;
}) {
  // De retour d'un « aller à » (les entretiens menés sur la fiche du
  // candidat) : le panneau se rouvre de lui-même, avec sa saisie.
  const cleAction = `demarrage:${missionId}`;
  const { reprise, brouillon } = useReprise(cleAction);
  const [ouvert, setOuvert] = useState(reprise);
  const [brouillonRepris, setBrouillonRepris] = useState<ValeursBrouillon | null>(null);
  if (brouillon && !brouillonRepris) setBrouillonRepris(brouillon);
  return (
    <>
      <Bouton
        type="button"
        variante={variante}
        taille={taille}
        className={className}
        onClick={() => setOuvert(true)}
      >
        <Rocket aria-hidden className="size-4" />
        {texte}
      </Bouton>
      {ouvert ? (
        <PanneauDemarrage
          missionId={missionId}
          brouillon={brouillonRepris}
          surFermer={() => {
            setOuvert(false);
            setBrouillonRepris(null);
          }}
        />
      ) : null}
    </>
  );
}

export function PanneauDemarrage({
  missionId,
  surFermer: fermer,
  surReussite,
  brouillon = null,
}: {
  missionId: string;
  surFermer: () => void;
  /** Après un D+ réussi ; par défaut, le panneau se ferme et l'écran se rafraîchit. */
  surReussite?: () => void;
  /** La saisie gardée avant un « aller à », rendue au retour. */
  brouillon?: ValeursBrouillon | null;
}) {
  const cleAction = `demarrage:${missionId}`;
  // Fermer le panneau, c'est abandonner l'action : la saisie gardée part avec.
  const surFermer = useCallback(() => {
    effacerBrouillon(cleAction);
    fermer();
  }, [cleAction, fermer]);
  const router = useRouter();
  const panneau = useRef<HTMLDivElement>(null);
  const formulaire = useRef<HTMLFormElement>(null);
  const [etat, setEtat] = useState<EtatDemarrage | null>(null);
  /** Lot S3 : ce champ ne retient pas le D+ (le service l'a dit en rappel). */
  const facultatif = (code: string) => Boolean(etat?.aCompleterEnsuite.some((entree) => entree.code === code));
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrerTransition] = useTransition();
  const [demandeEnCours, demarrerDemande] = useTransition();

  const relire = useCallback(async () => {
    const resultat = await lireEtatDemarrage(missionId);
    if (resultat.succes) setEtat(resultat.donnees);
    else setErreurLecture(resultat.message);
  }, [missionId]);

  useEffect(() => {
    // Le panneau s'ouvre sur l'état DU MOMENT, qu'aucun écran n'a chargé
    // d'avance : c'est une synchronisation avec le serveur, d'où l'effet.
    let actif = true;
    void lireEtatDemarrage(missionId).then((resultat) => {
      if (!actif) return;
      if (resultat.succes) setEtat(resultat.donnees);
      else setErreurLecture(resultat.message);
    });
    return () => {
      actif = false;
    };
  }, [missionId]);

  useEffect(() => {
    panneau.current?.focus();
    function surTouche(evenement: KeyboardEvent) {
      // Une liste à choix ouverte se ferme d'abord : Échap est à elle.
      if (evenement.key !== "Escape" || document.querySelector("[data-flottant]")) return;
      surFermer();
    }
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [surFermer]);

  function valider(donnees: FormData) {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await demarrerAvecPieces(missionId, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      effacerBrouillon(cleAction);
      // Le compte s'ouvre : l'annonce est remise à l'écran de l'auteur tout de
      // suite, sans attendre le flux en direct (corrections terrain V1).
      if (resultat.annonce) {
        window.dispatchEvent(new CustomEvent(EVENEMENT_ANNONCE_LOCALE, { detail: resultat.annonce }));
      } else {
        // Lot G : un D+ chez un client déjà ouvert a sa propre animation, à
        // l'auteur seulement. Quand le D+ ouvre le compte, c'est l'annonce
        // d'ouverture qui se montre, et pas les deux.
        celebrer({ evenement: "D_PLUS", titre: "D+ !", detail: etat ? `${etat.candidat} chez ${etat.compte}` : null });
      }
      // Lot I : le palier atteint se célèbre après — il prend la place du D+
      // s'il a son animation, sinon rien ne change.
      if (resultat.palier) {
        celebrer({ evenement: "PALIER_CONSULTANTS", titre: `${resultat.palier} consultants en mission !`, detail: "Un nouveau palier pour votre équipe." });
      }
      router.refresh();
      if (surReussite) surReussite();
      else surFermer();
    });
  }

  /** Avant un « aller à » : le texte saisi, jamais les fichiers choisis. */
  function garderLaSaisie() {
    if (!formulaire.current) return;
    const donnees = new FormData(formulaire.current);
    const texte = (nom: string) => {
      const valeur = donnees.get(nom);
      return typeof valeur === "string" ? valeur : "";
    };
    ecrireBrouillon(cleAction, {
      propositionContrat: texte("propositionContrat"),
      propositionSalaireCentimes: texte("propositionSalaireCentimes"),
      propositionTjm: texte("propositionTjm"),
      siretCompte: texte("siretCompte"),
      demarrageReelLe: texte("demarrageReelLe"),
    });
  }

  function demander() {
    setErreur(null);
    demarrerDemande(async () => {
      const resultat = await demanderAccord(missionId);
      if (!resultat.succes) setErreur(resultat.message);
      await relire();
    });
  }

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-fond/70" onClick={surFermer}>
      <div
        ref={panneau}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-demarrage"
        tabIndex={-1}
        onClick={(evenement) => evenement.stopPropagation()}
        className="flex h-full w-[520px] max-w-full flex-col overflow-y-auto border-l border-bordure-forte bg-surface shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-bordure px-5 py-4">
          <div className="min-w-0">
            <span className="text-xs font-bold tracking-wider text-marque-texte">DÉMARRAGE</span>
            <h2 id="titre-demarrage" className="text-lg font-extrabold text-texte">
              {etat ? `${etat.candidat} chez ${etat.compte}` : "Chargement…"}
            </h2>
            {etat ? (
              <p className="text-sm text-texte-doux">
                R+ → {etat.estFreelance ? "contrat freelance" : "Propal → RH+"} → D+, en un seul enregistrement.
              </p>
            ) : null}
          </div>
          <button type="button" aria-label="Fermer" onClick={surFermer} className="text-texte-doux hover:text-texte">
            <X className="size-5" />
          </button>
        </div>

        {erreurLecture ? (
          <p role="alert" className="m-5 rounded-lg border border-danger bg-danger-doux px-3 py-2 text-sm text-texte">
            {erreurLecture}
          </p>
        ) : !etat ? (
          <p className="flex items-center gap-2 p-5 text-sm text-texte-doux">
            <Loader2 aria-hidden className="size-4 animate-spin" /> Lecture de l&apos;état du démarrage…
          </p>
        ) : etat.statutMission !== "A_DEMARRER" ? (
          <p className="p-5 text-sm text-texte-doux">Cette mission a déjà démarré.</p>
        ) : (
          <form ref={formulaire} action={valider} className="flex flex-1 flex-col gap-5 p-5">
            <ParcoursDuCandidat etat={etat} />

            {/* Lot « Débloquer en un clic » : ce qui ne se règle pas avec les
                champs ci-dessous se lève ici (remise en process), ou s'ouvre
                au bon endroit (les entretiens) — le panneau se rouvre au
                retour, avec sa saisie. */}
            <ListeManques
              manques={etat.manquesHorsPanneau}
              cleAction={cleAction}
              surLeve={() => void relire()}
              avantDeQuitter={garderLaSaisie}
            />

            {/* Lot S3 (business first) : ce qui manque sans retenir le D+. */}
            {etat.aCompleterEnsuite.length > 0 ? (
              <div className="rounded-lg border border-bordure bg-surface-basse px-3 py-2 text-xs text-texte-doux" data-a-completer-ensuite>
                <p className="font-medium text-texte">Ne bloque pas le D+ — à compléter ensuite (rappel dans Ma journée) :</p>
                <ul className="mt-1 list-disc pl-4">
                  {etat.aCompleterEnsuite.map((entree) => (
                    <li key={`${entree.code}:${entree.ficheId ?? ""}`} data-manque={entree.code}>
                      {entree.libelle}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Engagements etat={etat} enCours={demandeEnCours} surDemander={demander} />

            {etat.propalNecessaire ? (
              <Section titre="Proposition (Propal)">
                <Etiquette texte="Statut et montant proposés">
                  <PropositionPropal
                    contratInitial={brouillon?.propositionContrat || etat.proposition.contrat || ""}
                    salaireInitialCentimes={
                      brouillon?.propositionSalaireCentimes
                        ? Number(brouillon.propositionSalaireCentimes)
                        : etat.proposition.salaireCentimes
                    }
                    tjmInitial={brouillon?.propositionTjm ? Number(brouillon.propositionTjm) : etat.proposition.tjm}
                  />
                </Etiquette>
              </Section>
            ) : null}

            {etat.statutContratDemande ? (
              <Section titre="Contrat">
                {/* Audit Business first : la Propal est faite sans statut, et
                    sans lui le coût de la mission — donc sa marge — reste
                    inconnu. Facultatif : le D+ part sans, et le rappel reste. */}
                <Etiquette texte="Statut du contrat signé — facultatif, mais sans lui la marge reste inconnue">
                  <ListeChoix
                    aria-label="Statut du contrat signé"
                    name="propositionContrat"
                    options={CONTRATS_PROPOSABLES}
                    valeurInitiale={brouillon?.propositionContrat || ""}
                    libelleVide="À choisir"
                  />
                </Etiquette>
              </Section>
            ) : null}

            {etat.siretExige ? (
              <Section titre="Client">
                {/* Corrections terrain V1, point 10 : ce D+ fait du compte un
                    client, et un client a un SIRET — celui de l'établissement
                    facturé. Le service le vérifie (clé, SIREN, doublon). */}
                <Etiquette
                  texte={`SIRET de ${etat.compte} (établissement facturé)${facultatif("DEMARRAGE_SIRET") ? " — facultatif" : ""}`}
                >
                  <Champ
                    name="siretCompte"
                    inputMode="numeric"
                    placeholder="123 456 789 00012"
                    defaultValue={brouillon?.siretCompte || ""}
                  />
                </Etiquette>
              </Section>
            ) : null}

            <Section titre="Pièces">
              {/* Le contrat signé est exigé au D+ (décision de Louis du
                  07/12/2026), même quand le RH+ s'est fait sans lui. */}
              <Piece
                presente={etat.pieces.contrat}
                libelle={etat.estFreelance ? "Contrat freelance signé (exigé pour le D+)" : "Contrat signé (exigé pour le D+)"}
                nom="contrat"
              />
              <Piece
                presente={etat.pieces.ordreDeMission}
                libelle={facultatif("DEMARRAGE_ORDRE_DE_MISSION") ? "Ordre de mission (facultatif, rappelé ensuite)" : "Ordre de mission"}
                nom="ordreDeMission"
              />
              {/* La PTC est facultative : un rappel, jamais un blocage. Une PTC
                  GÉNÉRÉE par le CRM se rappelle, mais ne compte pas comme
                  jointe : seule la version signée, déposée, compte. */}
              <Piece presente={etat.ptc.jointe} libelle="PTF (facultative)" nom="ptc" />
              {etat.ptc.jointe ? null : (
                <p className="rounded-lg border border-attention bg-attention-doux px-3 py-2 text-xs text-texte">
                  {etat.ptc.generee
                    ? "Une PTF a été générée pour ce besoin : joignez ici la version signée par le client."
                    : "Pas encore de PTF sur cette mission. Elle n'est pas exigée pour l'instant, mais pensez à la joindre : elle le deviendra."}
                </p>
              )}
              {etat.titreSejourExige ? (
                <Piece presente={etat.pieces.titreSejour} libelle="Copie du titre de séjour" nom="titreSejour" />
              ) : null}
            </Section>

            <Section titre="D+">
              <Etiquette texte="Date de démarrage réelle">
                <Champ type="date" name="demarrageReelLe" defaultValue={brouillon?.demarrageReelLe || aujourdhui()} required />
              </Etiquette>
              <p className="text-xs text-texte-doux">
                La mission passe « En cours », le candidat devient consultant, le compte devient client.
                Celui qui suit le candidat reste le même.
              </p>
            </Section>

            {erreur ? (
              <p role="alert" className="rounded-lg border border-danger bg-danger-doux px-3 py-2 text-sm text-texte">
                {erreur}
              </p>
            ) : null}

            <div className="mt-auto flex justify-end gap-2.5 border-t border-bordure pt-4">
              <Bouton type="button" onClick={surFermer} disabled={enCours}>
                Fermer
              </Bouton>
              <Bouton type="submit" variante="principal" disabled={enCours}>
                {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Rocket aria-hidden className="size-4" />}
                Enregistrer le démarrage
              </Bouton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ParcoursDuCandidat({ etat }: { etat: EtatDemarrage }) {
  const etapes = etat.estFreelance
    ? [{ libelle: "Contrat freelance", fait: etat.pieces.contrat || etat.etape === "RH_PLUS" }]
    : [
        { libelle: "Propal", fait: !etat.propalNecessaire },
        { libelle: "RH+", fait: etat.etape === "RH_PLUS" },
      ];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs font-semibold">
      <Jalon fait>R+</Jalon>
      {etapes.map((etape) => (
        <Jalon key={etape.libelle} fait={etape.fait}>
          {etape.libelle}
        </Jalon>
      ))}
      <Jalon fait={false}>D+</Jalon>
      <li className="text-texte-doux">· aujourd&apos;hui en {libelle(ETAPES_RECRUTEMENT, etat.etape)}</li>
    </ol>
  );
}

function Jalon({ fait, children }: { fait: boolean; children: ReactNode }) {
  return (
    <li
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1",
        fait ? "border-succes bg-succes-doux text-succes" : "border-bordure text-texte-doux",
      )}
    >
      {fait ? <Check aria-hidden className="size-3.5" /> : <Circle aria-hidden className="size-3" />}
      {children}
    </li>
  );
}

/** Les engagements du candidat ailleurs, et l'accord qu'ils appellent. */
function Engagements({ etat, enCours, surDemander }: { etat: EtatDemarrage; enCours: boolean; surDemander: () => void }) {
  if (etat.conflits.length === 0) return null;
  const accord = etat.accord;

  return (
    <Section titre="Engagé ailleurs">
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-texte">
        {etat.conflits.map((conflit) => (
          <li key={conflit}>{conflit}</li>
        ))}
      </ul>

      {etat.accordObtenu ? (
        <p className="text-sm text-succes">
          Accord donné{accord?.decidePar ? ` par ${accord.decidePar}` : ""}
          {accord?.decideLe ? ` le ${formaterDate(accord.decideLe)}` : ""}.
        </p>
      ) : etat.peutSAccorder ? (
        <label className="flex items-start gap-2 rounded-lg border border-attention bg-attention-doux px-3 py-2 text-sm text-texte">
          <input type="checkbox" name="confirmerMalgreConflit" className="mt-1" />
          <span>
            Je confirme le démarrage malgré ces engagements. Vous suivez ce candidat ou êtes au-dessus de qui le suit :
            l&apos;accord est enregistré à votre nom.
          </span>
        </label>
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          {accord ? (
            <p className="flex flex-wrap items-center gap-2 text-texte">
              <Badge ton={STATUTS_ACCORD_DEMARRAGE.find((s) => s.valeur === accord.statut)?.ton ?? "neutre"} petit>
                {libelle(STATUTS_ACCORD_DEMARRAGE, accord.statut)}
              </Badge>
              {accord.statut === "EN_ATTENTE"
                ? `Demandé le ${formaterDate(accord.demandeLe)} à ${etat.quiAccorde}.`
                : accord.statut === "REFUSE"
                  ? `Refusé${accord.decidePar ? ` par ${accord.decidePar}` : ""} : « ${accord.motif ?? ""} »`
                  : null}
            </p>
          ) : (
            <p className="text-texte-doux">Le D+ attend l&apos;accord de {etat.quiAccorde}.</p>
          )}
          {accord?.statut !== "EN_ATTENTE" ? (
            <Bouton type="button" taille="sm" onClick={surDemander} disabled={enCours} className="self-start">
              {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
              {accord?.statut === "REFUSE" ? "Demander à nouveau" : `Demander l'accord de ${etat.quiAccorde}`}
            </Bouton>
          ) : null}
        </div>
      )}
    </Section>
  );
}

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-xs font-bold tracking-wider text-texte-doux uppercase">{titre}</h3>
      {children}
    </section>
  );
}

function Etiquette({ texte, children }: { texte: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
      <span>{texte}</span>
      {children}
    </div>
  );
}

/** Une pièce : cochée si elle est déjà jointe, sinon une zone de dépôt. */
function Piece({ presente, libelle: texte, nom }: { presente: boolean; libelle: string; nom: string }) {
  if (presente) {
    return (
      <p className="flex items-center gap-2 text-sm text-texte">
        <Check aria-hidden className="size-4 text-succes" />
        {texte} — déjà jointe
      </p>
    );
  }
  return <ZoneDepot name={nom} compacte aria-label={texte} texte={`${texte} : glisse le fichier ici ou clique`} />;
}
