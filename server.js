import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { epoxyPath } from '@mercuryworkshop/epoxy-transport';
import { baremuxPath } from '@mercuryworkshop/bare-mux/node';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);

let scramFolder = join(__dirname, 'node_modules/@mercuryworkshop/scramjet/dist');
if (!existsSync(scramFolder)) {
  scramFolder = join(__dirname, 'node_modules/@mercuryworkshop/scramjet');
}

app.use('/scram/', express.static(scramFolder));
app.use('/epoxy/', express.static(epoxyPath));
app.use('/baremux/', express.static(baremuxPath));

// Service Worker intégré directement
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.send(`
    importScripts('/scram/scramjet.all.js');
    const { ScramjetServiceWorker } = $scramjetLoadWorker();
    const scramjet = new ScramjetServiceWorker();

    self.addEventListener('fetch', (event) => {
      event.respondWith((async () => {
        await scramjet.loadConfig();
        if (scramjet.route(event)) {
          return scramjet.fetch(event);
        }
        return fetch(event.request);
      })());
    });
  `);
});

app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

server.on('upgrade', (req, socket, head) => {
  if (req.url.endsWith('/wisp/')) {
    wisp.routeRequest(req, socket, head);
  } else {
    socket.end();
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Proxy Scramjet + Wisp actif sur le port ${PORT}`));
