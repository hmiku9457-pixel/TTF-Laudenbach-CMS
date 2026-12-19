import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'tests/auth-browser',
 use:{baseURL:'http://127.0.0.1:4174',browserName:'chromium',launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}},
 webServer:{
   command:'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort',
   url:'http://127.0.0.1:4174',
   env:{VITE_SUPABASE_URL:'https://cms-regression-test.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_regression-test-only'},
   reuseExistingServer:false
 },
 reporter:'line'
});
