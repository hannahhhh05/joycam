FROM node:24-slim AS web
WORKDIR /app
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci
COPY . .
RUN cd web && VITE_RUNTIME=server npm run build

FROM python:3.13-slim
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY --from=web /app/web/dist /app/web/dist
RUN useradd -m joycam && chown -R joycam /app/backend
USER joycam
ENV JOYCAM_CREATE_TABLES=0
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && uvicorn joycam.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
