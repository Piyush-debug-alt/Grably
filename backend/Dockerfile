FROM node:22-bookworm-slim AS api
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev && mkdir -p media && chown node:node media
COPY backend/*.js ./
COPY database/schema.sql /app/database/schema.sql
ENV HOST=0.0.0.0
USER node
EXPOSE 3000
CMD ["node", "server.js"]

FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src ./src
COPY frontend/public ./public
RUN npm run build

FROM api AS production
ENV NODE_ENV=production
COPY --from=frontend /app/dist /app/frontend/dist
