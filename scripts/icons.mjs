// Генерирует SVG- и PNG-иконки приложения: npm run icons
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const icon = ({ radius, scale }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#00f0ff"/><stop offset="1" stop-color="#ff2bd6"/>
    </linearGradient>
    <radialGradient id="b" cx=".5" cy=".5" r=".7">
      <stop offset="0" stop-color="#1a1230"/><stop offset="1" stop-color="#07070c"/>
    </radialGradient>
    <filter id="f" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
    <g id="d" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="256" cy="256" r="176" stroke-width="16" stroke-dasharray="830 276" transform="rotate(-90 256 256)"/>
      <path d="M190 256H322M190 196V316M322 196V316M144 222V290M368 222V290" stroke-width="30"/>
    </g>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#b)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" stroke="url(#g)">
    <use href="#d" filter="url(#f)" opacity=".85"/>
    <use href="#d"/>
  </g>
</svg>`

const rounded = icon({ radius: 112, scale: 1 })
const full = icon({ radius: 0, scale: 0.82 })
writeFileSync('public/icon.svg', rounded)
const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 144 }).resize(size, size).png().toFile(`public/${name}`)
await Promise.all([
  png(rounded, 192, 'icon-192.png'),
  png(rounded, 512, 'icon-512.png'),
  png(full, 512, 'icon-maskable-512.png'),
  png(full, 180, 'apple-touch-icon.png'),
])
