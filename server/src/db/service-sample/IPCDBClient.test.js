// usage: node src/IPCDBClient.test.js
import DBClient from "./IPCDBClient.js";
const client = new DBClient();

await client.connect();

try {
	// These look like local calls, but they are flying over IPC!
	const user = await client.get('SELECT username FROM account WHERE id = ?', [1]);
	console.log('User found:', user ?? 'not found');

	const allPlayers = await client.all('SELECT id, name FROM player LIMIT 3');
	console.log('Players:', allPlayers);

	const updatedRows = await client.query('run', 'UPDATE player SET name = ? WHERE id = ?', ['new name', 1]);
	console.log('Updated rows:', updatedRows);

} catch (err) {
	console.error('DB Operation failed:', err.message);
} finally {
	client.close();
	// process.exit(0);
}
