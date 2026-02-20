// test database process
// send TCP messages to the server port 8124 that is the database process
// usage: node .\src\database.test.js
import net from 'node:net';
import crypto from 'node:crypto';
import { socketPath } from './database-config.js';

/**
 * @type {string|number} - Unix socket path (IPC) or port (TCP)
 */
const CONNECTION_PATH = Number(process.env.DB_PORT) || socketPath; // 8124 for TCP (slow, but can access over the internet)

/**
 * @typedef {import("./IPCDBServer.js").TQueryMessage} TQueryMessage
 */

/**
 * helper function to make JSON messages
 * @param {TQueryMessage} data
 */
const json = (data) => JSON.stringify(data) + '\n';

/**
 * helper function to send JSON messages
 * @param {net.Socket} socket
 * @param {TQueryMessage} data
 */
const send = (socket, data) => new Promise((resolve, reject) => socket.write(json(data), (err) => err ? reject(err) : resolve()));

/**
 * All queries to send
 * @type {TQueryMessage[]}
 */
const queries = [
	{
		id: crypto.randomUUID(),
		type: 'r',
		act: 'all',
		sql: 'SELECT username FROM account',
		params: []
	},
	{
		id: crypto.randomUUID(),
		type: 'r',
		act: 'get',
		sql: 'SELECT name FROM player WHERE id = ?',
		params: [1]
	},
	{
		id: crypto.randomUUID(),
		type: 'w',
		act: 'run',
		sql: 'UPDATE player SET name = ? WHERE id = ?',
		params: ['Tester', 1]
	}
]

const results = [];

// connect to the server IPC/TCP
const socket = net.createConnection(
	typeof CONNECTION_PATH === 'string' ? { path: CONNECTION_PATH } : { port: CONNECTION_PATH },
	() => {
		// send the queries
		for (const query of queries) {
			socket.write(json(query));
		}
	}
);

// set timeout
const timeout = setTimeout(() => {
	socket.end();
	socket.destroy();
}, 3000);

// clear the timeout and close the socket
const exit = () => {
	clearTimeout(timeout);
	socket.end();
	socket.destroy();
}

// listen for messages from the server
socket.on('data', (data) => {
	// parse the message, but split it on newlines
	// some times we get multiple messages in one chunk
	const messages = data.toString().split('\n').filter((v) => v);
	for (const message of messages) {
		console.log(`Received ${message.length} bytes.`);
		results.push(JSON.parse(message));
	}
	// check have we received all query responses by id
	// or have we timed out or error in the process
	if (results.length === queries.length) {
		console.log('Received all results:');
		console.table(results);
		// clear the timeout and close the socket
		exit();
	}
});

socket.on('close', () => {
	console.log('Connection closed');
});

socket.on('error', (error) => {
	console.error(error);
});
