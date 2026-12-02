import { startApiServer } from './http';

const port = Number(process.env.PORT ?? 4311);
const running = await startApiServer({
  host: '127.0.0.1',
  port,
  defaultCwd: process.cwd(),
});

console.log(`Agent Switch API listening on ${running.url}`);
