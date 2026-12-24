# Image Finder for Premiere Pro (beta)

I wanted a way to find images from the web without leaving Premiere, so I made this panel. Image Finder lets you search for images, preview them, and drop the one you want straight onto your timeline. It's free.

Using Final Cut Pro? There's a test build for that too: **[Image Finder for Final Cut Pro](FINAL-CUT.md)**.

This is a test build, and I'd really appreciate your help finding what breaks. Details on how to help are in [Testing](#testing) below.

**[Download the latest build](https://github.com/Kate-hey/image-finder/releases)**

<img src="images/panel.png" alt="The Image Finder panel: search results in a grid, with a larger preview and Place at playhead below" width="400">

_A preview of the panel in the test build. The pictures in the results are placeholder illustrations, not real search results._

## What it does

- Searches Wikimedia Commons, Openverse and the Internet Archive. You don't need an account or a key for those. If you have a Brave Search API key, you can add Brave web image search too.
- Click a result to see it bigger. Double-click it (or press Download) to save it.
- Saves to an `imageFinder` folder next to your project, or to any folder you pick.
- Drag a saved image onto the timeline or into the Project panel, or place it at the playhead on whichever track you choose.
- Keeps a `CREDITS.txt` with the title, author, license and source page of everything you download, so attribution is easy later.
- "Cut out object" removes the background and gives you a transparent PNG. It runs on your own computer, and your images are never uploaded anywhere.

## What you need

- Adobe Premiere Pro 25.6 or later, on macOS or Windows
- The Creative Cloud desktop app (it does the installing)

## Install

1. Download the `.ccx` file from the [Releases page](https://github.com/Kate-hey/image-finder/releases).
2. Quit Premiere, then double-click the `.ccx` file. The Creative Cloud desktop app will open.
3. Creative Cloud will warn you that the plugin isn't from the Adobe Marketplace and list the permissions it asks for. That's expected for anything installed this way. Click Install.
4. Open Premiere and go to Window > UXP Plugins > Image Finder.

When a new build comes out, install it the same way.

### If double-clicking doesn't work

You can install it from a terminal with Adobe's own installer, which comes with Creative Cloud. Change the file name and path to match where your download is.

macOS (Terminal):

```
"/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/macOS/UnifiedPluginInstallerAgent" --install ~/Downloads/image-finder-1.0.1-test.ccx
```

Windows (Command Prompt):

```
"C:\Program Files\Common Files\Adobe\Adobe Desktop Common\RemoteComponents\UPI\UnifiedPluginInstallerAgent\UnifiedPluginInstallerAgent.exe" /install "%USERPROFILE%\Downloads\image-finder-1.0.1-test.ccx"
```

To check that it installed, swap the install part for `--list all` (macOS) or `/list all` (Windows).

## Uninstall

In the Creative Cloud desktop app, open Manage Plugins, click ••• on Image Finder, and choose Uninstall.

## Why it asks for these permissions

- **Network:** to search the image sites and download the images you pick. "Cut out object" also downloads its model the first time you use it.
- **Full file system access:** so it can make the `imageFinder` folder next to your project file, wherever you keep your projects.
- **Open links:** so the Source button can open an image's page in your browser.

## Testing

Thank you for helping! Here's what would help me most:

1. Go through the [test checklist](TESTING.md). The first six items take about five minutes, and the full list takes about twenty.
2. Send me your results with **[New issue > Test report](https://github.com/Kate-hey/image-finder/issues/new/choose)**. If you just hit one problem, **Bug report** is quicker.
3. No GitHub account? That's fine. Post in the Discord thread with your OS, your Premiere version, what happened, and a screenshot if you can.

I'm especially looking for people on Windows and on Intel Macs, since it hasn't been tried on either yet.

## A note on image licenses

Image Finder shows the license each site reports, but the images belong to the people who made them. Please check the license on the source page before you use something, and give credit where the license asks for it. Web search results often don't come with any license information at all.

## Privacy

No accounts, no analytics, no tracking. Your searches go straight from your computer to the sites you choose. The details are in the [privacy policy](privacy-policy.md) and [terms of use](terms-of-use.md).

## Source code

The source for the Premiere panel and the Final Cut Pro version is in this repo, so you can see exactly what it does or build it yourself. The Premiere panel is plain JavaScript with no dependencies.

- `manifest.json`, `index.html`, `index.js`, `styles.css`: the panel itself
- `src/`: search sources, file handling, Premiere import and timeline placement
- `cutout/`: the page that runs background removal on your computer
- `tests/`: tests that run in Node with Premiere stubbed out
- `scripts/build-release.js`: makes the folder that gets packaged as the `.ccx`
- `final-cut/`: the [Final Cut Pro version](FINAL-CUT.md), with its own [build notes](final-cut/README.md)

To try the Premiere panel from source you need Node 18 or later and Adobe's UXP Developer Tool:

1. Run `npm test` to check everything passes.
2. In Premiere, turn on Settings > Plugins > Enable Developer Mode and restart Premiere.
3. In UXP Developer Tool, click Add Plugin, choose `manifest.json` from this folder, then click Load.

`npm run release` builds the same folder I package for the downloads (in `dist/image-finder/`).

The code is under the [MIT License](LICENSE), so you're free to use it, change it and share it. The images you find with it are not covered by that; each one keeps its own license (see above). The background removal model and the Transformers.js library it loads have their own licenses too.

## How this was made

I came up with the idea for this panel and decided how it should work. Claude, Anthropic's AI model, wrote the code and helped me write this page. I've read through the code and tested the panel on my own machines. It's still a test build, so if something breaks or seems off, please let me know.

I'm just trying to make things that help the community, and I hope this one helps you 🙂
