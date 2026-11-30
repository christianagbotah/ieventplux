import {mkdir,writeFile} from 'node:fs/promises'
import sharp from 'sharp'
import {qrSvg} from '../src/server/qr'
import {QR_ARTWORK_FRACTION} from '../mobile/src/lib/ticket-artwork'
const out='ticket-qr-evidence'
await mkdir(out,{recursive:true})
const payloads=['IEVX1.visualsynthetic0123456789.0123456789abcdef01234567','IEVX1.visualsynthetic01234567890123456789.abcdef0123456789abcdef01']
for(const [i,payload] of payloads.entries()){
 const svg=await qrSvg(payload,240,true),size=720
 const png=await sharp(Buffer.from(svg),{density:216}).resize(size,size,{kernel:'nearest'}).png().toBuffer()
 const edge=Math.floor(size*QR_ARTWORK_FRACTION)
 const logo=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+edge+'" height="'+edge+'"><rect width="100%" height="100%" fill="white"/><rect x="5" y="5" width="'+(edge-10)+'" height="'+(edge-10)+'" fill="#087a6d"/><circle cx="'+edge/2+'" cy="'+edge/2+'" r="'+edge/4+'" fill="#efb870"/></svg>')
 await writeFile(out+'/'+i+'-plain.png',png)
 await sharp(png).composite([{input:logo,gravity:'centre'}]).png().toFile(out+'/'+i+'-art.png')
}
await writeFile(out+'/expected.json',JSON.stringify(payloads))
