FROM node:24-bookworm-slim AS ui
WORKDIR /src
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY src ./src
COPY worker ./worker
COPY scripts ./scripts
COPY drizzle ./drizzle
COPY public ./public
COPY index.html tsconfig.json vite.config.ts ./
RUN npm run build:api
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home nexora
COPY api ./api
COPY --from=ui /src/web ./web
USER nexora
EXPOSE 8000
HEALTHCHECK --start-period=30s CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8000')+'/api/health',timeout=3)"
CMD ["sh","-c","exec uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
