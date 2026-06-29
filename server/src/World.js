import WebSocket, { WebSocketServer } from 'ws';
import { Worker } from 'worker_threads';
import { WorldMap } from '../../shared/models/WorldMap.js';
import { Entity } from '../../shared/models/Entity.js';
import { TYPE } from '../../shared/enum/Entity.js';
import { verifyToken } from './utils/jwt.js';
// import DB from './db/index.js';
import DB from './database/index.js';
import { EntityControl } from './control/EntityControl.js';
import { sendPlayer } from './events/sendPlayer.js';
import MapLobbyTown from './maps/MapLobbyTown.js';
import MapPlainFields1 from './maps/MapPlainFields1.js';
import MapPlainFields2 from './maps/MapPlainFields2.js';
import MapPlainFields3 from './maps/MapPlainFields3.js';
import { UPDATE_TICK, SOCKET_HEARTBEAT_INTERVAL, PLAYER_AUTO_SAVE_INTERVAL, COOLDOWN_SOCKET_SEND_MAP } from '../../shared/Constants.js';
import { computeMapDeltas } from './events/sendMap.js';
import MapFlowerTown from './maps/MapFlowerTown.js';
import MapCarTown from './maps/MapCarTown.js';
import MapUnderWater1 from './maps/MapUnderWater1.js';
import MapUnderWater2 from './maps/MapUnderWater2.js';
import MapDungeon1 from './maps/MapDungeon1.js';
import { sendChat } from './events/sendChat.js';
import { addEntityToMap, createPlayerEntity } from './actions/entity.js';
import { Account } from '../../shared/models/Account.js';

/**
 * @module World
 * @description World class contains the world data like websocket server, maps, players, etc.
 */
export class World {
	/**
	 * Initializes a new instance of the World class.
	 * Sets up the WebSocket server and binds it to the provided server instance.
	 * Initializes properties related to maps and player tracking.
	 * @param {import("http").Server} server - The HTTP/HTTPS server instance to bind the WebSocket server to.
	 */
	constructor(server) {
		/** @type {WebSocketServer} */
		this.socket = new WebSocketServer({
			server, // bind to server instance.
			// host: '127.0.0.1', // {String} The hostname where to bind the server.
			// port: 5999, // {Number} The port number on which to listen.
			clientTracking: false, // {Boolean} Specifies whether or not to track clients.
			// maxPayload: 104857600, // {Number} The maximum allowed message size in bytes. Defaults to 100 MiB (104857600 bytes).
			skipUTF8Validation: false, // {Boolean} Specifies whether or not to skip UTF-8 validation for text and close messages. Defaults to false. Set to true only if clients are trusted.
			perMessageDeflate: false, // {Boolean|Object} Enable/disable permessage-deflate.
		})

		// /** @type {import('./db/index.js').Database} - database instance */
		// this.db = DB;
		// this.dbPools = []; // mariadb

		/** @type {Array<WorldMap>} - Game maps */
		this.maps = [
			new MapLobbyTown({ world: this }),
			new MapFlowerTown({ world: this }),
			new MapCarTown({ world: this }),
			new MapUnderWater1({ world: this }),
			new MapUnderWater2({ world: this }),
			new MapPlainFields1({ world: this }),
			new MapPlainFields2({ world: this }),
			new MapPlainFields3({ world: this }),
			new MapDungeon1({ world: this }),
		]

		/** @type {number} - total number of players, from server start */
		this.playersCountTotal = 0

		/** @type {number} - timestamp of server start */
		this.serverStartTime = performance.now()

		/** @type {boolean} - `true` when server is being closed */
		this.isClosing = false

		/** @type {NodeJS.Timeout} - update interval */
		this.updateTick = setInterval(this.onTick.bind(this), UPDATE_TICK)

		/** @type {Set<import('./control/EntityControl.js').EntityControl>} - registered player controls */
		this.playerControls = new Set()

		/** @type {Map<number, {ts:number,deltas:Array}>} cached map deltas */
		this.mapDeltaCache = new Map()

		// central heartbeat and periodic save timers for players
		this._heartbeatTick = setInterval(() => {
			for (const ctrl of this.playerControls) {
				try { ctrl.onSocketHeartbeat() }
				catch (/** @type {*} */e) { console.log('[World] heartbeat error', e.message || e) }
			}
		}, SOCKET_HEARTBEAT_INTERVAL)

		this._periodicSaveTick = setInterval(() => {
			for (const ctrl of this.playerControls) {
				// do not await here to avoid blocking; DB writes handled in worker
				ctrl.syncPlayerToDb().catch(e => console.log('[World] periodic save error', e.message || e))
			}
		}, PLAYER_AUTO_SAVE_INTERVAL || 60000)

		// event bindings
		this.socket.on('connection', this.onConnection.bind(this))

		// TODO
		// AI worker and pending queue
		// this.pendingAI = []
		// try {
		// 	this.aiWorker = new Worker(new URL('./workers/ai-worker.js', import.meta.url))
		// 	this.aiWorker.on('message', (msg) => {
		// 		const { timestamp, actions, error } = msg || {}
		// 		if (error) console.log('[World] aiWorker error:', error)
		// 		if (!actions || actions.length === 0) return
		// 		// apply actions on main thread
		// 		for (const a of actions) {
		// 			try {
		// 				// find entity by gid in maps
		// 				for (const map of this.maps) {
		// 					const ent = map.entities.find(e => e.gid === a.gid)
		// 					if (!ent) continue
		// 					if (a.action === 'move' && typeof a.dir === 'number') {
		// 						ent.control.move(a.dir, timestamp)
		// 					} else if (a.action === 'attack' && a.targetGid) {
		// 						const target = map.entities.find(e => e.gid === a.targetGid)
		// 						if (target) {
		// 							ent.control.follow(target, timestamp)
		// 							ent.control.attack(target, timestamp)
		// 						}
		// 					}
		// 				}
		// 			} catch (/** @type {*} */e) {
		// 				console.log('[World] apply AI action error', e.message || e)
		// 			}
		// 		}
		// 	})
		// } catch (/** @type {*} */e) {
		// 	console.log('[World] failed to start aiWorker', e.message || e)
		// }

		// graceful shutdown
		// This was moved to server.js instead and is handled there with admin commands. See: setupAdminInterface(world)
		// process.on('SIGINT', this.onExit.bind(this))
	}

