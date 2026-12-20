import { build } from 'vite'

// Run from the project root. Restore the regular dist with npm run build afterwards.
await build({ plugins: [{
  name: 'local-call-profile',
  enforce: 'pre',
  transform(source, id) {
    if (id.endsWith('/src/main.tsx')) return source + "\nimport '../scripts/dev/call-fixture.jsx'\n"
  },
}] })
