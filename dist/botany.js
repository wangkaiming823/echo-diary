// Standalone ink-and-gouache sprigs. The root of each drawing sits at (50,123)
// in a 100 × 128 box. No shared paint IDs, including when printed together.
export const flowerNames = ['雏菊','向日葵','郁金香','风铃草','紫罗兰','月见草']

const wash = (color,d) => `<path fill="#${color}" d="${d}"/>`
const pen = (color,w,d) => `<path fill="none" stroke="#${color}" stroke-width="${w}" d="${d}"/>`
const dot = (color,r) => `<circle r="${r}" fill="#${color}"/>`
const place = (x,y,a,s,art) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${art}</g>`

function daisy(light) {
  return [
    wash(light?'a5d6c8':'91c8bf','M-11-17Q-9-39 3-34Q9-33 9-20C20-38 33-24 24-13C43-18 38 2 24 4C41 14 28 30 15 18C22 36 4 41 0 22C-6 43-22 33-16 19C-37 30-39 11-23 6C-44 1-36-16-22-12C-35-28-18-34-11-17'),
    wash('e1f6de','M-10-7C-34-21-20-39-8-20L1-6C11-39 33-29 19-13L7-1C40-6 36 16 14 10L3 4C19 32-5 42-6 20V4C-31 31-40 10-20 4Z'),
    wash('fffef0','M-5-6C-14-40 11-42 7-19L4-6C26-27 43-12 21-5L6 0C38 5 24 31 12 14L3 4C8 42-18 38-10 15L-5 4C-25 29-43 10-23 4L-6-1C-42 0-36-24-18-14Z'),
    pen('c2e1cd',1.8,'M-10-4l-8-3M1-10v-8M10-5l8-5M7 6l7 7M-5 8l-3 10M-9 3l-9 6'),
    dot('d99236',11.3),wash('ffca50','M-11 0C-12-12 10-17 10-2C8 10-10 10-11 0'),
    pen('fff0a1',3,'M-7-3l1-1M-2-7h2M4-4h.3M-2-1h1'),
    pen('de8b31',2,'M-5 4h.5M1 3h.5M6 1h.4'),
  ].join('')
}

function sunflower(light) {
  return [
    wash('db812d','M-19-10Q-29-21-22-28Q-14-28-10-19Q-11-33-4-35Q2-32 3-24Q13-35 18-30Q20-26 17-17Q25-24 32-18Q34-11 24-7Q34-8 36 1Q33 8 23 7Q35 13 31 21Q24 24 16 17Q23 28 15 33Q9 33 6 24Q6 35-3 36Q-10 33-9 23Q-17 32-25 27Q-27 20-20 16Q-34 20-35 12Q-35 6-24 3Q-37-1-34-8Q-31-13-19-10'),
    wash(light?'ffde57':'ffc53c','M-19-8Q-37-12-31-21Q-22-23-14-16Q-23-31-14-34Q-6-32-4-18Q-1-38 9-35Q16-31 9-17Q19-35 26-26Q30-20 17-10Q33-22 35-10Q35-3 20-2Q39 1 34 10Q29 14 18 8Q34 21 24 27Q19 29 11 16Q15 34 6 34Q-2 32 1 18Q-6 36-16 32Q-21 28-11 16Q-25 32-30 20Q-31 14-18 9Q-36 16-36 4Q-35-4-19-3'),
    pen('ffe882',2.7,'M-23-16l7 5M-14-28l5 10M4-30l-1 8M21-23l-5 6M29-10l-7 3M-30 3l8-1'),
    pen('e99229',2.6,'M-15-4l-9-3M-14 5l-6 5M-6 14l-3 8M6 15l2 7M14 9l6 5M14 1l10 2M9-13l4-8'),
    dot('b76731',17.6),dot('844833',14.2),
    pen('f3ad49',3,'M-10 4h.2M-11-2h.4M-7-7l1-1M-1-11h1M6-9l1 1M10-3h.3M9 4h.2M3 9h.4M-4 9h.2'),
    pen('bc7538',3,'M-5 1h.3M0-5h.3M4 0h.4M0 4h.2'),
  ].join('')
}

function tulip(light) {
  return [
    wash('d45452','M-25 0L-14-22L-8-16Q-6-25 2-32Q10-28 14-18L19-21L25 1L0 28Z'),
    wash('ffb185','M-13-2Q-10-20 1-27Q10-22 15-3L5 20Z'),
    wash(light?'fc917d':'f97d70','M-1 31C-32 29-30 3-29-28Q-9-23 2-9Q9-22 30-27C29-11 37 32-1 31'),
    wash('e55b55','M-1 31Q-23 24-19-13Q-6-10 2-2C13-13 19-17 29-18C31 3 27 33-1 31'),
    wash(light?'ffa78d':'ff9178','M-1 31C-8 24-14 7-3-16Q13-6 15 11Q11 26-1 31'),
    wash('fa7765','M-1 31Q-2 9 14-4Q21-10 30-12Q29 30-1 31'),
    pen('ffce9e',3.1,'M-24-20q-2 15 2 21m2 6 2 4M-4-6l-1 7M16-13l7-6'),
    pen('d84e51',2.2,'M6 25q11-7 15-17M-8 24l-5-8'),
  ].join('')
}

function bell(light) {
  return [
    wash('608e78','M-17-19Q-8-28-1-27Q8-29 16-23L11-15L-12-13Z'),
    wash('5268aa','M-31 17C-12 34 17 33 32 12L0 2Z'),
    pen('f4cb63',3.1,'M-6 18l1 10M2 22l2 11M10 18l2 9'),
    pen('ffec9c',5.2,'M-5 28v1M4 32v2M12 27v1'),
    wash(light?'91b8eb':'859fe0','M-31 17C-20 3-29-20-7-23C20-31 19 1 32 12Q31 20 23 18Q16 30 8 21Q3 33-7 23Q-15 28-21 18Q-28 21-31 17'),
    wash('657dc2','M-31 17Q-11 1-13-12Q-12 15-21 18Q-26 20-31 17M-7 23Q1 10-5-20Q5-5 8 21Q4 30-7 23M23 18Q22 0 10-18Q17-15 21-6Q24 6 32 12Q32 18 23 18'),
    wash('a7cee8','M-21 18Q-12 1-9-18Q-5-13-7-1Q-9 12-16 18M3-16Q9-4 11 16Q14 8 12 1T3-16'),
    pen('d6f2ed',2.8,'M-18-4l3-9M-7-14l.5 5M11-9l3 5M-28 16l5 1M-17 21l4 1M-3 25h4M13 22l4-1'),
  ].join('')
}

function violet(light) {
  return [
    wash('815699','M0 12C-41-17-22-45-4-33Q0-29 1-21C6-45 39-33 26-12Q19 0 0 12'),
    wash('b68bce','M-3-3C-10-4-29-27-15-31Q-5-35-4-16L1-2C3-35 26-38 24-24Q23-15 3-3'),
    wash('926abd','M1 10C-18 33-39 15-35 2Q-31-15-7-4L2 0C27-23 42-6 33 9Q27 20 1 10'),
    wash(light?'d4ace6':'c39ada','M0 6C-22 24-37 12-32-1Q-27-10-12-5M3 3Q20-16 31-7C41 6 22 19 3 9'),
    wash('a374c7','M0 0C12 1 31 19 16 30Q8 36 1 33C-10 41-32 19-7 5Z'),
    wash(light?'e5c7ed':'d4b4e6','M0 0C9 3 28 23 9 29Q5 31 0 28Q-8 35-15 26Q-20 15 0 0'),
    wash('fbebea','M-9-6L0-2L8-8L5-1L19 0L7 5L10 17L1 12L-8 18L-5 6L-20 5L-6 1Z'),
    pen('815699',1.7,'M-4-1l-12-2M-6 2l-12 2M4 0l11-5M5 3l12-1M0 8l-1 10M2 9l6 5M-3 7l-7 7'),
    dot('fcae43',5.8),pen('fff188',4,'M-2-1h4'),
    pen('eccfee',2.6,'M-28-1l4-1M-17-25l3-2M13-25l3-1M23-6h3'),
  ].join('')
}

function primrose(light) {
  return [
    wash('dd8363','M-1-3C-2-44 28-37 29-22C41-19 30-5 9 0C31-5 43 20 24 24C23 37 5 36 0 11C-1 36-28 43-26 24C-43 14-32 1-9 1C-38-3-38-26-23-24C-20-37-3-33-1-3'),
    wash(light?'ffd6a6':'ffbc9b','M0 0C-12-21 19-45 25-22C38-20 26 1 5 1C31-2 41 18 22 22C21 35 0 29-1 6C-1 28-22 41-24 21C-41 18-30-3-3 2C-34 4-40-20-21-22C-14-39 0-17 0 0'),
    wash('fff0bd','M0 0Q-4-17 7-20L8-11L19-15L17-9L24-7L4 1L20 3L15 7L18 15L10 13L8 20L-1 5L-4 21L-9 15L-16 17L-14 9L-22 7L-4 2L-20-2L-14-7L-18-14L-10-12L-8-20Z'),
    pen('f6b168',2.1,'M-4 5l-11 9M5-4l14-12M5 3l10 8M-6-2l-12-11'),
    dot('ea9a43',7.5),pen('fffad5',2.8,'M-8-6L8 6M-6 8L6-8'),
    pen('ffe47b',3.7,'M-1-12v1M-11 2v1M11 0v1M0 12v1'),
    pen('ffefd3',2.5,'M-20-15l-5-1M13-23l3-2M26 12l1 2M-19 21l3 4'),
  ].join('')
}

const heads = [daisy,sunflower,tulip,bell,violet,primrose]
const budColors = ['f7ffef','ffcc51','ff8472','8daee6','ba91dd','ffbf96']
const stem = '408065'

function leaves(i,light) {
  const green = light ? '8fba65' : '73ad77'
  if (i===2 || i===3) return [
    wash(stem,'M50 122Q17 112 14 72Q40 75 50 122M50 123Q56 99 91 93Q78 118 50 123'),
    wash(green,'M14 72Q36 85 50 122Q16 100 14 72M55 117Q60 98 91 93Q69 115 55 117'),
    pen('cfe29b',2.1,'M21 82l6 10M65 108l10-6'),
    wash('519277','M48 122Q31 124 20 109Q41 110 48 122'),
  ].join('')
  return [
    wash(stem,'M44 100C29 106 14 98 8 78Q34 70 44 100M49 117Q61 92 93 97Q78 123 49 117'),
    wash(green,'M8 78Q37 72 44 100Q30 85 8 78M49 117Q61 92 93 97Q68 111 49 117'),
    pen('cee094',1.9,'M22 81l11 7M66 106l11-5'),
    pen('58916d',2,'M44 102L29 90l-6-1M29 90l-1-5M61 112l10-4'),
    wash('57976f','M50 122C39 117 32 127 19 107Q41 105 50 122'),
    wash(green,'M19 107Q40 106 50 122Q35 111 19 107'),
  ].join('')
}

export function flowerSvg(mood,variant=0,full=false) {
  const i = Number.isInteger(mood) && mood>=0 && mood<heads.length ? mood : 0
  const v = Number.isInteger(variant) && variant>=0 && variant<12 ? variant : 0
  const light = v%4 < 2
  const x = [44,47,43][v%3], y = [41,39,42][v%3]
  const angle = [-6,3,-10][v%3]
  const body = i===3
    ? `M50 123Q54 89 68 47C79 11 56 2 ${x-3} ${y-25}`
    : `M50 123Q37 81 ${x} ${y}`
  const branch = i===3 && full ? 'M50 119Q57 88 65 73Q73 54 82 69' : 'M50 119Q56 94 76 80'
  const art = heads[i](light)
  const twin = full ? place(77,79,18,.48,`<g class="blossom-twin">${art}</g>`) :
    place(76,78,31,1,
      wash(budColors[i],'M0 8C-11 1-6-8 0-10C6-7 11 3 0 8') +
      wash(stem,'M0 9Q-7 8-7-1L0 4L7-2Q7 8 0 9'))
  return `<g stroke-linejoin="round" stroke-linecap="round"${v%2 ? ' transform="translate(100 0) scale(-1 1)"' : ''}>` +
    pen(stem,4,body) + pen(stem,3,branch) + leaves(i,light) +
    place(x,y,angle,1,`<g class="blossom-head">${art}</g>`) + twin + '</g>'
}
