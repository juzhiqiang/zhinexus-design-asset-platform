import { buildServer } from './app.js';
import { environmentOptions } from './platform.js';
import { devAdminFromEnvironment } from './identity/local/dev-admin.js';

const options = environmentOptions();
const devAdmin = devAdminFromEnvironment(process.env, options);
if (devAdmin) options.devAdmin = devAdmin;

const app = await buildServer(options);
app.enableShutdownHooks();
try {
  await app.listen(3000, process.env.PLATFORM_BIND_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1');
  console.log('api bootstrap: http://127.0.0.1:3000/healthz');
  if (options.devAdmin) {
    console.log(`dev admin login enabled (username: ${options.devAdmin.username})`);
  }
} catch {
  await app.close();
  console.error('API startup failed');
  process.exitCode = 1;
}
