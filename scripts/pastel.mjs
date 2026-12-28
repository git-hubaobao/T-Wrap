// Rebuild T-Wrap's illustrated collection with node scripts/pastel.mjs.
// Original vector drawings. Coordinates refer to the normalized 1024px template.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = root + 'public/paint/'
await mkdir(output, { recursive: true })
let seed = 8127
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const move = (x, y, a, s, content) =>
  '<g transform="translate(' + x + ' ' + y + ') rotate(' + a + ') scale(' + s + ')">' + content + '</g>'
const orbit = (n, draw) => repeat(n, i => move(0, 0, i * 360 / n, 1, draw(i)))
const pair = art => art + '<g transform="scale(-1 1)">' + art + '</g>'
const color = c => c === '-' ? 'none' : c.startsWith('@') ? 'url(#' + c.slice(1) + ')' : '#' + c
const path = (d, fill, stroke = '-', w = 1) =>
  '<path d="' + d + '" fill="' + color(fill) + '" stroke="' + color(stroke) + '" stroke-width="' + w + '"/>'
const line = (d, stroke, w) => path(d, '-', stroke, w)
const dot = (x, y, r, c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color(c) + '"/>'
const oval = (x, y, rx, ry, c) =>
  '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + color(c) + '"/>'
const base = c => path('M0 0H1024V1024H0Z', c)
const faint = (o, s) => '<g opacity="' + o + '">' + s + '</g>'
const grad = (id, colors, radial = false, attrs = '') => {
  const tag = radial ? 'radialGradient' : 'linearGradient'
  const list = colors.split(' ')
  return '<' + tag + ' id="' + id + '" ' + attrs + '>' +
    list.map((v, i) => '<stop offset="' + i / (list.length - 1) + '" stop-color="#' + v + '"/>').join('') +
    '</' + tag + '>'
}
const sparkle = (x, y, s, c = 'ffffff') => move(x, y, 0, s,
  path('M0-14Q1-1 10 0Q1 1 0 14Q-1 1-10 0Q-1-1 0-14', c))
const scatter = (n, draw) => repeat(n, i => move(rand()*1024, rand()*1024, rand()*360, 0.4+rand(), draw(i)))
const string = (x, y, u, v, endX, endY, count, draw) => repeat(count+1, i => {
  const t = i/count, a = (1-t)**2, b = 2*t*(1-t), c = t*t
  return draw(x*a+u*b+endX*c, y*a+v*b+endY*c, i)
})
const chips = []
async function write(id, definitions, art) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 1024 1024" stroke-linejoin="round" stroke-linecap="round"><defs>' +
    grad('gold','a15d2d ffe8a0 fff7d2 cc873b ffd391 fff7bd c08345') +
    grad('pearl','ffffff fffaf0 f0e1d8 b3a3bc fff9fc',true,'cx=".34" cy=".29" r=".78"') +
    definitions + '</defs>' + art + '</svg>'
  const file = output + id + '.webp'
  await sharp(Buffer.from(svg)).resize(1024).removeAlpha().webp({ quality: 96, effort: 5, smartSubsample: true }).toFile(file)
  const n = id-8
  chips.push({ input: await sharp(file).resize(400).png().toBuffer(), left: n%4*400, top: Math.floor(n/4)*400 })
}

