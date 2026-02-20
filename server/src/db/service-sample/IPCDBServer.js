/*
 * Single process for SQLite3 database (src/db/index.js)
 * that isulates sync database operations
 * usage: node src/database.js
 * usage: node --env-file=./.env src/IPCDBServer.js
 */
import fs from 'node:fs';
import net from 'node:net';
import { socketPath } from './database-config.js';
import db from './db/index.js';

/**
 * @typedef {Object} TQueryMessage
 * @prop {string} id
 * @prop {"get"|"all"|"query"} command
 * @prop {Array<string|number|boolean|Array<string|number|boolean>>} args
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

// V1 create TCP server and start listening
// const server = net.createServer(async (socket) => {
// 	// listen for messages from the client
// 	// then provide sql queries to the database
// 	socket.on('data', async (data) => {
// 		try {
// 			// parse the message, but split it on newlines
// 			// some times we get multiple messages in one chunk
// 			const messages = data.toString().split('\n').filter((v) => v);
// 			for (const message of messages) {
// 				console.log('Received data:', message);
// 				let query;
// 				try {
// 					/** @type {TQueryMessage} */
// 					query = JSON.parse(message);
// 				} catch (error) {
// 					console.error('Error parsing JSON:', error.message || error);
// 					socket.write(JSON.stringify([query.id || '1', { error: error.message }]) + '\n');
// 					continue;
// 				}
// 				// supported "commands" are: get, all, query (from Database class)
// 				// pass the arguments to the db class
// 				// example: db.get('SELECT * FROM users WHERE id = ?', [1])
// 				try {
// 					//@ts-ignore db.get, db.all, db.query accept spread
// 					const result = await db[query.command](...query.args);
// 					// send the result back to the client
// 					socket.write(JSON.stringify([query.id, result]) + '\n');
// 				} catch (error) {
// 					console.error('Error processing query:', error.message || error);
// 					socket.write(JSON.stringify([query.id, { error: error.message }]) + '\n');
// 					continue;
// 				}
// 			}
// 		} catch (error) {
// 			console.error('Error processing message:', error.message || error);
// 			socket.write(JSON.stringify(['0', { error: error.message }]) + '\n');
// 		}
// 	});
// 	socket.on('close', () => {
// 		console.log('Socket (client) closed.');
// 	})
// 	socket.on('error', (error) => {
// 		console.error(`Socket (client) error:`, error);
// 	})
// })
const server = net.createServer((socket) => {
	let buffer = '';

	socket.on('data', async (chunk) => {
		buffer += chunk.toString();
		const lines = buffer.split('\n');

		// Keep the last partial line in the buffer
		buffer = lines.pop();

		for (const line of lines) {
			if (!line.trim()) continue;

			try {
				const query = JSON.parse(line);
				// Execute SQLite command
				try {
					const result = await db[query.command](...query.args);
					/** @type {TResponse} Success Response */
					const response = { id: query.id, result };
					socket.write(JSON.stringify(response) + '\n');
				} catch (err) {
					/** @type {TResponse} Error Response */
					const response = { id: query.id, error: err.message }
					socket.write(JSON.stringify(response) + '\n');
				}
			} catch (err) {
				/** @type {TResponse} Error Response */
				const response = { id: 'JSON.parse', error: err.message }
				socket.write(JSON.stringify(response) + '\n');
			}
		}
	});
});

// close the database connection when the server is closed
server.on('close', async () => {
	console.log('TCP server closed. Closing database connection.')
	await db.close()
	console.log('Database connection closed.')
});

// start listening as IPC/TCP server
server.listen(socketPath, () => {
	console.log(`IPC server listening on ${socketPath}`);
});

// close the database connection when the process is exited
process.on('exit', async () => {
	console.log('Process exited. Closing database connection.')
	await db.close()
	console.log('Database connection closed.')
});

// close the database connection when the process is killed
process.on('SIGINT', async () => {
	console.log('Process killed (SIGINT). Closing database connection.')
	process.exit(0)
});

// close the database connection when the process is killed
process.on('SIGTERM', async () => {
	console.log('Process killed (SIGTERM). Closing database connection.')
	process.exit(0)
});
