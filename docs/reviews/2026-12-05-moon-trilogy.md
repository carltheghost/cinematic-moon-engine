# Moon trilogy: seven review repairs — 2026-12-05

## Verified starting point

This continues PR #2 (`scene/moon-trilogy`, original head
`f1d7b0ae8f143db640944496f84248fde9d6de78`) after joining current main
`43f7ba266f513aee3c502481bd6de6c5ce7c200b`. The local joined baseline was
`4c9635239eff92239a76c078504f8a65df32d499`.

The baseline passed all 142 existing offline harness checks, 61 Phase 8
checks and 118 Phase 9 checks. Seven new regression groups then failed on
that source, one for each unresolved review finding. These failures use the
project's vendored Three.js, the real engine Moon, the real decorators and
the real camera controller. The only DOM fixture supplies caption fields
and canvas pixel storage; it does not replace geometry, materials, transforms
or the camera model. There is no WebGL renderer in this offline test.

## Repairs and acceptance evidence

| Review thread | Repair | Regression property |
| --- | --- | --- |
| `PRRT_kwDOUhZUIc6o-gCd` | The existing Moon owner exposes `setSpin(angle, camera)`. Spheres rotate on their axis; flat tiers reset the parent, face the actual camera, and spin in-plane. Eclipse, phases and tidal-lock use the same owner method. | Actual disc world normals face the camera through forward/reverse seeks and sphere/disc transitions on `efficient` and `still`; repeated poses agree. |
| `PRRT_kwDOUhZUIc6o-gCr` | The totality observer sits on the Earth–Moon–Sun axis. Solar and lunar peaks land exactly on their named chapter keyframes, at 1/6 and 2/3. | At the solar peak and chapter 2, the nearer Moon fully covers the Sun. Its angular radius is 0.08008558 rad versus the Sun's 0.05717400 rad, with zero center separation. |
| `PRRT_kwDOUhZUIc6o-gCv` | `setEarthshine(gain)` updates the actual shader uniform on both materials. Phases drives its existing phase envelope through that API; ignored scene lights are removed. The canonical Moon retains its original default floor. | Both material uniforms follow the phase curve, stay stable on replay and survive color updates. A canonical Moon still has the original `EARTHSHINE` values. |
| `PRRT_kwDOUhZUIc6o-gC0` | `unwrapChapterLooks()` normalizes the three scenes' chapter look angles onto adjacent equivalent 2π branches. It clones and freezes scene data. | Adjacent turns stay at most π; sine/cosine directions and inputs are preserved. The actual phases camera keeps the Moon inside the portrait frame across 257 samples, including the old full-to-waning seam. |
| `PRRT_kwDOUhZUIc6o-gC6` | The Moon's cone rotates from its local axis onto the Sun-to-Moon vector, including the orbit's vertical component. | The actual transformed cone base and apex point away from the Sun throughout the orbit, including both eclipse peaks. |
| `PRRT_kwDOUhZUIc6o-gDA` | The original curved incoming trajectory is clipped at its first center separation of Earth radius + Theia radius. That retained segment is retimed to reach contact at `T_IMPACT`. The flash and camera derive from the incoming surface contact. | 10,000 pre-impact samples stay outside Earth; the contact limit is 90 units, the flash lies at radius 60 and touches Theia's radius-30 surface, and the contact faces the chapter camera. |
| `PRRT_kwDOUhZUIc6o-gDD` | `projectedDisc()` returns the post shader's zero-radius disable value when the Moon or any owning ancestor is hidden. | Formation produces no hidden-Moon mask through all tiers and seeks; visible canonical projection still works and ancestor visibility is respected. |

The earlier tidal-lock billboard fallback searched for
`geometry.isCircleGeometry`, which the vendored Three.js does not define.
Using the owner method also repairs that shared fallback and removes its
per-frame scene traversal.

### Formation continuity

The first contact occurs at original approach parameter
`0.7823818523635774`. The center is
`(-72.16403388048025, 3.422115302088308, -53.67160646893416)`;
the Earth surface contact is
`(-48.1093559203201, 2.281410201392202, -35.78107097928939)`.
Center separation is `90.00000000000013`, and the surface radius is exactly
60 at the recorded precision. Comparing 1,024 points against the original
curve with the contact retiming gives a maximum difference of
`2.898457019905882e-13` scene units. The incoming curve is retained.

### Preserved contracts

The canonical `engine/camera.js` interpolation, `engine/chapters.js`, color
tables, shaders, vendored renderer, seeded bakes and host scroll/presentation
path are unchanged. The new spin and earthshine APIs are used only by the
scenes that need them. Formation disables the obsolete hidden-Moon mask;
it does not claim to add a new mask for the bespoke molten Moon.

The Phase 9 harness now projects its focus using the engine's actual
absolute `lookTarget`, instead of treating it as a relative direction.
Its existing 0.9 viewport bound is unchanged. The node-height test samples
the analytic quarter-orbit extrema as well as its original uniform grid,
because chapter-aligned eclipse peaks are not on every grid point. Its
original 1e-9 tolerance is unchanged.

## Validation

Run from the repository root:

```sh
cd harness && npm test
```

Run separately from the repository root:

```sh
node harness/checks-phase8.js
node harness/checks-phase9.js
git diff --check
```

Results: the existing 142 offline checks and seven new geometry groups pass;
Phase 8 is 61/61, Phase 9 is 118/118; syntax and whitespace checks pass.
An independent agent reviewed first-contact clipping, chapter normalization
and parent/billboard transform order, then independently reran all seven
geometry groups successfully.

## Remaining acceptance boundary and next step

No browser or physical-device rendering was available for this repair.
The geometry checks verify the actual scene graph and uniforms, not rendered
pixels, audio playback, input interactions, GPU performance or screenshot
determinism. The `still` mesh path and portrait projection were exercised;
they are not a claim of physical reduced-motion or phone acceptance.

The integrating owner should publish the exact reviewed source to the
existing PR, then run the supported browser harness and inspect all three
scenes at their named keyframes and between them, including tier switches,
reverse scrubbing and reduced motion. Existing access and publication
settings should remain under the owner's control. This local repair did
not push, merge, deploy or resolve remote review threads.
