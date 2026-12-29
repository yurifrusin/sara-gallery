# Sara Shera's gallery

The front page shows one artwork at a time, changing at random; hover at the bottom for the filmstrip and at the top for the menu.
**All works** is a gallery that browses like an Explorer window. Every change on `main` is published automatically.

## Adding artworks

1. Open the [`artworks`](artworks) folder, choose **Add file > Upload files**, drag the images in and commit.
   JPG or PNG, up to 25 MB each and 100 at a time.
2. After a minute or two each new image is on the site and has its own line in [`artworks.csv`](artworks.csv).
   and a matching text file in [`captions`](captions).
3. Fill in that text file (see below), or fill in the details in `artworks.csv`: use the pencil icon on GitHub, or download it, edit it in Excel and upload it again
   (keep the name and the CSV format).

| Column | Example |
| --- | --- |
| file | `harbour.jpg` (filled in for you) |
| title | `Harbour, early` |
| year | `2024` |
| medium | `Oil on canvas` |
| dimensions | `60 × 80 cm` |
| series | `Coast` |
| tags | `blue; sea; large` |
| notes | Any text |
| instagram | `yes` to post the work to Instagram |

Two shortcuts: Title, Tags and Comments typed in Windows under **right click > Properties > Details** are picked up
from JPGs when they are first uploaded, and images inside a subfolder get the folder's name as their series.
"Sara's order" on the site is the order of the lines in `artworks.csv`.

To remove a work, delete its image and its line.

**This repository's visibility matters:** if it is public, anyone can download the files in `artworks` exactly as uploaded.
The site itself shows copies of at most 2560 pixels with camera and location details removed.

## Captions

`captions/harbour.txt` describes `artworks/harbour.jpg`. It is a plain text (Notepad) file:

```
Title: Harbour, early
Year: 2024
Medium: Oil on canvas
Size: 60 × 80 cm
Series: Coast
Tags: blue, sea, large
Instagram: yes
Notes: Any text, over as many lines as needed.
```

Its details are copied into `artworks.csv`, and win over what is there; lines left empty change nothing.
Loose notes without labels are not shown on the site; a daily Claude task sorts them into the right lines.

## A folder on Sara's computer

`tools/setup-sync.ps1` makes Windows send changes in `artworks`, `thumbnails`, `captions` and `artworks.csv` every five minutes, and
fetch the new caption files. `sync-log.txt` in the folder says what happened. Deleting a file there removes it from the website too.
The location is removed from JPG photos before they are sent. Photos uploaded on GitHub's own page keep it.

## Thumbnails

Put Sara's own thumbnail in the [`thumbnails`](thumbnails) folder with the **same name as the work**: `thumbnails/harbour.jpg` goes
with `artworks/harbour.jpg`. An ending such as `harbour_thmb.jpg` works too. Any shape is fine: the site evens out the heights
(about 300 pixels high or more looks sharpest; 600 or more also looks good in the largest gallery view). Without one, the whole work is used.

## Instagram

Fill in a work's details first, then put `yes` in its `instagram` column. It is posted once, with its details as the caption
and its tags as hashtags. At most three works go out per run; the rest follow daily. `instagram-posted.json` records what was posted;
to post a work again, delete its entry there. Changing the spreadsheet later does not change the post.

This stays off until the account's access key is saved as a repository secret called `INSTAGRAM_TOKEN`
(Settings > Secrets and variables > Actions). Never put the key in a file here.

## Settings

`site.json` holds the site's title, the Instagram name linked in the header, the background (`black` or `white`), the number of seconds each work stays on the front page, and the view, sort and group a first-time visitor sees.

## Running it on a computer

With Node 22 or later: `npm install`, `npm run build`, then open `dist/index.html`.
