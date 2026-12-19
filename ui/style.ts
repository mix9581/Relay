import {insightStyle} from './insight-style.js'
export const css = insightStyle + `
.relay .focus-offer{display:grid;gap:7px;margin-top:10px;padding-top:10px;border-top:1px solid #cdddf8}
.relay .focus-offer small{font-size:var(--small);line-height:1.5;color:var(--dim)}
.relay .focus-offer:first-child{margin-top:0;padding-top:0;border-top:none}
.relay .focus-offer .button{width:100%;justify-content:center}
.relay{
  --ink:#172b4b;--dim:#546780;--light:#697990;
  --blue:#1c54dc;--hover:#1246c8;--tint:#edf3ff;--line:#e3e9f2;
  --green:#047763;--amber:#985716;--red:#b32c40;
  --small:12px;--body:14px;--label:13px;--title:20px;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC","Microsoft Yahei",Arial,sans-serif;
  font:400 var(--body)/1.5 var(--sans);position:fixed;display:flex;flex-direction:column;align-items:stretch;
  direction:ltr;unicode-bidi:isolate;writing-mode:horizontal-tb;text-align:left;text-indent:0;letter-spacing:0;
  overflow-wrap:anywhere;word-break:normal;white-space:normal;pointer-events:auto;color:var(--ink);background:#fff;
  box-shadow:0 18px 60px -12px #0e295c30,0 3px 15px #17345112,0 0 0 1px #20305218;
  border-radius:20px;isolation:isolate;overscroll-behavior:contain;-webkit-text-size-adjust:100%;text-size-adjust:100%;
  font-synthesis:weight;-webkit-font-smoothing:antialiased;
}
.relay.large{--small:15px;--body:18px;--label:17px;--title:22px}
*,*::before,*::after{box-sizing:border-box;min-width:0}
:where(h2,h3,p,b,span,i,button,select,textarea,input,section,header,footer,details,summary,ol,li,pre,label,strong){margin:0;padding:0;border:0}
b,strong,h2,h3{color:var(--ink);font-weight:625;letter-spacing:-.01em;line-height:1.42}
h2{font-size:var(--title);letter-spacing:-.025em;font-weight:660}
h3{font-size:var(--body)}
p{line-height:1.62;color:var(--dim);white-space:pre-wrap}
small,.fine{display:block;color:var(--dim);font-size:var(--small);line-height:1.55;font-weight:400}
svg{display:block;flex:none;pointer-events:none}
svg.lucide{width:17px;height:17px;stroke-width:1.85}
.large svg.lucide{width:19px;height:19px}
button,select,input,textarea{font:inherit;color:inherit;border:0;appearance:none;background:none}
button,summary,select{cursor:pointer}
button{display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .16s,color .16s,box-shadow .16s;border-radius:8px;overflow-wrap:anywhere}
button:disabled,select:disabled,input:disabled{opacity:.54;cursor:not-allowed}
:focus-visible{outline:3px solid #4a83ff;outline-offset:2px}
:where(button,summary):active:not(:disabled){filter:brightness(.94)}
::selection{background:#c2d8ff;color:#0b3380}
::placeholder{color:#667995}
button.icon{height:32px;width:32px;flex:none;gap:0;color:var(--dim)}
button.icon:hover:not(:disabled),.icon[aria-pressed=true]{background:var(--tint);color:var(--blue)}
button.button{min-height:40px;line-height:1.35;border-radius:11px;background:#fff;color:#194ec8;font-weight:580;
  border:1px solid #cedaef;padding:9px 13px;gap:7px;font-size:var(--body)}
.button:hover:not(:disabled){background:#edf3ff;border-color:#b0c7fa}
button.primary{background:var(--blue);color:#fff;border-color:transparent;box-shadow:0 2px 4px #1841b617}
button.primary:disabled{background:#bacbf0;color:#234286;opacity:1;box-shadow:none}
button.primary:hover:not(:disabled){background:var(--hover);border-color:transparent}
button.mini{min-height:32px;border-radius:8px;padding:6px 10px;font-size:var(--small);flex:none;gap:4px}
button.mini svg.lucide,.link svg.lucide,.fine-print svg.lucide,.learn-cta small svg.lucide{width:14px;height:14px}
button.danger{color:var(--red);border-color:#f3cfd5}
button.danger:hover:not(:disabled){background:#fff3f3;border-color:#efb3ba;color:#a61d37}
button.link{color:#184fcf;min-height:26px;gap:5px;font-weight:510;font-size:var(--label);align-self:flex-start}
button.link.muted{color:var(--dim)}
button.link:hover:not(:disabled){text-decoration:underline;text-underline-offset:3px}
.stack{display:flex;flex-direction:column;align-items:stretch;gap:14px}
.row,.field-inline,.line-permission,.toggle,.fine-print{display:flex;align-items:center;justify-content:space-between;gap:10px}
.row>*{min-width:0}
.actions{display:flex;align-items:stretch;gap:8px;flex-wrap:wrap}
.actions button{flex:1 0 auto}
.actions button:only-child{flex:1}
.panel{display:flex;flex-direction:column;min-height:0;max-height:inherit}
header{flex:none;display:flex;align-items:center;padding:12px 13px 12px 17px;gap:8px;border-bottom:1px solid var(--line);min-height:56px}
header strong{font-size:calc(var(--body) + 2px);font-weight:680;letter-spacing:-.025em}
header .connection{width:7px;height:7px;border-radius:8px;background:#94a2b9;flex:none}
header .connection.connected{background:#10a78a;box-shadow:0 0 0 3px #e6f7f4}
header .tools{display:flex;align-items:center;gap:2px;margin-left:auto}
header button.icon svg.lucide{width:18px;height:18px}
header>button:first-child{margin-left:-6px}
.aa{font-weight:600;letter-spacing:-.05em;font-size:15px}
.scroll{overflow-y:auto;overflow-x:hidden;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#d0dbea transparent}
.content{padding:15px 18px 18px}
.domain{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:var(--small);font-weight:500}
.domain>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.domain button.link{flex:none;margin-left:auto;font-size:var(--small);min-height:24px}
.domain svg.lucide{width:14px;height:14px}
footer{padding:7px 15px 12px;flex:none;box-shadow:0 -5px 10px -9px #1c386a2e}
.composer{border-radius:14px;border:1px solid #cad6e9;padding:7px 7px 7px 13px;display:flex;align-items:flex-end;
  gap:7px;background:#fbfcff;box-shadow:0 3px 10px #0b327905}
.composer:focus-within{border-color:#5687f7;box-shadow:0 0 0 3px #e8f0ff;background:#fff}
.composer textarea{width:100%;display:block;resize:none;outline:none;flex:1;line-height:1.5;min-height:33px;max-height:94px;
  padding:5px 0 4px;overflow-y:auto;field-sizing:content;scrollbar-width:thin}
.composer button.send{width:33px;height:33px;border-radius:10px;background:var(--blue);color:#fff;opacity:1}
.composer button.send:hover:not(:disabled){background:var(--hover);color:white}
.composer .send svg.lucide{width:19px;height:19px;stroke-width:2.2}
.composer button.send:disabled{background:#e9eff9;color:#7d91b2}
.fine-print{padding:7px 3px 0;font-weight:450;flex-wrap:wrap;row-gap:1px}
.fine-print span,.fine-print .link{color:var(--dim);font-size:var(--small);min-height:22px}
.fine-print button.link{flex:none;font-weight:500}
.note{padding:4px 2px 10px;font-size:var(--label);max-height:20vh;overflow-y:auto}
.hero{position:relative;overflow:hidden;border-radius:14px;min-height:106px;display:flex;flex-direction:column;
  justify-content:center;padding:18px 102px 18px 16px;gap:6px;color:var(--ink);background:linear-gradient(115deg,#f3f7ff 5%,#e8f1ff 85%,#e1ecff)}
.hero h2{font-size:var(--title);color:#143773}
.hero p{font-size:var(--label);color:#475e81;line-height:1.6}
.route-art{position:absolute;right:6px;top:50%;margin-top:-44px;color:#3e78f3}
.route-art svg.lucide{position:absolute;width:26px;height:26px;right:10px;bottom:14px;transform:rotate(10deg);color:var(--blue);stroke:#fff}
.learn-cta>button{width:100%;min-height:43px}
.access-note{color:#234286;margin-bottom:8px;font-size:var(--label);font-weight:510}
.learn-cta>button svg:last-child{margin-left:3px}
.learn-cta small{margin-top:9px;display:flex;justify-content:center;align-items:center;gap:5px;text-align:center}
.learn-cta small svg{color:#32736b}
.consent{display:flex;flex-direction:column;gap:0}
.toggle,.line-permission,.field-inline{padding:12px 0;border-bottom:1px solid #ebf0f7}
.consent .toggle:last-child{border:0;padding-bottom:2px}
.start .consent .line-permission{padding-top:0}
.toggle:not(:has(input:disabled)){cursor:pointer}
.toggle>span:first-child,.line-permission>span:first-child{flex:1}
.toggle small,.line-permission small,.fields small{margin-top:3px}
.done{display:inline-flex;align-items:center;color:var(--green);gap:4px;font-size:var(--label);font-weight:540}
.toggle input{position:relative;display:block;width:38px;height:23px;border-radius:20px;background:#a2afc3;flex:none;
  padding:0;border:none;transition:background .15s;cursor:pointer}
.toggle input::before{content:"";display:block;width:17px;height:17px;border-radius:50%;position:absolute;top:3px;left:3px;
  background:#fff;box-shadow:0 1px 4px #162b5433;transition:transform .18s}
.toggle input:checked{background:var(--blue)}
.toggle input:checked::before{transform:translateX(15px)}
.offline{align-items:flex-start;padding:3px 2px 5px}
.offline button{width:100%}
.response{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:12px;background:var(--tint);font-size:var(--label)}
.response p{color:#254a86}
.response p+p{margin-top:4px}
.response>svg{color:var(--blue);margin-top:2px}
.response .link{margin-top:4px}
.response>div{flex:1}
.explanation summary,.other-skills summary{color:#254a86;font-size:var(--label);font-weight:530;padding:5px 0}
.explanation p{margin:3px 0 4px}
.other-skills[open] summary{margin-bottom:8px}
.warning,.warning b,.warning p,.warning>svg{color:var(--amber)}
.warning{background:#fff6e9}
.box{display:flex;flex-direction:column;align-items:stretch;gap:9px;padding:14px;border:1px solid var(--line);border-radius:14px}
pre{font:500 var(--label)/1.65 var(--sans);white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 12px;max-height:200px;
  color:var(--ink);background:#fff;border:1px solid #dce6f2;border-radius:10px;overflow-y:auto;overscroll-behavior:contain}
.receipt{background:#edf9f6;border-color:#d2eee8}
.receipt h3,.eyebrow{display:flex;align-items:center;gap:7px;color:var(--green)}
.receipt p,.handoff p{font-size:var(--label)}
.receipt .actions .button{flex:1 1 max-content}
.receipt-input{display:flex;flex-wrap:wrap;font-size:var(--label);gap:3px 13px;color:#405674}
.receipt-input strong{color:#163a55;overflow-wrap:anywhere}
.receipt small[role=alert]{color:var(--amber)}
.eyebrow{color:var(--ink)}
.eyebrow svg{color:var(--blue)}
.eyebrow span{font-variant-numeric:tabular-nums;font-size:var(--small);color:var(--dim)}
.prefs{gap:18px}
.prefs .eyebrow{color:#194ec8;font-size:var(--label)}
.prefs .consent+.fine{background:#f5f8fc;color:var(--dim);padding:10px 12px;border-radius:10px;margin-top:9px}
.field-inline{flex-wrap:wrap}
.segment{display:inline-flex;gap:3px;padding:3px;border-radius:10px;background:#edf1f7}
.segment button{padding:4px 8px;min-width:28px;color:var(--dim);font-size:var(--label);font-weight:510;border-radius:7px}
.segment button[aria-pressed=true]{color:#144cc7;background:#fff;box-shadow:0 1px 3px #11295317}
.segment button:hover:not(:disabled){color:var(--blue)}
.engines,.fields{display:flex;flex-direction:column;gap:13px}
.engines label,.fields label{display:flex;flex-direction:column;gap:6px;font-weight:550}
.engines .field-inline{padding:2px 0;border:0}
select,.fields input,.fields textarea,.search{font:400 var(--body)/1.5 var(--sans);border:1px solid #ccd8e9;border-radius:10px;padding:8px 11px;background:#fff;max-width:100%}
select{appearance:auto;padding:8px}
.fields textarea{resize:vertical;min-height:70px;max-height:180px;width:100%;overflow:auto}.lines{white-space:pre-wrap}
select:focus-visible,.fields input:focus-visible,.fields textarea:focus-visible,.search:focus-within{outline:0;border-color:#5586fa;box-shadow:0 0 0 3px #e7efff}
.search{display:flex;align-items:center;gap:7px;margin-top:8px}
.search>svg{color:var(--dim)}
.search input{width:100%;outline:none}
.suggestion{flex-direction:column;align-items:stretch;gap:6px;padding:15px;background:#eff5ff;border-radius:14px;text-align:left}
.suggestion:hover{background:#e6efff}
.suggestion .sub{display:flex;align-items:center;gap:6px;color:#2156ce;font-size:var(--small);font-weight:570}
.suggestion strong{font-size:calc(var(--body) + 3px);letter-spacing:-.012em;color:#143675}
.suggestion span:last-child{font-size:var(--label);font-weight:430;color:#405a7d}
.suggestion svg{color:var(--blue)}
.reference-list{display:flex;flex-direction:column;align-items:stretch;gap:6px;background:#eff5ff;border-radius:14px;padding:10px 13px 13px}
.reference-list .row b{display:flex;align-items:center;gap:6px;font-size:var(--body);color:#143675}
.reference-list .row svg{color:var(--blue)}
.reference-list .row .link{gap:4px;font-size:var(--small)}
.reference-list small{color:#455f81;margin-bottom:3px}
.reference-item{justify-content:space-between;gap:6px;text-align:left;padding:9px 11px;min-height:36px;color:#143675;background:white;border:1px solid #d7e5fc;font-weight:550}
.reference-item svg{flex:none;color:var(--blue)}
.reference-item:hover{border-color:#739dfe;color:var(--blue)}
.questions{display:flex;flex-direction:column;gap:2px;align-items:stretch}
.questions button{padding:8px 3px;gap:8px;font-size:var(--label);text-align:left}
.questions button span{flex:1}
.questions button svg{color:#6581af}
.questions button:hover{color:var(--blue);background:#f1f6ff}
.skill-row{display:flex;align-items:center;padding:3px 0;border-bottom:1px solid #edf0f6;gap:3px}
.skill-row:last-child{border-bottom:0}
.pick{flex:1;justify-content:flex-start;gap:10px;text-align:left;padding:8px 2px}
.pick span+span{flex:1}
.pick:hover{background:#f5f8fd}
.pick:hover b{color:var(--blue)}
.pick small{margin-top:2px}
.pick-icon,.work-icon{display:grid;place-items:center;width:32px;height:32px;flex:none;border-radius:10px;
  background:#fff6e9;color:#a05918}
.pick-icon.ready,.work-icon{background:#edf4ff;color:var(--blue)}
.star[aria-pressed=true]{color:#be7215!important;background:transparent!important}
.empty{font-size:var(--label);margin-top:12px}
.detail h2{font-size:calc(var(--title) - 2px)}
.detail>.row{align-items:flex-start}
.detail>.row+p{margin-top:-6px;font-size:var(--label)}
.task-choice small{margin-top:7px}
.manual,.details{border-top:1px solid var(--line);padding-top:9px}
.manual button{width:100%;gap:8px;padding:4px 0}
.manual button span{display:inline-flex;align-items:center;gap:6px;font-weight:570}
.manual button span:last-child{font-size:var(--small);font-weight:480;color:var(--dim)}
.manual button[aria-expanded=true] span:last-child svg{transform:rotate(90deg)}
.manual small{margin-top:5px;font-variant-numeric:tabular-nums}
li,ol{list-style:none}
.manual li,.timeline li{display:flex;align-items:flex-start;gap:9px;margin:10px 0}
.manual li>span{display:grid;place-items:center;width:22px;height:22px;flex:none;border-radius:50%;
  color:var(--blue);background:#edf4ff;font-size:var(--small);font-weight:600}
.manual li p,.timeline li p{font-size:var(--label)}
.work-head{display:flex;align-items:center;gap:10px}
.work-head b{font-size:calc(var(--body) + 2px)}
.work-icon{width:36px;height:36px}
.work-icon svg{width:21px;height:21px}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;border-radius:14px;padding:11px 5px;background:#f4f7fc}
.large .metrics{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:10px}
.metrics span{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px;font-size:var(--small);color:var(--dim)}
.metrics b{font-size:calc(var(--body) + 4px);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.metrics span:nth-child(3) b{color:var(--green)}
.live-actions{margin-bottom:10px}
.site-help{display:flex;flex-direction:column;gap:0}
.brief{background:#eff5ff;border-radius:13px;padding:10px 13px 13px;margin-bottom:6px}
.brief .row{min-height:24px}
.brief .icon{margin:-4px -5px -3px 0}
.brief-status,.service-pick small,.recent-steps summary,.background-learning{display:flex;align-items:center;gap:5px}
.brief-status{font-weight:560;color:#2455be;font-size:var(--small)}
.brief-status svg.lucide{width:15px;height:15px}
.brief p{margin-top:5px;color:#193d77;font-size:var(--body);line-height:1.55}
.manage-services{margin-top:8px;padding-top:8px;border-top:1px solid #d6e2f9}
.manage-services .link{margin-top:6px}
.site-help .notice{color:var(--amber);margin:7px 2px}
.service-row{border-bottom:1px solid var(--line);padding:6px 0}
.service-row:last-child{border:0;padding-bottom:0}
.service-row .row{gap:6px}
.service-pick{flex:1;align-items:flex-start;justify-content:flex-start;text-align:left;padding:6px 2px;gap:8px}
.service-pick:hover{background:#f7f9ff}
.service-pick>span+span{display:grid;gap:2px;flex:1}
.service-pick small{gap:3px;flex-wrap:wrap}
.service-pick small svg.lucide,.recent-steps summary svg.lucide:last-child{width:13px;height:13px}
.service-pick[aria-expanded=true] svg,.recent-steps[open] summary svg:last-child{transform:rotate(180deg)}
.service-row.route .service-pick small{color:var(--green)}
.service-no,.route-steps li span{display:grid;place-items:center;min-width:21px;min-height:21px;border-radius:7px;
  background:#edf3ff;color:#2552b5;font-size:var(--small);font-weight:620;text-align:center}
.service-controls{display:flex;align-items:stretch;flex-direction:column;flex:none;max-width:43%;gap:2px}
.service-controls .link{align-self:center;font-size:var(--small);max-width:100%;min-height:26px}
button.service-action{padding:7px 10px;min-height:35px;max-width:100%}
.service-row.route button.service-action{color:#fff;background:var(--blue);border-color:transparent}
.service-row.route button.service-action:hover{background:var(--hover)}
.service-detail{padding:5px 3px 6px 31px;display:flex;flex-direction:column;gap:5px}
.service-detail p,.route-steps p,.service-confirm p{font-size:var(--label)}
.service-detail .actions{gap:9px;margin-top:4px}
.service-detail .actions button{flex:0 1 auto;max-width:100%;min-height:31px}
.service-detail .actions .mini{margin-left:auto}
.route-source{border-left:3px solid #a8c6ee;padding-left:9px;margin:3px 0}
.route-source p{color:var(--ink);margin-top:2px}
.response .route-quote{margin-top:8px;color:#43608d}
.route-steps{display:grid;gap:5px;margin:5px 0}
.route-steps li{display:flex;gap:7px;align-items:flex-start}
.route-steps li span{border-radius:20px}
.service-confirm{border-color:#b4cdfa;background:#fcfdff}
.service-confirm .actions button{flex:1 1 max-content}
.recent-steps{font-size:var(--small);color:var(--dim)}
.recent-steps summary{padding:3px 2px;width:fit-content}
.recent-steps summary svg.lucide{width:14px;height:14px}
.recent-steps ol{margin:6px 4px 0 8px;border-left:2px solid #d6e2f9;padding-left:11px}
.recent-steps li{padding:2px 0}
.background-learning{color:#284b86;font-size:var(--small);margin-bottom:8px;padding:4px 8px;
  background:#f2f6ff;border-radius:10px;gap:6px}
.background-learning span{margin-right:auto;display:flex;align-items:center;flex-wrap:wrap;gap:0 7px}
.background-learning button.link{flex:none;color:var(--red);align-self:center}
.background-learning button.link svg.lucide{width:11px;height:11px}
.available-task{padding:9px 12px;text-align:left;gap:9px;background:#edf9f6;color:#006954;
 font-weight:550;font-size:var(--small);border-radius:12px}
.available-task:hover{background:#def6f0}
.available-task span{display:flex;align-items:baseline;column-gap:8px;flex-wrap:wrap;flex:1}
.available-task b{font-size:var(--body);color:#075549}
.with-services{gap:10px}
.with-services .work-icon{width:26px;height:26px;border-radius:8px}
.with-services .work-head b{font-size:var(--body)}
.with-services .metrics{padding:6px 4px}
.with-services .metrics b{font-size:calc(var(--body) + 1px)}
.large .service-detail{padding-left:5px}
.large .service-no{min-width:25px;min-height:25px}
.large button.service-action{min-height:40px}
.tight .background-learning{padding:2px 4px;margin-bottom:4px}
@media(max-width:355px){
  .service-detail{padding-left:3px}
  button.service-action{padding:6px}
  .service-pick{gap:4px}
  .service-row .row{gap:3px}
  .background-learning button.link{max-width:38%}
}
.timeline summary{padding:4px 0;font-size:var(--label);font-weight:540;color:var(--dim)}
.timeline summary span{margin-left:6px;font-size:var(--small)}
.timeline ol{margin-top:8px}
.timeline li{margin:0;padding:5px 0;position:relative;gap:10px}
.timeline li b{font-size:var(--small)}
.timeline li time{margin-left:6px;font-size:var(--small);font-variant-numeric:tabular-nums;color:var(--dim)}
.timeline li::before{position:absolute;content:'';width:1px;top:22px;bottom:-10px;left:7px;background:#d9e3f1}
.timeline li:last-child::before{display:none}
.pin{display:grid;place-items:center;flex:none;width:15px;height:15px;background:#e8f0ff;color:var(--blue);border-radius:99px;margin-top:4px}
.pin:not(.success,.error)::after{content:'';width:5px;height:5px;background:currentColor;border-radius:99px}
.pin.success{background:#dcf6ef;color:#00836c}
.pin.error{background:#fff2eb;color:#af541d}
.pin svg.lucide{width:12px;height:12px;stroke-width:2.2}
.step{padding:13px;background:#f0f5ff;border-radius:14px}
.step .row,.step b{font-size:var(--small);color:#2455be;font-weight:600}
.step h2{font-size:calc(var(--body) + 3px);white-space:pre-wrap}
.guide-text{display:grid;gap:6px;margin-top:8px}
.guide-text .row{flex-wrap:wrap;gap:6px}
.guide-text pre{font-size:var(--body);max-height:min(30vh,calc(8lh + 22px));white-space:break-spaces;
  unicode-bidi:plaintext;user-select:text;cursor:text;scrollbar-width:thin}
.guide-text [role=alert]{color:var(--amber)}
.tight .guide-text{margin-top:4px;gap:4px}
.tight .guide-text pre{max-height:min(24vh,calc(3lh + 14px));padding:6px 9px}
.step progress{width:100%;appearance:none;height:5px;border:0;border-radius:8px;display:block;margin:8px 0 12px}
.step progress::-webkit-progress-bar{background:#d7e4fa;border-radius:8px}
.step progress::-webkit-progress-value{background:var(--blue);border-radius:8px}
.tight .domain,.tight .work-head:not(.pointing),.tight .step progress{display:none}
.tight .content{padding:6px 12px}
.tight header{min-height:38px;padding-block:3px}
.tight .step{padding:5px 10px}
.tight .step h2{font-size:var(--body)}
.tight .live-actions{margin-bottom:5px}
.tight button.button{min-height:33px;padding-block:5px}
.tight footer{padding-block:5px}
.tight .composer{padding-block:1px}
.folded{border-radius:24px;align-items:flex-end}
.launcher,.launcher>button:first-child{display:flex;align-items:center;gap:6px}
.launcher{padding:5px 7px;min-height:42px;border-radius:24px;max-width:100%}
.launcher>button:first-child{min-height:32px;padding:0 5px 0 0;color:var(--ink);font-weight:610}
.launcher>button:first-child:hover{color:var(--blue)}
.launcher>button:first-child span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.launcher>button.icon{border-radius:100%}
.spin{animation:spin 1.25s linear infinite}
@keyframes spin{to{transform:rotate(1turn)}}
@media(max-width:355px){
  header{padding:9px 11px}
  header .tools{gap:0}
  header button.icon{width:28px}
  .content{padding:12px}
  footer{padding:6px 10px 8px}
  .hero{padding:14px 15px}
  .route-art{display:none}
  .metrics{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:9px}
}
@media(max-height:500px){
  .fine-print{padding-top:3px}
  header{min-height:44px;padding-block:6px}
  .content{padding-block:11px}
  .composer{padding-block:4px}
  .composer textarea{max-height:52px}
}
@media(max-height:280px){
  .panel{overflow-y:auto}
  .scroll{overflow:visible}
  .live-actions{display:flex}
}
@media(prefers-reduced-motion:reduce){
  .spin{animation:none}
  *,*::before,*::after{transition:none!important}
}
@media(forced-colors:active){
  .relay,button,select,textarea,input{border:1px solid CanvasText!important}
  .toggle input{appearance:auto;accent-color:auto}
  .toggle input::before{display:none}
}
`
