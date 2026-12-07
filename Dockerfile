FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client client
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && mkdir uploads && chown node uploads
COPY server server
COPY --from=build /app/dist dist
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
