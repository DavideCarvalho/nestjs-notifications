// Four nodes on one Redis, 250 connected users each, one notification to every user: how many
// messages the nodes receive, and the CPU of receiving them. Every node runs in this process.
// Usage: REDIS_URL=redis://127.0.0.1:6379 [BENCH_ROOT=/other/checkout] node bench/sse-nodes.mjs
import { env } from 'node:process';
import { dep, pkg, report } from './lib.mjs';

if (!env.REDIS_URL) throw new Error('REDIS_URL is required (a throwaway Redis)');
dep('reflect-metadata', 'redis');
const { SseHub, RedisSseBackplane } = await pkg('sse');
const { Redis } = dep('ioredis', 'redis');

const NODES = 4;
const USERS = 1_000;
let messages = 0;
const delivered = new Map();
const hubs = [];
for (let node = 0; node < NODES; node += 1) {
  const subscriber = new Redis(env.REDIS_URL);
  subscriber.on('message', () => {
    messages += 1;
  });
  const publisher = new Redis(env.REDIS_URL);
  const hub = new SseHub(new RedisSseBackplane({ publisher, subscriber, channel: 'bench:nodes' }));
  await hub.onModuleInit();
  for (let user = node; user < USERS; user += NODES) {
    hub.stream(`user-${user}`).subscribe(() => delivered.set(user, (delivered.get(user) ?? 0) + 1));
  }
  hubs.push(hub);
}
await new Promise((done) => setTimeout(done, 300)); // subscriptions acknowledged

const data = {
  title: 'Invoice',
  lines: Array.from({ length: 40 }, (_, i) => ({ i, text: 'line' })),
};
const ms = [];
const cpu = [];
let received = 0;
for (let round = 0; round < 10; round += 1) {
  messages = 0;
  delivered.clear();
  const used = process.cpuUsage();
  const start = performance.now();
  for (let user = 0; user < USERS; user += 1) hubs[0].publish(`user-${user}`, data);
  while (delivered.size < USERS) await new Promise((done) => setImmediate(done));
  ms.push(performance.now() - start);
  await new Promise((done) => setTimeout(done, 100)); // messages still on their way
  const { user, system } = process.cpuUsage(used);
  cpu.push((user + system) / 1000);
  if ([...delivered.values()].some((count) => count !== 1)) throw new Error('not exactly once');
  received = messages;
}
for (const hub of hubs) await hub.onModuleDestroy();
report([
  {
    operation: `${USERS} notifications, ${NODES} nodes`,
    'messages received': received,
    ms,
    'cpu ms': cpu,
  },
]);
