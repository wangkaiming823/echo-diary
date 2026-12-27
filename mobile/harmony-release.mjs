// Prepare a standalone DevEco project, or assemble a genuinely unsigned APP
// when Huawei's official command-line tools are installed. Never sign or upload.
import { execFileSync } from 'node:child_process'
import { accessSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const mobile = dirname(fileURLToPath(import.meta.url))
const project = join(mobile,'harmony')
const native = 'entry/src/main/'
const resources = native + 'resources/'
const raw = resources + 'rawfile/'
const [mode = 'check', dest] = process.argv.slice(2)
const command = (tool, args, cwd, options = {}) =>
  execFileSync(tool, args, {cwd, stdio:'inherit', ...options})

function requireFile(path) {
  const stat = lstatSync(path)
  if (!stat.isFile() || !stat.size) throw Error('文件缺失或不允许链接 ' + path)
  return path
}

function filesForProject() {
  // Source allowlist. Local signing files, IDE state and private device data
  // cannot ride along just because somebody put them next to the project.
  const files = [
    'AppScope/app.json5','AppScope/resources/base/element/string.json','AppScope/resources/base/media/app_icon.png',
    'build-profile.json5','hvigorfile.ts','hvigor/hvigor-config.json5','oh-package.json5',
    'entry/build-profile.json5','entry/hvigorfile.ts','entry/oh-package.json5',
    native+'module.json5',native+'ets/DiaryBridge.ets',native+'ets/pages/Index.ets',native+'ets/entryability/EntryAbility.ets',
    resources+'base/element/color.json',resources+'base/element/string.json',resources+'base/profile/main_pages.json',
    raw+'index.html',raw+'vendor/lucide-LICENSE.txt',raw+'vendor/qrcode-LICENSE.txt',raw+'icon-192.png',
  ]
  const html=readFileSync(join(project,raw,'index.html'),'utf8')
  if (!html.includes('name="echo-offline"') || !html.includes('data-bridge-src="./device.js"') ||
      !html.includes('data-app-src="./app.js"') || !html.includes('data-module="no"') ||
      !html.includes('id="mobilePrivacy"') || !html.includes('id="policyTemplate"') ||
      !html.includes('id="helpTemplate"') || !html.includes('id="licenseTemplate"') ||
      !html.includes("connect-src 'none'") || html.includes('type="module"')) {
    throw Error('先在 mobile 目录运行 npm run stage，准备本地 ArkWeb 资源')
  }
  function addAsset(asset) {
    if (!/^\.\/[\w-]+\.(css|js|png|svg|html)$/.test(asset)) throw Error('未经审核的网页资源 ' + asset)
    const name=raw+asset.slice(2)
    if (files.includes(name)) return
    files.push(name)
    // Stylesheets may import other styles or reference local images.
    if (!name.endsWith('.css')) return
    const css=readFileSync(join(project,name),'utf8')
    for (const [,url] of css.matchAll(/(?:url\(\s*|@import\s+(?!url\())["']?([^"'()\s;]+)/gi)) {
      if (url.startsWith('data:') || url.startsWith('#')) continue
      addAsset(url)
    }
  }
  for (const [,asset] of html.matchAll(/(?:src|href)="([^"]+)"/g)) addAsset(asset)
  const shell = ['device.js','privacy.js','privacy.css','erase.js','native-layout.css']
  for (const file of shell) {
    if (!files.includes(raw+file) || !readFileSync(join(project,raw,file)).equals(readFileSync(join(mobile,file)))) {
      throw Error('安装版资源未更新，请先运行 npm run stage 生成 ' + file)
    }
  }
  for (const name of files.filter(path=>path.startsWith(raw))) {
    const file=name.slice(raw.length)
    if (shell.includes(file) || file==='index.html' || file==='app.js') continue
    if (!readFileSync(join(project,name)).equals(readFileSync(join(mobile,'../dist',file)))) {
      throw Error('静态资源未更新，请先运行 npm run stage 生成 ' + file)
    }
  }
  const bundle=buildSync({absWorkingDir:mobile,entryPoints:['../dist/app.js'],
    outfile:join(project,raw,'app.js'),bundle:true,write:false}).outputFiles[0].contents
  if (!readFileSync(join(project,raw,'app.js')).equals(bundle)) {
    throw Error('日记代码已更新，请先运行 npm run stage')
  }
  // The ArkWeb entry is fully bundled. Only referenced assets and the
  // third-party licenses are needed, not individual unbundled source modules.
  return [...new Set(files)].sort()
}

function build(projectDir,temp) {
  try {
    command('ohpm',['-v'],projectDir)
    command('hvigorw',['-v'],projectDir)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw Error('尚未编译。请先安装华为官方 Command Line Tools 并把 bin 目录加入 PATH')
  }
  command('ohpm',['install','--all'],projectDir)
  command('hvigorw',['assembleApp','--mode','project','-p','product=default','-p','buildMode=release','--no-daemon'],projectDir)
  const outputs=join(projectDir,'build','outputs')
  const files=readdirSync(outputs,{recursive:true}).filter(file=>/-unsigned\.app$/i.test(file))
  if (files.length!==1) throw Error('没有唯一的未签名 APP 构建产物')
  const app=requireFile(join(outputs,files[0]))
  command('unzip',['-tq',app],temp)
  const names=command('unzip',['-Z1',app],temp,{stdio:'pipe',encoding:'utf8'})
  if (!names.split('\n').some(name=>name.endsWith('.hap'))) throw Error('APP 内缺少 HAP')
  return app
}

function run() {
  const ext=mode==='source'?'.zip':'-unsigned.app'
  if (!['check','build','source'].includes(mode) || (mode!=='check' && !dest?.endsWith(ext))) {
    throw Error('用法 node harmony-release.mjs check | source 路径.zip | build 路径-unsigned.app')
  }
  const output=dest && resolve(dest)
  if (output && existsSync(output)) throw Error('已存在同名文件，请指定新的输出文件')
  if (output) accessSync(dirname(output),constants.W_OK)
  command(process.execPath,['--test','harmony-release.test.mjs'],mobile)
  const files=filesForProject()
  for (const name of files) requireFile(join(project,name))
  console.log('已检查鸿蒙工程和 ' + files.length + ' 个发布所需文件')
  if (mode==='check') return
  const temp=mkdtempSync(join(tmpdir(),'echo-diary-harmony-'))
  try {
    const folder='EchoDiary-HarmonyOS'
    const dir=join(temp,folder)
    for (const name of files) {
      const path=join(dir,name)
      mkdirSync(dirname(path),{recursive:true})
      copyFileSync(join(project,name),path)
    }
    let artifact
    if (mode==='source') {
      copyFileSync(join(mobile,'harmony-release.md'),join(dir,'README.md'))
      artifact=join(temp,'project.zip')
      command('zip',['-q','-X','-r',artifact,folder],temp)
      command('unzip',['-tq',artifact],temp)
    } else {
      artifact=build(dir,temp)
    }
    copyFileSync(artifact,output,constants.COPYFILE_EXCL)
    console.log(mode==='source'?'已生成 DevEco 源码工程，尚未编译或签名':'已编译未签名 APP，尚未签名或上传',output)
  } finally {
    rmSync(temp,{recursive:true,force:true})
  }
}

try { run() } catch (error) {
  console.error(error.message)
  process.exitCode=1
}
