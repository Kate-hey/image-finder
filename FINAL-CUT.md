# Image Finder for Final Cut Pro (test build 1.1.0)

There's a Final Cut Pro version too! It opens as a panel inside Final Cut, searches the same free sources as the Premiere one, and lets you drag an image straight onto your timeline. It now does most of what the Premiere panel does. It's still a test build, so please expect rough edges. It's free.

**[Download the latest build](https://github.com/Kate-hey/image-finder/releases)** (the `.dmg` file)

## What it does

- Searches Wikimedia Commons, Openverse and the Internet Archive. You don't need an account or a key.
- Click an image to preview it. Double-click to download it, then drag it onto the timeline.
- Or click **Copy for Final Cut**, click your timeline, and paste.
- Saves images to `Movies/Image Finder`, with a `CREDITS.txt` that lists the title, author, license and source page of each one.

## New in 1.1.0

- **Fixed a crash:** changing the source after a search (for example to Wikimedia Commons) could close the panel, and you had to reopen it. That's fixed.
- **New version number:** the Final Cut and Premiere builds now share one number, so this one jumps from 0.4 to 1.1.0. Nothing else changed because of that.

## New since 0.2

- **Preview:** a click shows a bigger version of the image before you download anything.
- **Thumbnails:** make the tiles smaller or larger with the minus and plus buttons.
- **Downloaded:** a list of everything you've downloaded since you opened the panel.
- **Recent searches:** click the magnifier in the search field.
- **Settings:** download size and where images are saved. Your choices are remembered.
- **Cut out:** removes the background and saves a transparent PNG. It runs on your Mac and needs macOS 14 or later.
- **Add to library:** sends the image to Final Cut in an event named "Image Finder".
- **Resolution:** each image shows its pixel size under its title. After you download it, that's the size of the file you actually got.
- **Brave search:** general web results, if you paste your own Brave Search API key under Settings. Settings shows the steps and a **Get a free key** button. Brave asks for a card, and the key is yours alone, so please don't share it.
- **Fixed:** some Internet Archive results are really a whole set of images, and clicking one could download a different picture from the set. Now each image in a set shows up as its own result, and the one you click is the one you get.

I've tried the resolution display, **Add to library** and **Cut out** inside Final Cut Pro 13.0.1. Two things haven't been tried yet: the **save folder picker** inside Final Cut, and **Brave** with a real key. If one of them misbehaves for you, that's exactly what I'd like to hear about.

There's no "place at playhead" button, because Apple doesn't let extensions add clips. Copy and paste does that job.

## What you need

- A Mac with macOS 13.5 or later, Apple silicon or Intel (Cut out needs macOS 14 or later)
- Final Cut Pro 10.7 or later

I've only tried Image Finder on Final Cut Pro 13.0.1, so if you have an older version or an Intel Mac, I'd especially love to hear how it goes.

## Install

This test build isn't signed with an Apple developer certificate, so your Mac will block it the first time and ask you to allow it. Only do this if you're comfortable running a test app from me.

1. Download the `.dmg` file from the [Releases page](https://github.com/Kate-hey/image-finder/releases) and open it.
2. Drag **Image Finder** onto the **Applications** folder. If you have an earlier version, choose **Replace**.
3. Open Image Finder from Applications. Your Mac will say it can't be verified. Click **Done**.
4. Open **System Settings > Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to Image Finder. Enter your password, then click **Open**.
5. Quit and reopen Final Cut Pro, then choose **Window > Extensions > Image Finder**.

## Uninstall

Quit Final Cut Pro, then drag Image Finder from Applications to the Trash. Your downloaded images stay in `Movies/Image Finder`.

## Quick test (about ten minutes)

Please use a test library.

1. **Install:** the panel opens from Window > Extensions. Tell me what your Mac showed you along the way.
2. **Search:** one search in each source (All, Commons, Openverse, Internet Archive) shows pictures.
3. **Download:** double-click a result. The tile says "Ready to drag", and the file is in `Movies/Image Finder`.
4. **Drag to the timeline:** the image lands on your timeline.
5. **Drag to the browser:** the image lands in your event.
6. **Copy and paste:** click Copy for Final Cut, click the timeline, and paste.
7. **Preview and thumbnail size:** a click shows the bigger preview, and minus and plus change the tile size. Each tile shows the image's pixel size.
8. **Cut out:** click Cut out on a downloaded image. The cutout shows up under Downloaded, and you can drag it to the timeline with its transparency.
9. **Add to library:** click Add to library. An event named "Image Finder" has the image in it.
10. **Settings:** choose another save folder and download an image into it. After you quit and reopen Final Cut, your settings are still there.

Send me your results with **[New issue > Final Cut Pro test report](https://github.com/Kate-hey/image-finder/issues/new/choose)**, or post in the Discord thread with your Mac model, macOS version, Final Cut version and what happened.

## Source code

The source is in the [final-cut](final-cut) folder, with notes on building it yourself. It shares its search code with the Premiere panel.

## How this was made

Like the Premiere panel, this was my idea, and Claude, Anthropic's AI model, wrote the code and helped me write this page. I've tried it in Final Cut on my own Mac. The parts that haven't been tried yet are listed above. If something breaks or seems off, please let me know 🙂

The [privacy policy](privacy-policy.md), [terms of use](terms-of-use.md) and the [note on image licenses](README.md#a-note-on-image-licenses) apply here too.
