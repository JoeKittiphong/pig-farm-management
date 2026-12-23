import {defineConfig} from '@playwright/test'
export default defineConfig({
  testMatch:'pwa.spec.mjs',
  timeout:60000,
  workers:1,
  outputDir:'test-results/phone',
  use:{
    baseURL:'http://127.0.0.1:4196',channel:'chrome',headless:true,
    isMobile:true,hasTouch:true,viewport:{width:375,height:812},deviceScaleFactor:1,
    screenshot:'only-on-failure',actionTimeout:6000,
  },
})
