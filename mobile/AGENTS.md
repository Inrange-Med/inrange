# inrange patient app (Expo SDK 55): rules for anyone working here

Read this first. The plan: `~/inrange-app-docs/mobile-app-plan.md`. Ground truth of every patient journey,
endpoint and type: `~/inrange-app-docs/patient-inventory.md`. Store and Indian-law rules: `~/inrange-app-docs/stores-and-law.md`.

## Shape
- `src/app/` routes (Expo Router). `(auth)` = sign-in; `(app)` = signed in (redirects to sign-in without a session); `(app)/(tabs)` = Home, Records, Profile.
- `src/kit/` the ONLY component kit (`import { ... } from "@m/kit"`): Screen, Text, Headline, Button, Card, Row, ChapterPill, SectionLabel, Notice, Empty, Skeleton, Spinner, StatusPill, Field, PhoneField, OtpField, Sheet, RangeBar, Wordmark, useLoad, color, space, type, radius. Extend the kit; never style a one-off copy of something it has. No hex values in screens: use `color.*`.
- `src/lib/` app plumbing (session hook, monitoring, app lock, update gate, remote config).
- `@/...` imports resolve to the WEB app's `../src`: use its services (`@/services/*`), types (`@/types/*`), formatting (`@/lib/format/*`) and validation (`@/lib/validation/*`) as they are. Never copy them. Five browser-only modules resolve to native shims in `src/shims` (apiClient with `apiDownload` and `onDataChanged`, authSession, env, firebasePhone, chatService). Do not edit anything outside `mobile/`.

## Parity and words
- Each screen mirrors its web counterpart in `../src/app/patient-dashboard/...`, `../src/app/onboarding/...`, `../src/app/consultation/...`: same steps, same order, same server calls, same wording (copy the sentences). Layout follows iOS and Android conventions instead of the web's.
- Brand kit v2: sage page, white cards, ink text, green only on the main button and "in range" moments. One main (green) button per screen; secondary actions are `kind="ghost"` or `"quiet"`. Section headlines via `Headline` (lowercase, two-tone). Screen titles stay sentence case (they carry names).
- Prescribed medicines ARE named inside the app (brand and molecule). Never in push text or anything shown outside the app.
- No em dashes, no exclamation marks, no AI-sounding lines. Errors name the exact problem and the fix (never a raw code).

## Every screen has
loading (Skeleton), empty (Empty with the next step), error (Notice with a retry), and success states; pull to refresh where it loads data (`Screen onRefresh`); 44pt+ tap targets; accessibilityLabel on anything without visible text; keyboard never covering the field.

## Safety (from the plan's FMEA)
- Never cache prescriptions, doses or results for offline display; `useLoad` always fetches.
- Prescriptions and lab results: block screenshots on that screen (`usePrivateScreen()` from `@m/lib/usePrivateScreen`; it allows capture only on the 10.0.2.2 emulator test build).
- Payment buttons stay `busy` until the server answers; never charge twice.
- Under-18: onboarding blocks it, as the web does.
- Nothing that looks like health data in console logs.

## Route map (one owner per route)
| Route | What |
|---|---|
| `(tabs)/index` | Home: the next-step card (all stages) |
| `(tabs)/records` | Prescriptions, Lab reports, Payments entry list |
| `(tabs)/profile` | Profile, consents, help, app lock, sign out, delete account |
| `onboarding/*` | onboarding questions, consent, first step choice |
| `lab-tests/book` | book a home blood test (address, package, slot) |
| `lab-tests/index`, `lab-tests/[id]` | lab bookings and one booking |
| `reports/upload`, `reports/index` | upload a report; reports list |
| `checkout` | the one checkout (Razorpay native) |
| `appointments/index`, `appointments/book` | consultations, booking, change time |
| `consultation/[id]` | pre-join check and the video call (100ms native) |
| `messages/index`, `messages/[doctorId]` | chat with the care team |
| `prescriptions/index` | prescriptions, PDF open/share |
| `payments`, `plans`, `care/index`, `care/cart` | payments history, plan, care page, medicine cart |
| `account/delete` | delete account (POST /api/patient/account/delete, see below) |

Account deletion endpoint (new, backend PR in flight): `POST /api/patient/account/delete` body `{ "confirm": "DELETE" }` -> `{ success: true, data: { deletedAt } }`. 404 before it ships: say "Account deletion is being switched on. Message your care team and we will delete it within 7 days."

## Checks
`npx tsc --noEmit` and `npx expo lint` before calling anything done. Run them through `/private/tmp/claude-501/heavy-fifo.sh` (shared machine lock), once per task, in the foreground.

---

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
