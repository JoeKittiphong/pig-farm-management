import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const source=readFileSync('assets/pig.svg','utf8')
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage()
  for(const [name,width] of [['icon-192',192],['icon-512',512],['apple-touch-icon',180],['icon-maskable',512]]){
    await page.setViewportSize({width,height:width})
    const svg=name==='icon-maskable'?source.replace('id="art"','id="art" transform="translate(56.32 56.32) scale(.78)"'):source
    await page.setContent('<style>body{margin:0}svg{display:block;width:100vw}</style>'+svg)
    await page.screenshot({path:'public/'+name+'.png'})
  }
} finally {await browser.close()}
