import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');

const order = read('app/order/[id].tsx');
const create = fs.existsSync('app/create-request.tsx') ? read('app/create-request.tsx') : '';
const rate = fs.existsSync('app/rate-order.tsx') ? read('app/rate-order.tsx') : '';
const agent = read('components/AgentHome.tsx');
const adminLayout = read('app/admin/_layout.tsx');

// Order lifecycle RPCs
assert.match(order, /cancel_order|issue_invoice|confirm_payment|pay_invoice_from_customer_wallet|open_dispute/);
assert.match(order, /updateStatus|status/);

// Create request path
if (create) {
  assert.match(create, /from\('orders'\)|insert\(|rpc\(/);
}

// Rating
if (rate) {
  assert.match(rate, /submitReview|reviews/);
}

// Agent topup both wallets
assert.match(agent, /agent_recharge_technician|agent_topup_technician/);
assert.match(agent, /agent_topup_customer/);

// Admin route guard
assert.match(adminLayout, /role !== 'admin'/);
assert.match(adminLayout, /Redirect/);

console.log('order-flow static checks: PASS');
