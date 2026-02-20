import { IPCDBClient } from './IPCDBClient.js';

/**
 * Single instance of IPCDBClient for SQLite operations
 */
export const client = new IPCDBClient();
export default client;

// process.on('SIGINT', async () => {
// 	console.log('DB (client) process killed (SIGINT). Pending:', client.pendingRequests.size)
// 	//process.exit(0)
// });

// // close the database connection when the process is killed
// process.on('SIGTERM', async () => {
// 	console.log('DB (client) process killed (SIGTERM).')
// 	// process.exit(0)
// });

// usage:
// await client.connect();
// try {
// 	const user = await client.get('SELECT * FROM users WHERE id = ?', [123]);
// 	console.log('User found:', user);

// 	const countPlayers = await client.player.getCount();
// 	console.log('Player count:', countPlayers);
// } catch (err) {
// 	console.error('DB Operation failed:', err.message);
// }
