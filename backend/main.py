"""Creates the FastAPI app: CORS, start-up loading, one error format, and the routes."""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import config
import data_service
import model_service
import nasa_service
import routes


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs once when the server starts: load the CSV and both models, then refresh the risk labels."""
    data_service.load_data()
    model_service.load_models()
    # labels come from the rule + the thresholds inside model1.pkl, so they always match the model
    data_service.set_labels(model_service.rule_labels(data_service.get_dataframe()))
    yield


app = FastAPI(title="DuriGuard API", lifespan=lifespan)

# Allow the React app (a different address) to call this API
app.add_middleware(CORSMiddleware, allow_origins=config.FRONTEND_ORIGINS,
                   allow_methods=["*"], allow_headers=["*"])

app.include_router(routes.router)


@app.get("/health")
def health():
    return {"status": "ok"}


# ---- every error is returned as {"detail": "plain message"} ----
@app.exception_handler(data_service.DataNotFound)
async def not_found_handler(request: Request, exc: data_service.DataNotFound):
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(nasa_service.DataUnavailable)
async def unavailable_handler(request: Request, exc: nasa_service.DataUnavailable):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    messages = []
    for error in exc.errors():
        field = ".".join(str(p) for p in error["loc"] if p not in ("body", "query"))
        text = error["msg"].removeprefix("Value error, ")
        messages.append(f"{field}: {text}" if field else text)
    return JSONResponse(status_code=422, content={"detail": "; ".join(messages)})


@app.exception_handler(Exception)
async def unexpected_handler(request: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on the server."})