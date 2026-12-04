import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  plugins:[react(),tailwind()],
  build:{rollupOptions:{output:{manualChunks(id){
    if(id.includes('/node_modules/recharts/')||id.includes('/node_modules/victory-vendor/'))return 'charts'
  }}}},
  server:{host:'127.0.0.1',port:5173,strictPort:true,proxy:{'/api':{target:process.env.VITE_API_TARGET || ('http://127.0.0.1:'+ (process.env.BACKEND_PORT || '8000')),changeOrigin:false}}}})
