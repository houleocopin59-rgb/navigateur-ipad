import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { epoxyPath } from '@mercuryworkshop/epoxy-transport';
import { baremuxPath } from '@mercuryworkshop/bare-mux/node';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);

// Exposer les moteurs WebAssembly & Service Worker
app.use('/scram/', express.static(scramjetPath));
app.use('/epoxy/', express.static(epoxyPath));
app.use('/baremux/', express.static(baremuxPath));

// Générer le Service Worker automatiquement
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

// Tunnel WebSocket Wisp haute vitesse
server.on('upgrade', (req, socket, head) => {
  if (req.url.endsWith('/wisp/')) {
    wisp.routeRequest(req, socket, head);
  } else {
    socket.end();
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Proxy Scramjet + Wisp actif sur le port ${PORT}`));
