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
3. Run `npx expo start --dev-client`.

Use a development build for SQLCipher, background tasks and native authentication. Expo Go is not the target runtime for this project.

## Quality checks

```bash
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

Open `ballie-suite.code-workspace` in VS Code to work on the mobile and Laravel repositories together.
