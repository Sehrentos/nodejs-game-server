/*
 * Single process for SQLite3 database,
 * that isulates sync database operations
 *
 * usage: node --env-file=./.env src/IPCDBServer.js
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { Worker } from 'node:worker_threads';
import DatabaseSync from 'better-sqlite3';
import { socketPath } from './database-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// const isForked = process.env.args.includes('--fork');

/**
 * @typedef {Object} TQueryMessage
 * @prop {string} id
 * @prop {"r"|"w"} type
 * @prop {"get"|"all"|"run"} act
 * @prop {string} sql
 * @prop {Array<string|number|boolean|Array<string|number|boolean>>} params
 *
 * @typedef {Object} TResponse
 * @prop {string} id
 * @prop {any} [result]
 * @prop {any} [error]
 */

// Clean up stale Unix sockets
// Windows handles named pipe cleanup automatically.
if (process.platform !== 'win32' && fs.existsSync(socketPath)) {
	fs.unlinkSync(socketPath);
}

/**
 * @type {Map<string, { resolve: (value: any) => void, reject: (value: any) => void }>}
 */
const pendingRequests = new Map();

// socket connected, now connect to the database
// Setup the "Fast Lane" Reader (Main Thread)
/** @type {import('better-sqlite3').Database} */
const reader = new DatabaseSync(process.env.SQLITE_FILE || 'app_data.db', {
	readonly: true,
	// verbose: console.log, // enable verbose logging for debugging
});
reader.pragma('journal_mode = WAL');
reader.pragma('synchronous = NORMAL');

// Setup the "Write Worker" (Background Thread)
const writer = new Worker(path.resolve(__dirname, 'IPCDBWorker.js'));
//@ts-ignore Worker has .on method
writer.on('message', ({ id, status, data, error }) => {
	// console.log('Worker message:', id, status, data, error);
	const promise = pendingRequests.get(id);
	if (!promise) return;

	pendingRequests.delete(id);
	status === 'success' ? promise.resolve(data) : promise.reject(new Error(error));
});

// create IPC server and start listening
const server = net.createServer((socket) => {
	let buffer = '';

	// listen for messages from the client
	// then provide sql queries to the database
	socket.on('data', async (chunk) => {
		buffer += chunk.toString();
		const lines = buffer.split('\n');

		// Keep the last partial line in the buffer
		const lastLine = lines.pop();
		if (lastLine) buffer = lastLine;

		for (const line of lines) {
			if (!line.trim()) continue;
			processRequest(socket, line);
		}
	});

}).listen(socketPath, () => {
	console.log(`DB IPC server listening on ${socketPath}`);
});

//@ts-ignore server has .on method
server.on('connection', () => {
	console.log('🆗 (server) connection open');
})

// close the database connection when the server is closed
// server.on('close', () => {
// 	console.log('DB IPC server closed.')
// });

/**
 * @param {net.Socket} socket
 * @param {string} line
 */
async function processRequest(socket, line) {
	/** @type {TResponse} Success Response */
	let response
	let result
	try {
		/** @type {TQueryMessage} */
		const query = JSON.parse(line);
		// Execute SQLite command
		try {
			if (query.type === 'r') {
				// Read actions
				result = reader.prepare(query.sql)[query.act](...query.params);
			} else {
				// Write actions in the background worker
				result = await new Promise((resolve, reject) => {
					const uuid = crypto.randomUUID();
					pendingRequests.set(uuid, { resolve, reject });
					writer.postMessage({
						id: uuid,
						action: query.act,
						query: query.sql,
						params: query.params || []
					});
				});
			}
			// Send response
			response = { id: query.id, result };
			socket.write(JSON.stringify(response) + '\n');
		} catch (/** @type {any} */err) {
			response = { id: query.id, error: err.message || err }
			socket.write(JSON.stringify(response) + '\n');
		}
	} catch (/** @type {any} */err) {
		response = { id: 'JSON.parse', error: err.message || err }
		socket.write(JSON.stringify(response) + '\n');
	}
}

// when process is forked
// close the database connection on the main thread
// if (!isForked) {
// 	// close the database connection when the process is exited
// 	process.on('exit', async () => {
// 		console.log('DB Process exited.')
// 		reader.close();
// 		writer.terminate();
// 	});

// close the database connection when the process is killed
process.on('SIGINT', async () => {
	console.log('DB (server) process killed (SIGINT). Pending:', pendingRequests.size)
	process.exit()
});

// 	// close the database connection when the process is killed
// 	process.on('SIGTERM', async () => {
// 		console.log('DB Process killed (SIGTERM).')
// 		process.exit(0)
// 	});
// }
