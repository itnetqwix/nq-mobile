# UX motion — smooth scroll / open / close

Reuse existing tokens (`theme/motion`, Reanimated). Respect `useReduceMotion`.

## System pieces

| Piece | Role |
|-------|------|
| `STACK_TRANSITION_MS` | Native stack push/pop duration |
| `ScreenEnterMotion` | Soft content settle on push (via `StackSwipeBackShell`) |
| `Sheet` | Spring bottom sheet open |
| `PressScale` | Micro press on primary controls |
| `AnimatedTabIcon` / `HapticTabBarButton` | Tab focus + haptic |
| `FadeInView` | List/card enter stagger |
| FlashList | Heavy lists (chats, book, wallet…) |

## Tuning (current)

- Stack transitions: **220ms** (snappy, not sluggish)
- Sheet spring: damping 20 / stiffness 320
- Button press: subtle scale via `PressScale`

## Do not

- Add looping ambient animations on scroll surfaces
- Animate every list row on scroll (jank)
- Ignore reduce-motion
