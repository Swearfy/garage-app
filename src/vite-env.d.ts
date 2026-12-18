/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" on the public GitHub Pages build: ships an empty app, none of the owner's own notes. */
  readonly VITE_PUBLIC_BUILD?: string
  readonly VITE_PREVIEW?: string
}
declare const __APP_BUILD__: string
declare const __BUILD_ID__: string
