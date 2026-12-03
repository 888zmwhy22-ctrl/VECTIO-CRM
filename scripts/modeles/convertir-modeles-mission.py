#!/usr/bin/env python3
"""
Lot « Documents de mission » — conversion des modèles Word de Louis en modèles
à champs de fusion (docxtemplater).

POURQUOI CE SCRIPT EST DANS LE DÉPÔT : il est la PREUVE de ce qui a été
changé dans les modèles, et de rien d'autre. Louis les fait valider par un
avocat (décision du 02/12/2026) : « Tu signales, tu ne réécris pas mes
modèles. » Le script ne fait donc que trois choses :

  1. remplacer chaque « XXX », « XXXXX », « Xx », « DATE » et chaque
     coordonnée écrite en dur du responsable de suivi par un champ
     `{…}` — le texte autour, la mise en forme et les en-têtes ne bougent pas ;
  2. ajouter UN paragraphe conditionnel à la PTC, « Consultant proposé »,
     qui ne s'imprime que si un candidat est choisi (décision de Louis : « le
     profil du candidat s'ajoute s'il y en a un ») ;
  3. vider l'auteur et le dernier modificateur des propriétés du fichier
     (des noms de salariés, sans rapport avec le contenu).

Tout le reste — obligations, clauses, signature de la présidente — est
recopié tel quel. Le script REFUSE s'il ne retrouve pas exactement ce qu'il
cherche : un modèle modifié depuis doit être relu, pas converti à l'aveugle.

Usage : python3 -I scripts/modeles/convertir-modeles-mission.py <dossier des modèles> <dossier de sortie>
"""

import re
import sys
import zipfile
from pathlib import Path

PARAGRAPHE = re.compile(r"<w:p[ >].*?</w:p>", re.S)
TEXTE = re.compile(r"(<w:t(?: [^>]*)?>)(.*?)(</w:t>)", re.S)


def texte_de(paragraphe: str) -> str:
    return "".join(m.group(2) for m in TEXTE.finditer(paragraphe))


def remplacer(paragraphe: str, ancien: str, nouveau: str) -> str:
    """Remplace `ancien` (qui peut chevaucher plusieurs runs) par `nouveau`.

    Le nouveau texte prend la place du début de l'ancien, dans le run qui le
    porte : il en garde la mise en forme. Les morceaux suivants sont vidés.
    """
    morceaux = list(TEXTE.finditer(paragraphe))
    complet = "".join(m.group(2) for m in morceaux)
    debut = complet.find(ancien)
    if debut < 0:
        raise SystemExit(f"Introuvable : « {ancien} » dans « {complet} »")
    fin = debut + len(ancien)
    position = 0
    sortie, curseur = [], 0
    pose = False
    for m in morceaux:
        t = m.group(2)
        a, b = position, position + len(t)
        position = b
        if b <= debut or a >= fin:
            continue
        gauche = t[: max(0, debut - a)]
        droite = t[max(0, fin - a):] if fin < b else ""
        milieu = "" if pose else nouveau
        pose = True
        ouverture = m.group(1)
        if "xml:space" not in ouverture:
            ouverture = ouverture.replace("<w:t", '<w:t xml:space="preserve"', 1)
        sortie.append(paragraphe[curseur : m.start()])
        sortie.append(ouverture + gauche + milieu + droite + m.group(3))
        curseur = m.end()
    sortie.append(paragraphe[curseur:])
    return "".join(sortie)


def ajouter_texte(paragraphe: str, texte: str) -> str:
    """Pose un run de texte à la fin d'un paragraphe (vide ou non)."""
    run = f'<w:r><w:t xml:space="preserve">{texte}</w:t></w:r>'
    return paragraphe[: paragraphe.rfind("</w:p>")] + run + "</w:p>"


class Document:
    def __init__(self, xml: str):
        self.xml = xml

    def paragraphes(self):
        return list(PARAGRAPHE.finditer(self.xml))

    def chercher(self, predicat, rang=0, apres=0):
        """Le `rang`-ième paragraphe (à partir de l'indice `apres`) dont le texte vérifie `predicat`."""
        trouves = [(i, m) for i, m in enumerate(self.paragraphes()) if i >= apres and predicat(texte_de(m.group(0)))]
        if len(trouves) <= rang:
            raise SystemExit(f"Paragraphe introuvable (rang {rang}) : {predicat.__doc__ or predicat}")
        return trouves[rang]

    def remplacer_dans(self, indice, fonction):
        m = self.paragraphes()[indice]
        self.xml = self.xml[: m.start()] + fonction(m.group(0)) + self.xml[m.end() :]

    def supprimer(self, indice):
        m = self.paragraphes()[indice]
        self.xml = self.xml[: m.start()] + self.xml[m.end() :]

    def inserer_apres(self, indice, paragraphe):
        m = self.paragraphes()[indice]
        self.xml = self.xml[: m.end()] + paragraphe + self.xml[m.end() :]


