import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch:'farm.spec.mjs',
  timeout:60000,
  workers:1,
  use:{channel:'chrome',headless:true, baseURL:'http://127.0.0.1:4189'},
})
