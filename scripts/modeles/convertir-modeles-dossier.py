#!/usr/bin/env python3
"""
Lot « Dossier de compétences » — des deux fichiers de Louis, deux MODÈLES.

POURQUOI : le modèle Mistral et l'exemple Consulting sont de VRAIS dossiers.
Le premier porte le parcours d'un candidat réel (sous son trigramme) et les
coordonnées de Louis en pied de page ; le second, le parcours d'un autre
candidat et le téléphone et l'email d'un BM. Un modèle est une donnée du
CRM, lue par les Founders et relue à chaque génération : il ne doit rien
porter de personnel. Le script ne fait donc que :

  1. remplacer le TEXTE de chaque paragraphe écrit par son rôle (« Intitulé
     du poste », « Mission », « Établissement »…) — la mise en forme, les
     puces, la barre décorative et l'ordre des paragraphes ne bougent pas :
     c'est d'eux que le CRM clone les lignes du dossier ;
  2. remplacer, en pied de page, le nom, le téléphone et l'email du BM par
     les champs `{bm_nom}` (sa ligne), `{bm_telephone}` et
     `{bm_email}` (la suivante) — le BM qui
     génère le dossier ;
  3. retirer la rubrique « PROJETS ACADÉMIQUES » de l'exemple Consulting, que
     le CRM ne sait pas remplir (signalé à Louis) ;
  4. vider l'auteur et le dernier modificateur des propriétés du fichier.

Il REFUSE s'il ne retrouve pas les quatre rubriques attendues : un fichier
modifié depuis doit être relu, pas converti à l'aveugle.

Usage : python3 -I scripts/modeles/convertir-modeles-dossier.py <dossier des modèles> <dossier de sortie>
"""

import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from xml.dom import minidom

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

SOURCES = {
    "MISTRAL_Template Dossier compétences.docx": "mistral-dossier-competences.docx",
    "CONSULTING Exemple DCossier compétences.docx": "consulting-dossier-competences.docx",
}

RUBRIQUES = {"competences", "langues", "formation", "experience professionnelle"}
A_RETIRER = {"projets academiques"}


def normaliser(texte: str) -> str:
    # Les caractères de mise en forme invisibles (U+202C…) ne sont pas du texte :
    # un paragraphe qui n'a qu'eux est vide.
    sans = unicodedata.normalize("NFD", texte)
    sans = "".join(c for c in sans if unicodedata.category(c) not in ("Mn", "Cf"))
    return re.sub(r"\s+", " ", sans).strip().lower()


def elements(noeud, nom):
    return noeud.getElementsByTagNameNS(W, nom)


def texte_de(p) -> str:
    return "".join(t.firstChild.data if t.firstChild else "" for t in elements(p, "t"))


def a_un_dessin(p) -> bool:
    return bool(elements(p, "drawing").length or elements(p, "pict").length or p.getElementsByTagName("mc:AlternateContent").length)


def est_puce(p) -> bool:
    return bool(elements(p, "numPr").length)


def poser_texte(p, texte: str) -> None:
    """Le premier w:t reçoit le texte (sa mise en forme fait foi), les autres sont vidés."""
    ts = list(elements(p, "t"))
    for i, t in enumerate(ts):
        while t.firstChild:
            t.removeChild(t.firstChild)
        if i == 0:
            t.appendChild(t.ownerDocument.createTextNode(texte))
            t.setAttribute("xml:space", "preserve")
    # Une tabulation d'origine (période → entreprise) reste où elle est.


