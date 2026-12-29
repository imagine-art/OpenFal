// Original examples exported in the browser editors, with a shared page structure.
export const guides = {
  'image-upscaler': {
    label: 'Image detail',
    heading: 'More pixels for the places that need them.',
    tipsTitle: 'Keep the edges clear.',
    examples: [
      [
        'after-hours',
        'Resolution',
        'Compare an enlarged night scene',
        'Move the divider across the buildings. The browser model enlarged this 180 × 192 picture to 540 × 576. Compare the fine lines along the roof.',
      ],
      [
        'studio-arc',
        'Contrast',
        'Check the bright outlines',
        'A thin rim against a dark surface makes a useful test. Compare both sides at the same scale and watch for rough edges or pale halos.',
      ],
      [
        'headshot',
        'Faces',
        'Inspect portraits before sharing',
        'Zoom in on the eyes, lips and hair. The model estimates missing detail. A larger version can look convincing even when small features have changed.',
      ],
      [
        'poster',
        'Print',
        'Plan a size for the final layout',
        'Multiply the print width in inches by the resolution your printer needs. Check the actual dimensions in the exported PNG before sending a file to print.',
      ],
    ],
    steps: ['Start with a small photo', 'Choose the enlargement', 'Check the fine lines'],
    action:
      'Choose Browser resize for a larger copy or Browser AI for 3× detail enhancement. Real-ESRGAN doubles the size on your connected computer.',
    tips: [
      ['Use the original', 'Choose a camera file over a screenshot of a compressed preview.'],
      ['Check at full size', 'Compare a patch of texture at 100% before printing.'],
      ['Watch for halos', 'Use browser resize if an already sharp edge develops a light rim.'],
      ['Keep clear edges', 'Use PNG to retain the transparent parts of a logo.'],
    ],
    adjustments: [
      ['Double the size', 'A 600 × 400 photo becomes 1200 × 800. Browser resize keeps the existing colors and works without a model.', 'Set 2× resize', { factor: '2' }],
      ['Compare fine lines', 'Use a threefold resize as a starting point. Download it before trying the browser model at the same size.', 'Set 3× resize', { factor: '3' }],
      ['Enlarge a small logo', 'Four times the width and height makes sixteen times as many pixels. Keep the output within 20 megapixels and 8192 pixels per side.', 'Set 4× resize', { factor: '4' }],
      ['Enhance texture', 'The browser model enlarges each side threefold. Choose a source up to 2.2 megapixels and 2730 pixels per side. Check text carefully after applying.', 'Select browser AI', { factor: 'AI 3×' }],
      ['Use a connected computer', 'Real-ESRGAN doubles each side. Setup may need a 67 MB download. Applying sends your photo to that computer. Use up to 8 MB, 2.5 megapixels and 4096 pixels per side.', 'Select local 2×', { factor: 'GPU 2×' }],
    ],
  },
  'background-remover': {
    label: 'Transparent PNGs',
    heading: 'Keep the subject and clear the background.',
    tipsTitle: 'Refine the outline.',
    examples: [
      [
        'product-shot',
        'Products',
        'Photograph a bottle once',
        'Slide across the product to see the tabletop and wall disappear. Put the transparent PNG on a different color for each product page.',
      ],
      [
        'headshot',
        'Portraits',
        'Check the detail around hair',
        'Look closely at the edge of the hair and the neckline. Try reducing the edge trim to keep a little more of a soft outline.',
      ],
      [
        'figurine',
        'Objects',
        'Pick out a small foreground figure',
        'A strong silhouette helps separate a small toy from its surroundings. Crop away competing subjects if the automatic selection keeps the wrong object.',
      ],
      [
        'product-shot',
        'Reusing a cutout',
        'Try a different background',
        'Compare the same transparent bottle over two colors. Save the cutout to Assets to reuse it in a new design.',
        'backdrop',
      ],
    ],
    steps: ['Pick the subject', 'Fine-tune the edge', 'Save a cutout'],
    action:
      'Choose People & objects for the main subject or Portrait for a person. Apply the edit, then drag across the image to check the transition.',
    tips: [
      ['Separate colors', 'Choose a background that contrasts with the subject.'],
      ['Soften shadows', 'Use diffuse light to reduce dark shapes behind the subject.'],
      ['Keep fine strands', 'Move Edge trim left if soft hair starts disappearing.'],
      ['Use a simple frame', 'Crop out competing people before making a profile picture.'],
    ],
    adjustments: [
      ['Isolate an object', 'Start with a single clear subject. The browser downloads a 4.6 MB model on first use. Apply to see the cutout against a checkerboard.', 'Select people and objects', { subject: 'auto', trim: '0' }],
      ['Cut out a portrait', 'The portrait model downloads from Google and runs in this browser. It selects people automatically. Edge trim is available in People & objects.', 'Select portrait mode', { subject: 'portrait' }],
      ['Keep soft edges', 'Try a little less trim around hair or soft fabric. This selects People & objects and keeps more of the partly transparent edge.', 'Set trim to −12', { subject: 'auto', trim: '-12' }],
      ['Reduce a pale rim', 'Try a tighter edge if the old background shows around the subject. This selects People & objects. Apply and compare fine strands before exporting.', 'Set trim to 12', { subject: 'auto', trim: '12' }],
      ['Practice on a product', 'Open the bottle example. Choose People & objects and apply the cutout to check the outline against the checkerboard.', 'Load bottle example', 'bottle'],
    ],
  },
  'image-extender': {
    label: 'Canvas expansion',
    heading: 'Make space around the original picture.',
    tipsTitle: 'Make edges blend.',
    examples: [
      [
        'interior',
        'Landscape',
        'Fit a room into a wide header',
        'The complete picture sits inside a wider canvas. Blurred margins carry the light and colors outward without cutting into the original.',
      ],
      [
        'amber-dunes',
        'Portrait',
        'Give the horizon more sky',
        'Change the frame to a tall shape. Move the image toward the bottom to leave space for a title or a short caption above it.',
      ],
      [
        'product-shot',
        'Product photography',
        'Leave space beside the product',
        'Use a solid brand color for an even backdrop or blur the edges to match the colors of a product shot.',
      ],
      [
        'studio-arc',
        'Story format',
        'Prepare a tall version for a phone',
        'Try a vertical frame and compare it with the source. Each example here uses the browser blur option. Choose Generate to create new scenery on your computer.',
      ],
    ],
    steps: ['Choose a picture', 'Make room for new edges', 'Review the frame'],
    action:
      'Set a different aspect ratio. Use the position controls, choose a fill, then press Apply. Local AI also needs a short description of the new space.',
    tips: [
      ['Change shape', 'A frame with the original proportions leaves no extra border.'],
      ['Plan the empty space', 'Shift the photo toward the side opposite your headline.'],
      ['Describe the background', 'Mention the lighting and the surface around the subject.'],
      ['Protect the center', 'Compare the middle of the new version to your original.'],
    ],
    adjustments: [
      ['Fit a wide header', 'A 1500 × 500 frame gives a portrait room on both sides. Start with blurred margins, then adjust the horizontal position.', 'Set wide header', { preset: '1500×500', fill: 'Blur' }],
      ['Frame a vertical story', 'Fit the whole photo into 1080 × 1920. Move the picture toward the bottom to leave space above it.', 'Set story size', { preset: '1080×1920' }],
      ['Make a square', 'Keep the full photo inside a 1080 × 1080 square. A square source already fills the frame.', 'Set square frame', { preset: '1080×1080' }],
      ['Center the picture', 'A position slider works along an axis with empty space. Set both to the middle to balance the margins.', 'Center in frame', { x: '50', y: '50' }],
      ['Soften the margins', 'A blurred copy of the photo fills the extra space. Apply to compare the colors along each edge.', 'Choose blur', { fill: 'Blur' }],
      ['Choose a solid color', 'Open the Background swatch to choose the margin color. A frame with different proportions from the source makes the margins visible.', 'Show color controls', { fill: 'Color' }],
      ['Keep blank space clear', 'Transparent fill and PNG preserve clear margins. A checkerboard marks the transparent areas in the preview.', 'Set transparent PNG', { fill: 'Transparent', format: 'png' }],
      ['Generate new scenery', 'Use a frame between 1:2 and 2:1. Describe the surroundings and light. Applying sends a smaller picture and the description to the local model on your computer.', 'Select local generation', { fill: 'Generate' }],
    ],
  },
  'resize-image': {
    label: 'Custom dimensions',
    heading: 'Keep the important part in every crop.',
    tipsTitle: 'Small adjustments for a cleaner crop.',
    examples: [
      [
        'pose',
        'Square',
        'Balance a profile picture',
        'A square frame leaves a predictable margin around the subject. Adjust the horizontal and vertical position before saving.',
      ],
      [
        'new-angle',
        'Portrait',
        'Place the focal point in a taller frame',
        'A 4:5 crop gives a portrait more vertical space. Check the top and bottom edges to keep faces and details inside the frame.',
      ],
      [
        'product-shot',
        'Wide banner',
        'Fit a photo into a page header',
        'A wide layout can cut off the top or base of an object. Adjust the vertical position to decide what stays visible.',
      ],
      [
        'outfit',
        'Mobile',
        'Try a full-height story',
        'A 9:16 export fits a tall phone. Preview the sides of the crop and leave space where navigation or captions may appear.',
      ],
    ],
    steps: ['Start from a file', 'Adjust the crop', 'Export your size'],
    action:
      'Pick a preset or type a width and height in pixels. Drag the crop and zoom in. Pick PNG, JPEG or WebP, then check the encoded file size.',
    tips: [
      ['Think in pixels', 'Use the exact dimensions of the final layout.'],
      ['Allow a safe area', 'Keep details away from corners and text overlays.'],
      ['Avoid repeated edits', 'Resize directly from the highest quality original.'],
      ['Inspect the file', 'Open the downloaded file at its actual pixel size.'],
    ],
    adjustments: [
      ['Crop a square', 'Set a 1080 × 1080 crop. Drag the crop over the subject or move the position sliders.', 'Set square crop', { preset: '1080×1080' }],
      ['Frame a portrait', 'A 1080 × 1350 crop gives a vertical 4:5 picture. Leave a little room above the head.', 'Set portrait crop', { preset: '1080×1350' }],
      ['Make a video thumbnail', 'Use 1280 × 720 and check the top and bottom of the frame. The part outside the crop will be removed.', 'Set thumbnail size', { preset: '1280×720' }],
      ['Set an exact size', 'Enter 16 to 8192 pixels per side and keep the total within 20 megapixels. Match the original proportions to keep the full photo at 100% zoom.', 'Use custom size', { preset: 'Custom', zoom: '100' }],
      ['Zoom into the subject', 'A smaller crop fills the same output size. Drag the crop to position the subject, then apply.', 'Set zoom to 150%', { zoom: '150' }],
      ['Make a smaller JPEG', 'Start with quality 85. Apply and check the file size below the settings. JPEG turns transparent areas white.', 'Set JPEG quality to 85', { format: 'jpeg', quality: '85' }],
      ['Keep transparent edges', 'Choose PNG for cutouts or logos. The quality slider is available for JPEG and WebP.', 'Select PNG', { format: 'png' }],
    ],
  },
}
