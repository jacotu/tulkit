import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

const FORM_HEAVY_PACKAGES = new Set([
  'p5',
  'paper',
  'acorn',
  'acorn-walk',
  'libtess',
  'pako',
  'source-map',
  'escodegen',
  'esutils',
  'estraverse',
  'gifenc',
  'omggif',
  'colorjs.io',
  '@davepagurek/bezier-path',
  'simplex-noise',
]);

const UI_PACKAGES = new Set([
  'lucide-react',
  'clsx',
  'tailwind-merge',
  'class-variance-authority',
  'cmdk',
  'input-otp',
  'sonner',
]);

const resolveNodeModulePackage = (id: string): string | null => {
  const marker = 'node_modules/';
  const markerIndex = id.lastIndexOf(marker);
  if (markerIndex === -1) return null;
  const packagePath = id.slice(markerIndex + marker.length);
  const parts = packagePath.split('/');
  if (parts.length === 0) return null;
  if (parts[0].startsWith('@') && parts.length > 1) return `${parts[0]}/${parts[1]}`;
  return parts[0];
};

export default defineConfig({
  plugins: [
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Prevent large transitive dependency hoisting between explicit manual chunks.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (
            id.includes('commonjsHelpers') ||
            id.includes('vite/preload-helper') ||
            id.includes('vite/dynamic-import-helper')
          ) {
            return 'vendor-runtime';
          }

          if (!id.includes('node_modules')) return undefined;

          const packageName = resolveNodeModulePackage(id);
          if (!packageName) return undefined;

          if (packageName === 'react' || packageName === 'react-dom' || packageName === 'scheduler') {
            return 'vendor-react';
          }

          if (packageName === 'motion' || packageName === 'framer-motion' || packageName === 'calligraph') {
            return 'vendor-motion';
          }

          if (packageName.startsWith('@radix-ui/') || UI_PACKAGES.has(packageName)) {
            return 'vendor-ui';
          }

          if (FORM_HEAVY_PACKAGES.has(packageName)) {
            return 'vendor-form';
          }

          if (packageName === 'i18next' || packageName === 'i18next-browser-languagedetector' || packageName === 'zod') {
            return 'vendor-i18n';
          }

          return 'vendor-misc';
        },
      },
    },
  },
})
