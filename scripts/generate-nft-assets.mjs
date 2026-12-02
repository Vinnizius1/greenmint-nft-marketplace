import fs from 'node:fs'
import path from 'node:path'

const nftOutputDir = path.resolve('public/assets/nfts')
const avatarOutputDir = path.resolve('public/assets/avatars')

fs.mkdirSync(nftOutputDir, { recursive: true })
fs.mkdirSync(avatarOutputDir, { recursive: true })

const palettes = [
  { bg1: '#1C2E24', bg2: '#0E1913', accent: '#34D399', glow: '#D28A4C', shape: 'ape' },
  { bg1: '#2A1B14', bg2: '#140D0A', accent: '#E89B55', glow: '#93C5FD', shape: 'nomad' },
  { bg1: '#1E1633', bg2: '#0E0A19', accent: '#A78BFA', glow: '#2DD4BF', shape: 'vessel' },
  { bg1: '#162536', bg2: '#0B131C', accent: '#38BDF8', glow: '#F472B6', shape: 'bloom' },
  { bg1: '#2A1838', bg2: '#140B1C', accent: '#C084FC', glow: '#E89B55', shape: 'prism' },
  { bg1: '#30271E', bg2: '#18130E', accent: '#F5E6CC', glow: '#D28A4C', shape: 'baron' },
  { bg1: '#35220D', bg2: '#1A1006', accent: '#FBBF24', glow: '#F97316', shape: 'beat' },
  { bg1: '#23281A', bg2: '#11140C', accent: '#A3E635', glow: '#E89B55', shape: 'signal' },
  { bg1: '#172E2F', bg2: '#0B1718', accent: '#2DD4BF', glow: '#FDE047', shape: 'relic' },
  { bg1: '#331725', bg2: '#190B12', accent: '#FB7185', glow: '#F59E0B', shape: 'crest' },
  { bg1: '#1D2238', bg2: '#0D101C', accent: '#818CF8', glow: '#34D399', shape: 'cipher' },
  { bg1: '#2D2016', bg2: '#140D0A', accent: '#D28A4C', glow: '#F5F1EB', shape: 'oracle' },
  { bg1: '#152A26', bg2: '#091412', accent: '#10B981', glow: '#A78BFA', shape: 'sentinel' },
  { bg1: '#2B192E', bg2: '#150B17', accent: '#E879F9', glow: '#38BDF8', shape: 'monolith' },
  { bg1: '#332417', bg2: '#19110A', accent: '#F59E0B', glow: '#CFB28C', shape: 'crown' },
  { bg1: '#1B2735', bg2: '#0C1219', accent: '#60A5FA', glow: '#E89B55', shape: 'horizon' },
  { bg1: '#271E19', bg2: '#120D0A', accent: '#E89B55', glow: '#34D399', shape: 'ember' },
  { bg1: '#202630', bg2: '#0F1218', accent: '#F4F4F5', glow: '#D28A4C', shape: 'halo' },
]

