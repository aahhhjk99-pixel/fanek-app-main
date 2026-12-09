import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');
const storage = read('lib/storage.ts');
const wallet = read('app/(tabs)/wallet-tab.tsx');
const legacyWallet = read('app/wallet.tsx');
const order = read('app/order/[id].tsx');
const agent = read('components/AgentHome.tsx');
const adminRecharges = read('app/admin/recharges.tsx');
const identity = read('app/identity-verify.tsx');
const offers = read('app/admin/offers.tsx');
const banners = read('app/admin/banners.tsx');
const certificates = read('app/certificates.tsx');
const migration = read('supabase/migrations/20261209110000_customer_wallet_and_payments.sql');
const databaseTypes = read('types/database.ts');

// Shared image pipeline: client-side resize/re-encode, smaller-target defaults,
// WEBP with JPEG fallback, upload progress, and duplicate in-flight suppression.
assert.match(storage, /expo-image-manipulator/);
assert.match(storage, /SaveFormat\.WEBP/);
assert.match(storage, /SaveFormat\.JPEG/);
assert.match(storage, /quality: 0\.78/);
assert.match(storage, /maxBytes \?\? 500 \* 1024/);
assert.match(storage, /inFlightUploads/);
assert.match(storage, /onProgress/);
assert.match(storage, /deleteImageIfUnreferenced/);
for (const source of [identity, offers, banners, certificates, read('app/chat/[orderId].tsx')]) {
  assert.match(source, /uploadImageAsync\(/, 'an image upload path must use the shared compressor');
}

// Customer wallet UI has no technician/agent PIN or code-generation flow.
assert.match(wallet, /create_customer_recharge_request/);
assert.match(wallet, /customer_wallet_transactions/);
assert.doesNotMatch(wallet, /agentTopupCode|generateAgentCode|employee_code/);
assert.match(legacyWallet, /profile\?\.role !== 'technician'/);
assert.match(order, /pay_invoice_from_customer_wallet/);
assert.match(order, /insufficient_balance/);
assert.match(order, /المطلوب/);

// Agent and admin flows are supported through backend procedures and the shared queue.
assert.match(agent, /find_customers_for_agent/);
assert.match(agent, /agent_topup_customer/);
assert.match(agent, /createRequestId/);
assert.match(adminRecharges, /customer:profiles!recharge_requests_customer_id_fkey/);
assert.match(adminRecharges, /customer_id \?/);

// Database invariants: server-only balance writes, atomic/idempotent payment,
// restricted recharge insertion, and secure invoice state transitions.
assert.match(migration, /SECURITY DEFINER/);
assert.match(migration, /REVOKE ALL ON TABLE public\.customer_wallets FROM PUBLIC, anon, authenticated/);
assert.match(migration, /REVOKE UPDATE ON TABLE public\.invoices FROM PUBLIC, anon, authenticated/);
assert.match(migration, /pay_invoice_from_customer_wallet/);
assert.match(migration, /customer_wallet_transactions_invoice_once/);
assert.match(migration, /pg_advisory_xact_lock/);
assert.match(migration, /IS DISTINCT FROM/);
assert.match(migration, /role IN \('customer', 'technician', 'admin', 'agent'\)/);
assert.match(migration, /customer_id uuid REFERENCES public\.profiles\(id\)/);
assert.match(migration, /is_image_url_referenced/);
assert.match(databaseTypes, /interface CustomerWalletTransaction/);
assert.match(databaseTypes, /payment_method\?: 'cash' \| 'wallet'/);

console.log('wallet/media static checks: PASS');
