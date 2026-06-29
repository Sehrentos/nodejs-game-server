import net from 'node:net';
import crypto from 'node:crypto';
import { socketPath } from './database-config.js';
import { TableAccount } from './tables/Account.js';
import { TableInventory } from './tables/Inventory.js';
import { TablePlayer } from './tables/Player.js';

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
 *
 * @typedef {{ changes: number, lastInsertRowid: number }} TSQLWriteResult
 */

/**
 * @module IPCDBClient
 * @description This class represents a database connection and provides methods for executing SQL queries.
 * @example
 * import { IPCDBClient } from './IPCDBClient.js';
 * const client = new IPCDBClient();
 * await client.connect();
 * try {
 * 	const user = await client.get('SELECT * FROM users WHERE id = ?', [123]);
 * 	console.log('User found:', user);
 *
 * 	const countPlayers = await client.player.getCount();
 *  console.log('Player count:', countPlayers);
 * } catch (err) {
 * 	console.error('DB Operation failed:', err.message);
 * }
 */
export class IPCDBClient {
	constructor() {
		this.socket = null;
		this.pendingRequests = new Map();
		this.buffer = '';
		this.isConnected = false;
		// this.reconnectTimer = null;
		// #region Tables
		this.account = new TableAccount(this);
		this.inventory = new TableInventory(this);
		this.player = new TablePlayer(this);
		// #endregion
	}

	close() {
		// if (this.socket) this.socket.emit('close');
		if (this.socket) this.socket.destroy();
	}

	connect() {
		// allready connected
		if ((this.socket && !this.socket.closed) || this.isConnected) return Promise.resolve();
		// Clear any existing timer
		// if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

		return new Promise((resolve, reject) => {
			this.socket = net.createConnection(socketPath, () => {
				this.isConnected = true;
				console.log('🆗 (client) connection open');
				resolve(true);
			});
			this.socket.setKeepAlive(true, 30000);

			this.socket.on('data', (chunk) => {
				this.buffer += chunk.toString();
				const lines = this.buffer.split('\n');
				const lastLine = lines.pop(); // Handle partial lines
				if (lastLine) this.buffer = lastLine;
				for (const line of lines) {
					if (!line.trim()) continue;
					this._handleResponse(line);
				}
			});

			this.socket.on('error', reject);

			this.socket.on('close', () => {
				this.isConnected = false;
				console.log('⏹️  Connection closed. Pending requests:', this.pendingRequests.size);

				// Reject all current pending requests because the connection broke
				// this._cleanupPending('Connection closed');

				// wait for pending requests to complete
				if (this.pendingRequests.size > 0) {
					this._waitForDrain().then(() => {
						this._cleanupPending('Connection closed');
					});
				}

				// console.log('🔄 Connection lost. Retrying in 2 seconds...');
				// this.reconnectTimer = setTimeout(() => this.connect(), 2000);

				// if (this.socket) this.socket.destroy();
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
			this.socket?.once('drain', resolve);
		});
	}

	/**
	 * The core method to call your SQLite process
	 * @param {"r" | "w"} type
	 * @param {"get" | "all" | "run"} act
	 * @param {string} sql
	 * @param  {any[]} params
	 */
	async execute(type, act, sql, params) {
		// make sure we are connected
		if (this.socket == null || this.socket.closed || !this.isConnected) {
			try {
				await this.connect();
			} catch {
				// ignore
			}
			if (this.socket == null || this.socket.closed || !this.isConnected) {
				throw new Error('Not connected');
			}
		}

		const id = crypto.randomUUID();
		//const id = Math.random().toString(36).substring(2, 9);

		/** @type {import('./IPCDBServer.js').TQueryMessage} */
		const props = { id, type, act, sql, params }
		const payload = JSON.stringify(props) + '\n';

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
	get(sql, params = []) { return this.execute('r', 'get', sql, params); }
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
	all(sql, params = []) { return this.execute('r', 'all', sql, params); }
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
	query(action, sql, params = []) { return this.execute('w', action, sql, params); }
}

export default IPCDBClient;

// process.on('SIGINT', () => {
// 	process.exit();
// });

// close the database connection when the process is killed
// process.on('SIGTERM', async () => {
// 	console.log('DB (client) process killed (SIGTERM).')
// 	// process.exit(0)
// });
