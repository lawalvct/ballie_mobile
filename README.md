# Ballie Mobile

Native-first Ballie companion app built with Expo SDK 57, React Native, Expo Router and TypeScript.

## Foundation

- Secure token storage with Expo SecureStore
- SQLCipher-encrypted SQLite database with a durable offline outbox
- Backend-aligned device registration, bootstrap, pull, push and conflict handling
- Background sync using the operating system scheduler
- React Query for server state and Zustand for focused client state
- Four-area mobile navigation: Home, Sales, Money and More

## Local setup

1. Copy `.env.example` to `.env.local` when a non-production API URL is needed.
2. Run `npm install`.
3. Install a Ballie development build on the device. To create one with EAS:

   ```bash
   npx eas build --profile development --platform android
   ```

4. Start Metro and open the installed development client:

   ```bash
   npm run android
   ```

Use a development build for SQLCipher, background tasks and native authentication. Expo Go is not the target runtime for this project.

For a temporary layout-only preview in Expo Go, run:

```bash
npm run android:go
```

Expo Go must not be used to sign off encryption, background sync, biometrics, native branding, notifications or store behaviour.

### Android system navigation

The bottom tab bar derives its height and padding from the device's safe-area inset. Test both Android gesture navigation and Android three-button navigation on a physical device whenever bottom tabs, sticky actions or bottom sheets change.

## Quality checks

```bash
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

Open `ballie-suite.code-workspace` in VS Code to work on the mobile and Laravel repositories together.