def egal(valeur):
    def predicat(t):
        return t.strip().replace("\xa0", " ") == valeur

    predicat.__doc__ = valeur
    return predicat


def commence(valeur):
    def predicat(t):
        return t.replace("\xa0", " ").lstrip().startswith(valeur)

    predicat.__doc__ = valeur + "…"
    return predicat


def champ(doc, predicat, ancien, nouveau, rang=0, apres=0):
    i, _ = doc.chercher(predicat, rang, apres)
    doc.remplacer_dans(i, lambda p: remplacer(p, ancien, nouveau))
    return i


def responsable_de_suivi(doc):
    champ(doc, commence("Responsable de suivi"), "Sophie CARISEY", "{suivi_nom}")
    i, m = doc.chercher(commence("Adresse : sophie.carisey"))
    ancien = texte_de(m.group(0)).split(": ", 1)[1]
    doc.remplacer_dans(i, lambda p: remplacer(p, ancien, "{suivi_email}"))
    champ(doc, commence("Téléphone : 07"), "07 81 91 85 73", "{suivi_telephone}")


def ordre_de_mission(doc):
    champ(doc, commence("ORDRE DE MISSION"), "XXXXX", "{numero}")
    responsable_de_suivi(doc)
    client, _ = doc.chercher(egal("CLIENT"))
    for libelle, nom in [
        ("Société", "client_societe"),
        ("Adresse", "client_adresse"),
        ("Interlocuteur client", "interlocuteur_nom"),
        ("Fonction interlocuteur", "interlocuteur_fonction"),
        ("Téléphone", "interlocuteur_telephone"),
        ("Mail", "interlocuteur_email"),
    ]:
        champ(doc, egal(f"{libelle} : XXX"), "XXX", "{" + nom + "}", apres=client)
    collaborateur, _ = doc.chercher(egal("COLLABORATEUR"))
    for libelle, nom in [
        ("Nom", "collaborateur_nom"),
        ("Prénom", "collaborateur_prenom"),
        ("Adresse", "collaborateur_adresse"),
        ("Fonction", "collaborateur_fonction"),
        ("Téléphone", "collaborateur_telephone"),
        ("Mail", "collaborateur_email"),
    ]:
        champ(doc, egal(f"{libelle} : XXX"), "XXX", "{" + nom + "}", apres=collaborateur)
    champ(doc, egal("Référence projet : XXX"), "XXX", "{reference_projet}")
    champ(doc, egal("Objet de la mission : XXX"), "XXX", "{objet}")
    # Les neuf lignes « Xx » deviennent UNE ligne répétée : une par ligne de
    # la description du besoin (boucle de paragraphe de docxtemplater).
    lignes = [i for i, m in enumerate(doc.paragraphes()) if texte_de(m.group(0)).strip() == "Xx"]
    if len(lignes) != 9:
        raise SystemExit(f"Attendu 9 lignes « Xx », trouvé {len(lignes)}")
    doc.remplacer_dans(lignes[0], lambda p: remplacer(p, "Xx", "{#objet_details}{.}{/objet_details}"))
    for i in reversed(lignes[1:]):
        doc.supprimer(i)
    champ(doc, commence("Date de démarrage"), "XXX", "{date_debut}")
    champ(doc, commence("Date de fin"), "XXX", "{date_fin}")
    champ(doc, commence("Durée de la mission"), "XXX", "{duree}")
    champ(doc, egal("Lieu de la mission : XXX"), "XXX", "{lieu}")
    # Les cases de frais : « X » coché, une espace sinon.
    champ(doc, commence("X  Utilisation"), "X", "{case_transports}")
    i, m = doc.chercher(commence("Forfait de 4€"))
    doc.remplacer_dans(i, lambda p: remplacer(p, "     ", " {case_forfait}   "))
    champ(doc, commence("X  Un Ticket"), "X", "{case_ticket}")
    champ(doc, egal("Date : XXX"), "XXX", "{date_document}")


def suivi_de_mission(doc):
    for libelle, nom, ancien in [
        ("Consultant :", "consultant", "Bertrand VANYSACKER"),
        ("Client :", "client", "GIMA"),
    ]:
        i, m = doc.chercher(commence(libelle))
        texte = texte_de(m.group(0))
        if ancien in texte:
            # Le modèle CONSULTING portait le nom d'un vrai consultant et de son
            # client : un reste d'utilisation, signalé à Louis.
            doc.remplacer_dans(i, lambda p, a=ancien, n=nom: remplacer(p, a, "{" + n + "}"))
        else:
            doc.remplacer_dans(i, lambda p, n=nom: ajouter_texte(p, "{" + n + "}"))
    for libelle, nom in [("Mission :", "mission"), ("Début de mission :", "date_debut"), ("Fin de mission :", "date_fin")]:
        i, _ = doc.chercher(commence(libelle))
        doc.remplacer_dans(i, lambda p, n=nom: ajouter_texte(p, " {" + n + "}" if n == "date_fin" else "{" + n + "}"))
    for n in range(1, 6):
        bloc, _ = doc.chercher(egal(f"SUIVI {n}"))
        date, m = doc.chercher(commence("Date :"), apres=bloc)
        espace = "" if texte_de(m.group(0)).endswith(" ") else " "
        doc.remplacer_dans(date, lambda p, n=n, e=espace: ajouter_texte(p, f"{e}{{suivi{n}_date}}"))
        suivant = doc.paragraphes()[date + 1]
        if texte_de(suivant.group(0)).strip():
            raise SystemExit(f"SUIVI {n} : le paragraphe après « Date : » n'est pas vide")
        doc.remplacer_dans(date + 1, lambda p, n=n: ajouter_texte(p, f"{{suivi{n}_texte}}"))


