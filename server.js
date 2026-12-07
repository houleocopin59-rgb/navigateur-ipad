const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const puppeteer = require('puppeteer');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Résolution allégée pour gagner en vitesse sur Render Free
const WIDTH = 820;
const HEIGHT = 615;

app.use(express.static(__dirname));

wss.on('connection', async (ws) => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--single-process'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, isMobile: true, hasTouch: true });

  // Flux vidéo natif Chrome (beaucoup plus rapide que screenshot)
  const client = await page.createCDPSession();
  await client.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 45,
    maxWidth: WIDTH,
    maxHeight: HEIGHT,
    everyNthFrame: 2
  });

  client.on('Page.screencastFrame', async ({ data, sessionId }) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'frame', image: data }));
    }
    try {
      await client.send('Page.screencastFrameAck', { sessionId });
    } catch (e) {}
  });

  ws.on('message', async (message) => {
    const data = JSON.parse(message);
    try {
      if (data.type === 'navigate') {
        await page.goto(data.url, { waitUntil: 'domcontentloaded' });
      } else if (data.type === 'tap') {
        await page.touchscreen.tap(data.x * WIDTH, data.y * HEIGHT);
      } else if (data.type === 'scroll') {
        await page.mouse.wheel({ deltaY: data.deltaY * 2 });
      } else if (data.type === 'type') {
        await page.keyboard.type(data.text);
      } else if (data.type === 'key') {
        await page.keyboard.press(data.key);
      }
    } catch (err) {}
  });

  ws.on('close', async () => {
    await browser.close();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Serveur turbo actif sur le port ${PORT}`));
