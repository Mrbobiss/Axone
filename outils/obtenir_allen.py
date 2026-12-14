"""Installe les deux originaux Allen vérifiés pour les ateliers historiques."""
import hashlib
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen


DATA = Path(__file__).resolve().parents[1] / "donnees"
FICHIERS = (
    ("allen-464212183.swc", "491119539", "3618b3c5f55bcbf0df7ee5187e1cbcae0d59fa01a19f603f3be49158bde37d89"),
    ("allen-464212183.nwb", "491202878", "6e663e329261c4302748df0286edd6a3168ff3e20f2433f413e2ac6240d10ddb"),
)


def empreinte(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024**2), b""):
            digest.update(chunk)
    return digest.hexdigest()


def installer():
    DATA.mkdir(exist_ok=True)
    for name, ident, expected in FICHIERS:
        dest = DATA / name
        if dest.exists():
            if empreinte(dest) != expected:
                raise ValueError(f"{name} a été modifié. Conservez votre copie avant de réinstaller.")
            print(f"{name} · SHA-256 OK")
            continue
        with tempfile.TemporaryDirectory(dir=DATA) as temp:
            path = Path(temp) / name
            url = "https://api.brain-map.org/api/v2/well_known_file_download/" + ident
            with urlopen(url, timeout=90) as src, path.open("xb") as out:
                shutil.copyfileobj(src, out, length=1024**2)
            if empreinte(path) != expected:
                raise ValueError(f"Empreinte inattendue pour {name}.")
            path.replace(dest)
        print(f"{name} · SHA-256 OK")


if __name__ == "__main__":
    installer()
