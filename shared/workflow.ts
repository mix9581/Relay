/** An option refers to a rendered control, never a selector, script, URL or user value. */
export type WorkflowKind='estimate'|'filter'|'report'|'plan'|'meter'
export type WorkflowChoice={label:string;ref:string;selected:boolean}
export type WorkflowGroup={label:string;options:WorkflowChoice[];axis?:'region'|'family'|'spec'|'period'|'filter'}
export type WorkflowSnapshot={kind:Exclude<WorkflowKind,'report'|'plan'|'meter'>;title:string;groups:WorkflowGroup[];proof?:string[];mixedFilters?:('status'|'format')[];resultKey?:string;pending?:true;recalculating?:true}
export type WorkflowTarget={element:HTMLElement;group:string;option:string;selected:boolean}
export type WorkflowView={snapshot:WorkflowSnapshot;targets:Map<string,WorkflowTarget>}

export const eventTerms=/赛事|比赛|大赛|黑客松|活动|竞赛|\b(?:events?|competitions?|hackathons?|contests?)\b/i
export function eventFilterTitle(title:string){
 return eventTerms.test(title)||/^(?:筛选|过滤)(?:条件|选项|面板)?$|^(?:(?:open|show) )?filters?(?: options)?$/i.test(title)
}

export const regionHeading=(heading:string)=>/^(?:地域|地区|区域|所在地域|资源地域|region)$/i.test(heading.replace(/\s+/gu,'').replace(/[:：]$/,''))
export const menuKey=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ').replace(/\s*\(\s*/g,'(').replace(/\s*\)/g,')')

/** Use only the geography printed on this menu. Resolve uniqueness across
 * its full list before accepting a city or a region as shorthand. */
export function regionWords(label:string){
 const full=menuKey(label)
 const parts=/^([^()]+)\(([^()]+)\)$/.exec(full)
 const short=parts?parts.slice(1).filter(w=>w.length>=2&&!/^\d+$/.test(w)):[]
 return [...new Set([full,...short])]
}
