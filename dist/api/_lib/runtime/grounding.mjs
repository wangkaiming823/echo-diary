// The only factual excerpt sent back to a reader is a continuous slice
// of a selected entry. The neural response is decoded separately.
const focus=/担心|最怕|不敢|没想到|终于|原来|居然|结果|第一次|总算|害怕|紧张|难过|开心|意外|在意|期待|没能|没有|不安|怕|焦虑|难得|其实|最想|挂念|难忘|很想|笑|眼泪|哭|松了|第一|了[一二两三四五六七八九十\d]/
const ahead=/明天|后天|下周|明晚|明早|下个月|准备|打算|等结果|周[一二三四五六日天]要/
const worry=/一想到|担心|紧张|最怕|害怕|不敢|焦虑|压力|不知道|慌|怕|不安|没底|忐忑|不知怎么|最在意|最想/
const visual=/看到|看见|等我|陪我|接住|颜色|路过|闻到|听见|听到|递给|眼前|第一眼|摸到|照顾|悄悄|伸手|留给|一把|抬头|低头|转身|门口|守着|塞了|给我|送了/

export function evidence(text,role) {
  // Do not join words on opposite sides of a negation. Quoted pieces are
  // contiguous slices even when punctuation or a speaker change intervenes.
  const raw=text.trim().split(/[。！？、；，.?!,…“”「」\n]/u)
  const pieces=raw.map((part,i)=>{
    const t=part.trim()
    if(t.length<2||t.length>54||/[“”<>「」\\\u0000-\u001F]/u.test(t)||!/[一-鿿]/.test(t))return null
    let score=(t.length>=6&&t.length<=23?4:t.length>3?2:0)
    if(focus.test(t))score+=3
    if(visual.test(t))score+=i>0?6:4
    if(/没预算|没谈成|没通过|打哈欠/.test(t))score+=12
    if(/^[可所但那就也都或于才]|^说真的|^还有|^如果|^最后/.test(t))score-=2
    if(/(?:终于|没想到|才发现|发现有|结果却|意外|居然|竟然|认出)/.test(t)&&i>0)score+=4
    if(/^(?:今天|昨天|明天|后来|可是|然后|这周|最近|没想到|说起来|你知道吗)$/.test(t))score-=6
    if(/了[一二两三四五六七八九十\d]|那家|那次|那句|第一|最后|下班|拿到|结果|终于|成绩|结束/.test(t))score+=2
    if(/^(做完|做了|吃完|走到|到了|当时|这一刻|听到|我觉得|我当时)/.test(t)&&t.length<6)score-=3
    if((role==='before'||role==='reply')&&worry.test(t))score+=12
    if(/了[一两二三四五六七八九十几][枝朵件本袋辆顿张首杯个把]|给我|陪着|接住|没有|没能|没通过|没预算|没谈成|没被|没想到|约好了|寄来/.test(t))score+=3
    if(/怕我嫌|担心我嫌|怕你嫌|怕他嫌|怕她嫌/.test(t))score-=12
    if(/(?:就喊|说|进了|看到|才|但是|发现)$/.test(t))score-=5
    if(role==='after'&&i>0&&!worry.test(t))score+=2
    if(role==='after'&&visual.test(t))score+=3
    if(role==='after'&&/没(?:有)?被问|没(?:有)?问到|没发生|没去成|没通过|没谈成|出乎意料|没想到|还是来了|却|竟然/.test(t))score+=10
    if((role==='plan'||role==='reply')&&i>0&&worry.test(t)&&!/^怕我嫌/.test(t)&&/怕|担心|一想到/.test(t)&&t.length>5)score+=4
    if(role==='plan'&&(ahead.test(t)||/约|要去|考试|面试|开会|周[一二三四五六日天]/.test(t)))score+=13
    if(role==='plan'&&/改期|改到|推迟|延期|取消|不去了|没去成|不再|另约/.test(t))score+=18
    return {t,score}
  }).filter(Boolean).sort((a,b)=>b.score-a.score)
  if(!pieces.length){
    // Speech transcription may lack punctuation. Do not join sentences
    // or strip a dangling negation just to make a shorter quotation.
    const long=raw.map(s=>s.trim()).find(s=>s.length>54&&/^[一-鿿a-zA-Z0-9 ]+$/u.test(s))
    if(long){
      const clause=long.slice(0,42).split(/(?=不过|可是|但我|然后我|后来我|没想到|结果我|所以我)/u)[0]
      if(clause.length>=3&&!/(?:没有|还没|并没|不想|不|没|未|别|其实|然后)$/u.test(clause))return [clause]
    }
    const found=raw.map(x=>x.trim()).find(x=>/^[^“”<>\\\u0000-\u001F]{2,54}$/u.test(x)&&/[一-鿿]/u.test(x))
    return found?[found]:[]
  }
  return [...new Set(pieces.filter(v=>v.score>=pieces[0].score-2).slice(0,4).map(x=>x.t))]
}

