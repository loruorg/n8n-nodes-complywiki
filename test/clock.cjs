// Loaded into n8n before its own code. Moves its clock by the number of milliseconds in a file.

const { readFileSync } = require('node:fs');

const RealDate = Date;
// A library in n8n replaces Date.now, so the first one is kept.
const realNow = Date.now;
let offset = 0;
const read = () => {
	offset = Number(readFileSync('/clock/offset', 'utf8'));
};
read();
setInterval(read, 100).unref();

const now = () => realNow() + offset;
globalThis.Date = new Proxy(RealDate, {
	apply: () => new RealDate(now()).toString(),
	construct: (target, args, self) =>
		Reflect.construct(target, args.length > 0 ? args : [now()], self),
	get: (target, name) => (name === 'now' ? now : Reflect.get(target, name)),
});
