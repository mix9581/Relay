export const insightStyle=`
.continuation,.next-help,.usual-task{display:grid;gap:6px}
.continuation .row{gap:5px;flex-wrap:wrap}
.next-help{border-radius:14px;padding:9px 12px 12px;background:var(--tint)}
.next-help .row small{font-weight:600;color:var(--blue)}
.next-help h3{font-size:calc(var(--body) + 1px)}
.next-help .actions{margin-top:4px}
.next-help .actions button,.ins-summary .actions button{flex:1 1 max-content;padding-inline:8px;max-width:100%}
.usual-task{padding:9px 0;border-block:1px solid var(--line)}
.usual-task .link{justify-self:start}
.segment.report-tabs button{flex:1;min-height:34px;font-size:var(--label)}
.insights{gap:16px;font-variant-numeric:tabular-nums}
.insights .ins-history summary+small{margin-top:6px}
.insights .ins-event .row span{flex-shrink:0}
.insights .ins-event .row b{flex:1 1 85px}
.insights .ins-summary .button{max-width:100%}
.insights .row{flex-wrap:wrap;gap:7px}
.insights .ins-tools{margin:-5px -4px 0 0}
.ins-summary,.ins-export,.ins-event{display:grid;gap:7px}
.ins-summary{padding:13px;background:var(--tint);border-radius:14px}
.ins-local,.ins-total,.ins-history summary{display:flex;align-items:center;gap:5px}
.ins-local{color:var(--green);font-size:var(--small);font-weight:600}
.ins-local svg.lucide{width:15px;height:15px}
.ins-total{align-items:baseline;gap:7px;color:var(--dim);font-size:var(--label)}
.ins-total b{color:var(--blue);font-size:calc(var(--title) + 9px);font-variant-numeric:tabular-nums;line-height:1.12}
.ins-summary button.mini{justify-self:start;margin-top:3px;max-width:100%}
.insights h3{margin-bottom:3px}
.ins-empty{padding:2px 1px}
.insights ol{list-style:none}
.ins-ranked{counter-reset:ins-rank}
.ins-ranked:not(:last-child){margin-bottom:13px}
.ins-ranked li{display:flex;align-items:center;gap:8px;counter-increment:ins-rank;padding:8px 0;font-size:var(--label)}
.ins-ranked li::before{content:counter(ins-rank);min-width:21px;line-height:21px;border-radius:6px;color:var(--blue);background:var(--tint);text-align:center;font-size:var(--small);font-weight:600}
.ins-ranked li+li,.ins-event+.ins-event{border-top:1px solid var(--line)}
.ins-ranked li>div{flex:1}
.ins-ranked li>b{font-variant-numeric:tabular-nums}
.ins-question{color:var(--dim)}
.ins-shortcuts small{margin-top:2px}
.ins-history,.ins-export{border-top:1px solid var(--line);padding-top:12px}
.ins-history summary{font-weight:625;justify-content:space-between;list-style:none;padding:3px 0}
.ins-history[open] summary svg{transform:rotate(180deg)}
.ins-event{padding:11px 0;gap:4px;font-size:var(--label)}
.ins-event time{font-variant-numeric:tabular-nums}
.ins-event:last-child{padding-bottom:0}
.ins-result{font-size:var(--label)}
.ins-verified{color:var(--green);font-weight:580}
.ins-export .box{border-color:#f3cfd5}
.ins-export [role=status]:empty{display:none}
.ins-export .button{max-width:100%;white-space:normal}
.ins-export .actions button{flex:1 1 96px}
.ins-output{resize:vertical;min-height:110px;width:100%;border:1px solid var(--line);padding:8px;border-radius:8px;font-family:ui-monospace,monospace;font-size:var(--small)}
`
