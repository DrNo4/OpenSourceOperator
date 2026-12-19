import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [
    viteSingleFile(),
    {
      name: 'portable-notices',
      apply: 'build',
      transformIndexHtml() {
        const notice = (path: string) => readFileSync(`node_modules/${path}`, 'utf8')
        // Rapier 0.19 declares Apache-2.0 but doesn't ship a copy of the license.
        const licenses = [
          'Three.js',
          notice('three/LICENSE'),
          notice('@fontsource/barlow/LICENSE'),
          notice('@fontsource/barlow-condensed/LICENSE'),
          'Rapier 3D (Dimforge)',
          notice('typescript/LICENSE.txt'),
        ]
        return [
          {
            tag: 'pre',
            attrs: { hidden: true, id: 'licenses' },
            children: licenses.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
          },
        ]
      },
    },
  ],
})
