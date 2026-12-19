const { defineConfig } = require('vite');

module.exports = defineConfig({
  root: 'web',
  base: './',
  build: {
    outDir: '../public/dist',
    emptyOutDir: true,
    target: 'es2020'
  }
});
