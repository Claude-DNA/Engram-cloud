import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins:[
    {
      name:'strict-demo-db',
      enforce:'pre',
      resolveId(source,importer){
        if(importer&&source.startsWith('.')&&path.resolve(path.dirname(importer),source)===path.resolve('src/lib/db'))
          return path.resolve('src/demo/db.ts');
      },
    },
    react(),
  ],
  build:{
    outDir:'dist-demo',
    assetsInlineLimit:12*1024*1024,
    rollupOptions:{input:path.resolve('demo.html'),output:{inlineDynamicImports:true}},
    cssCodeSplit:false,
  },
});
