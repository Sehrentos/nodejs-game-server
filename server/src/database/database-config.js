import os from 'node:os';
import path from 'node:path';

// this is used for IPC connection
// Determine the path based on the Platform
const PIPE_NAME = '/tmp/sqlite-database';
export const socketPath = process.platform === 'win32'
	? path.join('\\\\.\\pipe', PIPE_NAME)
	: path.join(os.tmpdir(), PIPE_NAME + '.sock');
