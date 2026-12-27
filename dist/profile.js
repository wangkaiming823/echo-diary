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

const settingsPaths = {
  cloud: 'M7 19h10a5 5 0 0 0 1-10 7 7 0 0 0-13-1 5.7 5.7 0 0 0 2 11Z M10 11v2m4-2v2',
  privacy: 'M12 2.5 20 6v5c0 5-3 8.3-8 10.5C7 19.3 4 16 4 11V6Z M9 11.5l2 2 4-4',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
}
function settingIcon(name) {
  if (!Object.hasOwn(settingsPaths, name)) return profileIcon(name)
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', name === 'more' ? '3' : '1.7')
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  path.setAttribute('d', settingsPaths[name])
  svg.append(path)
  return svg
}

function decorateRow(row, icon) {
  row.classList.add('profile-row')
  row.prepend(settingIcon(icon))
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
  let savedAvatar = avatar
  let avatarVersion = 0
  const area = element('div')
  area.className = 'profile-page'
  root.replaceChildren(area)

  const identity = element('details')
  identity.className = 'pref profile-identity'
  const profileName = element('strong', prefs.nick || accountLabel)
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
  const bio = element('span')
  bio.className = 'profile-bio'
  const counts = element('small')
  bio.append(
    profileName,
    counts,
    element(
      'small',
      cloud
        ? '云账号 · ' + (session?.user?.name || accountLabel)
        : '仅存本机 · 请定期备份',
    ),
  )

  const header = element('summary')
  const edit = element('span')
  edit.className = 'profile-pencil'
  edit.append(profileIcon('pencil'))
  header.setAttribute('aria-label', '编辑个人资料')
  header.setAttribute('aria-describedby', 'profile-description')
  bio.id = 'profile-description'
  header.append(avatarBox, bio, edit)
  function renderCounts(rows) {
    // Both totals describe the same set of ordinary diary entries.
    const {days, notes} = journeyCounts(rows.filter(row => !row.openAt), new Set())
    counts.textContent = notes ? '记录了 ' + days + ' 天 · ' + notes + ' 篇日记' : ''
  }
  renderCounts(options.rows)
  identity.append(header)
  identity.ontoggle = () => showPhoto(identity.open ? avatar : savedAvatar)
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
      const next = { nick: nick.value.trim(), avatar }
      await savePrefs(next)
      savedAvatar = next.avatar
      profileName.textContent = next.nick
      showPhoto(identity.open ? avatar : savedAvatar)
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
      if (identity.open) showPhoto(avatar)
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
  identity.append(
    field('昵称', nick),
    field('更换头像', picker),
    saveProfile,
    profileStatus,
  )

  const shareArea = element('section')
  const share = mountShare(shareArea, {
    ...options.shareOptions,
    rows: options.rows,
  })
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
    field(options.mobilePrivacy ? '导航语言' : '导航与语音语言', lang),
    apply,
    typeof globalThis.DiaryNative?.inAppRemindersOnly === 'function'
      ? element('p', '打开应用时，回声会提示已到期的胶囊。') : notification,
    status,
  )

  const disposeLocalAI = options.mobilePrivacy ? () => {} : localAISetting(settings, prefs, savePrefs)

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
        ? (options.mobilePrivacy ? '本机已用 ' : '本浏览器已用 ') + (usage / 1048576).toFixed(1) + ' MB'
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
  const menu = element('section')
  menu.className = 'profile-menu'
  const companion = button('小云朵 · 记忆与提醒', options.onCompanion)
  companion.className = 'profile-cloud'
  decorateRow(companion, 'cloud')
  menu.append(companion, storage, settings, accounts)
  if (options.mobilePrivacy) {
    const info = button('隐私政策与帮助', options.mobilePrivacy)
    decorateRow(info, 'privacy')
    menu.append(info)
  }
  if (options.privacy) {
    const privacy = options.privacy.control()
    privacy.classList.add('profile-row')
    privacy.prepend(settingIcon('privacy'))
    menu.append(privacy)
  }

  const more = section('更多', 'more')
  more.classList.add('profile-more')
  more.append(shareArea)
  for (const [label, handler, style] of [
    ['日记回顾', options.onLetters],
    ['我的花园', options.onGarden],
    ['我的邮票册', options.onAlbum],
    ['云朵收集册', options.onCheckIn, 'rw-profile'],
    ['看看示例日记', options.onExamples, 'book-examples'],
  ]) {
    if (!handler) continue
    const item = button(label, handler)
    if (style) item.className = style
    more.append(item)
  }
  menu.append(more)
  area.append(identity, menu)

  return {
    update(rows) {
      options.rows = rows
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
