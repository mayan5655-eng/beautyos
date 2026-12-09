#!/usr/bin/env node
// Recover a buyer's personal code from her Grow transaction id, or read the transaction id inside a code.
//   PB_CODE_SECRET=... node code_for.mjs 145111110          -> prints the code
//   PB_CODE_SECRET=... node code_for.mjs 4KQ2-...-....      -> prints the transaction id and whether the code is genuine
// The secret must be the same value as PB_CODE_SECRET in the Vercel project (copy it from there, never commit it).
// To revoke a code: add its transaction id (or the code, or a Gumroad license key) to PB_REVOKED in Vercel, comma separated, then redeploy.
import { codeFor, verifyCode, idInCode, normalize, kindOf, secretOk } from './api/_lib/core.mjs';
const arg = (process.argv[2] || '').trim(), secret = process.env.PB_CODE_SECRET || '';
if (!arg) { console.error('usage: PB_CODE_SECRET=... node code_for.mjs <transactionId | code>'); process.exit(2); }
if (!secretOk(secret)) { console.error('PB_CODE_SECRET is missing or shorter than 32 characters'); process.exit(2); }
if (/^\d{1,11}$/.test(arg)) console.log(codeFor(arg, secret));
else if (kindOf(normalize(arg)) === 'grow') { const id = verifyCode(arg, secret); console.log(id ? `genuine code, transaction ${id}` : `NOT a genuine code (would be transaction ${idInCode(arg)})`); process.exit(id ? 0 : 1); }
else { console.error('not a transaction id or a personal code'); process.exit(2); }
