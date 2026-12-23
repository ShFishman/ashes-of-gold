# Ashes of Gold

**[Play it in your browser](https://shfishman.github.io/ashes-of-gold/)**. Nothing to install, no account needed.

[![The Old City of Jerusalem in the evening light](preview.jpg)](https://shfishman.github.io/ashes-of-gold/)

A first-person 3D anti-war game set in Jerusalem's Old City. You are the lamplighter. Your parents called you Or and Noor, and both words mean light. You walk among the neighbours of every quarter on a golden evening, until two masked gangs open fire. The gangs are invented, and have no nation and no faith.

You can fight, and see what is left of the city when you win. Or you can find the way to stop it.

Contains war violence. Best on a computer, with headphones.

## Controls

| Key | |
| --- | --- |
| W A S D, mouse | Walk, look around |
| Shift, C, Space | Run, crouch, jump |
| E | Light a lamp, talk, pick up |
| F | Raise the white cloth |
| 1 2 3, R | Change weapon, reload |
| P | Pause |

On a phone, the left thumb walks and the right thumb looks. Hold it sideways.

If it runs slowly, lower the picture quality in Settings.

## Run it yourself

It is a static site with no build step. Browsers block game files opened straight from disk, so serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Credits

- 3D engine: [three.js](https://threejs.org) (MIT)
- Modelling: [Blender](https://www.blender.org), with body, clothing and hair scans from [MakeHuman](http://www.makehumancommunity.org) (CC0)
- Stone, wood and cloth textures: [Poly Haven](https://polyhaven.com) (CC0)
- Music played on the FluidR3 sound font by Frank Wen (MIT)
- Narration voice: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0)
- Fonts: Cinzel, Frank Ruhl Libre and Amiri (SIL Open Font License)

Licence texts are in [`licenses`](licenses).
