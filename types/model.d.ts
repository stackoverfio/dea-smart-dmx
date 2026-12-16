// Forma dei dati condivisi tra server e interfaccia (config salvata, show, patch, profili).
// Solo tipi: nessun codice. I file .mjs li usano con JSDoc, es. /** @param {import('../types/model.js').Config} config */

/** Deve restare allineato a `capabilities` in server/model.mjs. */
export type ChannelKind = 'dimmer'|'shutter'|'strobe'|'red'|'green'|'blue'|'white'|'amber'|'uv'
  |'pan'|'panFine'|'tilt'|'tiltFine'|'movementSpeed'|'colorWheel'|'gobo'
  |'goboRotation'|'prism'|'prismRotation'|'focus'|'zoom'|'frost'|'smoke'|'special'

export interface ChannelRange { min:number; max:number; name:string; [key:string]:unknown }

export interface Channel {
  index:number
  kind:ChannelKind
  name:string
  min:number
  max:number
  initial:number
  ranges:ChannelRange[]
  [key:string]:unknown
}

export interface FixtureMode { id:string; name:string; footprint:number; channels:Channel[] }

export interface FixtureProfile {
  version:1
  id:string
  manufacturer:string
  model:string
  category:string
  demo:boolean
  icon?:string
  modes:FixtureMode[]
  [key:string]:unknown
}

export interface Limits { xmin:number; xmax:number; ymin:number; ymax:number }
export interface Zone extends Limits { x:number; y:number }

export interface Calibration {
  limits:Limits
  invertX:boolean
  invertY:boolean
  rotation:number
  maxSpeed:number
  smoothing:number
  zones:Record<string,Zone>
}

export interface PatchFixture {
  id:string
  name:string
  profile:string
  mode:string
  universe:number
  address:number
  x:number
  y:number
  angle:number
  calibration?:Calibration
  [key:string]:unknown
}

export interface Group { id:string; name:string; fixtures:string[]; [key:string]:unknown }

export interface ProjectSettings {
  ip:string
  broadcast:boolean
  discovery:string
  rate:number
  manualUnicast?:string|null
  smokeLimitsEnabled:boolean
  smokeMax:number
  smokeCooldown:number
  smokeUnlimitedMax:number
  strobeMax:number
  [key:string]:unknown
}

/** Uno show (location): impianto, gruppi, scene e impostazioni di uscita. */
export interface Project {
  version:1
  name:string
  patch:PatchFixture[]
  groups:Group[]
  zones:string[]
  presets:unknown[]
  palettes:unknown[]
  layouts:unknown[]
  settings:ProjectSettings
  base:unknown
  smart:unknown
  music:{bpm:number; source:string}
  [key:string]:unknown
}

/** Configurazione salvata: libreria fixture e tutti gli show. */
export interface Config {
  version:1
  active:string
  projects:Record<string,Project>
  fixtures:FixtureProfile[]
  [key:string]:unknown
}
