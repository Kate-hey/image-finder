# Image Finder for Final Cut Pro: source

This is the source for the 1.1.0 test build. To install the app without building it, see
[FINAL-CUT.md](../FINAL-CUT.md).

It's a small Mac app (Swift, AppKit) with a Final Cut Pro workflow extension inside. Both show the
same panel. The search code is shared with the Premiere panel: `../src/providers.js` and
`../src/util.js` run in JavaScriptCore through `js/bridge.js`.

## Build

You need a Mac with Xcode.

    ./build.sh
    open "build/Image Finder.app"

That builds the app on its own. To include the panel inside Final Cut:

1. Download the Workflow Extension SDK from
   [Apple](https://developer.apple.com/download/all/?q=WorkflowExtensions) (needs an Apple ID) and
   run its installer. The 1.1.0 build used version 1.0.3. The SDK isn't included here.
2. Run `./build.sh` again. It should say "Final Cut extension: included". If it doesn't find the
   SDK, pass its location: `SDK_DIR=/path/to/WorkflowExtensionSDK.sdk ./build.sh`.
3. Move `Image Finder.app` to `/Applications`, open it once, then restart Final Cut.
4. Choose Window > Extensions > Image Finder.

`./make-dmg.sh` packs the disk image that goes on the Releases page.

## Test

- `node Tests/bridge.js` checks the search bridge without a network.
- `"build/Image Finder.app/Contents/MacOS/ImageFinder" --selftest lighthouse "$HOME/Movies/selftest"`
  searches each source for real and downloads one image from each.
- `"build/Image Finder.app/Contents/MacOS/ImageFinder" --matchtest <folder> "beautiful nebula"`
  downloads Internet Archive results for real and checks each file is the picture its thumbnail showed.
- `"build/Image Finder.app/Contents/MacOS/ImageFinder" --switchtest lighthouse` runs a search in the
  panel and changes the source many times, also while a search is still running. It fails when the
  grid and its list disagree, and a crash fails it too.
- `"build/Image Finder.app/Contents/MacOS/ImageFinder" --snapshot <folder>` runs a search, a
  preview, a download and a cutout, and saves a picture of the panel after each step.
- `Tests/run-drag-test.sh` drags an image into another app's window. It moves your mouse pointer.

## Good to know

- Final Cut 13.0.1 didn't accept a dragged image file, but it does accept a dragged FCPXML clip.
  Drags carry an FCPXML clip, and Copy puts the file on the clipboard.
- Apple's extension tools can read and move the playhead, but I found no way for them to add a clip,
  so there's no "place at playhead" button.
- WebP and AVIF aren't on Apple's list of formats for Final Cut, so they're saved as PNG.
- Cut out uses the subject detection built into macOS 14 and later (the Vision framework), so no
  model is downloaded and the image stays on the Mac. The Premiere panel uses BiRefNet, so the two
  give different results.
- Add to library opens an FCPXML file in Final Cut that puts the image in an event named "Image
  Finder". It's the stand-in for the Premiere panel's "Add to bin".
- The app and the panel inside Final Cut are separate programs to macOS, so each remembers its own
  settings, including the Brave key.
