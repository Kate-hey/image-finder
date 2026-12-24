# Image Finder for Final Cut Pro (first test build)

There's now a Final Cut Pro version too! It opens as a panel inside Final Cut, searches the same free sources as the Premiere one, and lets you drag an image straight onto your timeline. It's newer and simpler, so please expect rough edges. It's free.

**[Download the latest build](https://github.com/Kate-hey/image-finder/releases)** (the `.dmg` file)

## What it does

- Searches Wikimedia Commons, Openverse and the Internet Archive. You don't need an account or a key.
- Double-click an image to download it, then drag it onto the timeline.
- Or click **Copy for Final Cut**, click your timeline, and paste.
- Saves images to `Movies/Image Finder`, with a `CREDITS.txt` that lists the title, author, license and source page of each one.

It doesn't have background removal, Brave search or a bigger preview yet.

## What you need

- A Mac with macOS 13.5 or later, Apple silicon or Intel
- Final Cut Pro 10.7 or later

I've only tried it on Final Cut Pro 13.0.1, so if you have an older version or an Intel Mac, I'd especially love to hear how it goes.

## Install

This test build isn't signed with an Apple developer certificate, so your Mac will block it the first time and ask you to allow it. Only do this if you're comfortable running a test app from me.

1. Download the `.dmg` file from the [Releases page](https://github.com/Kate-hey/image-finder/releases) and open it.
2. Drag **Image Finder** onto the **Applications** folder.
3. Open Image Finder from Applications. Your Mac will say it can't be verified. Click **Done**.
4. Open **System Settings > Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to Image Finder. Enter your password, then click **Open**.
5. Quit and reopen Final Cut Pro, then choose **Window > Extensions > Image Finder**.

## Uninstall

Quit Final Cut Pro, then drag Image Finder from Applications to the Trash. Your downloaded images stay in `Movies/Image Finder`.

## Quick test (about five minutes)

Please use a test library.

1. **Install:** the panel opens from Window > Extensions. Tell me what your Mac showed you along the way.
2. **Search:** one search in each source (All, Commons, Openverse, Internet Archive) shows pictures.
3. **Download:** double-click a result. The tile says "Ready to drag", and the file is in `Movies/Image Finder`.
4. **Drag to the timeline:** the image lands on your timeline.
5. **Drag to the browser:** the image lands in your event.
6. **Copy and paste:** click Copy for Final Cut, click the timeline, and paste.

Send me your results with **[New issue > Final Cut Pro test report](https://github.com/Kate-hey/image-finder/issues/new/choose)**, or post in the Discord thread with your Mac model, macOS version, Final Cut version and what happened.

## Source code

The source is in the [final-cut](final-cut) folder, with notes on building it yourself. It shares its search code with the Premiere panel.

## How this was made

Like the Premiere panel, this was my idea, and Claude, Anthropic's AI model, wrote the code and helped me write this page. I've tried it in Final Cut on my own Mac. If something breaks or seems off, please let me know 🙂

The [privacy policy](privacy-policy.md), [terms of use](terms-of-use.md) and the [note on image licenses](README.md#a-note-on-image-licenses) apply here too.
