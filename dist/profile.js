import { mountSponsor } from './sponsor.js'
import { memberRow } from './club.js'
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
        : '本机账号 · ' + accountLabel,
    ),
  )

  const header = element('header')
  header.append(avatarBox, bio)
  identity.append(header)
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
    element('p', '在本机从日记中寻找以前聊过的人和事。每天最多问一次，胶囊不参与。'))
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
  const backup = button('下载备份', async () => {
    backup.disabled = true
    try {
      if (globalThis.echoDevice && !window.confirm('备份含有未加密的日记和附件，不包含未到期的胶囊。请只保存到可信位置。继续吗？')) return
      const data = await store.backup()
      const blob = new Blob([JSON.stringify(data)], {
        type: 'application/json',
      })
      if (globalThis.echoDevice) {
        await globalThis.echoDevice.share(blob, '回声日记-' + new Date().toISOString().slice(0, 10) + '.json')
        storageStatus.textContent = '请妥善保管备份文件，里面含有私人日记。'
        return
      }
      const link = element('a'),
        url = URL.createObjectURL(blob)
      link.href = url
      link.download =
        '回声日记-' + new Date().toISOString().slice(0, 10) + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      storageStatus.textContent =
        '已导出 ' +
        data.records.length +
        ' 条记录' +
        (data.excludedLocked
          ? '，另有 ' + data.excludedLocked + ' 颗胶囊尚未到期。'
          : '。')
    } catch (error) {
      storageStatus.textContent = error.message || '导出失败，请重试'
    } finally {
      backup.disabled = false
    }
  })
  const restore = button('从备份恢复', () => fileInput.click())
  fileInput.onchange = async () => {
    const file = fileInput.files[0]
    if (!file) return
    restore.disabled = true
    try {
      if (file.size > 80 * 1024 * 1024) throw Error('备份文件不能超过 80 MB')
      let data
      try {
        data = JSON.parse(await file.text())
      } catch {
        throw Error('请选择有效的 JSON 备份')
      }
      const result = await store.restore(data)
      if (!alive) return
      await options.onRestore?.()
      storageStatus.textContent =
        '已恢复 ' + (result.added ?? result.imported ?? 0) + ' 条记录。'
      capacityInfo()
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
    element('p', '备份包含已打开记录的原文与附件。恢复时会跳过已有记录。'),
    backup,
    restore,
    fileInput,
    storageStatus,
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
  const membership=element('div')
  const rewards=button('',options.onCheckIn)
  rewards.className='rw-profile'
  const ad=element('div')
  let removeAd
  function renderMembership(){
    const state=options.club()
    membership.replaceChildren(memberRow(state,options.onPlus))
    rewards.replaceChildren(element('span','每日签到'),element('small','已集 '+state.days+' / 10　›'))
    if(state.plus) {
      removeAd?.()
      removeAd=null
    } else if(!removeAd) {
      removeAd=mountSponsor(ad,{onPlus:options.onPlus})
    }
  }
  renderMembership()
  area.append(identity,membership,rewards,shareArea,settings,storage,accounts,ad)

  return {
    update(rows) {
      renderMembership()
      share.update(rows)
    },
    destroy() {
      alive = false
      avatarVersion++
      disposeLocalAI()
      removeAd?.()
      share.destroy()
    },
  }
}