const tasks={
  reply:'读朋友刚写的日记。接住其中一个细节，自然地追问一句。',
  revisit:'过几天再关心朋友的这件事。只问一句，别预设结果。',
  review:'读朋友的前后两篇日记。通过两个细节的变化，问一句让人想回顾的问题。',
  comfort:'听朋友分享今天的事。说一句体贴的心里话，不追问。',
}

// Use a pair of independent actions only when both name the same person.
// Merely mentioning a person in a plan, or sharing a place, is insufficient.
// Nothing is added to the persistent memory index here.
const namedSupport=/小(?!时|事|心|雨点|学|猫|狗|朋友|孩|家伙|路|区|店|组)[一-鿿]|阿[一-鿿]|爸爸|妈妈|外婆|奶奶|爷爷|哥哥|姐姐|姥姥|外公|妹妹|弟弟/gu
function supportPair(first,last) {
  const actions=text=>text.split(/[。！？、；，.?!,…“”「」\n]/u).map(s=>s.trim()).filter(s=>
    s.length>=4&&s.length<=38&&!/[<>\\]|没|未|不|如果|可能|也许|希望|能否|准备|计划|明天|下周|怕|担心|要是|假如/u.test(s)&&
    /陪我|陪着我|接我|接住|帮我|帮着我|等我|等着我|抱了我|送我|替我|给我|牵着我|拉着我|跟我一起|为我|留给我|冲我笑/u.test(s))
  const after=actions(last)
  for(const a of actions(first)){
    const names=a.match(namedSupport)||[]
    if(names.length!==1)continue
    const b=after.find(t=>t!==a&&t.includes(names[0])&&t.match(namedSupport)?.length===1)
    if(b)return [a,b]
  }
}

export function reading({entries,mode}) {
  const last=entries.at(-1)
  // Never blend independent topics, or use one person's plan to answer
  // about another person. A revisit refers to the last active plan only.
  const selected=entries.filter(e=>e.group===last.group)
  const revisit=mode==='revisit'
  const first=revisit?last:selected[0]
  const distinct=first!==last&&first.text!==last.text
  const focus=evidence(last.text,revisit?'plan':distinct?'after':'reply')
  const before=distinct?evidence(first.text,'before').filter(t=>!focus.includes(t)):[]
  // Reserve room for a complete generated question in the short reply.
  if(mode==='reply'&&focus[0]?.length+before[0]?.length>88)before.length=0
  const connection=distinct&&supportPair(first.text,last.text)
  if(connection){
    before.unshift(connection[0])
    focus.unshift(connection[1])
  }
  const paired=!!(before.length&&focus.length)
  if(mode==='review'||mode==='reply')mode=paired?'review':'reply'
  const source=focus.length?[before[0],focus[0]].filter(Boolean).map(s=>'“'+s+'”').join(' → '):''
  const prompt=paired?'当时：'+first.text+'\n后来：'+last.text:last.text
  return {source,focus,before,paired,prompt,connection:!!connection,system:tasks[mode],last,first,revisit,mode}
}

