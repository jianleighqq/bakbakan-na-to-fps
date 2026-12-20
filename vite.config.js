import { defineConfig } from 'vite';

export default defineConfig({
  // Use '/bakbakan-na-to-fps/' when building on GitHub Actions or when VITE_BASE_PATH is set
  base: process.env.VITE_BASE_PATH || (process.env.GITHUB_ACTIONS ? '/bakbakan-na-to-fps/' : '/'),
});
