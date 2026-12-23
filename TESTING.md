# Image Finder test checklist

Thanks for testing! For each item, mark it Pass, Fail or Not tested, and add a note if anything looks off. Items 1 to 6 are the quick test, and I'd love it if you could run those on every new build. Items 7 to 14 are the full pass, for when you have twenty minutes.

## Before you start, write down

- OS and version (for example macOS 15.2 or Windows 11 24H2)
- Mac chip (Apple silicon or Intel) or Windows graphics card
- Premiere version (the About dialog: Premiere menu on macOS, Help menu on Windows)
- Image Finder build (the file name you installed)
- Display scaling (Windows: 100%, 150%, 200%)
- Where the project is saved: internal disk, external drive, or network share

## Quick test

1. **Install:** the `.ccx` installs, Image Finder appears under Window > UXP Plugins, and the panel opens without a blank or error screen.
2. **Layout:** docked at its default width and then resized narrow and wide, nothing overlaps, the tiles reflow, and the results scroll.
3. **Search:** one search in each source (All, Commons, Openverse, Internet Archive) shows thumbnails. Note any source that shows an error or no results.
4. **Preview and download:** a single click shows a larger preview and saves nothing. A double-click downloads; the tile shows Ready, and the file is in the `imageFinder` folder next to your project.
5. **Drag:** drag a Ready tile to the timeline, then another to the Project panel. Both import the image.
6. **Place at playhead:** Overwrite and Insert both put the image at the playhead on the chosen video track, and one Undo removes it.

## Full pass

7. **Bin:** imported images go into an "Image Finder" bin, which is created once and reused.
8. **Unsaved project:** in a new project that has never been saved, double-click a result. Note where the file goes or what message appears. It should not fail silently.
9. **Custom folder:** in Settings, pick a different download folder, then restart Premiere. The folder and other settings (source, thumbnail size, recent searches) are remembered.
10. **Awkward paths:** a project folder with spaces, accents and a `#` in its name. On Windows, also a second drive letter and, if you have one, a network share (`\\server\share`).
11. **Cut out object:** run it on one image. Note whether the status line says WebGPU or WASM, roughly how long it takes, and whether the PNG imports with a transparent background. Note it if a firewall blocks the model download.
12. **Credits:** `CREDITS.txt` in the download folder lists the title, author and license of each download.
13. **Keyboard:** Tab reaches the buttons, a focus ring shows, and Enter and Space press them.
14. **Upgrade:** when the next build comes out, install it over this one. Settings and the folder choice should still be there.

## If something fails

A screenshot of the panel helps a lot, along with the exact message in the status line at the bottom of the panel and what you did right before it. Then send it my way with a Test report or Bug report on GitHub, or in the Discord thread.
