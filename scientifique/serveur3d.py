"""Service local Axone. Chaque fenêtre 3D possède son processus NEURON."""
import asyncio
import logging
import multiprocessing
from pathlib import Path
from contextlib import suppress

import plotly
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from experience3d import moteur
from carnet_local import router
from eeg_api import router as eeg_router
from observations_eeg import router as observations_router
from bibliotheque_api import router as bibliotheque_router
from classique_api import router as classique_router


ROOT = Path(__file__).resolve().parents[1]
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
app.include_router(router)
app.include_router(eeg_router)
app.include_router(observations_router)
app.include_router(bibliotheque_router)
app.include_router(classique_router)
app.mount("/app", StaticFiles(directory=ROOT/"app"), name="interface")
app.mount("/3d", StaticFiles(directory=ROOT/"espace3d/public", html=True), name="espace")
app.mount("/donnees", StaticFiles(directory=ROOT/"donnees"), name="donnees")
for dossier in ("validation-passive", "diagnostic-passif", "docs"):
    app.mount("/"+dossier, StaticFiles(directory=ROOT/dossier), name=dossier)
if (ROOT/"scientifique/sorties").is_dir():
    app.mount("/scientifique/sorties", StaticFiles(directory=ROOT/"scientifique/sorties"), name="atelier")


@app.get("/api/sante")
def sante():
    return {"service":"axone-3d", "protocole":1, "laboratoire":2, "atelier_eeg":1, "observations_eeg":1,"bibliotheque":1,"questions_etude":1}


@app.get("/plotly.js")
def plotly_js():
    return FileResponse(Path(plotly.__file__).parent/"package_data/plotly.min.js", media_type="text/javascript")


@app.get("/")
def accueil():
    return FileResponse(ROOT/"laboratoire.html")


@app.get("/{fichier}")
def fichier_local(fichier: str):
    if fichier not in {"index.html","laboratoire.html","AGENTS.md","interface.js","affichage.js","modele.js","style.css"}:
        raise HTTPException(404)
    return FileResponse(ROOT/fichier)


def echanger(pipe, message):
    pipe.send(message)
    if not pipe.poll(60):
        raise TimeoutError("Le moteur NEURON ne répond plus.")
    return pipe.recv()


@app.websocket("/api/session")
async def session(ws: WebSocket):
    if ws.headers.get("origin") != f"http://{ws.headers.get('host')}":
        await ws.close(code=1008)
        return
    await ws.accept()
    ctx = multiprocessing.get_context("spawn")
    pipe, child = ctx.Pipe()
    proc = ctx.Process(target=moteur, args=(child,), daemon=True)
    try:
        try:
            proc.start()
        except (OSError, RuntimeError):
            logging.getLogger("uvicorn.error").exception("Démarrage du processus NEURON impossible")
            await ws.close(code=1011, reason="Le serveur répond, mais le processus NEURON n’a pas démarré.")
            return
        child.close()
        while True:
            msg = await ws.receive_json()
            if not isinstance(msg, dict):
                raise ValueError("Format de commande invalide.")
            reponse = await asyncio.to_thread(echanger, pipe, msg)
            if isinstance(reponse, bytes):
                await ws.send_bytes(reponse)
            else:
                await ws.send_json(reponse)
    except WebSocketDisconnect:
        pass
    except (TimeoutError, EOFError, ValueError, OSError):
        logging.getLogger("uvicorn.error").exception("Session NEURON interrompue")
        with suppress(RuntimeError, OSError):
            await ws.close(code=1011, reason="La communication avec le processus NEURON a été interrompue.")
    finally:
        child.close()
        pipe.close()
        if proc.pid is not None:
            if proc.is_alive():
                proc.terminate()
            await asyncio.to_thread(proc.join, 2)
