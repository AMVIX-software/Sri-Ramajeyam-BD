# Receipt PDF & Print Generation Guide

## 1. Endpoints & Parameters

- `GET /api/v1/receipts/:id/pdf?language=en|ta&paperSize=A5|A4&theme=color|monochrome`
- `GET /api/v1/receipts/:id/print?language=en|ta&paperSize=A5|A4&theme=color|monochrome`

Access is restricted to `ADMIN` or the owning `MEMBER` (`receipt.memberId === actorMember._id`). Downloading a receipt never allocates a new receipt number, creates a ledger entry, or alters historical payment values.

## 2. PDF Engine & Tamil Rendering

- **Engine:** `puppeteer-core` launching system Chrome/Chromium (`pipe: true` transport).
- **Fonts:** `'Tamil Sangam MN', 'Tamil MN', 'Noto Sans Tamil', 'Kohinoor Tamil', 'DejaVu Sans'`, leveraging Chromium's built-in HarfBuzz/CoreText shaping for Tamil Unicode ligatures and `₹` (INR) currency symbol.
- **Branding:** Configurable via `BUSINESS_DISPLAY_NAME`, `BUSINESS_TAMIL_NAME`, and `BUSINESS_LOGO_PATH`. No fabricated registration numbers, addresses, seals, or tax identifiers are emitted.
- **Reversed & Synthetic Indicators:** `REVERSED` receipts display a clear banner with `reversalReason`; non-production / non-real-money environments display a synthetic document banner.
