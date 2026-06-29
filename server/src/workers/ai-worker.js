import { parentPort } from 'worker_threads';

// TODO work in progress
// Simple AI worker prototype: receives an array of entities and returns actions
// Expected message: { timestamp: number, entities: [{ gid, type, lastX, lastY, range, saveX, saveY, dir, hp, mapId }] }

parentPort?.on('message', (msg) => {
  try {
    const { timestamp, entities } = msg;
    if (!entities || entities.length === 0) {
      parentPort?.postMessage({ timestamp, actions: [] });
      return;
    }

    // Build lookup of players by map
    const playersByMap = new Map();
    for (const e of entities) {
      if (e.type === 1 || e.type === 'PLAYER') { // TYPE.PLAYER numeric may vary; accept 'PLAYER'
        const arr = playersByMap.get(e.mapId) || [];
        arr.push(e);
        playersByMap.set(e.mapId, arr);
      }
    }

    const actions = [];

    for (const e of entities) {
      // only process monsters
      if (!(e.type === 2 || e.type === 'MONSTER')) continue; // TYPE.MONSTER
      const players = playersByMap.get(e.mapId) || [];
      // find nearest player within range
      let target = null;
      for (const p of players) {
        const dx = Math.abs(p.lastX - e.lastX);
        const dy = Math.abs(p.lastY - e.lastY);
        if (dx <= e.range && dy <= e.range) {
          target = p;
          break;
        }
      }
      if (target) {
        actions.push({ gid: e.gid, action: 'attack', targetGid: target.gid });
      } else {
        // idle movement: choose next direction
        const dir = (typeof e.dir === 'number') ? ((e.dir + 1) % 4) : 0;
        actions.push({ gid: e.gid, action: 'move', dir });
      }
    }

    parentPort?.postMessage({ timestamp, actions });
  } catch (err) {
    parentPort?.postMessage({ timestamp: msg?.timestamp || Date.now(), actions: [], error: String(err) });
  }
});
