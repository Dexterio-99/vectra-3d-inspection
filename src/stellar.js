// Stellar Testnet layer. Testnet only: no real money moves.
import { PARTS, UNIT } from './catalog.js';

export const REGISTRY = 'GCXYWVI3YSXDK3IWVKLONSPMFXYAJPGS5FXM76DGZO2TRVAE2E77EZI6';
export const PRICE = { fee: '0.5', deposit: '450' };
const HORIZON = 'https://horizon-testnet.stellar.org', RPC = 'https://soroban-testnet.stellar.org', FRIENDBOT = 'https://friendbot.stellar.org';
export const explorer = {
  tx: h => `https://stellar.expert/explorer/testnet/tx/${h}`,
  acct: a => `https://stellar.expert/explorer/testnet/account/${a}`,
};

// SDKs load lazily so the 3D app starts fast.
let sdkP, frP;
const sdk = () => (sdkP ??= import('@stellar/stellar-sdk'));
const fr = () => (frP ??= import('@stellar/freighter-api'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errMsg = e => e?.message || e?.error?.message || String(e);

export const wallet = { addr: null, kind: null, kp: null };

export async function connectFreighter() {
  const F = await fr();
  const c = await F.isConnected();
  if (c.error || !c.isConnected) throw new Error('Freighter not detected in this browser');
  const a = await F.requestAccess();
  if (a.error) throw new Error(errMsg(a.error));
  const n = await F.getNetwork();
  if (n.error || !String(n.network).toUpperCase().includes('TEST')) throw new Error('Switch Freighter to Testnet, then try again');
  Object.assign(wallet, { addr: a.address, kind: 'freighter', kp: null });
}

export async function connectDemo() {
  const { Keypair } = await sdk(), kp = Keypair.random();
  const r = await fetch(`${FRIENDBOT}?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error('Friendbot could not fund the demo account');
  Object.assign(wallet, { addr: kp.publicKey(), kind: 'demo', kp });
}

export async function balance() {
  const r = await fetch(`${HORIZON}/accounts/${wallet.addr}`);
  if (!r.ok) return '0';
  const j = await r.json(), n = j.balances.find(b => b.asset_type === 'native');
  return Number(n?.balance || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// Customer-signed XLM payment to the VECTRA registry, tagged with the unit serial in the memo.
async function pay(amount, memo, onStep) {
  if (!wallet.addr) throw new Error('Connect a wallet first');
  const S = await sdk(), server = new S.rpc.Server(RPC);
  onStep('Building transaction', 'step');
  const account = await server.getAccount(wallet.addr);
  let tx = new S.TransactionBuilder(account, { fee: S.BASE_FEE, networkPassphrase: S.Networks.TESTNET })
    .addOperation(S.Operation.payment({ destination: REGISTRY, asset: S.Asset.native(), amount }))
    .addMemo(S.Memo.text(memo)).setTimeout(60).build();

  if (wallet.kind === 'demo') { onStep('Signing with demo account', 'step'); tx.sign(wallet.kp); }
  else {
    onStep('Approve the payment in Freighter', 'step');
    const F = await fr(), r = await F.signTransaction(tx.toXDR(), { networkPassphrase: S.Networks.TESTNET, address: wallet.addr });
    if (r.error) throw new Error(errMsg(r.error));
    tx = S.TransactionBuilder.fromXDR(r.signedTxXdr, S.Networks.TESTNET);
  }

  onStep('Submitting to Stellar Testnet', 'step');
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') throw new Error('Network rejected the transaction. Try again.');
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const g = await server.getTransaction(sent.hash);
    if (g.status === 'SUCCESS') { onStep('Confirmed on ledger', 'done'); return { tx: sent.hash, ledger: g.ledger }; }
    if (g.status === 'FAILED') throw new Error('Transaction failed on the ledger');
  }
  throw new Error('Timed out waiting for confirmation');
}
export const payFee = onStep => pay(PRICE.fee, `INSPECT ${UNIT.serial}`, onStep);
export const reserveUnit = onStep => pay(PRICE.deposit, `RESERVE ${UNIT.serial}`, onStep);

// Provenance: recompute each hash locally and compare it with the registry's on-chain data entries.
export async function partHash(id) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${UNIT.serial}:${id}`));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
let cache = { t: 0, d: null };
async function readRegistry(force) {
  if (!force && cache.d && Date.now() - cache.t < 8000) return cache.d;
  const r = await fetch(`${HORIZON}/accounts/${REGISTRY}`);
  if (!r.ok) throw new Error('Registry not found on Testnet. Run the seed script.');
  const j = await r.json(), d = {};
  for (const [k, v] of Object.entries(j.data || {})) d[k] = atob(v);
  cache = { t: Date.now(), d }; return d;
}
export async function verifyPart(id) {
  const [reg, h] = await Promise.all([readRegistry(), partHash(id)]), got = reg[`${UNIT.serial}/${id}`];
  return { ok: got === h, found: got != null, hash: h };
}
export async function verifyAll() {
  const reg = await readRegistry(true), parts = {};
  for (const id of Object.keys(PARTS)) { const h = await partHash(id); parts[id] = { ok: reg[`${UNIT.serial}/${id}`] === h, hash: h }; }
  const uh = await partHash('unit');
  return { unit: { ok: reg[`${UNIT.serial}/unit`] === uh && reg[`${UNIT.serial}/batch`] === UNIT.batch, hash: uh }, parts };
}