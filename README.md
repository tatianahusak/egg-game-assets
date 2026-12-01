# Egg Delivery models

Public browser-ready GLB assets for the Egg Delivery game.

## Models

| Model | File | Geometry |
|---|---|---|
| Empty molded egg tray, 2 × 5 cells | [egg_tray.glb](models/egg_tray.glb) | 17,240 triangles, one mesh, no eggs |

The GLB includes its material and texture. The tray contains ten bottom-contact placement nodes named `point_egg_0` through `point_egg_9`.

## Direct model URL

Latest exported tray:

```text
https://raw.githubusercontent.com/tatianahusak/egg-game-assets/main/models/egg_tray.glb
```

Version-pinned tray for reproducible loading:

```text
https://raw.githubusercontent.com/tatianahusak/egg-game-assets/fbb0a6366223c9e4841cab909d9543e6b89d5b2c/models/egg_tray.glb
```

Use a direct raw URL with Three.js GLTFLoader, rather than a GitHub file-preview page. Future model files belong in `models/`.

## Modular moving conveyor

One static frame module repeats at 0.72-meter intervals. A shared blue belt moves as geometry around the two ends of the complete line. Its UVs do not scroll. The GLB is static geometry/configuration; use the runtime helper to assemble arbitrary lengths and animate the mesh.

Model: [conveyor_module.glb](models/conveyor_module.glb). Runtime: [conveyor.js](runtime/conveyor.js).

```js
// THREE and your existing GLTFLoader instance are supplied by the game.
const gltf = await loader.loadAsync(MODEL_URL);
const {createConveyor} = await import(RUNTIME_URL);
const conveyor = createConveyor(THREE, gltf.scene, {count: 3, speed: 0.06});
scene.add(conveyor.group);
// In the animation loop:
conveyor.update(deltaSeconds);
// Change length without internal turnaround rollers:
conveyor.setCount(6);
```

Do not duplicate whole GLB scenes unchanged for an operating belt. The helper keeps only the two global end caps and rollers, repeats static frames, and builds a single closed belt with a lower return branch. Frame UVs and connector profiles remain consistent. Speed is meters per second; `setPlaying(false)` pauses. Collision-surface bounds are exposed as data for the host game.

Model URL:
```text
https://raw.githubusercontent.com/tatianahusak/egg-game-assets/c6ed14b82d20663e6504a4e02f1cd737b9265afd/models/conveyor_module.glb
```
Runtime ESM URL:
```text
https://cdn.jsdelivr.net/gh/tatianahusak/egg-game-assets@c6ed14b82d20663e6504a4e02f1cd737b9265afd/runtime/conveyor.js
```
