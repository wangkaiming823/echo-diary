import {Resvg} from '@resvg/resvg-js'
import {writeFileSync, readdirSync} from 'node:fs'
import {crc32, deflateSync} from 'node:zlib'
const ios='ios/App/App/Assets.xcassets/'
const android='android/app/src/main/res/'
// Resvg emits RGBA even when the artwork is fully opaque. Keep every RGB
// sample and encode the store icon as truecolour PNG without an alpha channel.
function rgbPNG({width,height,pixels}) {
  const chunk=(type,bytes)=>{
    const packet=Buffer.alloc(bytes.length+12)
    packet.writeUInt32BE(bytes.length)
    packet.write(type,4,'ascii')
    packet.set(bytes,8)
    packet.writeUInt32BE(crc32(packet.subarray(4,-4)),packet.length-4)
    return packet
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header.set([8,2],8) // 8-bit RGB
  const rows=Buffer.alloc((1+width*3)*height)
  let source=0,target=0
  for(let y=0;y<height;y++){
    target++ // filter type 0
    for(let x=0;x<width;x++){
      for(let channel=0;channel<3;channel++) rows[target++]=pixels[source++]
      if(pixels[source++]!==255) throw Error('iOS AppIcon 需要完整的不透明背景')
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
function paint(file,width,height=width,scale=1,encode=image=>image.asPng()) {
  const side=Math.min(width,height)*scale
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#759482"/>
    <g transform="translate(${width/2} ${height/2}) scale(${side/140}) translate(-70 -61)">
      <circle cx="105" cy="34" r="12" fill="#f7d47b"/>
      <g fill="#fff9ec">
        <circle cx="45" cy="66" r="24"/><circle cx="70" cy="52" r="30"/><circle cx="96" cy="66" r="24"/>
        <rect x="24" y="62" width="94" height="36" rx="18"/>
      </g>
      <g fill="#34483e">
        <ellipse cx="55" cy="65" rx="3.6" ry="5"/><ellipse cx="85" cy="65" rx="3.6" ry="5"/>
        <path d="M63 75 Q70 82 77 75" fill="none" stroke="#34483e" stroke-width="3" stroke-linecap="round"/>
      </g>
      <g fill="#f4b79b"><ellipse cx="45" cy="75" rx="6" ry="3"/><ellipse cx="95" cy="75" rx="6" ry="3"/></g>
    </g></svg>`
  writeFileSync(file,encode(new Resvg(svg).render()))
}
if (process.argv[2] === '--store') {
  const dir = process.argv[3]
  if (!dir) throw Error('node icons.mjs --store OUTPUT_DIRECTORY')
  for (const [target,size] of Object.entries({apple:1024,harmony:1024,android:216})) {
    paint(dir+'/'+target+'-'+size+'.png',size,size,1,rgbPNG)
  }
  process.exit(0)
}
paint(ios+'AppIcon.appiconset/AppIcon-512@2x.png',1024,1024,1,rgbPNG)
if (process.argv.includes('--ios-icon-only')) process.exit(0)
paint('harmony/AppScope/resources/base/media/app_icon.png',512)
for(const file of readdirSync(ios+'Splash.imageset').filter(f=>f.endsWith('.png')))
  paint(ios+'Splash.imageset/'+file,2732,2732,0.18)
for(const [density,k] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})){
  const dir=android+'mipmap-'+density+'/'
  paint(dir+'ic_launcher.png',48*k)
  paint(dir+'ic_launcher_round.png',48*k)
  paint(dir+'ic_launcher_foreground.png',108*k,108*k,0.67)
  paint(android+'drawable-land-'+density+'/splash.png',480*k,320*k,0.4)
  paint(android+'drawable-port-'+density+'/splash.png',320*k,480*k,0.4)
}
paint(android+'drawable/splash.png',480,480,0.4)
