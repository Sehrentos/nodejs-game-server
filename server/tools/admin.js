import os from 'node:os';
// import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

// get command from cli args
const args = process.argv.slice(2);
const command = args[0];

if (!command) {
	console.log('Usage: node admin.js <command>');
	console.log('Available commands:');
	console.log('  SHUTDOWN - save the state of the world to database and exit');
	console.log('  SINGOUT   - sign out all players');
	process.exit(0);
}

// Determine the path based on the Platform
const PIPE_NAME = '/tmp/world_server_admin';
const IPC_PATH = process.platform === 'win32'
	? path.join('\\\\.\\pipe', PIPE_NAME)
	: path.join(os.tmpdir(), PIPE_NAME + '.sock');

// Clean up stale Unix sockets
// Windows handles named pipe cleanup automatically.
// Note: this is only needed on the server side
// if (process.platform !== 'win32' && fs.existsSync(IPC_PATH)) {
// 	fs.unlinkSync(IPC_PATH);
// }

// Open the socket
// send SHUTDOWN command to the server
// server will listen for the command and start shutting down
// this will save the state of the world to database
const client = net.createConnection({ path: IPC_PATH });

client.on('connect', () => {
	console.log(`Connected to server. Sending ${command} command...`);
	client.write(command); // e.g. "SHUTDOWN"
});

client.on('data', (data) => {
	console.log(`Server response: ${data}`);
});

client.on('end', () => {
	console.log('Server has acknowledged the command.');
	process.exit(0);
});

client.on('error', (err) => {
	console.error('Could not reach server. Is it running?', err.message);
	process.exit(1);
});
