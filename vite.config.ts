import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages (/aztec/), Netlify, Vercel or any sub-path.
export default defineConfig(({command,mode})=>{
  const preview=command==='serve'||mode==='preview';
  return {
  plugins:preview?[{name:'island-preview',transformIndexHtml:{order:'pre',handler:()=>[{tag:'script',attrs:{type:'module',src:'/preview/islandBenchmark.ts'},injectTo:'body'}]}}]:[],
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input:preview?{island:"index.html",wildlife:"wildlife.html"}:"index.html",
      output: {
        // three.js in its own file: it rarely changes, so browsers keep it cached across game updates.
        manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
  server: { host: true },
};});
