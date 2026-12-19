import {Resvg} from '@resvg/resvg-js'
import {writeFileSync, readdirSync} from 'node:fs'
const ios='ios/App/App/Assets.xcassets/'
const android='android/app/src/main/res/'
function paint(file,width,height=width,scale=1) {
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
  writeFileSync(file,new Resvg(svg).render().asPng())
}
paint(ios+'AppIcon.appiconset/AppIcon-512@2x.png',1024)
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
