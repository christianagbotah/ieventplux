// Deterministic raster exports from the existing official web logo, no redraw.
// Run after the root dependencies are installed: node scripts/generate-native-brand-assets.mjs
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const svg=fs.readFileSync(path.join(root,'public/logo.svg'),'utf8')
const out=path.join(root,'mobile/assets/brand')
fs.mkdirSync(out,{recursive:true})
const raster=(source,size)=>sharp(Buffer.from(source.replace('viewBox="0 0 32 32"','width="'+size+'" height="'+size+'" viewBox="0 0 32 32"'))).png().toBuffer()
async function main(){
 const mark=await raster(svg,512)
 fs.writeFileSync(path.join(out,'logo.png'),mark)
 // Square, fully opaque legacy/iOS icon. The OS applies its own corner mask.
 const square=svg.replace('rx="10"','rx="0"')
 await sharp(await raster(square,1024)).removeAlpha().png().toFile(path.join(out,'icon.png'))
 // The adaptive foreground stays well inside Android's central safe area.
 const foreground=await raster(svg,560)
 await sharp({create:{width:1024,height:1024,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:foreground,gravity:'centre'}]).png().toFile(path.join(out,'adaptive-icon.png'))
 // Center the same mark with breathing space for native launch screens.
 const splash=await raster(svg,300)
 await sharp({create:{width:512,height:512,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:splash,gravity:'centre'}]).png().toFile(path.join(out,'splash.png'))
}
main().catch(e=>{console.error(e);process.exitCode=1})
