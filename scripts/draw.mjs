import {writeFileSync} from 'node:fs'
const use=(id,x,y,s=1)=>'<use xlink:href="#'+id+'" transform="translate('+x+' '+y+') scale('+s+')"/>'
const scatter=(id,points)=>points.map(p=>use(id,...p)).join('\n')
const g=(id,a,b)=>'<linearGradient id="'+id+'" x2=".23" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>'
const base=(name,color,fade,detail,art)=>writeFileSync('public/'+name+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 600">
<defs>
${g('ground',color,fade)}
${g('water','#78e5db','#489cca')}
${g('green','#76d387','#128975')}
${g('roof','#fa9875','#dd4864')}
<pattern id="flecks" width="137" height="102" patternUnits="userSpaceOnUse">
<path stroke="#fff" stroke-width="3" opacity=".6" d="M20 22h7m5 5h3m24 43h7M126 40h4" stroke-linecap="round"/>
<path d="M90 90l-3-5m9 5 4-4m-84-9h6m53-60h6" stroke="#453958" opacity=".13" stroke-width="3" stroke-linecap="round"/></pattern>
<g id="pine"><ellipse cx="4" cy="-3" rx="25" ry="7" fill="#254564" opacity=".19"/><path d="M-4-20h8V0h-8" fill="#805869"/><path d="M0-92l-20 39 9-2-17 24 10-2-14 18q31 12 63 0L17-33l10 2-16-24 9 2z" fill="url(#green)"/><path d="M0-92l20 39-9-2 16 24-10-2 14 18q-12 6-35 6l10-13-9-1 8-14-8-1 7-14-9 2z" fill="#175375" opacity=".48"/><path d="M0-92l-20 39 8-2L0-81 5-75Z" fill="#fff8bc" opacity=".6"/></g>
<g id="grove">${scatter('pine',[[-20,-16,.8],[25,-8,.72],[0,0,1.15]])}</g>
<g id="star"><path fill="#fff59c" d="M0-10Q0 0 8 0Q0 0 0 10Q0 0-8 0Q0 0 0-10"/></g>
<g id="bridge"><path d="M-47-24h94v44h-94z" fill="#ffd587" stroke="#944e43" stroke-width="4"/><path d="M-31-22v42m16-42v42M0-22v42m15-42v42m16-42v42M-50-14H50M-50 12H50" stroke="#bf734f" stroke-width="3"/></g>
${detail}
</defs>
<rect width="1000" height="600" fill="url(#ground)"/>
${art}
</svg>`)
const flecks='<rect width="1000" height="600" fill="url(#flecks)"/>'
const river=d=>`<g fill="none" stroke-linecap="round"><path d="${d}" stroke="#246c83" opacity=".26" stroke-width="73"/><path d="${d}" stroke="#fff9c3" stroke-width="64"/><path d="${d}" stroke="url(#water)" stroke-width="53"/><path d="${d}" stroke="white" stroke-width="3.5" stroke-dasharray="12 24 42 76" opacity=".8"/></g>`
base('bosque','#329a83','#7ccd82',`
<g id="cap"><ellipse rx="27" ry="7" fill="#32685a" opacity=".4"/><path d="M-12-39l-3 32q15 11 30 0l-5-32" fill="#fff0c8"/><path d="M-35-30C-35-76 31-79 35-30Q0-10-35-30" fill="url(#roof)"/><g fill="#fffad4"><circle cx="-10" cy="-51" r="7"/><circle cx="16" cy="-44" r="5"/><circle cx="-25" cy="-37" r="4"/></g></g>
<g id="hut"><ellipse cy="-2" rx="79" ry="16" fill="#36625d" opacity=".36"/><path d="M-51-85l9-44h19v40" fill="#8d5865"/><path d="M-56-66L0-106 56-66V-4Q0 7-56-4Z" fill="#ffdc97"/><path d="M-71-52L-15-123Q0-136 14-123L71-52Q46-58 0-98Q-33-62-71-52" fill="#8c384d"/><path d="M-74-61L-13-132Q0-145 13-132L73-61Q42-64 0-106Q-37-67-74-61" fill="url(#roof)"/><path d="M-15 0V-33a15 15 0 0 1 30 0V0" fill="#844158"/><circle cy="-65" r="13" fill="#aa6057"/><circle cy="-65" r="9" fill="#fff5a1"/><path d="M-47-42h17v20h-17zM30-42h17v20H30z" fill="#41869d"/></g>`,
`<path d="M35 459Q-12 230 252 224Q334 213 322 111Q396-23 662 72T958 110Q1049 184 865 255T611 451Q563 528 365 475T124 523Z" fill="#a7dc81"/>
<path d="M22 470Q199 346 400 441T768 305T1071 275V620H0Z" fill="#76b969" opacity=".65"/>
${river('M385 650C490 480 251 445 380 342S238 170 310-42')}${flecks}
<g transform="translate(359 377) rotate(29)">${use('bridge',0,0)}</g>
${scatter('grove',[[159,99,1.2],[254,128,1.55],[394,50],[531,95,1.4],[700,59],[828,99],[955,160,1.65],[898,237],[763,327],[721,391,1.5],[848,454],[944,460,1.85],[98,236,1.55],[28,336,1.5],[180,255,1.25],[522,333,.85],[38,595,1.4],[161,628,1.8],[281,571,1.15],[419,622,1.2],[722,622,1.8],[952,634,1.5]])}
${use('hut',602,535,1.19)}${use('hut',168,175,.75)}
${scatter('cap',[[91,282,.66],[135,291,.46],[237,475,.9],[269,480,.48],[770,473,1],[812,481,.6],[914,348,.7],[594,167,.46],[513,504,.41],[682,535,.49],[469,105,.61],[492,108,.34]])}
${scatter('star',[[264,189],[146,335],[440,290],[795,109],[663,357],[480,510],[900,420],[100,540],[564,398],[240,115],[650,78],[852,381]])}`)
base('montanas','#81b7dc','#c9edf4',`
<g id="peak">
<path d="M-133 0L-39-128L-20-117L9-191L67-79L79-93L136 0Z" fill="#7482b6"/>
<path d="M9-191L-47 0H-126L-38-128L-20-117Z" fill="#a4aed8"/>
<path d="M9-191L20-95L11-114L22 0H80L54-33L54-58L90 0H136L79-93L67-79Z" fill="#565b9c"/>
<path d="M9-191L52-109L28-121L30-96L8-126L-3-98L-11-120L-34-86Z M-39-128L-20-98L-41-104L-53-90L-54-102Z M79-93L97-63L76-71L66-60Z" fill="#fafcff"/>
<path d="M9-191L52-109L27-121L30-96L8-126Z" fill="#d4edff"/>
<path d="M-145 4Q-109-26-65-15Q-8-32 25-12Q81-27 149 5Z" fill="#e6f7ff"/></g>
<g id="fir">${use('pine',0,0)}<path fill="white" d="M0-92L-16-60L-3-65L1-62L14-64Z M-14-50L-26-32L-8-36L4-32L22-34L17-43Q-1-35-14-50Z"/></g>
<g id="ice">${scatter('fir',[[-23,-14,.85],[26,-13,.74],[0,0,1.12]])}</g>
<g id="lift"><path d="M0-70V-41" stroke="#413c69" stroke-width="6"/><rect x="-32" y="-48" width="64" height="48" rx="13" fill="url(#roof)"/><path d="M-25-37H25V-18H-25Z" fill="#493f79"/><path d="M-8-38v22M8-38v22" stroke="#ffa586" stroke-width="4"/><path d="M-22-44H22" stroke="#fff" stroke-width="4"/></g>`,
`${scatter('peak',[[110,149,1.18],[368,106,.8],[885,98],[777,123,.79],[233,194,.99],[548,93,.68]])}
<path d="M-10 130Q124 87 251 159T550 98Q680 70 826 134T1010 139V620H-10Z" fill="#e4f7ff"/>
<path d="M-10 296Q178 344 327 255T674 201T1010 245V610H-10Z" fill="#c2e3f4"/>
<path d="M-10 450Q171 520 380 428T777 379T1010 341V650H-10Z" fill="#f2faff"/>
${river('M50 670Q142 502 351 505T684 321T1091 266')}${flecks}
${scatter('ice',[[84,255,1.3],[169,288,.88],[39,375],[246,167,.73],[491,304,.68],[539,159,.62],[927,250],[739,277,.63],[977,314,1.1],[143,569,.9],[315,593,1.22],[589,492,.9],[965,559,1.5]])}
${scatter('peak',[[711,584,.88],[850,549,1.24],[1019,610,1.04]])}
${scatter('ice',[[689,600,1.25],[838,640,1.32],[969,589,1.56]])}
<path d="M-10 244Q118 372 324 456T750 627" fill="none" stroke="#5a597d" stroke-width="4"/>
${use('lift',60,372,.88)}${use('lift',249,487,.98)}${use('lift',509,599,1.12)}
${scatter('star',[[237,85],[394,310],[672,283],[888,121],[320,112],[105,478],[384,551],[702,472]])}`)
base('desierto','#f29870','#ffe9a2',`
<g id="dune"><path d="M-182 0Q-32-36 0-100Q41-31 166 0Z" fill="#fff2a9"/><path d="M0-100Q79-40 166 0H-101Q47-41 0-100" fill="#ea8356"/></g>
<g id="pyramid"><path d="M-113-7L0-141L105-15L7 9Z" fill="#ffcf6b"/><path d="M0-141L105-15L8 9Z" fill="#ba5945"/><path d="M-113-7L0-141L-57-7Z" fill="#ffec99"/><path d="M-28-107L0-141L28-108L3-102Z" fill="#fff7c0"/><path d="M-94-28L-48-23M-43-58L3-54m-60-25 30 3M-16-23h20" fill="none" stroke="#e69c51" stroke-width="5"/></g>
<g id="palm"><ellipse rx="40" ry="7" fill="#b65644" opacity=".29"/><path d="M-5 0Q-17-42 9-87Q0-45 7 0" fill="#984c44"/><path d="M7-75Q-29-108-52-68Q-33-82 7-75Q-22-84-27-37Q-13-66 7-75Q37-37 35-32Q43-69 7-75" fill="#238879"/><path d="M7-75Q13-117-17-121Q-13-105 7-75Q53-117 59-77Q33-91 7-75Q22-113 46-119Q17-124 7-75" fill="#73bd63"/></g>
<g id="cactus"><ellipse rx="25" ry="7" fill="#db8a57"/><path d="M0 0V-81M0-36Q-26-34-24-57M0-19Q23-19 22-43" fill="none" stroke="#309583" stroke-width="15" stroke-linecap="round"/><circle cy="-87" r="9" fill="#ed4974"/></g>`,
`${scatter('dune',[[205,93,1.25],[561,74],[847,107,1.36],[0,163],[920,254]])}
<path d="M-20 307Q39 297 155 263T435 240Q554 269 725 202T1050 200V650H-20Z" fill="#ffdb85"/>
<path d="M-20 373Q115 262 250 312T610 324T1070 276V620H-20Z" fill="#ffd080"/>
<path d="M-10 482Q290 350 497 463T1017 378V600H-10Z" fill="#ffe698"/>
${flecks}
${scatter('pyramid',[[295,131,.85],[160,197,1.13],[773,388,1.16],[912,403,.82]])}
<path d="M40 551C87 468 305 512 300 543S431 553 414 598H-5Z" fill="url(#water)" stroke="#fdf5ca" stroke-width="11"/>
<path d="M37 568q118-58 234-22M167 572q59-14 99-5" stroke="#90f8ea" stroke-width="6" fill="none" stroke-linecap="round"/>
${scatter('palm',[[260,510,1.07],[305,509,.67],[71,528,.78],[388,604],[804,428,.82],[879,456,1.1],[936,449,.62]])}
${scatter('cactus',[[65,324,.96],[122,321,.6],[510,351,.72],[939,191],[689,245,.6],[572,521,1.04],[619,518,.61],[352,192,.47]])}
${scatter('dune',[[954,588,1.36],[771,597,.86],[552,631,.72]])}`)
base('castillo','#849de4','#ffbbbd',`
<g id="tower">
<path d="M-30-135H30V0H-30Z" fill="#ffe3c9"/><path d="M10-134H30V0H9Z" fill="#d2a2c0"/>
<path d="M-39-128L0-194L39-128Z" fill="url(#roof)"/><path d="M0-194L39-128H10Z" fill="#b63463"/>
<path d="M-35-133V-119H35V-133" fill="#fff0ce"/><path d="M0-187V-226" stroke="#604876" stroke-width="4"/><path d="M0-226l38 9-38 10z" fill="#ffd557"/>
<path d="M-9-78v-18a8 8 0 0 1 16 0v18zm0 50v-18a8 8 0 0 1 16 0v18z" fill="#64528e"/></g>
<g id="palace"><ellipse cy="-2" rx="170" ry="26" fill="#5b3f92" opacity=".28"/>
${use('tower',0,-44,1.06)}${use('tower',-58,-55,.78)}${use('tower',58,-55,.78)}
<path d="M-106-109H106V0H-106Z" fill="#ffedd3"/>
<path d="M-110-106H110" stroke="#ffe9c5" stroke-width="25" stroke-dasharray="18 11"/>
<path d="M-104-90H104" stroke="#dba3af" stroke-width="6"/>
<path d="M-32 1V-47a32 32 0 0 1 64 0V1" fill="#694478"/><path d="M-19 0V-48a19 19 0 0 1 38 0V0" fill="#f59f74"/>
${use('tower',-101,6,.82)}${use('tower',101,6,.82)}</g>
<g id="bloom"><ellipse cy="-1" rx="33" ry="10" fill="#604689" opacity=".28"/><path d="M0 0v-67" stroke="#694d80" stroke-width="10"/><path fill="#c75593" d="M-35-33a25 25 0 0 1 2-42a34 34 0 0 1 66-4a31 31 0 0 1-7 57Q-4-12-35-33"/><path fill="#ff94b5" d="M-35-33a25 25 0 0 1 2-42a34 34 0 0 1 66-4Q61-65 22-43Q3-28-15-44Z"/><circle cy="-83" cx="-6" r="21" fill="#ffb9c6"/></g>`,
`<circle cx="735" cy="72" r="66" fill="#fff5c6"/>
<path d="M0 187Q178 4 408 118Q610 38 773 127Q892 63 1000 130V600H0Z" fill="#987dce"/>
<path d="M0 158Q175 87 371 162Q445 102 700 153Q828 216 1000 144V600H0Z" fill="#c7acdf"/>
<path d="M0 231Q151 143 390 224T1000 224V600H0Z" fill="#aea5e9"/>
<path d="M0 362Q226 265 389 352T1000 269V638H0Z" fill="#e2bce4"/>
${river('M-50 600C192 417 436 585 607 411S844 225 1045 282')}${flecks}
${use('palace',225,194,.76)}${use('palace',798,545,1)}
${scatter('bloom',[[35,247,1.28],[108,242,.82],[171,295,.72],[53,377,1.1],[935,171,.94],[978,206,.68],[523,304,.52],[593,535,.86],[650,598,1.13],[960,562,1.39],[885,621,.74],[312,589,1.22],[173,600,.85],[502,174,.62]])}
${scatter('star',[[167,48],[344,114],[475,81],[577,48],[869,68],[915,113],[744,160],[967,43],[375,286],[255,441],[501,478],[411,575],[819,329],[106,500]])}`)