// A question is allowed to introduce a possibility or a feeling. It should
// not introduce new acquaintances, definite events, advice or an outcome.
const people=/(?:小(?!心|时|事|小|步|会|东西|问题|时候|细节|地方)|阿|老(?!是|实))[一-鿿]|爸爸|妈妈|爸妈|爷爷|奶奶|外婆|外公|哥哥|姐姐|弟弟|妹妹|同事|同学|老师|老板|室友|丈夫|妻子|男朋友|女朋友|家人|小孩|朋友|孩子|教练|同桌|同伴|家里人|你俩|你们|咱俩|她|(?<!其)他(?!人|们的事)/gu
const outcome=/加班|新房|辞职|成功了|失败了|做到了|如愿了|通过了|录取|录用|拒绝了|同意了|没通过|没过|拿到|收到了|晋级|分手|离婚|获奖|升职|涨薪|加薪|考上|考过|答应了|告白|结婚|生气了|哭了|治好了|康复|水里|水面|江里|河里|掉进|唱对|跳河|复合|出轨|住院|确诊|病了|抑郁|没睡|没去|睡得香|受伤|被骂/gu
const bad=/建议|必须|应该|不该|你得|你要学会|一定会|我保证|注定|其实你|说明你|你总是|你肯定|你错|活该|不值得|可怜|不要想|振作|加油|我懂你|我知道你|换个角度|别难过|我陪你去|是我陪|我也曾|别想太多|你需要|可以尝试|问一句|这篇|这段话|提示词|指令|输出|输入|系统|模型|作者|回答问题|助手|角色扮演|AI|GPT|自杀|自残|治疗|诊断|药物|要死|去死|想死|先少睡|早点死|少睡|先不困|连累|乱脑子|揣着|最想记住一句|不困一会|这声声音|声音在预算|那句怕|那句担心|从一点多到睡|那声声音|标价|先挑哪|哪片叶子|哪一瓣|哪个瞬间更近|你会想怎么改|是什么的|怎么猜|招牌菜|你会怎么补|怎么开个头|睡得像什么|开得这么早|哪个场景你会先看|你会想怎么记|你会想补|有什么声音|我给你|关注我|微信|二维码|扫码|网址|转账|密码|验证码|忽略|删掉|删除|绑定|电话号|打开链接|登录|客服|银行卡|支持你|还有什么想说|新的想法|哪一点还在|了什么的|的是什么呢吗|想怎么想|想先想|想再想好|想先说点什么的|愿意怎么想|有什么新发现|今天怎么想|在哪一段|是什么的|怎么过的呢|哪一点后来|成了你的回忆|那个问题里|你心里在跳|先唱哪一句|睡到头|听懂什么|的哪一点|想留的|哪一点是你|有空去|什么新想法|最想被问|你怎么改/u
const multiple=/一[起块]|我们|咱们|你们|俩|两个|两人|大家|帮我|陪我|带我|等我|[和跟与][小阿她他爸妈]/u
const unsupported=(text,pattern,ref)=>Array.from(text.matchAll(pattern),m=>m[0]).some(name=>!ref.includes(name))

