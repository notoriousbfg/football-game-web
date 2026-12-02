import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths in the built page, so it works from any address:
  // GitHub Pages serves a project at /<repository-name>/, not at the root.
  base: './',
});