	/**
	 * Return cached deltas for a map. Recomputes if cache is stale.
	 * @param {import("../../shared/models/WorldMap.js").WorldMap} map
	 * @param {number} timestamp
	 */
	getMapDeltas(map, timestamp) {
		const key = map.id
		const cached = this.mapDeltaCache.get(key)
		if (!cached || (timestamp - (cached.ts || 0)) >= COOLDOWN_SOCKET_SEND_MAP) {
			// recompute
			try {
				const deltas = computeMapDeltas(map)
				this.mapDeltaCache.set(key, { ts: timestamp, deltas })
				return deltas
			} catch (/** @type {*} */e) {
				console.log('[World] computeMapDeltas error', e.message || e)
				return []
			}
		}
		return cached.deltas
	}

	/**
	 * Server shutdown handler. Save all player data, then close websocket connections.
	 * @returns {Promise<number>}
	 */
	async onExit() {
		this.isClosing = true
		try {
			console.log('[World] shutdown signal received. Close all connections and exit...')
			clearInterval(this.updateTick) // stop update tick
			clearInterval(this._heartbeatTick)
			clearInterval(this._periodicSaveTick)
			// disconnect all players

			/** @type {Array<Promise>} */
			const savePromises = [];
			for (const map of this.maps) {
				for (let entity of map.entities) {
					if (entity.type !== TYPE.PLAYER) continue;
					const saveTask = async (player, socket) => {
						try {
							await DB.player.sync(player) // returns={id:number}
							await DB.inventory.sync(player)
						} catch (/** @type {*} */e) {
							console.error(`Failed saving ${player.name}:`, e.message || e);
						} finally {
							// terminate client connection
							if (socket && socket.readyState === WebSocket.OPEN) {
								socket.close()
							}
						}
					}
					savePromises.push(saveTask(entity, entity.control.socket))
				}
			}
			await Promise.allSettled(savePromises);
			console.log(`[World (debug)] ${savePromises.length} players handled.`)

			// logout all accounts
			// FIXME: logoutAll error: Not connected, why?
			try {
				const res = await DB.account.logoutAll(false)
				console.log(`[World (debug)] ${res.changes} accounts logged out.`)
			} catch (/** @type {*} */e) {
				console.log(`[World (debug)] logoutAll error:`, e.message || e)
			}

			// await 2s just in case?
			// await new Promise(resolve => setTimeout(resolve, 2000))

			// close ws server and database
			this.socket.close()
			DB.close()

			// process.exit(0)
			return 0
		} catch (/** @type {*} */e) {
			// FIXME, database client connection is closed too soon
			// it will throw Error('Not connected')
			console.log('[World] SIGINT signal received. Close all connections and exit. Error:', e.message)
			// process.exit(1)
			return 1
		}
	}