def convertir_corps(xml: str, nom: str) -> str:
    doc = minidom.parseString(xml.encode("utf-8"))
    corps = elements(doc, "body")[0]
    enfants = [n for n in corps.childNodes if n.nodeType == n.ELEMENT_NODE]
    paragraphes = [n for n in enfants if n.localName == "p"]

    # Un modèle en puces (Consulting) titre ses familles ; un modèle en lignes (Mistral) n'a que des lignes.
    rubrique = None
    competences_en_puces = False
    for p in paragraphes:
        t = normaliser(texte_de(p))
        if t in RUBRIQUES:
            rubrique = t
        elif rubrique == "competences" and est_puce(p):
            competences_en_puces = True

    rubrique = None
    vus = set()
    en_tete = 0
    a_retirer = []
    for p in paragraphes:
        t = normaliser(texte_de(p))
        if t in RUBRIQUES:
            rubrique = t
            vus.add(t)
            continue
        if t in A_RETIRER:
            rubrique = "retirer"
        if rubrique == "retirer":
            a_retirer.append(p)
            continue
        if not t or a_un_dessin(p):
            continue
        if rubrique is None:
            en_tete += 1
            poser_texte(p, ["X_XX", "Intitulé du poste", "N ans d'expérience"][min(en_tete, 3) - 1])
        elif rubrique == "competences":
            poser_texte(p, "FAMILLE DE COMPÉTENCES" if competences_en_puces and not est_puce(p) else "Famille : compétence, compétence, compétence")
        elif rubrique == "langues":
            poser_texte(p, "Langue, niveau")
        elif rubrique == "formation":
            poser_texte(p, "Année  Diplôme" if re.search(r"(19|20)\d\d", t) else "Établissement")
        elif rubrique == "experience professionnelle":
            if est_puce(p):
                poser_texte(p, "Mission")
            elif t.startswith("environnement"):
                poser_texte(p, "Environnement technique : outils")
            elif re.search(r"(19|20)\d\d", t):
                poser_texte(p, "Période — ENTREPRISE")
            else:
                poser_texte(p, "Intitulé du poste")
    manquantes = (RUBRIQUES - {"langues"}) - vus
    if manquantes:
        raise SystemExit(f"{nom} : rubriques introuvables : {', '.join(sorted(manquantes))}")
    for p in a_retirer:
        corps.removeChild(p)
    return doc.toxml(encoding="UTF-8").decode("utf-8")


def convertir_pied(xml: str, nom: str) -> str:
    doc = minidom.parseString(xml.encode("utf-8"))
    # Deux lignes : le nom, puis « téléphone / email ».
    ecrits = [p for p in elements(doc, "p") if texte_de(p).strip()]
    contacts = [i for i, p in enumerate(ecrits) if "@" in texte_de(p)]
    if len(contacts) != 1 or contacts[0] == 0:
        raise SystemExit(f"{nom} : le pied de page devait porter un nom puis une ligne de contact.")
    poser_texte(ecrits[contacts[0] - 1], "{bm_nom}")
    poser_texte(ecrits[contacts[0]], "{bm_telephone} / {bm_email}")
    return doc.toxml(encoding="UTF-8").decode("utf-8")


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    source, sortie = Path(sys.argv[1]), Path(sys.argv[2])
    sortie.mkdir(parents=True, exist_ok=True)
    for nom_source, nom_sortie in SOURCES.items():
        with zipfile.ZipFile(source / nom_source) as entree, zipfile.ZipFile(sortie / nom_sortie, "w", zipfile.ZIP_DEFLATED) as cible:
            pieds = 0
            for info in entree.infolist():
                contenu = entree.read(info.filename)
                if info.filename == "word/document.xml":
                    contenu = convertir_corps(contenu.decode("utf-8"), nom_source).encode("utf-8")
                elif re.fullmatch(r"word/footer\d*\.xml", info.filename) and b"@" in contenu:
                    contenu = convertir_pied(contenu.decode("utf-8"), nom_source).encode("utf-8")
                    pieds += 1
                elif info.filename == "docProps/core.xml":
                    texte = contenu.decode("utf-8")
                    texte = re.sub(r"<dc:creator>.*?</dc:creator>", "<dc:creator>VECTIO</dc:creator>", texte)
                    texte = re.sub(r"<cp:lastModifiedBy>.*?</cp:lastModifiedBy>", "<cp:lastModifiedBy>VECTIO</cp:lastModifiedBy>", texte)
                    contenu = texte.encode("utf-8")
                cible.writestr(info, contenu)
            if pieds != 1:
                raise SystemExit(f"{nom_source} : pied de page de contact introuvable.")
        print(f"{nom_source} → {nom_sortie}")


if __name__ == "__main__":
    main()
