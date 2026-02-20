import net from 'node:net';
import crypto from 'node:crypto';
import { socketPath } from './database-config.js';

/**
 * Database value conversion
 * | SQLite Type | JS Type |
 * |-------------|---------|
 * | NULL        | null |
 * | REAL        | number |
 * | INTEGER     | number or bigint |
 * | TEXT        | string |
 * | BLOB        | Buffer |
 * @typedef {null|number|bigint|string|Buffer} TInputParams
 */

export class IPCDBClient {
	constructor() {
		this.socket = null;
		this.pendingRequests = new Map();
		this.buffer = '';
		this.isConnected = false;
		// this.reconnectTimer = null;
	}

	close() {
		if (this.socket) this.socket.destroy();
	}

	connect() {
		// Clear any existing timer
		// if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

		return new Promise((resolve, reject) => {
			this.socket = net.createConnection(socketPath, () => {
				this.isConnected = true;
				console.log('🆗 Connection open');
				resolve();
			});

			this.socket.on('data', (chunk) => {
				this.buffer += chunk.toString();
				const lines = this.buffer.split('\n');
				this.buffer = lines.pop(); // Handle partial lines

				for (const line of lines) {
					if (!line.trim()) continue;
					this._handleResponse(line);
				}
			});

			this.socket.on('error', reject);

			this.socket.on('close', () => {
				this.isConnected = false;
				console.log('⏹️  Connection closed');

				// Reject all current pending requests because the connection broke
				this._cleanupPending('Connection closed');

				// console.log('🔄 Connection lost. Retrying in 2 seconds...');
				// this.reconnectTimer = setTimeout(() => this.connect(), 2000);
			})
		});
	}

	_cleanupPending(reason) {
		for (const [id, { reject }] of this.pendingRequests) {
			reject(new Error(reason));
			this.pendingRequests.delete(id);
		}
	}

	_handleResponse(line) {
		try {
			/** @type {import('./IPCDBServer.js').TResponse} */
			const parsed = JSON.parse(line);

			if (this.pendingRequests.has(parsed.id)) {
				const { resolve, reject } = this.pendingRequests.get(parsed.id);

				if (parsed.error) {
					reject(new Error(parsed.error));
				} else {
					resolve(parsed.result);
				}

				this.pendingRequests.delete(parsed.id);
			}
		} catch (err) {
			console.error('Failed to parse response:', err);
			// this._cleanupPending('Failed to parse response. Reason: ' + err.message || err);
		}
	}

	async _waitForDrain() {
		return new Promise((resolve) => {
			this.socket.once('drain', resolve);
		});
	}

	/**
	 * The core method to call your SQLite process
	 * @param {string} command
	 * @param  {...any} args
	 */
	async execute(command, ...args) {
		if (!this.isConnected) throw new Error('Not connected');

		const id = crypto.randomUUID();
		//const id = Math.random().toString(36).substring(2, 9);
		const payload = JSON.stringify({ id, command, args }) + '\n';

		const canContinue = this.socket.write(payload);

		if (!canContinue) {
			// Buffer is full! Wait for the 'drain' event before allowing the next query
			await this._waitForDrain();
		}

		return new Promise((resolve, reject) => {
			this.pendingRequests.set(id, { resolve, reject });
		});
	}
	// execute(command, ...args) {
	// 	return new Promise((resolve, reject) => {
	// 		const id = uuid();
	// 		this.pendingRequests.set(id, { resolve, reject });
	// 		const payload = JSON.stringify({ id, command, args }) + '\n';

	// 		if (!this.socket.write(payload)) {
	// 			// Optional: Handle backpressure if needed
	// 		}
	// 	});
	// }

	/**
	 * This method executes a prepared statement and returns the first result as an object.
	 *
	 * If the prepared statement does not return any results, this method returns undefined.
	 *
	 * READ: Execute immediately on the main thread.
	 *
	 * @param {string} sql
	 * @param  {TInputParams[]} [params]
	 * @returns {Promise<any>}
	 */
	get(sql, params = []) { return this.execute('get', sql, params); }
	/**
	 * This method executes a prepared statement and returns all results as an array of objects.
	 *
	 * If the prepared statement does not return any results, this method returns an empty array.
	 *
	 * READ: Execute immediately on the main thread.
	 *
	 * @param {string} sql
	 * @param {TInputParams[]} [params]
	 * @returns {Promise<any>}
	 */
	all(sql, params = []) { return this.execute('all', sql, params); }
	/**
	 * This method executes a prepared statement and returns information about the changes made.
	 *
	 * WRITE: Send to the worker queue and wait for the result.
	 *
	 * @param {"run"|"get"|"all"} action - The type of database action to perform ("run", "get", or "all").
	 * @param {string} sql - The SQL statement to be executed.
	 * @param {TInputParams[] | TInputParams[][]} [params] - Parameters for the SQL statement. Can be a single value or an array of values for batch operations.
	 * @returns {Promise<any>}
	 *
	 * @example
	 * // single update example
	 * const result = await db.query(
	 *   'get',
	 *   'UPDATE users SET name = ? WHERE id = ? RETURNING id, name',
	 *   ['Alice', 1]
	 * );
	 *
	 * @example
	 * // batch insert example
	 * const results = await db.query(
	 *   'run',
	 *   'INSERT INTO users (name, age) VALUES (?, ?)',
	 *   [['Alice', 30], ['Bob', 25], ['Charlie', 35]]
	 * );
	 */
	query(action, sql, params = []) { return this.execute('query', action, sql, params); }
}

export default IPCDBClient;

/*
 * usage:
const client = new DBClient(socketPath);

await client.connect();

try {
	// These look like local calls, but they are flying over IPC!
	const user = await client.get('SELECT * FROM users WHERE id = ?', [123]);
	console.log('User found:', user);

	const allPosts = await client.all('SELECT * FROM posts');
	console.log('Total posts:', allPosts.length);
} catch (err) {
	console.error('DB Operation failed:', err.message);
}
 */