	/**
	 * Called when a new WebSocket connection is established.
	 * Validates the token and creates a new EntityControl instance.
	 *
	 * @param {WebSocket} ws - The WebSocket connection
	 * @param {import("http").IncomingMessage} req - The HTTP request
	 */
	async onConnection(ws, req) {
		try {
			// TODO rate limitter for the WS connection
			// authentication
			// custom way of finding the access token in websocket headers
			const protocolHeader = req.headers['sec-websocket-protocol']; // could be comma-separated string
			// const urlFrom = req.socket?.remoteAddress ?? '127.0.0.1';
			// const urlTo = (req?.url ?? '').substring(1);
			// console.log('[World] Player connection established.', urlFrom, urlTo, protocolHeader)
			if (!protocolHeader) {
				ws.close(4401, 'Missing Sec-WebSocket-Protocol header');
				return;
			}
			// normalize to array of tokens
			const parts = String(protocolHeader).split(',').map(p => p.trim()).filter(Boolean);
			// also support space-separated segments
			if (parts.length === 1 && parts[0].includes(' ')) {
				parts.splice(0, 1, ...parts[0].split(' ').map(p => p.trim()).filter(Boolean));
			}
			// find bearer token; accept formats: 'Bearer.xyz' or 'Bearer xyz'
			let token;
			for (const p of parts) {
				if (p.startsWith('Bearer.')) {
					token = p.split('Bearer.')[1];
					break;
				}
				if (p.toLowerCase().startsWith('bearer ')) {
					token = p.substring(7).trim();
					break;
				}
			}
			if (!token) {
				ws.close(4401, 'Missing Bearer in Sec-WebSocket-Protocol header');
				return;
			}
			// test-mode bypass: allow connections with token 'DEBUG' when WS_ALLOW_TEST_MODE=true
			let payload;
			if (process.env.WS_ALLOW_TEST_MODE === 'true' && token === 'DEBUG') {
				payload = { id: 0, exp: Math.floor(Date.now() / 1000) + (60 * 60) }
			} else {
				try {
					payload = await verifyToken(token);
				} catch (err) {
					ws.close(4401, 'Invalid Bearer in Sec-WebSocket-Protocol header');
					return;
				}
			}
			// const datetime = new Date().toLocaleString();
			const tokenExpires = new Date(payload.exp * 1000).toLocaleString();
			const ip_address = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '');
			console.log(`[World] token verified, from ${ip_address}, account_id:${payload.id}, expires:${tokenExpires}`)

			let account = null
			// production: find account with token
			if (!(process.env.WS_ALLOW_TEST_MODE === 'true' && token === 'DEBUG')) {
				account = await DB.account.loginToken(token, ip_address);
				if (!account) {
					console.log('[World] Invalid token, account not found in database.');
					ws.close(4401, 'Invalid credentials');
					return;
				}
			} else {
				// test-mode: create lightweight fake account
				account = new Account({ id: 0 })
			}

			// when multiple logins on the same account
			// send notification and close connection
			const existingPlayer = this.getPlayerByAccount(account.id);
			if (existingPlayer && existingPlayer.control && existingPlayer.control.socket) {
				try {
					const sock = existingPlayer.control.socket;
					if (sock.readyState === WebSocket.OPEN) {
						sock.send(sendChat(
							'default',
							'Security',
							existingPlayer.name,
							'Some one just logged into this account, but you are already logged in.'
						));
						sock.close();
						// await here for a brief moment to save player data
						await new Promise(resolve => setTimeout(resolve, 3000)); // 3s should be enough
					}
				} catch (/** @type {*} */e) {
					console.log('[World] notify existing player error', e.message || e)
				}
			}

			// TODO check if account is banned and other states

			// Authorized, create new player or load existing player
			if (process.env.WS_ALLOW_TEST_MODE === 'true' && token === 'DEBUG') {
				// create lightweight test player without DB access
				const player = new Entity({
					type: TYPE.PLAYER,
					aid: Number(account.id || 0),
					gid: `test-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
					name: `test-${++this.playersCountTotal}`,
					spriteId: 0,
					speed: 20,
					hpRecovery: 0,
				})
				const map = await this.loadMap(player.lastMap || 1) // Lobby town
				player.control = new EntityControl(player, this, ws, map)
				console.log(`[World] Test player "${player.name}" connection established.`)
				ws.send(sendPlayer(player))
				// const map = await this.changeMap(player, player.lastMap || 1, player.lastX || -1, player.lastY || -1)
				await addEntityToMap(map, player, player.lastX || -1, player.lastY || -1)
				ws.send(sendChat('default', 'Server', player.name, `Welcome to the test server, ${player.name}! You are in "${map?.name || 'unknown'}".`))
			} else {
				await createPlayerEntity(this, ws, account)
			}
		} catch (/** @type {*} */e) {
			console.log('[World] Error', e.message, e.code || '')
			ws.close(4401, 'Invalid credentials')
		}
	}

	/**
	 * Called every tick, runs the onTick function of all clients in all maps
	 */
	onTick() {
		const timestamp = performance.now()
		for (const map of this.maps) {
			for (let entity of map.entities) {
				try {
					entity.control.onTick(timestamp)
				} catch (err) {
					console.log(`[World] ${entity.name} onTick error`, err, entity.aid, entity.name)
				}
			}
		}
		// TODO
		// process pending AI entities: send to worker for processing
		// if (this.aiWorker && this.pendingAI && this.pendingAI.length > 0) {
		// 	const batch = this.pendingAI.splice(0, this.pendingAI.length)
		// 	this.aiWorker.postMessage({ timestamp, entities: batch })
		// }
	}

	/**
	 * Sends a message to all players in all maps.
	 * @param {string|Buffer} data - The message to be sent.
	 * @param {boolean} [isBinary=false] - Whether the data is a Buffer or a string. If true, the data is sent as a binary message.
	 */
	broadcast(data, isBinary = false) {
		for (const map of this.maps) {
			for (let entity of map.entities) {
				// Entity with a socket is also Player
				if (entity.type === TYPE.PLAYER && entity.control.socket && entity.control.socket.readyState === WebSocket.OPEN) {
					entity.control.socket.send(data, { binary: isBinary });
				}
			}
		}
	}

	/**
	 * Sends a message to all players in the given map.
	 * @param {WorldMap} map
	 * @param {string|Buffer} data
	 * @param {boolean} isBinary
	 */
	broadcastMap(map, data, isBinary = false) {
		for (let entity of map.entities) {
			// Entity with a socket is also Player
			if (entity.type === TYPE.PLAYER && entity.control.socket && entity.control.socket.readyState === WebSocket.OPEN) {
				entity.control.socket.send(data, { binary: isBinary });
			}
		}
	}

	/**
	 * Returns the number of players currently connected to the world.
	 * @return {Number} The number of players.
	 */
	getPlayerCount() {
		let count = 0
		this.maps.forEach((map) => {
			map.entities.forEach((entity) => {
				if (entity.type === TYPE.PLAYER) {
					count++
				}
			})
		})
		return count
	}

	/**
	 * Returns player with the given account ID if it exists in any of the maps.
	 * @param {number|string} id - The account ID to check for.
	 * @returns {Entity|undefined} - Returns Entity if the player is found, otherwise `undefined`.
	 */
	getPlayerByAccount(id) {
		for (const map of this.maps) {
			for (const entity of map.entities) {
				if (entity.aid === id) return entity
			}
		}
	}

	/**
	 * Register a player control with the world's central scheduler.
	 * @param {import('./control/EntityControl.js').EntityControl} ctrl
	 */
	registerPlayerControl(ctrl) {
		this.playerControls.add(ctrl)
	}

	/**
	 * Unregister a player control from the world's central scheduler.
	 * @param {import('./control/EntityControl.js').EntityControl} ctrl
	 */
	unregisterPlayerControl(ctrl) {
		this.playerControls.delete(ctrl)
	}

	/**
	 * Prepare a map, load it if necessary, and return it.
	 *
	 * @param {number} mapId - The map ID (default: 1 "Lobby town")
	 * @returns {Promise<WorldMap>} - The map
	 */
	async loadMap(mapId = 1) {
		// check if map exists
		let map = this.maps.find(m => m.id === mapId)
		if (!map) {
			// @ts-ignore create new map from map data
			// map = new WorldMap(this, MAPS.find(m => m.name === mapName) || { name: mapName })
			// this.maps.push(map)
			console.log(`[World] load map '${mapId}' not found.`)
			throw new Error(`[World] loadMap map ${mapId} not found.`)
		}
		// load any map assets async
		if (!map.isLoaded) {
			await map.load()
		}
		// create entities async
		if (!map.isCreated) {
			await map.create()
		}
		return map
	}

	/**
	 * Changes the map of the given entity to the one with the specified id.
	 * If the map does not exist, it will be loaded.
	 * If the entity is a player, it will be moved to the specified coordinates.
	 * Otherwise, it will be spawned at the default coordinates (0, 0).
	 * @param {Entity} entity - The entity to change the map of.
	 * @param {number} mapId - The id of the map to change to.
	 * @param {number} [x=-1] - The x coordinate to move the entity to.
	 * @param {number} [y=-1] - The y coordinate to move the entity to.
	 * @returns {Promise<WorldMap>} - The map the entity was moved to.
	 */
	async changeMap(entity, mapId, x = -1, y = -1) {
		const map = await this.loadMap(mapId)
		if (map) {
			await addEntityToMap(map, entity, x, y)
		}
		return map
	}

}
