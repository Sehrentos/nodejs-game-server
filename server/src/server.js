import os from 'node:os';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import https from 'https';
import { readFileSync } from 'fs';
import { World } from './World.js';
import api from './api/index.js';
import db from './database/index.js';
import { TYPE } from '../../shared/enum/Entity.js';

export function server() {
	const HOST = process.env.HOST || '127.0.0.1';
	const PORT = Number(process.env.PORT) || 3000;
	const SSL_KEY = process.env.SSL_KEY;
	const SSL_CERT = process.env.SSL_CERT;

	// create a new express app
	const app = express();

	// create HTTP or HTTPS server
	let srv;
	if (SSL_KEY && SSL_CERT) { // SSL/HTTPS certificates
		srv = https.createServer({
			key: readFileSync(SSL_KEY),
			cert: readFileSync(SSL_CERT),
		}, app).listen(PORT, () => {
			console.log(`[Server] Web process ${process.pid} is listening https://${HOST}:${PORT}/`)
		})
	}
	else {
		srv = app.listen(PORT, () => {
			console.log(`[Server] Web process ${process.pid} is listening http://${HOST}:${PORT}/`)
		})
	}

	// create game websocket server (ws://127.0.0.1:3000/<path>)
	const world = new World(srv);
	setupAdminInterface(world);
	console.log('[Server] World created, awaiting connections... pre-loaded maps:', world.maps.length);

	// parse incoming requests with JSON payloads
	app.use(express.json());

	// serve public directory
	app.use(express.static('../client/dist'));

	// serve all assets
	// and cache them for 1 week and make immutable, to prevents unnecessary revalidation during reloads
	app.use('/assets', express.static('../assets', { immutable: true, maxAge: 60 * 60 * 24 * 7 }));

	// @ts-ignore serve empty favicon.ico
	app.get('/favicon.ico', (req, res) => {
		res.writeHead(200, {
			'Content-Type': 'image/x-icon',
			// 12 hour cache
			// 'Cache-control': `public, max-age=${60 * 60 * 12}`,
			// 1 week cache
			'Cache-control': `public, max-age=${60 * 60 * 24 * 7}, immutable`,
		});
		return res.end();
	});

	// configure routes
	app.use('/api', api);
}

/**
 * This creates a Unix Domain Socket (IPC - Inter Process Communication) that listens for a `"SHUTDOWN"` command.
 * It is used to close the server gracefully from the admin interface or command line.
 *
 * Note: if you need to expose this socket to the outside world (remote control),
 * then you need to change IPC to TCP and secure it.
 *
 * Note: this has some issue with cluster, it needs to new up a new socket for each worker.
 * To fix this, you need to use a different IPC path for each worker. Or create connection from main process only.
 *
 * @param {World} world
 */
function setupAdminInterface(world) {
	// Determine the path based on the Platform
	const PIPE_NAME = '/tmp/world_server_admin';
	const IPC_PATH = process.platform === 'win32'
		? path.join('\\\\.\\pipe', PIPE_NAME)
		: path.join(os.tmpdir(), PIPE_NAME + '.sock');

	// Clean up stale/old Unix sockets
	// Windows handles named pipe cleanup automatically.
	// Note: this is only needed on the server side
	if (process.platform !== 'win32' && fs.existsSync(IPC_PATH)) {
		fs.unlinkSync(IPC_PATH);
	}

	const ipcServer = net.createServer((socket) => {
		socket.on('data', async (data) => {
			const cmd = data.toString().trim();

			if (cmd === 'SHUTDOWN') {
				console.log('[Admin] shutdown command received.');
				socket.write('ACK_SHUTDOWN_STARTING');

				await world.onExit();

				socket.write('ACK_SHUTDOWN_COMPLETE', () => {
					socket.end('DONE');
					process.exit(0);
				});
			}
			else if (cmd === 'SIGNOUT') {
				console.log('[Admin] signout command received.');
				socket.write('ACK_SIGNOUT');
				// close all websocket connections
				try {
					for (const map of world.maps) {
						for (let entity of map.entities) {
							if (entity.type !== TYPE.PLAYER) continue;
							const ws = entity.control.socket
							if (ws && ws.readyState === WebSocket.OPEN) {
								ws.close()
							}
						}
					}
				} catch (/** @type {*} */e) {
					console.log(`[Admin] signout (close connections) error:`, e.message || e)
				}
				// logout all from database
				try {
					const res = await db.account.logoutAll(false)
					console.log(`[Admin] ${res.changes} accounts logged out.`)
				} catch (/** @type {*} */e) {
					console.log(`[Admin] logoutAll error:`, e.message || e)
				}
				socket.write('ACK_SIGNOUT_COMPLETE', () => {
					socket.end('DONE');
				});
			}
		});
	});

	ipcServer.listen(IPC_PATH, () => {
		console.log(`[Admin] Control socket listening at ${IPC_PATH}`);
	});

	// Ensure the socket file is removed on actual exit
	process.on('exit', () => {
		if (process.platform !== 'win32' && fs.existsSync(IPC_PATH)) {
			fs.unlinkSync(IPC_PATH);
		}
	});
}
