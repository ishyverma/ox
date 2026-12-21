# The ox film

A 36 second launch film, 1920 x 1080, drawn in code: halftone print that dives
into dithered pixel art and back. There are no images or recordings in it; the
ox, the props, the music and the moo are all made here.

```sh
python3 film/audio/make_audio.py   # the sound (needs numpy and scipy)
node film/render.mjs --jobs 6      # 432 drawings, with the Chrome on this machine
node film/encode.mjs               # film/out/ox-launch.mp4 and a small one to share (needs ffmpeg)
```

To scrub through it, serve this folder (`npx serve film`) and open it.

| To change | Look in |
|---|---|
| Colours | `src/ox-colours.js` |
| The ox, the bug, the computer, titles | `src/ox.js` |
| Scenes, words, timing | `src/film.js` |
| Beat and effects, by frame | `audio/make_audio.py` |

The idea, the look and the drawing tools in `src/kit.js` and `src/lettering.js`
come from [retro-motion-film](https://github.com/keemfinity/retro-motion-film)
by keemfinity (MIT, `LICENSE-retro-motion-film.txt`). The story, characters,
scenes and sound are ox's own. Letters are from Inter (`LICENSE-Inter-OFL.txt`)
and Figtree, both under the SIL Open Font License.