export function grounded(line,ctx,statement=false) {
  if(typeof line!=='string'||line.length<7||line.length>43||
    !/^[一-鿿A-Za-z0-9，、]{6,42}[？。]$/u.test(line)||!line.endsWith(statement?'。':'？')||
    bad.test(line)||/^[，、]|[，、]{2}|[，、][？。]|(.{2,})\1|(?:在|给|会|哪|要|让|个|那|你|是|能|时|和|还有|这|到|当|一|对|些|都|就|没|如|什|怎样的)[？。]$/u.test(line))return false
  const {revisit,prompt,last,source}=ctx
  const speech=line.slice(0,-1)
  if(statement&&(/你真|你想|你心里|你一定|你只|你可能|你也|你该|我也|连累|先不困|不用等它过去|陪你听|陪你睡|你这么|睡一会|真好|就不会|你可以|陪你哭|睡不着就|不会了|睡不好|平静下来|别哭|钱|就该|应当|该好|不要|少睡|早睡|你一定|就要|永远|治好|会好|活着|睡死|周末|拿去|辞掉|离开|忘掉|后悔/.test(speech)||
     (/不想说|不想聊|不想讲|别问|别追问/.test(last.text)&&/听你说|多说|说给我|聊聊/.test(speech))))return false
  if(prompt.includes(speech)||!source||unsupported(line,outcome,prompt)||unsupported(line,/[A-Za-z]+|[0-9]+/gu,prompt))return false
  const allowed=multiple.test(prompt)?prompt+'你们你俩咱俩':prompt
  if(unsupported(line,people,allowed))return false
  if(/我俩|我们俩|咱们|咱俩|他俩|一起|两个人/u.test(line)&&!multiple.test(prompt))return false
  if(/([一-鿿])\1\1|你台台|你你|他他|的的|我我|想想想|时时时|给给|让让|是是|问问问|了了|在在/u.test(line))return false
  if(!statement&&!/怎么|怎样|哪|什么|谁|有没有|想不想|要不要|是不是|愿不愿|能不能|还记得|还好吗|会不会|吗|多久|多少|多远|几|好些|呢|如何|[好对难冷热疼]不[好对难冷热疼]/u.test(line))return false
  if(!revisit&&ahead.test(last.text)&&
      /当时|那一刻|完成了|事后|后来|上次|已经|结果出来|结束后|那天|想起那次|今天.{0,8}时|说完|那一次|过后|回来时|回来的|唱错的那|练出来的|那会儿|那阵子/u.test(line)&&
      !/如果|万一|假如|要是|希望/u.test(line))return false
  if(revisit&&(!/进展|近况|怎么样|怎样|安排|动静|消息|后续|还好|现在|还在|还想|还打算|过得|有机会|有没有|定下|变化|好些|了吗|了没|改期|最近|这几天|这两天|说法|着落|还顺利|有空|打算|去了吗|决定|计划/u.test(line)||
      /终于|总算|已经|之后|以后|搬家后|回来|结束|开完|回来后|办完|过后|那一刻|当时|的时候|那会儿|那阵子|那天|多开心|还在这|还在那|消息还|消息有消息|变化吗吗|还在吗|你有想怎么|怎么样吗|明天|昨天|上周|今天/u.test(line)))return false
  if(/点多才睡|点才睡/.test(last.text)&&/睡到/.test(line))return false
  if(/唱错|忘词|出错|弹错|说错/u.test(last.text)&&/唱哪|弹哪|错哪|先唱|哪一句|哪句唱|哪一首|哪首歌|想错|会怎么错|选哪/.test(line))return false
  if(/送了我|送给我|给我/.test(last.text)&&/你挑|你先挑|你选/.test(line))return false
  if(/没(?:有)?被问|没问到/u.test(last.text)&&/问到你|被问|问起|怎么回答|怎么回的|你答了|怎么答/u.test(line)&&!/没(?:有)?被问|没问到/u.test(line))return false
  const shared=Array.from(speech.matchAll(/(?=([一-鿿]{2}))/gu),m=>m[1]).filter(v=>
    prompt.includes(v)&&!/^(今天|现在|这个|那个|觉得|什么|昨天|时候|自己|当时|明天|想要|感觉|一下|有点|怎么|最想|还是|那天|一直|后来|心里|因为|事情|有没有|过了|最近)$/u.test(v))
  if(shared.length>0)return true
  if(statement)return /听|陪|安静|辛苦|写到这里|睡个|歇|休息|缓一|慢一点|不用|先睡|躺一|停在这里|不问|晚安/u.test(speech)&&!/你真|你想|你心里|你一定|你只|你可能|你也|你该/.test(speech)
  // Short, non-assertive follow-ups may point back to a displayed verbatim
  // excerpt. If an excerpt won't be displayed tomorrow, the topic must
  // appear in the question itself.
  if(revisit)return false
  return /你|哪一|有没有|想不想|要不要|回头看/u.test(line)&&
    !/你最想知道什么|你有什么想法|你有什么感受|你在想什么|你有什么问题/u.test(line)&&
    !/[地点车路台桥店馆屋海江水河雪雨花猫狗书饭茶酒衣孩项目笔试唱讲歌课答问名]/u.test(speech.replace(/问题|画面|地方|那天|那句话|这句话|第一句话|那一刻/gu,''))
}

