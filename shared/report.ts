/** Only labels for public summary metrics and choices. Never rows, user values or file contents. */
export type ReportSnapshot={
 period:string
 metrics:string[]
 opener:string
 options?:{label:string;ref:string}[]
 menus:string[]
 openMenu?:string
 exportRef?:string
 exportLabel?:string
}

const recent=/^(?:(?:last|past) (7|14|28|30|60|90|91|180|365) days|(?:最近|近)\s*(7|14|28|30|60|90|91|180|365)\s*天)$/iu
export function periodKey(label:string){
 if(typeof label!=='string')return
 const days=recent.exec(label)
 if(days)return (days[1]??days[2])+'d'
 const months=/^(?:(?:last|past) (3|6|12|24) months|(?:最近|近)\s*(3|6|12|24)\s*个月)$/iu.exec(label)
 if(months)return (months[1]??months[2])+'mo'
 if(/^(?:today|今天|今日)$/iu.test(label))return 'today'
 if(/^(?:yesterday|昨天|昨日)$/iu.test(label))return 'yesterday'
 if(/^(?:month to date|this month|本月|本月至今)$/iu.test(label))return 'month'
 if(/^(?:last month|previous month|上月|上个月)$/iu.test(label))return 'previous'
 if(/^(?:year to date|this year|今年|本年)$/iu.test(label))return 'year'
}
export const monthName=/^(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) 20\d{2}|20\d{2}年(?:1[0-2]|0?[1-9])月)$/i

// The UI uses the local calendar. Keep date-only URL values as civil dates
// so neither timezone conversion nor subtracting a month from the 31st shifts them.
function previousMonth(now:number){
 const today=new Date(now),month=today.getMonth()
 return (today.getFullYear()-(month===0?1:0))+'-'+String(month||12).padStart(2,'0')
}
export function isPreviousMonthDate(date:string,now=Date.now()){
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(date)||date.slice(0,7)!==previousMonth(now))return false
 const day=new Date(date+'T00:00:00Z')
 return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===date
}
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
export function isPreviousMonthName(label:string,now=Date.now()){
 if(!monthName.test(label))return false
 const chinese=label.includes('年')
 const year=chinese?label.slice(0,4):label.slice(-4)
 const month=chinese?Number(label.slice(5,-1)):months.indexOf(label.slice(0,3).toLowerCase())+1
 return year+'-'+String(month).padStart(2,'0')===previousMonth(now)
}

/** A URL may omit a period, but every supplied period or date must agree. */
export function matchesPeriodQuery(q:URLSearchParams,key:string,now=Date.now()){
 for(const field of q.keys())if(/^(?:period|date)$/i.test(field)&&field!==field.toLowerCase())return false
 if(!q.has('period'))return !q.has('date')
 if(q.getAll('period').length!==1||q.getAll('date').length>1)return false
 const period=q.get('period'),date=q.get('date')
 if(key==='previous')return date===null?period==='last-month':period==='month'&&isPreviousMonthDate(date,now)
 return date===null&&(period===key||key==='today'&&period==='day')
}

export function matchesPeriod(p:{url:string;reportView?:ReportSnapshot},label:string){
 const view=p.reportView,key=periodKey(label)
 if(!view||!key)return false
 let q:URLSearchParams
 try{q=new URL(p.url).searchParams}catch{return false}
 const now=Date.now()
 if(!matchesPeriodQuery(q,key,now))return false
 if(key==='previous'&&monthName.test(view.period))return q.has('date')&&isPreviousMonthName(view.period,now)
 return periodKey(view.period)===key
}
