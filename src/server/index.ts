import { createApp } from './app';
import { config } from './config';
import { migrate } from './db';

await migrate();
createApp().listen(config.port, () => console.log(`Brew & Bloom running on http://localhost:${config.port}`));