def ptc(doc):
    champ(doc, egal("XXXXX"), "XXXXX", "{projet}")
    champ(doc, commence("Dans le cadre du projet"), "XXXX", "{projet}")
    champ(doc, commence("Démarrage des travaux"), "DATE", "{date_debut}")
    champ(doc, commence("Livraison finale"), "DATE", "{date_fin}")
    champ(doc, commence("Le suivi et la coordination générale"), "Sophie CARISEY", "{suivi_nom}")
    champ(doc, egal("Pour XXXX :"), "XXXX", "{client_societe}")
    champ(doc, commence("Les travaux seront menés"), "XXXX", "{client_adresse}")
    # LA SEULE AJOUTE : « Consultant proposé », après les rôles du suivi
    # VECTIO, en copiant la mise en forme du paragraphe d'introduction.
    i, m = doc.chercher(commence("L’Organisation des points de suivi"))
    _, intro = doc.chercher(commence("La réussite de ce projet"))
    proprietes = re.search(r"<w:pPr>.*?</w:pPr>", intro.group(0), re.S)
    run = re.search(r"<w:rPr>.*?</w:rPr>", intro.group(0), re.S)
    paragraphe = (
        "<w:p>"
        + (proprietes.group(0) if proprietes else "")
        + "<w:r>"
        + (run.group(0) if run else "")
        + '<w:t xml:space="preserve">{#consultant}Consultant proposé : {consultant}{/consultant}</w:t></w:r></w:p>'
    )
    doc.inserer_apres(i, paragraphe)


CONVERSIONS = {
    "ORDRE_MISSION": ordre_de_mission,
    "SUIVI_MISSION": suivi_de_mission,
    "PTC": ptc,
}

FICHIERS = {
    ("mistral", "PTC"): "MISTRAL_PRESTATION.docx",
    ("consulting", "PTC"): "CONSULTINGPRESTATION.docx",
    ("mistral", "ORDRE_MISSION"): "MISTRAL_OrdreDM.docx",
    ("consulting", "ORDRE_MISSION"): "CONSULTING_OrdreDM.docx",
    ("mistral", "SUIVI_MISSION"): "MISTRAL_SUIVI MISSION.docx",
    ("consulting", "SUIVI_MISSION"): "CONSULTING SUIVI MISSION.docx",
}


def convertir(source: Path, cible: Path, type_document: str):
    with zipfile.ZipFile(source) as entree:
        doc = Document(entree.read("word/document.xml").decode("utf8"))
        CONVERSIONS[type_document](doc)
        reste = [texte_de(m.group(0)) for m in doc.paragraphes() if re.search(r"\bX{3,}\b|\bXx\b|\bDATE\b", texte_de(m.group(0)))]
        if reste:
            raise SystemExit(f"{source.name} : des marques restent sans champ : {reste}")
        with zipfile.ZipFile(cible, "w", zipfile.ZIP_DEFLATED) as sortie:
            for info in entree.infolist():
                contenu = entree.read(info.filename)
                if info.filename == "word/document.xml":
                    contenu = doc.xml.encode("utf8")
                elif info.filename == "docProps/core.xml":
                    texte = contenu.decode("utf8")
                    texte = re.sub(r"<dc:creator>.*?</dc:creator>", "<dc:creator>VECTIO</dc:creator>", texte)
                    texte = re.sub(r"<cp:lastModifiedBy>.*?</cp:lastModifiedBy>", "<cp:lastModifiedBy>VECTIO</cp:lastModifiedBy>", texte)
                    contenu = texte.encode("utf8")
                sortie.writestr(info, contenu)


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    source, cible = Path(sys.argv[1]), Path(sys.argv[2])
    cible.mkdir(parents=True, exist_ok=True)
    for (societe, type_document), nom in FICHIERS.items():
        # Lot 11a : la PTC se nomme PTF à la lecture (valeur stockée inchangée).
        nom_lisible = "ptf" if type_document == "PTC" else type_document.lower().replace('_', '-')
        sortie = cible / f"{societe}-{nom_lisible}.docx"
        convertir(source / nom, sortie, type_document)
        print(f"{nom} → {sortie}")


if __name__ == "__main__":
    main()