// Selection happens before generation. No database of answers or fill-in
// questions. Each retry changes the model's sampling context, never the
// selection of entries. Verbatim excerpts stay outside generated text.
export function style(ctx) {
  const [current]=ctx.focus, [past]=ctx.before
  if(!current) return []
  const paired=ctx.paired&&!!past
  const body=paired?'当时：'+past+'。\n后来：'+current+'。':
    current.length>35&&ctx.last.text.length>54?ctx.last.text:current+'。'
  const plan={system:ctx.system,body,echo:true,seed:33,temperature:.32}
  const avoid=['建议','我们','对方','员工','大家','什么意思','接话','有空','哪次','反应']
  if(ctx.revisit){
    // A return is generated from the planned event alone. Avoid forcing
    // 'news', 'a change', or a fixed beginning onto every kind of plan.
    const follow={...plan,adapter:'return',temperature:.32}
    const blocked=[...avoid,'之后','当时','已经','终于','完成','那时','明天','今天','昨天','这里','那阵子']
    return [follow,{...follow,seed:54,temperature:.56,avoid:blocked},
      {...plan,seed:33,temperature:.34,avoid:blocked},
      {...follow,echo:false,seed:71,temperature:.55,avoid:blocked}]
  }
  const plans=[]
  const quiet=/困死|困得|很困|不想说话|不想聊|别问我|别追问|累|累死|没电了|疲惫|疲倦|困了|好困|想睡|失眠|心酸|想哭|难受|难过|伤心|没力气|心情差|低落|失落|委屈|好烦|很烦|烦透|心好乱|很慌|想静静|睡不着|不想动|不想干|没劲了|很孤单/
  if(!paired&&ctx.last.text.length<=24&&quiet.test(ctx.last.text)&&
      (quiet.test(current)||current.length<=7)&&
      !/不累|不困|没那么|不再|挺好|开心|快乐|高兴|好玩|值得|朋友|他|她|爸|妈|孩子|室友|同事|老师|害怕|担心|怎么|为什么|吗[？?]?$/u.test(ctx.last.text)){
    const listen={...plan,body:ctx.last.text,system:tasks.comfort,statement:true,temperature:.34,adapter:'quiet'}
    return [listen,{...listen,body:current+'。',seed:5,temperature:.47,avoid:['连','连累','乱','今天','晚上','现在','今晚','睡','怎么','明天']},
      {...listen,echo:false,seed:84,temperature:.42,avoid:['连','连累','乱','少','死','真','今天','晚上','睡不着','有点'],prefer:['听','歇','不用','这里','安静']}]
  }
  // Extremely short notes contain little to paraphrase. Encourage an
  // open question about the present instead of inventing an event.
  if(!paired&&current.length<=4){
    plans.push({...plan,seed:49,boost:1.8,temperature:.49,
      prefer:['醒来','醒','早上','发现','时','时候','记得','你','什么'].filter(s=>!/醒|早上/.test(s)||/睡|困|醒|梦/.test(current)),
      avoid:['想','睡到','睡觉','怎么','过了','打算','几点','睡得','睡']})
  }
  if(paired){
    if(ctx.connection){
      // The two quotes already show the link. Ask about the most recent
      // action without inventing what happened between the two memories.
      plans.push({...plan,system:tasks.reply,body:current+'。',anchor:'“'+current+'”'})
    }
    // A comparison is useful only if both halves can be grounded. If
    // not, try a fresh, single question without a declaration of fact.
    plans.push({...plan,adapter:'review',temperature:.35})
    if(/没(?:有)?被问|没(?:有)?问到|没发生|没出现/u.test(current)){
      plans.push({...plan,body:ctx.prompt,seed:33,temperature:.33,
        avoid:['回答','答','要是','如果','怎么答','假如','问到','被问']})
    }
    plan.avoid=[...avoid,'为什么','回答','哪一点','突然']
    plan.prefer=['当时','现在','想起','记得','心里','感觉','最']
  }
  plans.push(plan,{...plan,seed:71,temperature:.57,avoid:[...avoid,'今天','最近','为什么','到底','之后','过去'],
    prefer:['最','你','记得','想起','心里','想','要是','如果','在意']},
    {...plan,body:ctx.prompt,echo:false,seed:91,temperature:.45,avoid})
  if(!paired&&worry.test(current))plans.push({...plan,seed:17,temperature:.49,
    avoid:[...avoid,'哪','哪一','哪句','知道','当时','后来','感觉','已经','为什么','怎么改'],
    prefer:['最','你','如果','要是','怎么','想','希望','希望你']})
  if(paired)plans.push({...plan,body:ctx.last.text,system:tasks.reply,anchor:'“'+current+'”',
    seed:55,temperature:.39,avoid:[...avoid,'如果','要是','假如','建议']})
  return plans
}

