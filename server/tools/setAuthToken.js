import 'dotenv/config';
import db from '../src/db/index.js';
import { generateToken } from '../src/utils/jwt.js';
import { Account } from '../../shared/models/Account.js';

const args = process.argv.slice(2);
const username = args[0];
const expires = args[1] || '1h';

if (!username) {
  console.log('Usage: node setAuthToken.js <username> [expires]');
  process.exit(1);
}

try {
  await db.connect();
  // find account by username
  const row = await db.get('SELECT * FROM account WHERE username = ?', [username]);
  if (!row) {
    console.error('Account not found:', username);
    process.exit(1);
  }
  const account = new Account(row);
  //@ts-ignore expiresIn is string type
  const token = generateToken({ id: account.id }, { expiresIn: expires });
  await db.account.setToken(account.id, token);
  console.log('Set auth_token for', username, 'token:', token);
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}
