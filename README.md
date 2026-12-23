# Image Finder for Premiere Pro (beta)

A free panel for Adobe Premiere Pro that searches for images, previews them, and puts the one you pick on your timeline without leaving the edit.

This is a test build. Thanks for trying it! Please report what works and what doesn't (see [Testing](#testing) below).

**[Download the latest build](https://github.com/Kate-hey/image-finder/releases/latest)**

<img src="images/panel.png" alt="The Image Finder panel: search results in a grid, with a larger preview and Place at playhead below" width="400">

_Preview of the panel in the test build. The pictures in the results are placeholder illustrations._

## What it does

- Searches Wikimedia Commons, Openverse and the Internet Archive with no account or key. Brave web image search works with your own Brave Search API key.
- Click a result to preview it. Double-click, or press Download, to save it.
- Saves to an `imageFinder` folder next to your project, or to a folder you choose.
- Drag a saved image to the timeline or Project panel, or place it at the playhead on the track you pick.
- Logs the title, author, license and source page of every download in `CREDITS.txt`.
- "Cut out object" removes the background and imports a transparent PNG. It runs on your computer, and your images are never uploaded.

## Requirements

- Adobe Premiere Pro 25.6 or later, on macOS or Windows
- The Creative Cloud desktop app (it installs the plugin)

## Install

1. Download the `.ccx` file from the [latest release](https://github.com/Kate-hey/image-finder/releases/latest).
2. Quit Premiere Pro, then double-click the `.ccx` file. The Creative Cloud desktop app opens.
3. Creative Cloud warns that the plugin is not from the Adobe Marketplace and lists the permissions it asks for. Click Install.
4. Open Premiere Pro and choose Window > UXP Plugins > Image Finder.

To update, install the newer `.ccx` the same way.

### If double-clicking does nothing

Install it from a terminal with Adobe's installer, which comes with Creative Cloud. Change the file name and path to match your download.

macOS (Terminal):

```
"/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/macOS/UnifiedPluginInstallerAgent" --install ~/Downloads/image-finder-1.0.0-test.ccx
```

Windows (Command Prompt):

```
"C:\Program Files\Common Files\Adobe\Adobe Desktop Common\RemoteComponents\UPI\UnifiedPluginInstallerAgent\UnifiedPluginInstallerAgent.exe" /install "%USERPROFILE%\Downloads\image-finder-1.0.0-test.ccx"
```

Add `--list all` (macOS) or `/list all` (Windows) instead of the install part to check that it installed.

## Uninstall

In the Creative Cloud desktop app, open Manage Plugins, click ••• on Image Finder, and choose Uninstall.

## Permissions it asks for

- **Network:** to search the image services and download the images you choose. "Cut out object" also downloads its model on first use.
- **Full file system access:** to create the `imageFinder` folder next to your project file, wherever that project is saved.
- **Open links:** to open an image's source page in your web browser.

## Testing

1. Work through the [test checklist](TESTING.md). The first six items take about five minutes; the full pass takes about twenty.
2. Report results with **[New issue > Test report](https://github.com/Kate-hey/image-finder/issues/new/choose)**. For a single problem, use **Bug report**.
3. No GitHub account? Post in the Discord thread with your OS, Premiere version, and what happened, plus a screenshot.

## Image licenses

Image Finder shows the license each source reports, but the images belong to their authors. Check the license on the source page before you use an image, and give credit where the license asks for it. Web search results often carry no license information.

## Privacy

There are no accounts, analytics or tracking. Searches go straight from your computer to the services you pick. See the [privacy policy](privacy-policy.md) and [terms of use](terms-of-use.md).
