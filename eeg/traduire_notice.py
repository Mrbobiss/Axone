"""Traduction locale des notices publiques, avec le modèle Argos anglais-français."""
import hashlib
import json
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen

MODELE=Path(sys.prefix)/"share/axone-traduction"
URL="https://huggingface.co/TiberiuCristianLeon/Argostranslate/resolve/c57c8db597a5607fc23f21af7c9449d2cc7cc332/translate-en_fr-1_9.argosmodel"


def installer():
    if (MODELE/"model/model.bin").is_file():
        return
    MODELE.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=MODELE.parent) as temp:
        dest=Path(temp)
        with urlopen(URL,timeout=60) as source, (dest/"paquet").open("wb") as target:
            shutil.copyfileobj(source,target)
        if hashlib.sha256((dest/"paquet").read_bytes()).hexdigest()!="3a65ed83364f4e7b06e30f9dd823db1934899ed3ce839e63f46dc7b09dc797b4":
            raise ValueError("Empreinte du modèle de traduction incorrecte.")
        with zipfile.ZipFile(dest/"paquet") as archive:
            for entry in archive.namelist():
                parts=Path(entry).parts
                if len(parts)<2 or ".." in parts or Path(entry).is_absolute():
                    continue
                if parts[1] not in ("model","sentencepiece.model","LICENSE","metadata.json") or entry.endswith("/"):
                    continue
                path=dest/"pret"/Path(*parts[1:])
                path.parent.mkdir(parents=True,exist_ok=True)
                with archive.open(entry) as src,path.open("wb") as dst:
                    shutil.copyfileobj(src,dst)
        if not (dest/"pret/model/model.bin").is_file() or not (dest/"pret/sentencepiece.model").is_file():
            raise ValueError("Le paquet de traduction est incomplet.")
        (dest/"pret").rename(MODELE)


def traduire(text):
    import ctranslate2
    import sentencepiece as spm
    sp=spm.SentencePieceProcessor(model_file=str(MODELE/"sentencepiece.model"))
    translator=ctranslate2.Translator(str(MODELE/"model"),device="cpu",compute_type="int8",intra_threads=2)
    morceaux=[]
    for phrase in re.split(r"(?<=[.!?])\s+|\n+",text):
        tokens=sp.encode(phrase,out_type=str)
        morceaux.extend(tokens[i:i+180] for i in range(0,len(tokens),180))
    return " ".join("".join(row.hypotheses[0]).replace("▁"," ").strip()
                    for row in translator.translate_batch(morceaux,beam_size=2,max_batch_size=4))


if __name__=="__main__":
    if "--installer" in sys.argv:
        installer()
    else:
        print(json.dumps(traduire(json.load(sys.stdin)),ensure_ascii=False))
