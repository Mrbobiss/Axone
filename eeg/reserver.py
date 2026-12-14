"""Conserver une acquisition auditive publique sans ouvrir ses signaux ni ses annotations."""
import sys
from pathlib import Path
from urllib.request import urlopen
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scientifique"))
from eeg_reserve import deposer

if __name__=="__main__":
    name="sub-001_task-P300_run-1_eeg.set"
    url="https://s3.amazonaws.com/openneuro.org/ds003061/sub-001/eeg/"+name
    with urlopen(url, timeout=120) as source:
        print(deposer(source,name,"ds003061 / sub-001",
            "OpenNeuro ds003061 v1.1.2 · tâche auditive P300, run 1 · https://openneuro.org/datasets/ds003061/versions/1.1.2",
            "2975e3a5779465394e03961323e25f4a"))
