# VoltTwin Studio as one container: the FastAPI API serves the built web app and spawns the solver workers.
# Used by Hugging Face Spaces (Docker SDK, port 7860); works on any Docker host.

FROM node:22-slim AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.json vite.config.mjs ./
RUN npm ci --no-audit --no-fund
COPY apps ./apps
COPY packages ./packages
COPY data ./data
RUN npm run build

FROM python:3.14-slim
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYBAMM_DISABLE_TELEMETRY=true \
    VOLTTWIN_DATA_DIR=/tmp/volttwin \
    PORT=7860
RUN useradd -m -u 1000 user
WORKDIR /home/user/app
COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt
COPY --chown=user packages ./packages
COPY --chown=user services ./services
COPY --chown=user data ./data
COPY --chown=user --from=web /app/dist ./dist
USER user
EXPOSE 7860
CMD ["sh", "-c", "uvicorn services.api.main:app --host 0.0.0.0 --port ${PORT}"]