function buildNftSvg(index, palette) {
  const angle = (index * 37) % 360
  const ringRadius = 115 + (index % 4) * 14
  const innerSize = 110 + (index % 3) * 18
  const offset = 250 - innerSize / 2
  const sig = `#${String(index + 1).padStart(2, '0')}`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500" role="img" aria-label="Kurio NFT Artwork ${sig}">
  <defs>
    <linearGradient id="bg-${index}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bg1}" />
      <stop offset="100%" stop-color="${palette.bg2}" />
    </linearGradient>
    <radialGradient id="glow-${index}" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.42" />
      <stop offset="65%" stop-color="${palette.glow}" stop-opacity="0.14" />
      <stop offset="100%" stop-color="${palette.bg2}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="facet-${index}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.95" />
      <stop offset="100%" stop-color="${palette.glow}" stop-opacity="0.85" />
    </linearGradient>
  </defs>
  <rect width="500" height="500" rx="28" fill="url(#bg-${index})" />
  <rect width="500" height="500" rx="28" fill="url(#glow-${index})" />
  <g opacity="0.18" stroke="${palette.accent}" stroke-width="1">
    <path d="M0 125 H500 M0 250 H500 M0 375 H500 M125 0 V500 M250 0 V500 M375 0 V500" />
  </g>
  <circle cx="250" cy="240" r="${ringRadius}" fill="none" stroke="${palette.accent}" stroke-width="2" stroke-dasharray="10 8" opacity="0.65" />
  <circle cx="250" cy="240" r="${ringRadius - 24}" fill="none" stroke="${palette.glow}" stroke-width="1.5" opacity="0.45" />
  <g transform="rotate(${angle} 250 240)">
    <rect x="${offset}" y="${offset - 10}" width="${innerSize}" height="${innerSize}" rx="22" fill="url(#facet-${index})" opacity="0.22" stroke="${palette.accent}" stroke-width="2.5" />
  </g>
  <polygon points="250,115 352,215 250,365 148,215" fill="url(#facet-${index})" opacity="0.86" />
  <polygon points="250,115 352,215 250,245" fill="#F5F1EB" opacity="0.28" />
  <polygon points="250,245 352,215 250,365" fill="#140D0A" opacity="0.28" />
  <circle cx="250" cy="222" r="28" fill="#140D0A" stroke="${palette.accent}" stroke-width="4" />
  <circle cx="250" cy="222" r="11" fill="${palette.glow}" />
  <rect x="34" y="424" width="124" height="36" rx="8" fill="#140D0A" fill-opacity="0.72" stroke="${palette.accent}" stroke-opacity="0.45" />
  <text x="50" y="447" fill="#F5F1EB" font-family="monospace" font-size="16" font-weight="700">KURIO ${sig}</text>
</svg>`
}

function buildHeroSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" role="img" aria-label="Kurio Genesis Showcase Artwork">
  <defs>
    <linearGradient id="hero-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#241612" />
      <stop offset="55%" stop-color="#140D0A" />
      <stop offset="100%" stop-color="#2E1C11" />
    </linearGradient>
    <radialGradient id="hero-orb" cx="50%" cy="46%" r="50%">
      <stop offset="0%" stop-color="#E89B55" stop-opacity="0.55" />
      <stop offset="55%" stop-color="#D28A4C" stop-opacity="0.18" />
      <stop offset="100%" stop-color="#140D0A" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="hero-prism" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F5F1EB" />
      <stop offset="45%" stop-color="#E89B55" />
      <stop offset="100%" stop-color="#B86B2E" />
    </linearGradient>
  </defs>
  <rect width="600" height="600" rx="32" fill="url(#hero-bg)" />
  <rect width="600" height="600" rx="32" fill="url(#hero-orb)" />
  <circle cx="300" cy="290" r="205" fill="none" stroke="#D28A4C" stroke-width="1.5" stroke-dasharray="14 10" opacity="0.5" />
  <circle cx="300" cy="290" r="158" fill="none" stroke="#CFB28C" stroke-width="1" opacity="0.35" />
  <polygon points="300,104 452,260 300,476 148,260" fill="url(#hero-prism)" opacity="0.92" />
  <polygon points="300,104 452,260 300,296" fill="#FFFFFF" opacity="0.28" />
  <polygon points="148,260 300,296 300,476" fill="#140D0A" opacity="0.35" />
  <circle cx="300" cy="274" r="44" fill="#140D0A" stroke="#F5F1EB" stroke-width="4" />
  <circle cx="300" cy="274" r="18" fill="#E89B55" />
  <rect x="44" y="502" width="212" height="44" rx="10" fill="#140D0A" fill-opacity="0.8" stroke="#D28A4C" stroke-opacity="0.6" />
  <text x="64" y="530" fill="#F5F1EB" font-family="monospace" font-size="18" font-weight="700">GENESIS #0001</text>
</svg>`
}

function buildAvatarSvg(initials, accent) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Avatar ${initials}">
  <rect width="128" height="128" rx="64" fill="#241612" />
  <circle cx="64" cy="64" r="58" fill="none" stroke="${accent}" stroke-width="4" />
  <text x="64" y="74" text-anchor="middle" fill="#F5F1EB" font-family="monospace" font-size="38" font-weight="700">${initials}</text>
</svg>`
}

fs.writeFileSync(path.join(nftOutputDir, 'hero-showcase.svg'), buildHeroSvg(), 'utf8')
palettes.forEach((palette, idx) => {
  const fileName = `nft-${String(idx + 1).padStart(2, '0')}.svg`
  fs.writeFileSync(path.join(nftOutputDir, fileName), buildNftSvg(idx, palette), 'utf8')
})

fs.writeFileSync(path.join(avatarOutputDir, 'avatar-alex.svg'), buildAvatarSvg('AR', '#E89B55'), 'utf8')
fs.writeFileSync(path.join(avatarOutputDir, 'avatar-maya.svg'), buildAvatarSvg('ML', '#34D399'), 'utf8')
fs.writeFileSync(path.join(avatarOutputDir, 'avatar-cyber.svg'), buildAvatarSvg('KR', '#A78BFA'), 'utf8')
fs.writeFileSync(path.join(avatarOutputDir, 'avatar-gold.svg'), buildAvatarSvg('GM', '#FBBF24'), 'utf8')

console.log('Generated 19 NFT artworks and 4 collector avatars.')
