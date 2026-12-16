import { defineConfig, devices } from '@playwright/test'

// Test end-to-end dell'interfaccia: controller reale in simulazione, nessuna uscita Art-Net.
export default defineConfig({
  testDir:'e2e',
  testMatch:'**/*.spec.mjs',
  fullyParallel:false,
  workers:1,
  retries:process.env.CI?1:0,
  timeout:30000,
  reporter:process.env.CI?'list':[['list']],
  use:{trace:'off',screenshot:'only-on-failure'},
  projects:[
    {name:'ipad',use:{...devices['iPad (gen 7) landscape'],browserName:'chromium'}},
    {name:'desktop',use:{...devices['Desktop Chrome'],viewport:{width:1440,height:900}}}
  ]
})
