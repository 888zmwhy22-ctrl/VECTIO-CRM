"use client";

/**
 * =============================================================================
 *  Formulaire de contact (création et modification)
 * =============================================================================
 *  Un seul composant sert aux deux usages : s'il reçoit un `contact`, il est en
 *  modification ; sinon, en création. Cela garantit que les deux écrans ne
 *  divergeront jamais.
 *
 *  `useActionState` relie le formulaire à l'action serveur : React envoie les
 *  données, attend la réponse, et nous rend l'état retourné — sans qu'on écrive
 *  le moindre `fetch`.
 * =============================================================================
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2, Plus, ShieldAlert, ShieldOff, Sparkles } from "lucide-react";
import { compteDeMemeCle } from "@/lib/entreprises";
import { Carte, Champ, ZoneTexte, Bouton, BoutonLien } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import {
  ChampFormulaire,
  SectionFormulaire,
  AlerteFormulaire,
} from "@/components/ui/champ-formulaire";
import {
  TYPES_COMPTE,
  TYPE_COMPTE_PAR_DEFAUT,
  SENIORITES,
  SOURCE_CONTACT_PAR_DEFAUT,
  SOURCES_CONTACT,
  STATUT_CONTACT_PAR_DEFAUT,
  statutsContactSaisissables,
} from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";
import { ListeManques } from "@/components/manques/liste-manques";
import { FORMATS_CV, ZoneDepot } from "@/components/ui/zone-depot";
import { lireFichierContact } from "@/app/contacts/actions";
import type { LectureContact } from "@/lib/services/pre-remplissage";

/** Un mobile français : on le range dans « Mobile », le reste dans « Téléphone fixe ». */
/**
 * Les champs lus qui remplissent les champs VIDES — jamais une saisie (règle 5
 * dans l'esprit). Une source est posée si celle du formulaire est encore
 * celle par défaut.
 */
function fusionnerLecture(
  lu: LectureContact,
  actuelles: Record<string, string>,
  source: string | null,
): { fusion: Record<string, string>; nouveaux: string[] } {
  const { champs } = lu;
  const proposees: Record<string, string> = {
    prenom: champs.prenom ?? "",
    nom: champs.nom ?? "",
    intitulePoste: champs.intitulePoste ?? "",
    localisation: champs.localisation ?? "",
    linkedinUrl: champs.linkedinUrl ?? "",
    email: champs.email ?? "",
    ...(champs.telephone ? { [estUnMobile(champs.telephone) ? "mobile" : "telephone"]: champs.telephone } : {}),
    compteId: lu.compte.genre === "RETENU" ? lu.compte.compteId : "",
  };
  const fusion = { ...actuelles };
  const nouveaux: string[] = [];
  for (const [champ, valeur] of Object.entries(proposees)) {
    if (valeur && !(actuelles[champ] ?? "").trim()) {
      fusion[champ] = valeur;
      nouveaux.push(champ);
    }
  }
  if (source && (actuelles.source ?? SOURCE_CONTACT_PAR_DEFAUT) === SOURCE_CONTACT_PAR_DEFAUT) {
    fusion.source = source;
    nouveaux.push("source");
  }
  return { fusion, nouveaux };
}

function estUnMobile(numero: string): boolean {
  const chiffres = numero.replace(/\D/g, "");
  return /^0[67]/.test(chiffres) || /^33[67]/.test(chiffres);
}

const LIBELLES_CHAMPS: Record<string, string> = {
  prenom: "prénom",
  nom: "nom",
  intitulePoste: "poste",
  localisation: "localisation",
  linkedinUrl: "LinkedIn",
  email: "email",
  telephone: "téléphone",
  mobile: "mobile",
  compteId: "entreprise",
  source: "source",
};

export type ContactModifiable = {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
  emailPerso: string | null;
  telephone: string | null;
  mobile: string | null;
  linkedinUrl: string | null;
  intitulePoste: string | null;
  departement: string | null;
  localisation: string | null;
  codePostal: string | null;
  seniorite: string | null;
  compteId: string | null;
  managerId: string | null;
  statut: string;
  source: string;
  scoreIcp: number | null;
  proprietaireId: string | null;
  notes: string | null;
  optOut: boolean;
};

export type OptionSimple = { id: string; libelle: string };