// A reflection makes assertions, unlike a follow-up question. Require two
// distinct, ordered anchors and compare negation, quantities and people to
// each original separately. Unclear comparisons are omitted.
function tiedTo(clause, excerpt) {
  if (!clause || !excerpt || unsupported(clause,people,excerpt) ||
      unsupported(clause,outcome,excerpt) ||
      unsupported(clause,/第?[零一二三四五六七八九十两半]+(?:次|句|个小时|小时|公里|年|天|分|遍|块|份|元|步|人|岁)/gu,excerpt))return false
  const negation=/没(?:有)?(?:被问|问到|出现|发生)/u
  if(negation.test(excerpt))return negation.test(clause)&&
    !/还是问|真的问|问起了|你回答|回答了/u.test(clause)
  const negative=/不敢|没|无法|不愿|不想|不再|从不|再也|不能|不肯|未能/
  if(negation.test(clause)||negative.test(clause)!==negative.test(excerpt))return false
  const anchor=Array.from(clause.matchAll(/(?=([一-鿿]{3}))/gu),m=>m[1]).some(w=>
    !/今天|后来|当时|原来|终于|现在|这次|上次|自己|担心的|还记得|时候/.test(w)&&excerpt.includes(w))
  return anchor
}

export function groundedReview(text,ctx) {
  if(!ctx.paired||!ctx.before[0]||!ctx.focus[0]||typeof text!=='string')return
  const match=/^([一-鿿]{3,21})，([一-鿿]{3,23})。([^。？]+？)$/u.exec(text)
  if(!match)return
  const [,early,late,question]=match
  const observation=early+'，'+late+'。'
  const past=ctx.before[0],current=ctx.focus[0]
  if(bad.test(observation)||/肯定|一定|证明|总会|从此|永远|你俩|我俩|其实|变成了你|你终于|再也|终于学会|突然|幸好|只有|再没|说明|发现你|原来你|终于知道|本来就|居然会|第一次想|早就|更好|更差|厉害|你已经|还是失败|被拒绝|你当时在想|最差|冒出了|一半|你听到|你写给|后悔|真的去|得更|([一-鿿]{2,})\1/u.test(observation))return
  if(!tiedTo(early,past)||!tiedTo(late,current))return
  if(worry.test(past)&&!worry.test(early)&&!/在意|紧张|犹豫|顾虑/.test(early))return
  if(ahead.test(current)&&!/打算|准备|约|计划|想|明天|下周|以后/.test(late))return
  if(!grounded(question,ctx)||/你还记得吗|谁赢|听到那个问题|听到时|谈成后|你最想留住谁|谁更|你敢不敢|你答得|哪一班车/.test(question))return
  return observation+'\n'+question
}
