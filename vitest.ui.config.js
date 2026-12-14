// UI tests for src/ui and the portal apps (F0-REQ-16, F0-REQ-17): jsdom, not the Workers pool.
// TZ=UTC is forced so the SAST tests prove the date controls ignore the
// device zone; the tests also assert the zone they run in.
import { defineConfig } from 'vitest/config';

process.env.TZ = 'UTC';

export default defineConfig({
  test: {
    name: 'ui',
    environment: 'jsdom',
    include: ['src/ui/**/*.test.{js,jsx}', 'src/apps/**/*.test.{js,jsx}', 'src/lib/**/*.test.{js,jsx}', 'src/views/**/*.test.{js,jsx}'],
    env: { TZ: 'UTC' },
  },
});