export function FormulaireContact({
  action,
  contact,
  comptes,
  managersPossibles,
  utilisateurs,
  /** Pré-sélection quand on crée un contact depuis la fiche d'un compte. */
  compteParDefaut,
  preRemplissage = false,
  depuisAppel,
}: {
  action: (
    etatPrecedent: ResultatAction | null,
    donnees: FormData,
  ) => Promise<ResultatAction>;
  contact?: ContactModifiable;
  comptes: OptionSimple[];
  managersPossibles: OptionSimple[];
  /** `null` : qui suit la fiche ne se choisit pas ici (seuls les Founders attribuent). */
  utilisateurs: OptionSimple[] | null;
  compteParDefaut?: string;
  /** Lot « Pré-remplissage » : un export LinkedIn déposé remplit les champs vides (interrupteur). */
  preRemplissage?: boolean;
  /**
   * Lot « Flunter » : la fiche part d'un appel passé à quelqu'un d'inconnu.
   * Même lecture qu'un export LinkedIn (compte proposé, doublon, opposition),
   * même création ordinaire, qui revérifie tout.
   */
  /** 18/12/2026 : `origine` « RDV_OUTLOOK » — la fiche part d'un invité d'un rendez-vous Outlook. */
  depuisAppel?: { lecture: LectureContact; resume: string; origine?: "APPEL_FLUNTER" | "RDV_OUTLOOK" };
}) {
  const origineAppel = depuisAppel?.origine ?? "APPEL_FLUNTER";
  const debut = depuisAppel ? fusionnerLecture(depuisAppel.lecture, {}, origineAppel) : null;
  const router = useRouter();
  const [etat, envoyer] = useActionState(action, null);
  const formulaire = useRef<HTMLFormElement>(null);

  // LOT « PRÉ-REMPLISSAGE » : même principe que le formulaire candidat — le
  // fichier ne remplit que les champs vides, puis les sections sont remontées.
  // Le fichier n'est PAS gardé : un contact n'a pas de dossier de documents.
  const [prerempli, setPrerempli] = useState<Record<string, string> | null>(debut?.fusion ?? null);
  const [cle, setCle] = useState(0);
  const [lectureEnCours, setLectureEnCours] = useState(false);
  const [lecture, setLecture] = useState<LectureContact | null>(depuisAppel?.lecture ?? null);
  const [messageLecture, setMessageLecture] = useState<string | null>(null);
  const [remplis, setRemplis] = useState<string[]>(debut?.nouveaux ?? []);
  const [creerCompte, setCreerCompte] = useState(false);
  const [nomCompte, setNomCompte] = useState(depuisAppel?.lecture.champs.entreprise ?? "");
  // 15/12/2026 : un compte EXISTANT choisi par sa clé (« Ipsen SA » tapé face
  // à « Ipsen ») — la liste se remonte sur lui plutôt que d'en créer un.
  const [compteRetenu, setCompteRetenu] = useState<string | null>(null);
  // La lecture d'un fichier propose-t-elle déjà de créer le compte ? Alors
  // c'est sa case (`CompteLu`) qui le fait, et la saisie manuelle se tait :
  // une seule façon de créer à la fois.
  const creationParLaLecture = Boolean(lecture?.champs.entreprise) && lecture?.compte.genre === "AUCUN";

  /** « Créer l'entreprise » en saisie manuelle — le même état que la case de `CompteLu`. */
  function creerLEntreprise(nom: string) {
    const existant = compteDeMemeCle(nom, comptes);
    if (existant) {
      setCreerCompte(false);
      setCompteRetenu(existant.id);
      return;
    }
    setNomCompte(nom);
    setCreerCompte(true);
  }

  const enModification = Boolean(contact);
  const erreurs = etat?.succes === false ? etat.erreurs : undefined;

  /**
   * Saisie renvoyée par le serveur après un échec de validation.
   * React 19 vide un formulaire non contrôlé dès qu'une action se termine,
   * même en erreur : sans ce renvoi, l'utilisateur perdrait tout à la moindre
   * faute de frappe sur un champ.
   */
  const saisie = etat?.succes === false ? etat.valeurs : undefined;

  /** Valeur à afficher : la saisie précédente d'abord, la fiche ensuite. */
  function v(champ: string, valeurFiche?: string | number | null): string {
    return saisie?.[champ] ?? prerempli?.[champ] ?? (valeurFiche == null ? "" : String(valeurFiche));
  }

  async function lireLeFichier(fichier: File | null) {
    setLecture(null);
    setMessageLecture(null);
    setRemplis([]);
    setCreerCompte(false);
    if (!fichier || !preRemplissage || contact) return;

    setLectureEnCours(true);
    const envoi = new FormData();
    envoi.set("fichier", fichier);
    const resultat = await lireFichierContact(envoi);
    setLectureEnCours(false);
    if (!resultat.succes) {
      setMessageLecture(resultat.message);
      return;
    }
    const lu = resultat.donnees;
    const { champs } = lu;

    const actuelles: Record<string, string> = {};
    const donnees = formulaire.current ? new FormData(formulaire.current) : new FormData();
    for (const [champ, valeur] of donnees.entries()) {
      if (typeof valeur === "string") actuelles[champ] = valeur;
    }
    const { fusion, nouveaux } = fusionnerLecture(lu, actuelles, lu.origine === "LINKEDIN" ? "LINKEDIN" : null);
    fusion.optOut = donnees.get("optOut") === "on" ? "on" : "";

    setPrerempli(fusion);
    setCle((valeur) => valeur + 1);
    setLecture(lu);
    setRemplis(nouveaux);
    setNomCompte(champs.entreprise ?? "");
  }

  /**
   * Après un enregistrement réussi, on redirige vers la fiche. La redirection
   * est faite ici plutôt que dans l'action serveur pour que l'action reste
   * réutilisable ailleurs (import, API future) sans effet de bord de navigation.
   */
  useEffect(() => {
    if (etat?.succes && etat.id) {
      router.push(`/contacts/${etat.id}`);
      router.refresh();
    }
  }, [etat, router]);

  return (
    <form ref={formulaire} action={envoyer}>
      <Carte className="overflow-hidden">
        {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
        {/* Lot « Débloquer en un clic » : la fiche existe déjà — on l'ouvre. */}
        {etat?.succes === false && etat.manques?.length ? (
          <ListeManques className="mx-5 mt-4" titre="Plutôt que d'en créer une seconde :" manques={etat.manques} cleAction="creer-contact" surLeve={() => undefined} />
        ) : null}

        {etat?.succes === false && etat.ressemblances?.length && creerCompte ? (
          <ChoixRessemblance ressemblances={etat.ressemblances} />
        ) : null}

        {preRemplissage && !contact && !depuisAppel ? (
          <SectionFormulaire
            titre="Partir d'un export LinkedIn"
            description="Déposez l'export PDF du profil (ou un CV) : les champs vides se remplissent, à vérifier avant d'enregistrer. Le fichier n'est pas gardé."
          >
            <ZoneDepot
              aria-label="Export LinkedIn ou CV"
              texte="Glisse l'export PDF LinkedIn ici, ou clique pour le choisir"
              formats={FORMATS_CV}
              surChoix={lireLeFichier}
              className="sm:col-span-2"
            />
            <EtatDeLecture enCours={lectureEnCours} lecture={lecture} message={messageLecture} remplis={remplis} />
          </SectionFormulaire>
        ) : null}

        {depuisAppel ? (
          <SectionFormulaire
            titre={origineAppel === "RDV_OUTLOOK" ? "Depuis un rendez-vous Outlook" : "Depuis un appel Flunter"}
            description={
              origineAppel === "RDV_OUTLOOK"
                ? "Les champs vides sont remplis avec ce qu'Outlook sait de l'invité, l'entreprise d'après son adresse : vérifiez avant d'enregistrer."
                : "Les champs vides sont remplis avec ce que Flunter sait de la personne : vérifiez avant d'enregistrer."
            }
          >
            <p className="text-sm text-texte-doux sm:col-span-2" data-depuis-rdv-outlook={origineAppel === "RDV_OUTLOOK" ? "" : undefined}>
              {depuisAppel.resume}
            </p>
            <EtatDeLecture
              enCours={false}
              lecture={lecture}
              message={null}
              remplis={remplis}
              libelle={origineAppel === "RDV_OUTLOOK" ? "Rendez-vous Outlook lu. " : "Appel Flunter lu. "}
            />
          </SectionFormulaire>
        ) : null}

        <div key={cle}>
        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Identité"
          description="Les informations qui identifient la personne."
        >
          <ChampFormulaire id="prenom" libelle="Prénom" obligatoire erreurs={erreurs?.prenom}>
            <Champ
              id="prenom"
              name="prenom"
              defaultValue={v("prenom", contact?.prenom)}
              aria-invalid={Boolean(erreurs?.prenom)}
              required
              autoComplete="off"
            />
          </ChampFormulaire>

          <ChampFormulaire id="nom" libelle="Nom" obligatoire erreurs={erreurs?.nom}>
            <Champ
              id="nom"
              name="nom"
              defaultValue={v("nom", contact?.nom)}
              aria-invalid={Boolean(erreurs?.nom)}
              required
              autoComplete="off"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="intitulePoste"
            libelle="Intitulé de poste"
            erreurs={erreurs?.intitulePoste}
          >
            <Champ
              id="intitulePoste"
              name="intitulePoste"
              defaultValue={v("intitulePoste", contact?.intitulePoste)}
              placeholder="Directrice Data & IA"
            />
          </ChampFormulaire>

          <ChampFormulaire id="departement" libelle="Département" erreurs={erreurs?.departement}>
            <Champ
              id="departement"
              name="departement"
              defaultValue={v("departement", contact?.departement)}
              placeholder="Data, DSI, Achats…"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="localisation"
            libelle="Localisation"
            aide="Là où se trouve la personne, qui n'est pas forcément le siège de son entreprise."
            erreurs={erreurs?.localisation}
          >
            <Champ
              id="localisation"
              name="localisation"
              defaultValue={v("localisation", contact?.localisation)}
              placeholder="Paris et périphérie, France"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="codePostal"
            libelle="Code postal"
            aide="Celui de la personne. Vide : le département se lit sur le siège de son entreprise."
            erreurs={erreurs?.codePostal}
          >
            <Champ
              id="codePostal"
              name="codePostal"
              inputMode="numeric"
              maxLength={6}
              defaultValue={v("codePostal", contact?.codePostal)}
              placeholder="31000"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="seniorite"
            libelle="Séniorité"
            aide="Sert à cibler les campagnes par niveau de décision."
            erreurs={erreurs?.seniorite}
          >
            <ListeChoix
              id="seniorite"
              name="seniorite"
              options={SENIORITES}
              valeurInitiale={v("seniorite", contact?.seniorite)}
              libelleVide="Non renseignée"
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="linkedinUrl"
            libelle="Profil LinkedIn"
            erreurs={erreurs?.linkedinUrl}
          >
            <Champ
              id="linkedinUrl"
              name="linkedinUrl"
              defaultValue={v("linkedinUrl", contact?.linkedinUrl)}
              placeholder="linkedin.com/in/…"
              aria-invalid={Boolean(erreurs?.linkedinUrl)}
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Coordonnées"
          description="Au moins un moyen de contact est nécessaire pour prospecter."
        >
          <ChampFormulaire
            id="email"
            libelle="Email professionnel"
            aide="Doit être unique : c'est la clé qui évite les doublons à l'import."
            erreurs={erreurs?.email}
          >
            <Champ
              id="email"
              name="email"
              type="email"
              defaultValue={v("email", contact?.email)}
              placeholder="prenom.nom@entreprise.com"
              aria-invalid={Boolean(erreurs?.email)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="emailPerso" libelle="Email secondaire" erreurs={erreurs?.emailPerso}>
            <Champ
              id="emailPerso"
              name="emailPerso"
              type="email"
              defaultValue={v("emailPerso", contact?.emailPerso)}
              aria-invalid={Boolean(erreurs?.emailPerso)}
            />
          </ChampFormulaire>

          <ChampFormulaire id="telephone" libelle="Téléphone fixe" erreurs={erreurs?.telephone}>
            <Champ
              id="telephone"
              name="telephone"
              type="tel"
              defaultValue={v("telephone", contact?.telephone)}
              placeholder="+33 1 23 45 67 89"
            />
          </ChampFormulaire>

          <ChampFormulaire id="mobile" libelle="Mobile" erreurs={erreurs?.mobile}>
            <Champ
              id="mobile"
              name="mobile"
              type="tel"
              defaultValue={v("mobile", contact?.mobile)}
              placeholder="+33 6 12 34 56 78"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Rattachement"
          description="L'entreprise et la position hiérarchique, qui alimentent les organigrammes."
        >
          <ChampFormulaire id="compteId" libelle="Entreprise" erreurs={erreurs?.compteId}>
            {creerCompte ? (
              <p className="py-2 text-sm text-texte-doux">Le compte « {nomCompte || "…"} » sera créé avec le contact.</p>
            ) : (
              <ListeChoix
                key={compteRetenu ?? "liste"}
                id="compteId"
                name="compteId"
                options={optionsDeFiches(comptes)}
                valeurInitiale={compteRetenu ?? (v("compteId", contact?.compteId) || compteParDefaut || "")}
                libelleVide="Non rattaché"
                rechercheDesLe={0}
                // 15/12/2026 : l'entreprise cherchée n'existe pas ? On la crée
                // d'ici — ou, même clé qu'un compte proposé, on choisit celui-ci.
                actionSansCorrespondance={
                  enModification
                    ? undefined
                    : {
                        libelle: (recherche) => {
                          const existant = compteDeMemeCle(recherche, comptes);
                          return existant ? `« ${existant.libelle} » existe déjà : le choisir` : `Créer l'entreprise « ${recherche} »`;
                        },
                        surChoix: creerLEntreprise,
                      }
                }
              />
            )}
          </ChampFormulaire>

          {!enModification && !creationParLaLecture ? (
            <NouvelleEntreprise
              creerCompte={creerCompte}
              nomCompte={nomCompte}
              surNomCompte={setNomCompte}
              surOuvrir={() => {
                setCompteRetenu(null);
                setCreerCompte(true);
              }}
              surAnnuler={() => setCreerCompte(false)}
              existant={creerCompte ? compteDeMemeCle(nomCompte, comptes) : null}
              surChoisirExistant={(id) => {
                setCreerCompte(false);
                setCompteRetenu(id);
              }}
              typeCompte={v("nouveauCompte_typeCompte") || TYPE_COMPTE_PAR_DEFAUT}
              marchesPublics={v("nouveauCompte_marchesPublics") === "on"}
            />
          ) : null}

          {lecture ? (
            <CompteLu
              lecture={lecture}
              creerCompte={creerCompte}
              surCreerCompte={setCreerCompte}
              nomCompte={nomCompte}
              surNomCompte={setNomCompte}
            />
          ) : null}

          <ChampFormulaire
            id="managerId"
            libelle="Reporte à"
            aide="Permet de reconstituer la ligne hiérarchique chez le client."
            erreurs={erreurs?.managerId}
          >
            <ListeChoix
              id="managerId"
              name="managerId"
              options={optionsDeFiches(managersPossibles)}
              valeurInitiale={v("managerId", contact?.managerId)}
              libelleVide="Non renseigné"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        <SectionFormulaire
          titre="Suivi commercial"
          description="L'état d'avancement et la personne qui pilote ce contact."
        >
          <ChampFormulaire id="statut" libelle="Statut" obligatoire erreurs={erreurs?.statut}>
            <ListeChoix
              id="statut"
              name="statut"
              options={statutsContactSaisissables(contact?.statut)}
              valeurInitiale={v("statut", contact?.statut) || STATUT_CONTACT_PAR_DEFAUT}
            />
          </ChampFormulaire>

          <ChampFormulaire
            id="scoreIcp"
            libelle="Score ICP"
            aide="De 0 à 100 : correspondance avec votre profil client idéal."
            erreurs={erreurs?.scoreIcp}
          >
            <Champ
              id="scoreIcp"
              name="scoreIcp"
              type="number"
              min={0}
              max={100}
              defaultValue={v("scoreIcp", contact?.scoreIcp)}
              aria-invalid={Boolean(erreurs?.scoreIcp)}
            />
          </ChampFormulaire>

          {utilisateurs ? (
          <ChampFormulaire id="proprietaireId" libelle="Propriétaire" erreurs={erreurs?.proprietaireId}>
            {/* À la création, laisser vide revient à s'attribuer la fiche (voir
                le service) : l'option le dit plutôt que de laisser croire à
                une fiche « non attribuée ». */}
            <ListeChoix
              id="proprietaireId"
              name="proprietaireId"
              options={optionsDeFiches(utilisateurs)}
              valeurInitiale={v("proprietaireId", contact?.proprietaireId)}
              libelleVide={contact ? "Non attribué" : "Vous-même (par défaut)"}
            />
          </ChampFormulaire>
          ) : null}

          <ChampFormulaire
            id="source"
            libelle="Source de la donnée"
            obligatoire
            aide="Obligation RGPD : documenter l'origine de chaque donnée personnelle."
            erreurs={erreurs?.source}
          >
            <ListeChoix
              id="source"
              name="source"
              options={SOURCES_CONTACT}
              valeurInitiale={v("source", contact?.source) || SOURCE_CONTACT_PAR_DEFAUT}
            />
          </ChampFormulaire>

          <ChampFormulaire id="notes" libelle="Notes" className="sm:col-span-2" erreurs={erreurs?.notes}>
            <ZoneTexte
              id="notes"
              name="notes"
              rows={4}
              defaultValue={v("notes", contact?.notes)}
              placeholder="Contexte, besoins exprimés, historique des échanges…"
            />
          </ChampFormulaire>
        </SectionFormulaire>

        {/* ------------------------------------------------------------------ */}
        {/*  Bloc RGPD, volontairement distinct et visuellement marqué          */}
        {/* ------------------------------------------------------------------ */}
        <section className="border-b border-bordure px-6 py-6 last:border-b-0">
          <label
            htmlFor="optOut"
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-danger/25 bg-danger/[0.06] p-4"
          >
            <input
              id="optOut"
              name="optOut"
              type="checkbox"
              // Une case non cochée n'apparaît pas dans le FormData : après une
              // erreur, son état se relit donc par la PRÉSENCE de la clé.
              defaultChecked={
                saisie ? saisie.optOut === "on" : prerempli ? prerempli.optOut === "on" : (contact?.optOut ?? false)
              }
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-danger"
            />
            <span>
              <span className="flex items-center gap-2 text-sm font-medium text-texte">
                <ShieldOff className="size-4 text-danger" />
                Opposition au démarchage (RGPD)
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-texte-doux">
                À cocher dès qu&apos;une personne demande à ne plus être contactée. Elle
                reste visible dans la base — pour ne pas la réimporter — mais sera
                exclue de toute campagne et ses boutons de contact seront désactivés.
              </span>
            </span>
          </label>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/*  Lot I6 : un HOMONYME d'une personne opposée et effacée. Le champ   */}
        {/*  n'apparaît que si le serveur le demande — il ne le demande qu'à   */}
        {/*  un administrateur RGPD — et reste affiché tant qu'il a été saisi. */}
        {/* ------------------------------------------------------------------ */}
        {!enModification && (erreurs?.homonymeMotif || saisie?.homonymeMotif) ? (
          <section className="border-b border-bordure px-6 py-6" data-champ="homonymeMotif">
            <ChampFormulaire
              id="homonymeMotif"
              libelle="C'est un homonyme : pourquoi ?"
              obligatoire
              aide="Une personne de ce nom, dans cette entreprise, s'est opposée au démarchage et a été effacée. Dites ce qui distingue celle-ci : le motif est journalisé avec la fiche."
              erreurs={erreurs?.homonymeMotif}
            >
              <ZoneTexte
                id="homonymeMotif"
                name="homonymeMotif"
                rows={2}
                defaultValue={v("homonymeMotif")}
                placeholder="Arrivée à la DSI en 2027, autre adresse : pas la même personne"
              />
            </ChampFormulaire>
          </section>
        ) : null}

        </div>

        {/* ------------------------------------------------------------------ */}
        <div className="flex items-center justify-end gap-2.5 bg-surface-basse px-6 py-4">
          <BoutonLien href={contact ? `/contacts/${contact.id}` : "/comptes?onglet=contacts"} variante="fantome">
            Annuler
          </BoutonLien>
          <BoutonEnvoi libelle={enModification ? "Enregistrer" : "Créer le contact"} />
        </div>
      </Carte>
    </form>
  );
}

/**
 * Bouton d'envoi qui se verrouille pendant le traitement.
 * `useFormStatus` doit être appelé dans un composant ENFANT du `<form>` : c'est
 * pourquoi ce petit composant existe séparément.
 */
function BoutonEnvoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();

  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          Enregistrement…
        </>
      ) : (
        libelle
      )}
    </Bouton>
  );
}

