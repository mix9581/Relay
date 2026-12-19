import { ArrowLeftRight, ArrowUpRight, Check, Monitor, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { busy, type Common, type Translate, Toggle, temporaryPractice } from './Common.js'
import type { Settings, UiState } from '../shared/protocol.js'

export function visionAccessHint(s:UiState,t:Translate) {
  if(!s.settings.remote)return t('请先允许 Codex 理解页面。','Allow Codex to read this site first.')
  const model=s.settings.model||s.models[0]
  if(!model||!s.models.includes(model)||!s.imageModels)return t('请先核对模型是否支持图片。','Check that the model supports images first.')
  if(!s.imageModels.includes(model))return t('当前模型仅支持文字。请改选支持图片的模型。','The current model supports text only. Select an image-capable model.')
  if(s.canCapture===false){
    const shortcut=/Mac/i.test(navigator.platform)?'⌥ Shift R':'Alt Shift R'
    return t('请先按 '+shortcut+' 或点工具栏的 Relay 图标，再开启本页的视觉理解。','Press '+shortcut+' or click Relay in the toolbar before allowing screen analysis here.')
  }
}

export function Consent({s,t,send,mini=false}:Common&{mini?:boolean}) {
  const active=busy(s)||!s.connected
  const {remote,vision}=s.settings
  const blocked=visionAccessHint(s,t)
  return <div className="consent">
    <div className="line-permission">
      <span><b>{temporaryPractice(s)?t('保留网站访问权限（可选）','Keep site access (optional)'):s.canLearn?t('已允许本站练习','Site practice enabled'):t('在本站练习','Practice on this site')}</b>
        <small>{temporaryPractice(s)?t('只学习一次可以跳过这一步。','Skip this for a one-time lesson.'):t('每次练习都用临时浏览器，不带入你的登录状态。只练习公开功能。','Each trial uses a fresh browser without your sign-ins. Only public tasks are supported.')}</small>
      </span>
      {mini&&s.canLearn?<span className="done" aria-hidden="true"><Check/></span>:
        <button className="button mini" disabled={active} onClick={()=>send({kind:'permission'})}>
          {s.canLearn?t('管理权限','Manage'):t('允许访问','Allow')}<ArrowUpRight size={13}/>
        </button>}
    </div>
    <Toggle label={t('允许 Codex 理解页面','Use Codex for this site')} value={remote}
      body={busy(s)&&remote?t('关闭后，本站正在进行的任务会停止，文字和视觉授权都会撤销。','Turning this off stops tasks on this site and revokes both text and screen access.'):
        t('允许将必要的脱敏页面文字、问题、确认的操作条件和结果片段交给 Codex。本站设置会保留，可随时关闭。','Share necessary redacted text, questions, approved inputs and result excerpts with Codex. Saved for this site until turned off.')}
      toggle={enabled=>{if(!enabled||!active)send({kind:'configure',settings:enabled?{remote:true}:{remote:false,vision:false,mode:'semantic'}})}} disabled={!s.connected||busy(s)&&!remote}/>
    {!mini&&<Toggle label={t('允许视觉理解','Allow screen analysis')} value={vision} disabled={active||!remote||(!vision&&!!blocked)}
      body={blocked??t('允许发送遮挡后的页面截图。敏感页面请保持关闭。','Allow masked page images to be sent. Leave off on sensitive pages.')}
      toggle={on=>send({kind:'configure',settings:on?{vision:on}:{vision:false,mode:'semantic'}})}/>}
  </div>
}
export function Preferences({s,t,send,left,move,manage}: Common&{ left:boolean; move:()=>void;manage?:()=>void }) {
  const disabled=busy(s)||!s.connected
  const configure=(settings:Partial<Settings>)=>send({kind:'configure',settings})
  const v=s.settings
  const models=[...new Set([...(v.model?[v.model]:[]),...s.models])]
  const supportsImage=(model:string)=>!!s.imageModels?.includes(model)
  const textOnly=(model:string)=>!!s.imageModels&&s.models.includes(model)&&!supportsImage(model)
  return <div className="prefs stack">
    <section>
      <h3 className="eyebrow"><ShieldCheck/>{t('页面与隐私','Page & privacy')}</h3>
      {s.activityEnabled!==undefined&&manage&&<div className="field-inline">
        <b>{t('本站记忆','Site memory')} · {s.activityEnabled?t('开','On'):t('关','Off')}</b>
        <button className="button mini" disabled={disabled} onClick={manage}>{t('管理本站记忆','Manage site memory')}</button>
      </div>}
      <Consent s={s} t={t} send={send}/>
      <p className="fine">{t('在「管理权限」里可设置下次访问本站时显示悬浮入口。','Choose Manage to show the launcher on your next visit.')}</p>
      <p className="fine">{t('技能保存在本机。请勿在助手中填写密码、验证码或付款信息。','Skills stay on this device. Keep passwords, login codes and payment data out of Relay.')}</p>
    </section>
    <section>
      <h3 className="eyebrow"><Monitor/>{t('使用偏好','Preferences')}</h3>
      <div className="field-inline">
        <b>{t('助手语言','Language')}</b>
        <div className="segment" role="group" aria-label={t('助手语言','Language')}>
          {(['zh','en'] as const).map(lang=><button key={lang} disabled={disabled} aria-pressed={v.language===lang}
            onClick={()=>configure({language:lang})}>{lang==='zh'?'中文':'English'}</button>)}
        </div>
      </div>
      <Toggle label={t('大字显示','Large text')} value={v.large} toggle={large=>configure({large})} disabled={disabled}/>
      <Toggle label={t('卡住时轻提示','Offer help if I get stuck')} value={v.hints} toggle={hints=>configure({hints})}
        body={t('遇到反复操作才提示，忽略后本次不再打扰。','Only after repeated actions. Dismiss to silence for this task.')} disabled={disabled}/>
      <div className="field-inline">
        <b>{t('面板位置','Panel position')}</b>
        <button className="button mini" onClick={move}><ArrowLeftRight/>{left?t('移到右边','Move right'):t('移到左边','Move left')}</button>
      </div>
    </section>
    <section className="engines">
      <h3 className="eyebrow"><SlidersHorizontal/>{t('本机能力','Local controls')}</h3>
      {s.modelStatus&&<p className="fine">{s.modelStatus}</p>}
      <label>{t('推理模型','Model')}
        <select value={v.model} disabled={disabled||!models.length} onChange={event=>configure({model:event.currentTarget.value})}>
          <option value="" disabled={v.vision&&!supportsImage(s.models[0])}>{t('自动选择','Automatic')}</option>
          {models.map(model=><option key={model} value={model} disabled={v.vision&&!supportsImage(model)}>
            {model}{textOnly(model)&&t(' · 仅文字',' · Text only')}
          </option>)}
        </select>
        {v.vision&&models.some(textOnly)&&<small>{t('切换到仅文字模型前，请先关闭视觉理解。','Turn off screen analysis before switching to a text-only model.')}</small>}
      </label>
      <label>{t('操作方式','Interaction')}
        <select value={v.mode} disabled={disabled}
          onChange={event=>configure({mode:event.currentTarget.value==='visual'?'visual':'semantic'})}>
          <option value="semantic">{t('识别页面控件','Page controls')}</option>
          <option value="visual" disabled={!v.remote||!v.vision||!supportsImage(v.model||s.models[0])||s.canCapture===false}>{t('视觉定位','Visual targeting')}</option>
        </select>
        {!v.vision&&<small>{t('视觉定位需先允许视觉理解。','Allow screen analysis to use visual targeting.')}</small>}
      </label>
      <div className="field-inline">
        <b>{t('并行 Agent 数','Parallel agents')}</b>
        <div className="segment" role="group" aria-label={t('并行 Agent 数','Parallel agents')}>
          {[1,2,3,4].map(n=><button key={n} disabled={disabled} aria-pressed={v.parallel===n}
            onClick={()=>configure({parallel:n})}>{n}</button>)}
        </div>
      </div>
      <label>{t('分工方式','Task assignment')}
        <select value={v.scheduler} disabled={disabled}
          onChange={event=>configure({scheduler:event.currentTarget.value==='partition'?'partition':'queue'})}>
          <option value="queue">{t('自动领取任务','Shared queue')}</option>
          <option value="partition">{t('按区域分工','Assigned areas')}</option>
        </select>
      </label>
      {busy(s)&&<p>{t('当前任务结束后可调整操作方式与模型。','Change models and interaction after this task ends.')}</p>}
    </section>
  </div>
}