// 8. Blush cherry branches, inspired by painted lacquer and cut-paper petals.
{
  const bloom = (x,y,s,a=0) => move(x,y,a,s,
    orbit(5, () => path('M0 3C-21-12-17-36-5-35L0-29L5-35C18-35 21-13 0 3','@petal','cb4365',1.3) +
      line('M0-2L-6-23M0-3L6-21','ed8199',0.85)) +
    orbit(10, i => line('M0 0V-'+(i%2?14:10),'b13557',1.5)+dot(0,i%2?-14:-10,1.9,'ffe9a0')) +
    dot(0,0,4,'db8442'))
  const twig = path('M-172 52Q-69 30-35 2L31-11L83-61L43-8L103-22L151-61L112-14L158-18L28-1L-28 14L-99 46Z','723b4b') +
    line('M-67 23L-51-39L-24-75M-41 9L-4 30L52 32L86 61M78-11L91 13L135 26','844058',4) +
    repeat(7,i => move([-63,-30,13,64,80,115,131][i], [22,-61,32,40,-48,-27,22][i], [145,40,159,130,96,3,47][i],1,
      path('M0 0 Q-17-19 2-40Q16-19 0 0','ae643f')+line('M0 0L2-32','ffe098',1.4)))+
    bloom(-47,-24,.76,7)+bloom(14,34,.85,12)+bloom(112,-19,.57,-12)+bloom(71,-40,.6,-21)+
    bloom(-80,31,.67,31)+bloom(89,19,.83,32)+bloom(6,-9,1.13,-12)+bloom(145,-54,.41)
  const branches = [[510,274,12,1.15],[160,435,68,1.02],[860,439,115,1.07],[145,693,111,.68],[868,676,68,.76],
    [514,723,-9,.96],[475,940,4,.92],[512,96,-5,.8],[165,185,-46,.8],[871,183,50,.8],
    [354,515,42,.66],[680,517,-40,.62],[982,817,74,.8],[53,835,102,.72],[5,9,48,.95],[994,27,-24,.9]]
  await write(8,grad('base','fbc6c7 fff0e7 ffc7d5 f6a3b3',false,'x2="0.6" y2="1"')+
    grad('petal','fff9ee fff2eb ff98a6 c62051',false,'x2="0" y2="1"'),
    base('@base')+faint(.85,repeat(13,i=>move(-50,76*i,0,1,
      line('M-50 130Q240-44 594 19T1170-47','fff7e5',i%3?2:12)+line('M-50 150Q240-24 594 39T1170-27','d88965',1.5))))+
    scatter(152,i=>path('M0-11C18-2 7 17-3 10Q-10 4 0-11',i%2?'f26b8d':'fff8eb'))+
    scatter(125,()=>dot(0,0,2,'c68c42'))+branches.map(a=>move(...a,twig)).join(''))
}

// 9. Sculpted silk loops, tiny stitches, and strands of individually shaded pearls.
{
  const pearl = (x,y) => dot(x,y+1,4.5,'948eaf') + dot(x,y,4.3,'@pearl')
  const ribbon = pair(path('M-5-4Q-25 53-61 81L-32 75L-24 93Q-6 77 3 6Z','@silk','983f57',1.2) +
    line('M-7 8Q-20 58-51 78','ffbcc6',2)+
    path('M0-6C-37-44-76-59-78-26C-81 30-57 30-5 6Z','@silk','9a3653',1.8)+
    path('M-9-4Q-81-61-74-8Q-70 10-49 11Q-32 12-9 2Z','@inside')+
    path('M-8 0C-44-2-65 28-76-14Q-78 41-7 6Z','@silk')+
    line('M-3-5C-50-48-70-45-74-26M-13 7Q-60 27-70 12','ffd6d7',2)+
    line('M-40-14Q-23-6-19-7','f58a9b',2))+
    path('M-11-11Q0-16 11-11L10 12Q0 16-11 11Z','@silk','99324f',1.2)+dot(0,0,6,'@pearl')
  const loops = [[513,264,172,1],[160,420,100,.82],[858,420,-100,.82],[160,660,75,.64],[858,661,-72,.64],
    [514,714,3,.79],[493,929,-6,.58],[100,181,40,.6],[924,182,-35,.6],[502,76,-6,.68],
    [320,480,-30,.47],[710,480,24,.47],[56,860,45,.72],[956,860,-50,.72]]
  const beads = repeat(5,j=>repeat(4,i=>move(i*256,48+j*237,0,1,
    string(0,-5,127,159,256,-5,32,pearl)+string(0,-5,127,236,256,-5,39,pearl))))
  await write(9,grad('ice','adc3e3 d9ebf2 9bb3d6',false,'x2=".14" y2="1"')+
    grad('silk','ad2f51 f69ba7 fddad3 f292a3 c14d6b 80203d e96886')+
    grad('inside','c04662 712039 d24f6a fac0c5'),
    base('@ice') + faint(.47,repeat(14,i=>move(i*80,i*80,0,1,
      line('M0-1100V1100M-1100 0H1100','ffffff',11)+line('M11-1100V1100M-1100 11H1100','ffffff',1.6))))+
    beads+loops.map(a=>move(...a,ribbon)).join('')+scatter(47,()=>sparkle(0,0,.85)))
}

