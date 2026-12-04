import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');
const login = read('app/(auth)/login.tsx');
const bell = read('components/NotificationBell.tsx');
const users = read('app/admin/users.tsx');
const reviews = read('lib/reviews.ts');
const rpc = read('supabase/migrations/20261204230000_final_security_hardening.sql');
const app = JSON.parse(read('app.json'));
const constants = read('lib/constants.ts');

assert.equal(app.expo.android.package, 'com.fanek.app');
assert.match(constants, /COMMISSION_RATE\s*=\s*15/);
assert.doesNotMatch(login, /role:\s*['"]user['"]/);
assert.match(login, /profileInsertError/);
assert.match(login, /supabase\.auth\.signOut\(\)/);
assert.match(login, /metadataRole === 'customer' \|\| metadataRole === 'technician' \|\| metadataRole === 'admin'/);
assert.equal((bell.match(/supabase\.channel\(/g) ?? []).length, 1);
assert.match(bell, /removeChannel\(channel\)/);
assert.match(users, /pendingWalletRequests/);
assert.match(users, /getWalletRequestId/);
assert.match(reviews, /from\('reviews'\)\.insert/);
assert.match(reviews, /order\.status !== 'completed'/);
assert.match(reviews, /review already submitted|تم إرسال تقييم هذا الطلب مسبقًا/);
assert.doesNotMatch(read('app/rate-order.tsx'), /rpc\('submit_review'/);
assert.doesNotMatch(read('app/order/[id].tsx'), /rpc\('submit_review'/);
assert.match(rpc, /v_existing\.admin_id <> auth\.uid\(\)/);
assert.match(rpc, /requester\.role = 'customer'/);
assert.match(rpc, /REVOKE ALL ON FUNCTION public\.find_nearest_technician/);
assert.match(rpc, /only read_at may be updated/);

console.log('final requirements static checks: PASS');
