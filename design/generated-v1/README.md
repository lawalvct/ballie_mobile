# Ballie Mobile Design Concepts — V1

> High-fidelity visual direction generated after approval of the Ballie Mobile 1.0 journey scope.

| Item | Value |
| --- | --- |
| Status | Product concept pack; visual approval pending |
| Generated | 5 August 2026 |
| Product scope | Mobile 1.0 journey approved |
| Image workflow | Built-in OpenAI image generation with Ballie references |
| Implementation target | Expo SDK 57 / React Native |

## Selected boards

1. `01-home-dashboard-android.png`
   - Loaded Home dashboard with tenant identity, financial overview, quick actions, recent activity, and four-tab navigation.
   - Demonstrates a separate Android three-button navigation area.

2. `02-sales-invoice-flow.png`
   - Sales/invoice list with filters, statuses, and sync indicators.
   - Offline-safe invoice composer with sticky actions above the Android system area.

3. `03-identity-access-flow.png`
   - Ballie unlock, global login, and an obsolete workspace-selection concept.
   - The workspace-selection screen is rejected and must not be implemented; Ballie resolves one company per account.

4. `04-operations-offline-flow.png`
   - Products/stock, POS cart, and Sync Centre.
   - Demonstrates both Android gesture-navigation and three-button-navigation safe areas.

## Approved design direction represented

- Ballie branding appears only on splash and login screens.
- Every operational screen uses the tenant/company logo and company name as the primary identity. There is no company picker.
- When a tenant logo is unavailable, the UI may generate a readable company monogram.
- Fixed bottom navigation uses four destinations: Home, Sales, Money, and More.
- Tenant modules and role permissions determine the content inside those destinations; tab positions remain stable.
- Offline and sync state are visible but calm: All synced, Saved on device, Offline · queued, Waiting to sync, and Needs attention.
- The palette uses clean white/pale-blue surfaces, deep navy text, Ballie blue, restrained violet, gold accents, teal success, amber warning, and red only for errors or destructive states.
- Cards use restrained shadows and approximately 14–18px radii; controls remain practical rather than decorative.
- Main touch targets must be at least 44 logical pixels.

## Android system-navigation requirement

The current tab layout uses fixed values for tab height and bottom padding. This is insufficient on devices using Android three-button navigation because the system bottom inset varies by device and navigation mode.

The implementation must preserve this order:

```text
Scrollable app content
────────────────────────
App tab bar or sticky action area
────────────────────────
Android system navigation safe area
```

Implementation requirements:

- Read the real bottom inset with `useSafeAreaInsets()`.
- Derive total tab-bar height from the content height plus `insets.bottom`; do not hard-code a device-specific 48dp inset.
- Derive bottom padding from the inset.
- Apply the same policy to tab bars, sticky form actions, POS checkout actions, dialogs, and bottom sheets.
- Test three-button navigation and gesture navigation on physical Android devices.
- Continue using the correct iOS safe-area inset independently.

A likely tab-bar shape is conceptually:

```ts
const insets = useSafeAreaInsets();

const tabBarStyle = {
  height: 60 + insets.bottom,
  paddingBottom: Math.max(insets.bottom, 8),
};
```

The final implementation may use a shared safe-bottom component rather than this exact snippet.

## Suggested visual tokens for implementation

These are starting values to validate in the code-based design system:

| Token | Suggested value |
| --- | --- |
| App background | `#F7F8FC` |
| Surface | `#FFFFFF` |
| Primary text | `#101A3A` |
| Secondary text | `#667085` |
| Ballie blue | `#2459B8` |
| Selected/navigation violet | `#6D3BF5` |
| Dark violet | `#4D24C8` |
| Gold accent | `#D4A722` |
| Success teal | `#139B7A` |
| Warning amber | `#F59E0B` |
| Error red | `#F04458` |
| Horizontal gutter | `20px` |
| Base spacing unit | `8px` |
| Minimum touch target | `44px` |

Colours must be checked for WCAG contrast before they are frozen. Tenant brand colours must not override accessible system status colours in 1.0.

## Prompt set used

### Home/dashboard anchor

Create an implementation-ready Android Home screen for an SME accounting platform. Use the current physical-device screenshot as a layout reference, but do not display the Ballie logo on this authenticated screen. Show the tenant logo and company name, sync status, business overview, money-in/money-out actions, invoices/customers/products/cash summaries, recent activity, and Home/Sales/Money/More navigation. Keep the app tab bar fully above a separate Android three-button system navigation region.

### Sales and invoice flow

Using the Home screen as the visual anchor, create a two-screen board: a searchable/filterable invoice list with business and sync statuses, and an offline-safe invoice composer with customer, dates, items, totals, save-draft, and review actions. Keep every sticky action and app tab above the Android system navigation area.

### Identity and access

Using the supplied Ballie mark, create login and secure local-unlock screens without a business-URL or company-selection field. A successful login resolves the account's single company automatically. Limit the Ballie logo to splash/login and use tenant identity for authenticated unlock. Reserve the Android bottom system inset.

### Operations and offline support

Using the same component system, create products/stock, POS cart, and Sync Centre screens. Show useful stock states, offline-capable sale language, queued work and a conflict action. Demonstrate one gesture-navigation safe area and two three-button-navigation safe areas without overlap.

## Design review checklist

- [ ] Product owner approves overall visual direction.
- [ ] Navigation labels and grouping are approved.
- [ ] Tenant-logo treatment and fallback monogram are approved.
- [ ] Ballie palette and typography direction are approved.
- [ ] Home information hierarchy is approved.
- [ ] Invoice creation density and steps are approved.
- [ ] POS checkout hierarchy is approved.
- [ ] Offline/sync terminology is approved.
- [ ] Three-button and gesture safe-area treatment is approved.
- [ ] Dark-mode decision is recorded before implementation.
- [ ] Code-based components are accessibility-tested; generated images are references, not final assets.

## Next visual pack after V1 approval

The next design pack should cover customer detail/payment capture, physical stock count, attendance, reports, notification centre, More/modules, and permission/error states.
