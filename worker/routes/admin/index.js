// @ts-check
// Console API, mounted at /api/admin (AD-7, AD-23). worker/index.js runs
// requireAccess (Cloudflare Access), requireUser and requireStaff on every
// /api/admin/* path before these routes. Admin routes query as the caller
// (c.var.db, userClient); systemClient is forbidden here
// (scripts/check-system-client.mjs).

import { Hono } from 'hono';
import opsStatus from './ops-status.js';

/** @type {Hono<import('../../lib/env.js').AppEnv>} */
const admin = new Hono();

admin.route('/', opsStatus);

export default admin;
