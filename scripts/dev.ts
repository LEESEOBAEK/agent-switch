import { startApiServer } from '../server/http';

const apiPort = Number(process.env.PORT ?? 4311);
const api = await startApiServer({
  host: '127.0.0.1',
  port: apiPort,
  defaultCwd: process.cwd(),
});
console.log(`[agent-switch] Local API ready at ${api.url}`);

const vite = Bun.spawn(['bunx', 'vite', '--port', '5173'], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
});

const shutdown = async () => {
  vite.kill();
  await api.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const exitCode = await vite.exited;
await api.close();
process.exit(exitCode);