/** Le même choix que la création d'un compte : filiale, ou entité distincte. */
function ChoixRessemblance({ ressemblances }: { ressemblances: { id: string; nom: string }[] }) {
  return (
    <div className="mx-5 mt-4 rounded-lg border border-attention bg-attention-doux p-4 text-sm">
      <p className="font-semibold text-texte">Un compte au nom voisin existe déjà.</p>
      <p className="mt-1 text-texte-doux">
        Ce n&apos;est pas forcément la même entreprise : dites-le, le choix est consigné au journal.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {ressemblances.map((compte) => (
          <Bouton key={compte.id} type="submit" name="decisionRessemblance" value={`FILIALE:${compte.id}`}>
            Rattacher comme filiale de « {compte.nom} »
          </Bouton>
        ))}
        <Bouton type="submit" name="decisionRessemblance" value="DISTINCTE" variante="principal">
          C&apos;est une entité distincte
        </Bouton>
      </div>
    </div>
  );
}

/**
 * Ce que le CRM sait de l'entreprise lue dans le fichier. Les EXCLUSIONS de
 * l'import et des comptes à travailler sont dites ici : une ESN concurrente
 * sort de la prospection, le secteur public aussi sauf exception.
 */
function CompteLu({
  lecture,
  creerCompte,
  surCreerCompte,
  nomCompte,
  surNomCompte,
}: {
  lecture: LectureContact;
  creerCompte: boolean;
  surCreerCompte: (valeur: boolean) => void;
  nomCompte: string;
  surNomCompte: (valeur: string) => void;
}) {
  const { compte, champs } = lecture;
  if (!champs.entreprise) return null;

  if (compte.genre === "RETENU") {
    return (
      <p className="text-sm text-texte-doux sm:col-span-2">
        « {champs.entreprise} » : rattaché au compte « {compte.nom} ».
        {compte.esnConcurrente ? " C'est une ESN concurrente : ce contact restera hors de la base de prospection." : ""}
        {compte.secteurPublic ? " Secteur public ou marchés publics : hors des comptes à travailler, sauf exception." : ""}
      </p>
    );
  }
  if (compte.genre === "AILLEURS") {
    return (
      <p className="text-sm text-texte-doux sm:col-span-2">
        « {champs.entreprise} » : {compte.phrase} Demandez l&apos;accès depuis la recherche de comptes avant d&apos;y rattacher le contact.
      </p>
    );
  }
  if (compte.genre === "VOISINS") {
    return (
      <p className="text-sm text-texte-doux sm:col-span-2">
        « {champs.entreprise} » ressemble à {compte.comptes.map((c) => `« ${c.nom} »`).join(", ")} : choisissez-le
        dans la liste s&apos;il s&apos;agit de la même entreprise.
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-bordure bg-surface-basse p-3 sm:col-span-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-texte">
        <input
          type="checkbox"
          name="nouveauCompte_creer"
          checked={creerCompte}
          onChange={(evenement) => surCreerCompte(evenement.target.checked)}
          className="size-4 accent-marque"
        />
        « {champs.entreprise} » n&apos;existe pas dans le CRM : créer le compte prospect
      </label>
      {creerCompte ? <ChampsNouveauCompte nomCompte={nomCompte} surNomCompte={surNomCompte} /> : null}
    </div>
  );
}

/**
 * Les champs du compte à créer, communs à la lecture d'un fichier
 * (`CompteLu`) et à la saisie manuelle (`NouvelleEntreprise`) : préfixés
 * `nouveauCompte_`, lus par `lireNouveauCompte` (actions.ts), créés par
 * `creerContactPrerempli` — un seul chemin de création.
 */
function ChampsNouveauCompte({
  nomCompte,
  surNomCompte,
  typeCompte = TYPE_COMPTE_PAR_DEFAUT,
  marchesPublics = false,
}: {
  nomCompte: string;
  surNomCompte: (valeur: string) => void;
  typeCompte?: string;
  marchesPublics?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ChampFormulaire id="nouveauCompte_nom" libelle="Nom du compte" obligatoire>
        <Champ
          id="nouveauCompte_nom"
          name="nouveauCompte_nom"
          value={nomCompte}
          onChange={(evenement) => surNomCompte(evenement.target.value)}
          required
        />
      </ChampFormulaire>
      <ChampFormulaire
        id="nouveauCompte_typeCompte"
        libelle="Type"
        aide="Une ESN concurrente n'entre pas dans la base de prospection."
      >
        <ListeChoix
          id="nouveauCompte_typeCompte"
          name="nouveauCompte_typeCompte"
          options={TYPES_COMPTE}
          valeurInitiale={typeCompte}
        />
      </ChampFormulaire>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-texte sm:col-span-2">
        <input
          type="checkbox"
          name="nouveauCompte_marchesPublics"
          defaultChecked={marchesPublics}
          className="mt-0.5 size-4 accent-marque"
        />
        <span>
          Secteur public ou marchés publics
          <span className="block text-xs text-texte-doux">
            Le compte sort des comptes à travailler, sauf exception cochée ensuite sur sa fiche.
          </span>
        </span>
      </label>
    </div>
  );
}

/**
 * « Nouveau contact » EN SAISIE MANUELLE (15/12/2026, décision de Louis) :
 * l'entreprise se crée sans fichier déposé. Même état (`creerCompte`,
 * `nomCompte`), mêmes champs et même service que la case de `CompteLu` ; le
 * service applique le dédoublonnage (même clé = refus, nom voisin = filiale
 * ou entité distincte, règle 43). Un nom de même clé qu'un compte proposé
 * offre de le CHOISIR plutôt que d'en créer un second.
 */
function NouvelleEntreprise({
  creerCompte,
  nomCompte,
  surNomCompte,
  surOuvrir,
  surAnnuler,
  existant,
  surChoisirExistant,
  typeCompte,
  marchesPublics,
}: {
  creerCompte: boolean;
  nomCompte: string;
  surNomCompte: (valeur: string) => void;
  surOuvrir: () => void;
  surAnnuler: () => void;
  existant: OptionSimple | null;
  surChoisirExistant: (id: string) => void;
  typeCompte: string;
  marchesPublics: boolean;
}) {
  if (!creerCompte) {
    return (
      <p className="-mt-2 text-sm text-texte-doux sm:col-span-2">
        L&apos;entreprise n&apos;existe pas ?{" "}
        <button
          type="button"
          onClick={surOuvrir}
          className="inline-flex items-center gap-1 font-semibold text-marque-texte hover:underline"
          data-creer-entreprise=""
        >
          <Plus className="size-3.5" aria-hidden />
          Créer une nouvelle entreprise
        </button>
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-bordure bg-surface-basse p-3 sm:col-span-2" data-nouvelle-entreprise="">
      {/* Le service lit la case de `CompteLu` : ici, elle est cochée d'office. */}
      <input type="hidden" name="nouveauCompte_creer" value="on" />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-texte">Nouvelle entreprise, créée avec le contact</p>
        <button type="button" onClick={surAnnuler} className="ml-auto text-xs font-semibold text-texte-doux hover:text-marque-texte">
          Choisir plutôt une entreprise existante
        </button>
      </div>
      <ChampsNouveauCompte nomCompte={nomCompte} surNomCompte={surNomCompte} typeCompte={typeCompte} marchesPublics={marchesPublics} />
      {existant ? (
        <p className="text-sm text-texte-doux" data-entreprise-existante={existant.id}>
          « {existant.libelle} » existe déjà dans le CRM.{" "}
          <button type="button" onClick={() => surChoisirExistant(existant.id)} className="font-semibold text-marque-texte hover:underline">
            Le choisir
          </button>
        </p>
      ) : null}
    </div>
  );
}

/** Ce que la lecture a donné, sous la zone de dépôt. */
function EtatDeLecture({
  enCours,
  lecture,
  message,
  remplis,
  libelle,
}: {
  enCours: boolean;
  lecture: LectureContact | null;
  message: string | null;
  remplis: string[];
  /** Ce qui a été lu, quand ce n'est ni un export LinkedIn ni un CV. */
  libelle?: string;
}) {
  if (enCours) {
    return (
      <p className="flex items-center gap-2 text-sm text-texte-doux sm:col-span-2" role="status">
        <Loader2 className="size-4 animate-spin" />
        Lecture du fichier…
      </p>
    );
  }
  if (message) return <p className="text-sm text-danger sm:col-span-2" role="status">{message}</p>;
  if (!lecture) return null;

  return (
    <div className="space-y-2 sm:col-span-2" role="status">
      {lecture.issue === "SCANNE" ? (
        <p className="text-sm text-texte-doux">PDF scanné : il n&apos;a pas de texte à lire. Saisissez les champs.</p>
      ) : lecture.issue === "NON_LU" ? (
        <p className="text-sm text-texte-doux">Ce format ne se lit pas : saisissez les champs.</p>
      ) : (
        <p className="flex items-start gap-2 text-sm text-texte">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-marque-texte" />
          <span>
            {libelle ?? (lecture.origine === "LINKEDIN" ? "Export LinkedIn lu. " : "CV lu. ")}
            {remplis.length > 0
              ? `Rempli : ${remplis.map((champ) => LIBELLES_CHAMPS[champ] ?? champ).join(", ")} — vérifiez avant d'enregistrer.`
              : "Aucun champ vide à remplir : ce que vous aviez saisi est gardé."}
          </span>
        </p>
      )}
      {lecture.doublon ? (
        <p className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger-doux p-3 text-sm text-danger">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          {lecture.doublon}
        </p>
      ) : null}
      {lecture.opposition ? (
        <p className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger-doux p-3 text-sm text-danger">
          <ShieldOff className="mt-0.5 size-4 shrink-0" />
          {lecture.opposition}
        </p>
      ) : null}
    </div>
  );
}
