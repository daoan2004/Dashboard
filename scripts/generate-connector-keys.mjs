import {randomBytes} from 'node:crypto';
// Generates NEW local keys only; never reads existing credentials.
console.log('CONNECTOR_ADMIN_KEY='+randomBytes(32).toString('base64url'));
console.log('TOKEN_ENCRYPTION_KEY='+randomBytes(32).toString('base64'));
