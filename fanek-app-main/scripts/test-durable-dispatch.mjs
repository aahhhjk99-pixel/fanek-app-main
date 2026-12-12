import fs from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url).pathname;
const migration = fs.readFileSync(`${root}/supabase/migrations/20261213010000_durable_technician_dispatch.sql`, 'utf8');
const home = fs.readFileSync(`${root}/components/TechnicianHome.tsx`, 'utf8');
const createRequest = fs.readFileSync(`${root}/app/create-request.tsx`, 'utf8');
const edge = fs.readFileSync(`${root}/supabase/functions/send-push-notification/index.ts`, 'utf8');

for (const fragment of [
  'technician_enabled boolean NOT NULL DEFAULT false',
  'CREATE OR REPLACE FUNCTION public.set_technician_availability',
  'CREATE OR REPLACE FUNCTION public.dispatch_new_order_notifications',
  "NEW.status <> 'new' OR NEW.technician_id IS NOT NULL",
  'SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE',
  'SELECT * INTO v_profile FROM profiles WHERE id = v_uid AND role = \'technician\' FOR UPDATE',
  "UPDATE orders SET technician_id = v_uid, status = 'accepted'",
  'CREATE TABLE IF NOT EXISTS public.push_tokens',
]) assert.ok(migration.includes(fragment), `missing migration invariant: ${fragment}`);
assert.ok(home.includes("rpc('set_technician_availability'"), 'toggle must use server RPC');
assert.ok(home.includes("rpc('accept_order'"), 'accept must use server RPC');
assert.ok(!home.includes("from('profiles').update({ technician_status"), 'client must not write technician status');
assert.ok(!createRequest.includes("status: 'accepted'"), 'client must not create accepted orders');
assert.ok(edge.includes('.from("push_tokens")'), 'edge function must fan out to device tokens');
assert.ok(edge.includes('push_sent_at'), 'edge function must be idempotent');
console.log('durable dispatch static checks: PASS');
