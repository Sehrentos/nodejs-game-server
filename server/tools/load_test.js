import 'dotenv/config';
import WebSocket from 'ws';

// Usage: node load_test.js <token> <clients> <msgRatePerClient>
const args = process.argv.slice(2);
const token = args[0] || '';
const clients = Number(args[1] || 50);
const msgRate = Number(args[2] || 1); // messages per second per client

if (!token) {
  console.log('Usage: node load_test.js <token> <clients> <msgRatePerClient>');
  process.exit(1);
}

const URL = process.env.WS_URL || 'wss://127.0.0.1/world';

let connected = 0;
let errors = 0;
let sent = 0;

const sockets = [];

function mkClient(i) {
  // send only the Bearer token as the subprotocol so server can read it
  const ws = new WebSocket(URL, [`Bearer.${token}`]);
  ws.on('open', () => {
    // log selected subprotocol for debugging
    try {
      console.log(`[load_test] client open (i=${i}) subprotocol=${ws.protocol || '<none>'}`);
    } catch (e) {}
    connected++;
    // send periodic move messages
    const interval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        const msg = JSON.stringify({ type: 'move', x: Math.floor(Math.random()*1000), y: Math.floor(Math.random()*1000) });
        ws.send(msg);
        sent++;
      }
    }, 1000 / Math.max(1, msgRate));
	//@ts-ignore custom test interval
    ws._lt_interval = interval;
  });
  ws.on('message', () => { /* ignore */ });
  ws.on('unexpected-response', (req, res) => {
    console.error('[load_test] unexpected-response', res && res.statusCode, res && res.headers && Object.keys(res.headers).length ? res.headers : '')
  })
  ws.on('error', (e) => { errors++; console.error('[load_test] client error:', e && e.message ? e.message : e); });
  ws.on('close', (code, reason) => {
    errors++;
    console.error(`[load_test] client closed: code=${code} reason=${reason && reason.toString ? reason.toString() : reason}`);
    //@ts-ignore custom test interval
    if (ws._lt_interval) clearInterval(ws._lt_interval);
  });
  return ws;
}

(async function main(){
  console.log('Starting load test:', clients, 'clients ->', URL);
  for (let i=0;i<clients;i++) {
    sockets.push(mkClient(i));
    // stagger connects a bit
    await new Promise(r=>setTimeout(r, 10));
  }

  // report every 5s
  setInterval(()=>{
    console.log(new Date().toISOString(), 'connected:', connected, 'errors:', errors, 'sent:', sent);
  }, 5000);

})();