// 10. Enamel cherry pairs on mint gingham.
{
  const cherry = pair(line('M0-40 Q-1-18-23 12','285d4d',4)+
    path('M-24 7C-62-3-52 49-25 49C8 43 1-4-24 7','@fruit','981d34',1.3)+
    line('M-41 23Q-39 14-32 14','fff2ce',5)+ dot(-42,31,2.8,'fff3e2') +
    line('M-31 6Q-26 11-18 6','9e1f33',2))+
    path('M0-35Q-45-30-49-58Q-14-66 0-35','1c6455')+
    path('M0-35Q35-67 57-43Q28-12 0-35','438954')+
    line('M-39-54L-2-36L47-44','b6e970',2)+dot(-1,-38,4,'624824')
  const art = repeat(9,j=>repeat(8,i=>{
    const x=i*175 + (j%2?-8:86)
    const y=20+j*136
    const angle=x<320?85:x>710?-85:y<540?180:0
    return move(x,y,angle+(i%2?-17:17),.83+rand()*.15,cherry)+
      move(x+82,y+7,0,.72,orbit(6,()=>oval(0,-10,6,9,'fffefa'))+dot(0,0,6,'ffb536'))
  }))
  await write(10,grad('fruit','ff9763 ff4243 d6133c 8b0c32',true,'cx=".32" cy=".26" r=".83"'),
    base('a3d9c9')+faint(.35,repeat(18,i=>move(60*i,60*i,0,1,
      line('M0-1200V1200M-1200 0H1200','fffdef',30))))+art)
}

// 11. Translucent, opalescent bands with gilded boundaries.
{
  const tones = ['d4eaf1 e4f4ef fce4d6 f4b6d1 d5b4ed b4dee8','f4badc ffeadd d8f8eb 9ec4ea eddafa',
    '88b9de d0d3fa fdd6e6 fef2db 97ded7','ffccba f8e5fa a2d8ed c4f8ec fdd6c8']
  const ribbons = repeat(13,i=>move(-100,127*i-196,0,1,
    path('M-20 92C334 286 635-202 1240 0L1240 380H-20Z','@shell'+(i%4),'@gold',3)+
    line('M-20 101C334 295 635-193 1240 9','fffcf4',4)+
    faint(.5,repeat(13,j=>move(0,25+4*j,0,1,line('M-20 92C334 286 635-202 1240 0','ffffff',.9))))+
    line('M-20 151C334 391 635-121 1240 44','@gold',1.7)))
  await write(11,tones.map((tone,i)=>grad('shell'+i,tone,false,'x2="1" y2=".42"')).join(''),
    base('f4dcf1')+ribbons+scatter(48,()=>dot(0,0,12,'@gold')+dot(0,0,10.8,'@pearl')+
      dot(13,9,5,'@pearl')+sparkle(-6,-7,.78))+scatter(81,()=>sparkle(0,0,.64)))
}

