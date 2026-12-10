import { z } from 'zod';

// Zod compiles a faster parser for each object schema with `new Function`, after probing whether eval is allowed.
// The app's CSP forbids eval, and the browser reports even the probe as a violation, so neither may run. Every
// module of core takes z from here, and this module runs before any of them creates a schema.
z.config({ jitless: true });

export { z };
