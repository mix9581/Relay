export const serviceDockStyle = `
:host {
  all: initial; pointer-events: none; color-scheme: light; direction: ltr;
}
* { box-sizing: border-box }
:host > div {
  color: #162a45; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased; text-align: left; overflow-wrap: anywhere;
}
button, select {
  border: 0; background: transparent; padding: 0; margin: 0; color: inherit; font: inherit; cursor: pointer;
}
button {
  display: flex; align-items: center; justify-content: center; gap: 8px; border-radius: 10px;
  transition: background-color .14s, box-shadow .14s;
}
button:focus-visible, select:focus-visible { outline: 3px solid #0a66e6; outline-offset: 2px }
button:hover:enabled { background: #f1f6ff }
button:active:enabled { background: #e4eeff }
button:disabled, select:disabled { cursor: progress; opacity: .6 }
svg { flex: none; pointer-events: none }
.launcher, section { position: fixed; pointer-events: auto }
.launcher {
  border-radius: 50%; background: #1664ed; color: white; cursor: grab; touch-action: none; user-select: none;
  box-shadow: inset 0 1px 1px #ffffff4d, 0 3px 8px #0933732b, 0 8px 18px #165dd733;
}
.launcher:hover:enabled { background: #0b55d7; box-shadow: 0 4px 16px #0947b64f }
.launcher:active:enabled { cursor: grabbing; background: #0845b1 }
.launcher:focus-visible { box-shadow: 0 0 0 3px white }
section {
  display: flex; flex-direction: column; background: #fff; border: 1px solid #dce5f2; border-radius: 18px;
  box-shadow: 0 10px 34px #0b29501f, 0 2px 8px #0b29500d; overflow: auto;
}
section, .items { overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #ced9e7 transparent }
header { flex: none; display: flex; align-items: flex-start; gap: 2px; padding: 14px 12px 9px 18px }
header div { flex: 1 }
h2 { margin: 2px 0 0; font-size: 16px; line-height: 24px; font-weight: 650 }
p { color: #55677e; font-size: 12px; margin: 4px 0 0 }
.icon { flex: none; color: #52667c; width: 30px; height: 30px; border-radius: 8px }
.notice {
  flex: none; display: flex; gap: 7px; align-items: flex-start; margin: 2px 14px 4px;
  padding: 9px 10px; font-size: 13px; border-radius: 9px; background: #edf4ff; color: #174fa5;
}
.notice svg { margin-top: 2px }
.notice.ok { color: #0b714f; background: #e9f9f3 }
.notice.error { color: #a82e35; background: #fff1f1 }
.draft { padding: 11px 12px; border-radius: 10px; background: #f4f7fc; margin: 2px 2px 12px; font-size: 13px }
.draft p { font-size: 13px; color: #2a4263; user-select: text; cursor: text }
.draft button { margin-top: 8px; color: #1659c4; font-weight: 550; min-height: 26px }
.spin { animation: turn 1s linear infinite }
@keyframes turn { to { transform: rotate(360deg) } }
.items { overflow: auto; min-height: 54px; padding: 5px 12px 9px }
label { display: flex; align-items: center; gap: 6px; padding: 0 6px 11px; font-size: 13px; color: #52667c }
select {
  margin-left: auto; min-width: 0; max-width: 70%; padding: 5px 7px; line-height: 20px;
  border: 1px solid #d7e1ef; border-radius: 8px; color: #162a45; background: #fff;
}
.action { min-height: 42px; width: 100%; text-align: left; padding: 10px 12px; font-weight: 550 }
.action span { flex: 1; min-width: 0 }
.action svg:last-child { color: #6a7d95 }
small { display: block; margin-top: 2px; font-size: 12px; font-weight: 400; color: #576b84 }
.primary { background: #125ee4; color: white; padding: 12px 14px; margin-bottom: 4px }
.primary small { color: #eef5ff }
.primary svg:last-child, .support svg:last-child { color: inherit }
.primary:hover:enabled { background: #0b51ca }
.primary:active:enabled { background: #0842aa }
.more { width: 100%; min-height: 36px; color: #245ba9; font-size: 13px; gap: 4px }
.more[aria-expanded="true"] svg { transform: rotate(180deg) }
footer { flex: none; border-top: 1px solid #e6edf5; padding: 6px 12px; background: #f8faff }
.support { color: #184eac }
.restore {
  position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%); width: max-content;
  max-width: calc(100vw - 24px); padding: 10px 16px; font-size: 13px; color: white; background: #193254;
  border-radius: 10px; pointer-events: none; animation: dismiss 3s forwards;
}
@keyframes dismiss { 0%, 90% { opacity: 1 } 100% { opacity: 0; visibility: hidden } }
@media (prefers-reduced-motion: reduce) {
  button { transition: none }
  .spin { animation: none }
  .restore { animation-timing-function: step-end }
}
`
