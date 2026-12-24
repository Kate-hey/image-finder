# Image Finder privacy policy

Effective date: TODO

<!-- Check every link in the table below opens before publishing this page. -->

Image Finder is a free panel for Adobe Premiere Pro and Final Cut Pro published by its author ("we"). This policy explains what happens to your information when you use it.

## Summary

We do not run a server for Image Finder, and we do not collect, store, sell or share any personal information. There are no accounts, analytics, tracking or advertising in the plugin. Your searches go directly from your computer to the image services you choose, and those services' own privacy policies apply.

## What stays on your computer

- Settings (selected source, thumbnail size, download folder choice, cutout options) and your recent searches, stored in Premiere's plugin storage.
- Your Brave Search API key, if you enter one, stored in the same plugin storage. It is sent only to the Brave Search API.
- Downloaded images, cutout PNGs, and the credits log (CREDITS.txt and image-finder-credits.json) in the download folder you use.

The Final Cut Pro version (0.4 and later) stores the same kind of settings, your recent searches and your Brave Search API key, if you enter one, in the app's own preferences on your Mac. It saves the images you download, cutout PNGs and a CREDITS.txt log in the Image Finder folder in your Movies folder, or in the folder you choose. Its Cut out uses the subject detection built into macOS, so it downloads nothing from jsDelivr or Hugging Face. It has no Ko-fi link.

You can delete these at any time by removing the files, clearing the fields in Settings, or uninstalling the plugin.

## What is sent to third parties, and when

When you search, preview, or download, your computer connects directly to the service involved. Like any web request, this shares your IP address and basic request information (such as the plugin's user agent) with that service. Only the information needed for the request is sent:

| Service | When | What is sent | Privacy policy |
|---|---|---|---|
| Wikimedia Commons (Wikimedia Foundation) | Commons or All search, previews and downloads of Commons images | Search text, image requests | https://foundation.wikimedia.org/wiki/Policy:Privacy_policy |
| Openverse (WordPress.org) | Openverse or All search | Search text | https://openverse.org/privacy |
| Internet Archive | Internet Archive or All search, previews and downloads | Search text, image requests | https://help.archive.org/privacy-policy (TODO: confirm link) |
| Brave Search API (Brave Software) | Brave search, only when you have entered your own key | Search text and your API key | https://api-dashboard.search.brave.com/privacy-policy |
| Image hosts linked from results (for example Flickr or any website returned by Brave) | Thumbnails, previews and downloads | Image requests | That website's own policy |
| jsDelivr (cdn.jsdelivr.net) | First use of Cut out object | Request for the Transformers.js library | https://www.jsdelivr.com/privacy-policy-jsdelivr-net |
| Hugging Face (huggingface.co) | First use of Cut out object, or after the cache is cleared | Request for the BiRefNet lite model files | https://huggingface.co/privacy |

Background removal runs entirely on your computer. Your images are never uploaded to us or to any service.

Links you open from the panel (source pages, the Brave signup page, the Ko-fi page) open in your web browser, where that website's own policy applies.

## Children

Image Finder is a tool for video editors and is not directed at children. We collect no information from anyone.

## Changes

If this policy changes, the new version will be posted at this address with a new effective date.

## Contact

Open an issue at https://github.com/Kate-hey/image-finder/issues
