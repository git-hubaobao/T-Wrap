import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  optimizeDeps: {
    entries: ['index.html'],
    include: [
      'react',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'three',
      'lucide-react',
      'three/examples/jsm/loaders/GLTFLoader.js',
      'three/examples/jsm/libs/meshopt_decoder.module.js',
      'three/examples/jsm/controls/OrbitControls.js',
    ],
  },
  build: { chunkSizeWarningLimit: 800 },
})
