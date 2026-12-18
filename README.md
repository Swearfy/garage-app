# Garage app (prototype)

Vite + React + TypeScript, Tailwind 4 + daisyUI 5, PWA, Capacitor (Android).
Plan and todos are in the parent folder (`../PROGRESS.md`, `../TODO.md`).

## Run on the PC
    npm install
    npm run dev          # open the address it prints

## Android phone
Needs Android Studio installed once.
    npm run android:add  # first time only, creates the android/ folder
    npm run android      # builds, syncs and opens Android Studio; press Run with the phone plugged in

## Rules
- Calm UI: no animations (disabled globally in src/index.css), folded sections, full-word labels, 48 px targets.
- Only the two themes in src/index.css (garage-light, garage-dark). Use daisyUI semantic colours, never raw colours.
