// Writes the unit's provenance hashes to the VECTRA registry account on Stellar Testnet.
// Safe to re-run (e.g. after a Testnet reset).
import { Keypair, TransactionBuilder, Operation, Networks, BASE_FEE, Horizon } from '@stellar/stellar-sdk';
import { createHash } from 'node:crypto';
import { PARTS, UNIT } from '../src/catalog.js';

const secret = process.env.VECTRA_REGISTRY_SECRET;
if (!secret) { console.error('Set VECTRA_REGISTRY_SECRET (see .env.local)'); process.exit(1); }
const kp = Keypair.fromSecret(secret), pub = kp.publicKey();
const server = new Horizon.Server('https://horizon-testnet.stellar.org');
const hash = id => createHash('sha256').update(`${UNIT.serial}:${id}`).digest('hex').slice(0, 32);

let acct;
try { acct = await server.loadAccount(pub); }
catch { console.log('Account missing (Testnet reset?). Funding with Friendbot...'); await fetch(`https://friendbot.stellar.org?addr=${pub}`); acct = await server.loadAccount(pub); }

const b = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
for (const id of ['unit', ...Object.keys(PARTS)]) b.addOperation(Operation.manageData({ name: `${UNIT.serial}/${id}`, value: hash(id) }));
b.addOperation(Operation.manageData({ name: `${UNIT.serial}/batch`, value: UNIT.batch }));
const tx = b.setTimeout(60).build(); tx.sign(kp);
const res = await server.submitTransaction(tx);
console.log('Seeded', pub);
console.log('https://stellar.expert/explorer/testnet/tx/' + res.hash);