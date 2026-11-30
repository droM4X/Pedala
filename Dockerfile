FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY index.html i18n.js glossary.js qr.js sw.js manifest.webmanifest remote.html latest.json ./
COPY lang/ ./lang/
COPY icons/ ./icons/
COPY lib/ ./lib/
COPY api/ ./api/
COPY middleware.js server.js ./

USER node
EXPOSE 8765
CMD ["node", "server.js"]
