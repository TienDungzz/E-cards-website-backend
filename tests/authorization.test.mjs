import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { assertCapability, assertOwnership, assertRoleAssignment } from '../dist/middlewares/authorization.js';

function identity(role, mfa = false) {
  const id = randomUUID();
  return { sub: id, sid: randomUUID(), user: { id, role }, assurance: { mfa } };
}

test('capability policy denies unknown roles/actions and staff template release', () => {
  const customer = identity('customer');
  const staff = identity('staff', true);
  const admin = identity('admin', true);
  assert.doesNotThrow(() => assertCapability(customer, 'cards.own'));
  for (const role of [staff, admin]) {
    for (const action of ['admin.access', 'analytics.read', 'pricing.manage', 'templates.draft', 'users.manage']) {
      assert.doesNotThrow(() => assertCapability(role, action));
    }
  }
  assert.throws(() => assertCapability(staff, 'templates.release'), error => error.authStatus === 403);
  assert.throws(() => assertRoleAssignment(staff, { id: staff.sub, role: 'staff' }, 'admin'));
  assert.throws(() => assertRoleAssignment(staff, { id: randomUUID(), role: 'customer' }, 'admin'));
  assert.doesNotThrow(() => assertRoleAssignment(admin, { id: randomUUID(), role: 'customer' }, 'staff'));
  assert.doesNotThrow(() => assertCapability(admin, 'templates.release'));
  for (const actor of [customer, staff, admin]) assert.throws(() => assertCapability(actor, 'unknown.action'));
  assert.throws(() => assertCapability(customer, 'admin.access'));
  assert.throws(() => assertCapability(identity('guest'), 'cards.own'));
  assert.throws(() => assertCapability(null, 'cards.own'));
  assert.throws(() => assertCapability(identity('admin'), 'templates.release'), error => error.authCode === 'MFA_REQUIRED');
});

test('ownership hides foreign resources and never grants an administrative bypass', () => {
  for (const role of ['customer', 'staff', 'admin']) {
    const actor = identity(role, true);
    assert.doesNotThrow(() => assertOwnership(actor, { user_id: actor.sub }));
    for (const resource of [null, {}, { user_id: randomUUID() }]) {
      assert.throws(() => assertOwnership(actor, resource), error => error.authStatus === 404);
    }
  }
});
