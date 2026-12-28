/**
 * The demo's pictures: drawn here, so there is no photo of anybody's to ship. Each is SVG text, turned into a JPEG like a real photo.
 * Vehicles sit in the upper half, because their card has its words along the bottom.
 */
const W = 1200, H = 800
const stops = (colours: string[]) => colours.map((c, i) => `<stop offset="${i / (colours.length - 1)}" stop-color="${c}"/>`).join('')
/** Top to bottom. */
const down = (id: string, ...colours: string[]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(colours)}</linearGradient>`
const glow = (id: string, ...colours: string[]) => `<radialGradient id="${id}">${stops(colours)}</radialGradient>`
const defs = (...d: string[]) => `<defs>${d.join('')}</defs>`
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`
const disc = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`
const oval = (x: number, y: number, rx: number, ry: number, fill: string, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`
const shape = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
const line = (d: string, colour: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
/** The same thing at each of these. */
const each = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('')
/** Always the same "random" spots. */
const spot = (i: number, n: number) => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1
const round = (x: number, y: number, r: number, i: number, n: number): [number, number] => { const a = (i / n) * Math.PI * 2; return [x + r * Math.cos(a), y + r * Math.sin(a)] }

const roadWheel = (x: number, y: number, r: number, spokes: number, metal: string) => disc(x, y, r, '#17181B') + disc(x, y, r * 0.93, 'none', 'stroke="#2C2E33" stroke-width="3"') + disc(x, y, r * 0.7, '#2A2D32')
  + each(spokes, (i) => { const [a, b] = round(x, y, r * 0.64, i, spokes); return line(`M${x} ${y} L${a} ${b}`, metal, r * 0.17) }) + disc(x, y, r * 0.68, 'none', `stroke="${metal}" stroke-width="${r * 0.07}"`) + disc(x, y, r * 0.16, '#50545C')

/** A quiet street in the evening, a red hatchback at the kerb. */
const hatchback = () => {
  const house = (x: number, w: number, top: number, wall: string, lit: number) => rect(x, top, w, 330 - top, wall) + shape(`M${x - 14} ${top} L${x + w / 2} ${top - 74} L${x + w + 14} ${top} Z`, '#3A2F3D')
    + rect(x + w * 0.72, top - 78, 26, 60, '#4A3A44') + each(2, (i) => rect(x + 28 + i * (w - 104), top + 32, 48, 62, i === lit ? '#FFD991' : '#5F5A70', 4) + rect(x + 51 + i * (w - 104), top + 32, 3, 62, wall))
  return defs(down('s', '#33476F', '#8F7596', '#F0A77F'), down('b', '#D9433F', '#B52A30', '#7C1A24'), down('g', '#DCE8F0', '#6E8596'), down('r', '#4B4A52', '#2B2A30'), glow('l', '#FFF3C4', '#FFE49A00'))
    + rect(-140, 0, 1480, 340, 'url(#s)') + oval(300, 330, 420, 120, '#5B5270') + oval(980, 335, 380, 95, '#51496A')
    + house(-190, 180, 196, '#86665F', 1) + house(20, 230, 176, '#7C5D62', 0) + house(290, 210, 190, '#8A6B66', 1) + house(850, 240, 170, '#765A66', 1) + house(1120, 240, 186, '#86665F', 0)
    + rect(-140, 322, 1480, 34, '#4F5A48') + rect(-140, 350, 1480, 22, '#8C8791') + rect(-140, 370, 1480, 8, '#6B6772') + rect(-140, 378, 1480, 700, 'url(#r)')
    + each(6, (i) => rect(-160 + i * 280, 610, 150, 12, '#C9C3BC', 4))
    + oval(600, 446, 400, 20, '#15141A', 'opacity=".7"')
    + shape('M232 392 C222 352 226 306 244 276 C262 250 300 238 334 214 C382 164 430 132 492 126 L618 125 C690 130 742 172 796 224 C862 230 928 246 954 282 C972 312 974 356 966 398 L930 408 L268 408 Z', 'url(#b)')
    + shape('M350 220 C392 176 434 152 494 148 L566 147 L566 224 L356 230 Z', 'url(#g)') + shape('M584 147 L616 147 C672 152 716 186 754 226 L584 225 Z', 'url(#g)')
    + shape('M440 172 L486 160 L430 226 L392 228 Z', '#FFFFFF', 'opacity=".28"') + shape('M636 158 L660 170 L628 224 L596 224 Z', '#FFFFFF', 'opacity=".22"')
    + line('M250 292 C420 262 700 252 944 286', '#FF8D7C', 5, 'opacity=".75"') + line('M574 146 L576 398', '#6B1620', 3) + line('M362 236 C356 300 372 360 392 398', '#6B1620', 3) + line('M770 236 C786 280 784 330 770 398', '#6B1620', 3)
    + rect(520, 262, 40, 9, '#7C1A24', 4) + rect(716, 262, 38, 9, '#7C1A24', 4) + shape('M742 214 C764 206 786 214 786 232 L752 234 Z', '#8F1F28')
    + shape('M902 262 C930 266 952 280 956 304 L916 298 Z', '#FFF6DC') + disc(945, 292, 70, 'url(#l)') + shape('M236 290 C240 274 252 264 266 262 L268 310 L234 322 Z', '#FF5B4D') + rect(290, 396, 620, 14, '#2A1418', 7) + rect(936, 344, 32, 26, '#2A1418', 6)
    + each(2, (i) => shape(`M${290 + i * 450} 408 A78 78 0 0 1 ${446 + i * 450} 408 Z`, '#190D12') + roadWheel(368 + i * 450, 388, 63, 5, '#C9CED6'))
}

/** A silver panel van on the drive, pines and hills behind it. */
const van = () => {
  const pine = (x: number, y: number, s: number, c: string) => rect(x - 5 * s, y - 10 * s, 10 * s, 26 * s, '#3B2F28') + each(3, (i) => shape(`M${x - (52 - i * 11) * s} ${y - i * 42 * s} L${x} ${y - (78 + i * 42) * s} L${x + (52 - i * 11) * s} ${y - i * 42 * s} Z`, c))
  return defs(down('s', '#6E9BB8', '#BFD6D8', '#F3E6CB'), down('b', '#F4F5F3', '#D5D9DA', '#949CA1'), down('g', '#47606F', '#1F2C35'), down('r', '#77716A', '#403C39'))
    + rect(-140, 0, 1480, 360, 'url(#s)') + shape('M-140 260 L0 300 C160 190 280 210 420 270 C560 170 720 160 860 250 C980 190 1100 200 1200 260 L1340 220 L1340 380 L-140 380 Z', '#8CA7A0') + shape('M-140 300 L0 330 C220 260 420 300 620 318 C840 270 1020 290 1200 320 L1340 330 L1340 400 L-140 400 Z', '#5F7F6B')
    + pine(80, 350, 1.25, '#2F5546') + pine(170, 356, 0.95, '#3A6450') + pine(1096, 350, 1.3, '#2F5546') + pine(1012, 356, 0.8, '#3A6450')
    + rect(-140, 366, 1480, 700, 'url(#r)') + each(80, (i) => oval(spot(i, 1) * 1480 - 140, 400 + spot(i, 2) * 560, 7, 3, '#8D867E')) + oval(600, 446, 470, 20, '#1D1B19', 'opacity=".65"')
    + shape('M162 402 L162 146 C163 104 184 84 224 82 L738 78 C800 78 834 96 868 146 L914 214 C972 226 1016 246 1026 290 L1032 402 Z', 'url(#b)')
    + shape('M752 104 C794 104 816 116 840 152 L880 212 L752 214 Z', 'url(#g)') + shape('M780 110 L806 118 L776 212 L754 212 Z', '#FFFFFF', 'opacity=".18"')
    + line('M738 86 L738 398', '#8A9297', 3) + line('M494 92 L494 398', '#8A9297', 3) + line('M900 226 C906 300 900 350 890 398', '#8A9297', 3) + line('M196 236 L494 236 M508 236 L728 236', '#AEB5B8', 4) + line('M508 118 L728 116', '#9AA2A6', 4)
    + rect(516, 254, 42, 11, '#6D757A', 5) + rect(758, 254, 40, 11, '#6D757A', 5) + rect(162, 340, 866, 22, '#5F676C', 6) + shape('M874 190 L908 190 L912 236 L880 238 Z', '#2A3238')
    + shape('M968 252 C1000 260 1018 276 1022 304 L984 300 Z', '#FFF9E3') + rect(162, 214, 16, 86, '#D2453B', 6) + rect(996, 366, 42, 24, '#4C5459', 8)
    + each(2, (i) => shape(`M${232 + i * 572} 404 A80 80 0 0 1 ${392 + i * 572} 404 Z`, '#17191B') + roadWheel(312 + i * 572, 388, 64, 8, '#AEB4BA'))
}

/** A retro motorbike in the garage. */
const motorbike = () => {
  const wheel = (x: number) => disc(x, 346, 92, 'none', 'stroke="#17171A" stroke-width="26"') + disc(x, 346, 76, 'none', 'stroke="#C9CDD2" stroke-width="5"') + each(18, (i) => { const [a, b] = round(x, 346, 74, i, 18); return line(`M${x} 346 L${a} ${b}`, '#9BA0A7', 1.6) }) + disc(x, 346, 34, 'none', 'stroke="#858A92" stroke-width="7"') + disc(x, 346, 13, '#50545C')
  return defs(down('w', '#5B4038', '#3A2A28'), down('f', '#6B6560', '#2E2B2A'), down('t', '#2E8B78', '#1A5C52', '#0E3A36'), down('m', '#C2C6CC', '#6C7179'), glow('l', '#FFE9B5CC', '#FFE9B500'))
    + rect(-140, 0, 1480, 420, 'url(#w)') + each(11, (r) => each(17, (i) => rect(-190 + i * 96 + (r % 2) * 48, 6 + r * 38, 88, 31, ['#6E4B40', '#64443B', '#744F43'][Math.floor(spot(i + 20 * r, 3) * 3)], 3)))
    + rect(60, 70, 230, 12, '#8A6A4C', 3) + each(5, (i) => rect(76 + i * 42, 70 - (30 + spot(i, 5) * 22), 30, 30 + spot(i, 5) * 22, ['#B4453B', '#3E6A86', '#D8A84A', '#56705A', '#8B8F97'][i], 4))
    + rect(930, 40, 200, 150, '#7E6247', 6) + each(6, (i) => line(`M${956 + i * 30} 62 L${956 + i * 30} ${120 + spot(i, 6) * 46}`, '#B9BEC6', 8)) + disc(600, 40, 380, 'url(#l)')
    + rect(-140, 412, 1480, 700, 'url(#f)') + oval(600, 446, 380, 18, '#141212', 'opacity=".75"')
    + wheel(368) + wheel(832)
    + line('M832 346 L752 150', '#A9AEB6', 17) + line('M832 346 L760 170', '#E4E7EB', 5) + line('M368 346 L520 306', '#2A2B30', 20) + line('M404 330 L452 196', '#50545C', 15) + line('M404 330 L452 196', '#A9AEB6', 7, 'stroke-dasharray="4 11"')
    + line('M452 196 L728 178 L668 372 L520 372 L452 196', '#1F2024', 17)
    + shape('M540 262 L690 252 L700 350 C700 372 684 380 662 380 L556 380 C536 380 528 366 530 348 Z', '#3A3D43') + shape('M566 196 L664 190 L672 268 L562 274 Z', 'url(#m)') + each(6, (i) => line(`M562 ${208 + i * 11} L672 ${201 + i * 11}`, '#565B63', 4)) + disc(592, 328, 34, 'url(#m)') + disc(592, 328, 20, '#7E848D') + disc(662, 326, 24, 'url(#m)')
    + line('M668 262 C716 300 700 384 640 392 L300 384', '#4A4E56', 20) + line('M668 262 C716 300 700 384 640 392 L470 388', '#D5D9DE', 13) + line('M462 388 L262 378', '#D5D9DE', 25) + line('M462 382 L266 373', '#FFFFFF', 4, 'opacity=".7"')
    + shape('M536 206 C536 150 574 118 640 118 C704 118 738 140 742 178 C712 204 600 214 536 206 Z', 'url(#t)') + shape('M566 164 C590 134 650 128 700 144 C660 144 610 150 580 176 Z', '#FFFFFF', 'opacity=".35"') + line('M552 190 C620 196 690 190 734 172', '#E9D9B0', 5) + disc(648, 116, 13, '#C9CDD2')
    + shape('M334 178 C390 162 480 172 548 182 L540 214 C470 212 400 214 350 208 C334 204 326 190 334 178 Z', '#5A3524') + each(7, (i) => line(`M${370 + i * 25} ${173 + i * 1.4} L${368 + i * 25} 208`, '#3E2318', 3)) + shape('M470 214 L546 212 L530 290 L486 268 Z', '#14473F')
    + shape('M262 300 C276 236 330 214 392 224 L388 238 C336 232 292 254 280 304 Z', '#1A5C52') + shape('M758 262 C800 232 866 240 912 290 L902 298 C862 258 806 254 766 276 Z', '#1A5C52') + rect(290, 214, 34, 20, '#E0453C', 6)
    + line('M752 150 C740 120 716 104 676 100', '#D5D9DE', 11) + line('M700 102 L664 99', '#17171A', 17) + line('M742 124 L758 74', '#8A8F97', 5) + oval(764, 66, 25, 15, '#2A2B30')
    + disc(794, 166, 37, '#2A2B30') + disc(804, 166, 31, '#FFF4D2') + disc(806, 166, 90, 'url(#l)') + disc(750, 142, 15, '#E4E7EB')
}

/** The back of the van with its doors open, from empty to finished. */
const vanBack = (stage: 0 | 1 | 2 | 3 | 4) => () => {
  const lined = stage >= 2
  return defs(down('s', '#86A6B8', '#DDE6E2'), down('b', '#F1F0EB', '#B9BCBC'), down('w', '#DDB580', '#B98F5A'), down('f', lined || stage === 1 ? '#8F6A45' : '#5B6064', '#4C3B2B'), down('d', '#4F7596', '#2C4863'), down('r', '#77716A', '#403C39'), glow('l', '#FFE9A8E0', '#FFE9A800'))
    + rect(0, 0, W, H, 'url(#s)') + rect(0, 610, W, 190, 'url(#r)') + oval(600, 706, 560, 26, '#1D1B19', 'opacity=".5"') + rect(130, 40, 940, 650, 'url(#b)', 54) + rect(214, 104, 772, 516, lined ? 'url(#w)' : '#80878B', 26)
    + (lined ? each(7, (i) => rect(214, 150 + i * 48, 772, 4, '#9C7442')) + rect(214, 104, 772, 30, '#E6C595', 15) : each(5, (i) => rect(300 + i * 140, 108, 30, 400, '#666D71', 4) + rect(300 + i * 140, 108, 6, 400, '#959C9F')) + each(2, (i) => rect(214, 210 + i * 130, 772, 18, '#6D7478')))
    + shape('M340 486 L860 486 L986 622 L214 622 Z', 'url(#f)') + (stage >= 1 ? each(6, (i) => line(`M${412 + i * 75} 488 L${312 + i * 115} 620`, '#5E432A', 3)) : each(7, (i) => line(`M${380 + i * 74} 488 L${270 + i * 110} 620`, '#474C50', 7)))
    + (stage === 1 ? rect(690, 520, 220, 24, '#D4AD75', 3) + rect(676, 544, 248, 24, '#B98F5A', 3) + rect(690, 568, 240, 24, '#D4AD75', 3) : '')
    + (stage === 2 ? each(3, (i) => rect(240 + i * 16, 330 + i * 14, 22, 230, '#C9A06C', 3)) + rect(760, 540, 120, 60, '#B4453B', 8) + line('M784 540 C784 510 856 510 856 540', '#7E2A24', 9) : '')
    + (stage >= 3 ? rect(226, 372, 748, 26, '#EBCB9A', 4) + [238, 476, 698, 936].map((x) => rect(x, 398, 26, 212, '#D4AD75', 3)).join('') + rect(226, 582, 748, 20, '#C9A06C', 3) : '')
    + (stage === 3 ? line('M264 400 L476 580', '#C29A62', 15) + rect(530, 336, 130, 36, '#D8A84A', 6) + line('M660 352 L720 352', '#6D7478', 8) : '')
    + (stage === 4 ? rect(226, 306, 748, 70, 'url(#d)', 24) + rect(240, 270, 196, 54, '#F5F0E4', 20) + rect(764, 270, 196, 54, '#F5F0E4', 20) + shape('M470 312 L700 312 L676 372 L486 372 Z', '#D98E5F') + each(4, (i) => line(`M${496 + i * 54} 314 L${504 + i * 50} 370`, '#F5F0E4', 4))
      + [268, 506, 728].map((x) => rect(x, 412, 206 - (x === 268 ? 0 : 6), 166, '#E2BD88', 6) + rect(x + 74, 436, 54, 10, '#3A2C1D', 5)).join('') + line('M224 136 C360 178 480 178 600 142 C720 178 840 178 976 136', '#3A2C1D', 3) + each(10, (i) => { const x = 262 + i * 75, y = 166 - 22 * Math.abs(Math.cos((i / 9) * Math.PI)) ** 3; return disc(x, y, 34, 'url(#l)') + disc(x, y, 6, '#FFF6D8') }) : '')
    + rect(62, 40, 104, 640, 'url(#b)', 16) + rect(1034, 40, 104, 640, 'url(#b)', 16) + rect(78, 110, 72, 200, '#34424B', 8) + rect(1050, 110, 72, 200, '#34424B', 8) + rect(132, 520, 34, 110, '#D2453B', 6) + rect(1034, 520, 34, 110, '#D2453B', 6) + rect(170, 640, 860, 44, '#565E63', 12)
}

/** Close to the edge of a wheel arch: rusty, or sanded back to clean metal. */
const arch = (clean: boolean) => () => defs(down('p', '#E3E6E6', '#AEB6B9'), glow('k', '#8A4A20', '#A35F2C', '#C98A4A00'), glow('m', '#D9DDE0', '#A8AEB3', '#C3C8CB'), down('t', '#2A2C30', '#101113'))
  + rect(0, 0, W, H, 'url(#p)') + line('M0 190 C400 150 800 150 1200 200', '#FFFFFF', 10, 'opacity=".6"') + line('M0 214 C400 172 800 172 1200 224', '#8E979B', 5)
  + (clean ? shape('M640 318 C700 230 880 250 950 330 C1010 400 1060 520 1040 610 C1010 560 980 470 900 410 C820 350 720 330 640 318 Z', 'url(#m)') + each(30, (i) => { const a = 700 + spot(i, 1) * 270, b = 288 + spot(i, 2) * 90 + (a - 700) * 0.28; return line(`M${a} ${b} l34 14`, i % 2 ? '#F2F4F5' : '#9BA2A7', 2, 'opacity=".7"') }) + line('M640 318 C700 230 880 250 950 330 C1010 400 1060 520 1040 610', '#D8C9A2', 9, 'stroke-dasharray="26 10"')
    : oval(850, 370, 210, 130, 'url(#k)') + oval(980, 500, 96, 140, 'url(#k)') + each(75, (i) => { const a = 700 + spot(i, 1) * 320, b = 280 + spot(i, 2) * 90 + Math.max(0, a - 760) * 0.62; return disc(a, b, 3 + spot(i, 4) * 15, ['#6B3415', '#94501F', '#B9713A', '#4C2610'][i % 4], 'opacity=".85"') }) + shape('M812 330 C840 312 880 330 892 356 C872 372 830 366 812 330 Z', '#2B1408'))
  // Last, so nothing of it lies over the dark inside.
  + shape('M150 800 C150 480 350 330 610 330 C870 330 1070 480 1070 800 Z', '#121315') + disc(610, 870, 400, 'url(#t)') + each(22, (i) => { const [a, b] = round(610, 870, 392, i, 44); return line(`M${a} ${1740 - b} L${610 + (a - 610) * 0.93} ${870 + (870 - b) * 0.93}`, '#34373C', 12) }) + disc(610, 870, 250, '#7C828A')
  + line('M150 800 C150 480 350 330 610 330 C870 330 1070 480 1070 800', clean ? '#C4CACD' : '#98A1A5', 24)

/** A front brake with the wheel off: worn and rusty, or new. */
const brake = (fresh: boolean) => () => defs(glow('d', ...(fresh ? ['#C9CED4', '#EEF1F4', '#B7BDC4'] : ['#8F8178', '#A8998D', '#7A5B45'])), down('c', ...(fresh ? ['#D9443B', '#962420'] : ['#77604F', '#463730'])), down('w', '#34373D', '#17181B'))
  + rect(0, 0, W, H, 'url(#w)') + shape('M60 800 C40 360 300 40 640 40 C960 40 1160 320 1160 800 Z', '#0F1012') + line('M930 60 C900 200 960 420 900 760', '#3E434B', 46) + line('M986 40 C966 220 1010 420 966 800', '#C94F2C', 15, 'stroke-dasharray="20 14"')
  + disc(560, 430, 318, fresh ? '#8D949C' : '#5E4636') + disc(560, 430, 304, 'url(#d)') + each(fresh ? 5 : 9, (i) => disc(560, 430, 176 + i * (fresh ? 26 : 14), 'none', `stroke="${fresh ? '#FFFFFF' : i % 2 ? '#5E4636' : '#C7B9AC'}" stroke-width="${fresh ? 2 : 4}" opacity=".5"`)) + disc(560, 430, 138, fresh ? '#5D646D' : '#6B4A34') + disc(560, 430, 66, '#2A2C31')
  + each(5, (i) => { const [a, b] = round(560, 430, 100, i, 5); return disc(a, b, 16, '#17181B') + disc(a - 3, b - 3, 9, fresh ? '#C9CED4' : '#8F7460') }) + (fresh ? '' : each(40, (i) => { const [a, b] = round(560, 430, 145 + spot(i, 1) * 165, spot(i, 2) * 40, 40); return disc(a, b, 3 + spot(i, 3) * 8, '#8A4A20', 'opacity=".7"') }))
  + shape('M690 150 C800 180 890 290 896 420 C898 470 880 500 846 502 L770 500 C776 400 730 300 640 250 Z', 'url(#c)') + shape('M664 232 C748 276 800 372 798 498 L770 500 C776 400 730 300 640 250 Z', fresh ? '#F0C15A' : '#3A2C24') + disc(806, 286, 22, '#C9CED4') + disc(846, 408, 22, '#C9CED4') + line('M872 340 C960 340 950 240 1010 210', '#17181B', 17)

/** A rusty bolt on an exhaust flange. */
const bolt = () => defs(down('p', '#6B5D55', '#3C332F'), down('b', '#B5895F', '#6E4A2E'), down('w', '#23252A', '#131417')) + rect(0, 0, W, H, 'url(#w)') + rect(-40, 300, 1280, 230, 'url(#p)') + rect(-40, 330, 1280, 26, '#8D7C70', 0, 'opacity=".5"') + rect(470, 150, 260, 520, '#57493F', 26) + rect(700, 160, 26, 500, '#3A302A', 12) + each(70, (i) => disc(spot(i, 1) * W, 300 + spot(i, 2) * 230, 3 + spot(i, 3) * 13, ['#8A4A20', '#A8683A', '#5E3417'][i % 3], 'opacity=".55"'))
  + disc(600, 410, 142, '#2B221D') + disc(600, 402, 132, '#7C6656') + shape(`M${each(6, (i) => { const [a, b] = round(600, 396, 104, i, 6); return `${i ? 'L' : ''}${a} ${b} ` })}Z`, 'url(#b)') + disc(600, 396, 66, '#A87A50') + line('M546 420 L590 384 L612 412 L660 366', '#4C2F1A', 9) + each(26, (i) => { const [a, b] = round(600, 396, spot(i, 5) * 92, spot(i, 6) * 26, 26); return disc(a, b, 3 + spot(i, 7) * 8, '#6B3415', 'opacity=".6"') })

/** A new headlight bulb, lit. */
const headlight = () => defs(down('w', '#1C2028', '#0C0E12'), glow('l', '#FFFDF0', '#FFEFC0', '#FFE09A00'), down('c', '#8D98A5', '#3C444E')) + rect(0, 0, W, H, 'url(#w)') + shape('M120 250 C300 130 820 110 1080 260 C1130 400 1060 600 900 640 C640 700 300 660 180 560 C110 480 90 340 120 250 Z', 'url(#c)') + shape('M156 268 C320 164 810 146 1044 280 C1086 400 1030 570 884 606 C640 660 320 622 210 536 C146 470 130 344 156 268 Z', '#1A1E25') + disc(470, 390, 206, '#5B6571') + disc(470, 390, 188, '#AEB8C2') + disc(470, 390, 300, 'url(#l)') + disc(470, 390, 60, '#FFFFFF')
  + disc(842, 400, 132, '#4C5560') + disc(842, 400, 116, '#77828E') + disc(842, 400, 44, '#2A3038') + line('M250 210 C500 150 800 150 980 226', '#FFFFFF', 8, 'opacity=".4"') + each(6, (i) => rect(660 + i * 58, 560 - i * 8, 40, 14, '#F0C15A', 7))

/** A motorbike side panel on the bench: cracked, or filled and sanded. */
const panel = (sanded: boolean) => () => defs(down('b', '#8B6A49', '#5E452E'), down('p', '#2E8B78', '#14473F')) + rect(0, 0, W, H, 'url(#b)') + each(6, (i) => rect(0, i * 138, W, 5, '#4A3522') + line(`M${60 + spot(i, 1) * 300} ${70 + i * 138} C400 ${50 + i * 138} 700 ${90 + i * 138} 1140 ${64 + i * 138}`, '#A8845E', 4, 'opacity=".45"'))
  + shape('M230 590 C190 420 260 220 470 170 C680 130 900 180 990 300 C1030 400 960 540 820 610 C640 690 330 700 230 590 Z', '#2A1D12', 'opacity=".45" transform="translate(14 22)"') + shape('M230 590 C190 420 260 220 470 170 C680 130 900 180 990 300 C1030 400 960 540 820 610 C640 690 330 700 230 590 Z', 'url(#p)') + line('M282 552 C250 420 310 262 484 214 C660 176 830 206 928 304', '#74C4B0', 9, 'opacity=".55"') + disc(296, 566, 17, '#17181B') + disc(930, 330, 17, '#17181B') + disc(500, 218, 17, '#17181B')
  + (sanded ? oval(650, 430, 190, 112, '#B9C4BE') + oval(650, 430, 150, 82, '#D8CBB0') + oval(640, 424, 96, 44, '#E8DFCB') + each(20, (i) => line(`M${520 + spot(i, 1) * 230} ${370 + spot(i, 2) * 110} l38 -10`, '#A6A08F', 2)) + rect(900, 600, 190, 110, '#B4683C', 10, 'transform="rotate(-14 995 655)"') + rect(900, 600, 190, 30, '#D9A06E', 8, 'transform="rotate(-14 995 655)"')
    : line('M560 300 L610 372 L586 420 L668 470 L650 520 L720 590', '#0A1F1C', 11) + line('M610 372 L700 350 L742 384 M668 470 L752 452', '#0A1F1C', 7) + line('M566 298 L616 370 L593 418', '#8FD3C3', 3))

/** A scratch across a red door. */
const scratch = () => defs(down('p', '#D9433F', '#9C222A'), glow('g', '#FFFFFF66', '#FFFFFF00')) + rect(0, 0, W, H, 'url(#p)') + oval(380, 180, 560, 190, 'url(#g)') + line('M0 520 C400 480 800 480 1200 540', '#6B1620', 12) + line('M0 536 C400 496 800 496 1200 556', '#FF8D7C', 4) + rect(860, 610, 220, 48, '#7C1A24', 24) + rect(866, 612, 208, 20, '#E8645C', 10)
  + line('M300 260 C460 300 620 330 880 400', '#F3E9E4', 9) + line('M320 280 C480 318 640 346 850 408', '#6D7278', 5) + line('M420 262 C520 290 600 300 700 330', '#F3E9E4', 4)

/** A workbench against the garage wall, the frame standing. */
const benchFrame = () => defs(down('w', '#B9B4AB', '#8C877F'), down('f', '#6B6560', '#3A3634'), down('t', '#E2BD88', '#B98F5A')) + rect(0, 0, W, 560, 'url(#w)') + rect(0, 560, W, 240, 'url(#f)') + rect(140, 60, 420, 220, '#8F6F4E', 8) + each(7, (i) => line(`M${184 + i * 54} 92 L${184 + i * 54} ${170 + spot(i, 3) * 76}`, ['#C9CED4', '#B4453B', '#C9CED4', '#D8A84A'][i % 4], 13))
  + oval(620, 700, 470, 22, '#1D1B19', 'opacity=".45"') + [230, 960].map((x) => rect(x, 380, 44, 320, '#C9A06C', 4) + rect(x + 56, 400, 30, 280, '#A9814F', 4)).join('') + rect(240, 580, 780, 36, '#C9A06C', 4) + rect(180, 340, 880, 52, 'url(#t)', 6) + rect(180, 340, 880, 12, '#F0D5A8', 6) + rect(700, 292, 170, 48, '#D8A84A', 8) + line('M870 316 L940 316', '#6D7478', 13) + rect(420, 318, 180, 22, '#3E6A86', 5)

// ---- things in the inventory, square, on a plain mat ----
const mat = (inner: string, ...d: string[]) => () => defs(glow('mat', '#4A5058', '#2B2F35'), ...d) + rect(0, 0, 600, 600, 'url(#mat)') + inner
const tilt = (deg: number, inner: string) => `<g transform="rotate(${deg} 300 300)">${inner}</g>`
const steel = down('st', '#EEF1F4', '#8D949C')
const things = {
  torque: mat(tilt(-38, rect(40, 288, 520, 34, '#0E1013', 17, 'opacity=".5"') + rect(150, 280, 330, 32, 'url(#st)', 10) + rect(40, 270, 150, 52, '#B4302C', 22) + each(6, (i) => rect(60 + i * 19, 274, 6, 44, '#7E1F1D', 3)) + rect(196, 284, 90, 24, '#F0C15A', 4) + each(7, (i) => rect(204 + i * 11, 284, 2, 12, '#3A2C1D')) + disc(508, 296, 46, 'url(#st)') + disc(508, 296, 26, '#50545C') + rect(494, 282, 28, 28, '#17181B', 3)), steel),
  jack: mat(oval(300, 452, 250, 22, '#0E1013', 'opacity=".6"') + shape('M70 420 L110 350 L440 330 L530 380 L530 430 L70 430 Z', '#C2352F') + shape('M110 350 L440 330 L456 344 L118 364 Z', '#F07A6B') + line('M180 380 L410 238', '#8E1F1D', 44) + line('M184 372 L404 236', '#D9534A', 10) + rect(360, 196, 110, 26, '#2A2C31', 8) + rect(390, 218, 50, 32, '#50545C', 6) + line('M112 360 L52 110', '#C9CED4', 17) + line('M58 134 L50 92', '#17181B', 26) + [118, 492].map((x) => disc(x, 430, 38, '#17181B') + disc(x, 430, 16, '#8D949C')).join('')),
  meter: mat(tilt(8, rect(178, 90, 250, 410, '#0E1013', 34, 'opacity=".5"') + rect(168, 78, 250, 410, '#F0B93A', 34) + rect(186, 96, 214, 374, '#2B2E34', 24) + rect(206, 118, 174, 92, '#B8CBB0', 8) + line('M240 142 L240 186 M268 142 L294 142 L294 164 L268 164 L268 186 L294 186 M322 142 L322 186 L348 186 L348 142 Z', '#26302A', 7) + disc(293, 322, 66, '#17181B') + disc(293, 322, 48, '#50545C') + line('M293 322 L322 288', '#FFFFFF', 9) + disc(240, 432, 14, '#17181B') + disc(293, 432, 14, '#D2453B') + disc(346, 432, 14, '#17181B')) + line('M300 440 C300 560 420 560 540 500', '#D2453B', 11) + line('M240 430 C220 560 120 560 60 480', '#17181B', 11)),
  sander: mat(oval(300, 470, 190, 26, '#0E1013', 'opacity=".6"') + rect(140, 418, 320, 40, '#B4683C', 12) + rect(140, 400, 320, 26, '#2A2C31', 10) + shape('M176 400 C170 280 210 180 320 170 C410 166 450 220 440 290 C436 330 424 370 424 400 Z', '#2C7A8C') + shape('M206 340 C206 260 240 206 312 200 C260 230 236 280 236 344 Z', '#7CC4D2', 'opacity=".6"') + rect(250, 146, 130, 40, '#1C5563', 18) + shape('M176 330 L88 356 L88 396 L176 396 Z', '#50545C') + line('M430 230 C520 210 520 110 580 90', '#17181B', 15) + rect(290, 290, 90, 22, '#F0C15A', 6)),
  oil: mat(oval(300, 512, 150, 20, '#0E1013', 'opacity=".6"') + shape('M180 200 C180 160 220 150 250 146 L250 100 L340 100 L340 146 C400 150 426 176 426 220 L426 480 C426 500 414 510 396 510 L208 510 C190 510 180 500 180 482 Z', 'url(#oil)') + rect(244, 66, 102, 44, '#B4302C', 8) + shape('M356 190 C392 192 396 214 396 250 L396 312 C396 330 372 330 372 312 L372 250 C372 226 366 218 346 216 Z', '#22262C') + rect(200, 300, 206, 160, '#F3EBDA', 10) + shape('M250 420 C224 384 270 352 276 326 C290 352 326 384 300 420 C288 436 262 436 250 420 Z', '#D8942F') + rect(322, 336, 66, 13, '#3A2C1D', 5) + rect(322, 362, 52, 10, '#9C8F78', 5) + rect(322, 384, 60, 10, '#9C8F78', 5), down('oil', '#5C6B7C', '#2E3843')),
  drill: mat(oval(290, 516, 150, 18, '#0E1013', 'opacity=".6"') + shape('M120 160 C120 130 140 116 170 116 L400 116 L420 140 L420 210 L400 232 L300 236 L322 420 L212 420 L196 236 C150 236 120 216 120 190 Z', '#2C8C6C') + shape('M150 140 L392 136 L392 152 L150 158 Z', '#8FDCC0', 'opacity=".6"') + rect(182, 416, 168, 86, '#22262C', 14) + rect(198, 432, 136, 20, '#F0C15A', 5) + rect(418, 142, 64, 66, '#50545C', 10) + rect(480, 156, 26, 40, '#2A2C31', 5) + rect(504, 170, 76, 11, '#C9CED4', 4) + shape('M306 250 L340 252 L330 306 L312 306 Z', '#17181B')),
}

/** The vehicles are shown smaller and higher than they are drawn: the lower half of their card is words. */
const onCard = new Set<DemoPicture>(['hatchback', 'van', 'motorbike'])
const scenes = { hatchback, van, motorbike, van0: vanBack(0), van1: vanBack(1), van2: vanBack(2), van3: vanBack(3), van4: vanBack(4), rust: arch(false), bareMetal: arch(true), brakeOld: brake(false), brakeNew: brake(true), bolt, headlight, panelCracked: panel(false), panelSanded: panel(true), scratch, benchFrame }
export type DemoPicture = keyof typeof scenes | keyof typeof things

export async function demoPicture(name: DemoPicture): Promise<{ blob: Blob; width: number; height: number }> {
  const thing = name in things, width = thing ? 600 : W, height = thing ? 600 : H
  const body = thing ? things[name as keyof typeof things]() : scenes[name as keyof typeof scenes]()
  const img = new Image()
  img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${onCard.has(name) ? '-110 40 1420 947' : `0 0 ${width} ${height}`}">${body}</svg>`)}`
  await img.decode()
  const c = document.createElement('canvas'); c.width = width; c.height = height
  c.getContext('2d')!.drawImage(img, 0, 0)
  return { blob: await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.85)), width, height }
}
