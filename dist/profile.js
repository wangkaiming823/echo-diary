import { journeyCounts, backupFiles, backupLinks, restoreLinks } from './collection.js'
import { profileIcon } from './vendor/profile-icons.js'
import { localAISetting } from './local-ai.js'
import { mountShare } from './reflection.js'

function element(tag, value) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  return node
}

function field(title, input) {
  const label = element('label', title)
  label.append(input)
  return label
}

function decorateRow(row, icon) {
  row.classList.add('profile-row')
  row.prepend(profileIcon(icon))
  row.append(profileIcon('chevron-right'))
}

function section(title, icon) {
  const details = element('details')
  details.className = 'pref'
  const summary = element('summary', title)
  decorateRow(summary, icon)
  details.append(summary)
  return details
}

function button(label, handler) {
  const node = element('button', label)
  node.type = 'button'
  node.addEventListener('click', handler)
  return node
}

function select(choices, current) {
  const control = element('select')
  choices.forEach(([value, label]) => control.add(new Option(label, value)))
  control.value = current
  return control
}

function liveStatus() {
  const node = element('p')
  node.setAttribute('role', 'status')
  return node
}

async function avatarData(file) {
  if (file.size > 12 * 1024 * 1024) throw Error('请选择小于 12 MB 的头像')
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const canvas = element('canvas')
    canvas.width = canvas.height = 192
    const ctx = canvas.getContext('2d')
    const side = Math.min(image.naturalWidth, image.naturalHeight)
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192,
    )
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function mountProfile(root, options) {
  const {
    store,
    prefs = {},
    session,
    accountLabel,
    savePrefs,
    notify,
  } = options
  const cloud = !!store.cloud
  let alive = true
  let avatar = prefs.avatar || ''
  let avatarVersion = 0
  const area = element('div')
  area.className = 'profile-page'
  root.replaceChildren(area)

  const identity = element('section')
  identity.className = 'pref profile-identity'
  const profileName = element('h2', prefs.nick || accountLabel)
  const avatarBox = element('span')
  avatarBox.className = 'profile-avatar'
  const photo = element('img')
  avatarBox.append(profileIcon('user-round'), photo)
  photo.alt = '我的头像'
  function showPhoto(src) {
    photo.hidden = !src
    if (src) photo.src = src
    else photo.removeAttribute('src')
  }
  showPhoto(avatar)
  const bio = element('div')
  bio.className = 'profile-bio'
  bio.append(
    profileName,
    element(
      'p',
      cloud
        ? '云账号 · ' + (session?.user?.name || accountLabel)
        : '仅存本机 · 请定期备份',
    ),
  )

  const header = element('header')
  header.append(avatarBox, bio)
  const counts = element('div')
  counts.className = 'personal-counts'
  function renderCounts(rows) {
    const values = journeyCounts(rows, options.favorites.read())
    counts.replaceChildren()
    for (const [key, label] of [['days','记录天数'],['notes','日记'],['capsules','胶囊'],['saved','收藏']]) {
      const go = button('',()=>options.onCollection(key))
      go.append(element('strong', String(values[key])),element('span',label))
      counts.append(go)
    }
  }
  renderCounts(options.rows)
  identity.append(header, counts)
  const editor = element('details')
  const editRow = element('summary', '编辑个人资料')
  decorateRow(editRow,'pencil')
  editor.append(editRow)
  const nick = element('input')
  nick.value = prefs.nick || accountLabel || ''
  nick.autocomplete = 'nickname'
  nick.maxLength = 40
  const picker = element('input')
  picker.type = 'file'
  picker.accept = 'image/jpeg,image/png,image/webp,image/gif'
  const profileStatus = liveStatus()
  const saveProfile = button('保存资料', async () => {
    if (!nick.value.trim()) {
      profileStatus.textContent = '请输入昵称'
      nick.focus()
      return
    }
    saveProfile.disabled = true
    try {
      await savePrefs({ nick: nick.value.trim(), avatar })
      profileName.textContent = nick.value.trim()
      profileStatus.textContent = '已保存个人资料'
    } catch {
      profileStatus.textContent = '资料未保存，请重试'
    } finally {
      saveProfile.disabled = false
    }
  })
  picker.onchange = async () => {
    const current = ++avatarVersion,
      file = picker.files[0]
    if (!file) return
    saveProfile.disabled = true
    try {
      const data = await avatarData(file)
      if (!alive || current !== avatarVersion) return
      avatar = data
      showPhoto(avatar)
      profileStatus.textContent = '头像已预览，保存后生效'
    } catch (error) {
      if (current === avatarVersion)
        profileStatus.textContent =
          error instanceof Error && error.message.startsWith('请选择')
            ? error.message
            : '无法读取这张图片'
    } finally {
      if (current === avatarVersion) saveProfile.disabled = false
    }
  }
  editor.append(
    field('昵称', nick),
    field('更换头像', picker),
    saveProfile,
    profileStatus,
  )
  identity.append(editor)

  const shareArea = element('section')
  const share = mountShare(shareArea, {
    ...options.shareOptions,
    rows: options.rows,
  })
  decorateRow(shareArea.querySelector('.rf-export'),'image')
  const settings = section('外观与通知','palette')
  const theme = element('input')
  theme.type = 'color'
  theme.value = prefs.theme || '#667e6a'
  const size = select(
    [
      ['16', '标准'],
      ['19', '大字'],
    ],
    String(prefs.size || 16),
  )
  const font = select(
    [
      ['sans-serif', '简洁黑体'],
      ['serif', '温柔宋体'],
    ],
    prefs.font || 'sans-serif',
  )
  const lang = select(
    [
      ['zh', '中文'],
      ['en', 'English'],
    ],
    prefs.lang || 'zh',
  )
  const status = liveStatus()
  const apply = button('保存外观', async () => {
    apply.disabled = true
    try {
      await savePrefs({
        theme: theme.value,
        size: size.value,
        font: font.value,
        lang: lang.value,
      })
      status.textContent = '已保存外观'
    } catch {
      status.textContent = '设置未保存，请重试'
    } finally {
      apply.disabled = false
    }
  })
  let enabled = !!prefs.notify
  const notification = button('', async () => {
    notification.disabled = true
    try {
      const result = await notify(!enabled)
      if (!enabled && result === false) throw Error('通知权限未开启')
      enabled = !enabled
      await savePrefs({ notify: enabled })
      updateNotification()
      status.textContent = enabled ? '已开启到期提醒' : '已关闭到期提醒'
    } catch (error) {
      status.textContent = error.message || '通知设置未保存'
    } finally {
      notification.disabled = false
    }
  })
  function updateNotification() {
    notification.setAttribute('aria-pressed', String(enabled))
    notification.textContent = enabled ? '关闭胶囊到期通知' : '开启胶囊到期通知'
  }
  updateNotification()
  settings.append(
    field('主题色', theme),
    field('字号', size),
    field('字体', font),
    field('导航与语音语言', lang),
    apply,
    notification,
    status,
  )

  const memory = element('input')
  memory.type = 'checkbox'
  memory.checked = prefs.memory !== false
  memory.onchange = async () => {
    try {
      await savePrefs({memory: memory.checked})
    } catch {
      memory.checked = !memory.checked
      status.textContent = '记忆设置保存失败'
    }
  }
  settings.append(field('小云朵主动关心', memory),
    element('p', '开启后，小云朵会在本机读日记，写完可追问一句，回访和往日邮票也会出现。胶囊不参与。'))
  const disposeLocalAI = localAISetting(settings, prefs, savePrefs)

  if (cloud && session?.enrichEnabled) {
    const consent = element('input')
    consent.type = 'checkbox'
    consent.checked = !!prefs.enrich
    consent.onchange = async () => {
      try {
        await savePrefs({ enrich: consent.checked })
      } catch {
        consent.checked = !consent.checked
        status.textContent = '设置未保存'
      }
    }
    settings.append(
      field('使用云端 AI 整理日记', consent),
      element('p', '保存时会将这条日记的正文发送给服务端模型，用于分段、提取主题和生成标题。'),
    )
  }

  if (cloud && session?.aiEnabled) {
    const consent = element('input')
    consent.type = 'checkbox'
    consent.checked = !!prefs.ai
    consent.onchange = async () => {
      try {
        await savePrefs({ ai: consent.checked })
      } catch {
        consent.checked = !consent.checked
        status.textContent = '设置未保存'
      }
    }
    settings.append(
      field('使用 OpenAI 云端摘要与录音转写', consent),
      element(
        'p',
        '启用后，保存时会将文字发送给 OpenAI 生成摘要。选择云端转写时会发送所选录音。',
      ),
    )
  }

  const storage = section('备份与恢复','database')
  const capacity = element('p')
  const storageStatus = liveStatus()
  const fileInput = element('input')
  fileInput.type = 'file'
  fileInput.accept = '.json,application/json'
  fileInput.hidden = true
  const choices = element('div')
  choices.className = 'book-choice'
  const backupDate = () => new Date().toLocaleDateString('sv-SE')
  async function download(blob, name) {
    if (globalThis.echoDevice) return globalThis.echoDevice.share(blob, name)
    const link = element('a')
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  const backup = button('准备备份', async () => {
    backup.disabled = true
    choices.replaceChildren()
    storageStatus.textContent = '正在整理已打开的记录…'
    try {
      const data = await store.backup()
      if (!alive) return
      data.links = backupLinks(data.records, options.rows, localStorage, options.scope)
      const favorites = options.favorites.read()
      const ids = new Map(options.rows.map(row => [row.sourceId || row.id, row.id]))
      for (const row of data.records) {
        if (favorites.has(ids.get(row.id) || row.id)) row.favorite = true
      }
      const parts = data.records.length ? backupFiles(data) : []
      const excluded = [
        data.excludedLocked && data.excludedLocked+' 颗未到期',
        data.excludedUnseen && data.excludedUnseen+' 颗未拆开',
      ].filter(Boolean)
      storageStatus.textContent = (data.records.length ? '共 '+data.records.length+' 条可备份。' : '还没有可备份的记录。') +
        (excluded.length ? '已排除'+excluded.join('、')+'的胶囊。' : '') +
        (parts.length > 1 ? '请分别下载并逐份恢复。' : '')
      parts.forEach((blob,i) => {
        const suffix = parts.length>1 ? '-'+(i+1)+'-共'+parts.length+'份' : ''
        const name = '回声日记-'+backupDate()+suffix+'.json'
        const save = button(parts.length>1 ? '下载第 '+(i+1)+' 份' : '下载备份', async () => {
          save.disabled = true
          try {
            await download(blob, name)
            save.textContent = '再次保存'+(suffix?'第 '+(i+1)+' 份':'')
          } catch {
            storageStatus.textContent = '文件未保存，请重试。'
          } finally { save.disabled = false }
        })
        choices.append(save)
      })
    } catch (error) {
      storageStatus.textContent = error.message || '导出失败，请重试'
    } finally {
      backup.disabled = false
    }
  })
  const restore = button('从备份恢复', () => fileInput.click())
  function clearPreview() {
    choices.replaceChildren()
    storageStatus.textContent = ''
  }
  storage.ontoggle = () => { if (!storage.open) clearPreview() }
  fileInput.onchange = async () => {
    const file = fileInput.files[0]
    if (!file) return
    restore.disabled = true
    clearPreview()
    try {
      if (file.size > 80 * 1024 * 1024) throw Error('备份文件不能超过 80 MB')
      let data
      try {
        data = JSON.parse(await file.text())
      } catch {
        throw Error('请选择有效的 JSON 备份')
      }
      if (!alive) return
      if (data?.version !== 1 || !Array.isArray(data.records)) throw Error('请选择回声日记的备份文件')
      const confirm = button('确认恢复', async () => {
        if (!alive) return
        confirm.disabled = restore.disabled = backup.disabled = true
        choices.replaceChildren()
        storageStatus.textContent = '正在恢复…'
        try {
          const result = await store.restore(data)
          if (!alive) return
          await options.onRestore?.()
          if (!alive) return
          const favorites = new Set(data.records.filter(r=>r?.favorite===true).map(r=>r.id))
          const count = result.added ?? result.imported ?? 0
          const skipped = data.records.length - count
          storageStatus.textContent = '已恢复 '+count+' 条记录。'+(skipped?'跳过 '+skipped+' 条已有或示例记录。':'')
          try {
            restoreLinks(data, options.rows, localStorage, options.scope)
          } catch { storageStatus.textContent += '日记后续关联未能恢复。' }
          try {
            options.favorites.merge(options.rows.filter(row=>favorites.has(row.sourceId || row.id)).map(row=>row.id))
            renderCounts(options.rows)
          } catch { storageStatus.textContent += '收藏标记未能恢复。' }
          capacityInfo()
        } catch (error) {
          storageStatus.textContent = error.message || '恢复失败，请检查备份文件'
        } finally { restore.disabled = backup.disabled = false }
      })
      storageStatus.textContent = '将 '+data.records.length+' 条记录合并到'+(cloud?'云账号':'本机账号')+'「'+accountLabel+'」。已有记录不会被替换。'
      choices.append(confirm,button('取消',clearPreview))
    } catch (error) {
      storageStatus.textContent = error.message || '恢复失败，请检查备份文件'
    } finally {
      fileInput.value = ''
      restore.disabled = false
    }
  }
  async function capacityInfo() {
    try {
      const usage = (await navigator.storage?.estimate?.())?.usage
      capacity.textContent = Number.isFinite(usage)
        ? '本浏览器已用 ' + (usage / 1048576).toFixed(1) + ' MB'
        : ''
    } catch {
      capacity.textContent = ''
    }
  }
  capacityInfo()
  storage.append(
    capacity,
    element('p', '备份含未加密的原文、附件、后续关联和收藏标记，请妥善保管。未拆的胶囊不会导出。'),
    backup,
    restore,
    fileInput,
    storageStatus,
    choices,
  )

  const accounts = section('账号','contact-round')
  function accountAction(title, href, callback) {
    if (!href) return button(title, callback)
    const link = element('a', title)
    link.href = href
    link.target = '_top'
    if (href.startsWith('/signout-with-chatgpt')) {
      link.onclick = async (event) => {
        event.preventDefault()
        try {
          await options.beforeSignOut()
          const navigate = element('a')
          navigate.href = href
          navigate.target = '_top'
          document.body.append(navigate)
          navigate.click()
          navigate.remove()
        } catch (error) {
          status.textContent = error.message
          options.onError?.(error)
        }
      }
    }
    return link
  }
  if (cloud) {
    accounts.append(
      accountAction('切换云账号', options.switchHref, options.onAuth),
      button('打开本机日记', options.onLocalSwitch),
    )
  } else {
    accounts.append(
      ...(options.offline ? [] : [accountAction('登录云账号', options.loginHref, options.onAuth)]),
      button('切换本机账号', options.onLocalSwitch),
    )
  }
  accounts.append(
    accountAction('退出登录', options.logoutHref, options.onLogout),
  )
  const rewards = button('', options.onCheckIn)
  rewards.className = 'rw-profile'
  function renderStamps() {
    const {days} = options.club()
    rewards.replaceChildren(element('span','云朵收集册'),element('small','已集 '+days+' / 10　›'))
  }
  renderStamps()
  const examples = button('看看示例日记',options.onExamples)
  examples.className = 'book-examples'
  area.append(identity,rewards,shareArea,settings,storage)
  if (options.privacy) area.append(options.privacy.control())
  area.append(accounts,examples)

  return {
    update(rows) {
      options.rows = rows
      renderStamps()
      renderCounts(rows)

      share.update(rows)
    },
    destroy() {
      alive = false
      avatarVersion++
      disposeLocalAI()
      share.destroy()
    },
  }
}
