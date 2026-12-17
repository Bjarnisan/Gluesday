# Sample photos

Openly licensed photos for trying out the editor and for the backend smoke test
(`backend/tests/smoke.py`). Each one was re-encoded to a max side of 2000 px (JPEG quality 86); nothing
else was changed.

| File | Subject | Author | Licence | Source |
|---|---|---|---|---|
| `portrait-man-outdoors.jpg` (1600x1067) | smiling man standing in a field | Helena Lopes | [Unsplash License](https://unsplash.com/license) | https://unsplash.com/photos/smiling-man-standing-in-field-WPAdunoEOVk (image `photo-1549043671-1e4550948355`) |
| `portrait-man-studio.jpg` (1334x2000) | studio portrait, man in henley top | Jurica Koletić | [Unsplash License](https://unsplash.com/license) | https://unsplash.com/photos/man-wearing-henley-top-portrait-7YVZYZeITc8 (image `photo-1500648767791-00dcc994a43e`) |
| `dog-corgi.jpg` (1335x2000) | fawn and white Welsh Corgi puppy | Huoadg5888 (minor edits by "Subsidiary account") | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://commons.wikimedia.org/wiki/File:Fawn_and_white_Welsh_Corgi_puppy_standing_on_rear_legs_and_sticking_out_the_tongue.jpg |
| `christmas-tree-presents.jpg` (1126x2000) | decorated Christmas tree with presents | Zara Photo (@zara_photo) | [Unsplash License](https://unsplash.com/license) | https://unsplash.com/photos/decorated-christmas-tree-with-presents-underneath-RkFWUgI1ptg (image `photo-1766619829424-1fe9be1cba5f`) |
| `cat-tabby.jpg` (1333x2000) | tabby-and-white cat with a yellow bandana ("Bean the cat"), whole body, long whiskers | Jae Park (@jaehunpark) | [Unsplash License](https://unsplash.com/license) | https://unsplash.com/photos/brown-tabby-cat-7GX5aICb5i4 (image `photo-1543852786-1cf6624b9987`) |

Licence notes:

- **Unsplash License**: free to use, copy and modify, including commercially, with no permission
  needed. Attribution is not required but is appreciated. You may not sell unaltered copies or compile
  photos into a competing service.
- **CC0 1.0**: public domain dedication, no conditions.

The smoke test uses every `*.jpg` in this folder (click point / box / text prompt per file in
`backend/tests/smoke.py`; unknown files get a centre click and the prompt "animal").
