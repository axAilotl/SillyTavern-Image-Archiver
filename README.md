# Image Archiver

SillyTavern extension that scans a character's greetings (`first_mes`, `mes_example`, `alternate_greetings`) for remote image URLs, downloads them locally to `user/images/<character>/greetings/`, rewrites the links to local copies, and saves the updated character data.

## Features

- **Archive Images**: Automatically downloads remote images embedded in character greetings and saves them locally
- **Revert**: Restores character data from backup if you need to undo changes
- **Automatic Backup**: Creates a backup before archiving so you can always revert

## Install

1. Clone or copy this folder into `SillyTavern/public/scripts/extensions/third-party/`
2. From the extension directory, run:
   ```bash
   npm install
   npm run build
   ```
3. Restart SillyTavern
4. Enable the extension in the Extensions panel

## Usage

1. Select a character with remote images in their greetings
2. Open the Extensions panel and find "Image Archiver"
3. The extension will show how many remote images were detected
4. Click **Archive Images** to download and localize all images
5. If needed, click **Revert** to restore the original character data

## How It Works

1. Scans `first_mes`, `mes_example`, and `alternate_greetings` for remote URLs
2. Downloads each image and saves it to `user/images/<character>/greetings/`
3. Updates the character data with local paths
4. Stores a backup in localStorage for potential revert

## Supported Image Formats

- Markdown: `![alt](https://example.com/image.png)`
- HTML: `<img src="https://example.com/image.png">`

## Notes

- Images are saved under `user/images/<character_name>/greetings/`
- Backup data is stored in browser localStorage
- CORS restrictions may prevent some images from being downloaded