// 12. Double camellias with gilt stamens and hand-shaped evergreen leaves.
{
  const flower = (white) => {
    const outer = white?'@snow':'@coral', inner = white?'@inner':'@rose', vein=white?'d09865':'821c33'
    const leaf = path('M0 0Q-47-12-51-77Q-10-77 0 0','@leaf','d5ad63',1)+
      line('M-3-5L-46-69M-20-32L-35-34M-29-45L-26-57','c5b471',1.5)
    const petal = (paint) => path('M-3 1C-32-3-47-46-26-51Q-12-63 3-54C28-58 29-6-3 1',paint,vein,1.3)+
      line('M-8-8Q-26-29-24-44M-3-7Q5-25 1-44',white?'f0d9bb':'ffae89',1.2)
    return move(28,27,116,1.04,leaf)+move(-20,-21,-29,1.03,leaf)+move(23,-23,83,1.02,leaf)+
      orbit(6,()=>petal(outer))+move(0,0,37,.72,orbit(5,()=>petal(inner)))+
      move(0,0,10,.46,orbit(4,()=>petal(outer)))+dot(0,0,11,'ad5537')+
      orbit(12,i=>line('M0 0V-'+(i%2?12:15),'f5c066',1.3)+dot(0,i%2?-12:-15,2.3,'ffe79d'))
  }
  const groups = [[511,264,16,1.31],[161,414,26,1.08],[863,419,-32,1.06],[130,657,85,.98],[875,649,-61,1.04],
    [527,733,12,.85],[386,894,16,.97],[631,905,90,1.17],[875,188,43,.84],[115,195,-61,.92],
    [535,55,88,.83],[65,854,-33,.94],[971,848,57,1.09],[305,278,55,.71],[719,277,92,.68],
    [340,499,180,.92],[640,514,28,.97],[363,670,43,.53],[756,696,-44,.66],[292,84,-52,.61],[721,56,75,.63]]
  await write(12,grad('leaf','14594c 437459 144737')+grad('snow','fffbea fff5dc e0a580',false,'x2="0" y2="1"')+
    grad('inner','fbe1c0 fffbec c49264')+grad('coral','f6544c df232f a8132a')+
    grad('rose','ffb48a e53a3b a4132b',false,'x2=".4" y2="1"'),
    base('062d2c')+faint(.63,repeat(9,j=>repeat(6,i=>move(206*i+(j%2?-98:4),j*135,0,1,
      line('M-110 9Q0-150 110 9Q0 164-110 9Z','b38747',1.8)+
      line('M-87 9Q0-120 87 9Q0 135-87 9Z','6e8352',1.1)+
      dot(0,69,4,'e0aa52')))))+scatter(124,()=>dot(0,0,2,'ffe4a1'))+
    groups.map((a,i)=>move(...a,flower(i%4===1||i%4===3))).join(''))
}

// 13. Night sky, illuminated moons, orbital jewelry and lavender clouds.
{
  const lunar = path('M0-59A60 60 0 1 0 57 23C24 44-30 0 0-59Z','@gold','fff2ac',1.1)+
    line('M-13-51A54 54 0 0 0 43 35','ab6728',1.5)+
    path('M28-43L34-22L51-16L33-10L28 14L22-10L4-16L22-22Z','fff5b7')+
    dot(5,20,3,'ffffff')+sparkle(54,-42,.75)+sparkle(-53,18,1.24)+
    orbit(18,i=>dot(0,-77,i%3?1.9:3.5,'ffdf9f'))
  const sky = repeat(6,j=>move(0,j*238-79,0,1,
    faint(.54,path('M-30 48C286-90 526 184 1070 32L1070 214C588 61 340 259-30 130Z','@nebula'))+
    line('M-30 120C310 228 710 20 1110 197','d9afff',1.5)+
    repeat(9,i=>move(i*140-60,167+38*Math.sin(i*2),0,.6+rand()*.57,
      path('M-62 7Q-62-19-33-15C-33-57 18-54 24-27Q55-34 57-8Q90-13 90 10Z','@mist','f0ceff',1.3)+
      line('M-47 13H103M-8 19H80','b5a3fb',2.2)))))
  const constellations = [[512,265,163,1.12],[164,417,69,.92],[860,426,-102,.91],[161,670,104,.69],
    [859,656,-69,.63],[515,736,-26,.68],[327,104,81,.61],[690,104,129,.78],[127,200,53,.52],[889,198,-45,.62],
    [365,491,26,.76],[625,481,98,.6],[289,885,72,.58],[761,902,22,.65],[522,935,-9,.56]]
  await write(13,grad('sky','30235b 27285f 684896 30255e',false,'x2=".45" y2="1"')+
    grad('mist','f3ccfb b997e8 7563bd',false,'x2=".17" y2="1"')+
    grad('nebula','908eff ad78f1 b064c8 293573',false,'x2=".6" y2="1"'),
    base('@sky')+sky+scatter(320,i=>dot(0,0,i%4?1.2:2.5,'fff0f1'))+scatter(78,()=>sparkle(0,0,.69,'fff1b9'))+
    constellations.map(a=>move(...a,lunar)).join(''))
}

