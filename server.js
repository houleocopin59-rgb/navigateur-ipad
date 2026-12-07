const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const puppeteer = require('puppeteer');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const WIDTH = 640;
const HEIGHT = 480;
const MAX_USERS = 2; // Limite stricte pour ne pas saturer la RAM gratuite
let activeUsers = 0;

app.use(express.static(__dirname));

wss.on('connection', async (ws) => {
  // Vérifier s'il reste de la place
  if (activeUsers >= MAX_USERS) {
    ws.send(JSON.stringify({
      type: 'full',
      message: `Serveur complet (${MAX_USERS}/${MAX_USERS} utilisateurs actifs). Réessaie dans quelques minutes ou soutiens le serveur pour augmenter la capacité !`
    }));
    ws.close();
    return;
  }

  activeUsers++;
  console.log(`Nouvelle connexion (${activeUsers}/${MAX_USERS})`);

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--single-process',
        '--disable-blink-features=AutomationControlled',
        '--disable-extensions',
        '--mute-audio'
      ]
    });

    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH, height: HEIGHT });

    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });

    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const type = req.resourceType();
      if (type === 'font' || type === 'media') {
        req.abort();
      } else {
        req.continue();
      }
    });

    page.on('domcontentloaded', async () => {
      await page.addStyleTag({
        content: '*, *::before, *::after { animation: none !important; transition: none !important; }'
      }).catch(() => {});
    });

    const client = await page.createCDPSession();
    await client.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 35,
      maxWidth: WIDTH,
      maxHeight: HEIGHT,
      everyNthFrame: 3
    });

    client.on('Page.screencastFrame', async ({ data, sessionId }) => {
      if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount === 0) {
        ws.send(JSON.stringify({ type: 'frame', image: data }));
      }
      try {
        await client.send('Page.screencastFrameAck', { sessionId });
      } catch (e) {}
    });

    page.goto('https://duckduckgo.com', { waitUntil: 'domcontentloaded' }).catch(() => {});

    ws.on('message', async (message) => {
      const data = JSON.parse(message);
      try {
        if (data.type === 'navigate') {
          await page.goto(data.url, { waitUntil: 'domcontentloaded' });
        } else if (data.type === 'tap') {
          const x = Math.round(data.x * WIDTH);
          const y = Math.round(data.y * HEIGHT);
          await page.mouse.move(x, y);
          await page.mouse.click(x, y, { delay: 30 });
        } else if (data.type === 'scroll') {
          await page.mouse.wheel({ deltaY: data.deltaY * 3 });
        } else if (data.type === 'type') {
          await page.keyboard.sendCharacter(data.text);
        } else if (data.type === 'key') {
          await page.keyboard.press(data.key);
        }
      } catch (err) {}
    });

  } catch (err) {
    console.error('Erreur navigateur:', err);
  }

  // Libérer la place dès que l'utilisateur ferme l'onglet
  ws.on('close', async () => {
    activeUsers = Math.max(0, activeUsers - 1);
    console.log(`Déconnexion (${activeUsers}/${MAX_USERS})`);
    if (browser) {
      await browser.close().catch(() => {});
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Serveur actif sur le port ${PORT} (Max ${MAX_USERS} utilisateurs)`));
