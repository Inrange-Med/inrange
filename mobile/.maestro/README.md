# End-to-end flows (Maestro)

Run on a real device or emulator with a build of the app installed:
`maestro test .maestro/` (needs `MOBILE` and `CODE`: a reviewer or test number and its fixed code, and `MOBILE_B` for the account-switch flow).

| Flow | Proves |
|---|---|
| 01-sign-in.yaml | sign-in by number and code reaches Home (FMEA 6) |
| 02-records.yaml | Records opens prescriptions, lab tests and payments without errors |
| 03-account-switch.yaml | after sign-out and a second sign-in, none of the first patient's name shows (FMEA 1) |
| 04-delete-reachable.yaml | Delete account is reachable in two taps from Profile and refuses without DELETE (Apple 5.1.1(v)) |
| 05-sign-out.yaml | sign-out returns to sign-in and Back cannot reopen the account |
