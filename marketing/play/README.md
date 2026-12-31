# Google Play listing images

Upload the files in [listing/](listing/) in Play Console under **Store presence → Main store listing**.

The app name and descriptions are in [../descriptions.md](../descriptions.md#google-play-listing).

| File | Play Console field |
|---|---|
| `icon-512.png` | App icon |
| `feature-graphic-1024x500.png` | Feature graphic |
| `screenshot-1` to `screenshot-6` | Phone screenshots, in number order |

The screenshots show the real app with made-up data. No app screen is drawn by hand.

## Make them again

1. On GitHub, run **Actions → Play screenshots** and download the `play-screenshots` artifact. It uses the newest published release, builds nothing and uses no signing key.
2. Unzip it, run `npm ci` once for the fonts, then run:

   ```bash
   python3 marketing/play/make_images.py path/to/unzipped-folder
   ```

3. Look at every picture before uploading it.

The app blocks screenshots, and that stays on. [capture.py](capture.py) asks the emulator program, which is outside Android, for the picture. The made-up wallet is in [sample_data.py](sample_data.py). Never use real data.
