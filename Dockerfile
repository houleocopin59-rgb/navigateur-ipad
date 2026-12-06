FROM ghcr.io/puppeteer/puppeteer:22.0.0

USER root
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

EXPOSE 3000
CMD ["npm", "start"]