// 14. Cobalt lotus and scrolling vines on porcelain.
{
  const lotus = orbit(8,()=>path('M0 1C-18-10-32-37-10-54L0-72L10-54C32-37 18-10 0 1','@cobalt','123e8a',1.7)+
    path('M0-19Q-18-39 0-59Q18-39 0-19','f7f7ec')+
    path('M0-22Q-11-38 0-51Q11-38 0-22','2866ad'))+
    orbit(8,()=>move(0,0,22.5,1,path('M0 0Q-22-14 0-39Q22-14 0 0','f5f7ee','133b82',1.5)+
      path('M0 0Q-15-15 0-32Q15-15 0 0','@cobalt')))+
    dot(0,0,14,'183782')+dot(0,0,8,'f7f7e9')+dot(0,0,5,'3b78c3')
  const scroll = pair(line('M0-69Q60-110 89-67C119-19 48-13 54-53C58-76 84-64 78-51','235a9e',3.5)+
    dot(78,-51,6,'163877')+
    path('M22-80Q61-119 92-104Q78-91 62-92Q54-80 22-80','@cobalt')+
    path('M-3-69Q4-111 22-116Q44-102 0-69','@cobalt'))
  const tile = lotus+orbit(4,()=>scroll)
  await write(14,grad('cobalt','123576 3466b8 6eacce 2e63ae 173276'),
    base('f3f7ee')+repeat(6,j=>repeat(6,i=>move(167+i*230-230,9+j*215,0,.9,
      tile+move(119,116,0,.59,lotus)))))
}

// 15. Sunlit daisies and miniature honeybees.
{
  const daisy = orbit(12,i=>move(0,0,0,1-(i%3)*.035,
    path('M0-6C-14-12-18-55-6-59L0-56L6-59C18-55 14-12 0-6','@white','ebb450',1)+
    line('M0-21V-46','f8df9d',1.6)))+
    dot(0,0,24,'@honey')+orbit(12,()=>dot(0,-17,2,'cd6b16'))+orbit(7,()=>dot(0,-10,2.6,'ffdf64'))+
    dot(0,0,4,'d6831f')
  const bee = pair(path('M1-4C-8-63 53-54 35-22Q22-2 1-4','edf9fc','593427',3)+
    line('M2-8Q18-17 26-32','adccd0',2))+
    path('M-37 4L-53 10L-37 14Z','412b24')+oval(-7,8,35,24,'452a20')+
    path('M-33-5Q-17-23-7-13Q-24 8-11 29Q-19 29-29 23Q-36 8-33-5','ffbf33')+
    path('M-1-12Q31-4 24 16Q21 26 1 28Q-10 8-1-12','ffc122')+
    line('M31-2Q30-21 41-25M35-4Q45-17 54-12','432b1f',2.4)+
    dot(41,-25,3.2,'432b1f')+dot(54,-12,3,'432b1f')+dot(27,8,20,'4e3126')+
    dot(36,5,3.2,'fffdec')+oval(28,13,5,3,'f49878')
  const sprig = move(-39,36,66,.85,path('M0 0Q-28 2-50-42Q-2-49 0 0','78a64e')+
    line('M-40-33L-5-4','dee990',2))+
    move(43,-33,4,1,path('M0 0Q31 0 45-55Q-7-51 0 0','479565')+
      line('M36-43L9-9','c5e997',2))+daisy+move(63,39,25,.55,daisy)
  const groups = [[516,268,182],[151,422,97],[867,422,-77],[151,646,84],[867,646,-93],[513,718,0],[509,926,0],
    [324,519,71],[683,519,-45],[113,179,41],[893,170,-67],[523,71,-19],[89,876,97],[921,870,-96],
    [302,203,88],[718,205,23],[300,796,32],[717,800,-52]]
  await write(15,grad('white','ffffff fffefa fff5d5',false,'x2=".5" y2="1"')+
    grad('honey','ffe45a ffbc19 d36911',true,'cx=".4" cy=".35" r=".65"')+
    grad('sky','ffd262 ffb935 fbd367',false,'x2=".4" y2="1"'),
    base('@sky')+scatter(220,()=>dot(0,0,3,'fff2b7'))+repeat(6,j=>move(0,j*196-56,0,1,
      '<g stroke-dasharray="7 11">'+line('M0 32Q171 222 312 55T667 44T1044 75','c5822c',2.7)+'</g>'))+
    groups.map(([x,y,a],i)=>move(x,y,a,i<3?1:.8,
      move(-17,16,-9,1,sprig)+move(44,-42,-12,.71,bee))).join(''))
}

await mkdir(root+'output/pastel/',{recursive:true})
await sharp({create:{width:1600,height:800,channels:3,background:'#fff'}})
  .composite(chips).png().toFile(root+'output/pastel/collection.png')
