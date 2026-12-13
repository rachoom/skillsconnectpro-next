export const assistantPhotoPrefix = 'data:image/jpeg;base64,';
export const assistantPhotoBase64Limit = 650_000;

export async function prepareAssistantPhoto(file: File) {
  if (file.size > 12_000_000 || (file.type && !/^image\/(jpeg|png|webp)$/i.test(file.type))) {
    throw new Error('Choose a JPG, PNG or WebP photo under 12 MB.');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser couldn’t prepare the photo.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.8, 0.65, 0.5]) {
      const encoded = canvas.toDataURL('image/jpeg', quality);
      if (encoded.startsWith(assistantPhotoPrefix) &&
          encoded.length <= assistantPhotoPrefix.length + assistantPhotoBase64Limit) return encoded;
    }
    throw new Error('This photo is too detailed to send. Try cropping to the part that needs work.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
