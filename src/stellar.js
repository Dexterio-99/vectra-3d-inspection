// Simulated Stellar flow. To go live: replace the body of submit() with
// Freighter signTransaction + Horizon/Soroban submit. The onStep callbacks stay the same.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

async function submit(onStep) {
  onStep('Building transaction', 'step');
  await sleep(700);
  onStep('Waiting for wallet signature (simulated)', 'step');
  await sleep(1200);
  onStep('Submitting to Stellar Testnet', 'step');
  await sleep(1000);
  const tx = hex(32), ledger = 1_000_000 + Math.floor(Math.random() * 900_000);
  onStep('Confirmed', 'done');
  return { tx, ledger };
}
export const reserveUnit = (onStep) => submit(onStep);   // 25 USDC refundable deposit
export const payFee = (onStep) => submit(onStep);        // 0.5 XLM inspection fee
